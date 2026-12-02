using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Api.DocumentRules;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

internal static class PurchaseOrderTransitionEndpoints
{
    internal static void MapPurchaseOrderTransitionEndpoints(this WebApplication app)
    {
        var orders = app.MapGroup("/api/purchasing/orders").WithTags("SatÄ±nalma SipariÅŸleri").RequireAuthorization();
        orders.MapPost("/{id:guid}/approve", (Guid id, PurchaseOrderTransitionRequest? request, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
            RunAsync(id, true, request ?? new(), principal, db, ct));
        orders.MapPost("/{id:guid}/cancel", (Guid id, PurchaseOrderTransitionRequest? request, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
            RunAsync(id, false, request ?? new(), principal, db, ct));
    }

    private static async Task<IResult> RunAsync(Guid id, bool approve, PurchaseOrderTransitionRequest request, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
    {
        if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
        Guid? userId = Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var parsed) ? parsed : null;
        var transition = approve ? "onayla" : "iptal";
        var reason = request.Reason?.Trim();
        if (!approve && (string.IsNullOrWhiteSpace(reason) || reason.Length > 500))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["reason"] = ["Ä°ptal gerekÃ§esi 1â€“500 karakter olmalÄ±dÄ±r."] });

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var order = db.Database.IsRelational()
            ? await db.PurchaseOrders.FromSqlInterpolated($"SELECT * FROM [dbo].[PurchaseOrders] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(ct)
            : await db.PurchaseOrders.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (order is null) return Results.NotFound();
        if (request.RequestId is { } requestId && await db.TenantDocumentActivities.AnyAsync(x => x.TenantId == tenantId
                && x.DocumentType == DocumentActivityLog.PurchaseOrder && x.DocumentId == id && x.Transition == transition && x.RequestId == requestId, ct))
            return Results.Ok(new { order.Id, order.Code, Status = order.Status.ToString() });

        if (approve)
        {
            if (order.Status != PurchaseOrderStatus.Draft) return Results.Conflict(new { error = "YalnÄ±zca taslak satÄ±nalma sipariÅŸleri onaylanabilir; bekleyenler iÅŸ akÄ±ÅŸÄ± kararÄ±ndan sonuÃ§landÄ±rÄ±lÄ±r." });
            var lines = await db.PurchaseOrderLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.PurchaseOrderId == id).ToListAsync(ct);
            if (lines.Count is < 1 or > 200) return Results.Conflict(new { error = "SipariÅŸ 1â€“200 stok satÄ±rÄ± iÃ§ermelidir." });
            var lineItemIds = lines.Select(l => l.StockItemId).Distinct().ToArray();
            var activeItemIds = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && lineItemIds.Contains(x.Id)).Select(x => x.Id).ToListAsync(ct);
            if (activeItemIds.Count != lineItemIds.Length) return Results.Conflict(new { error = "SipariÅŸ satÄ±rlarÄ±ndaki stok kartlarÄ±ndan biri bulunamadÄ± veya pasif." });
            var missingField = await db.PurchaseOrderCustomFieldDefinitions.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && x.IsRequired
                && !db.PurchaseOrderCustomFieldValues.Any(v => v.TenantId == tenantId && v.PurchaseOrderId == id && v.DefinitionId == x.Id && v.Value != ""))
                .Select(x => x.Label).FirstOrDefaultAsync(ct);
            if (missingField is not null) return Results.Conflict(new { error = $"'{missingField}' alanÄ± zorunludur." });
            if (userId is null) return Results.Forbid();
            var outcome = await BusinessRuleEndpoints.ApplyPurchaseOrderDocumentRulesAsync(db, order, userId.Value, ct);
            if (outcome.Blocks.Count > 0) return Results.Conflict(new { error = outcome.Blocks[0].Message, code = "blocked" });
            if (outcome.Approvals.Count > 0)
            {
                order.Status = PurchaseOrderStatus.PendingApproval;
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "purchase-order.approval-requested", Resource = order.Code });
            }
            else
            {
                order.Status = PurchaseOrderStatus.Open;
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "purchase-order.approved", Resource = order.Code });
            }
            DocumentActivityLog.Add(db, tenantId, DocumentActivityLog.PurchaseOrder, id, transition,
                order.Status == PurchaseOrderStatus.PendingApproval ? "Onay bekleniyor" : "OnaylandÄ±", "core", "done", null, userId, request.RequestId);
        }
        else
        {
            if (order.Status is not (PurchaseOrderStatus.Draft or PurchaseOrderStatus.PendingApproval or PurchaseOrderStatus.Open))
                return Results.Conflict(new { error = "Bu durumdaki satÄ±nalma sipariÅŸi iptal edilemez." });
            if (await db.PurchaseReceipts.AnyAsync(x => x.TenantId == tenantId && x.PurchaseOrderId == id, ct)
                || await db.PurchaseInvoices.AnyAsync(x => x.TenantId == tenantId && x.PurchaseOrderId == id, ct))
                return Results.Conflict(new { error = "Mal kabul veya fatura kaydÄ± bulunan sipariÅŸ iptal edilemez. Ã–nce baÄŸlÄ± belgeleri iptal edin." });
            if (order.Status == PurchaseOrderStatus.PendingApproval)
            {
                var workflow = await db.TenantWorkflowInstances.Where(x => x.TenantId == tenantId && x.SubjectType == "PurchaseOrder" && x.SubjectId == id && x.Status == "Pending").ToListAsync(ct);
                foreach (var instance in workflow) { instance.Status = "Cancelled"; instance.CompletedAt = DateTimeOffset.UtcNow; }
            }
            order.Status = PurchaseOrderStatus.Cancelled;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "purchase-order.cancelled", Resource = AuditResourceSanitizer.Sanitize($"{order.Code}:{reason}") });
            DocumentActivityLog.Add(db, tenantId, DocumentActivityLog.PurchaseOrder, id, transition, "Ä°ptal edildi", "core", "done", reason, userId, request.RequestId);
        }
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "SipariÅŸ baÅŸka bir kullanÄ±cÄ± tarafÄ±ndan deÄŸiÅŸtirildi. Listeyi yenileyin." }); }
        await tx.CommitAsync(ct);
        return Results.Ok(new { order.Id, order.Code, Status = order.Status.ToString() });
    }
}

internal sealed record PurchaseOrderTransitionRequest(Guid? RequestId = null, string? Reason = null);

