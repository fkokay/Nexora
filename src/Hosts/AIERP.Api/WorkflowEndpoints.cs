using AIERP.Api.DocumentRules;
using AIERP.Api;
using System.Security.Claims;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class WorkflowEndpoints
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static void MapWorkflowEndpoints(this WebApplication app)
    {
        var workflows = app.MapGroup("/api/workflows").WithTags("Tenant Workflows").RequireAuthorization();

        workflows.MapGet("/definitions", async (ClaimsPrincipal user, TenantDbContext db,
            IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)
                || !await IsAllowedAsync(authorizer, tenantId, userId, role, "read", ct)) return Results.Forbid();
            var query = db.TenantWorkflowDefinitions.AsNoTracking().Where(x => x.TenantId == tenantId && (x.Status == "Published" || x.Status == "Draft"));
            var canManageDrafts = await IsAllowedAsync(authorizer, tenantId, userId, role, "create", ct)
                || await IsAllowedAsync(authorizer, tenantId, userId, role, "update", ct)
                || await IsAllowedAsync(authorizer, tenantId, userId, role, "execute", ct);
            if (!canManageDrafts) query = query.Where(x => x.Status == "Published");
            var definitions = await query.OrderBy(x => x.Code).ThenByDescending(x => x.Version).Take(200).ToListAsync(ct);
            return Results.Ok(definitions.Select(ToDefinitionView));
        });

        workflows.MapPost("/definitions", async (WorkflowDefinitionWriteRequest request, ClaimsPrincipal user,
            TenantDbContext db, PlatformDbContext platformDb, IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)
                || !await IsAllowedAsync(authorizer, tenantId, userId, role, "create", ct)) return Results.Forbid();
            var licenseError = await CheckAdvancedWorkflowLicenseAsync(platformDb, tenantId, ct);
            if (licenseError is not null) return licenseError;
            if (!ValidateDefinition(request.Code, request.Name, request.Description, request.Steps, out var steps, out var errors))
                return Results.ValidationProblem(errors!);
            var code = request.Code!.Trim();
            if (await db.TenantWorkflowDefinitions.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu iş akışı kodu tenant içinde zaten kullanılıyor." });
            var now = DateTimeOffset.UtcNow;
            var definition = new TenantWorkflowDefinition
            {
                TenantId = tenantId, Code = code, Name = request.Name!.Trim(), Description = CleanDescription(request.Description),
                Version = 1, Status = "Draft", StepsJson = JsonSerializer.Serialize(steps, JsonOptions),
                CreatedByUserId = userId, UpdatedByUserId = userId, CreatedAt = now, UpdatedAt = now
            };
            db.TenantWorkflowDefinitions.Add(definition);
            Audit(db, tenantId, userId, "workflow.created", $"{code}@1");
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/workflows/definitions/{definition.Id}", ToDefinitionView(definition));
        });

        workflows.MapPut("/definitions/{id:guid}", async (Guid id, WorkflowDefinitionWriteRequest request,
            ClaimsPrincipal user, TenantDbContext db, PlatformDbContext platformDb,
            IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)
                || !await IsAllowedAsync(authorizer, tenantId, userId, role, "update", ct, id)) return Results.Forbid();
            var licenseError = await CheckAdvancedWorkflowLicenseAsync(platformDb, tenantId, ct);
            if (licenseError is not null) return licenseError;
            var definition = await db.TenantWorkflowDefinitions.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (definition is null) return Results.NotFound();
            if (definition.Code.StartsWith(SalesOrderApprovalWorkflow.SystemPrefix, StringComparison.Ordinal))
                return Results.Conflict(new { error = "Sistemin yönettiği iş akışı düzenlenemez." });
            if (definition.Status != "Draft") return Results.Conflict(new { error = "Yalnızca taslak iş akışı düzenlenebilir." });
            if (!ValidateDefinition(definition.Code, request.Name, request.Description, request.Steps, out var steps, out var errors))
                return Results.ValidationProblem(errors!);
            definition.Name = request.Name!.Trim(); definition.Description = CleanDescription(request.Description);
            definition.StepsJson = JsonSerializer.Serialize(steps, JsonOptions); definition.Version++;
            definition.UpdatedByUserId = userId; definition.UpdatedAt = DateTimeOffset.UtcNow;
            Audit(db, tenantId, userId, "workflow.updated", $"{definition.Code}@{definition.Version}");
            await db.SaveChangesAsync(ct);
            return Results.Ok(ToDefinitionView(definition));
        });

        workflows.MapPost("/definitions/{id:guid}/publish", async (Guid id, ClaimsPrincipal user,
            TenantDbContext db, PlatformDbContext platformDb, IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)
                || !await IsAllowedAsync(authorizer, tenantId, userId, role, "execute", ct, id)) return Results.Forbid();
            var licenseError = await CheckAdvancedWorkflowLicenseAsync(platformDb, tenantId, ct);
            if (licenseError is not null) return licenseError;
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var definition = await db.TenantWorkflowDefinitions.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (definition is null) return Results.NotFound();
            if (definition.Status != "Draft") return Results.Conflict(new { error = "Yalnızca taslak iş akışı yayımlanabilir." });
            var steps = ReadSteps(definition.StepsJson);
            if (!TenantWorkflowSchema.Validate(steps).IsValid) return Results.Conflict(new { error = "İş akışı adımları geçerli değil." });
            var prior = await db.TenantWorkflowDefinitions.Where(x => x.TenantId == tenantId && x.Code == definition.Code && x.Status == "Published").ToListAsync(ct);
            foreach (var old in prior) { old.Status = "Archived"; old.UpdatedByUserId = userId; old.UpdatedAt = DateTimeOffset.UtcNow; }
            await db.SaveChangesAsync(ct);
            definition.Status = "Published"; definition.UpdatedByUserId = userId; definition.UpdatedAt = DateTimeOffset.UtcNow;
            Audit(db, tenantId, userId, "workflow.published", $"{definition.Code}@{definition.Version}");
            try { await db.SaveChangesAsync(ct); await transaction.CommitAsync(ct); }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex))
            { return Results.Conflict(new { error = "Bu kod için yayımlanmış başka bir sürüm var. Yenileyip tekrar deneyin." }); }
            return Results.Ok(ToDefinitionView(definition));
        });

        workflows.MapPost("/definitions/{id:guid}/draft", async (Guid id, ClaimsPrincipal user,
            TenantDbContext db, PlatformDbContext platformDb, IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)
                || !await IsAllowedAsync(authorizer, tenantId, userId, role, "create", ct, id)) return Results.Forbid();
            var licenseError = await CheckAdvancedWorkflowLicenseAsync(platformDb, tenantId, ct);
            if (licenseError is not null) return licenseError;
            var source = await db.TenantWorkflowDefinitions.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == "Published", ct);
            if (source is null) return Results.NotFound();
            if (source.Code.StartsWith(SalesOrderApprovalWorkflow.SystemPrefix, StringComparison.Ordinal))
                return Results.Conflict(new { error = "Sistemin yönettiği iş akışı düzenlenemez." });
            var existingDraft = await db.TenantWorkflowDefinitions.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.Code == source.Code && x.Status == "Draft")
                .OrderByDescending(x => x.Version)
                .Select(x => new { x.Id, x.Version })
                .FirstOrDefaultAsync(ct);
            if (existingDraft is not null)
                return Results.Conflict(new { error = "Bu iş akışı için zaten bir taslak sürüm var.", draftId = existingDraft.Id, draftVersion = existingDraft.Version });
            var next = (await db.TenantWorkflowDefinitions.Where(x => x.TenantId == tenantId && x.Code == source.Code).Select(x => (int?)x.Version).MaxAsync(ct) ?? source.Version) + 1;
            var now = DateTimeOffset.UtcNow;
            var draft = new TenantWorkflowDefinition
            {
                TenantId = tenantId, Code = source.Code, Name = source.Name, Description = source.Description,
                Version = next, Status = "Draft", StepsJson = source.StepsJson,
                CreatedByUserId = userId, UpdatedByUserId = userId, CreatedAt = now, UpdatedAt = now
            };
            db.TenantWorkflowDefinitions.Add(draft);
            Audit(db, tenantId, userId, "workflow.draft-created", $"{draft.Code}@{draft.Version}");
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/workflows/definitions/{draft.Id}", ToDefinitionView(draft));
        });

        workflows.MapGet("/instances", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)) return Results.Forbid();
            var query = db.TenantWorkflowInstances.AsNoTracking().Where(x => x.TenantId == tenantId);
            if (role != "TenantAdmin") query = query.Where(x => x.StartedByUserId == userId || x.Status == "Pending");
            var instances = await query.OrderByDescending(x => x.StartedAt).Take(300).ToListAsync(ct);
            // A step that names its deciders is visible to them only (any role); other steps to their role.
            var pendingForRole = role == "TenantAdmin" ? instances.Where(x => x.Status == "Pending") :
                instances.Where(x => x.Status == "Pending" && (CurrentStep(x).ApproverUserIds is { Count: > 0 } people
                    ? people.Contains(userId) : CurrentStep(x).ApproverRole == role));
            var visible = role == "TenantAdmin" ? instances : instances.Where(x => x.StartedByUserId == userId || pendingForRole.Contains(x));
            var ids = visible.Select(x => x.Id).ToArray();
            var actions = await db.TenantWorkflowActions.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.InstanceId))
                .OrderBy(x => x.CreatedAt).ToListAsync(ct);
            var grouped = actions.GroupBy(x => x.InstanceId).ToDictionary(x => x.Key, x => x.ToArray());
            return Results.Ok(visible.Select(x => ToInstanceView(x, grouped.GetValueOrDefault(x.Id) ?? [])));
        });

        workflows.MapPost("/definitions/{id:guid}/instances", async (Guid id, WorkflowStartRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)) return Results.Forbid();
            var definition = await db.TenantWorkflowDefinitions.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == "Published", ct);
            if (definition is null) return Results.NotFound();
            if (definition.Code.StartsWith(SalesOrderApprovalWorkflow.SystemPrefix, StringComparison.Ordinal)) return Results.Forbid();
            if (string.IsNullOrWhiteSpace(request.SubjectType) || request.SubjectType.Trim().Length > 80
                || string.IsNullOrWhiteSpace(request.SubjectTitle) || request.SubjectTitle.Trim().Length > 160)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["subject"] = ["Kayıt türü 1–80, başlık 1–160 karakter olmalıdır."] });
            var subjectType = request.SubjectType.Trim();
            var subjectBindingError = await ValidateBusinessSubjectForStartAsync(db, tenantId, userId, role,
                subjectType, request.SubjectId, ct);
            if (subjectBindingError is not null) return subjectBindingError;
            var context = request.Context ?? new Dictionary<string, string?>();
            if (context.Count > 100 || context.Any(x => x.Key.Length is 0 or > 80 || x.Value?.Length > 2000)
                || JsonSerializer.SerializeToUtf8Bytes(context, JsonOptions).Length > 32 * 1024)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["context"] = ["İş akışı verisi en fazla 100 alan ve 32 KiB olabilir."] });
            var steps = TenantWorkflowSchema.Validate(ReadSteps(definition.StepsJson));
            if (!steps.IsValid) return Results.Conflict(new { error = "Yayımlanan iş akışı şeması geçersiz." });
            var instance = new TenantWorkflowInstance
            {
                TenantId = tenantId, DefinitionId = definition.Id, DefinitionCode = definition.Code, DefinitionName = definition.Name,
                DefinitionVersion = definition.Version, StepsJsonSnapshot = JsonSerializer.Serialize(steps.Steps, JsonOptions),
                SubjectType = subjectType, SubjectTitle = request.SubjectTitle.Trim(), SubjectId = request.SubjectId,
                ContextJson = JsonSerializer.Serialize(context, JsonOptions), StartedByUserId = userId
            };
            db.TenantWorkflowInstances.Add(instance);
            Audit(db, tenantId, userId, "workflow.started", $"{definition.Code}:{instance.Id}");
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/workflows/instances/{instance.Id}", ToInstanceView(instance, []));
        });

        workflows.MapPost("/instances/{id:guid}/decision", async (Guid id, WorkflowDecisionRequest request, ClaimsPrincipal user,
            TenantDbContext db, PlatformDbContext platformDb, IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!Context(user, out var tenantId, out var userId, out var role)) return Results.Forbid();
            if (request.Decision is not ("Approved" or "Rejected") || request.Comment?.Trim().Length > 500
                || request.Decision == "Rejected" && string.IsNullOrWhiteSpace(request.Comment))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["decision"] = ["Onay veya red seçin; red kararı için en fazla 500 karakterlik açıklama zorunludur."] });
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var instance = await db.TenantWorkflowInstances.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (instance is null) return Results.NotFound();
            var bindingError = await ValidateExistingBusinessSubjectBindingAsync(db, platformDb, instance, ct);
            if (bindingError is not null) return bindingError;
            TenantCustomFormSubmission? customFormSubmission = null;
            if (instance.SubjectType == "CustomFormSubmission" && instance.SubjectId is not null
                && await db.TenantBusinessRuleEvaluations.AsNoTracking().AnyAsync(
                    x => x.TenantId == tenantId && x.WorkflowInstanceId == instance.Id, ct))
            {
                customFormSubmission = db.Database.IsSqlServer()
                    ? await db.TenantCustomFormSubmissions.FromSqlInterpolated(
                        $"SELECT * FROM [dbo].[TenantCustomFormSubmissions] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {instance.SubjectId.Value}")
                        .SingleOrDefaultAsync(ct)
                    : await db.TenantCustomFormSubmissions.SingleOrDefaultAsync(
                        x => x.TenantId == tenantId && x.Id == instance.SubjectId.Value, ct);
                if (customFormSubmission is null || customFormSubmission.Status != "Submitted")
                    return Results.Conflict(new { error = "Bağlı özel form gönderimi artık karar beklemiyor." });
            }
            var steps = ReadSteps(instance.StepsJsonSnapshot);
            var requesterIsAssignedApprover = instance.CurrentStepIndex >= 0 && instance.CurrentStepIndex < steps.Count
                && string.Equals(steps[instance.CurrentStepIndex]?.ApproverRole, role, StringComparison.Ordinal);
            var requesterHasDecisionPermission = request.Decision == "Approved" && userId == instance.StartedByUserId
                && role != "TenantAdmin"
                && await IsAllowedAsync(authorizer, tenantId, userId, role, "execute", ct, instance.DefinitionId);
            var allowRequesterDecision = request.Decision == "Approved"
                && (requesterIsAssignedApprover || requesterHasDecisionPermission
                    || role == "TenantAdmin" && instance.SubjectType == "PurchaseRequest");
            var transition = TenantWorkflowSchema.Decide(instance.Status, steps, instance.CurrentStepIndex,
                userId, instance.StartedByUserId, role, request.Decision!, allowRequesterDecision,
                allowRequesterRoleOverride: requesterHasDecisionPermission);
            if (!transition.IsAllowed) return transition.Error switch
            {
                "The requester cannot decide their own workflow." or "The user is not assigned to the current workflow step." => Results.Forbid(),
                _ => Results.Conflict(new { error = transition.Error })
            };
            var current = CurrentStep(instance);
            PurchaseRequest? purchaseRequest = null;
            SalesQuote? salesQuote = null;
            PurchaseOrder? purchaseOrder = null;
            if (transition.IsComplete && instance.SubjectType == "PurchaseRequest" && instance.SubjectId is not null)
            {
                purchaseRequest = db.Database.IsSqlServer()
                    ? await db.PurchaseRequests.FromSqlInterpolated(
                        $"SELECT * FROM [dbo].[PurchaseRequests] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {instance.SubjectId.Value}")
                        .SingleOrDefaultAsync(ct)
                    : await db.PurchaseRequests.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == instance.SubjectId.Value, ct);
                if (purchaseRequest is null || purchaseRequest.Status != PurchaseRequestStatus.Submitted)
                    return Results.Conflict(new { error = "Bağlı satın alma talebi artık inceleme beklemiyor." });
            }
            if (transition.IsComplete && instance.SubjectType == "SalesQuote" && instance.SubjectId is not null)
            {
                salesQuote = db.Database.IsRelational()
                    ? await db.SalesQuotes.FromSqlInterpolated(
                        $"SELECT * FROM [dbo].[SalesQuotes] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {instance.SubjectId.Value}").SingleOrDefaultAsync(ct)
                    : await db.SalesQuotes.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == instance.SubjectId.Value, ct);
                var documentRuleQuoteApproval = instance.DefinitionCode.StartsWith("sys.document-rule-satis-teklif-", StringComparison.Ordinal);
                if (salesQuote is null || salesQuote.Status != SalesQuoteStatus.Accepted
                    && !(documentRuleQuoteApproval && salesQuote.Status == SalesQuoteStatus.PendingApproval))
                    return Results.Conflict(new { error = "Bağlı satış teklifi artık onay beklemiyor." });
            }
            if (transition.IsComplete && instance.SubjectType == "PurchaseOrder" && instance.SubjectId is not null)
            {
                purchaseOrder = db.Database.IsRelational()
                    ? await db.PurchaseOrders.FromSqlInterpolated(
                        $"SELECT * FROM [dbo].[PurchaseOrders] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {instance.SubjectId.Value}").SingleOrDefaultAsync(ct)
                    : await db.PurchaseOrders.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == instance.SubjectId.Value, ct);
                if (purchaseOrder is null || purchaseOrder.Status != PurchaseOrderStatus.PendingApproval)
                    return Results.Conflict(new { error = "Bağlı satın alma siparişi artık inceleme beklemiyor." });
            }
            SalesOrder? salesOrder = null;
            // Only the rule-started system workflow moves the order; a legacy hand-started "SalesOrder" instance never does.
            if (instance.SubjectType == SalesOrderApprovalWorkflow.SubjectType && instance.DefinitionCode == SalesOrderApprovalWorkflow.DefinitionCode
                && instance.SubjectId is not null)
            {
                salesOrder = db.Database.IsRelational()
                    ? await db.SalesOrders.FromSqlInterpolated(
                        $"SELECT * FROM [dbo].[SalesOrders] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {instance.SubjectId.Value}").SingleOrDefaultAsync(ct)
                    : await db.SalesOrders.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == instance.SubjectId.Value, ct);
                if (salesOrder is null || salesOrder.Status != SalesOrderStatus.PendingApproval)
                    return Results.Conflict(new { error = "Bağlı satış siparişi artık onay beklemiyor." });
                // The order may have waited: the final approval re-runs Onayla's core checks (active customer, lines, risk limit…).
                if (transition.IsComplete && transition.Status == "Approved"
                    && await SalesOrderTransitionEndpoints.ApproveCheckErrorAsync(db, tenantId, salesOrder, [], ct) is { } failed)
                    return Results.Conflict(new { error = failed });
            }
            var action = new TenantWorkflowAction
            {
                TenantId = tenantId, InstanceId = instance.Id, StepIndex = instance.CurrentStepIndex, StepName = current.Name,
                Decision = request.Decision!, Comment = CleanDescription(request.Comment), ActorUserId = userId, ActorRole = role
            };
            db.TenantWorkflowActions.Add(action);
            instance.Status = transition.Status; instance.CurrentStepIndex = transition.CurrentStepIndex;
            if (transition.IsComplete) instance.CompletedAt = DateTimeOffset.UtcNow;
            if (purchaseRequest is not null)
            {
                purchaseRequest.Status = transition.Status == "Approved" ? PurchaseRequestStatus.Approved : PurchaseRequestStatus.Rejected;
                purchaseRequest.ReviewedByUserId = userId; purchaseRequest.ReviewedAt = DateTimeOffset.UtcNow;
                purchaseRequest.ReviewNote = CleanDescription(request.Comment);
                Audit(db, tenantId, userId, transition.Status == "Approved" ? "purchase-request.approved-by-workflow" : "purchase-request.rejected-by-workflow", purchaseRequest.Code);
            }
            if (salesQuote is not null)
            {
                var documentRuleQuoteApproval = instance.DefinitionCode.StartsWith("sys.document-rule-satis-teklif-", StringComparison.Ordinal);
                if (transition.Status == "Rejected") salesQuote.Status = SalesQuoteStatus.Rejected;
                else if (transition.IsComplete && documentRuleQuoteApproval)
                {
                    salesQuote.Status = SalesQuoteStatus.Accepted;
                    await BusinessRuleEndpoints.ApplySalesQuoteAcceptedRulesAsync(db, salesQuote, userId, ct);
                }
                Audit(db, tenantId, userId, transition.Status == "Approved" ? "sales-quote.approved-by-workflow" : "sales-quote.rejected-by-workflow", salesQuote.Code);
            }
            if (purchaseOrder is not null)
            {
                purchaseOrder.Status = transition.Status == "Approved" ? PurchaseOrderStatus.Open : PurchaseOrderStatus.Rejected;
                Audit(db, tenantId, userId, transition.Status == "Approved" ? "purchase-order.approved-by-workflow" : "purchase-order.rejected-by-workflow", purchaseOrder.Code);
            }
            if (salesOrder is not null)
            {
                var comment = CleanDescription(request.Comment);
                if (transition.Status == "Rejected")
                {
                    salesOrder.Status = SalesOrderStatus.Draft;
                    DocumentActivityLog.Add(db, tenantId, DocumentActivityLog.SalesOrder, salesOrder.Id, SalesOrderTransitionEndpoints.Approve, "Reddedildi", "rule", "done", comment, userId);
                    Audit(db, tenantId, userId, "sales-order.rejected-by-workflow", salesOrder.Code);
                }
                else if (transition.IsComplete)
                {
                    salesOrder.Status = SalesOrderStatus.Open;
                    DocumentActivityLog.Add(db, tenantId, DocumentActivityLog.SalesOrder, salesOrder.Id, SalesOrderTransitionEndpoints.Approve, "Onaylandı", "rule", "done", comment, userId);
                    Audit(db, tenantId, userId, "sales-order.approved-by-workflow", salesOrder.Code);
                }
                else
                    DocumentActivityLog.Add(db, tenantId, DocumentActivityLog.SalesOrder, salesOrder.Id, SalesOrderTransitionEndpoints.Approve, current.Name, "rule", "done", comment, userId);
            }
            if (customFormSubmission is not null && transition.IsComplete)
            {
                customFormSubmission.Status = transition.Status;
                customFormSubmission.DecidedByUserId = userId;
                customFormSubmission.DecidedAt = DateTimeOffset.UtcNow;
                customFormSubmission.DecisionReason = CleanDescription(request.Comment);
                Audit(db, tenantId, userId, "custom-form.decided-by-workflow",
                    $"{customFormSubmission.FormCode}:{customFormSubmission.Id}:{customFormSubmission.Status}");
            }
            Audit(db, tenantId, userId, "workflow.decision", $"{instance.Id}:{request.Decision}:{instance.CurrentStepIndex}");
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Bu adım başka bir kullanıcı tarafından zaten işlendi. Listeyi yenileyin." }); }
            await transaction.CommitAsync(ct);
            var history = await db.TenantWorkflowActions.AsNoTracking().Where(x => x.TenantId == tenantId && x.InstanceId == instance.Id)
                .OrderBy(x => x.CreatedAt).ToArrayAsync(ct);
            return Results.Ok(ToInstanceView(instance, history));
        });
    }

    private static bool ValidateDefinition(string? code, string? name, string? description, IReadOnlyList<TenantWorkflowStep>? requested,
        out IReadOnlyList<TenantWorkflowStep> steps, out Dictionary<string, string[]>? errors)
    {
        var issues = new Dictionary<string, string[]>();
        if (!TenantWorkflowSchema.IsValidCode(code)) issues["code"] = ["Kod küçük harfle başlamalı ve en fazla 40 küçük harf, rakam, tire veya alt çizgi içermelidir."];
        if (string.IsNullOrWhiteSpace(name) || name.Trim().Length > 120) issues["name"] = ["Ad 1 ile 120 karakter arasında olmalıdır."];
        if (description?.Trim().Length > 500) issues["description"] = ["Açıklama en fazla 500 karakter olabilir."];
        var result = TenantWorkflowSchema.Validate(requested);
        if (result.Errors.Count > 0) issues["steps"] = result.Errors.ToArray();
        steps = result.Steps; errors = issues.Count == 0 ? null : issues;
        return issues.Count == 0;
    }

    private static bool Context(ClaimsPrincipal user, out Guid tenantId, out Guid userId, out string role)
    {
        tenantId = Guid.Empty; userId = Guid.Empty; role = "";
        if (!Guid.TryParse(user.FindFirstValue("tenant_id"), out tenantId) || !Guid.TryParse(user.FindFirstValue("sub"), out userId)) return false;
        role = user.FindFirstValue("role") ?? ""; return role is "TenantAdmin" or "TenantDeveloper" or "TenantUser";
    }

    private static Task<bool> IsAllowedAsync(IPlatformPermissionAuthorizer authorizer, Guid tenantId,
        Guid userId, string role, string action, CancellationToken ct, Guid? definitionId = null)
    {
        var definition = PlatformPermissionCatalog.Definitions.FirstOrDefault(x =>
            x.ResourceType == "erp.workflows" && x.Action == action);
        if (definition is null) return Task.FromResult(false);
        var attributes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["subject.userId"] = userId.ToString("D"),
            ["subject.role"] = role,
            ["resource.type"] = definition.ResourceType,
            ["resource.tenantId"] = tenantId.ToString("D"),
            ["request.method"] = action is "read" ? "GET" : action is "update" ? "PUT" : "POST",
            ["request.action"] = action
        };
        if (definitionId is not null) attributes["resource.route.id"] = definitionId.Value.ToString("D");
        return authorizer.IsAllowedAsync(tenantId, userId, role,
            new ResolvedPlatformPermission(definition, attributes), ct);
    }

    private static async Task<IResult?> ValidateBusinessSubjectForStartAsync(TenantDbContext db, Guid tenantId,
        Guid userId, string role, string subjectType, Guid? subjectId, CancellationToken ct)
    {
        // Rule-started subjects: only their own flow starts them (custom form rules, belge kuralı Onay iste).
        if (subjectType is "CustomFormSubmission" or SalesOrderApprovalWorkflow.SubjectType) return Results.Forbid();
        if (subjectId is null) return null;
        switch (subjectType)
        {
            case "PurchaseRequest":
            {
                var request = await db.PurchaseRequests.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && x.Id == subjectId.Value)
                    .Select(x => new { x.RequestedByUserId, x.Status }).SingleOrDefaultAsync(ct);
                if (request is null) return Results.NotFound();
                if (request.Status != PurchaseRequestStatus.Submitted)
                    return Results.Conflict(new { error = "Yalnızca gönderilmiş satın alma talepleri iş akışına bağlanabilir." });
                if (role != "TenantAdmin" && request.RequestedByUserId != userId) return Results.Forbid();
                return null;
            }
            case "SalesQuote":
            {
                if (role != "TenantAdmin") return Results.Forbid();
                var exists = await db.SalesQuotes.AnyAsync(x => x.TenantId == tenantId && x.Id == subjectId.Value
                    && x.Status == SalesQuoteStatus.Accepted, ct);
                return exists ? null : Results.Conflict(new { error = "Yalnızca kabul edilmiş ve aynı tenant'a ait teklifler iş akışına bağlanabilir." });
            }
            case "PurchaseOrder":
            {
                if (role != "TenantAdmin") return Results.Forbid();
                var exists = await db.PurchaseOrders.AnyAsync(x => x.TenantId == tenantId && x.Id == subjectId.Value
                    && x.Status == PurchaseOrderStatus.PendingApproval, ct);
                return exists ? null : Results.Conflict(new { error = "Yalnızca onay bekleyen ve aynı tenant'a ait siparişler iş akışına bağlanabilir." });
            }
            default:
                return null;
        }
    }

    private static async Task<IResult?> ValidateExistingBusinessSubjectBindingAsync(TenantDbContext db,
        PlatformDbContext platformDb, TenantWorkflowInstance instance, CancellationToken ct)
    {
        if (instance.SubjectId is null) return null;
        var isBusinessRuleWorkflow = await db.TenantBusinessRuleEvaluations.AsNoTracking()
            .AnyAsync(x => x.TenantId == instance.TenantId && x.WorkflowInstanceId == instance.Id, ct);
        var starterRole = isBusinessRuleWorkflow ? null : await platformDb.TenantMemberships.AsNoTracking()
            .Where(x => x.TenantId == instance.TenantId && x.UserId == instance.StartedByUserId)
            .Select(x => x.Role).SingleOrDefaultAsync(ct);
        switch (instance.SubjectType)
        {
            case "PurchaseRequest":
            {
                var request = await db.PurchaseRequests.AsNoTracking()
                    .Where(x => x.TenantId == instance.TenantId && x.Id == instance.SubjectId.Value)
                    .Select(x => new { x.RequestedByUserId, x.Status }).SingleOrDefaultAsync(ct);
                if (request is null) return Results.Conflict(new { error = "Bağlı satın alma talebi bulunamadı; işlem durduruldu." });
                if (request.Status != PurchaseRequestStatus.Submitted)
                    return Results.Conflict(new { error = "Bağlı satın alma talebi artık iş akışı kararına uygun değil." });
                if (!isBusinessRuleWorkflow && request.RequestedByUserId != instance.StartedByUserId && starterRole != "TenantAdmin")
                    return Results.Conflict(new { error = "İş akışını başlatan kullanıcı bağlı satın alma talebinin sahibi değil; işlem durduruldu." });
                return null;
            }
            case "SalesQuote":
            {
                var exists = await db.SalesQuotes.AnyAsync(x => x.TenantId == instance.TenantId && x.Id == instance.SubjectId.Value
                    && x.Status == SalesQuoteStatus.Accepted, ct);
                if (!exists) return Results.Conflict(new { error = "Bağlı satış teklifi bulunamadı veya artık kabul edilmiş durumda değil." });
                if (!isBusinessRuleWorkflow && starterRole != "TenantAdmin")
                    return Results.Conflict(new { error = "Satış teklifi bağlantısı yetkili bir başlatıcı tarafından kurulmamış; işlem durduruldu." });
                return null;
            }
            case "PurchaseOrder":
            {
                var exists = await db.PurchaseOrders.AnyAsync(x => x.TenantId == instance.TenantId && x.Id == instance.SubjectId.Value
                    && x.Status == PurchaseOrderStatus.PendingApproval, ct);
                if (!exists) return Results.Conflict(new { error = "Bağlı satın alma siparişi bulunamadı veya artık onay beklemiyor." });
                if (!isBusinessRuleWorkflow && starterRole != "TenantAdmin")
                    return Results.Conflict(new { error = "Sipariş bağlantısı yetkili bir başlatıcı tarafından kurulmamış; işlem durduruldu." });
                return null;
            }
            default:
                return null;
        }
    }

    private static IReadOnlyList<TenantWorkflowStep> ReadSteps(string json) => JsonSerializer.Deserialize<List<TenantWorkflowStep>>(json, JsonOptions) ?? [];
    private static TenantWorkflowStep CurrentStep(TenantWorkflowInstance instance)
    {
        var steps = ReadSteps(instance.StepsJsonSnapshot);
        return steps.Count == 0 ? new("Unknown", "TenantAdmin") : steps[Math.Clamp(instance.CurrentStepIndex, 0, steps.Count - 1)];
    }
    private static WorkflowDefinitionView ToDefinitionView(TenantWorkflowDefinition item) => new(item.Id, item.Code, item.Name, item.Description,
        item.Version, item.Status, ReadSteps(item.StepsJson), item.CreatedAt, item.UpdatedAt);
    private static WorkflowInstanceView ToInstanceView(TenantWorkflowInstance item, IReadOnlyList<TenantWorkflowAction> actions) => new(
        item.Id, item.DefinitionId, item.DefinitionCode, item.DefinitionName, item.DefinitionVersion, ReadSteps(item.StepsJsonSnapshot),
        item.SubjectType, item.SubjectTitle, item.SubjectId, JsonSerializer.Deserialize<Dictionary<string, string?>>(item.ContextJson, JsonOptions) ?? [],
        item.Status, item.CurrentStepIndex, CurrentStep(item), item.StartedByUserId, item.StartedAt, item.CompletedAt,
        actions.Select(x => new WorkflowActionView(x.Id, x.StepIndex, x.StepName, x.Decision, x.Comment, x.ActorUserId, x.ActorRole, x.CreatedAt)).ToArray());
    private static string? CleanDescription(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static void Audit(TenantDbContext db, Guid tenantId, Guid userId, string action, string resource) =>
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = action, Resource = resource });

    private static async Task<IResult?> CheckAdvancedWorkflowLicenseAsync(PlatformDbContext db, Guid tenantId, CancellationToken ct)
    {
        var license = await db.TenantLicenses.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId, ct);
        if (license is null)
            return Results.Conflict(new { error = "Gelişmiş iş akışı tasarlamak için en az Medium lisansı gerekir.", code = "license.feature_unavailable", feature = "advancedWorkflow", requiredTier = "Medium", tier = "Small" });
        if (license.ExpiresAt <= DateTimeOffset.UtcNow)
            return Results.Conflict(new { error = "Firma lisansının süresi dolmuş. İş akışlarını düzenlemek için lisansı yenileyin.", code = "license.expired" });
        if (!LicenseTierCatalog.IsValidStoredLicense(license))
            return Results.Conflict(new { error = "Firma lisansı geçersiz. İş akışlarını düzenlemeden önce geçerli bir lisans etkinleştirin.", code = "license.invalid" });
        if (!LicenseTierCatalog.TryGet(license.Tier, out var policy))
            return Results.Conflict(new { error = "Firma lisansı geçersiz. İş akışlarını düzenlemeden önce geçerli bir lisans etkinleştirin.", code = "license.invalid" });
        if (!policy.AdvancedWorkflow)
            return Results.Conflict(new { error = "Gelişmiş iş akışı tasarlamak için en az Medium lisansı gerekir.", code = "license.feature_unavailable", feature = "advancedWorkflow", requiredTier = "Medium", tier = policy.Code });
        return null;
    }
    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 };
}

public sealed record WorkflowDefinitionWriteRequest(string? Code, string? Name, string? Description, IReadOnlyList<TenantWorkflowStep>? Steps);
public sealed record WorkflowStartRequest(string? SubjectType, string? SubjectTitle, Guid? SubjectId, IReadOnlyDictionary<string, string?>? Context);
public sealed record WorkflowDecisionRequest(string? Decision, string? Comment);
public sealed record WorkflowDefinitionView(Guid Id, string Code, string Name, string? Description, int Version, string Status,
    IReadOnlyList<TenantWorkflowStep> Steps, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);
public sealed record WorkflowActionView(Guid Id, int StepIndex, string StepName, string Decision, string? Comment, Guid ActorUserId,
    string ActorRole, DateTimeOffset CreatedAt);
public sealed record WorkflowInstanceView(Guid Id, Guid DefinitionId, string DefinitionCode, string DefinitionName, int DefinitionVersion,
    IReadOnlyList<TenantWorkflowStep> Steps, string SubjectType, string SubjectTitle, Guid? SubjectId, IReadOnlyDictionary<string, string?> Context,
    string Status, int CurrentStepIndex, TenantWorkflowStep CurrentStep, Guid StartedByUserId, DateTimeOffset StartedAt,
    DateTimeOffset? CompletedAt, IReadOnlyList<WorkflowActionView> Actions);
