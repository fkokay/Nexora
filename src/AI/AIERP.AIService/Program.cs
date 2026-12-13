using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using AIERP.AIService;
using AIERP.AIService.AI;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using AIERP.Observability;
using Microsoft.Data.SqlClient;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

const int MaxManualWorkspaceFileBytes = 900 * 1024;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddAierpHttpMetrics();
builder.Services.AddHostedService<PrometheusBusinessMetricsBridge>();
var jwtKey = builder.Configuration["Authentication:SigningKey"];
if (string.IsNullOrWhiteSpace(jwtKey) || Encoding.UTF8.GetByteCount(jwtKey) < 32) throw new InvalidOperationException("Authentication:SigningKey must be configured with at least 32 bytes.");
// Dedicated service keys, when set, must be strong and distinct: reusing the user-token key would let the
// Workspace Runner or Release Deployer mint user tokens (and each other's), which is what they exist to prevent.
var runnerServiceKey = builder.Configuration["WorkspaceRunner:SigningKey"];
var deployerServiceKey = builder.Configuration["ReleaseDeployer:SigningKey"];
foreach (var (name, value) in new[] { ("WorkspaceRunner:SigningKey", runnerServiceKey), ("ReleaseDeployer:SigningKey", deployerServiceKey) })
{
    if (string.IsNullOrEmpty(value)) continue;
    if (Encoding.UTF8.GetByteCount(value) < 32) throw new InvalidOperationException($"{name} must contain at least 32 bytes.");
    if (string.Equals(value, jwtKey, StringComparison.Ordinal)) throw new InvalidOperationException($"{name} must differ from Authentication:SigningKey.");
}
if (!string.IsNullOrEmpty(runnerServiceKey) && string.Equals(runnerServiceKey, deployerServiceKey, StringComparison.Ordinal))
    throw new InvalidOperationException("WorkspaceRunner:SigningKey and ReleaseDeployer:SigningKey must differ.");
var connectionString = builder.Configuration.GetConnectionString("Platform") ?? throw new InvalidOperationException("ConnectionStrings:Platform is required.");
DatabaseIsolationConfiguration.RequireEnabled(builder.Configuration, "AI Development Service", "AIStudio");
DatabaseIsolationConfiguration.RequireTenantCredentialIsolation("AI Development Service", builder.Configuration);
var studioConnection = builder.Configuration.GetConnectionString("AIStudio")!;
builder.Services.AddDbContext<PlatformDbContext>(o => o.UseSqlServer(connectionString));
builder.Services.AddMemoryCache();
builder.Services.AddHttpContextAccessor();
builder.Services.AddVaultTenantSqlCredentialReader(options =>
{
    if (Uri.TryCreate(builder.Configuration["Vault:Address"], UriKind.Absolute, out var address)) options.Address = address;
    options.Mount = builder.Configuration["Vault:Mount"] ?? "secret";
    options.RoleId = DeploymentSecretConfiguration.GetValue(builder.Configuration, "Vault:TenantSqlCredentialReader:RoleId") ?? "";
    options.SecretId = DeploymentSecretConfiguration.GetValue(builder.Configuration, "Vault:TenantSqlCredentialReader:SecretId") ?? "";
    options.AllowHttpForLocalDevelopment = builder.Configuration.GetValue<bool>("Vault:AllowHttpForLocalDevelopment");
});
builder.Services.AddDbContext<AIStudioDbContext>((services, options) =>
{
    var http = services.GetRequiredService<IHttpContextAccessor>().HttpContext;
    options.UseSqlServer(TenantDatabaseRouting.ResolveStudio(http));
});
builder.Services.AddScoped<IAIStudioMigrationReadinessChecker, AIStudioMigrationReadinessChecker>();
builder.Services.AddHostedService<StudioKnowledgeRetentionWorker>();
builder.Services.AddScoped<IAuditExecutionContext>(services =>
{
    var user = services.GetRequiredService<IHttpContextAccessor>().HttpContext?.User;
    return new AuditExecutionContext(
        Guid.TryParse(user?.FindFirstValue("tenant_id"), out var tenantId) ? tenantId : null,
        Guid.TryParse(user?.FindFirstValue("sub"), out var userId) ? userId : null,
        "studio-api");
});
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
    ValidateIssuer = true, ValidIssuer = builder.Configuration["Authentication:Issuer"] ?? "AIERP",
    ValidateAudience = true, ValidAudience = builder.Configuration["Authentication:Audience"] ?? "AIERP",
    ValidateIssuerSigningKey = true, IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
    ValidateLifetime = true, ClockSkew = TimeSpan.FromSeconds(30), NameClaimType = "name", RoleClaimType = "role"
    };
});
builder.Services.AddScoped<IPlatformPermissionAuthorizer, PlatformPermissionAuthorizer>();
builder.Services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
builder.Services.AddAuthorization(options => options.DefaultPolicy = new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder()
    .RequireAuthenticatedUser().AddRequirements(new PermissionRequirement()).Build());
builder.Services.AddHttpClient("workspace-runner", client => client.Timeout = TimeSpan.FromMinutes(4));
builder.Services.AddHttpClient("platform-api", client =>
{
    client.BaseAddress = new Uri(builder.Configuration["PlatformApi:BaseUrl"] ?? "http://platform-api:8080");
    client.Timeout = TimeSpan.FromSeconds(15);
});
builder.Services.AddHttpClient("release-deployer", client => client.Timeout = TimeSpan.FromMinutes(25));
builder.Services.AddHttpClient<GitHubAppInstallationTokenProvider>(client => client.Timeout = TimeSpan.FromSeconds(20));
builder.Services.AddHttpClient("github-api", client =>
{
    client.BaseAddress = new Uri("https://api.github.com/");
    client.Timeout = TimeSpan.FromSeconds(30);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("AIERP-Development-Studio/1.0");
    client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
    client.DefaultRequestHeaders.TryAddWithoutValidation("X-GitHub-Api-Version", "2022-11-28");
});
builder.Services.AddHttpClient<IAIModelProvider, OpenAIResponsesProvider>(client => client.Timeout = TimeSpan.FromMinutes(2));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("ai-architect", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 5, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    options.AddPolicy("ai-developer", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 3, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    options.AddPolicy("ai-tester", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 3, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    options.AddPolicy("ai-database-engineer", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 3, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    options.AddPolicy("ai-chat", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 15, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    options.AddPolicy("workspace-write", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    options.AddPolicy("workspace-read", context => RateLimitPartition.GetFixedWindowLimiter(
        context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    options.AddPolicy("github-webhook", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
    // Anonymous GitHub setup callback: keep installation id guessing impractical.
    options.AddPolicy("github-setup-callback", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true }));
});
var frontendOrigins = builder.Configuration.GetSection("Frontend:Origins").Get<string[]>() ?? [builder.Configuration["Frontend:Origin"] ?? "http://localhost:5173"];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins(frontendOrigins).AllowAnyHeader().AllowAnyMethod()));
var app = builder.Build(); app.UseMiddleware<StudioTraceMiddleware>(); app.UseAierpSecurityHeaders(); app.UseAierpHttpMetrics(); app.UseCors(); app.UseAuthentication();
app.Use(async (context, next) =>
{
    // Health performs its own bounded catalog/sample probe and must not be
    // redirected through caller-tenant routing before the endpoint can run.
    if (context.Request.Path.Equals("/health", StringComparison.OrdinalIgnoreCase))
    {
        await next();
        return;
    }
    if (context.Request.Path.Equals("/studio/github/setup-callback", StringComparison.OrdinalIgnoreCase))
    {
        var state = context.Request.Query["state"].ToString();
        if (!GitHubSetupState.TryGetTenantId(state, jwtKey, out var callbackTenantId))
        {
            var studioUrl = builder.Configuration["GitHub:StudioRedirectUrl"] ?? "https://nexorastudio.ozgurteknolojiyazilim.com/?app=studio";
            context.Response.Redirect(QueryHelpers.AddQueryString(studioUrl, "github", "invalid"));
            return;
        }
        context.Items[TenantDatabaseRouting.GitHubCallbackTenantIdKey] = callbackTenantId;
    }
    await TenantDatabaseRouting.ResolveAIStudioRequestAsync(context, app.Services, studioConnection);
    if (context.Items.ContainsKey(TenantDatabaseRouting.TenantSelectionRequiredKey))
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new { error = "tenant_selection_required", message = "Select an active company before accessing Studio data." });
        return;
    }
    if (context.Items.ContainsKey("AIERP.AIStudioDatabaseUnavailable"))
    {
        context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        await context.Response.WriteAsJsonAsync(new { error = "studio_database_not_ready", message = "AIStudio database provisioning has not completed." });
        return;
    }
    await next();
});
app.UseAuthorization();
app.Use(async (context, next) =>
{
    if (!context.Request.Path.Equals("/health", StringComparison.OrdinalIgnoreCase)
        && AIStudioMigrationReadinessResult.ShouldCheckRequest(context.Request.Path, context.GetEndpoint())
        && context.Items.ContainsKey(TenantDatabaseRouting.StudioConnectionItemKey))
    {
        AIStudioMigrationReadinessResult readiness;
        try
        {
            var studioDb = context.RequestServices.GetRequiredService<AIStudioDbContext>();
            readiness = await context.RequestServices.GetRequiredService<IAIStudioMigrationReadinessChecker>()
                .CheckAsync(studioDb, context.RequestAborted);
        }
        catch (Exception) when (!context.RequestAborted.IsCancellationRequested)
        {
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await context.Response.WriteAsJsonAsync(new
            {
                error = "studio_migration_check_failed",
                message = "AIStudio schema readiness could not be checked. Ask the operator to verify database access and migration history."
            });
            return;
        }
        if (!readiness.Ready)
        {
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await context.Response.WriteAsJsonAsync(new
            {
                error = "studio_migrations_pending",
                message = "AIStudio schema migrations are not current. Ask the operator to apply the deployment migration bundle.",
                requiredMigration = readiness.RequiredMigration
            });
            return;
        }
    }
    await next();
});
// After the migration-readiness gate so an un-migrated Studio DB yields 503, not a failed role lookup.
app.UseStudioDeveloperGuard();
app.UseRateLimiter();
app.MapGet("/health", async (PlatformDbContext platformDb, IConfiguration configuration,
    ITenantSqlCredentialReader credentialReader,
    IAIStudioMigrationReadinessChecker migrationReadinessChecker, CancellationToken cancellationToken) =>
{
    try
    {
        if (!await platformDb.Database.CanConnectAsync(cancellationToken))
            return Results.Json(new { status = "not_ready", service = "ai-development-service", scope = "platform-database-only", dependency = "platform-database" }, statusCode: StatusCodes.Status503ServiceUnavailable);
        var tenantIds = await platformDb.Tenants.AsNoTracking().Where(x => x.ArchivedAt == null).Select(x => x.Id).OrderBy(x => x).ToListAsync(cancellationToken);
        var studioStates = await platformDb.DatabaseSeparationComponentStates.AsNoTracking()
            .Where(x => x.Component.StartsWith("AIStudio:"))
            .ToDictionaryAsync(x => x.Component, cancellationToken);
        if (tenantIds.Count == 0)
        {
            var legacySharedState = await platformDb.DatabaseSeparationComponentStates.AsNoTracking()
                .AnyAsync(x => x.Component == "AIStudio", cancellationToken);
            if (legacySharedState)
                return Results.Json(new { status = "not_ready", service = "ai-development-service", scope = "platform-and-legacy-studio-catalog", dependency = "legacy-shared-studio-catalog" }, statusCode: StatusCodes.Status503ServiceUnavailable);
            return Results.Ok(new { status = "ready", service = "ai-development-service", scope = "platform-database-only-no-tenants", dependencies = new[] { "platform-database" } });
        }

        Guid? firstReadyTenant = null;
        foreach (var tenantId in tenantIds)
        {
            var component = TenantDatabaseRouting.StudioComponentKey(tenantId);
            var expectedDatabase = TenantSqlCredentialPath.DatabaseName(tenantId, TenantSqlDatabaseComponent.AiStudio);
            if (!studioStates.TryGetValue(component, out var state)
                || state.State != TenantDatabaseProvisioningState.Ready
                || state.DatabaseName != expectedDatabase)
                return Results.Json(new { status = "not_ready", service = "ai-development-service", scope = "platform-and-all-tenant-studio-catalogs", dependency = "tenant-studio-catalog" }, statusCode: StatusCodes.Status503ServiceUnavailable);
            firstReadyTenant ??= tenantId;
        }

        var healthTenantId = firstReadyTenant!.Value;
        var credential = await credentialReader.ReadAsync(healthTenantId, TenantSqlDatabaseComponent.AiStudio,
            TenantSqlCredentialPath.ForTenant(healthTenantId, TenantSqlDatabaseComponent.AiStudio), cancellationToken);
        var connection = TenantDatabaseRouting.BuildComponentConnectionString(studioConnection, healthTenantId,
            TenantSqlDatabaseComponent.AiStudio, credential);
        var studioOptions = new DbContextOptionsBuilder<AIStudioDbContext>().UseSqlServer(connection).Options;
        await using var healthStudio = new AIStudioDbContext(studioOptions);
        var migrationReadiness = await migrationReadinessChecker.CheckAsync(healthStudio, cancellationToken);
        if (!migrationReadiness.Ready)
            return Results.Json(new
            {
                status = "not_ready", service = "ai-development-service", scope = "platform-all-tenant-catalogs-plus-one-studio-sample", dependency = "studio-migrations",
                requiredMigration = migrationReadiness.RequiredMigration
            }, statusCode: StatusCodes.Status503ServiceUnavailable);
        return Results.Ok(new
        {
            status = "ready", service = "ai-development-service",
            scope = "platform-all-tenant-catalogs-plus-one-studio-sample",
            dependencies = new[] { "platform-database", "all-tenant-studio-catalogs", "sample-tenant-vault-credential", "sample-tenant-studio-database", "sample-tenant-studio-migrations" }
        });
    }
    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
    {
        throw;
    }
    catch
    {
        return Results.Json(new { status = "not_ready", service = "ai-development-service", scope = "platform-and-sample-studio-probe", dependency = "database-or-credential-provider" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
});
app.MapGitHubWebhook(async (context, webhook, deliveryId, cancellationToken) =>
{
    var configuration = context.RequestServices.GetRequiredService<IConfiguration>();
    var platformDb = context.RequestServices.GetRequiredService<PlatformDbContext>();
    var studioConnection = configuration.GetConnectionString("AIStudio")!;
    var credentialReader = context.RequestServices.GetRequiredService<ITenantSqlCredentialReader>();
    var components = await platformDb.DatabaseSeparationComponentStates.AsNoTracking()
        .Where(x => x.Component.StartsWith("AIStudio:") && x.State == TenantDatabaseProvisioningState.Ready)
        .Select(x => new { x.Component, x.DatabaseName })
        .ToListAsync(cancellationToken);
    var changed = 0;
    foreach (var component in components)
    {
        var suffix = component.Component["AIStudio:".Length..];
        if (!Guid.TryParseExact(suffix, "N", out var tenantId)
            || TenantDatabaseRouting.StudioComponentKey(tenantId) != component.Component
            || TenantSqlCredentialPath.DatabaseName(tenantId, TenantSqlDatabaseComponent.AiStudio) != component.DatabaseName)
            return Results.Problem("AI Studio tenant catalog is not ready to process GitHub events.", statusCode: StatusCodes.Status503ServiceUnavailable);
        var secretReference = TenantSqlCredentialPath.ForTenant(tenantId, TenantSqlDatabaseComponent.AiStudio);
        var credential = await credentialReader.ReadAsync(tenantId, TenantSqlDatabaseComponent.AiStudio,
            secretReference, cancellationToken);
        var connection = TenantDatabaseRouting.BuildComponentConnectionString(studioConnection, tenantId,
            TenantSqlDatabaseComponent.AiStudio, credential);
        var studioOptions = new DbContextOptionsBuilder<AIStudioDbContext>().UseSqlServer(connection).Options;
        await using var studioDb = new AIStudioDbContext(studioOptions);
        changed += await GitHubPullRequestStateSynchronizer.ApplyAsync(studioDb, webhook, deliveryId, cancellationToken);
    }
    return Results.Ok(new { updated = changed });
}).RequireRateLimiting("github-webhook");
app.MapGet("/studio/capabilities", async (ClaimsPrincipal user, IConfiguration configuration, PlatformDbContext platformDb) =>
{
    if (!TryScope(user, out var tenantId, out _)) return Results.Forbid();
    var settings = await platformDb.TenantAIProviderSettings.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId);
    var nvidiaSelected = settings is null
        ? string.Equals(configuration["AI:Provider"], "NVIDIA", StringComparison.OrdinalIgnoreCase)
        : settings.Provider == "NVIDIA";
    var aiConfigured = settings is not null
        ? (nvidiaSelected ? !string.IsNullOrWhiteSpace(settings.NvidiaKeyCipherText) && !string.IsNullOrWhiteSpace(settings.NvidiaModel)
            : !string.IsNullOrWhiteSpace(settings.OpenAIKeyCipherText))
        : nvidiaSelected
            ? !string.IsNullOrWhiteSpace(configuration["AI:Nvidia:ApiKey"]) && !string.IsNullOrWhiteSpace(configuration["AI:Nvidia:Model"])
            : !string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"]);
    return Results.Ok(new { aiConfigured });
}).RequireAuthorization();
app.MapStudioAccessEndpoints();
var studio = app.MapGroup("/studio/requests").RequireAuthorization();
studio.MapGet("/", async (Guid? projectId, ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var isTenantAdmin = user.IsInRole("TenantAdmin");
    var requests = await db.DevelopmentRequests.AsNoTracking().Where(x => x.TenantId == tenantId && !x.Status.StartsWith("Test") && (!projectId.HasValue || x.ProjectId == projectId) &&
            (x.ProjectId == null || isTenantAdmin || (x.Project!.IsActive && x.Project.AccessGrants.Any(a => a.UserId == userId))))
        .OrderByDescending(x => x.CreatedAt)
        .Take(100)
        .Select(x => new RequestView(x.Id, x.Title, x.Description, x.Status, x.CreatedAt, x.ProjectId, x.Project == null ? null : x.Project.Name,
            x.Status == "Submitted" && (isTenantAdmin || x.CreatedByUserId == userId), x.CreatedByUserId == userId, DevelopmentRequestStages.New)).ToListAsync();
    // One batched query for the whole page: request -> workspace request -> candidate -> version -> package -> deployment.
    var requestIds = requests.Select(x => x.Id).ToList();
    var reached = await (from w in db.DevelopmentWorkspaceRequests.AsNoTracking()
            join c in db.ReleaseCandidateRecords.AsNoTracking() on w.Id equals c.WorkspaceRequestId
            join v in db.StudioReleaseVersionRecords.AsNoTracking() on c.Id equals v.ReleaseCandidateId
            join p in db.StudioReleasePackageRecords.AsNoTracking() on v.Id equals p.ReleaseVersionId
            join d in db.StudioReleaseDeploymentRecords.AsNoTracking() on p.Id equals d.ReleasePackageId
            where w.TenantId == tenantId && w.DevelopmentRequestId != null && requestIds.Contains(w.DevelopmentRequestId.Value)
                && c.TenantId == tenantId && v.TenantId == tenantId && p.TenantId == tenantId && d.TenantId == tenantId
                && (d.Status == StudioReleaseDeploymentRules.Succeeded || d.Status == StudioReleaseDeploymentRules.Superseded)
            select new { RequestId = w.DevelopmentRequestId!.Value, d.Environment, d.Status }).ToListAsync();
    var stages = reached.GroupBy(x => x.RequestId)
        .ToDictionary(g => g.Key, g => DevelopmentRequestStages.Derive(g.Select(x => (x.Environment, x.Status))));
    return Results.Ok(requests.Select(x => stages.TryGetValue(x.Id, out var stage) ? x with { Stage = stage } : x).ToList());
});
studio.MapPost("/", async (CreateRequest body, ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var title = body.Title?.Trim(); var description = body.Description?.Trim();
    if (string.IsNullOrWhiteSpace(title) || title.Length > 180 || string.IsNullOrWhiteSpace(description) || description.Length > 8000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["Title and description are required; title must be at most 180 and description at most 8000 characters."] });
    DevelopmentProject? project = null;
    if (body.ProjectId is { } projectId)
    {
        project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
            .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive);
        if (project is null) return Results.NotFound(new { error = "Proje bulunamadı veya etkin değil." });
        var canContribute = user.IsInRole("TenantAdmin") || project.AccessGrants.Any(x => x.UserId == userId && x.AccessLevel is "Contributor" or "Maintainer");
        if (!canContribute) return Results.Forbid();
    }
    var request = new DevelopmentRequest { TenantId = tenantId, ProjectId = project?.Id,
        CreatedByUserId = userId, Title = title, Description = description };
    db.DevelopmentRequests.Add(request); db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.request.created", Resource = request.Id.ToString() });
    await db.SaveChangesAsync();
    return Results.Created($"/studio/requests/{request.Id}", new RequestView(request.Id, request.Title, request.Description,
        request.Status, request.CreatedAt, request.ProjectId, project?.Name, true, true, DevelopmentRequestStages.New));
});
studio.MapPut("/{requestId:guid}", async (Guid requestId, UpdateRequest body, ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var request = await db.DevelopmentRequests.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == requestId);
    if (request is null) return Results.NotFound();
    if (!user.IsInRole("TenantAdmin") && request.CreatedByUserId != userId) return Results.Forbid();
    if (request.Status != "Submitted") return Results.Conflict(new { error = "Yalnızca henüz işleme alınmamış talepler düzenlenebilir." });

    var title = body.Title?.Trim();
    var description = body.Description?.Trim();
    if (string.IsNullOrWhiteSpace(title) || title.Length > 180 || string.IsNullOrWhiteSpace(description) || description.Length > 8000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["Title and description are required; title must be at most 180 and description at most 8000 characters."] });

    DevelopmentProject? project = null;
    if (body.ProjectId is { } projectId)
    {
        project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
            .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive);
        if (project is null) return Results.NotFound(new { error = "Proje bulunamadı veya etkin değil." });
        var canContribute = user.IsInRole("TenantAdmin") || project.AccessGrants.Any(x => x.UserId == userId && x.AccessLevel is "Contributor" or "Maintainer");
        if (!canContribute) return Results.Forbid();
    }

    request.Title = title;
    request.Description = description;
    request.ProjectId = project?.Id;
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.request.updated", Resource = request.Id.ToString() });
    await db.SaveChangesAsync();
    return Results.Ok(new RequestView(request.Id, request.Title, request.Description, request.Status, request.CreatedAt, request.ProjectId, project?.Name, true, request.CreatedByUserId == userId, DevelopmentRequestStages.New));
});
studio.MapDelete("/{requestId:guid}", async (Guid requestId, ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var request = await db.DevelopmentRequests.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == requestId);
    if (request is null) return Results.NotFound();
    if (!user.IsInRole("TenantAdmin") && request.CreatedByUserId != userId) return Results.Forbid();
    if (request.Status != "Submitted") return Results.Conflict(new { error = "Yalnızca henüz işleme alınmamış talepler silinebilir." });

    var linkedWorkspaces = await db.DevelopmentWorkspaceRequests
        .Where(x => x.TenantId == tenantId && x.DevelopmentRequestId == requestId).ToListAsync();
    foreach (var workspace in linkedWorkspaces) workspace.DevelopmentRequestId = null;
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.request.deleted", Resource = request.Id.ToString() });
    db.DevelopmentRequests.Remove(request);
    await db.SaveChangesAsync();
    return Results.NoContent();
});
var projects = app.MapGroup("/studio/projects").RequireAuthorization();
app.MapGet("/studio/modules/active", async (ClaimsPrincipal user, PlatformDbContext platformDb, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out _)) return Results.Forbid();
    var moduleCodes = await platformDb.TenantModuleActivations.AsNoTracking().Where(x => x.TenantId == tenantId)
        .OrderBy(x => x.ModuleCode).Select(x => x.ModuleCode).Distinct().ToListAsync(cancellationToken);
    return Results.Ok(moduleCodes);
}).RequireAuthorization().WithMetadata(StudioSelfAuthorizedEndpoint.Instance).RequireRateLimiting("workspace-write");
projects.MapGet("/", async (ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var isTenantAdmin = user.IsInRole("TenantAdmin");
    var rows = await db.DevelopmentProjects.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.IsActive && (isTenantAdmin || x.AccessGrants.Any(a => a.UserId == userId)))
        .OrderBy(x => x.Name)
        .Select(x => new
        {
            project = x,
            accessLevel = isTenantAdmin ? "TenantAdmin" : x.AccessGrants.Where(a => a.UserId == userId).Select(a => a.AccessLevel).FirstOrDefault()
        }).ToListAsync();
    return Results.Ok(rows.Select(x => new ProjectView(x.project.Id, x.project.Name, x.project.RepositoryUrl,
        x.project.DefaultBranch, x.accessLevel ?? "Viewer", x.project.CreatedAt, x.project.GitHubInstallationId is not null)));
});
projects.MapGet("/{id:guid}/module-source-mappings", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var mappings = await db.StudioModuleSourceMappings.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == id).OrderBy(x => x.ModuleCode).ToListAsync(cancellationToken);
    return Results.Ok(mappings.Select(x => new ModuleSourceMappingView(x.Id, x.ModuleCode, x.ProjectId,
        project.Name, project.RepositoryUrl, x.Ref, JsonSerializer.Deserialize<string[]>(x.PathAllowlistJson) ?? [], x.CreatedAt)));
}).RequireRateLimiting("workspace-write");
projects.MapPost("/module-source-mappings", async (CreateModuleSourceMapping body, ClaimsPrincipal user, AIStudioDbContext db,
    PlatformDbContext platformDb, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.MappingConfirmed || body.ProjectId == Guid.Empty || !IsValidStudioModuleCode(body.ModuleCode) || !IsValidBranchName(body.Ref) ||
        !TryNormalizeModulePathAllowlist(body.PathAllowlist, out var paths))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["mapping"] = ["Etkin modül kodu, geçerli ref ve güvenli göreli path allowlist girin (1–32 path)."] });
    var moduleCode = body.ModuleCode!;
    var reference = body.Ref!.Trim();
    var project = await db.DevelopmentProjects.Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == body.ProjectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (!await platformDb.TenantModuleActivations.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.ModuleCode == moduleCode, cancellationToken))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["moduleCode"] = ["Bu modül kodu etkin tenant modülleri arasında bulunamadı."] });
    var mapping = await db.StudioModuleSourceMappings.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ModuleCode == moduleCode, cancellationToken);
    if (mapping is not null && mapping.ProjectId != project.Id)
        return Results.Conflict(new
        {
            error = "Bu modül başka bir Studio projesine eşlenmiş. Eşlemeyi düzenlemek için mevcut projeyi açıp aynı modül kodunu kaydedin; modülü yeni projeye taşımak için önce mevcut projedeki eşlemeyi kaldırın."
        });
    var created = mapping is null;
    if (mapping is null)
    {
        mapping = new StudioModuleSourceMapping { TenantId = tenantId, ModuleCode = moduleCode, CreatedByUserId = userId };
        db.StudioModuleSourceMappings.Add(mapping);
    }
    mapping.ProjectId = project.Id;
    mapping.Ref = reference;
    mapping.PathAllowlistJson = JsonSerializer.Serialize(paths);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId,
        Action = created ? "studio.module-source-mapping.created" : "studio.module-source-mapping.updated", Resource = mapping.ModuleCode });
    try { await db.SaveChangesAsync(cancellationToken); }
    catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Results.Conflict(new { error = "Bu modül için eşleme başka bir istek tarafından oluşturuldu. Listeyi yenileyip mevcut eşlemeyi inceleyin; farklı projeye taşımak için mevcut projedeki eşlemeyi kaldırın." }); }
    return Results.Ok(new ModuleSourceMappingView(mapping.Id, mapping.ModuleCode, project.Id, project.Name, project.RepositoryUrl,
        mapping.Ref, paths, mapping.CreatedAt));
}).RequireRateLimiting("workspace-write");
projects.MapDelete("/module-source-mappings/{mappingId:guid}", async (Guid mappingId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var mapping = await db.StudioModuleSourceMappings.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == mappingId, cancellationToken);
    if (mapping is null) return Results.NotFound();
    var project = await db.DevelopmentProjects.Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == mapping.ProjectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    db.StudioModuleSourceMappings.Remove(mapping);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.module-source-mapping.deleted", Resource = mapping.ModuleCode });
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireRateLimiting("workspace-write");
projects.MapGet("/{id:guid}/branches", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider githubTokens, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    string? installationToken;
    try { installationToken = await CreateGitHubReadTokenAsync(project.RepositoryUrl, project.GitHubInstallationId, githubTokens, cancellationToken); }
    catch (GitHubAppConfigurationException) { return Results.Problem("Özel GitHub deposu için GitHub App yetkilendirmesi yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu depo için yetki veremedi. Kurulumu ve depo erişimini kontrol edin.", statusCode: StatusCodes.Status403Forbidden); }
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, "/internal/projects/branches")
        {
            Content = JsonContent.Create(new RunnerProjectBranchesRequest(id, project.RepositoryUrl))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateProjectRunnerToken(configuration, id, "workspace.list-branches"));
        if (installationToken is not null) message.Headers.TryAddWithoutValidation("X-GitHub-Installation-Token", installationToken);
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.BadRequest)
            return Results.Problem("Depo dalları okunamadı. Depo ve dal erişimini kontrol edin.", statusCode: StatusCodes.Status422UnprocessableEntity);
        if (!response.IsSuccessStatusCode)
            return Results.Problem("Workspace Runner depo dallarını sağlayamadı.", statusCode: (int)response.StatusCode is >= 500 and <= 599 ? (int)response.StatusCode : StatusCodes.Status502BadGateway);
        var result = await response.Content.ReadFromJsonAsync<RunnerProjectBranchesResponse>(cancellationToken: cancellationToken);
        if (result is null || result.Branches.Count > 200 || result.Branches.Any(branch => !IsValidBranchName(branch)) ||
            !IsValidBranchName(result.DefaultBranch) || !result.Branches.Contains(result.DefaultBranch!, StringComparer.Ordinal))
            return Results.Problem("Workspace Runner geçersiz dal listesi döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        if (!string.Equals(project.DefaultBranch, result.DefaultBranch, StringComparison.Ordinal))
        {
            var previousDefaultBranch = project.DefaultBranch;
            project.DefaultBranch = result.DefaultBranch!;
            db.AuditEvents.Add(new AuditEvent
            {
                TenantId = tenantId,
                UserId = userId,
                Action = "studio.project.default-branch.synced",
                Resource = $"{id}:{previousDefaultBranch}->{result.DefaultBranch}"
            });
        }
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.project.branches.listed", Resource = id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new ProjectBranchesView(result.DefaultBranch!, result.Branches));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Depo dal listesi isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz dal listesi döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
projects.MapPost("/{id:guid}/github/authorization", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var slug = configuration["GitHub:AppSlug"]?.Trim();
    var callback = configuration["GitHub:SetupCallbackUrl"]?.Trim();
    if (string.IsNullOrWhiteSpace(slug) || slug.Length > 100 || slug.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-') ||
        !Uri.TryCreate(callback, UriKind.Absolute, out var callbackUri) ||
        (callbackUri.Scheme != Uri.UriSchemeHttps && !(callbackUri.Scheme == Uri.UriSchemeHttp && callbackUri.IsLoopback)))
        return Results.Problem("GitHub App bağlantısı yönetici tarafından bir kez yapılandırılmalıdır.", statusCode: StatusCodes.Status503ServiceUnavailable);
    var randomState = GitHubSetupState.Create(tenantId, jwtKey);
    var stateHash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(randomState)));
    var now = DateTimeOffset.UtcNow;
    await db.GitHubInstallationAuthorizationStates.Where(x => x.ExpiresAt <= now || x.ConsumedAt != null).ExecuteDeleteAsync(cancellationToken);
    db.GitHubInstallationAuthorizationStates.Add(new GitHubInstallationAuthorizationState
    {
        TenantId = tenantId, ProjectId = id, UserId = userId, StateHash = stateHash, ExpiresAt = now.AddMinutes(10)
    });
    await db.SaveChangesAsync(cancellationToken);
    var authorizationUrl = QueryHelpers.AddQueryString($"https://github.com/apps/{Uri.EscapeDataString(slug)}/installations/new", "state", randomState);
    return Results.Ok(new { authorizationUrl, expiresAt = now.AddMinutes(10) });
}).RequireAuthorization().RequireRateLimiting("workspace-write");
projects.MapDelete("/{id:guid}/github/authorization", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    project.GitHubInstallationId = null;
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.project.github.authorization.revoked", Resource = id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/github/setup-callback", async (long? installation_id, string? setup_action, string? state,
    AIStudioDbContext db, PlatformDbContext platformDb, GitHubAppInstallationTokenProvider tokenProvider,
    IConfiguration configuration, ILogger<AIServiceEntryPointMarker> logger, CancellationToken cancellationToken) =>
{
    var studioUrl = configuration["GitHub:StudioRedirectUrl"] ?? "http://localhost:5174/?app=studio";
    string Return(string outcome, Guid? projectId = null) => QueryHelpers.AddQueryString(studioUrl,
        new Dictionary<string, string?> { ["github"] = outcome, ["projectId"] = projectId?.ToString("D") });
    if (installation_id is null or <= 0 || setup_action is not ("install" or "update") || string.IsNullOrWhiteSpace(state) || state.Length > 200)
        return Results.Redirect(Return("invalid"));
    try
    {
        var stateHash = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(state)));
        var now = DateTimeOffset.UtcNow;
        var authorization = await db.GitHubInstallationAuthorizationStates.AsNoTracking()
            .SingleOrDefaultAsync(x => x.StateHash == stateHash && x.ExpiresAt > now && x.ConsumedAt == null, cancellationToken);
        if (authorization is null) return Results.Redirect(Return("expired"));
        // A state is single-use whatever the outcome, so a failed attempt with a guessed
        // installation id cannot be retried with the same state.
        var consumed = await db.GitHubInstallationAuthorizationStates.Where(x => x.Id == authorization.Id && x.ExpiresAt > now && x.ConsumedAt == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.ConsumedAt, now), cancellationToken);
        if (consumed != 1) return Results.Redirect(Return("expired"));
        var project = await db.DevelopmentProjects.Include(x => x.AccessGrants)
            .SingleOrDefaultAsync(x => x.TenantId == authorization.TenantId && x.Id == authorization.ProjectId && x.IsActive, cancellationToken);
        var membership = await platformDb.TenantMemberships.Include(x => x.User)
            .SingleOrDefaultAsync(x => x.TenantId == authorization.TenantId && x.UserId == authorization.UserId, cancellationToken);
        if (project is null || membership?.User.IsActive != true ||
            (membership.Role != "TenantAdmin" && !project.AccessGrants.Any(x => x.UserId == authorization.UserId && x.AccessLevel == "Maintainer")))
            return Results.Redirect(Return("not-authorized", authorization.ProjectId));

        var repository = GetGitHubRepositoryIdentifier(project.RepositoryUrl);
        if (repository is null) return Results.Redirect(Return("unsupported", project.Id));
        _ = await tokenProvider.CreateRepositoryReadTokenAsync(installation_id.Value, repository, cancellationToken);
        project.GitHubInstallationId = installation_id.Value;
        db.AuditEvents.Add(new AuditEvent { TenantId = authorization.TenantId, UserId = authorization.UserId, Action = "studio.project.github.authorization.connected", Resource = project.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Redirect(Return("connected", project.Id));
    }
    catch (GitHubAppConfigurationException) { return Results.Redirect(Return("not-configured")); }
    catch (GitHubIntegrationException) { return Results.Redirect(Return("repository-access-denied")); }
    catch (HttpRequestException) { return Results.Redirect(Return("repository-access-denied")); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Redirect(Return("repository-access-denied")); }
    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested) { throw; }
    catch (Exception exception)
    {
        logger.LogError("GitHub App setup callback failed ({FailureType}); sensitive callback parameters were omitted.", exception.GetType().Name);
        return Results.Redirect(Return("setup-failed"));
    }
}).AllowAnonymous().RequireRateLimiting("github-setup-callback");
projects.MapPost("/", async (CreateProject body, ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!user.IsInRole("TenantAdmin")) return Results.Forbid();
    var errors = ValidateProject(body);
    if (errors.Count > 0) return Results.ValidationProblem(errors);
    var name = body.Name!.Trim();
    if (await db.DevelopmentProjects.AnyAsync(x => x.TenantId == tenantId && x.Name == name))
        return Results.Conflict(new { error = "Bu adla kayıtlı bir proje zaten var." });
    var url = NormalizeRepositoryUrl(body.RepositoryUrl!);
    var project = new DevelopmentProject { TenantId = tenantId, CreatedByUserId = userId, Name = name,
        RepositoryUrl = url, DefaultBranch = body.DefaultBranch!.Trim() };
    db.DevelopmentProjects.Add(project);
    db.DevelopmentProjectAccesses.Add(new DevelopmentProjectAccess { TenantId = tenantId, Project = project,
        UserId = userId, GrantedByUserId = userId, AccessLevel = "Maintainer" });
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.project.registered", Resource = project.Id.ToString() });
    try { await db.SaveChangesAsync(); }
    catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Results.Conflict(new { error = "Proje adı eşzamanlı olarak başka bir kayıtta kullanıldı." }); }
    return Results.Created($"/studio/projects/{project.Id}", new ProjectView(project.Id, project.Name, project.RepositoryUrl,
        project.DefaultBranch, "Maintainer", project.CreatedAt, false));
});
projects.MapGet("/{id:guid}/members", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.IsActive);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var grants = await db.DevelopmentProjectAccesses.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == id).ToListAsync();
    var memberIds = grants.Select(x => x.UserId).Distinct().ToArray();
    var users = await platformDb.Users.AsNoTracking().Where(x => memberIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Email);
    return Results.Ok(grants.Where(x => users.ContainsKey(x.UserId)).Select(x => new ProjectMemberView(x.UserId, users[x.UserId], x.AccessLevel, x.GrantedAt)).OrderBy(x => x.Email));
});
projects.MapPost("/{id:guid}/members", async (Guid id, GrantProjectAccess body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var accessLevel = body.AccessLevel?.Trim();
    var email = body.Email?.Trim().ToLowerInvariant();
    if (string.IsNullOrWhiteSpace(email) || email.Length > 320 || !email.Contains('@') ||
        accessLevel is not ("Viewer" or "Contributor" or "Maintainer"))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["access"] = ["Geçerli bir firma e-postası ve Viewer, Contributor veya Maintainer yetkisi gerekli."] });
    var project = await db.DevelopmentProjects.FromSqlInterpolated($"SELECT * FROM [dbo].[DevelopmentProjects] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id} AND [IsActive] = 1").SingleOrDefaultAsync();
    if (project is null) return Results.NotFound();
    var currentGrants = await db.DevelopmentProjectAccesses.Where(x => x.TenantId == tenantId && x.ProjectId == id).ToListAsync();
    if (!CanManageProject(user, currentGrants, userId)) return Results.Forbid();
    var target = await platformDb.TenantMemberships.Where(x => x.TenantId == tenantId && x.Tenant.IsActive && x.User.IsActive && x.User.Email == email)
        .Select(x => new { x.UserId, x.User.Email }).SingleOrDefaultAsync();
    if (target is null) return Results.NotFound(new { error = "Bu e-posta etkin bir firma üyesine ait değil." });
    var grant = currentGrants.SingleOrDefault(x => x.UserId == target.UserId);
    if (grant is null) db.DevelopmentProjectAccesses.Add(new DevelopmentProjectAccess { TenantId = tenantId, ProjectId = id,
        UserId = target.UserId, GrantedByUserId = userId, AccessLevel = accessLevel });
    else { grant.AccessLevel = accessLevel; grant.GrantedByUserId = userId; grant.GrantedAt = DateTimeOffset.UtcNow; }
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.project.access.granted", Resource = $"{id}:{target.UserId}:{accessLevel}" });
    await db.SaveChangesAsync();
    return Results.Ok(new ProjectMemberView(target.UserId, target.Email, accessLevel, DateTimeOffset.UtcNow));
});
projects.MapDelete("/{id:guid}/members/{memberId:guid}", async (Guid id, Guid memberId, ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.FromSqlInterpolated($"SELECT * FROM [dbo].[DevelopmentProjects] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id} AND [IsActive] = 1").SingleOrDefaultAsync();
    if (project is null) return Results.NotFound();
    var grants = await db.DevelopmentProjectAccesses.Where(x => x.TenantId == tenantId && x.ProjectId == id).ToListAsync();
    if (!CanManageProject(user, grants, userId)) return Results.Forbid();
    var grant = grants.SingleOrDefault(x => x.UserId == memberId);
    if (grant is null) return Results.NotFound();
    if (grant.AccessLevel == "Maintainer" && grants.Count(x => x.AccessLevel == "Maintainer") == 1)
        return Results.Conflict(new { error = "Projede en az bir Maintainer erişimi kalmalıdır." });
    db.DevelopmentProjectAccesses.Remove(grant);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.project.access.revoked", Resource = $"{id}:{memberId}" });
    await db.SaveChangesAsync();
    return Results.NoContent();
});
projects.MapGet("/{id:guid}/workspace-requests", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.IsActive);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var rows = await db.DevelopmentWorkspaceRequests.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == id && x.Status != "Archived")
        .OrderByDescending(x => x.CreatedAt)
        .Select(x => new { x.Id, x.ProjectId, x.RequestedByUserId, x.BranchName, x.WorkspaceBranchName, x.Status, x.CreatedAt, x.ReviewedByUserId, x.ReviewedAt, x.ReviewNote, x.CommitSha, x.ProvisioningError, x.ProvisionedAt, x.DevelopmentRequestId,
            DevelopmentRequestTitle = x.DevelopmentRequest == null ? null : x.DevelopmentRequest.Title,
            DevelopmentRequestDescription = x.DevelopmentRequest == null ? null : x.DevelopmentRequest.Description }).ToListAsync();
    var canManage = CanManageProject(user, project.AccessGrants, userId);
    var isTenantAdmin = user.IsInRole("TenantAdmin");
    return Results.Ok(rows.Select(x => new WorkspaceRequestView(x.Id, x.ProjectId, x.RequestedByUserId, x.BranchName,
        x.Status, x.CreatedAt, x.ReviewedByUserId, x.ReviewedAt, x.ReviewNote,
        canManage && (x.RequestedByUserId != userId || isTenantAdmin),
        x.CommitSha, x.ProvisioningError, x.ProvisionedAt,
        x.Status == "PendingApproval" && (x.RequestedByUserId == userId || canManage),
        x.DevelopmentRequestId, x.DevelopmentRequestTitle, x.DevelopmentRequestDescription, x.WorkspaceBranchName,
        CanDelete: x.RequestedByUserId == userId || canManage)));
});
app.MapGet("/studio/workspace-requests/pending", async (int? offset, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var start = offset ?? 0;
    if (start < 0 || start > 10_000) return Results.ValidationProblem(new Dictionary<string, string[]> { ["offset"] = ["Onay kuyruğu sayfa başlangıcı geçersiz."] });
    var isTenantAdmin = user.IsInRole("TenantAdmin");
    var pending = await (
        from request in db.DevelopmentWorkspaceRequests.AsNoTracking()
        join project in db.DevelopmentProjects.AsNoTracking()
            on new { request.TenantId, request.ProjectId } equals new { project.TenantId, ProjectId = project.Id }
        where request.TenantId == tenantId && request.Status == "PendingApproval" &&
            (request.RequestedByUserId != userId || isTenantAdmin) && project.IsActive &&
            (isTenantAdmin || db.DevelopmentProjectAccesses.Any(access => access.TenantId == tenantId && access.ProjectId == request.ProjectId &&
                access.UserId == userId && access.AccessLevel == "Maintainer"))
        orderby request.CreatedAt, request.Id
        select new { request.Id, request.ProjectId, project.Name, request.RequestedByUserId,
            request.BranchName, request.CreatedAt, request.ReviewNote,
            Title = request.DevelopmentRequest == null ? null : request.DevelopmentRequest.Title,
            Description = request.DevelopmentRequest == null ? null : request.DevelopmentRequest.Description }
    ).Skip(start).Take(101).ToListAsync(cancellationToken);
    var requesterIds = pending.Select(x => x.RequestedByUserId).Distinct().ToArray();
    var requesterEmails = await platformDb.Users.AsNoTracking().Where(x => requesterIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Email, cancellationToken);
    var nextOffset = pending.Count > 100 ? start + 100 : (int?)null;
    if (pending.Count > 100) pending.RemoveAt(pending.Count - 1);
    return Results.Ok(new PendingWorkspaceApprovalsPage(pending.Select(x => new PendingWorkspaceApprovalView(x.Id, x.ProjectId, x.Name,
        x.RequestedByUserId, requesterEmails.GetValueOrDefault(x.RequestedByUserId) ?? string.Empty, x.BranchName, x.CreatedAt,
        x.ReviewNote, x.Title, x.Description)).ToList(), nextOffset));
}).RequireAuthorization();
projects.MapPost("/{id:guid}/workspace-requests", async (Guid id, CreateWorkspaceRequest body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.IsActive);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var branch = string.IsNullOrWhiteSpace(body.BranchName) ? project.DefaultBranch : body.BranchName.Trim();
    if (!IsValidBranchName(branch))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["branchName"] = ["Geçerli bir Git branch adı girin (en fazla 256 karakter)."] });
    DevelopmentRequest? developmentRequest = null;
    if (body.DevelopmentRequestId is { } developmentRequestId)
    {
        developmentRequest = await db.DevelopmentRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId &&
            x.Id == developmentRequestId && x.ProjectId == id, cancellationToken);
        if (developmentRequest is null) return Results.NotFound(new { error = "Seçilen talep bu proje çalışma alanında bulunamadı." });
    }
    var request = new DevelopmentWorkspaceRequest { TenantId = tenantId, ProjectId = id, DevelopmentRequestId = developmentRequest?.Id,
        RequestedByUserId = userId, BranchName = branch };
    db.DevelopmentWorkspaceRequests.Add(request);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.requested", Resource = request.DevelopmentRequestId is { } linkedRequestId ? $"{request.Id}:{linkedRequestId}" : request.Id.ToString() });
    await db.SaveChangesAsync();
    return Results.Created($"/studio/workspace-requests/{request.Id}", new WorkspaceRequestView(request.Id, id, userId,
        branch, request.Status, request.CreatedAt, null, null, null, false, null, null, null, true,
        developmentRequest?.Id, developmentRequest?.Title, developmentRequest?.Description));
});
app.MapPost("/studio/workspace-requests/{id:guid}/cancel", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.FromSqlInterpolated($"SELECT * FROM [dbo].[DevelopmentWorkspaceRequests] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}")
        .SingleOrDefaultAsync(cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "PendingApproval") return Results.Conflict(new { error = "Yalnızca onay bekleyen çalışma alanı talepleri iptal edilebilir." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.ProjectId, cancellationToken);
    if (project is null) return Results.NotFound();
    if (request.RequestedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    request.Status = "Cancelled";
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.cancelled", Resource = request.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(ToWorkspaceView(request, false));
}).RequireAuthorization();
app.MapPost("/studio/workspace-requests/{id:guid}/archive", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.FromSqlInterpolated($"SELECT * FROM [dbo].[DevelopmentWorkspaceRequests] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}")
        .SingleOrDefaultAsync(cancellationToken);
    if (request is null || request.Status == "Archived") return Results.NotFound();
    if (request.Status == "Provisioning") return Results.Conflict(new { error = "Checkout oluşturulurken talep silinemez. İşlem tamamlandıktan sonra yeniden deneyin." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.ProjectId, cancellationToken);
    if (project is null) return Results.NotFound();
    if (request.RequestedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var previousStatus = request.Status;
    request.Status = "Archived";
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.archived", Resource = $"{request.Id}:{previousStatus}" });
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireAuthorization();
app.MapPost("/studio/workspace-requests/{id:guid}/review", async (Guid id, ReviewWorkspaceRequest body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider githubTokens, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var outcome = body.Outcome?.Trim(); var note = body.Note?.Trim();
    if (outcome is not ("Approve" or "Reject") || (note?.Length ?? 0) > 500 || (outcome == "Reject" && string.IsNullOrWhiteSpace(note)))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["review"] = ["Approve veya Reject seçin. Ret için en fazla 500 karakterlik gerekçe girin."] });
    var request = await db.DevelopmentWorkspaceRequests.FromSqlInterpolated($"SELECT * FROM [dbo].[DevelopmentWorkspaceRequests] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync();
    if (request is null) return Results.NotFound();
    if (request.Status != "PendingApproval") return Results.Conflict(new { error = "Çalışma alanı talebi daha önce değerlendirilmiş." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.ProjectId);
    if (project is null) return Results.Conflict(new { error = "Proje bulunamadı; talep değerlendirilemedi." });
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (request.RequestedByUserId == userId && !user.IsInRole("TenantAdmin")) return Results.Forbid();
    request.Status = outcome == "Approve" ? "Approved" : "Rejected";
    request.ReviewedByUserId = userId; request.ReviewedAt = DateTimeOffset.UtcNow; request.ReviewNote = note;
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = $"studio.workspace.{request.Status.ToLowerInvariant()}", Resource = request.Id.ToString() });
    await db.SaveChangesAsync();
    if (request.Status == "Approved")
    {
        request.Status = "Provisioning";
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.provisioning.started", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        try
        {
            if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
                throw new InvalidOperationException("Workspace Runner yapılandırılmamış.");
            var installationToken = await CreateGitHubReadTokenAsync(project.RepositoryUrl, project.GitHubInstallationId, githubTokens, cancellationToken);
            using var client = clients.CreateClient("workspace-runner");
            client.BaseAddress = runnerUri;
            using var provision = new HttpRequestMessage(HttpMethod.Post, "/internal/workspaces/provision")
            { Content = JsonContent.Create(new RunnerProvisionRequest(request.Id, project.RepositoryUrl, request.BranchName)) };
            provision.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.provision"));
            if (installationToken is not null) provision.Headers.TryAddWithoutValidation("X-GitHub-Installation-Token", installationToken);
            using var provisionResponse = await client.SendAsync(provision, CancellationToken.None);
            var provisioned = provisionResponse.IsSuccessStatusCode
                ? await provisionResponse.Content.ReadFromJsonAsync<RunnerProvisionResponse>(cancellationToken: CancellationToken.None) : null;
            if (provisioned is null || provisioned.WorkspaceId != request.Id || !IsCommitSha(provisioned.CommitSha) ||
                provisioned.WorkspaceBranchName != GetWorkspaceBranchName(request.Id))
                throw new InvalidOperationException("Workspace Runner checkout işlemini tamamlayamadı.");
            request.CommitSha = provisioned.CommitSha;
            request.WorkspaceBranchName = provisioned.WorkspaceBranchName;
            using var branch = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/working-branch");
            branch.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.branch.create"));
            using var branchResponse = await client.SendAsync(branch, CancellationToken.None);
            var branchResult = branchResponse.IsSuccessStatusCode
                ? await branchResponse.Content.ReadFromJsonAsync<RunnerWorkspaceBranch>(cancellationToken: CancellationToken.None) : null;
            if (branchResult is null || branchResult.WorkspaceId != request.Id || branchResult.BranchName != GetWorkspaceBranchName(request.Id) || !IsCommitSha(branchResult.CommitSha))
                throw new InvalidOperationException("Workspace Runner izole dalı oluşturamadı.");
            request.Status = "Ready";
            request.CommitSha = branchResult.CommitSha;
            request.ProvisionedAt = DateTimeOffset.UtcNow;
            request.ProvisioningError = null;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.provisioned", Resource = request.Id.ToString() });
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException or InvalidOperationException or GitHubAppConfigurationException or GitHubIntegrationException)
        {
            request.Status = "ProvisioningFailed";
            request.ProvisioningError = ex is GitHubAppConfigurationException or GitHubIntegrationException
                ? "Depoya erişim için GitHub App yapılandırmasını ve depo izinlerini kontrol edin."
                : ex.Message;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.provisioning.failed", Resource = request.Id.ToString() });
        }
        await db.SaveChangesAsync(CancellationToken.None);
    }
    return Results.Ok(new WorkspaceRequestView(request.Id, request.ProjectId, request.RequestedByUserId, request.BranchName,
        request.Status, request.CreatedAt, request.ReviewedByUserId, request.ReviewedAt, request.ReviewNote, false,
        request.CommitSha, request.ProvisioningError, request.ProvisionedAt));
});
app.MapPost("/studio/workspace-requests/{id:guid}/provision", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider githubTokens, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.FromSqlInterpolated($"SELECT * FROM [dbo].[DevelopmentWorkspaceRequests] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(cancellationToken);
    if (request is null) return Results.NotFound();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.ProjectId && x.IsActive, cancellationToken);
    if (project is null) return Results.Conflict(new { error = "Proje bulunamadı veya etkin değil." });
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (request.Status == "Ready") return Results.Ok(ToWorkspaceView(request, false));
    if (request.Status == "Provisioning") return Results.Conflict(new { error = "Çalışma alanı şu anda oluşturuluyor." });
    if (request.Status is not ("Approved" or "ProvisioningFailed"))
        return Results.Conflict(new { error = "Yalnızca onaylanmış talepler için çalışma alanı oluşturulabilir." });
    var baseUrl = configuration["WorkspaceRunner:BaseUrl"];
    if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    string? installationToken;
    try { installationToken = await CreateGitHubReadTokenAsync(project.RepositoryUrl, project.GitHubInstallationId, githubTokens, cancellationToken); }
    catch (GitHubAppConfigurationException) { return Results.Problem("Özel GitHub deposu için GitHub App yetkilendirmesi yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu depo için yetki veremedi. Kurulumu ve depo erişimini kontrol edin.", statusCode: StatusCodes.Status403Forbidden); }

    request.Status = "Provisioning"; request.ProvisioningError = null;
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.provisioning.started", Resource = request.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, "/internal/workspaces/provision")
        {
            Content = JsonContent.Create(new RunnerProvisionRequest(request.Id, project.RepositoryUrl, request.BranchName))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.provision"));
        if (installationToken is not null) message.Headers.TryAddWithoutValidation("X-GitHub-Installation-Token", installationToken);
        using var response = await client.SendAsync(message, CancellationToken.None);
        if (!response.IsSuccessStatusCode)
        {
            request.Status = "ProvisioningFailed";
            request.ProvisioningError = response.StatusCode == HttpStatusCode.BadRequest
                ? "Depoya erişim veya dal doğrulanamadı. Depo özelse GitHub App yetkilendirmesi gereklidir; kurulumun bu depoya erişimi olduğunu kontrol edin."
                : response.StatusCode == HttpStatusCode.Forbidden
                    ? "Özel depoya erişim için GitHub App yetkilendirmesi gerekli. GitHub App kurulumunu ve depo izinlerini kontrol edin."
                    : "Workspace Runner checkout işlemini tamamlayamadı.";
        }
        else
        {
            var result = await response.Content.ReadFromJsonAsync<RunnerProvisionResponse>(cancellationToken: CancellationToken.None);
            var expectedWorkspaceBranch = GetWorkspaceBranchName(request.Id);
            if (result is null || result.WorkspaceId != request.Id || !IsCommitSha(result.CommitSha) ||
                !string.Equals(result.WorkspaceBranchName, expectedWorkspaceBranch, StringComparison.Ordinal))
            {
                request.Status = "ProvisioningFailed"; request.ProvisioningError = "Runner geçerli bir checkout sonucu döndürmedi.";
            }
            else
            {
                request.Status = "Ready"; request.CommitSha = result.CommitSha; request.WorkspaceBranchName = result.WorkspaceBranchName; request.ProvisionedAt = DateTimeOffset.UtcNow;
                request.ProvisioningError = null;
            }
        }
    }
    catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Text.Json.JsonException)
    {
        request.Status = "ProvisioningFailed";
        request.ProvisioningError = ex is TaskCanceledException ? "Workspace Runner zaman aşımına uğradı." : "Workspace Runner bağlantısı kurulamadı veya geçersiz yanıt verdi.";
    }
    if (request.Status == "Ready")
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.provisioned", Resource = request.Id.ToString() });
    else
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.provisioning.failed", Resource = request.Id.ToString() });
    await db.SaveChangesAsync(CancellationToken.None);
    return request.Status == "Ready" ? Results.Ok(ToWorkspaceView(request, false)) : Results.Problem(request.ProvisioningError,
        statusCode: request.ProvisioningError?.Contains("yetkilendirme", StringComparison.OrdinalIgnoreCase) == true
            ? StatusCodes.Status403Forbidden : StatusCodes.Status502BadGateway);
});
app.MapPost("/studio/workspace-requests/{id:guid}/working-branch", async (Guid id, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Dal yalnızca hazır workspace için oluşturulabilir." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.ProjectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var expectedBranch = GetWorkspaceBranchName(request.Id);
    if (string.Equals(request.WorkspaceBranchName, expectedBranch, StringComparison.Ordinal)) return Results.Ok(ToWorkspaceView(request, false));
    if (request.WorkspaceBranchName is not null) return Results.Conflict(new { error = "Workspace çalışma dalı beklenen izole adla eşleşmiyor." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.branch.requested", Resource = request.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/working-branch");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.branch.create"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner izole çalışma dalını oluşturamadı.", statusCode: StatusCodes.Status502BadGateway);
        var result = await response.Content.ReadFromJsonAsync<RunnerWorkspaceBranch>(cancellationToken: cancellationToken);
        if (result is null || result.WorkspaceId != request.Id || !string.Equals(result.BranchName, expectedBranch, StringComparison.Ordinal) || !IsCommitSha(result.CommitSha))
            return Results.Problem("Workspace Runner geçersiz çalışma dalı bilgisi döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        request.WorkspaceBranchName = result.BranchName;
        request.CommitSha = result.CommitSha;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.branch.created", Resource = $"{request.Id}:{result.BranchName}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(ToWorkspaceView(request, false));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Çalışma dalı oluşturma zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/files", async (Guid projectId, Guid requestId, string? path, int? offset, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Dosya gezgini yalnızca hazır çalışma alanlarında kullanılabilir." });
    var start = offset ?? 0;
    if (start < 0 || start > 50_000 || (path?.Length ?? 0) > 500)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["path"] = ["Dosya yolu veya sayfa başlangıcı geçersiz."] });
    var baseUrl = configuration["WorkspaceRunner:BaseUrl"];
    if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    using var client = clients.CreateClient("workspace-runner");
    client.BaseAddress = runnerUri;
    var relativePath = string.IsNullOrEmpty(path) ? "" : $"&path={Uri.EscapeDataString(path)}";
    using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/files?offset={start}{relativePath}");
    message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read"));
    try
    {
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.IsSuccessStatusCode)
        {
            var listing = await response.Content.ReadFromJsonAsync<RunnerFileListing>(cancellationToken: cancellationToken);
            return listing is null ? Results.Problem("Runner geçersiz dosya listesi döndürdü.", statusCode: StatusCodes.Status502BadGateway) : Results.Ok(listing);
        }
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Checkout bulunamadı; çalışma alanı durumunu yenileyin." });
        if (response.StatusCode == HttpStatusCode.BadRequest) return Results.ValidationProblem(new Dictionary<string, string[]> { ["path"] = ["Dosya yolu geçersiz veya klasör bulunamadı."] });
        return Results.Problem("Workspace Runner dosya listesini sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Dosya listesi isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization();
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/files/search", async (Guid projectId, Guid requestId, string? query, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (string.IsNullOrWhiteSpace(query) || query.Length > 120 || query.Any(char.IsControl))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["query"] = ["Arama metni 1–120 karakter olmalı."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Dosya araması yalnızca hazır çalışma alanlarında kullanılabilir." });
    var baseUrl = configuration["WorkspaceRunner:BaseUrl"];
    if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    using var client = clients.CreateClient("workspace-runner");
    client.BaseAddress = runnerUri;
    using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/files/search?query={Uri.EscapeDataString(query.Trim())}");
    message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read"));
    try
    {
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.IsSuccessStatusCode)
        {
            var result = await response.Content.ReadFromJsonAsync<RunnerFileSearchResult>(cancellationToken: cancellationToken);
            return result is null ? Results.Problem("Runner geçersiz dosya arama sonucu döndürdü.", statusCode: StatusCodes.Status502BadGateway) : Results.Ok(result);
        }
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Checkout bulunamadı; çalışma alanı durumunu yenileyin." });
        if (response.StatusCode == HttpStatusCode.BadRequest) return Results.ValidationProblem(new Dictionary<string, string[]> { ["query"] = ["Arama metni geçersiz."] });
        return Results.Problem("Workspace Runner dosya adı araması yapamadı.", statusCode: StatusCodes.Status502BadGateway);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Dosya araması zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization();
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/file-content", async (Guid projectId, Guid requestId, string? path, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Dosya önizlemesi yalnızca hazır çalışma alanlarında kullanılabilir." });
    if (string.IsNullOrWhiteSpace(path) || path.Length > 500)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["path"] = ["Bir dosya yolu gerekli."] });
    var baseUrl = configuration["WorkspaceRunner:BaseUrl"];
    if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    using var client = clients.CreateClient("workspace-runner");
    client.BaseAddress = runnerUri;
    using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/file-content?path={Uri.EscapeDataString(path)}");
    message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read-file"));
    try
    {
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.IsSuccessStatusCode)
        {
            var content = await response.Content.ReadFromJsonAsync<RunnerFileContent>(cancellationToken: cancellationToken);
            if (content is not null)
            {
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.file.previewed", Resource = request.Id.ToString() });
                await db.SaveChangesAsync(cancellationToken);
            }
            return content is null ? Results.Problem("Runner geçersiz dosya içeriği döndürdü.", statusCode: StatusCodes.Status502BadGateway) : Results.Ok(content);
        }
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Dosya bulunamadı." });
        if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (response.StatusCode == HttpStatusCode.UnsupportedMediaType) return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
        if (response.StatusCode == HttpStatusCode.BadRequest) return Results.ValidationProblem(new Dictionary<string, string[]> { ["path"] = ["Dosya yolu geçersiz veya dosya açılamıyor."] });
        return Results.Problem("Workspace Runner dosya önizlemesi sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Dosya önizlemesi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization();
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/analysis", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Proje haritası yalnızca hazır çalışma alanlarında üretilebilir." });
    var baseUrl = configuration["WorkspaceRunner:BaseUrl"];
    if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    using var client = clients.CreateClient("workspace-runner");
    client.BaseAddress = runnerUri;
    using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/analysis");
    message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.analyze"));
    try
    {
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.IsSuccessStatusCode)
        {
            var analysis = await response.Content.ReadFromJsonAsync<RunnerWorkspaceAnalysis>(cancellationToken: cancellationToken);
            if (analysis is not null)
            {
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.analyzed", Resource = request.Id.ToString() });
                await db.SaveChangesAsync(cancellationToken);
            }
            return analysis is null ? Results.Problem("Runner geçersiz proje envanteri döndürdü.", statusCode: StatusCodes.Status502BadGateway) : Results.Ok(analysis);
        }
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Checkout bulunamadı; çalışma alanı durumunu yenileyin." });
        return Results.Problem("Workspace Runner proje envanterini oluşturamadı.", statusCode: StatusCodes.Status502BadGateway);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Proje envanteri isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization();
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/test-discovery", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Test hedefleri yalnızca hazır çalışma alanlarında bulunabilir." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-discovery");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.discover"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner test hedeflerini bulamadı.", statusCode: StatusCodes.Status502BadGateway);
        var discovery = await response.Content.ReadFromJsonAsync<RunnerTestDiscovery>(cancellationToken: cancellationToken);
        if (discovery is null) return Results.Problem("Runner geçersiz test keşif yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.tests.discovered", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(discovery);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Test hedefleri taraması zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization();
app.MapPost("/api/ai/erp-assistant", async (ERPAssistantQuestion body, ClaimsPrincipal user, HttpContext httpContext,
    IAIModelProvider aiProvider, IHttpClientFactory clients, AIStudioDbContext db,
    IPlatformPermissionAuthorizer sourceAuthorizer, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    // This is a per-request privacy consent gate, never an authorization decision: JWT authentication and tenant scope are enforced independently, and downstream ERP reads reauthorize the forwarded bearer token.
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "ERP sorusunu AI sağlayıcısına göndermek için açık kullanıcı onayı gerekli." });
    var question = body.Question?.Trim();
    if (string.IsNullOrWhiteSpace(question) || question.Length > 2000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["question"] = ["Soru gerekli ve en fazla 2000 karakter olabilir."] });
    var authorization = httpContext.Request.Headers.Authorization.ToString();
    if (!authorization.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return Results.Unauthorized();
    var customerAccountSelection = new ERPAssistantCustomerAccountSelection();
    var receiptSearches = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);

    async Task<string> ExecuteReadOnlyTool(string name, string argumentsJson, CancellationToken ct)
    {
        using var arguments = JsonDocument.Parse(argumentsJson);
        if (arguments.RootElement.ValueKind != JsonValueKind.Object) throw new ArgumentException("Tool arguments must be an object.");
        string path;
        string? receiptSearchTerm = null;
        Guid? supplierBalanceId = null;
        DateOnly? hrPeriodFrom = null;
        DateOnly? hrPeriodTo = null;
        string? payrollCompensationSearchTerm = null;
        DateOnly? maturityAsOfDate = null;
        DateOnly? customerLedgerFrom = null;
        DateOnly? customerLedgerTo = null;
        DateOnly? supplierPaymentFrom = null;
        DateOnly? supplierPaymentTo = null;
        DateOnly? supplierLedgerFrom = null;
        DateOnly? supplierLedgerTo = null;
        string? inventoryMovementStockCode = null;
        DateOnly? inventoryMovementFrom = null;
        DateOnly? inventoryMovementTo = null;
        string? genealogyStockCode = null;
        string? genealogyTrackingCode = null;
        object? postBody = null;
        switch (name)
        {
            case "search_general_ledger_accounts":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) || termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantLedgerAccountTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("General-ledger account search requires a 2–100 character term.");
                if (!await ERPAssistantLedgerAccountTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);
                path = QueryHelpers.AddQueryString("/api/finance/general-ledger/accounts/assistant-search", "term", term);
                break;
            }
            case "search_general_ledger_account_balances":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 3 || !arguments.RootElement.TryGetProperty("term", out var termElement) || termElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("from", out var fromElement) || fromElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("to", out var toElement) || toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantLedgerAccountTools.TryValidateBalanceQuery(termElement.GetString(), fromElement.GetString(), toElement.GetString(),
                        out var term, out var from, out var to))
                    throw new ArgumentException("General-ledger balance search requires a 2–100 character term and a valid period of at most 365 days.");
                if (!await ERPAssistantLedgerAccountTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);
                path = QueryHelpers.AddQueryString("/api/finance/general-ledger/accounts/assistant-balances", new Dictionary<string, string?>
                {
                    ["term"] = term, ["from"] = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
                    ["to"] = to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)
                });
                break;
            }
            case "search_stock_items":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) || termElement.ValueKind != JsonValueKind.String)
                    throw new ArgumentException("Invalid stock search arguments.");
                var term = termElement.GetString()?.Trim();
                if (term is null || term.Length is < 2 or > 100) throw new ArgumentException("Search term must contain 2–100 characters.");
                path = QueryHelpers.AddQueryString("/api/stock/items", new Dictionary<string, string?> { ["q"] = term, ["page"] = "1", ["pageSize"] = "25" });
                break;
            }
            case "list_warehouses":
                if (arguments.RootElement.EnumerateObject().Any()) throw new ArgumentException("Unexpected warehouse arguments.");
                path = "/api/warehouses";
                break;
            case "get_warehouse_balances":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("warehouseId", out var idElement) ||
                    idElement.ValueKind != JsonValueKind.String || !Guid.TryParse(idElement.GetString(), out var warehouseId))
                    throw new ArgumentException("Invalid warehouse identifier.");
                path = $"/api/warehouses/{warehouseId:D}/balances";
                break;
            }
            case "search_inventory_movements":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 3 || !arguments.RootElement.TryGetProperty("stockCode", out var stockElement) || stockElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("from", out var fromElement) || fromElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("to", out var toElement) || toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantInventoryMovementTools.TryValidateRequest(stockElement.GetString(), fromElement.GetString(), toElement.GetString(),
                        IstanbulDateHelper.FromUtc(DateTimeOffset.UtcNow), out var stockCode, out var from, out var to))
                    throw new ArgumentException("Inventory movement search requires a stock code and a past/current date window of at most 365 days.");

                if (!await ERPAssistantInventoryMovementTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                inventoryMovementStockCode = stockCode;
                inventoryMovementFrom = from;
                inventoryMovementTo = to;
                path = "/api/reports/run";
                postBody = new
                {
                    source = "inventoryTransactions",
                    columns = new[] { "entryDate", "direction", "stockCode", "quantity", "enteredUnitCode" },
                    filters = new[]
                    {
                        new { field = "stockCode", @operator = "equals", value = stockCode },
                        new { field = "entryDate", @operator = "gte", value = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) },
                        new { field = "entryDate", @operator = "lte", value = to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) }
                    },
                    sortBy = "entryDate", descending = true, page = 1, pageSize = 10
                };
                break;
            }
            case "search_inventory_genealogy":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 2 || !arguments.RootElement.TryGetProperty("stockItemCode", out var stockCodeElement) || stockCodeElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("trackingCode", out var trackingCodeElement) || trackingCodeElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantInventoryGenealogyTools.TryValidateRequest(stockCodeElement.GetString(), trackingCodeElement.GetString(), out var stockCode, out var trackingCode))
                    throw new ArgumentException("Inventory genealogy requires an exact stock code and lot/serial code.");

                if (!await ERPAssistantInventoryGenealogyTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                genealogyStockCode = stockCode;
                genealogyTrackingCode = trackingCode;
                path = QueryHelpers.AddQueryString("/api/inventory-tracking/genealogy", new Dictionary<string, string?>
                {
                    ["stockItemCode"] = stockCode,
                    ["trackingCode"] = trackingCode,
                    ["pageSize"] = ERPAssistantInventoryGenealogyTools.MaxEvents.ToString(System.Globalization.CultureInfo.InvariantCulture)
                });
                break;
            }
            case "search_customer_accounts":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) || termElement.ValueKind != JsonValueKind.String)
                    throw new ArgumentException("Invalid account search arguments.");
                var term = termElement.GetString()?.Trim();
                if (term is null || term.Length is < 2 or > 100) throw new ArgumentException("Search term must contain 2–100 characters.");
                path = QueryHelpers.AddQueryString("/api/customers", new Dictionary<string, string?> { ["q"] = term, ["page"] = "1", ["pageSize"] = "25" });
                break;
            }
            case "get_customer_balance":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("customerId", out var idElement) ||
                    idElement.ValueKind != JsonValueKind.String || !Guid.TryParse(idElement.GetString(), out var customerId))
                    throw new ArgumentException("Invalid customer identifier.");
                if (!customerAccountSelection.CanReadBalance(customerId))
                    return JsonSerializer.Serialize(new { error = "Search for the account in this request and clarify the match if it is not unique before reading a balance.", errorCode = "account_not_uniquely_selected", requiresClarification = true });
                path = $"/api/customers/{customerId:D}/balance";
                break;
            }
            case "search_customer_ledger":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 3 || !arguments.RootElement.TryGetProperty("customerId", out var idElement) ||
                    idElement.ValueKind != JsonValueKind.String || !Guid.TryParse(idElement.GetString(), out var customerId) ||
                    !arguments.RootElement.TryGetProperty("from", out var fromElement) || fromElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("to", out var toElement) || toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantCustomerLedgerTools.TryValidatePeriod(fromElement.GetString(), toElement.GetString(),
                        IstanbulDateHelper.FromUtc(DateTimeOffset.UtcNow), out var from, out var to))
                    throw new ArgumentException("Customer-ledger search requires a selected customer and a past/current date window of at most 365 days.");

                if (!customerAccountSelection.TryGetSelectedCustomerCode(customerId, out var customerCode))
                    return JsonSerializer.Serialize(new { error = "Search for one customer account in this request before reading its ledger.", errorCode = "account_not_uniquely_selected", requiresClarification = true });
                if (!await ERPAssistantCustomerLedgerTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                customerLedgerFrom = from;
                customerLedgerTo = to;
                path = "/api/reports/run";
                postBody = new
                {
                    source = "customerLedgerEntries",
                    columns = new[] { "entryDate", "direction", "amount", "currencyCode" },
                    filters = new[]
                    {
                        new { field = "customerCode", @operator = "equals", value = customerCode },
                        new { field = "entryDate", @operator = "gte", value = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) },
                        new { field = "entryDate", @operator = "lte", value = to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) }
                    },
                    sortBy = "entryDate", descending = true, page = 1, pageSize = 10
                };
                break;
            }
            case "search_supplier_payments":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 3 || !arguments.RootElement.TryGetProperty("supplierId", out var idElement) ||
                    idElement.ValueKind != JsonValueKind.String || !Guid.TryParse(idElement.GetString(), out var supplierId) ||
                    !arguments.RootElement.TryGetProperty("from", out var fromElement) || fromElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("to", out var toElement) || toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantSupplierPaymentTools.TryValidatePeriod(fromElement.GetString(), toElement.GetString(),
                        IstanbulDateHelper.FromUtc(DateTimeOffset.UtcNow), out var from, out var to))
                    throw new ArgumentException("Supplier-payment search requires a selected supplier and a past/current date window of at most 365 days.");

                if (!customerAccountSelection.TryGetSelectedSupplierCode(supplierId, out var supplierCode))
                    return JsonSerializer.Serialize(new { error = "Search for one supplier account in this request before reading its payment history.", errorCode = "account_not_uniquely_selected", requiresClarification = true });
                if (!await ERPAssistantSupplierPaymentTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                supplierPaymentFrom = from;
                supplierPaymentTo = to;
                path = "/api/reports/run";
                postBody = new
                {
                    source = "supplierPayments",
                    columns = new[] { "paymentDate", "amount", "currencyCode", "paymentMethod", "status" },
                    filters = new[]
                    {
                        new { field = "supplierCode", @operator = "equals", value = supplierCode },
                        new { field = "paymentDate", @operator = "gte", value = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) },
                        new { field = "paymentDate", @operator = "lte", value = to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) }
                    },
                    sortBy = "paymentDate", descending = true, page = 1, pageSize = 10
                };
                break;
            }
            case "search_supplier_ledger":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 3 || !arguments.RootElement.TryGetProperty("supplierId", out var idElement) ||
                    idElement.ValueKind != JsonValueKind.String || !Guid.TryParse(idElement.GetString(), out var supplierId) ||
                    !arguments.RootElement.TryGetProperty("from", out var fromElement) || fromElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("to", out var toElement) || toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantSupplierLedgerTools.TryValidatePeriod(fromElement.GetString(), toElement.GetString(),
                        IstanbulDateHelper.FromUtc(DateTimeOffset.UtcNow), out var from, out var to))
                    throw new ArgumentException("Supplier-ledger search requires a selected supplier and a past/current date window of at most 365 days.");

                if (!customerAccountSelection.TryGetSelectedSupplierCode(supplierId, out var supplierCode))
                    return JsonSerializer.Serialize(new { error = "Search for one supplier account in this request before reading its ledger.", errorCode = "account_not_uniquely_selected", requiresClarification = true });
                if (!await ERPAssistantSupplierLedgerTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                supplierLedgerFrom = from;
                supplierLedgerTo = to;
                path = "/api/reports/run";
                postBody = new
                {
                    source = "supplierLedgerEntries",
                    columns = new[] { "entryDate", "direction", "amount", "currencyCode" },
                    filters = new[]
                    {
                        new { field = "supplierCode", @operator = "equals", value = supplierCode },
                        new { field = "entryDate", @operator = "gte", value = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) },
                        new { field = "entryDate", @operator = "lte", value = to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) }
                    },
                    sortBy = "entryDate", descending = true, page = 1, pageSize = 10
                };
                break;
            }
            case "get_supplier_balance":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("supplierId", out var idElement) ||
                    idElement.ValueKind != JsonValueKind.String || !Guid.TryParse(idElement.GetString(), out var supplierId))
                    throw new ArgumentException("Invalid supplier identifier.");
                if (!customerAccountSelection.CanReadBalance(supplierId))
                    return JsonSerializer.Serialize(new { error = "Search for the account in this request and clarify the match if it is not unique before reading a balance.", errorCode = "account_not_uniquely_selected", requiresClarification = true });
                // Verify the target is actually a supplier using the same caller-scoped customer API
                // before reading its balance; the shared balance route also accepts customer ids.
                supplierBalanceId = supplierId;
                path = $"/api/customers/{supplierId:D}";
                break;
            }
            case "get_exchange_rate":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 2 || !arguments.RootElement.TryGetProperty("currencyCode", out var currencyElement) ||
                    currencyElement.ValueKind != JsonValueKind.String || !arguments.RootElement.TryGetProperty("rateDate", out var dateElement) ||
                    dateElement.ValueKind != JsonValueKind.String)
                    throw new ArgumentException("Invalid exchange-rate arguments.");
                var currencyCode = currencyElement.GetString()?.Trim().ToUpperInvariant();
                if (currencyCode is null || !System.Text.RegularExpressions.Regex.IsMatch(currencyCode, "^[A-Z]{3}$") ||
                    !DateOnly.TryParseExact(dateElement.GetString(), "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture,
                        System.Globalization.DateTimeStyles.None, out var rateDate) ||
                    rateDate > IstanbulDateHelper.FromUtc(DateTimeOffset.UtcNow))
                    throw new ArgumentException("Exchange-rate lookup requires a three-letter currency code and a valid past or current yyyy-MM-dd date.");
                path = QueryHelpers.AddQueryString("/api/finance/exchange-rates", new Dictionary<string, string?>
                {
                    ["currencyCode"] = currencyCode,
                    ["rateDate"] = rateDate.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)
                });
                break;
            }
            case "search_sales_orders":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) || termElement.ValueKind != JsonValueKind.String)
                    throw new ArgumentException("Invalid sales order search arguments.");
                var term = termElement.GetString()?.Trim();
                if (term is null || term.Length is < 2 or > 100) throw new ArgumentException("Search term must contain 2–100 characters.");
                if (!await ERPAssistantSalesOrderTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);
                path = QueryHelpers.AddQueryString("/api/sales/orders", new Dictionary<string, string?>
                {
                    ["q"] = term, ["page"] = "1", ["pageSize"] = "10"
                });
                break;
            }
            case "get_sales_order_details":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("orderCode", out var codeElement) ||
                    codeElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantSalesOrderTools.TryValidateOrderCode(codeElement.GetString(), out var orderCode))
                    throw new ArgumentException("Sales order details require an exact 2–100 character sales order code.");

                if (!await ERPAssistantSalesOrderTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/sales/orders/assistant-summary", new Dictionary<string, string?>
                {
                    ["code"] = orderCode
                });
                break;
            }
            case "search_purchase_orders":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) || termElement.ValueKind != JsonValueKind.String)
                    throw new ArgumentException("Invalid purchase order search arguments.");
                var term = termElement.GetString()?.Trim();
                if (term is null || term.Length is < 2 or > 100) throw new ArgumentException("Search term must contain 2–100 characters.");
                if (!await ERPAssistantPurchaseOrderTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);
                path = QueryHelpers.AddQueryString("/api/purchasing/orders", new Dictionary<string, string?>
                {
                    ["q"] = term, ["page"] = "1", ["pageSize"] = "10"
                });
                break;
            }
            case "get_purchase_order_details":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("orderCode", out var codeElement) ||
                    codeElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantPurchaseOrderTools.TryValidateOrderCode(codeElement.GetString(), out var orderCode))
                    throw new ArgumentException("Purchase order details require an exact 2–100 character purchase order code.");

                if (!await ERPAssistantPurchaseOrderTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/purchasing/orders/assistant-summary", new Dictionary<string, string?>
                {
                    ["code"] = orderCode
                });
                break;
            }
            case "search_sales_quotes":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantSalesQuoteTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Sales-quote search requires a 2–100 character term.");

                if (!await ERPAssistantSalesQuoteTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/sales/quotes", new Dictionary<string, string?>
                {
                    ["q"] = term, ["page"] = "1", ["pageSize"] = "10"
                });
                break;
            }
            case "search_purchase_requests":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantPurchaseRequestTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Purchase-request search requires a 2–100 character term.");

                if (!await ERPAssistantPurchaseRequestTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/purchasing/requests/search", new Dictionary<string, string?>
                {
                    ["q"] = term
                });
                break;
            }
            case "search_manufacturing_orders":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantManufacturingTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Manufacturing-order search requires a 2–100 character term.");

                if (!await ERPAssistantManufacturingTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/manufacturing/orders/search", new Dictionary<string, string?>
                {
                    ["q"] = term
                });
                break;
            }
            case "search_manufacturing_work_centers":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantWorkCenterTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Work-center search requires a 2–100 character term.");

                if (!await ERPAssistantWorkCenterTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/manufacturing/work-centers/search", new Dictionary<string, string?>
                {
                    ["q"] = term
                });
                break;
            }
            case "search_sales_deliveries":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantSalesDeliveryTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Sales-delivery search requires a 2–100 character term.");

                if (!await ERPAssistantSalesDeliveryTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/sales/deliveries/search", new Dictionary<string, string?>
                {
                    ["q"] = term
                });
                break;
            }
            case "search_purchase_receipts":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantPurchaseReceiptTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Purchase-receipt search requires a 2–100 character term.");

                if (!await ERPAssistantPurchaseReceiptTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                receiptSearchTerm = term;
                receiptSearches[term] = null;
                path = QueryHelpers.AddQueryString("/api/purchasing/receipts/search", new Dictionary<string, string?>
                {
                    ["q"] = term
                });
                break;
            }
            case "search_purchase_delivery_notes":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantPurchaseDeliveryNoteTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Supplier delivery-note search requires a 2–100 character term.");

                if (!await ERPAssistantPurchaseDeliveryNoteTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/purchasing/delivery-notes/search", new Dictionary<string, string?>
                {
                    ["q"] = term
                });
                break;
            }
            case "get_sales_delivery_details":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("code", out var codeElement) ||
                    codeElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantSalesDeliveryTools.TryValidateDeliveryCode(codeElement.GetString(), out var code))
                    throw new ArgumentException("Sales delivery detail lookup requires an exact 2–100 character delivery code.");

                if (!await ERPAssistantSalesDeliveryTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/sales/deliveries/search/details", new Dictionary<string, string?>
                {
                    ["code"] = code
                });
                break;
            }
            case "get_purchase_delivery_note_details":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("documentNumber", out var documentElement) ||
                    documentElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantPurchaseDeliveryNoteTools.TryValidateDocumentNumber(documentElement.GetString(), out var documentNumber))
                    throw new ArgumentException("Supplier delivery-note detail lookup requires an exact 2–80 character document number.");

                if (!await ERPAssistantPurchaseDeliveryNoteTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/purchasing/delivery-notes/search/details", new Dictionary<string, string?>
                {
                    ["documentNumber"] = documentNumber
                });
                break;
            }
            case "search_sales_invoices":
            case "search_sales_invoice_details":
            case "search_purchase_invoices":
            case "search_purchase_invoice_details":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantInvoiceTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Invoice search requires a 2–100 character term.");
                if (name == "search_sales_invoice_details")
                    path = QueryHelpers.AddQueryString("/api/sales/invoices/assistant-detail", new Dictionary<string, string?> { ["q"] = term });
                else if (name == "search_purchase_invoice_details")
                {
                    var hasReceiptSearch = receiptSearches.TryGetValue(term, out var exactReceiptCode);
                    if (hasReceiptSearch && exactReceiptCode is null)
                        return JsonSerializer.Serialize(new
                        {
                            errorCode = "receipt_not_confirmed", requiresClarification = true,
                            error = "No unique exact receipt code was confirmed. Ask for the exact receipt or invoice code."
                        });
                    path = QueryHelpers.AddQueryString("/api/purchasing/invoices/assistant-detail",
                        hasReceiptSearch
                            ? new Dictionary<string, string?> { ["q"] = exactReceiptCode, ["exactReceipt"] = "true" }
                            : new Dictionary<string, string?> { ["q"] = term });
                }
                else
                {
                    var endpoint = name == "search_sales_invoices" ? "/api/sales/invoices" : "/api/purchasing/invoices";
                    path = QueryHelpers.AddQueryString(endpoint, new Dictionary<string, string?>
                    {
                        ["q"] = term, ["page"] = "1", ["pageSize"] = "10"
                    });
                }
                break;
            }
            case "get_report_schema":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                var source = arguments.RootElement.TryGetProperty("source", out var sourceElement) && sourceElement.ValueKind == JsonValueKind.String
                    ? sourceElement.GetString() : null;
                var allowedSources = new HashSet<string>(ErpReportSources.All, StringComparer.Ordinal);
                if (props.Length != 1 || source is null || !allowedSources.Contains(source))
                    throw new ArgumentException("Invalid operational report source.");
                if (!await ERPAssistantReportAccess.IsSourceAllowedAsync(source, tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new UnauthorizedAccessException("ERP report source permission denied.");
                if (!await ERPAssistantReportAccess.IsReportCatalogAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new UnauthorizedAccessException("ERP report catalog permission denied.");
                path = "/api/reports/catalog";
                break;
            }
            case "generate_report":
            {
                var root = arguments.RootElement;
                var properties = root.EnumerateObject().ToArray();
                var allowedSources = new HashSet<string>(ErpReportSources.All, StringComparer.Ordinal);
                if (properties.Length != 5 || !root.TryGetProperty("source", out var sourceElement) || sourceElement.ValueKind != JsonValueKind.String ||
                    !allowedSources.Contains(sourceElement.GetString() ?? "") || !root.TryGetProperty("columns", out var columnsElement) ||
                    columnsElement.ValueKind != JsonValueKind.Array || columnsElement.GetArrayLength() is < 1 or > 10 ||
                    !root.TryGetProperty("filters", out var filtersElement) || filtersElement.ValueKind != JsonValueKind.Array || filtersElement.GetArrayLength() > 5 ||
                    !root.TryGetProperty("sortBy", out var sortByElement) || sortByElement.ValueKind != JsonValueKind.String ||
                    !root.TryGetProperty("descending", out var descendingElement) || descendingElement.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
                    throw new ArgumentException("Invalid bounded report arguments.");

                var source = sourceElement.GetString()!;
                if (!await ERPAssistantReportAccess.IsSourceAllowedAsync(source, tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new UnauthorizedAccessException("ERP report source permission denied.");
                if (!await ERPAssistantReportAccess.IsReportRunAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new UnauthorizedAccessException("ERP report execution permission denied.");
                if (!ERPAssistantReportAccess.HasBoundedDateWindow(source, filtersElement))
                    throw new ArgumentException("Date-based reports require a date window of at most 365 days.");

                var columns = columnsElement.EnumerateArray().Select(column =>
                {
                    if (column.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(column.GetString()) || column.GetString()!.Length > 64)
                        throw new ArgumentException("Invalid report column.");
                    return column.GetString()!;
                }).ToArray();
                if (columns.Distinct(StringComparer.Ordinal).Count() != columns.Length || !columns.Contains(sortByElement.GetString(), StringComparer.Ordinal))
                    throw new ArgumentException("Report columns must be unique and include the sort field.");

                var filters = filtersElement.EnumerateArray().Select(filter =>
                {
                    if (filter.ValueKind != JsonValueKind.Object || filter.EnumerateObject().Count() != 3 ||
                        !filter.TryGetProperty("field", out var fieldElement) || fieldElement.ValueKind != JsonValueKind.String ||
                        string.IsNullOrWhiteSpace(fieldElement.GetString()) || fieldElement.GetString()!.Length > 64 ||
                        !filter.TryGetProperty("operator", out var operatorElement) || operatorElement.ValueKind != JsonValueKind.String ||
                        !new[] { "equals", "contains", "gt", "gte", "lt", "lte", "isNull" }.Contains(operatorElement.GetString(), StringComparer.Ordinal) ||
                        !filter.TryGetProperty("value", out var valueElement) || valueElement.ValueKind != JsonValueKind.String ||
                        valueElement.GetString()!.Length > 200 || (operatorElement.GetString() == "isNull" && valueElement.GetString()!.Length != 0) ||
                        (operatorElement.GetString() != "isNull" && valueElement.GetString()!.Length == 0))
                        throw new ArgumentException("Invalid report filter.");
                    return new { field = fieldElement.GetString(), @operator = operatorElement.GetString(), value = valueElement.GetString() };
                }).ToArray();

                path = "/api/reports/run";
                postBody = new
                {
                    source = sourceElement.GetString(), columns, filters, sortBy = sortByElement.GetString(),
                    descending = descendingElement.GetBoolean(), page = 1, pageSize = 10
                };
                break;
            }
            case "get_hr_leave_summary":
            case "get_hr_attendance_summary":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 2 || !arguments.RootElement.TryGetProperty("from", out var fromElement) ||
                    fromElement.ValueKind != JsonValueKind.String || !arguments.RootElement.TryGetProperty("to", out var toElement) ||
                    toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantHrTools.TryValidatePeriod(fromElement.GetString(), toElement.GetString(),
                        IstanbulDateHelper.FromUtc(DateTimeOffset.UtcNow), out var from, out var to))
                    throw new ArgumentException("HR summary requires a past or current date window of at most 366 days.");

                if (!await ERPAssistantHrTools.IsReadAllowedAsync(name, tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                hrPeriodFrom = from;
                hrPeriodTo = to;
                path = name == "get_hr_attendance_summary"
                    ? QueryHelpers.AddQueryString("/api/hr/attendance", new Dictionary<string, string?>
                    {
                        ["from"] = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
                        ["to"] = to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)
                    })
                    : "/api/hr/leave-requests";
                break;
            }
            case "search_payroll_compensation":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 3 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("from", out var fromElement) || fromElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("to", out var toElement) || toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantHrTools.TryValidateCompensationSearch(termElement.GetString(), fromElement.GetString(), toElement.GetString(),
                        IstanbulDateHelper.FromUtc(DateTimeOffset.UtcNow), out var parsedPayrollTerm, out var parsedPayrollFrom, out var parsedPayrollTo))
                    throw new ArgumentException("Payroll compensation search requires a 2–100 character employee code/name and an explicit past/current date window of at most 366 days.");

                if (!await ERPAssistantHrTools.IsReadAllowedAsync(name, tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                payrollCompensationSearchTerm = parsedPayrollTerm;
                hrPeriodFrom = parsedPayrollFrom;
                hrPeriodTo = parsedPayrollTo;
                path = QueryHelpers.AddQueryString("/api/hr/payroll/compensation", new Dictionary<string, string?>
                {
                    ["q"] = parsedPayrollTerm,
                    ["from"] = parsedPayrollFrom.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
                    ["to"] = parsedPayrollTo.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)
                });
                break;
            }
            case "get_cash_flow_forecast":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 2 || !arguments.RootElement.TryGetProperty("from", out var fromElement) ||
                    fromElement.ValueKind != JsonValueKind.String || !arguments.RootElement.TryGetProperty("months", out var monthsElement) ||
                    monthsElement.ValueKind != JsonValueKind.Number || !monthsElement.TryGetInt32(out var months) ||
                    !ERPAssistantFinanceTools.TryValidatePeriod(fromElement.GetString(), months, out var from, out var horizon))
                    throw new ArgumentException("Cash-flow forecast requires a month-start date and a 1–12 month horizon.");

                if (!await ERPAssistantFinanceTools.IsReadAllowedAsync(name, tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/finance/cash-flow/forecast", new Dictionary<string, string?>
                {
                    ["from"] = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
                    ["months"] = horizon.ToString(System.Globalization.CultureInfo.InvariantCulture)
                });
                break;
            }
            case "get_budget_variance_summary":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantBudgetVarianceTools.TryValidateSearchTerm(termElement.GetString(), out var budgetTerm))
                    throw new ArgumentException("Budget variance search requires a 2–100 character budget-name term.");

                if (!await ERPAssistantBudgetVarianceTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/finance/budgets/assistant-summary", new Dictionary<string, string?>
                {
                    ["term"] = budgetTerm
                });
                break;
            }
            case "get_invoice_maturity_summary":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("asOfDate", out var dateElement) ||
                    dateElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantMaturityTools.TryValidateAsOfDate(dateElement.GetString(), DateTimeOffset.UtcNow, out var asOfDate))
                    throw new ArgumentException("Invoice maturity summary requires a valid past or current yyyy-MM-dd as-of date.");

                if (!await ERPAssistantMaturityTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                maturityAsOfDate = asOfDate;
                path = QueryHelpers.AddQueryString("/api/finance/maturities", new Dictionary<string, string?>
                {
                    ["asOfDate"] = asOfDate.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)
                });
                break;
            }
            case "search_fixed_assets":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantFixedAssetTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Fixed-asset search requires a 2–100 character term.");

                if (!await ERPAssistantFixedAssetTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/fixed-assets", new Dictionary<string, string?>
                {
                    ["q"] = term, ["page"] = "1", ["pageSize"] = "25"
                });
                break;
            }
            case "search_operational_projects":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantOperationalProjectTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Project search requires a 2–100 character term.");

                if (!await ERPAssistantOperationalProjectTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/projects", new Dictionary<string, string?>
                {
                    ["search"] = term, ["page"] = "1", ["pageSize"] = "10", ["sortBy"] = "code", ["sortDirection"] = "asc"
                });
                break;
            }
            case "get_operational_project_progress":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 3 || !arguments.RootElement.TryGetProperty("projectCode", out var codeElement) || codeElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("from", out var fromElement) || fromElement.ValueKind != JsonValueKind.String ||
                    !arguments.RootElement.TryGetProperty("to", out var toElement) || toElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantOperationalProjectTools.TryValidateProgressRequest(codeElement.GetString(), fromElement.GetString(), toElement.GetString(), out var projectCode, out var from, out var to))
                    throw new ArgumentException("Project progress requires an exact project code and explicit past/current date range of at most 366 days.");

                if (!await ERPAssistantOperationalProjectTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/projects/assistant-summary", new Dictionary<string, string?>
                {
                    ["projectCode"] = projectCode,
                    ["from"] = from.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
                    ["to"] = to.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture)
                });
                break;
            }
            case "search_commercial_contracts":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantCommercialContractTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Commercial contract search requires a 2–100 character term.");

                if (!await ERPAssistantCommercialContractTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/commercial-contracts", new Dictionary<string, string?>
                {
                    ["search"] = term, ["page"] = "1", ["pageSize"] = "10", ["sortBy"] = "code", ["sortDirection"] = "asc"
                });
                break;
            }
            case "search_foreign_trade_cases":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantForeignTradeTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Foreign-trade search requires a 2–100 character term.");

                if (!await ERPAssistantForeignTradeTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/foreign-trade/assistant-cases", new Dictionary<string, string?>
                {
                    ["term"] = term
                });
                break;
            }
            case "search_crm_opportunities":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantCrmOpportunityTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("CRM opportunity search requires a 2–100 character term.");

                if (!await ERPAssistantCrmOpportunityTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/crm/assistant-opportunities", new Dictionary<string, string?>
                {
                    ["term"] = term
                });
                break;
            }
            case "search_credit_facilities":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantCreditFacilityTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Credit facility search requires a 2–100 character code term.");

                if (!await ERPAssistantCreditFacilityTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/finance/credit-facilities/assistant-summary", new Dictionary<string, string?>
                {
                    ["term"] = term
                });
                break;
            }
            case "search_payment_instruments":
            {
                var props = arguments.RootElement.EnumerateObject().ToArray();
                if (props.Length != 1 || !arguments.RootElement.TryGetProperty("term", out var termElement) ||
                    termElement.ValueKind != JsonValueKind.String ||
                    !ERPAssistantPaymentInstrumentTools.TryValidateSearchTerm(termElement.GetString(), out var term))
                    throw new ArgumentException("Payment instrument search requires a 2–100 character term.");

                if (!await ERPAssistantPaymentInstrumentTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = QueryHelpers.AddQueryString("/api/finance/payment-instruments/", new Dictionary<string, string?>
                {
                    ["term"] = term,
                    ["page"] = "1",
                    ["pageSize"] = "10"
                });
                break;
            }
            case "get_financial_account_balances":
            {
                if (!ERPAssistantFinancialAccountTools.HasNoArguments(arguments.RootElement))
                    throw new ArgumentException("Financial-account balance lookup does not accept arguments.");

                if (!await ERPAssistantFinancialAccountTools.IsReadAllowedAsync(tenantId, userId,
                        user.FindFirstValue("role") ?? "", sourceAuthorizer, ct))
                    throw new ERPAssistantAccessDeniedException(name);

                path = "/api/finance/accounts";
                break;
            }
            default: throw new ArgumentException("Unknown read-only ERP tool.");
        }

        var client = clients.CreateClient("platform-api");
        using var request = new HttpRequestMessage(postBody is null ? HttpMethod.Get : HttpMethod.Post, path);
        if (postBody is not null) request.Content = JsonContent.Create(postBody);
        request.Headers.Authorization = System.Net.Http.Headers.AuthenticationHeaderValue.Parse(authorization);
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (response.StatusCode is System.Net.HttpStatusCode.Forbidden or System.Net.HttpStatusCode.Unauthorized)
            throw new ERPAssistantAccessDeniedException(name);
        if (!response.IsSuccessStatusCode)
        {
            if (name == "get_sales_delivery_details" && response.StatusCode == System.Net.HttpStatusCode.NotFound)
                return JsonSerializer.Serialize(new { error = "No authorized sales delivery matched that exact code.", errorCode = "not_found", requiresClarification = true });
            if (name == "get_sales_delivery_details" && response.StatusCode == System.Net.HttpStatusCode.Conflict)
                return JsonSerializer.Serialize(new { error = "More than one authorized sales delivery has that code. Ask for an exact unique delivery code.", errorCode = "ambiguous", requiresClarification = true });
            if (name == "get_purchase_delivery_note_details" && response.StatusCode == System.Net.HttpStatusCode.NotFound)
                return JsonSerializer.Serialize(new { error = "No authorized delivery note matched that exact document number.", errorCode = "not_found", requiresClarification = true });
            if (name == "get_purchase_delivery_note_details" && response.StatusCode == System.Net.HttpStatusCode.Conflict)
                return JsonSerializer.Serialize(new { error = "More than one authorized delivery note has that document number. Ask for an exact unique document number.", errorCode = "ambiguous", requiresClarification = true });
            return name is "get_supplier_balance" or "get_exchange_rate"
                ? JsonSerializer.Serialize(new
                {
                    error = $"ERP data request failed ({(int)response.StatusCode}).",
                    errorCode = response.StatusCode == System.Net.HttpStatusCode.NotFound ? "not_found" : "request_failed"
                })
                : JsonSerializer.Serialize(new { error = $"ERP data request failed ({(int)response.StatusCode})." });
        }
        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        using var result = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
        if (supplierBalanceId is Guid requestedSupplierId)
        {
            if (!result.RootElement.TryGetProperty("type", out var accountType)
                || !string.Equals(accountType.ToString(), "Supplier", StringComparison.OrdinalIgnoreCase))
                return JsonSerializer.Serialize(new { error = "Selected account is not a supplier.", errorCode = "invalid_target" });

            using var balanceRequest = new HttpRequestMessage(HttpMethod.Get, $"/api/customers/{requestedSupplierId:D}/balance");
            balanceRequest.Headers.Authorization = System.Net.Http.Headers.AuthenticationHeaderValue.Parse(authorization);
            using var balanceResponse = await client.SendAsync(balanceRequest, HttpCompletionOption.ResponseHeadersRead, ct);
            if (balanceResponse.StatusCode is System.Net.HttpStatusCode.Forbidden or System.Net.HttpStatusCode.Unauthorized)
                throw new ERPAssistantAccessDeniedException(name);
            if (!balanceResponse.IsSuccessStatusCode)
                return JsonSerializer.Serialize(new
                {
                    error = $"ERP data request failed ({(int)balanceResponse.StatusCode}).",
                    errorCode = balanceResponse.StatusCode == System.Net.HttpStatusCode.NotFound ? "not_found" : "request_failed"
                });
            await using var balanceStream = await balanceResponse.Content.ReadAsStreamAsync(ct);
            using var balanceResult = await JsonDocument.ParseAsync(balanceStream, cancellationToken: ct);
            return JsonSerializer.Serialize(balanceResult.RootElement);
        }
        if (name == "get_report_schema")
            return ERPReportSchemaToolResult.Serialize(result.RootElement, arguments.RootElement.GetProperty("source").GetString()!);
        if (name == "get_cash_flow_forecast")
            return ERPAssistantFinanceTools.SummarizeCashForecast(result.RootElement);
        if (name == "get_budget_variance_summary")
            return ERPAssistantBudgetVarianceTools.SummarizeBudgets(result.RootElement);
        if (name == "get_invoice_maturity_summary" && maturityAsOfDate is DateOnly maturityDate)
            return ERPAssistantMaturityTools.SummarizeMaturities(result.RootElement, maturityDate);
        if (name == "search_customer_ledger" && customerLedgerFrom is DateOnly ledgerFrom && customerLedgerTo is DateOnly ledgerTo)
            return ERPAssistantCustomerLedgerTools.SummarizeLedgerReport(result.RootElement, ledgerFrom, ledgerTo);
        if (name == "search_supplier_payments" && supplierPaymentFrom is DateOnly paymentFrom && supplierPaymentTo is DateOnly paymentTo)
            return ERPAssistantSupplierPaymentTools.SummarizeReport(result.RootElement, paymentFrom, paymentTo);
        if (name == "search_supplier_ledger" && supplierLedgerFrom is DateOnly supplierFrom && supplierLedgerTo is DateOnly supplierTo)
            return ERPAssistantSupplierLedgerTools.SummarizeReport(result.RootElement, supplierFrom, supplierTo);
        if (name == "search_inventory_movements" && inventoryMovementStockCode is string movementStockCode && inventoryMovementFrom is DateOnly movementFrom && inventoryMovementTo is DateOnly movementTo)
            return ERPAssistantInventoryMovementTools.SummarizeReport(result.RootElement, movementStockCode, movementFrom, movementTo);
        if (name == "search_inventory_genealogy" && genealogyStockCode is string tracedStockCode && genealogyTrackingCode is string trackedCode)
            return ERPAssistantInventoryGenealogyTools.SummarizeGenealogy(result.RootElement, tracedStockCode, trackedCode);
        if (name == "search_fixed_assets")
            return ERPAssistantFixedAssetTools.SummarizeSearchResult(result.RootElement);
        if (name == "search_operational_projects")
            return ERPAssistantOperationalProjectTools.SummarizeProjects(result.RootElement);
        if (name == "get_operational_project_progress")
            return ERPAssistantOperationalProjectTools.SummarizeProjectProgress(result.RootElement);
        if (name == "get_purchase_order_details")
            return ERPAssistantPurchaseOrderTools.SummarizeOrder(result.RootElement);
        if (name == "get_sales_order_details")
            return ERPAssistantSalesOrderTools.SummarizeOrder(result.RootElement);
        if (name == "search_commercial_contracts")
            return ERPAssistantCommercialContractTools.SummarizeContracts(result.RootElement);
        if (name == "search_foreign_trade_cases")
            return ERPAssistantForeignTradeTools.SummarizeCases(result.RootElement);
        if (name == "search_crm_opportunities")
            return ERPAssistantCrmOpportunityTools.SummarizeOpportunities(result.RootElement);
        if (name == "search_credit_facilities")
            return ERPAssistantCreditFacilityTools.SummarizeFacilities(result.RootElement);
        if (name == "search_payment_instruments")
            return ERPAssistantPaymentInstrumentTools.SummarizeSearchResult(result.RootElement);
        if (name == "get_financial_account_balances")
            return ERPAssistantFinancialAccountTools.SummarizeBalances(result.RootElement);
        if (name == "list_warehouses")
            return ERPWarehouseToolResult.Serialize(result.RootElement);
        if (name == "search_stock_items")
        {
            var items = result.RootElement.GetProperty("items").EnumerateArray().Select(item => new
            {
                code = item.GetProperty("code").GetString(), name = item.GetProperty("name").GetString(),
                unitCode = item.GetProperty("unitCode").GetString(), active = item.GetProperty("isActive").GetBoolean()
            });
            return JsonSerializer.Serialize(items);
        }
        if (name == "search_customer_accounts")
        {
            var items = result.RootElement.GetProperty("items").EnumerateArray().Select(item => new
            {
                id = item.GetProperty("id").GetGuid(), code = item.GetProperty("code").GetString(),
                name = item.GetProperty("name").GetString(), type = item.GetProperty("type").ToString(),
                active = item.GetProperty("isActive").GetBoolean()
            }).ToArray();
            customerAccountSelection.TryRememberUniqueSearchResult(result.RootElement);
            return JsonSerializer.Serialize(new { totalCount = result.RootElement.GetProperty("totalCount").GetInt32(), returned = items.Length, items });
        }
        if (name == "search_general_ledger_accounts")
            return ERPAssistantLedgerAccountTools.SummarizeAccounts(result.RootElement);
        if (name == "search_general_ledger_account_balances")
            return ERPAssistantLedgerAccountTools.SummarizeBalances(result.RootElement);
        if (name is "get_customer_balance" or "get_supplier_balance") return JsonSerializer.Serialize(result.RootElement);
        if (name == "get_exchange_rate")
        {
            var currencyCode = arguments.RootElement.GetProperty("currencyCode").GetString()!.Trim().ToUpperInvariant();
            var rateDate = DateOnly.ParseExact(arguments.RootElement.GetProperty("rateDate").GetString()!, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
            var matchingRate = result.RootElement.ValueKind == JsonValueKind.Array
                ? result.RootElement.EnumerateArray()
                    .Where(item => item.GetProperty("currencyCode").GetString() == currencyCode &&
                        DateOnly.ParseExact(item.GetProperty("rateDate").GetString()!, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) == rateDate)
                    .OrderByDescending(item => item.GetProperty("revision").GetInt32())
                    .Select(item => new
                    {
                        currencyCode,
                        rateDate = rateDate.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
                        revision = item.GetProperty("revision").GetInt32(),
                        rate = item.GetProperty("rate").GetDecimal(),
                        source = item.TryGetProperty("source", out var source) && source.ValueKind == JsonValueKind.String ? source.GetString() : null
                    }).FirstOrDefault()
                : null;
            return matchingRate is null
                ? JsonSerializer.Serialize(new { currencyCode, rateDate = rateDate.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), error = "No tenant-authorized exchange rate was found for this currency and date.", errorCode = "not_found" })
                : JsonSerializer.Serialize(matchingRate);
        }
        if (name == "search_sales_orders")
            return JsonSerializer.Serialize(new
            {
                totalCount = result.RootElement.GetProperty("totalCount").GetInt32(),
                returned = result.RootElement.GetProperty("items").GetArrayLength(),
                items = result.RootElement.GetProperty("items").EnumerateArray().Select(item => new
                {
                    code = item.GetProperty("code").GetString(),
                    orderDate = item.GetProperty("orderDate").GetString(), status = item.GetProperty("status").ToString(),
                    requestedDeliveryDate = item.GetProperty("requestedDeliveryDate").ValueKind == JsonValueKind.Null
                        ? null : item.GetProperty("requestedDeliveryDate").GetString()
                })
            });
        if (name == "search_purchase_orders")
            return JsonSerializer.Serialize(new
            {
                totalCount = result.RootElement.GetProperty("totalCount").GetInt32(),
                returned = result.RootElement.GetProperty("items").GetArrayLength(),
                items = result.RootElement.GetProperty("items").EnumerateArray().Select(item => new
                {
                    code = item.GetProperty("code").GetString(), supplier = item.GetProperty("supplierName").GetString(),
                    orderDate = item.GetProperty("orderDate").GetString(), status = item.GetProperty("status").ToString()
                })
            });
        if (name == "search_sales_quotes") return ERPAssistantSalesQuoteTools.SummarizeQuotes(result.RootElement);
        if (name == "search_purchase_requests") return ERPAssistantPurchaseRequestTools.SummarizeRequests(result.RootElement);
        if (name == "search_sales_invoices") return ERPAssistantInvoiceTools.SummarizeSalesInvoices(result.RootElement);
        if (name == "search_sales_invoice_details") return ERPAssistantInvoiceTools.SummarizeSalesInvoiceDetails(result.RootElement);
        if (name == "search_purchase_invoices") return ERPAssistantInvoiceTools.SummarizePurchaseInvoices(result.RootElement);
        if (name == "search_purchase_invoice_details") return ERPAssistantInvoiceTools.SummarizePurchaseInvoiceDetails(result.RootElement);
        if (name == "search_manufacturing_orders") return ERPAssistantManufacturingTools.SummarizeOrders(result.RootElement);
        if (name == "search_manufacturing_work_centers") return ERPAssistantWorkCenterTools.SummarizeSearchResult(result.RootElement);
        if (name == "search_sales_deliveries") return ERPAssistantSalesDeliveryTools.SummarizeDeliveries(result.RootElement);
        if (name == "get_sales_delivery_details") return ERPAssistantSalesDeliveryTools.SummarizeDeliveryDetails(result.RootElement);
        if (receiptSearchTerm is not null)
        {
            var summary = ERPAssistantPurchaseReceiptTools.SummarizeReceipts(result.RootElement);
            var exactMatches = result.RootElement.GetProperty("items").EnumerateArray()
                .Select(item => item.GetProperty("code").GetString()!)
                .Where(code => string.Equals(code, receiptSearchTerm, StringComparison.OrdinalIgnoreCase)).Take(2).ToArray();
            receiptSearches[receiptSearchTerm] = exactMatches.Length == 1 ? exactMatches[0] : null;
            return summary;
        }
        if (name == "search_purchase_delivery_notes") return ERPAssistantPurchaseDeliveryNoteTools.SummarizeNotes(result.RootElement);
        if (name == "get_purchase_delivery_note_details") return ERPAssistantPurchaseDeliveryNoteTools.SummarizeNoteDetails(result.RootElement);
        if (name == "generate_report")
            return ERPReportToolResult.Serialize(result.RootElement);
        if (name == "get_hr_leave_summary" && hrPeriodFrom is DateOnly leaveFrom && hrPeriodTo is DateOnly leaveTo)
            return ERPAssistantHrTools.SummarizeLeaves(result.RootElement.GetRawText(), leaveFrom, leaveTo);
        if (name == "get_hr_attendance_summary" && hrPeriodFrom is DateOnly attendanceFrom && hrPeriodTo is DateOnly attendanceTo)
            return ERPAssistantHrTools.SummarizeAttendance(result.RootElement.GetRawText(), attendanceFrom, attendanceTo);
        if (name == "search_payroll_compensation" && payrollCompensationSearchTerm is string compensationTerm &&
            hrPeriodFrom is DateOnly compensationFrom && hrPeriodTo is DateOnly compensationTo)
            return ERPAssistantHrTools.SummarizeCompensation(result.RootElement.GetRawText(), compensationTerm, compensationFrom, compensationTo);
        return JsonSerializer.Serialize(result.RootElement.EnumerateArray().Take(100).Select(item => new
        {
            code = item.GetProperty("code").GetString(), name = item.GetProperty("name").GetString(),
            unitCode = item.GetProperty("unitCode").GetString(), quantityOnHand = item.GetProperty("quantityOnHand").GetDecimal(),
            reservedQuantity = item.GetProperty("reservedQuantity").GetDecimal(), availableQuantity = item.GetProperty("availableQuantity").GetDecimal(),
            belowMinimum = item.GetProperty("belowMinimum").GetBoolean()
        }));
    }

    try
    {
        var history = body.History ?? Array.Empty<StudioChatTurn>();
        if (history.Count > 10 || history.Any(turn => turn.Role is not ("user" or "assistant") || turn.Content.Length > 2000))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["history"] = ["Sohbet geçmişi izin verilen sınırları aşıyor."] });
        var providerQuestion = ERPAssistantPrivacyFilter.RedactUserText(question);
        var providerHistory = history.Select(turn => turn with { Content = ERPAssistantPrivacyFilter.RedactUserText(turn.Content) }).ToArray();
        var answer = await ERPAssistantSharingConsent.InvokeProviderAsync(body.AISharingConfirmed,
            () => aiProvider.ReplyToERPDataQuestionAsync(providerQuestion, providerHistory, cancellationToken, ExecuteReadOnlyTool));
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "erp.ai.read_assistant", Resource = "read-only-erp-data" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { answer, readOnly = true });
    }
    catch (ERPAssistantAccessDeniedException error)
    {
        var requestId = httpContext.TraceIdentifier;
        var answer = error.ToolName is "get_customer_balance" or "get_supplier_balance" or "search_customer_ledger"
            ? $"Bu cari hesap için erişim izniniz yok. TenantAdmin'den cari kayıt okuma ve kayıt düzeyindeki erişim politikanızı gözden geçirmesini isteyin. Başvuru kodu: {requestId}"
            : $"İstenen ERP verisi için erişim izniniz yok. TenantAdmin'den ilgili modülün okuma ve kayıt düzeyindeki erişim politikasını gözden geçirmesini isteyin. Başvuru kodu: {requestId}";
        return Results.Ok(new { answer, readOnly = true, requestId });
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI sağlayıcısı yapılandırılmamış.", statusCode: 503); }
    catch (AIProviderResponseException error) { return Results.Problem(error.Message, statusCode: 502); }
}).RequireAuthorization(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build()).RequireRateLimiting("ai-chat");

app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/test-requests", async (Guid projectId, Guid requestId, CreateWorkspaceTestRequest body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var workspace = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (workspace is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(workspace.WorkspaceBranchName)) return Results.Conflict(new { error = "İzole çalışma dalı hazır değil." });
    if (string.IsNullOrWhiteSpace(body.TargetPath) || body.TargetPath.Length > 500 || string.IsNullOrWhiteSpace(body.Note) || body.Note.Trim().Length > 1000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["testRequest"] = ["Keşfedilmiş test hedefi ve en fazla 1000 karakterlik not gerekli."] });
    var target = body.TargetPath.Trim();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: 503);
    using (var client = clients.CreateClient("workspace-runner"))
    {
        client.BaseAddress = runnerUri;
        using var discoveryMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{workspace.Id:D}/test-discovery");
        discoveryMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, workspace.Id, "workspace.tests.discover"));
        using var discoveryResponse = await client.SendAsync(discoveryMessage, cancellationToken);
        if (!discoveryResponse.IsSuccessStatusCode) return Results.Problem("Test hedefleri doğrulanamadı.", statusCode: 502);
        var discovery = await discoveryResponse.Content.ReadFromJsonAsync<RunnerTestDiscovery>(cancellationToken: cancellationToken);
        if (discovery is null || !discovery.Targets.Any(x => string.Equals(x.Path, target, StringComparison.Ordinal)))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["targetPath"] = ["Yalnızca çalışma alanında keşfedilmiş test hedefi seçilebilir."] });
    }
    var duplicate = await db.DevelopmentRequests.AnyAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.CreatedByUserId == userId && x.Status == "TestApprovalPending" && x.Description.Contains(requestId.ToString()) && x.Description.Contains(target), cancellationToken);
    if (duplicate) return Results.Conflict(new { error = "Bu hedef için bekleyen bir test talebiniz zaten var." });
    var payload = System.Text.Json.JsonSerializer.Serialize(new { workspaceRequestId = requestId, targetPath = target, note = body.Note.Trim() });
    var testRequest = new DevelopmentRequest { TenantId = tenantId, ProjectId = projectId, CreatedByUserId = userId, Title = "Test çalıştırma talebi", Description = payload, Status = "TestApprovalPending" };
    db.DevelopmentRequests.Add(testRequest);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.test-requested", Resource = $"{testRequest.Id}:{requestId}:{target}" });
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/studio/test-requests/{testRequest.Id:D}", new { id = testRequest.Id, projectId, workspaceRequestId = requestId, targetPath = target, note = body.Note.Trim(), status = testRequest.Status });
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/tenant-admins", async (Guid? excludeUserId, ClaimsPrincipal user, PlatformDbContext platformDb, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out _)) return Results.Forbid();
    var admins = await platformDb.TenantMemberships.AsNoTracking().Where(x => x.TenantId == tenantId && x.Role == "TenantAdmin" && x.Tenant.IsActive && x.User.IsActive && (excludeUserId == null || x.UserId != excludeUserId))
        .OrderBy(x => x.User.Email).Select(x => new { userId = x.UserId, email = x.User.Email, role = x.Role }).ToListAsync(cancellationToken);
    return Results.Ok(admins);
}).RequireAuthorization().WithMetadata(StudioSelfAuthorizedEndpoint.Instance);
app.MapGet("/studio/test-requests/pending", async (ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var isAdmin = user.IsInRole("TenantAdmin");
    var query = db.DevelopmentRequests.AsNoTracking().Where(x => x.TenantId == tenantId && x.Status == "TestApprovalPending" && x.ProjectId != null && (isAdmin || db.DevelopmentProjectAccesses.Any(a => a.TenantId == tenantId && a.ProjectId == x.ProjectId && a.UserId == userId && a.AccessLevel == "Maintainer")));
    var rows = await query.OrderBy(x => x.CreatedAt).Take(100).Select(x => new { x.Id, x.ProjectId, x.CreatedByUserId, x.Description, x.CreatedAt }).ToListAsync(cancellationToken);
    return Results.Ok(rows.Select(x => { using var json = System.Text.Json.JsonDocument.Parse(x.Description); var root = json.RootElement; return new { x.Id, x.ProjectId, x.CreatedByUserId, workspaceRequestId = root.GetProperty("workspaceRequestId").GetGuid(), targetPath = root.GetProperty("targetPath").GetString(), note = root.GetProperty("note").GetString(), x.CreatedAt }; }));
}).RequireAuthorization().WithMetadata(StudioSelfAuthorizedEndpoint.Instance);
app.MapPost("/studio/test-requests/{id:guid}/review", async (Guid id, ReviewTestRequest body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    await using var reviewLock = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancellationToken);
    var testRequest = await db.DevelopmentRequests.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == "TestApprovalPending", cancellationToken);
    if (testRequest is null || testRequest.ProjectId is null) return Results.NotFound();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == testRequest.ProjectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (testRequest.CreatedByUserId == userId) return Results.Forbid();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (body.Outcome is not ("Approve" or "Reject")) return Results.BadRequest(new { error = "Approve veya Reject seçin." });
    if (body.Outcome == "Approve" && !body.ExecutionConfirmed) return Results.BadRequest(new { error = "Testi sandbox içinde çalıştırmak için açık onay gerekli." });
    if (body.Outcome == "Reject" && (string.IsNullOrWhiteSpace(body.Note) || body.Note.Trim().Length > 1000)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["note"] = ["Ret için en fazla 1000 karakterlik gerekçe gerekli."] });
    using var requestJson = System.Text.Json.JsonDocument.Parse(testRequest.Description);
    var workspaceId = requestJson.RootElement.GetProperty("workspaceRequestId").GetGuid();
    var targetPath = requestJson.RootElement.GetProperty("targetPath").GetString()!;
    if (body.Outcome == "Reject")
    {
        testRequest.Status = "TestRejected";
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.test-request-rejected", Resource = $"{id}:{body.Note!.Trim()}" });
        await db.SaveChangesAsync(cancellationToken);
        await reviewLock.CommitAsync(cancellationToken);
        return Results.Ok(new { id, status = testRequest.Status });
    }
    var workspace = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == testRequest.ProjectId && x.Id == workspaceId && x.Status == "Ready", cancellationToken);
    if (workspace is null || string.IsNullOrWhiteSpace(workspace.WorkspaceBranchName)) return Results.Conflict(new { error = "Çalışma alanı veya izole dal artık hazır değil." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp) return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: 503);
    using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
    using var run = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{workspaceId:D}/test-runs") { Content = JsonContent.Create(new RunnerTestRunRequest(targetPath)) };
    run.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, workspaceId, "workspace.tests.execute"));
    using var runResponse = await client.SendAsync(run, cancellationToken);
    if (runResponse.StatusCode == HttpStatusCode.TooManyRequests) return Results.Json(await runResponse.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken) ?? new { error = "Test kuyruğu dolu." }, statusCode: 429);
    if (runResponse.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(await runResponse.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken));
    if (runResponse.StatusCode != HttpStatusCode.Accepted) return Results.Problem("Onaylanan test başlatılamadı.", statusCode: 502);
    var job = await runResponse.Content.ReadFromJsonAsync<RunnerTestRunCreated>(cancellationToken: cancellationToken);
    if (job is null) return Results.Problem("Runner geçersiz test işi yanıtı döndürdü.", statusCode: 502);
    testRequest.Status = "TestApproved";
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.test-approved-and-started", Resource = $"{id}:{job.JobId}" });
    await db.SaveChangesAsync(cancellationToken);
    await reviewLock.CommitAsync(cancellationToken);
    return Results.Accepted($"/studio/projects/{testRequest.ProjectId:D}/workspace-requests/{workspaceId:D}/test-runs/{job.JobId:D}", job);
}).RequireAuthorization().WithMetadata(StudioSelfAuthorizedEndpoint.Instance).RequireRateLimiting("workspace-write");

app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/test-runs", async (Guid projectId, Guid requestId, [FromBody] CreateWorkspaceTestRun body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.ExecutionConfirmed) return Results.BadRequest(new { error = "Proje kodunu yalıtılmış sandbox içinde çalıştırmak için açık onay gerekli." });
    var isDotNetTarget = Path.GetExtension(body.TargetPath ?? "").Equals(".csproj", StringComparison.OrdinalIgnoreCase);
    var isNodeTarget = Path.GetFileName(body.TargetPath ?? "").Equals("package.json", StringComparison.OrdinalIgnoreCase);
    var isPythonTarget = Path.GetExtension(body.TargetPath ?? "").Equals(".py", StringComparison.OrdinalIgnoreCase);
    var isGoTarget = Path.GetExtension(body.TargetPath ?? "").Equals(".go", StringComparison.OrdinalIgnoreCase);
    var isRustTarget = Path.GetFileName(body.TargetPath ?? "").Equals("Cargo.toml", StringComparison.OrdinalIgnoreCase);
    if ((!IsStudioSourcePath(body.TargetPath) && !IsStudioCargoManifestPath(body.TargetPath)) || (!isDotNetTarget && !isNodeTarget && !isPythonTarget && !isGoTarget && !isRustTarget))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["targetPath"] = ["Yalnız keşfedilmiş bir .NET, Node.js, Python, Go veya Rust test hedefi çalıştırılabilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Test çalıştırmadan önce izole çalışma dalı oluşturulmalı." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/test-runs")
        { Content = System.Net.Http.Json.JsonContent.Create(new RunnerTestRunRequest(body.TargetPath)) };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.execute"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(await response.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken));
        if (response.StatusCode == HttpStatusCode.BadRequest) return Results.BadRequest(await response.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken));
        if (response.StatusCode == HttpStatusCode.TooManyRequests)
            return Results.Json(await response.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken) ?? new { error = "Test sandbox kuyruğu dolu. Birkaç dakika sonra yeniden deneyin." }, statusCode: StatusCodes.Status429TooManyRequests);
        if (response.StatusCode == HttpStatusCode.ServiceUnavailable) return Results.Problem("Workspace sandbox kuyruğu kullanılamıyor.", statusCode: StatusCodes.Status503ServiceUnavailable);
        if (response.StatusCode != HttpStatusCode.Accepted) return Results.Problem("Sandbox testi kuyruğa alınamadı.", statusCode: StatusCodes.Status502BadGateway);
        var job = await response.Content.ReadFromJsonAsync<RunnerTestRunCreated>(cancellationToken: cancellationToken);
        if (job is null) return Results.Problem("Runner geçersiz test işi yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.tests.requested", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Accepted($"/studio/projects/{projectId:D}/workspace-requests/{requestId:D}/test-runs/{job.JobId:D}", job);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sandbox test işi kuyruğa alınırken zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/test-runs/{jobId:guid}", async (Guid projectId, Guid requestId, Guid jobId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-runs/{jobId:D}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.status"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound();
        if (!response.IsSuccessStatusCode) return Results.Problem("Sandbox test durumu okunamadı.", statusCode: StatusCodes.Status502BadGateway);
        var status = await response.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (status is null) return Results.Problem("Runner geçersiz test durumu döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        var isTerminal = status.Status is "Passed" or "Failed" or "TimedOut" or "QueueExpired" or "DependencyUnavailable" or "Rejected" or "SandboxError";
        if (isTerminal)
        {
            var resource = $"{request.Id:D}:{jobId:D}";
            if (!await db.AuditEvents.AnyAsync(x => x.TenantId == tenantId && x.Action == "studio.workspace.tests.completed" && x.Resource == resource, cancellationToken))
            {
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.tests.completed", Resource = resource });
                await db.SaveChangesAsync(cancellationToken);
            }
        }
        return Results.Ok(status);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sandbox test durumu isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/test-runs/latest-passed", async (Guid projectId, Guid requestId, string? commitSha, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (commitSha is null || !IsCommitSha(commitSha)) return Results.BadRequest(new { error = "Commit kimliği geçersiz." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-runs/latest-passed?commitSha={Uri.EscapeDataString(commitSha)}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.status"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("Sandbox test kanıtı okunamadı.", statusCode: StatusCodes.Status502BadGateway);
        var result = await response.Content.ReadFromJsonAsync<RunnerLatestPassedTest>(cancellationToken: cancellationToken);
        return result is null ? Results.Problem("Runner geçersiz test kanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway) : Results.Ok(result);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sandbox test kanıtı isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Runner geçersiz test kanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/build-runs", async (Guid projectId, Guid requestId, CreateWorkspaceTestRun body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.ExecutionConfirmed) return Results.BadRequest(new { error = "Proje kodunu sandbox içinde build etmek için açık onay gerekli." });
    var isDotNetTarget = Path.GetExtension(body.TargetPath ?? "").Equals(".csproj", StringComparison.OrdinalIgnoreCase);
    var isNodeTarget = Path.GetFileName(body.TargetPath ?? "").Equals("package.json", StringComparison.OrdinalIgnoreCase);
    var isPythonTarget = Path.GetExtension(body.TargetPath ?? "").Equals(".py", StringComparison.OrdinalIgnoreCase);
    var isGoTarget = IsStudioGoManifestPath(body.TargetPath);
    var isRustTarget = IsStudioCargoManifestPath(body.TargetPath);
    if ((!IsStudioSourcePath(body.TargetPath) && !isGoTarget && !isRustTarget) ||
        (!isDotNetTarget && !isNodeTarget && !isPythonTarget && !isGoTarget && !isRustTarget))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["targetPath"] = ["Yalnız keşfedilmiş .NET, Node.js, Python, Go veya Rust build hedefleri kullanılabilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Build çalıştırmadan önce izole çalışma dalı oluşturulmalı." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/build-runs") { Content = System.Net.Http.Json.JsonContent.Create(new RunnerWorkspaceBuildRequest(body.TargetPath)) };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.build.execute"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(await response.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken));
        if (response.StatusCode == HttpStatusCode.BadRequest) return Results.BadRequest(await response.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken));
        if (response.StatusCode == HttpStatusCode.TooManyRequests) return Results.Json(await response.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken) ?? new { error = "Sandbox kuyruğu dolu." }, statusCode: StatusCodes.Status429TooManyRequests);
        if (response.StatusCode == HttpStatusCode.ServiceUnavailable) return Results.Problem("Workspace Sandbox kuyruğu kullanılamıyor.", statusCode: StatusCodes.Status503ServiceUnavailable);
        if (response.StatusCode != HttpStatusCode.Accepted) return Results.Problem("Sandbox build işi kuyruğa alınamadı.", statusCode: StatusCodes.Status502BadGateway);
        var job = await response.Content.ReadFromJsonAsync<RunnerTestRunCreated>(cancellationToken: cancellationToken);
        if (job is null) return Results.Problem("Runner geçersiz build işi yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.builds.requested", Resource = $"{request.Id:D}:{job.JobId:D}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Accepted($"/studio/projects/{projectId:D}/workspace-requests/{requestId:D}/build-runs/{job.JobId:D}", job);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sandbox build işi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/build-runs/{jobId:guid}", async (Guid projectId, Guid requestId, Guid jobId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/build-runs/{jobId:D}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.build.status"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound();
        if (!response.IsSuccessStatusCode) return Results.Problem("Sandbox build durumu okunamadı.", statusCode: StatusCodes.Status502BadGateway);
        var status = await response.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (status is null) return Results.Problem("Runner geçersiz build durumu döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        if (status.Status is "Built" or "BuildFailed" or "TimedOut" or "QueueExpired" or "DependencyUnavailable" or "Rejected" or "SandboxError")
        {
            var resource = $"{request.Id:D}:{jobId:D}";
            if (!await db.AuditEvents.AnyAsync(x => x.TenantId == tenantId && x.Action == "studio.workspace.builds.completed" && x.Resource == resource, cancellationToken))
            {
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.builds.completed", Resource = resource });
                await db.SaveChangesAsync(cancellationToken);
            }
        }
        return Results.Ok(status);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sandbox build durumu zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz build yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/sandbox-error-analysis/{jobId:guid}", async (Guid projectId, Guid requestId, Guid jobId, CreateSandboxErrorAnalysis body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (body.Operation is not ("test" or "build")) return Results.ValidationProblem(new Dictionary<string, string[]> { ["operation"] = ["İşlem test veya build olmalıdır."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "İzole çalışma dalı hazır değil." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        var scope = body.Operation == "test" ? "workspace.tests.status" : "workspace.build.status";
        var route = body.Operation == "test" ? "test-runs" : "build-runs";
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/{route}/{jobId:D}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, scope));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound();
        if (!response.IsSuccessStatusCode) return Results.Problem("Sandbox işi okunamadı.", statusCode: StatusCodes.Status502BadGateway);
        var status = await response.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (status is null) return Results.Problem("Runner geçersiz sandbox sonucu döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        var failed = body.Operation == "test" ? status.Status is "Failed" or "TimedOut" or "QueueExpired" or "DependencyUnavailable" or "Rejected" or "SandboxError"
            : status.Status is "BuildFailed" or "TimedOut" or "QueueExpired" or "DependencyUnavailable" or "Rejected" or "SandboxError";
        if (!failed) return Results.Conflict(new { error = "Yalnızca başarısız veya tamamlanamayan sandbox işleri analiz edilebilir.", status = status.Status });
        var context = new SandboxErrorContext(body.Operation, status.TargetPath, status.Status, status.ExitCode,
            SandboxLogRedactor.Redact(status.Message), SandboxLogRedactor.Redact(status.Output), status.CommitSha);
        var triage = SandboxFailureTriage.Classify(context.Operation, context.Status, context.Message, context.Output);
        if (SandboxFailureTriage.RequiresAISharingConsent(triage) && !body.AISharingConfirmed)
            return Results.BadRequest(new { error = "Sandbox çıktısını maskeleyip OpenAI’ye göndermek için açık onay gerekli." });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.sandbox-error-analysis.requested", Resource = $"{request.Id:D}:{jobId:D}" });
        await db.SaveChangesAsync(cancellationToken);
        SandboxErrorAnalysis analysis;
        if (SandboxFailureTriage.RequiresAiAnalysis(triage))
        {
            if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"]))
                return Results.Problem("AI sağlayıcısı yapılandırılmadı.", statusCode: StatusCodes.Status503ServiceUnavailable);
            analysis = await aiProvider.AnalyzeSandboxErrorAsync(project.Name, request.WorkspaceBranchName, context, cancellationToken);
        }
        else
        {
            analysis = new SandboxErrorAnalysis(
                triage.Summary,
                "Bu sonuç için deterministik sınıflandırma AI kaynak incelemesi önermiyor.",
                new[] { triage.NextStep },
                new[] { "AI sağlayıcısına istek gönderilmedi.", "Bu sonuç otomatik kod değişikliği oluşturmaz." });
        }
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.sandbox-error-analysis.completed", Resource = $"{request.Id:D}:{jobId:D}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { jobId, analysis, triage, operation = body.Operation, targetPath = status.TargetPath, status = status.Status, commitSha = status.CommitSha, outputWasRedacted = true, sourceOutputPersisted = false });
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI sağlayıcısı yapılandırılmadı.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI sandbox hata analizi yanıtı alınamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner veya AI sağlayıcısına bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Runner veya AI sağlayıcısı geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sandbox hata analizi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("ai-tester");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, HttpContext http, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var requestExists = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .AnyAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (!requestExists) return Results.NotFound();
    var candidates = await db.ReleaseCandidateRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
        .OrderByDescending(x => x.CreatedAt)
        .Take(100)
        .ToListAsync(cancellationToken);
    if (http.Request.Query["refreshGithub"] == "true" && CanManageProject(user, project.AccessGrants, userId) && project.GitHubInstallationId is long installationId)
    {
        try
        {
            using var github = clients.CreateClient("github-api");
            foreach (var candidate in candidates.Where(x => x.GitHubPullRequestNumber.HasValue && x.GitHubRepository != null && x.GitHubPullRequestState != "merged").Take(10))
            {
                var installationToken = await tokenProvider.CreateRepositoryTokenAsync(installationId, candidate.GitHubRepository!, cancellationToken);
                github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
                var repoPath = string.Join('/', candidate.GitHubRepository!.Split('/').Select(Uri.EscapeDataString));
                using var response = await github.GetAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}", cancellationToken);
                if (!response.IsSuccessStatusCode) return Results.Problem("GitHub PR durumu yenilenemedi.", statusCode: 502);
                var snapshot = await response.Content.ReadFromJsonAsync<GitHubPullRequestResponse>(cancellationToken: cancellationToken);
                if (snapshot is null || snapshot.Number != candidate.GitHubPullRequestNumber) return Results.Problem("GitHub PR yanıtı doğrulanamadı.", statusCode: 502);
                if (snapshot.UpdatedAt is null) return Results.Problem("GitHub PR zaman bilgisi okunamadı.", statusCode: 502);
                var state = snapshot.Merged ? "merged" : snapshot.Draft ? "draft" : snapshot.State ?? "unknown";
                var webhook = new GitHubPullRequestWebhookEvent(candidate.GitHubRepository!, snapshot.Number, state, "manual-refresh", snapshot.UpdatedAt.Value, snapshot.Head?.Sha, installationId);
                if (GitHubPullRequestStateSynchronizer.TryApply(candidate, webhook, "manual-refresh", out var audit))
                {
                    db.Attach(candidate);
                    db.Entry(candidate).Property(x => x.GitHubPullRequestState).IsModified = true;
                    db.Entry(candidate).Property(x => x.GitHubPullRequestUpdatedAt).IsModified = true;
                    if (audit is not null) db.AuditEvents.Add(audit);
                }
            }
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (GitHubAppConfigurationException) { return Results.Problem("GitHub App yapılandırması gerekli.", statusCode: 503); }
        catch (GitHubIntegrationException) { return Results.Problem("GitHub repository erişimi doğrulanamadı.", statusCode: 502); }
        catch (HttpRequestException) { return Results.Problem("GitHub’a bağlanılamadı.", statusCode: 502); }
    }
    var candidateIds = candidates.Select(x => x.Id).ToArray();
    var reviews = await db.ReleaseCandidateReviewRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && candidateIds.Contains(x.ReleaseCandidateId))
        .ToDictionaryAsync(x => x.ReleaseCandidateId, cancellationToken);
    return Results.Ok(candidates.Select(candidate =>
    {
        reviews.TryGetValue(candidate.Id, out var review);
        return new ReleaseCandidateView(candidate.Id, candidate.WorkspaceRequestId, candidate.BranchName, candidate.CommitSha, candidate.TestJobId,
            candidate.TestTargetPath, candidate.TestSnapshotSha256, candidate.TestCompletedAt, candidate.CreatedAt, candidate.CreatedByUserId,
            review?.Decision, review?.Note, review?.CreatedAt, review?.ReviewedByUserId,
            CanManageProject(user, project.AccessGrants, userId) && review is null && candidate.CreatedByUserId != userId,
            candidate.GitHubPullRequestNumber, candidate.GitHubPullRequestUrl, candidate.GitHubPullRequestState);
    }));
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-versions", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidateIds = await db.ReleaseCandidateRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
        .Select(x => x.Id).ToListAsync(cancellationToken);
    var versions = await db.StudioReleaseVersionRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && candidateIds.Contains(x.ReleaseCandidateId))
        .OrderByDescending(x => x.CreatedAt)
        .Select(x => new StudioReleaseVersionView(x.Id, x.ReleaseCandidateId, x.Version, x.CommitSha, x.CreatedAt, x.CreatedByUserId))
        .ToListAsync(cancellationToken);
    return Results.Ok(versions);
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-packages", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidateIds = await db.ReleaseCandidateRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
        .Select(x => x.Id).ToListAsync(cancellationToken);
    var versionIds = await db.StudioReleaseVersionRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && candidateIds.Contains(x.ReleaseCandidateId))
        .Select(x => x.Id).ToListAsync(cancellationToken);
    var packages = await db.StudioReleasePackageRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && versionIds.Contains(x.ReleaseVersionId))
        .OrderByDescending(x => x.CreatedAt)
        .Select(x => new StudioReleasePackageView(x.Id, x.ReleaseVersionId, x.Version, x.CommitSha, x.TestSnapshotSha256, x.PackageSha256, x.FileName, x.SizeBytes, x.CreatedAt, x.CreatedByUserId))
        .ToListAsync(cancellationToken);
    return Results.Ok(packages);
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-versions/{versionId:guid}/package", async (Guid projectId, Guid requestId, Guid versionId, ConfirmReleasePackage body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirmation) return Results.BadRequest(new { error = "Sürüm paketi oluşturmak için açık onay gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var version = await db.StudioReleaseVersionRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == versionId, cancellationToken);
    if (version is null) return Results.NotFound();
    if (await db.StudioReleasePackageRecords.AnyAsync(x => x.TenantId == tenantId && x.ReleaseVersionId == versionId, cancellationToken))
        return Results.Conflict(new { error = "Bu sürüm için paket zaten oluşturulmuş; paket kaydı değiştirilemez." });
    var candidate = await db.ReleaseCandidateRecords
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == version.ReleaseCandidateId, cancellationToken);
    if (candidate is null || !string.Equals(candidate.CommitSha, version.CommitSha, StringComparison.OrdinalIgnoreCase)) return Results.Conflict(new { error = "Sürüm adayı ve sürüm metadata'sı eşleşmiyor." });
    if (!GitHubPullRequestReleaseRules.CanRelease(candidate)) return Results.Conflict(new { error = "Bağlı GitHub PR kapalı veya geçerli durumda değil; yeni paket için PR yeniden açılmalı ya da birleştirilmeli." });
    var review = await db.ReleaseCandidateReviewRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidate.Id, cancellationToken);
    if (review?.Decision != "Approved")
        return Results.Conflict(new { error = "Paket için yetkili kullanıcı onayı gerekli." });
    var workspaceRequest = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (workspaceRequest is null || workspaceRequest.WorkspaceBranchName != candidate.BranchName)
        return Results.Conflict(new { error = "Sürüm adayının izole çalışma alanı artık hazır değil." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var gitMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{requestId:D}/git-status");
        gitMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, requestId, "workspace.git-status.read"));
        using var gitResponse = await client.SendAsync(gitMessage, cancellationToken);
        if (!gitResponse.IsSuccessStatusCode) return Results.Problem("Sürüm adayı Git durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await gitResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.Truncated || git.TotalChangedFiles != 0 || git.Files.Count != 0 || git.BranchName != candidate.BranchName || !string.Equals(git.HeadCommitSha, version.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Aynı temiz commit üzerindeki sürüm adayı gerekli." });
        using var testMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{requestId:D}/test-runs/{candidate.TestJobId:D}");
        testMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, requestId, "workspace.tests.status"));
        using var testResponse = await client.SendAsync(testMessage, cancellationToken);
        if (testResponse.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Başarılı sandbox test kanıtı bulunamadı." });
        if (!testResponse.IsSuccessStatusCode) return Results.Problem("Sandbox test kanıtı doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var test = await testResponse.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (test is null || test.Status != "Passed" || test.Success != true || test.CompletedAt is null || test.HasUncommittedChanges ||
            !string.Equals(test.CommitSha, version.CommitSha, StringComparison.OrdinalIgnoreCase) || !string.Equals(test.SnapshotSha256, candidate.TestSnapshotSha256, StringComparison.OrdinalIgnoreCase) || test.TargetPath != candidate.TestTargetPath)
            return Results.Conflict(new { error = "Paket için aynı commit ve snapshot üzerindeki başarılı sandbox testi gerekli." });
        var packageId = Guid.NewGuid();
        var createMessage = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{requestId:D}/release-packages")
        {
            Content = JsonContent.Create(new RunnerCreateReleasePackage(packageId, version.Version, version.CommitSha, candidate.TestJobId, candidate.TestTargetPath, candidate.TestSnapshotSha256, true))
        };
        createMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, requestId, "workspace.release-package.create"));
        using var createResponse = await client.SendAsync(createMessage, cancellationToken);
        if (!createResponse.IsSuccessStatusCode)
        {
            var detail = "Sürüm paketi Runner tarafından oluşturulamadı.";
            if ((int)createResponse.StatusCode < 500)
            {
                var content = await createResponse.Content.ReadAsStringAsync(cancellationToken);
                if (content.Length <= 4096)
                {
                    using var payload = System.Text.Json.JsonDocument.Parse(content);
                    if (payload.RootElement.TryGetProperty("error", out var reason) && reason.ValueKind == System.Text.Json.JsonValueKind.String)
                        detail = reason.GetString() ?? detail;
                }
            }
            return Results.Problem(detail, statusCode: (int)createResponse.StatusCode >= 500 ? StatusCodes.Status502BadGateway : StatusCodes.Status409Conflict);
        }
        var package = await createResponse.Content.ReadFromJsonAsync<RunnerReleasePackage>(cancellationToken: cancellationToken);
        if (package is null || package.PackageId != packageId || package.Version != version.Version || package.CommitSha != version.CommitSha || package.SizeBytes is <= 0 or > 100 * 1024 * 1024 || !IsSha256(package.PackageSha256) || package.FileCount <= 0 || package.FileCount > 20_000)
            return Results.Problem("Workspace Runner geçersiz paket metadata'sı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        var record = new StudioReleasePackageRecord { Id = packageId, TenantId = tenantId, ProjectId = projectId, ReleaseVersionId = versionId, CreatedByUserId = userId,
            Version = version.Version, CommitSha = version.CommitSha, TestSnapshotSha256 = candidate.TestSnapshotSha256, PackageSha256 = package.PackageSha256.ToUpperInvariant(),
            FileName = package.FileName, SizeBytes = package.SizeBytes, CreatedAt = package.CreatedAt };
        db.StudioReleasePackageRecords.Add(record);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.package.created", Resource = $"{requestId:D}:{versionId:D}:{packageId:D}:{record.PackageSha256}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new StudioReleasePackageView(record.Id, record.ReleaseVersionId, record.Version, record.CommitSha, record.TestSnapshotSha256, record.PackageSha256, record.FileName, record.SizeBytes, record.CreatedAt, userId));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sürüm paketi oluşturma zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (DbUpdateException) { return Results.Conflict(new { error = "Bu sürüm için paket zaten oluşturulmuş." }); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-packages/{packageId:guid}/deployments/staging", async (Guid projectId, Guid requestId, Guid packageId, CreateStagingDeployment body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirmation || body.IdempotencyKey == Guid.Empty) return Results.BadRequest(new { error = "Açık staging onayı ve idempotency anahtarı gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var workspaceRequest = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (workspaceRequest is null) return Results.NotFound();
    var package = await db.StudioReleasePackageRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == packageId, cancellationToken);
    if (package is null) return Results.NotFound();
    var version = await db.StudioReleaseVersionRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == package.ReleaseVersionId, cancellationToken);
    var candidate = version is null ? null : await db.ReleaseCandidateRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == version.ReleaseCandidateId, cancellationToken);
    if (candidate is null || version is null || candidate.CommitSha != package.CommitSha || version.CommitSha != package.CommitSha)
        return Results.Conflict(new { error = "Paket, sürüm adayı ve commit aynı proje/istek kapsamında eşleşmiyor." });
    if (body.RollbackTargetDeploymentId is null && !GitHubPullRequestReleaseRules.CanRelease(candidate)) return Results.Conflict(new { error = "Bağlı GitHub PR kapalı veya geçerli durumda değil; staging için PR yeniden açılmalı ya da birleştirilmeli." });
    if (body.RollbackTargetDeploymentId is null && candidate.WorkspaceRequestId != requestId)
        return Results.Conflict(new { error = "Normal dağıtım paketi seçili workspace isteğine ait olmalıdır." });
    var review = await db.ReleaseCandidateReviewRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidate.Id, cancellationToken);
    if (review?.Decision != "Approved")
        return Results.Conflict(new { error = "Staging dağıtımı için yetkili kullanıcı onayı gerekli." });
    var activeDeployment = await db.StudioReleaseDeploymentRecords
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Environment == StudioReleaseDeploymentRules.Staging && x.Status == StudioReleaseDeploymentRules.Succeeded)
        .OrderByDescending(x => x.CompletedAt).FirstOrDefaultAsync(cancellationToken);
    var existing = await db.StudioReleaseDeploymentRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.IdempotencyKey == body.IdempotencyKey, cancellationToken);
    if (existing is not null)
    {
        if (existing.ProjectId != projectId || existing.ReleasePackageId != packageId || existing.Environment != StudioReleaseDeploymentRules.Staging)
            return Results.Conflict(new { error = "Idempotency anahtarı farklı dağıtım metadata'sıyla kullanılmış." });
        switch (StudioReleaseDeploymentRules.ClassifyIdempotentReplay(existing.Status))
        {
            case DeploymentReplayDecision.InProgress:
                return Results.Conflict(new { error = "Bu staging dağıtımı hâlâ sürüyor; tamamlanınca geçmişi yenileyin." });
            case DeploymentReplayDecision.Completed:
                // A retry after a lost response must not re-deploy (or supersede) the same deployment.
                return Results.Ok(new StudioStagingDeploymentOperationResult(ToReleaseDeploymentView(existing), "", ""));
        }
    }
    if (activeDeployment?.Id != body.ExpectedActiveDeploymentId &&
        !(existing is not null && existing.ProjectId == projectId && existing.ReleasePackageId == packageId && existing.RollbackOfDeploymentId == body.ExpectedActiveDeploymentId))
        return Results.Conflict(new { error = "Staging dağıtımı değişti; geçmişi yenileyip tekrar deneyin." });
    if (body.RollbackTargetDeploymentId is Guid rollbackId)
    {
        var rollbackTarget = await db.StudioReleaseDeploymentRecords.AsNoTracking()
            .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == rollbackId, cancellationToken);
        if (activeDeployment is null || rollbackTarget is null || rollbackTarget.ReleasePackageId != packageId ||
            !StudioReleaseDeploymentRules.CanRollback(activeDeployment, rollbackTarget))
            return Results.Conflict(new { error = "Rollback hedefi aynı projedeki daha eski ve başarılı bir dağıtım olmalıdır." });
    }
    if (existing is not null && (existing.ProjectId != projectId || existing.ReleasePackageId != packageId || existing.Environment != StudioReleaseDeploymentRules.Staging))
        return Results.Conflict(new { error = "Idempotency anahtarı farklı dağıtım metadata'sıyla kullanılmış." });
    var deployment = existing ?? new StudioReleaseDeploymentRecord
    {
        TenantId = tenantId, ProjectId = projectId, ReleasePackageId = packageId, CreatedByUserId = userId,
        RollbackOfDeploymentId = body.ExpectedActiveDeploymentId, RollbackTargetDeploymentId = body.RollbackTargetDeploymentId, IdempotencyKey = body.IdempotencyKey,
        Environment = StudioReleaseDeploymentRules.Staging, Provider = "DockerCompose", Status = StudioReleaseDeploymentRules.Queued,
        PackageSha256 = package.PackageSha256, CommitSha = package.CommitSha
    };
    if (existing is null)
    {
        db.StudioReleaseDeploymentRecords.Add(deployment);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = body.RollbackTargetDeploymentId is null ? "studio.release.staging.requested" : "studio.release.staging.rollback.requested", Resource = $"{requestId:D}:{deployment.Id:D}:{packageId:D}:{package.PackageSha256}" });
        await db.SaveChangesAsync(cancellationToken);
    }
    if (!Uri.TryCreate(configuration["ReleaseDeployer:BaseUrl"], UriKind.Absolute, out var deployerUri) || deployerUri.Scheme != Uri.UriSchemeHttp)
    {
        deployment.Status = StudioReleaseDeploymentRules.Failed; deployment.FailureCode = "DeployerUnavailable"; deployment.CompletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        return Results.Problem("Yerel staging deployer yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    try
    {
        deployment.Status = StudioReleaseDeploymentRules.Building; deployment.StartedAt ??= DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(cancellationToken);
        using var client = clients.CreateClient("release-deployer"); client.BaseAddress = deployerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, "/internal/deployments/staging")
        {
            Content = JsonContent.Create(new DeployerStagingDeployment(deployment.Id, tenantId, projectId, packageId, deployment.IdempotencyKey, body.ExpectedActiveDeploymentId, package.PackageSha256, package.CommitSha, package.Version))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateReleaseDeployerToken(configuration, deployment, "release.staging.deploy"));
        using var response = await client.SendAsync(message, HttpCompletionOption.ResponseHeadersRead, CancellationToken.None);
        if (!response.IsSuccessStatusCode)
        {
            deployment.Status = StudioReleaseDeploymentRules.Failed; deployment.FailureCode = response.StatusCode == HttpStatusCode.Conflict ? "ArtifactVerificationFailed" : "DeploymentFailed"; deployment.CompletedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(CancellationToken.None);
            return Results.Problem("Staging dağıtımı başarısız oldu. Hata ayrıntıları hassas kaynak veya ortam değerleri içerebileceğinden API üzerinden gösterilmedi.", statusCode: response.StatusCode == HttpStatusCode.Conflict ? StatusCodes.Status409Conflict : StatusCodes.Status502BadGateway);
        }
        var result = await response.Content.ReadFromJsonAsync<DeployerStagingDeploymentResult>(cancellationToken: CancellationToken.None);
        if (result is null || result.DeploymentId != deployment.Id || result.PackageId != packageId || !string.Equals(result.PackageSha256, package.PackageSha256, StringComparison.OrdinalIgnoreCase) || result.CommitSha != package.CommitSha || !Uri.TryCreate(result.Url, UriKind.Absolute, out var stagingUrl) || stagingUrl.Scheme != Uri.UriSchemeHttp || stagingUrl.Host is not ("localhost" or "127.0.0.1"))
        {
            deployment.Status = StudioReleaseDeploymentRules.Failed; deployment.FailureCode = "InvalidDeployerResponse"; deployment.CompletedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(CancellationToken.None);
            return Results.Problem("Staging deployer geçersiz dağıtım metadata'sı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        }
        deployment.Status = StudioReleaseDeploymentRules.Succeeded; deployment.ProviderDeploymentId = result.ProviderDeploymentId;
        deployment.EnvironmentUrl = result.Url; deployment.CompletedAt = result.CreatedAt;
        if (activeDeployment is not null && activeDeployment.Id != deployment.Id) activeDeployment.Status = StudioReleaseDeploymentRules.Superseded;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.staging.succeeded", Resource = $"{deployment.Id:D}:{package.PackageSha256}" });
        await db.SaveChangesAsync(CancellationToken.None);
        var showBootstrapCredentials = body.ExpectedActiveDeploymentId is null;
        return Results.Ok(new StudioStagingDeploymentOperationResult(ToReleaseDeploymentView(deployment),
            showBootstrapCredentials ? result.BootstrapEmail : "", showBootstrapCredentials ? result.BootstrapPassword : ""));
    }
    catch (HttpRequestException)
    {
        deployment.Status = StudioReleaseDeploymentRules.Failed; deployment.FailureCode = "DeployerUnavailable"; deployment.CompletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(CancellationToken.None);
        return Results.Problem("Staging deployer bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway);
    }
    catch (TaskCanceledException)
    {
        deployment.Status = StudioReleaseDeploymentRules.Failed; deployment.FailureCode = "DeploymentTimeout"; deployment.CompletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(CancellationToken.None);
        return Results.Problem("Staging dağıtımı zaman aşımına uğradı; aynı idempotency anahtarıyla güvenli biçimde yeniden deneyin.", statusCode: StatusCodes.Status504GatewayTimeout);
    }
    catch (System.Text.Json.JsonException)
    {
        deployment.Status = StudioReleaseDeploymentRules.Failed; deployment.FailureCode = "InvalidDeployerResponse"; deployment.CompletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(CancellationToken.None);
        return Results.Problem("Staging deployer geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway);
    }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-deployments", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var requestExists = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .AnyAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (!requestExists) return Results.NotFound();
    var deployments = await (from deployment in db.StudioReleaseDeploymentRecords.AsNoTracking()
        join package in db.StudioReleasePackageRecords.AsNoTracking() on new { deployment.TenantId, Id = deployment.ReleasePackageId } equals new { package.TenantId, package.Id }
        join version in db.StudioReleaseVersionRecords.AsNoTracking() on new { package.TenantId, Id = package.ReleaseVersionId } equals new { version.TenantId, version.Id }
        where deployment.TenantId == tenantId && deployment.ProjectId == projectId
        orderby deployment.CreatedAt descending
        select new { Deployment = deployment, Version = version.Version }).Take(100).ToListAsync(cancellationToken);
    return Results.Ok(deployments.Select(item => ToReleaseDeploymentView(item.Deployment) with { Version = item.Version }));
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/release-deployments/{deploymentId:guid}/production-approval", async (Guid projectId, Guid deploymentId, CreateProductionApproval body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var note = body.Note?.Trim();
    if (!body.Confirmation || string.IsNullOrWhiteSpace(note) || note.Length > 1000)
        return Results.BadRequest(new { error = "Üretim onay talebi için açık onay ve 1–1000 karakterlik gerekçe gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var staging = await db.StudioReleaseDeploymentRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == deploymentId, cancellationToken);
    if (staging is null) return Results.NotFound();
    if (!StudioReleaseDeploymentRules.CanRequestProductionApproval(staging))
        return Results.Conflict(new { error = "Yalnız başarılı staging dağıtımı üretim onayına gönderilebilir." });
    var existing = await db.StudioProductionPromotionApprovalRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.StagingDeploymentId == deploymentId, cancellationToken);
    if (existing is not null) return Results.Ok(ToProductionApprovalView(existing, staging));
    var package = await db.StudioReleasePackageRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == staging.ReleasePackageId, cancellationToken);
    var version = package is null ? null : await db.StudioReleaseVersionRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == package.ReleaseVersionId, cancellationToken);
    var candidate = version is null ? null : await db.ReleaseCandidateRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == version.ReleaseCandidateId, cancellationToken);
    var candidateReview = candidate is null ? null : await db.ReleaseCandidateReviewRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidate.Id, cancellationToken);
    if (package is null || version is null || candidate is null || candidateReview?.Decision != "Approved")
        return Results.Conflict(new { error = "Paketin yetkili aday onayı doğrulanamadı." });
    if (staging.RollbackOfDeploymentId is null && !GitHubPullRequestReleaseRules.CanRelease(candidate))
        return Results.Conflict(new { error = "Bağlı GitHub PR kapalı veya geçerli durumda değil; üretim onayı için PR yeniden açılmalı ya da birleştirilmeli." });
    var approval = new StudioProductionPromotionApprovalRecord
    {
        TenantId = tenantId, ProjectId = projectId, StagingDeploymentId = staging.Id, ReleasePackageId = package.Id,
        RequestedByUserId = userId, Status = StudioReleaseDeploymentRules.AwaitingReview, RequestNote = note
    };
    db.StudioProductionPromotionApprovalRecords.Add(approval);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.production-approval.requested", Resource = $"{approval.Id:D}:{staging.Id:D}:{package.PackageSha256}" });
    try { await db.SaveChangesAsync(cancellationToken); }
    catch (DbUpdateException exception) when (IsUniqueViolation(exception))
    {
        var concurrent = await db.StudioProductionPromotionApprovalRecords.AsNoTracking()
            .SingleAsync(x => x.TenantId == tenantId && x.StagingDeploymentId == deploymentId, cancellationToken);
        return Results.Ok(ToProductionApprovalView(concurrent, staging));
    }
    return Results.Ok(ToProductionApprovalView(approval, staging));
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/production-approvals", async (Guid projectId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var approvals = await (from approval in db.StudioProductionPromotionApprovalRecords.AsNoTracking()
        join deployment in db.StudioReleaseDeploymentRecords.AsNoTracking() on new { approval.TenantId, Id = approval.StagingDeploymentId } equals new { deployment.TenantId, deployment.Id }
        join package in db.StudioReleasePackageRecords.AsNoTracking() on new { approval.TenantId, Id = approval.ReleasePackageId } equals new { package.TenantId, package.Id }
        join version in db.StudioReleaseVersionRecords.AsNoTracking() on new { package.TenantId, Id = package.ReleaseVersionId } equals new { version.TenantId, version.Id }
        where approval.TenantId == tenantId && approval.ProjectId == projectId
        orderby approval.CreatedAt descending
        select new { Approval = approval, Deployment = deployment, Version = version.Version }).Take(100).ToListAsync(cancellationToken);
    var approvalIds = approvals.Select(item => item.Approval.Id).ToHashSet();
    var productionDeployments = await db.StudioReleaseDeploymentRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Environment == StudioReleaseDeploymentRules.Production && approvalIds.Contains(x.IdempotencyKey))
        .ToDictionaryAsync(x => x.IdempotencyKey, cancellationToken);
    return Results.Ok(approvals.Select(item =>
    {
        productionDeployments.TryGetValue(item.Approval.Id, out var deployed);
        return ToProductionApprovalView(item.Approval, item.Deployment, item.Version) with
        {
            ProductionDeploymentStarted = deployed?.Status == StudioReleaseDeploymentRules.Succeeded,
            ProductionDeploymentId = deployed?.Id,
            ProductionDeploymentStatus = deployed?.Status,
            ProductionEnvironmentUrl = deployed?.EnvironmentUrl
        };
    }));
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapGet("/studio/projects/{projectId:guid}/production-deployments", async (Guid projectId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var active = await db.StudioReleaseDeploymentRecords.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Environment == StudioReleaseDeploymentRules.Production && x.Status == StudioReleaseDeploymentRules.Succeeded)
        .OrderByDescending(x => x.CompletedAt).FirstOrDefaultAsync(cancellationToken);
    var deployments = await (from deployment in db.StudioReleaseDeploymentRecords.AsNoTracking()
        join package in db.StudioReleasePackageRecords.AsNoTracking() on new { deployment.TenantId, Id = deployment.ReleasePackageId } equals new { package.TenantId, package.Id }
        join version in db.StudioReleaseVersionRecords.AsNoTracking() on new { package.TenantId, Id = package.ReleaseVersionId } equals new { version.TenantId, version.Id }
        where deployment.TenantId == tenantId && deployment.ProjectId == projectId && deployment.Environment == StudioReleaseDeploymentRules.Production
        orderby deployment.CreatedAt descending
        select new { Deployment = deployment, Version = version.Version }).Take(100).ToListAsync(cancellationToken);
    return Results.Ok(deployments.Select(item => ToReleaseDeploymentView(item.Deployment) with
    {
        Version = item.Version,
        CanRestoreDatabase = (active?.Id == item.Deployment.Id &&
            (item.Deployment.RollbackOfDeploymentId is not null || item.Deployment.RollbackTargetDeploymentId is not null)) ||
            (item.Deployment.Status == StudioReleaseDeploymentRules.Failed &&
                (item.Deployment.RollbackTargetDeploymentId == active?.Id || item.Deployment.RollbackOfDeploymentId == active?.Id))
    }));
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/production-approvals/{approvalId:guid}/review", async (Guid projectId, Guid approvalId, ReviewProductionApproval body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!user.IsInRole("TenantAdmin")) return Results.Forbid();
    var decision = body.Decision?.Trim(); var note = body.Note?.Trim();
    if (decision is not (StudioReleaseDeploymentRules.Approved or StudioReleaseDeploymentRules.Rejected) || string.IsNullOrWhiteSpace(note) || note.Length > 1000)
        return Results.BadRequest(new { error = "Onay veya ret kararı ile 1–1000 karakterlik inceleme notu gerekli." });
    var approval = await db.StudioProductionPromotionApprovalRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == approvalId, cancellationToken);
    if (approval is null) return Results.NotFound();
    if (!StudioReleaseDeploymentRules.CanReviewProductionApproval(approval, userId))
        return Results.Conflict(new { error = "İstek sahibi kendi talebini onaylayamaz; karar yalnız bir kez kaydedilebilir." });
    if (!StudioReleaseDeploymentRules.CanTransitionProductionApproval(approval.Status, decision))
        return Results.Conflict(new { error = "Üretim onay talebi bu karara geçirilemez." });
    var staging = await db.StudioReleaseDeploymentRecords.AsNoTracking()
        .SingleAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == approval.StagingDeploymentId, cancellationToken);
    if (!StudioReleaseDeploymentRules.CanRequestProductionApproval(staging))
        return Results.Conflict(new { error = "Staging dağıtımı artık üretim incelemesine uygun durumda değil." });
    var reviewedAt = DateTimeOffset.UtcNow;
    await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
    var updated = await db.StudioProductionPromotionApprovalRecords
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == approvalId && x.Status == StudioReleaseDeploymentRules.AwaitingReview && x.RequestedByUserId != userId)
        .ExecuteUpdateAsync(setters => setters
            .SetProperty(x => x.Status, decision)
            .SetProperty(x => x.ReviewedByUserId, (Guid?)userId)
            .SetProperty(x => x.ReviewNote, note)
            .SetProperty(x => x.ReviewedAt, (DateTimeOffset?)reviewedAt), cancellationToken);
    if (updated != 1) return Results.Conflict(new { error = "İstek başka bir yönetici tarafından zaten incelendi." });
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = decision == StudioReleaseDeploymentRules.Approved ? "studio.release.production-approval.approved" : "studio.release.production-approval.rejected", Resource = $"{approval.Id:D}:{approval.StagingDeploymentId:D}" });
    await db.SaveChangesAsync(cancellationToken);
    await transaction.CommitAsync(cancellationToken);
    var reviewedApproval = await db.StudioProductionPromotionApprovalRecords.AsNoTracking()
        .SingleAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == approvalId, cancellationToken);
    var versionName = await (from package in db.StudioReleasePackageRecords.AsNoTracking()
        join version in db.StudioReleaseVersionRecords.AsNoTracking() on new { package.TenantId, Id = package.ReleaseVersionId } equals new { version.TenantId, version.Id }
        where package.TenantId == tenantId && package.Id == approval.ReleasePackageId select version.Version).SingleAsync(cancellationToken);
    return Results.Ok(ToProductionApprovalView(reviewedApproval, staging, versionName));
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/production-approvals/{approvalId:guid}/deploy", async (Guid projectId, Guid approvalId, CreateProductionDeployment body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!user.IsInRole("TenantAdmin")) return Results.Forbid();
    if (!body.Confirmation || !body.MigrationConfirmation || body.IdempotencyKey != approvalId) return Results.BadRequest(new { error = "Üretim dağıtımı, migration adımı ve onaya bağlı idempotency anahtarı için ayrı açık onaylar gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var approval = await db.StudioProductionPromotionApprovalRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == approvalId, cancellationToken);
    if (approval is null) return Results.NotFound();
    if (approval.Status != StudioReleaseDeploymentRules.Approved || approval.ReviewedByUserId is null || approval.ReviewedByUserId == userId)
        return Results.Conflict(new { error = "Yalnız başka bir TenantAdmin tarafından onaylanmış talep üretime dağıtılabilir." });
    var package = await db.StudioReleasePackageRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == approval.ReleasePackageId, cancellationToken);
    if (package is null) return Results.Conflict(new { error = "Onaylı release paketi bulunamadı." });
    var version = await db.StudioReleaseVersionRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == package.ReleaseVersionId, cancellationToken);
    var candidate = version is null ? null : await db.ReleaseCandidateRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == version.ReleaseCandidateId, cancellationToken);
    var stagingDeployment = await db.StudioReleaseDeploymentRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == approval.StagingDeploymentId, cancellationToken);
    if (candidate is null || stagingDeployment is null)
        return Results.Conflict(new { error = "Üretim onayının bağlı sürüm adayı veya staging dağıtımı bulunamadı." });
    if (stagingDeployment.RollbackOfDeploymentId is null && !GitHubPullRequestReleaseRules.CanRelease(candidate))
        return Results.Conflict(new { error = "Bağlı GitHub PR kapalı veya geçerli durumda değil; üretim yayını için PR yeniden açılmalı ya da birleştirilmeli." });
    if (!Uri.TryCreate(configuration["ReleaseDeployer:BaseUrl"], UriKind.Absolute, out var deployerUri) || deployerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Yerel production deployer yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    var active = await db.StudioReleaseDeploymentRecords
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Environment == StudioReleaseDeploymentRules.Production && x.Status == StudioReleaseDeploymentRules.Succeeded)
        .OrderByDescending(x => x.CompletedAt).FirstOrDefaultAsync(cancellationToken);
    if (active?.Id != body.ExpectedActiveDeploymentId)
        return Results.Conflict(new { error = "Etkin production sürümü değişti; dağıtım geçmişini yenileyip tekrar deneyin." });
    var existing = await db.StudioReleaseDeploymentRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.IdempotencyKey == approval.Id, cancellationToken);
    var isRetry = existing is not null;
    if (isRetry && existing!.Status != StudioReleaseDeploymentRules.Failed)
        return Results.Conflict(new { error = "Bu onay için üretim dağıtımı zaten başladı veya tamamlandı." });
    if (existing is null)
    {
        if (await db.StudioReleaseDeploymentRecords.AnyAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Environment == StudioReleaseDeploymentRules.Production &&
            (x.Status == StudioReleaseDeploymentRules.Queued || x.Status == StudioReleaseDeploymentRules.Building || x.Status == StudioReleaseDeploymentRules.Deploying), cancellationToken))
            return Results.Conflict(new { error = "Bu proje için başka bir production dağıtımı sürüyor." });
        existing = new StudioReleaseDeploymentRecord
        {
            Id = Guid.NewGuid(), TenantId = tenantId, ProjectId = projectId, ReleasePackageId = package.Id, CreatedByUserId = userId,
            IdempotencyKey = approval.Id, Environment = StudioReleaseDeploymentRules.Production, Provider = "DockerCompose",
            Status = StudioReleaseDeploymentRules.Queued, PackageSha256 = package.PackageSha256, CommitSha = package.CommitSha,
            RollbackTargetDeploymentId = active?.Id
        };
        db.StudioReleaseDeploymentRecords.Add(existing);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.production.requested", Resource = $"{approval.Id:D}:{existing.Id:D}:{package.PackageSha256}" });
        await db.SaveChangesAsync(cancellationToken);
    }
    else existing!.RollbackTargetDeploymentId = active?.Id;
    try
    {
        using var client = clients.CreateClient("release-deployer"); client.BaseAddress = deployerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, "/internal/deployments/production")
        {
            Content = JsonContent.Create(new DeployerStagingDeployment(existing.Id, tenantId, projectId, package.Id, existing.IdempotencyKey,
                body.ExpectedActiveDeploymentId, package.PackageSha256, package.CommitSha, package.Version))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateReleaseDeployerToken(configuration, existing, "release.production.deploy"));
        existing.Status = StudioReleaseDeploymentRules.Building; existing.StartedAt ??= DateTimeOffset.UtcNow; await db.SaveChangesAsync(cancellationToken);
        using var response = await client.SendAsync(message, CancellationToken.None);
        if (!response.IsSuccessStatusCode)
        {
            existing.Status = StudioReleaseDeploymentRules.Failed; existing.FailureCode = "ProductionDeploymentFailed"; existing.CompletedAt = DateTimeOffset.UtcNow;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.production.failed", Resource = $"{existing.Id:D}:{existing.PackageSha256}" });
            await db.SaveChangesAsync(CancellationToken.None);
            return Results.Problem("Production Compose dağıtımı başarısız oldu.", statusCode: StatusCodes.Status502BadGateway);
        }
        var result = await response.Content.ReadFromJsonAsync<DeployerStagingDeploymentResult>(cancellationToken: CancellationToken.None);
        if (result is null || result.DeploymentId != existing.Id || result.PackageId != package.Id || !string.Equals(result.PackageSha256, package.PackageSha256, StringComparison.OrdinalIgnoreCase) || result.CommitSha != package.CommitSha || !Uri.TryCreate(result.Url, UriKind.Absolute, out var url) || url.Scheme != Uri.UriSchemeHttp || url.Host is not ("localhost" or "127.0.0.1"))
        {
            existing.Status = StudioReleaseDeploymentRules.Failed; existing.FailureCode = "InvalidDeployerResponse"; existing.CompletedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(CancellationToken.None);
            return Results.Problem("Production deployer doğrulanamayan metadata döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        }
        existing.Status = StudioReleaseDeploymentRules.Succeeded; existing.ProviderDeploymentId = result.ProviderDeploymentId; existing.EnvironmentUrl = result.Url; existing.CompletedAt = DateTimeOffset.UtcNow;
        var prior = await db.StudioReleaseDeploymentRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == existing.RollbackTargetDeploymentId, CancellationToken.None);
        if (prior is not null) prior.Status = StudioReleaseDeploymentRules.Superseded;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.production.succeeded", Resource = $"{existing.Id:D}:{existing.PackageSha256}" });
        await db.SaveChangesAsync(CancellationToken.None);
        var view = ToReleaseDeploymentView(existing) with { Version = package.Version };
        return Results.Ok(new StudioProductionDeploymentOperationResult(view, isRetry ? "" : result.BootstrapEmail, isRetry ? "" : result.BootstrapPassword));
    }
    catch (HttpRequestException) { existing.Status = StudioReleaseDeploymentRules.Failed; existing.FailureCode = "DeployerUnavailable"; existing.CompletedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(CancellationToken.None); return Results.Problem("Production deployer bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { existing.Status = StudioReleaseDeploymentRules.Failed; existing.FailureCode = "DeploymentTimeout"; existing.CompletedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(CancellationToken.None); return Results.Problem("Production dağıtımı zaman aşımına uğradı; aynı talep güvenle yeniden denenebilir.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/production-deployments/restore", async (Guid projectId, RestoreProductionDatabase body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!user.IsInRole("TenantAdmin")) return Results.Forbid();
    if (!body.Confirmation || body.IdempotencyKey == Guid.Empty || body.ExpectedActiveDeploymentId == Guid.Empty || body.BackupDeploymentId == Guid.Empty)
        return Results.BadRequest(new { error = "Açık üretim veritabanı geri yükleme onayı ve işlem kimliği gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var active = await db.StudioReleaseDeploymentRecords
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Environment == StudioReleaseDeploymentRules.Production && x.Status == StudioReleaseDeploymentRules.Succeeded)
        .OrderByDescending(x => x.CompletedAt).FirstOrDefaultAsync(cancellationToken);
    if (active is null || active.Id != body.ExpectedActiveDeploymentId)
        return Results.Conflict(new { error = "Etkin production sürümü değişti; geçmişi yenileyip tekrar deneyin." });
    var backupDeployment = await db.StudioReleaseDeploymentRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == body.BackupDeploymentId && x.Environment == StudioReleaseDeploymentRules.Production, cancellationToken);
    if (backupDeployment is null) return Results.NotFound();
    if (!string.Equals(body.ConfirmationText?.Trim(), $"RESTORE {backupDeployment.Id:N}", StringComparison.Ordinal))
        return Results.BadRequest(new { error = $"Devam etmek için RESTORE {backupDeployment.Id:N} metnini aynen yazın." });
    Guid? targetId = backupDeployment.Id == active.Id
        ? active.RollbackOfDeploymentId ?? active.RollbackTargetDeploymentId
        : backupDeployment.Status == StudioReleaseDeploymentRules.Failed &&
            (backupDeployment.RollbackTargetDeploymentId == active.Id || backupDeployment.RollbackOfDeploymentId == active.Id)
            ? active.Id
            : null;
    if (targetId is null) return Results.Conflict(new { error = "Seçili yedek, etkin production uygulamasıyla eşleşmiyor." });
    var target = await db.StudioReleaseDeploymentRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == targetId && x.Environment == StudioReleaseDeploymentRules.Production &&
            (x.Status == StudioReleaseDeploymentRules.Succeeded || x.Status == StudioReleaseDeploymentRules.Superseded), cancellationToken);
    if (target is null || target.Id == active.Id)
        return Results.Conflict(new { error = "Önceki production uygulama paketi doğrulanamadı." });
    if (!Uri.TryCreate(configuration["ReleaseDeployer:BaseUrl"], UriKind.Absolute, out var deployerUri) || deployerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Yerel production deployer yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (await db.StudioReleaseDeploymentRecords.AnyAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Environment == StudioReleaseDeploymentRules.Production &&
        (x.Status == StudioReleaseDeploymentRules.Queued || x.Status == StudioReleaseDeploymentRules.Building || x.Status == StudioReleaseDeploymentRules.Deploying), cancellationToken))
        return Results.Conflict(new { error = "Bu proje için başka bir production işlemi sürüyor." });
    if (await db.StudioReleaseDeploymentRecords.AnyAsync(x => x.TenantId == tenantId && x.IdempotencyKey == body.IdempotencyKey, cancellationToken))
        return Results.Conflict(new { error = "Bu işlem anahtarı daha önce kullanılmış." });
    var package = await db.StudioReleasePackageRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == target.ReleasePackageId, cancellationToken);
    var version = package is null ? null : await db.StudioReleaseVersionRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == package.ReleaseVersionId, cancellationToken);
    if (package is null || version is null || package.PackageSha256 != target.PackageSha256 || package.CommitSha != target.CommitSha)
        return Results.Conflict(new { error = "Önceki production paketinin SHA-256 metadata'sı eşleşmiyor." });
    var restore = new StudioReleaseDeploymentRecord
    {
        TenantId = tenantId, ProjectId = projectId, ReleasePackageId = package.Id, CreatedByUserId = userId,
        RollbackOfDeploymentId = active.Id, RollbackTargetDeploymentId = target.Id, IdempotencyKey = body.IdempotencyKey,
        Environment = StudioReleaseDeploymentRules.Production, Provider = "DockerCompose", Status = StudioReleaseDeploymentRules.Building,
        PackageSha256 = package.PackageSha256, CommitSha = package.CommitSha, StartedAt = DateTimeOffset.UtcNow
    };
    db.StudioReleaseDeploymentRecords.Add(restore);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.production.database-restore.requested", Resource = $"{active.Id:D}:{target.Id:D}:{restore.Id:D}" });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        using var client = clients.CreateClient("release-deployer"); client.BaseAddress = deployerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, "/internal/deployments/production/restore")
        {
            Content = JsonContent.Create(new DeployerRestoreProductionDeployment(restore.Id, tenantId, projectId, package.Id, restore.IdempotencyKey,
                active.Id, backupDeployment.Id, target.Id, package.PackageSha256, package.CommitSha, version.Version))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateReleaseDeployerToken(configuration, restore, "release.production.restore"));
        using var response = await client.SendAsync(message, HttpCompletionOption.ResponseHeadersRead, CancellationToken.None);
        if (!response.IsSuccessStatusCode)
        {
            restore.Status = StudioReleaseDeploymentRules.Failed; restore.FailureCode = "ProductionRestoreFailed"; restore.CompletedAt = DateTimeOffset.UtcNow;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.production.database-restore.failed", Resource = $"{restore.Id:D}:{response.StatusCode}" });
            await db.SaveChangesAsync(CancellationToken.None);
            return Results.Problem("Production geri yüklemesi başarısız oldu. Deployer mevcut veriyi ve uygulamayı kurtarmayı denedi.", statusCode: StatusCodes.Status502BadGateway);
        }
        var result = await response.Content.ReadFromJsonAsync<DeployerStagingDeploymentResult>(cancellationToken: CancellationToken.None);
        if (result is null || result.DeploymentId != restore.Id || result.PackageId != package.Id || !string.Equals(result.PackageSha256, package.PackageSha256, StringComparison.OrdinalIgnoreCase) ||
            result.CommitSha != package.CommitSha || !Uri.TryCreate(result.Url, UriKind.Absolute, out var url) || url.Scheme != Uri.UriSchemeHttp || url.Host is not ("localhost" or "127.0.0.1"))
        {
            restore.Status = StudioReleaseDeploymentRules.Failed; restore.FailureCode = "InvalidDeployerResponse"; restore.CompletedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(CancellationToken.None);
            return Results.Problem("Production geri yükleme sonucu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        }
        restore.Status = StudioReleaseDeploymentRules.Succeeded; restore.ProviderDeploymentId = result.ProviderDeploymentId;
        restore.EnvironmentUrl = result.Url; restore.CompletedAt = result.CreatedAt; active.Status = StudioReleaseDeploymentRules.Superseded;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.production.database-restore.succeeded", Resource = $"{active.Id:D}:{target.Id:D}:{restore.Id:D}" });
        await db.SaveChangesAsync(CancellationToken.None);
        return Results.Ok(new StudioProductionDeploymentOperationResult(ToReleaseDeploymentView(restore) with { Version = version.Version }, "", ""));
    }
    catch (HttpRequestException) { restore.Status = StudioReleaseDeploymentRules.Failed; restore.FailureCode = "DeployerUnavailable"; restore.CompletedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(CancellationToken.None); return Results.Problem("Production deployer bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { restore.Status = StudioReleaseDeploymentRules.Failed; restore.FailureCode = "RestoreTimeout"; restore.CompletedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(CancellationToken.None); return Results.Problem("Production geri yüklemesi zaman aşımına uğradı; canlı veriyi doğrulayın.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { restore.Status = StudioReleaseDeploymentRules.Failed; restore.FailureCode = "InvalidDeployerResponse"; restore.CompletedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync(CancellationToken.None); return Results.Problem("Production geri yükleme sonucu okunamadı.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapDelete("/studio/projects/{projectId:guid}/release-deployments/{deploymentId:guid}/staging", async (Guid projectId, Guid deploymentId, [FromBody] ConfirmReleasePackage body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirmation) return Results.BadRequest(new { error = "Staging verisini ve servislerini silmek için açık onay gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var deployment = await db.StudioReleaseDeploymentRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == deploymentId, cancellationToken);
    if (deployment is null) return Results.NotFound();
    if (deployment.Environment != StudioReleaseDeploymentRules.Staging || deployment.Provider != "DockerCompose" || deployment.Status is not (StudioReleaseDeploymentRules.Succeeded or StudioReleaseDeploymentRules.Failed))
        return Results.Conflict(new { error = "Yalnız tamamlanmış yerel staging ortamı temizlenebilir." });
    if (!Uri.TryCreate(configuration["ReleaseDeployer:BaseUrl"], UriKind.Absolute, out var deployerUri) || deployerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Yerel staging deployer yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("release-deployer"); client.BaseAddress = deployerUri;
        using var message = new HttpRequestMessage(HttpMethod.Delete, $"/internal/deployments/staging/{deployment.Id:D}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateReleaseDeployerToken(configuration, deployment, "release.staging.destroy"));
        using var response = await client.SendAsync(message, CancellationToken.None);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Deployer staging kaynaklarını bulamadı; kayıt değiştirilmedi." });
        if (!response.IsSuccessStatusCode) return Results.Problem("Staging servisleri veya verisi silinemedi.", statusCode: StatusCodes.Status502BadGateway);
        deployment.Status = StudioReleaseDeploymentRules.Destroyed;
        deployment.CompletedAt = DateTimeOffset.UtcNow;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.staging.destroyed", Resource = $"{deployment.Id:D}:{deployment.PackageSha256}" });
        await db.SaveChangesAsync(CancellationToken.None);
        return Results.Ok(ToReleaseDeploymentView(deployment));
    }
    catch (HttpRequestException) { return Results.Problem("Staging deployer bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Staging temizleme zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-packages/{packageId:guid}/download", async (Guid projectId, Guid requestId, Guid packageId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidateIds = await db.ReleaseCandidateRecords.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId).Select(x => x.Id).ToListAsync(cancellationToken);
    var versionIds = await db.StudioReleaseVersionRecords.AsNoTracking().Where(x => x.TenantId == tenantId && candidateIds.Contains(x.ReleaseCandidateId)).Select(x => x.Id).ToListAsync(cancellationToken);
    var record = await db.StudioReleasePackageRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == packageId && versionIds.Contains(x.ReleaseVersionId), cancellationToken);
    if (record is null) return Results.NotFound();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp) return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        var versionRecord = await db.StudioReleaseVersionRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == record.ReleaseVersionId, cancellationToken);
        var candidate = versionRecord is null ? null : await db.ReleaseCandidateRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == versionRecord.ReleaseCandidateId, cancellationToken);
        if (candidate is null) return Results.NotFound();
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{requestId:D}/release-packages/{packageId:D}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, requestId, "workspace.release-package.read"));
        using var response = await client.SendAsync(message, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("Sürüm paketi Runner’dan alınamadı.", statusCode: StatusCodes.Status502BadGateway);
        if (response.Content.Headers.ContentLength is > 100 * 1024 * 1024) return Results.Problem("Sürüm paketi sınırlandırılan boyutu aşıyor.", statusCode: StatusCodes.Status502BadGateway);
        await using var input = await response.Content.ReadAsStreamAsync(cancellationToken);
        using var output = new MemoryStream();
        var buffer = new byte[64 * 1024]; int read;
        while ((read = await input.ReadAsync(buffer, cancellationToken)) > 0)
        {
            if (output.Length + read > 100 * 1024 * 1024) return Results.Problem("Sürüm paketi sınırlandırılan boyutu aşıyor.", statusCode: StatusCodes.Status502BadGateway);
            await output.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
        }
        var bytes = output.ToArray();
        if (bytes.LongLength != record.SizeBytes || !string.Equals(Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes)), record.PackageSha256, StringComparison.OrdinalIgnoreCase))
            return Results.Problem("Paket SHA-256 veya boyut doğrulaması başarısız.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.package.downloaded", Resource = $"{requestId:D}:{packageId:D}:{record.PackageSha256}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.File(bytes, "application/zip", record.FileName);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/version", async (Guid projectId, Guid requestId, Guid candidateId, AssignReleaseVersion body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirmation || !StudioReleaseVersionRules.IsValid(body.Version?.Trim()))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["version"] = ["Açık onay ve SemVer 2.0 biçiminde sürüm (ör. 1.2.3 veya 1.2.3-rc.1) gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    if (await db.StudioReleaseVersionRecords.AnyAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidateId, cancellationToken))
        return Results.Conflict(new { error = "Bu sürüm adayına zaten sürüm numarası atanmış; kayıtlar değiştirilemez." });
    var review = await db.ReleaseCandidateReviewRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidateId, cancellationToken);
    if (review?.Decision != "Approved")
        return Results.Conflict(new { error = "Sürüm ataması için yetkili kullanıcı onayı gerekli." });
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null || !string.Equals(request.WorkspaceBranchName, candidate.BranchName, StringComparison.Ordinal))
        return Results.Conflict(new { error = "Sürüm adayının izole dalı artık hazır değil." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var gitMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        gitMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var gitResponse = await client.SendAsync(gitMessage, cancellationToken);
        if (!gitResponse.IsSuccessStatusCode) return Results.Problem("Sürüm adayı Git durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await gitResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.Truncated || git.TotalChangedFiles != 0 || git.Files.Count != 0 || git.BranchName != candidate.BranchName || !string.Equals(git.HeadCommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Aynı commit üzerindeki temiz sürüm adayı gerekli." });
        using var testMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-runs/{candidate.TestJobId:D}");
        testMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.status"));
        using var testResponse = await client.SendAsync(testMessage, cancellationToken);
        if (testResponse.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Sürüm adayının sandbox test kanıtı bulunamadı." });
        if (!testResponse.IsSuccessStatusCode) return Results.Problem("Sandbox test kanıtı doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var test = await testResponse.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (test is null || test.Status != "Passed" || test.Success != true || test.CompletedAt is null || test.HasUncommittedChanges ||
            !string.Equals(test.CommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase) || !string.Equals(test.SnapshotSha256, candidate.TestSnapshotSha256, StringComparison.OrdinalIgnoreCase) || test.TargetPath != candidate.TestTargetPath)
            return Results.Conflict(new { error = "Aynı commit ve test snapshot için başarılı sandbox kanıtı gerekli." });
        var version = body.Version!.Trim();
        var record = new StudioReleaseVersionRecord { TenantId = tenantId, ProjectId = projectId, ReleaseCandidateId = candidateId,
            CreatedByUserId = userId, Version = version, CommitSha = candidate.CommitSha };
        db.StudioReleaseVersionRecords.Add(record);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.version.assigned", Resource = $"{requestId:D}:{candidateId:D}:{version}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new StudioReleaseVersionView(record.Id, candidateId, record.Version, record.CommitSha, record.CreatedAt, userId));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sürüm numarası atama zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (DbUpdateException) { return Results.Conflict(new { error = "Bu SemVer numarası proje içinde kullanılıyor veya adaya zaten sürüm atanmış." }); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates", async (Guid projectId, Guid requestId, CreateReleaseCandidate body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (body.TestJobId == Guid.Empty) return Results.BadRequest(new { error = "Başarılı sandbox test işi gereklidir." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Önce izole çalışma dalı oluşturulmalı." });
    if (await db.ReleaseCandidateRecords.AnyAsync(x => x.TenantId == tenantId && x.WorkspaceRequestId == requestId && x.TestJobId == body.TestJobId, cancellationToken))
        return Results.Conflict(new { error = "Bu test işi için sürüm adayı zaten kaydedilmiş." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var gitMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        gitMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var gitResponse = await client.SendAsync(gitMessage, cancellationToken);
        if (!gitResponse.IsSuccessStatusCode) return Results.Problem("Güncel Git durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await gitResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.Truncated || git.TotalChangedFiles != 0 || git.Files.Count != 0 ||
            !string.Equals(git.BranchName, request.WorkspaceBranchName, StringComparison.Ordinal) || !IsCommitSha(git.HeadCommitSha))
            return Results.Conflict(new { error = "Sürüm adayı için Git çalışma ağacı temiz ve dal durumu eksiksiz olmalı." });
        using var testMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-runs/{body.TestJobId:D}");
        testMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.status"));
        using var testResponse = await client.SendAsync(testMessage, cancellationToken);
        if (testResponse.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Sandbox test kanıtı bulunamadı veya süresi doldu." });
        if (!testResponse.IsSuccessStatusCode) return Results.Problem("Sandbox test kanıtı doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var test = await testResponse.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (test is null || test.JobId != body.TestJobId || test.Status != "Passed" || test.Success != true || test.CompletedAt is null ||
            test.HasUncommittedChanges || !string.Equals(test.CommitSha, git.HeadCommitSha, StringComparison.OrdinalIgnoreCase) ||
            !IsSha256(test.SnapshotSha256) || string.IsNullOrWhiteSpace(test.TargetPath) || test.TargetPath.Length > 512)
            return Results.Conflict(new { error = "Test kanıtı güncel temiz HEAD için başarılı değil." });
        var candidate = new ReleaseCandidateRecord
        {
            TenantId = tenantId,
            ProjectId = projectId,
            WorkspaceRequestId = requestId,
            CreatedByUserId = userId,
            TestJobId = test.JobId,
            BranchName = git.BranchName,
            CommitSha = git.HeadCommitSha,
            TestTargetPath = test.TargetPath,
            TestSnapshotSha256 = test.SnapshotSha256,
            TestCompletedAt = new DateTimeOffset(DateTime.SpecifyKind(test.CompletedAt.Value, DateTimeKind.Utc))
        };
        db.ReleaseCandidateRecords.Add(candidate);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release-candidate.created", Resource = $"{requestId:D}:{candidate.Id:D}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new ReleaseCandidateView(candidate.Id, candidate.WorkspaceRequestId, candidate.BranchName, candidate.CommitSha, candidate.TestJobId, candidate.TestTargetPath, candidate.TestSnapshotSha256, candidate.TestCompletedAt, candidate.CreatedAt, candidate.CreatedByUserId, null, null, null, null, false, null, null, null));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sürüm hazırlığı doğrulaması zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz doğrulama yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (DbUpdateException) { return Results.Conflict(new { error = "Bu test işi için sürüm adayı daha önce kaydedilmiş." }); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/pull-request-draft", async (Guid projectId, Guid requestId, Guid candidateId, CreateReleaseCandidateDraft body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "Özet ve sürüm metadata'sını OpenAI'ye göndermek için açık onay gerekli." });
    var summary = body.ChangeSummary?.Trim();
    if (string.IsNullOrWhiteSpace(summary) || summary.Length > 1500 || summary.Any(char.IsControl))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["changeSummary"] = ["Değişiklik özeti 1–1500 karakter olmalı ve kontrol karakteri içermemeli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    var review = await db.ReleaseCandidateReviewRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidateId, cancellationToken);
    if (review?.Decision != "Approved")
        return Results.Conflict(new { error = "PR taslağı için yetkili kullanıcı onayı gerekli." });
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null || !string.Equals(request.WorkspaceBranchName, candidate.BranchName, StringComparison.Ordinal))
        return Results.Conflict(new { error = "Sürüm adayının izole çalışma dalı artık hazır değil." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var gitMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        gitMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var gitResponse = await client.SendAsync(gitMessage, cancellationToken);
        if (!gitResponse.IsSuccessStatusCode) return Results.Problem("Adayın güncel Git durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await gitResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.Truncated || git.TotalChangedFiles != 0 || git.Files.Count != 0 ||
            !string.Equals(git.BranchName, candidate.BranchName, StringComparison.Ordinal) || !string.Equals(git.HeadCommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Taslak için adayın aynı commit'te ve temiz çalışma ağacında olması gerekli." });
        using var testMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-runs/{candidate.TestJobId:D}");
        testMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.status"));
        using var testResponse = await client.SendAsync(testMessage, cancellationToken);
        if (testResponse.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Adayın sandbox test kanıtı bulunamadı veya süresi doldu." });
        if (!testResponse.IsSuccessStatusCode) return Results.Problem("Adayın sandbox test kanıtı doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var test = await testResponse.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (test is null || test.JobId != candidate.TestJobId || test.Status != "Passed" || test.Success != true || test.CompletedAt is null || test.HasUncommittedChanges ||
            !string.Equals(test.CommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase) || !string.Equals(test.SnapshotSha256, candidate.TestSnapshotSha256, StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(test.TargetPath, candidate.TestTargetPath, StringComparison.Ordinal))
            return Results.Conflict(new { error = "Adayın başarılı test kanıtı aynı commit, hedef ve snapshot için doğrulanamıyor." });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.pr-draft.requested", Resource = $"{requestId:D}:{candidateId:D}" });
        await db.SaveChangesAsync(cancellationToken);
        StudioPullRequestDraft draft;
        var draftSource = "ai";
        try
        {
            draft = await aiProvider.CreateStudioPullRequestDraftAsync(new StudioPullRequestContext(
                project.Name, candidate.BranchName, request.BranchName, candidate.CommitSha, candidate.TestTargetPath, summary), cancellationToken);
        }
        catch (AIProviderRateLimitException)
        {
            draftSource = "template";
            var title = summary.Length <= 120 ? summary : summary[..117].TrimEnd() + "...";
            var draftBody = $"## Özet\n\n{summary}\n\n## Doğrulama\n\n- Sandbox testi başarılı: `{candidate.TestTargetPath}`\n- Commit: `{candidate.CommitSha}`\n\n## İnceleme\n\n- Kaynak değişiklikleri ve test kapsamı yayınlamadan önce incelenmelidir.";
            draft = new StudioPullRequestDraft(title, draftBody,
                ["Değişikliklerin etkisi ve test kapsamı insan tarafından gözden geçirilmelidir."],
                ["AI sağlayıcısı istek sınırı döndürdü; bu taslak kullanıcı özeti ve doğrulanmış test bilgisiyle şablondan oluşturuldu."]);
        }
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = draftSource == "ai" ? "studio.release.pr-draft.completed" : "studio.release.pr-draft.template", Resource = $"{requestId:D}:{candidateId:D}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { draft.Title, draft.Body, draft.Risks, draft.Limitations, draftSource, sourceBranch = candidate.BranchName,
            baseBranch = request.BranchName, candidate.CommitSha, testTargetPath = candidate.TestTargetPath,
            testCompletedAt = candidate.TestCompletedAt, remotePullRequestCreated = false });
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI sağlayıcısı yapılandırılmadı.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI sağlayıcısından geçerli PR taslağı alınamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner veya AI sağlayıcısına bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner veya AI sağlayıcısı geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("PR taslağı hazırlama zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("ai-tester");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/publish-pull-request", async (Guid projectId, Guid requestId, Guid candidateId, PublishStudioPullRequest body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirmation) return Results.BadRequest(new { error = "Açık push/PR onayı gerekli." });
    var title = body.Title?.Trim();
    var description = body.Body?.Trim();
    if (string.IsNullOrWhiteSpace(title) || title.Length > 120 || title.Any(char.IsControl) || string.IsNullOrWhiteSpace(description) || description.Length > 5000 || description.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t')))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["title"] = ["PR başlığı en fazla 120, açıklaması en fazla 5000 karakter olmalı."] });
    var project = await db.DevelopmentProjects.Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    // Only an installation bound through the signed setup callback may be used; a
    // client-supplied installation id would let a caller pick another account's installation.
    var githubInstallationId = project.GitHubInstallationId ?? 0;
    if (githubInstallationId <= 0) return Results.Problem("Önce Studio’da bu proje için GitHub yetkilendirmesi yapın.", statusCode: StatusCodes.Status403Forbidden);
    var candidate = await db.ReleaseCandidateRecords
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    var review = await db.ReleaseCandidateReviewRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidateId, cancellationToken);
    if (review?.Decision != "Approved")
        return Results.Conflict(new { error = "Uzak PR için yetkili kullanıcı onayı gerekli." });
    var workspaceRequest = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (workspaceRequest is null || !string.Equals(workspaceRequest.WorkspaceBranchName, candidate.BranchName, StringComparison.Ordinal))
        return Results.Conflict(new { error = "Sürüm adayının izole dalı artık hazır değil." });
    if (!TryRepositoryUrl(project.RepositoryUrl, out var repositoryUri) || !string.Equals(repositoryUri!.Host, "github.com", StringComparison.OrdinalIgnoreCase))
        return Results.BadRequest(new { error = "Uzak PR yalnız HTTPS GitHub depoları için desteklenir." });
    var segments = repositoryUri.AbsolutePath.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries);
    if (segments.Length != 2) return Results.BadRequest(new { error = "GitHub repository URL owner/repository biçiminde olmalı." });
    var owner = segments[0];
    var repositoryName = segments[1].EndsWith(".git", StringComparison.OrdinalIgnoreCase) ? segments[1][..^4] : segments[1];
    if (string.IsNullOrWhiteSpace(owner) || string.IsNullOrWhiteSpace(repositoryName) || owner.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_')) || repositoryName.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('.' or '-' or '_')))
        return Results.BadRequest(new { error = "GitHub repository URL geçersiz." });
    var repository = $"{owner}/{repositoryName}";
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var runner = clients.CreateClient("workspace-runner"); runner.BaseAddress = runnerUri;
        using var gitMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{workspaceRequest.Id:D}/git-status");
        gitMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, workspaceRequest.Id, "workspace.git-status.read"));
        using var gitResponse = await runner.SendAsync(gitMessage, cancellationToken);
        if (!gitResponse.IsSuccessStatusCode) return Results.Problem("Adayın Git durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await gitResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.Truncated || git.TotalChangedFiles != 0 || git.Files.Count != 0 || git.BranchName != candidate.BranchName || !string.Equals(git.HeadCommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Yalnızca aynı commit üzerindeki temiz sürüm adayı gönderilebilir." });
        using var testMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{workspaceRequest.Id:D}/test-runs/{candidate.TestJobId:D}");
        testMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, workspaceRequest.Id, "workspace.tests.status"));
        using var testResponse = await runner.SendAsync(testMessage, cancellationToken);
        if (testResponse.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Sürüm adayının sandbox test kanıtı bulunamadı." });
        if (!testResponse.IsSuccessStatusCode) return Results.Problem("Sandbox test kanıtı doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var test = await testResponse.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (test is null || test.Status != "Passed" || test.Success != true || test.CompletedAt is null || test.HasUncommittedChanges ||
            !string.Equals(test.CommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase) || !string.Equals(test.SnapshotSha256, candidate.TestSnapshotSha256, StringComparison.OrdinalIgnoreCase) || test.TargetPath != candidate.TestTargetPath)
            return Results.Conflict(new { error = "Aynı commit için başarılı sandbox test kanıtı doğrulanamadı." });
        var installationToken = await tokenProvider.CreateRepositoryTokenAsync(githubInstallationId, repository, cancellationToken);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.pull-request.requested", Resource = $"{requestId:D}:{candidateId:D}" });
        await db.SaveChangesAsync(cancellationToken);
        using var push = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{workspaceRequest.Id:D}/push-approved-branch");
        push.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, workspaceRequest.Id, "workspace.branch.push"));
        push.Content = JsonContent.Create(new { expectedHeadCommitSha = candidate.CommitSha, installationToken, approvalConfirmed = true });
        using var pushResponse = await runner.SendAsync(push, cancellationToken);
        if (!pushResponse.IsSuccessStatusCode) return Results.Problem("Uzak dal gönderilemedi; PR oluşturulmadı.", statusCode: pushResponse.StatusCode == HttpStatusCode.Conflict ? StatusCodes.Status409Conflict : StatusCodes.Status502BadGateway);
        var pushed = await pushResponse.Content.ReadFromJsonAsync<RunnerPushBranchResponse>(cancellationToken: cancellationToken);
        if (pushed is null || pushed.CommitSha != candidate.CommitSha || pushed.BranchName != candidate.BranchName)
            return Results.Problem("Runner uzak dal sonucunu doğrulayamadı.", statusCode: StatusCodes.Status502BadGateway);

        using var github = clients.CreateClient("github-api");
        github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
        var publishResult = await GitHubPullRequestPublisher.PublishAsync(github, owner, repositoryName,
            candidate.BranchName, workspaceRequest.BranchName, title, description, cancellationToken);
        if (!publishResult.Succeeded)
            return Results.Problem(publishResult.Failure ?? "GitHub PR oluşturma sonucu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var pull = publishResult.PullRequest!;
        var created = publishResult.Created;
        candidate.GitHubPullRequestNumber = pull.Number;
        candidate.GitHubPullRequestUrl = pull.HtmlUrl;
        candidate.GitHubRepository = repository;
        candidate.GitHubBaseBranch = workspaceRequest.BranchName;
        candidate.GitHubPullRequestState = pull.Head?.Sha is null || !string.Equals(pull.Head.Sha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase)
            ? "head-changed"
            : pull.Draft ? "draft" : pull.State;
        candidate.GitHubPullRequestUpdatedAt = pull.UpdatedAt;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = created ? "studio.release.pull-request.created" : "studio.release.pull-request.reused", Resource = $"{requestId:D}:{candidateId:D}:{pull.Number}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { pullNumber = pull.Number, htmlUrl = pull.HtmlUrl, state = candidate.GitHubPullRequestState, draft = pull.Draft, created,
            branchName = candidate.BranchName, baseBranch = workspaceRequest.BranchName, commitSha = candidate.CommitSha, pushed.Pushed });
    }
    catch (GitHubAppConfigurationException) { return Results.Problem("GitHub App yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu repository için yetki veremedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner veya GitHub'a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Runner veya GitHub geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Uzak PR işlemi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/request-reviewers", async (Guid projectId, Guid requestId, Guid candidateId, RequestGitHubReviewers body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    var reviewers = (body.Reviewers ?? []).Select(x => x?.Trim()).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    if (reviewers.Length is < 1 or > 10 || reviewers.Any(x => x!.Length > 39 || !System.Text.RegularExpressions.Regex.IsMatch(x, "^[A-Za-z0-9-]+$")))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["reviewers"] = ["1–10 geçerli GitHub kullanıcı adı girin."] });
    if (candidate.GitHubPullRequestNumber is null || candidate.GitHubRepository is null || project.GitHubInstallationId is not long installationId || installationId <= 0)
        return Results.Conflict(new { error = "GitHub PR veya repository yetkilendirmesi bulunamadı." });
    try
    {
        var installationToken = await tokenProvider.CreateRepositoryTokenAsync(installationId, candidate.GitHubRepository, cancellationToken);
        using var github = clients.CreateClient("github-api"); github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
        var repoPath = string.Join('/', candidate.GitHubRepository.Split('/').Select(Uri.EscapeDataString));
        using var prResponse = await github.GetAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}", cancellationToken);
        if (!prResponse.IsSuccessStatusCode) return Results.Problem("GitHub PR durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var pr = await prResponse.Content.ReadFromJsonAsync<GitHubPullRequestResponse>(cancellationToken: cancellationToken);
        if (pr is null || pr.State != "open" || !string.Equals(pr.Head?.Sha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "İnceleme talebi yalnız açık ve aynı HEAD commit’li PR’a gönderilebilir." });
        using var response = await github.PostAsJsonAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}/requested_reviewers", new { reviewers }, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("GitHub inceleme talebini kabul etmedi.", statusCode: response.StatusCode == HttpStatusCode.UnprocessableEntity ? StatusCodes.Status409Conflict : StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.pull-request.reviewers-requested", Resource = $"{requestId:D}:{candidateId:D}:{candidate.GitHubPullRequestNumber}:{reviewers.Length}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { requested = reviewers.Length, pullNumber = candidate.GitHubPullRequestNumber, htmlUrl = candidate.GitHubPullRequestUrl });
    }
    catch (GitHubAppConfigurationException) { return Results.Problem("GitHub App yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu repository için yetki veremedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("GitHub'a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("GitHub geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("GitHub inceleme talebi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/mark-pull-request-ready", async (Guid projectId, Guid requestId, Guid candidateId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId &&
        x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    if (candidate.GitHubPullRequestNumber is null || string.IsNullOrWhiteSpace(candidate.GitHubRepository) ||
        project.GitHubInstallationId is not long installationId || installationId <= 0)
        return Results.Conflict(new { error = "GitHub PR veya repository yetkilendirmesi bulunamadı." });
    var review = await db.ReleaseCandidateReviewRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidateId, cancellationToken);
    if (review?.Decision != "Approved")
        return Results.Conflict(new { error = "Draft PR yalnız yetkili kullanıcı onayından sonra hazır duruma alınabilir." });
    var repositoryParts = candidate.GitHubRepository.Split('/');
    if (repositoryParts.Length != 2)
        return Results.Conflict(new { error = "GitHub repository kaydı geçersiz." });
    var owner = repositoryParts[0];
    var repository = repositoryParts[1];
    if (owner.Length is < 1 or > 100 || repository.Length is < 1 or > 100 ||
        owner.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_')) ||
        repository.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('.' or '-' or '_')))
        return Results.Conflict(new { error = "GitHub repository kaydı geçersiz." });
    try
    {
        var installationToken = await tokenProvider.CreateRepositoryTokenAsync(installationId, candidate.GitHubRepository, cancellationToken);
        using var github = clients.CreateClient("github-api");
        github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
        var repoPath = $"{Uri.EscapeDataString(owner)}/{Uri.EscapeDataString(repository)}";
        using var currentResponse = await github.GetAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}", cancellationToken);
        if (!currentResponse.IsSuccessStatusCode)
            return Results.Problem("GitHub PR durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var current = await currentResponse.Content.ReadFromJsonAsync<GitHubPullRequestResponse>(cancellationToken: cancellationToken);
        if (current is null) return Results.Problem("GitHub PR yanıtı okunamadı.", statusCode: 502);
        if (!string.Equals(current.Head?.Sha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "GitHub PR commit’i test edilen commit ile eşleşmiyor. Güncel commit için yeni test ve sürüm adayı gerekli." });
        // GitHub may already have completed the transition (or merged the PR)
        // while the webhook was delayed. Synchronize without another mutation.
        if (current.Merged || current.State == "open" && !current.Draft)
        {
            var state = current.Merged ? "merged" : "open";
            if (!GitHubPullRequestStateSynchronizer.ApplyVerifiedSnapshot(candidate, state, false, current.Head?.Sha, current.UpdatedAt))
                return Results.Conflict(new { error = "Daha yeni bir PR durumu kayıtlı; durumu yenileyin." });
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.github.pull-request.state-synced", Resource = $"{candidate.Id:D}:{current.Number}:{state}" });
            await db.SaveChangesAsync(cancellationToken);
            return Results.Ok(new { pullNumber = candidate.GitHubPullRequestNumber, htmlUrl = candidate.GitHubPullRequestUrl, state, commitSha = candidate.CommitSha });
        }
        if (current.State != "open") return Results.Conflict(new { error = "GitHub PR birleştirilmeden kapatılmış. PR’yi yeniden açın veya geçerli bir PR bağlayın." });
        if (string.IsNullOrWhiteSpace(current.NodeId)) return Results.Problem("GitHub PR kimliği okunamadı.", statusCode: 502);
        var markedReady = await GitHubPullRequestLifecycle.MarkReadyForReviewAsync(github, current.NodeId, cancellationToken);
        using var verifiedResponse = await github.GetAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}", cancellationToken);
        if (!verifiedResponse.IsSuccessStatusCode)
            return Results.Problem("GitHub PR geçişi tamamlandı ancak yeni durum doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var verified = await verifiedResponse.Content.ReadFromJsonAsync<GitHubPullRequestResponse>(cancellationToken: cancellationToken);
        if (verified is null || verified.State != "open" ||
            !string.Equals(verified.Head?.Sha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "PR hazır duruma alındı ancak release adayıyla aynı HEAD doğrulanamadı." });
        if (verified.Draft)
            return Results.Problem(markedReady ? "GitHub geçişi yanıt verdi ancak PR hâlâ taslak." : "GitHub PR incelemeye hazır duruma alınamadı.", statusCode: StatusCodes.Status502BadGateway);
        if (!GitHubPullRequestStateSynchronizer.ApplyVerifiedSnapshot(candidate, verified.State, verified.Draft, verified.Head?.Sha, verified.UpdatedAt))
            return Results.Conflict(new { error = "GitHub PR daha yeni bir durumla güncellendi; release adayı yenileyip tekrar deneyin." });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.pull-request.ready-for-review", Resource = $"{requestId:D}:{candidateId:D}:{candidate.GitHubPullRequestNumber}:{candidate.CommitSha}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { pullNumber = candidate.GitHubPullRequestNumber, htmlUrl = candidate.GitHubPullRequestUrl, state = candidate.GitHubPullRequestState, commitSha = candidate.CommitSha });
    }
    catch (GitHubAppConfigurationException) { return Results.Problem("GitHub App yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu repository için yetki veremedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("GitHub'a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("GitHub geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("GitHub PR geçişi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/pull-request-review", async (Guid projectId, Guid requestId, Guid candidateId, SubmitGitHubPullRequestReview body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    if (candidate.GitHubPullRequestNumber is null || candidate.GitHubRepository is null || candidate.GitHubPullRequestUrl is null)
        return Results.Conflict(new { error = "Bu sürüm adayı için kayıtlı GitHub PR yok." });
    var eventName = body.Event?.Trim().ToUpperInvariant();
    var comment = body.Body?.Trim();
    if (eventName is not ("COMMENT" or "APPROVE" or "REQUEST_CHANGES") || string.IsNullOrWhiteSpace(comment) || comment.Length > 4000 || comment.Any(char.IsControl) && comment.Any(c => char.IsControl(c) && c is not ('\r' or '\n' or '\t')))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["review"] = ["Karar COMMENT, APPROVE veya REQUEST_CHANGES; açıklama 1–4000 karakter olmalı."] });
    if (eventName == "APPROVE" && candidate.CreatedByUserId == userId)
        return Results.Conflict(new { error = "Değişiklik sahibinin kendi PR’ını onaylaması engellendi." });
    if (project.GitHubInstallationId is not long installationId || installationId <= 0)
        return Results.Problem("GitHub App yetkilendirmesi bu projede etkin değil.", statusCode: StatusCodes.Status403Forbidden);
    try
    {
        var installationToken = await tokenProvider.CreateRepositoryTokenAsync(installationId, candidate.GitHubRepository, cancellationToken);
        using var github = clients.CreateClient("github-api");
        github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
        var repoPath = string.Join('/', candidate.GitHubRepository.Split('/').Select(Uri.EscapeDataString));
        using var currentResponse = await github.GetAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}", cancellationToken);
        if (!currentResponse.IsSuccessStatusCode) return Results.Problem("GitHub PR durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var current = await currentResponse.Content.ReadFromJsonAsync<GitHubPullRequestResponse>(cancellationToken: cancellationToken);
        if (current is null || current.State != "open" || !string.Equals(current.Head?.Sha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "PR artık açık değil veya sürüm adayı commit’i güncel PR HEAD değil." });
        using var response = await github.PostAsJsonAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}/reviews", new { body = comment, @event = eventName }, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("GitHub PR incelemesini kabul etmedi.", statusCode: response.StatusCode == HttpStatusCode.UnprocessableEntity ? StatusCodes.Status409Conflict : StatusCodes.Status502BadGateway);
        var result = await response.Content.ReadFromJsonAsync<GitHubPullRequestReviewResponse>(cancellationToken: cancellationToken);
        if (result is null || result.Id <= 0) return Results.Problem("GitHub geçersiz inceleme yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        GitHubPullRequestStateSynchronizer.ApplyVerifiedSnapshot(candidate, current.State!, current.Draft, current.Head?.Sha, current.UpdatedAt);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = $"studio.release.pull-request.review.{eventName.ToLowerInvariant()}", Resource = $"{requestId:D}:{candidateId:D}:{candidate.GitHubPullRequestNumber}:{result.Id}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { reviewId = result.Id, state = result.State, submittedAt = result.SubmittedAt, htmlUrl = candidate.GitHubPullRequestUrl });
    }
    catch (GitHubAppConfigurationException) { return Results.Problem("GitHub App yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu repository için yetki veremedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("GitHub'a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("GitHub geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("GitHub incelemesi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/sync-review-comments", async (Guid projectId, Guid requestId, Guid candidateId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    if (candidate.GitHubPullRequestNumber is null || candidate.GitHubRepository is null || project.GitHubInstallationId is not long installationId || installationId <= 0)
        return Results.Conflict(new { error = "GitHub PR veya repository yetkilendirmesi bulunamadı." });
    var threads = await db.StudioCodeReviewThreads.Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.HeadCommitSha == candidate.CommitSha).ToListAsync(cancellationToken);
    var threadIds = threads.Select(x => x.Id).ToArray();
    var comments = await db.StudioCodeReviewComments.Where(x => x.TenantId == tenantId && threadIds.Contains(x.ThreadId) && x.GitHubReviewCommentId == null).OrderBy(x => x.CreatedAt).ToListAsync(cancellationToken);
    if (comments.Count == 0) return Results.Ok(new { synced = 0, message = "Senkronize edilecek yorum yok." });
    try
    {
        var installationToken = await tokenProvider.CreateRepositoryTokenAsync(installationId, candidate.GitHubRepository, cancellationToken);
        using var github = clients.CreateClient("github-api"); github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
        var repoPath = string.Join('/', candidate.GitHubRepository.Split('/').Select(Uri.EscapeDataString));
        using var prResponse = await github.GetAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}", cancellationToken);
        if (!prResponse.IsSuccessStatusCode) return Results.Problem("GitHub PR durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var pr = await prResponse.Content.ReadFromJsonAsync<GitHubPullRequestResponse>(cancellationToken: cancellationToken);
        if (pr is null || pr.State != "open" || !string.Equals(pr.Head?.Sha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Yorumlar yalnız açık ve aynı HEAD commit’li PR’a aktarılabilir." });
        var threadMap = threads.ToDictionary(x => x.Id);
        var synced = 0;
        foreach (var item in comments)
        {
            var thread = threadMap[item.ThreadId];
            using var response = await github.PostAsJsonAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}/comments",
                new { body = item.Body, commit_id = candidate.CommitSha, path = thread.Path, line = thread.LineNumber, side = "RIGHT" }, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                await db.SaveChangesAsync(cancellationToken);
                return Results.Problem($"GitHub yorumu {synced} yorumdan sonra reddetti; diğer yorumlar tekrar denenebilir.", statusCode: response.StatusCode == HttpStatusCode.UnprocessableEntity ? StatusCodes.Status409Conflict : StatusCodes.Status502BadGateway);
            }
            var created = await response.Content.ReadFromJsonAsync<GitHubReviewCommentResponse>(cancellationToken: cancellationToken);
            if (created is null || created.Id <= 0) return Results.Problem("GitHub geçersiz yorum yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
            item.GitHubReviewCommentId = created.Id;
            item.GitHubSyncedAt = DateTimeOffset.UtcNow;
            item.GitHubPullRequestNumber = candidate.GitHubPullRequestNumber;
            item.GitHubRepository = candidate.GitHubRepository;
            synced++;
        }
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.pull-request.comments-synced", Resource = $"{requestId:D}:{candidateId:D}:{candidate.GitHubPullRequestNumber}:{synced}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { synced, pullNumber = candidate.GitHubPullRequestNumber, htmlUrl = candidate.GitHubPullRequestUrl });
    }
    catch (GitHubAppConfigurationException) { return Results.Problem("GitHub App yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu repository için yetki veremedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("GitHub'a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("GitHub geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("GitHub yorum senkronizasyonu zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/sync-github-review-comments", async (Guid projectId, Guid requestId, Guid candidateId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    if (candidate.GitHubPullRequestNumber is null || candidate.GitHubRepository is null || project.GitHubInstallationId is not long installationId || installationId <= 0)
        return Results.Conflict(new { error = "GitHub PR veya repository yetkilendirmesi bulunamadı." });
    try
    {
        var installationToken = await tokenProvider.CreateRepositoryTokenAsync(installationId, candidate.GitHubRepository, cancellationToken);
        using var github = clients.CreateClient("github-api"); github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
        var repoPath = string.Join('/', candidate.GitHubRepository.Split('/').Select(Uri.EscapeDataString));
        var remote = new List<GitHubReviewCommentResponse>();
        for (var page = 1; page <= 5; page++)
        {
            using var response = await github.GetAsync($"repos/{repoPath}/pulls/{candidate.GitHubPullRequestNumber}/comments?per_page=100&page={page}", cancellationToken);
            if (!response.IsSuccessStatusCode) return Results.Problem("GitHub PR yorumları okunamadı.", statusCode: StatusCodes.Status502BadGateway);
            var pageComments = await response.Content.ReadFromJsonAsync<List<GitHubReviewCommentResponse>>(cancellationToken: cancellationToken) ?? [];
            remote.AddRange(pageComments);
            if (pageComments.Count < 100) break;
        }
        var known = await db.StudioCodeReviewComments.Where(x => x.TenantId == tenantId && x.GitHubRepository == candidate.GitHubRepository && x.GitHubPullRequestNumber == candidate.GitHubPullRequestNumber && x.GitHubReviewCommentId != null)
            .Select(x => x.GitHubReviewCommentId!.Value).ToHashSetAsync(cancellationToken);
        var imported = 0;
        var skipped = 0;
        var threadByRemoteId = new Dictionary<long, Guid>();
        foreach (var item in remote.OrderBy(x => x.CreatedAt))
        {
            if (known.Contains(item.Id))
            {
                var existingThread = await db.StudioCodeReviewComments.AsNoTracking().Where(x => x.TenantId == tenantId && x.GitHubRepository == candidate.GitHubRepository && x.GitHubPullRequestNumber == candidate.GitHubPullRequestNumber && x.GitHubReviewCommentId == item.Id).Select(x => x.ThreadId).SingleOrDefaultAsync(cancellationToken);
                if (existingThread != Guid.Empty) threadByRemoteId[item.Id] = existingThread;
                continue;
            }
            StudioCodeReviewThread? thread = null;
            if (item.InReplyToId is long parentId && threadByRemoteId.TryGetValue(parentId, out var parentThreadId))
                thread = await db.StudioCodeReviewThreads.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == parentThreadId, cancellationToken);
            else if (item.InReplyToId is null && IsStudioSourcePath(item.Path) && (item.Line ?? item.OriginalLine) is int line && line > 0 && IsCommitSha(item.CommitSha))
            {
                thread = new StudioCodeReviewThread { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = requestId, CreatedByUserId = Guid.Empty,
                    Path = item.Path!, LineNumber = line, HeadCommitSha = item.CommitSha!, CreatedAt = item.CreatedAt, UpdatedAt = item.CreatedAt };
                db.StudioCodeReviewThreads.Add(thread);
            }
            if (thread is null || string.IsNullOrWhiteSpace(item.Body)) { skipped++; continue; }
            var bodyText = item.Body.Trim();
            if (bodyText.Length > 4000) bodyText = bodyText[..4000];
            var comment = new StudioCodeReviewComment { TenantId = tenantId, ThreadId = thread.Id, CreatedByUserId = Guid.Empty, Body = bodyText,
                CreatedAt = item.CreatedAt, GitHubReviewCommentId = item.Id, GitHubSyncedAt = DateTimeOffset.UtcNow,
                GitHubAuthorLogin = item.User?.Login, GitHubPullRequestNumber = candidate.GitHubPullRequestNumber, GitHubRepository = candidate.GitHubRepository };
            db.StudioCodeReviewComments.Add(comment);
            known.Add(item.Id); threadByRemoteId[item.Id] = thread.Id; imported++;
        }
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.pull-request.comments-imported", Resource = $"{requestId:D}:{candidateId:D}:{candidate.GitHubPullRequestNumber}:{imported}:{skipped}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { imported, skipped, truncated = remote.Count == 500, pullNumber = candidate.GitHubPullRequestNumber, htmlUrl = candidate.GitHubPullRequestUrl });
    }
    catch (GitHubAppConfigurationException) { return Results.Problem("GitHub App yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (GitHubIntegrationException) { return Results.Problem("GitHub App bu repository için yetki veremedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("GitHub'a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("GitHub geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (DbUpdateException) { return Results.Conflict(new { error = "Eşzamanlı GitHub yorum eşitlemesi çakıştı; yenileyip tekrar deneyin." }); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("GitHub yorum eşitlemesi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/release-candidates/{candidateId:guid}/review", async (Guid projectId, Guid requestId, Guid candidateId, ReviewReleaseCandidate body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var decision = body.Decision?.Trim();
    var note = body.Note?.Trim();
    if (decision is not ("Approved" or "Rejected")) return Results.ValidationProblem(new Dictionary<string, string[]> { ["decision"] = ["Karar Approved veya Rejected olmalı."] });
    if (string.IsNullOrWhiteSpace(note) || note.Length > 1000 || note.Any(char.IsControl)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["note"] = ["İnceleme notu 1–1000 karakter olmalı ve kontrol karakteri içermemeli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var candidate = await db.ReleaseCandidateRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == candidateId, cancellationToken);
    if (candidate is null) return Results.NotFound();
    // Four-eyes rule with no role exemption: an approved candidate unlocks packaging,
    // staging and the TenantAdmin-only web-image-update of the host, so its creator
    // (TenantAdmin included) can never record the review decision.
    if (candidate.CreatedByUserId == userId)
        return Results.Conflict(new { error = "Sürüm adayını oluşturan kişi kendi adayını inceleyemez; başka bir yetkili kullanıcı karar vermeli." });
    if (await db.ReleaseCandidateReviewRecords.AnyAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidateId, cancellationToken))
        return Results.Conflict(new { error = "Bu aday için karar zaten kaydedilmiş. Yeni inceleme için yeni sürüm adayı oluşturun." });
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null || !string.Equals(request.WorkspaceBranchName, candidate.BranchName, StringComparison.Ordinal))
        return Results.Conflict(new { error = "Adayın bağlı çalışma dalı artık hazır değil." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var gitMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        gitMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var gitResponse = await client.SendAsync(gitMessage, cancellationToken);
        if (!gitResponse.IsSuccessStatusCode) return Results.Problem("Adayın güncel Git durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await gitResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.Truncated || git.TotalChangedFiles != 0 || git.Files.Count != 0 ||
            !string.Equals(git.BranchName, candidate.BranchName, StringComparison.Ordinal) || !string.Equals(git.HeadCommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Adayın HEAD değeri veya temiz çalışma ağacı değişmiş; inceleme yapılamaz." });
        using var testMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-runs/{candidate.TestJobId:D}");
        testMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.status"));
        using var testResponse = await client.SendAsync(testMessage, cancellationToken);
        if (testResponse.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Adayın sandbox test kanıtı bulunamadı veya süresi doldu." });
        if (!testResponse.IsSuccessStatusCode) return Results.Problem("Adayın sandbox test kanıtı doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var test = await testResponse.Content.ReadFromJsonAsync<RunnerTestRunStatus>(cancellationToken: cancellationToken);
        if (test is null || test.Status != "Passed" || test.Success != true || test.CompletedAt is null || test.HasUncommittedChanges ||
            !string.Equals(test.CommitSha, candidate.CommitSha, StringComparison.OrdinalIgnoreCase) || !string.Equals(test.SnapshotSha256, candidate.TestSnapshotSha256, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Adayın test kanıtı artık aynı temiz commit ile doğrulanamıyor." });
        var review = new ReleaseCandidateReviewRecord
        {
            TenantId = tenantId,
            ProjectId = projectId,
            WorkspaceRequestId = requestId,
            ReleaseCandidateId = candidateId,
            ReviewedByUserId = userId,
            Decision = decision,
            Note = note,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.ReleaseCandidateReviewRecords.Add(review);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = decision == "Approved" ? "studio.release-candidate.approved" : "studio.release-candidate.rejected", Resource = $"{requestId:D}:{candidateId:D}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new ReleaseCandidateReviewView(review.Id, review.ReleaseCandidateId, review.Decision, review.Note, review.CreatedAt, review.ReviewedByUserId));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Sürüm adayı incelemesi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz inceleme yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (DbUpdateException) { return Results.Conflict(new { error = "Bu sürüm adayına ait inceleme kararı zaten kaydedilmiş." }); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/search", async (Guid projectId, Guid requestId, string? query, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (string.IsNullOrWhiteSpace(query) || query.Trim().Length > 120 || query.Any(char.IsControl))
        return Results.BadRequest(new { error = "Arama metni 1–120 karakter olmalı." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/search?query={Uri.EscapeDataString(query.Trim())}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.search"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Çalışma alanı bulunamadı." });
        if (response.StatusCode == HttpStatusCode.BadRequest) return Results.BadRequest(new { error = "Arama metni geçersiz." });
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner kod araması sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var result = await response.Content.ReadFromJsonAsync<RunnerWorkspaceSearchResult>(cancellationToken: cancellationToken);
        if (result is null) return Results.Problem("Runner geçersiz arama sonucu döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.source-search", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(result);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Kod araması zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Runner geçersiz arama yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/source-analysis", async (Guid projectId, Guid requestId, AnalyzeSelectedSource body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "Seçilen kaynak kodu AI’ye göndermek için açık onay gerekli." });
    if (string.IsNullOrWhiteSpace(body.Question) || body.Question.Trim().Length > 1000 || body.Sources is null || body.Sources.Count is 0 or > 5 ||
        body.Sources.Any(source => !IsStudioSourcePath(source.Path) || source.Line < 1 || string.IsNullOrWhiteSpace(source.Excerpt) || source.Excerpt.Length > 500))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["sources"] = ["En fazla 5 seçili kaynak parçası ve toplam 6.000 karakter gönderilebilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "İzole çalışma dalı hazır değil." });
    if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"])) return Results.Problem("AI sağlayıcısı yapılandırılmadı.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        var sources = new List<StudioCodeContext>(body.Sources.Count);
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        foreach (var source in body.Sources)
        {
            using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/file-content?path={Uri.EscapeDataString(source.Path)}");
            message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read-file"));
            using var response = await client.SendAsync(message, cancellationToken);
            if (response.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Seçilen dosya artık bulunamıyor. Aramayı yenileyin." });
            if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner seçilen kaynak satırını okuyamadı.", statusCode: StatusCodes.Status502BadGateway);
            var file = await response.Content.ReadFromJsonAsync<RunnerFileContent>(cancellationToken: cancellationToken);
            if (file is null) return Results.Problem("Runner geçersiz dosya içeriği döndürdü.", statusCode: StatusCodes.Status502BadGateway);
            var lines = file.Content.Split('\n');
            if (source.Line > lines.Length) return Results.Conflict(new { error = "Seçilen satır değişmiş. Aramayı yenileyin." });
            var currentLine = lines[source.Line - 1].TrimEnd('\r');
            if (!currentLine.Contains(source.Excerpt, StringComparison.Ordinal)) return Results.Conflict(new { error = "Seçilen satır değişmiş. Aramayı yenileyin." });
            sources.Add(new StudioCodeContext(source.Path, source.Line, source.Excerpt));
        }
        if (sources.Sum(source => source.Excerpt.Length) > 6000)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["sources"] = ["Seçili kod parçalarının toplamı 6.000 karakteri aşıyor."] });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.source-analysis.requested", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        var answer = await aiProvider.AnalyzeStudioSourceAsync(body.Question.Trim(), project.Name, request.WorkspaceBranchName, sources, cancellationToken);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.source-analysis.completed", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { answer, sourceCount = body.Sources.Count });
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI sağlayıcısı yapılandırılmadı.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI kaynak analizi yanıtı alınamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner veya AI sağlayıcısına bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI sağlayıcısı geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Kaynak analizi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("ai-tester");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/test-plan", async (Guid projectId, Guid requestId, CreateTestPlan body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "AI paylaşımı için açık kullanıcı onayı gerekli." });
    if (string.IsNullOrWhiteSpace(body.Request) || body.Request.Length > 2000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["Test planı talebi zorunludur ve en fazla 2000 karakter olabilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Test planı yalnızca hazır çalışma alanında oluşturulabilir." });
    var runnerUrl = configuration["WorkspaceRunner:BaseUrl"];
    if (!Uri.TryCreate(runnerUrl, UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.tester.plan.requested", Resource = request.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/test-discovery");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.tests.discover"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner test hedeflerini sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var discovery = await response.Content.ReadFromJsonAsync<RunnerTestDiscovery>(cancellationToken: cancellationToken);
        if (discovery is null) return Results.Problem("Runner geçersiz test keşif yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        var targets = discovery.Targets.Select(x => new AITestTarget(x.Path, x.Ecosystem, x.Evidence)).Take(50).ToList();
        var plan = await aiProvider.CreateTestPlanAsync(body.Request.Trim(), project.Name, request.WorkspaceBranchName ?? request.BranchName, targets, cancellationToken);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.tester.plan.created", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(plan);
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI Tester sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI sağlayıcısı geçerli bir test planı döndürmedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("AI sağlayıcısına veya Workspace Runner’a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Test planı isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI sağlayıcısı geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("ai-tester");
app.MapGet("/studio/projects/{projectId:guid}/test-plans", async (Guid projectId, Guid? workspaceRequestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var canManage = CanManageProject(user, project.AccessGrants, userId);
    var query = db.AITestPlanRecords.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId);
    if (workspaceRequestId is { } requestId) query = query.Where(x => x.WorkspaceRequestId == requestId);
    var rows = await query.OrderByDescending(x => x.CreatedAt).Take(50)
        .Select(x => new SavedAITestPlanView(x.Id, x.WorkspaceRequestId, x.BranchName, x.CommitSha, x.Summary, x.CreatedAt, x.CreatedByUserId, canManage || x.CreatedByUserId == userId))
        .ToListAsync(cancellationToken);
    return Results.Ok(rows);
}).RequireAuthorization();
app.MapGet("/studio/projects/{projectId:guid}/test-plans/{planId:guid}", async (Guid projectId, Guid planId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var canManage = CanManageProject(user, project.AccessGrants, userId);
    var record = await db.AITestPlanRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == planId, cancellationToken);
    if (record is null) return Results.NotFound();
    var plan = System.Text.Json.JsonSerializer.Deserialize<AITestPlan>(record.PlanJson,
        new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
    if (plan is null) return Results.Problem("Saklanan test planı okunamadı.", statusCode: StatusCodes.Status500InternalServerError);
    return Results.Ok(new SavedAITestPlanDetail(new SavedAITestPlanView(record.Id, record.WorkspaceRequestId,
        record.BranchName, record.CommitSha, record.Summary, record.CreatedAt, record.CreatedByUserId, canManage || record.CreatedByUserId == userId), plan));
}).RequireAuthorization();
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/test-plans", async (Guid projectId, Guid requestId, SaveAITestPlan body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready" || string.IsNullOrWhiteSpace(request.CommitSha))
        return Results.Conflict(new { error = "Yalnız commit bilgisi bulunan hazır çalışma alanlarının test planları saklanabilir." });
    if (!TrySerializeAITestPlan(body.Plan, out var planJson))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["plan"] = ["Test planı alanları veya boyutu geçersiz."] });
    var record = new AITestPlanRecord { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = request.Id,
        CreatedByUserId = userId, BranchName = request.WorkspaceBranchName ?? request.BranchName, CommitSha = request.CommitSha!, Summary = body.Plan!.Summary, PlanJson = planJson! };
    db.AITestPlanRecords.Add(record);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.tester.plan.saved", Resource = record.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/studio/projects/{projectId}/test-plans/{record.Id}",
        new SavedAITestPlanView(record.Id, record.WorkspaceRequestId, record.BranchName, record.CommitSha, record.Summary, record.CreatedAt, record.CreatedByUserId, true));
}).RequireAuthorization();
app.MapDelete("/studio/projects/{projectId:guid}/test-plans/{planId:guid}", async (Guid projectId, Guid planId, [FromBody] DeleteSavedStudioPlan body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirm) return Results.BadRequest(new { error = "Planı silmek için açık onay gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var plan = await db.AITestPlanRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == planId, cancellationToken);
    if (plan is null) return Results.NotFound();
    if (plan.CreatedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.tester.plan.deleted", Resource = plan.Id.ToString() });
    db.AITestPlanRecords.Remove(plan);
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/ui-design", async (Guid projectId, Guid requestId, CreateUiDesign body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken)) return Results.Conflict(new { code = "license.source_code_required", error = "Kod üreten Studio araçları için etkin Orta veya Büyük firma lisansı gereklidir." });
    var targetPath = body.TargetFilePath?.Trim();
    if (string.IsNullOrWhiteSpace(body.Request) || body.Request.Trim().Length > 2000 || !body.AiSharingConfirmed ||
        !CodeSourcePolicy.IsEligibleFilePath(targetPath) || !string.Equals(Path.GetExtension(targetPath), ".tsx", StringComparison.OrdinalIgnoreCase))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["2000 karakteri aşmayan tasarım isteği, yeni bir .tsx dosya yolu ve açık AI veri paylaşım onayı gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var workspace = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (workspace is null) return Results.NotFound();
    if (workspace.Status != "Ready" || string.IsNullOrWhiteSpace(workspace.CommitSha))
        return Results.Conflict(new { error = "AI UI Designer yalnız hazır ve commit kimliği doğrulanmış çalışma alanında kullanılabilir." });
    if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"]))
        return Results.Problem("AI UI Designer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        using var targetMessage = new HttpRequestMessage(HttpMethod.Get,
            $"/internal/workspaces/{workspace.Id:D}/new-file-target?path={Uri.EscapeDataString(targetPath!)}");
        targetMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",
            CreateRunnerToken(configuration, workspace.Id, "workspace.create-file"));
        using var targetResponse = await client.SendAsync(targetMessage, cancellationToken);
        if (targetResponse.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(new { error = "Bu .tsx dosya yolu çalışma alanında zaten var; mevcut ekranın AI Developer ile incelenen bir kopyasını açın." });
        if (targetResponse.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Çalışma alanı bulunamadı." });
        if (!targetResponse.IsSuccessStatusCode) return Results.Problem("Workspace Runner yeni ekran yolunu doğrulayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var target = await targetResponse.Content.ReadFromJsonAsync<RunnerNewFileTarget>(cancellationToken: cancellationToken);
        if (target is null || target.Exists || !string.Equals(target.Path, targetPath, StringComparison.Ordinal))
            return Results.Problem("Workspace Runner yeni ekran yolu için geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway);

        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.ui-designer.request-shared", Resource = WorkspaceAuditResource(workspace.Id, targetPath!) });
        await db.SaveChangesAsync(cancellationToken);
        var plan = await aiProvider.CreateUiDesignPlanAsync(body.Request.Trim(), project.Name,
            workspace.WorkspaceBranchName ?? workspace.BranchName, targetPath!, cancellationToken);
        var proposedContent = UiDesignPlanRules.RenderReactComponent(plan);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.ui-designer.design-created", Resource = WorkspaceAuditResource(workspace.Id, targetPath!) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new UiDesignPreview(targetPath!, GetEmptyFileSha256(), plan.Title, plan, proposedContent));
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI UI Designer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI UI Designer geçerli bir ekran taslağı döndürmedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("AI sağlayıcısına veya Workspace Runner’a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("AI UI Designer isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI UI Designer geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("ai-developer");

app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/code-suggestion", async (Guid projectId, Guid requestId, CreateCodeSuggestion body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken)) return Results.Conflict(new { code = "license.source_code_required", error = "Kaynak kodu düzenleme için etkin Orta veya Büyük firma lisansı gereklidir." });
    if (string.IsNullOrWhiteSpace(body.Request) || body.Request.Trim().Length > 2000 || !body.SourceSharingConfirmed ||
        !CodeSourcePolicy.IsEligibleFilePath(body.FilePath))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["İstek, izinli bir kaynak dosya yolu ve kaynak paylaşım onayı gereklidir; istek en fazla 2000 karakter olabilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Kod önerisi yalnızca hazır çalışma alanında oluşturulabilir." });
    if (string.IsNullOrWhiteSpace(request.CommitSha)) return Results.Conflict(new { error = "Checkout commit bilgisi doğrulanamadı." });
    if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"]))
        return Results.Problem("AI Developer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        RunnerFileContent? source;
        if (body.CreateNewFile)
        {
            using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/new-file-target?path={Uri.EscapeDataString(body.FilePath!)}");
            message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.create-file"));
            using var response = await client.SendAsync(message, cancellationToken);
            if (response.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(new { error = "Bu dosya yolu çalışma alanında zaten var." });
            if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Çalışma alanı bulunamadı." });
            if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner yeni dosya yolunu doğrulayamadı.", statusCode: StatusCodes.Status502BadGateway);
            var target = await response.Content.ReadFromJsonAsync<RunnerNewFileTarget>(cancellationToken: cancellationToken);
            if (target is null || target.Exists || !string.Equals(target.Path, body.FilePath, StringComparison.Ordinal))
                return Results.Problem("Workspace Runner yeni dosya yolu için geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway);
            source = new RunnerFileContent(target.Path, "", 0, GetEmptyFileSha256());
        }
        else
        {
            using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/file-content?path={Uri.EscapeDataString(body.FilePath!)}");
            message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read-file"));
            using var response = await client.SendAsync(message, cancellationToken);
            if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Seçilen dosya bulunamadı." });
            if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            if (response.StatusCode == HttpStatusCode.UnsupportedMediaType) return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
            if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner dosya içeriğini sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
            source = await response.Content.ReadFromJsonAsync<RunnerFileContent>(cancellationToken: cancellationToken);
        }
        if (source is null || !string.Equals(source.Path, body.FilePath, StringComparison.Ordinal))
            return Results.Problem("Workspace Runner geçersiz dosya içeriği döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        if (source.SizeBytes > 32 * 1024 || Encoding.UTF8.GetByteCount(source.Content) > 32 * 1024)
            return Results.Problem("AI Developer için kaynak dosya sınırı 32 KiB.", statusCode: StatusCodes.Status413PayloadTooLarge);

        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId,
            Action = body.CreateNewFile ? "studio.ai-developer.new-file-request-shared" : "studio.ai-developer.source-shared",
            Resource = WorkspaceAuditResource(request.Id, source.Path) });
        await db.SaveChangesAsync(cancellationToken);
        var suggestion = await aiProvider.CreateCodeSuggestionAsync(body.Request.Trim(), project.Name, request.WorkspaceBranchName ?? request.BranchName,
            source.Path, source.Content, cancellationToken, body.CreateNewFile);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.ai-developer.suggestion-created", Resource = WorkspaceAuditResource(request.Id, source.Path) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new CodeSuggestionPreview(source.Path, source.Sha256, source.Content, suggestion.Summary, suggestion.ProposedContent, suggestion.Notes, body.CreateNewFile));
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI Developer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI sağlayıcısı geçerli bir kod önerisi döndürmedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("AI sağlayıcısına veya Workspace Runner’a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Kod önerisi isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI sağlayıcısı geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("ai-developer");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/multi-file-code-suggestion", async (Guid projectId, Guid requestId, CreateMultiFileCodeSuggestion body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken)) return Results.Conflict(new { code = "license.source_code_required", error = "Kaynak kodu düzenleme için etkin Orta veya Büyük firma lisansı gereklidir." });
    var paths = body.FilePaths?.Select(x => x?.Trim()).ToArray();
    if (string.IsNullOrWhiteSpace(body.Request) || body.Request.Trim().Length > 2000 || !body.SourceSharingConfirmed ||
        paths is null || paths.Length is < 2 or > 5 || paths.Any(x => string.IsNullOrWhiteSpace(x) || !CodeSourcePolicy.IsEligibleFilePath(x)) ||
        paths.Distinct(StringComparer.Ordinal).Count() != paths.Length)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["2–5 farklı izinli kaynak dosya yolu, 2000 karakteri aşmayan talep ve açık kaynak paylaşım onayı gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Kod önerisi yalnızca hazır çalışma alanında oluşturulabilir." });
    if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"]))
        return Results.Problem("AI Developer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        var sources = new List<CodeSourceFile>(paths.Length);
        var totalBytes = 0;
        foreach (var path in paths)
        {
            using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/file-content?path={Uri.EscapeDataString(path!)}");
            message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read-file"));
            using var response = await client.SendAsync(message, cancellationToken);
            if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = $"Seçilen dosya bulunamadı: {path}" });
            if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            if (response.StatusCode == HttpStatusCode.UnsupportedMediaType) return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
            if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner seçilen dosya içeriğini sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
            var source = await response.Content.ReadFromJsonAsync<RunnerFileContent>(cancellationToken: cancellationToken);
            if (source is null || !string.Equals(source.Path, path, StringComparison.Ordinal) || !IsSha256(source.Sha256))
                return Results.Problem("Workspace Runner seçilen yol için geçersiz dosya içeriği döndürdü.", statusCode: StatusCodes.Status502BadGateway);
            var size = Encoding.UTF8.GetByteCount(source.Content);
            if (source.SizeBytes > 32 * 1024 || size > 32 * 1024)
                return Results.Problem("AI Developer dosya başına 32 KiB sınırını destekliyor.", statusCode: StatusCodes.Status413PayloadTooLarge);
            totalBytes += size;
            if (totalBytes > 64 * 1024)
                return Results.Problem("AI Developer çoklu kaynak toplamı 64 KiB sınırını aşıyor.", statusCode: StatusCodes.Status413PayloadTooLarge);
            sources.Add(new CodeSourceFile(source.Path, source.Content, source.Sha256));
        }
        foreach (var source in sources)
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.ai-developer.multi-file-source-shared", Resource = WorkspaceAuditResource(request.Id, source.Path) });
        await db.SaveChangesAsync(cancellationToken);
        var suggestion = await aiProvider.CreateMultiFileCodeSuggestionAsync(body.Request.Trim(), project.Name,
            request.WorkspaceBranchName ?? request.BranchName, sources, cancellationToken);
        var requestedPaths = sources.Select(x => x.Path).ToHashSet(StringComparer.Ordinal);
        if (suggestion.Changes.Any(x => !requestedPaths.Contains(x.Path)) || suggestion.Changes.Count != requestedPaths.Count)
            return Results.Problem("AI sağlayıcısı seçilmeyen dosyalar için öneri döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        foreach (var change in suggestion.Changes)
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.ai-developer.multi-file-suggestion-created", Resource = WorkspaceAuditResource(request.Id, change.Path) });
        await db.SaveChangesAsync(cancellationToken);
        var originals = sources.ToDictionary(x => x.Path, StringComparer.Ordinal);
        return Results.Ok(new MultiFileCodeSuggestionPreview(suggestion.Summary, suggestion.Changes.Select(x =>
        {
            var source = originals[x.Path];
            return new MultiFileCodeChangePreview(x.Path, source.Sha256, source.Content, x.ProposedContent, x.Notes);
        }).ToArray(), suggestion.Risks));
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI Developer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI sağlayıcısı geçerli bir çoklu dosya önerisi döndürmedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("AI sağlayıcısına veya Workspace Runner’a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Çoklu dosya önerisi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI sağlayıcısı geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("ai-developer");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/apply-code-suggestion", async (Guid projectId, Guid requestId, ApplyCodeSuggestion body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken)) return Results.Conflict(new { code = "license.source_code_required", error = "Kaynak kodu düzenleme için etkin Orta veya Büyük firma lisansı gereklidir." });
    var expectedSha256 = body.CreateNewFile ? GetEmptyFileSha256() : body.ExpectedSha256;
    var allowEmptyManualEdit = body.ManualEdit && !body.CreateNewFile;
    var proposedContentLimit = allowEmptyManualEdit ? MaxManualWorkspaceFileBytes : 128 * 1024;
    if (!body.ApprovalConfirmed || !CodeSourcePolicy.IsEligibleFilePath(body.FilePath) || !IsSha256(expectedSha256) ||
        body.ProposedContent is null || (string.IsNullOrWhiteSpace(body.ProposedContent) && !allowEmptyManualEdit) ||
        body.ProposedContent.Contains('\0') || Encoding.UTF8.GetByteCount(body.ProposedContent) > proposedContentLimit)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["approval"] = ["Açık kullanıcı onayı, geçerli bir kaynak dosyası özeti ve izin verilen boyut sınırında öneri içeriği gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Öneri yalnızca hazır çalışma alanına uygulanabilir." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);

    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = body.ManualEdit ? "studio.workspace.manual-code.approved" : "studio.ai-developer.change.approved", Resource = WorkspaceAuditResource(request.Id, body.FilePath!) });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        var changeId = Guid.NewGuid();
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        var operation = body.CreateNewFile ? "workspace.create-file" : "workspace.apply-file";
        using var message = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/{(body.CreateNewFile ? "create-file" : "apply-file")}")
        {
            Content = System.Net.Http.Json.JsonContent.Create(new RunnerApplyFileRequest(changeId, body.FilePath, expectedSha256, body.ProposedContent, true, allowEmptyManualEdit))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, operation));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Conflict)
            return Results.Conflict(new { error = body.CreateNewFile
                ? "Dosya yolu zaten var veya değişiklik geçmişi sınırına ulaşıldı. Çalışma alanını yenileyip tekrar deneyin."
                : "Dosya öneri oluşturulduktan sonra değişmiş. Güncel dosyayı yeniden açıp yeni öneri alın." });
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Çalışma alanı veya dosya bulunamadı." });
        if (response.StatusCode == HttpStatusCode.UnsupportedMediaType) return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
        if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner değişikliği uygulayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var applied = await response.Content.ReadFromJsonAsync<RunnerApplyFileResponse>(cancellationToken: cancellationToken);
        if (applied is null) return Results.Problem("Workspace Runner geçersiz uygulama yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = body.ManualEdit ? "studio.workspace.manual-code.applied" : "studio.ai-developer.change.applied", Resource = WorkspaceAuditResource(request.Id, applied.Path) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new AppliedCodeSuggestion(applied.ChangeId, applied.Path, applied.Sha256, applied.AppliedAt));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Değişiklik uygulama isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/changes", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Değişiklik geçmişi yalnızca hazır çalışma alanlarında görüntülenebilir." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/changes");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.changes.read"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner değişiklik geçmişini sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var changes = await response.Content.ReadFromJsonAsync<RunnerWorkspaceChanges>(cancellationToken: cancellationToken);
        if (changes is null) return Results.Problem("Runner geçersiz değişiklik geçmişi döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.changes.viewed", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(changes);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Değişiklik geçmişi isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization();
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/commit-approved-changes", async (Guid projectId, Guid requestId, CommitWorkspaceChanges body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken)) return Results.Conflict(new { code = "license.source_code_required", error = "Kaynak kodu commit etmek için etkin Orta veya Büyük firma lisansı gereklidir." });
    if (!body.ApprovalConfirmed || !IsCommitSha(body.ExpectedHeadCommitSha) || body.ChangeIds is null || body.ChangeIds.Length is 0 or > 100 ||
        body.ChangeIds.Any(id => id == Guid.Empty) || body.ChangeIds.Distinct().Count() != body.ChangeIds.Length ||
        string.IsNullOrWhiteSpace(body.Message) || body.Message.Trim().Length is < 8 or > 160 || body.Message.Any(char.IsControl))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["approval"] = ["Açık onay, güncel HEAD, benzersiz değişiklik kimlikleri ve 8–160 karakterlik tek satır commit mesajı gereklidir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "İzole çalışma dalı hazır değil." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var statusMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        statusMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var statusResponse = await client.SendAsync(statusMessage, cancellationToken);
        if (!statusResponse.IsSuccessStatusCode) return Results.Problem("Commit öncesi Git durumu doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await statusResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.Truncated || !string.Equals(git.BranchName, request.WorkspaceBranchName, StringComparison.Ordinal) ||
            !string.Equals(git.HeadCommitSha, body.ExpectedHeadCommitSha, StringComparison.OrdinalIgnoreCase))
            return Results.Conflict(new { error = "Git dalı veya HEAD değişmiş. Durumu yenileyin." });
        using var changesMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/changes");
        changesMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.changes.read"));
        using var changesResponse = await client.SendAsync(changesMessage, cancellationToken);
        if (!changesResponse.IsSuccessStatusCode) return Results.Problem("Studio onaylı değişiklikleri doğrulanamadı.", statusCode: StatusCodes.Status502BadGateway);
        var changeSet = await changesResponse.Content.ReadFromJsonAsync<RunnerWorkspaceChanges>(cancellationToken: cancellationToken);
        if (changeSet is null || changeSet.Truncated) return Results.Conflict(new { error = "Değişiklik geçmişi eksik veya kesilmiş; commit durduruldu." });
        var currentById = changeSet.Changes.Where(change => change.IsCurrent && !change.IsRestored).ToDictionary(change => change.Id);
        var selected = new List<RunnerCommitFile>(body.ChangeIds.Length);
        foreach (var id in body.ChangeIds)
        {
            if (!currentById.TryGetValue(id, out var change) || !IsStudioSourcePath(change.Path) || !IsSha256(change.AppliedSha256))
                return Results.Conflict(new { error = "Seçilen değişiklik artık Studio onaylı güncel hash ile eşleşmiyor." });
            selected.Add(new RunnerCommitFile(change.Id, change.Path, change.AppliedSha256));
        }
        var registeredPaths = selected.Select(file => file.Path!).ToHashSet(StringComparer.Ordinal);
        var changedPaths = git.Files.Select(file => file.Path).ToHashSet(StringComparer.Ordinal);
        if (selected.Select(file => file.Path).Distinct(StringComparer.Ordinal).Count() != selected.Count || !changedPaths.SetEquals(registeredPaths))
            return Results.Conflict(new { code = "workspace.unregistered_files", error = "Çalışma ağacındaki her dosya güncel Studio onay kaydıyla eşleşmeli.", unregisteredFiles = git.Files.Where(file => !registeredPaths.Contains(file.Path)).Select(file => file.Path).OrderBy(path => path, StringComparer.Ordinal).ToArray(), missingFiles = registeredPaths.Where(path => !changedPaths.Contains(path)).OrderBy(path => path, StringComparer.Ordinal).ToArray() });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.commit.requested", Resource = $"{request.Id:D}:{body.ExpectedHeadCommitSha}" });
        await db.SaveChangesAsync(cancellationToken);
        using var commitMessage = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/commit-approved-changes")
        {
            Content = System.Net.Http.Json.JsonContent.Create(new RunnerCommitApprovedChanges(body.ExpectedHeadCommitSha, body.Message.Trim(), selected, true))
        };
        commitMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.changes.commit"));
        using var commitResponse = await client.SendAsync(commitMessage, cancellationToken);
        if (commitResponse.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(await commitResponse.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken));
        if (commitResponse.StatusCode == HttpStatusCode.BadRequest) return Results.BadRequest(await commitResponse.Content.ReadFromJsonAsync<object>(cancellationToken: cancellationToken));
        if (!commitResponse.IsSuccessStatusCode) return Results.Problem("Workspace Runner commit işlemini tamamlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var commit = await commitResponse.Content.ReadFromJsonAsync<RunnerCommitResult>(cancellationToken: cancellationToken);
        if (commit is null || !IsCommitSha(commit.CommitSha) || !IsCommitSha(commit.ParentCommitSha))
            return Results.Problem("Runner geçersiz Git commit sonucu döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.commit.completed", Resource = $"{request.Id:D}:{commit.CommitSha}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(commit);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz commit yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Git commit isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/git-status", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Git durumu yalnızca hazır çalışma alanlarında görüntülenebilir." });
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Önce izole çalışma dalı oluşturulmalı." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Çalışma alanı bulunamadı." });
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner Git durumu sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var status = await response.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (status is null || !string.Equals(status.BranchName, request.WorkspaceBranchName, StringComparison.Ordinal) || !IsCommitSha(status.HeadCommitSha))
            return Results.Problem("Workspace Runner geçersiz Git durumu döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.git-status.viewed", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(status);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Git durumu isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/git-diff", async (Guid projectId, Guid requestId, string? path, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Git diff yalnızca hazır çalışma alanlarında görüntülenebilir." });
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Önce izole çalışma dalı oluşturulmalı." });
    if (string.IsNullOrWhiteSpace(path) || path.Length > 500) return Results.BadRequest(new { error = "Dosya yolu geçersiz." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-diff?path={Uri.EscapeDataString(path)}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-diff.read"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Dosyada değişiklik bulunamadı." });
        if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (response.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(new { error = "Bu dosya için metin diff'i üretilemiyor." });
        if (response.StatusCode == HttpStatusCode.BadRequest) return Results.BadRequest(new { error = "Dosya yolu geçersiz." });
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner Git diff sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var diff = await response.Content.ReadFromJsonAsync<RunnerWorkspaceGitDiff>(cancellationToken: cancellationToken);
        if (diff is null || !string.Equals(diff.Path, path, StringComparison.Ordinal) || !IsCommitSha(diff.HeadCommitSha) || !IsSha256(diff.BaseSha256) || !IsSha256(diff.CurrentSha256))
            return Results.Problem("Workspace Runner geçersiz Git diff döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.git-diff.viewed", Resource = WorkspaceAuditResource(request.Id, diff.Path) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(diff);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Git diff isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/review-threads", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var statusMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        statusMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var statusResponse = await client.SendAsync(statusMessage, cancellationToken);
        if (!statusResponse.IsSuccessStatusCode) return Results.Problem("Workspace Runner Git durumu sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await statusResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || !IsCommitSha(git.HeadCommitSha)) return Results.Problem("Runner geçersiz Git durumu döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        var threads = await db.StudioCodeReviewThreads.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
            .OrderByDescending(x => x.CreatedAt).ToListAsync(cancellationToken);
        var threadIds = threads.Select(x => x.Id).ToArray();
        var comments = await db.StudioCodeReviewComments.AsNoTracking().Where(x => x.TenantId == tenantId && threadIds.Contains(x.ThreadId))
            .OrderBy(x => x.CreatedAt).ToListAsync(cancellationToken);
        var result = threads.Select(thread => new
        {
            thread.Id, thread.Path, thread.LineNumber, thread.HeadCommitSha, thread.Status, thread.CreatedByUserId, thread.CreatedAt, thread.UpdatedAt,
            thread.RowVersion, IsStale = thread.HeadCommitSha != git.HeadCommitSha,
            Comments = comments.Where(comment => comment.ThreadId == thread.Id).Select(comment => new { comment.Id, comment.CreatedByUserId, comment.Body, comment.CreatedAt, comment.GitHubAuthorLogin })
        });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.code-review.threads.viewed", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { headCommitSha = git.HeadCommitSha, threads = result });
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Kod inceleme yorumları zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/review-threads", async (Guid projectId, Guid requestId, CreateCodeReviewThreadRequest body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var text = body.Body?.Trim();
    if (!IsStudioSourcePath(body.Path) || body.LineNumber is < 1 or > 1_000_000 || !IsCommitSha(body.ExpectedHeadCommitSha) || string.IsNullOrWhiteSpace(text) || text.Length > 4000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["body"] = ["Kaynak dosya, satır, güncel commit ve 1–4000 karakterlik yorum gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-status");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-status.read"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner Git durumu sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var git = await response.Content.ReadFromJsonAsync<RunnerWorkspaceGitStatus>(cancellationToken: cancellationToken);
        if (git is null || git.HeadCommitSha != body.ExpectedHeadCommitSha || git.BranchName != request.WorkspaceBranchName)
            return Results.Conflict(new { error = "Dal yeni bir commit’e geçti. İnceleme görünümünü yenileyip tekrar deneyin." });
        if (!git.Files.Any(file => string.Equals(file.Path, body.Path, StringComparison.Ordinal))) return Results.Conflict(new { error = "Yorum yalnızca bu dalda değişmiş bir dosyaya eklenebilir." });
        using var diffMessage = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-diff?path={Uri.EscapeDataString(body.Path!)}");
        diffMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-diff.read"));
        using var diffResponse = await client.SendAsync(diffMessage, cancellationToken);
        if (!diffResponse.IsSuccessStatusCode) return Results.Conflict(new { error = "Değişen dosyanın güncel diff’i alınamadı. İnceleme görünümünü yenileyin." });
        var diff = await diffResponse.Content.ReadFromJsonAsync<RunnerWorkspaceGitDiff>(cancellationToken: cancellationToken);
        if (diff is null || diff.HeadCommitSha != git.HeadCommitSha || diff.Path != body.Path || body.LineNumber > Math.Max(CountLines(diff.BaseContent), CountLines(diff.CurrentContent)))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["lineNumber"] = ["Satır numarası güncel dosya diff aralığında değil."] });
        var thread = new StudioCodeReviewThread { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = requestId, CreatedByUserId = userId,
            Path = body.Path!, LineNumber = body.LineNumber, HeadCommitSha = git.HeadCommitSha };
        var comment = new StudioCodeReviewComment { TenantId = tenantId, ThreadId = thread.Id, CreatedByUserId = userId, Body = text };
        db.StudioCodeReviewThreads.Add(thread); db.StudioCodeReviewComments.Add(comment);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.code-review.thread.created", Resource = WorkspaceAuditResource(requestId, thread.Path) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Created($"/studio/projects/{projectId:D}/workspace-requests/{requestId:D}/review-threads/{thread.Id:D}", new { thread.Id, thread.Path, thread.LineNumber, thread.HeadCommitSha, thread.Status, thread.CreatedByUserId, thread.CreatedAt, thread.UpdatedAt, thread.RowVersion, IsStale = false, Comments = new[] { new { comment.Id, comment.CreatedByUserId, comment.Body, comment.CreatedAt } } });
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Kod inceleme başlığı oluşturulamadı: Runner zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/review-threads/{threadId:guid}/comments", async (Guid projectId, Guid requestId, Guid threadId, AddCodeReviewCommentRequest body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var text = body.Body?.Trim();
    if (string.IsNullOrWhiteSpace(text) || text.Length > 4000) return Results.ValidationProblem(new Dictionary<string, string[]> { ["body"] = ["Yorum 1–4000 karakter olmalıdır."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var thread = await db.StudioCodeReviewThreads.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == threadId, cancellationToken);
    if (thread is null) return Results.NotFound();
    if (thread.Status != "Open") return Results.Conflict(new { error = "Çözülmüş inceleme başlığına yanıt eklenemez." });
    var comment = new StudioCodeReviewComment { TenantId = tenantId, ThreadId = thread.Id, CreatedByUserId = userId, Body = text };
    thread.UpdatedAt = DateTimeOffset.UtcNow;
    db.StudioCodeReviewComments.Add(comment);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.code-review.comment.created", Resource = thread.Id.ToString() });
    try { await db.SaveChangesAsync(cancellationToken); }
    catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Başlık eşzamanlı güncellendi. Yorumları yenileyip tekrar deneyin." }); }
    return Results.Created($"/studio/projects/{projectId:D}/workspace-requests/{requestId:D}/review-threads/{thread.Id:D}", new { comment.Id, comment.CreatedByUserId, comment.Body, comment.CreatedAt });
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/review-threads/{threadId:guid}/status", async (Guid projectId, Guid requestId, Guid threadId, SetCodeReviewThreadStatus body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!CanParseRowVersion(body.ExpectedRowVersion, out var expectedVersion)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["expectedRowVersion"] = ["Geçerli bir inceleme sürümü gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var thread = await db.StudioCodeReviewThreads.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == threadId, cancellationToken);
    if (thread is null) return Results.NotFound();
    db.Entry(thread).Property(x => x.RowVersion).OriginalValue = expectedVersion;
    thread.Status = body.Resolved ? "Resolved" : "Open";
    thread.UpdatedAt = DateTimeOffset.UtcNow;
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = body.Resolved ? "studio.code-review.thread.resolved" : "studio.code-review.thread.reopened", Resource = thread.Id.ToString() });
    try { await db.SaveChangesAsync(cancellationToken); }
    catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "İnceleme başlığı başka biri tarafından güncellendi. Yorumları yenileyin." }); }
    return Results.Ok(new { thread.Id, thread.Status, thread.UpdatedAt, thread.RowVersion });
}).RequireAuthorization().RequireRateLimiting("workspace-write");

app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/code-review", async (Guid projectId, Guid requestId, ReviewStudioDiff body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "Seçilen dosya diff’ini AI’ye göndermek için açık onay gerekli." });
    if (!IsStudioSourcePath(body.Path)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["path"] = ["İnceleme için izinli tek bir kaynak dosya yolu seçin."] });
    var selectedPath = body.Path!;
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "İzole çalışma dalı hazır değil." });
    if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"])) return Results.Problem("AI sağlayıcısı yapılandırılmadı.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/git-diff?path={Uri.EscapeDataString(selectedPath)}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.git-diff.read"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.Conflict(new { error = "Seçilen dosyada güncel diff bulunamadı." });
        if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner dosya diff’ini okuyamadı.", statusCode: StatusCodes.Status502BadGateway);
        var diff = await response.Content.ReadFromJsonAsync<RunnerWorkspaceGitDiff>(cancellationToken: cancellationToken);
        if (diff is null || !string.Equals(diff.Path, selectedPath, StringComparison.Ordinal) || !IsCommitSha(diff.HeadCommitSha) ||
            !IsSha256(diff.BaseSha256) || !IsSha256(diff.CurrentSha256))
            return Results.Problem("Workspace Runner geçersiz Git diff döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        if (Encoding.UTF8.GetByteCount(diff.BaseContent) + Encoding.UTF8.GetByteCount(diff.CurrentContent) > 20 * 1024)
            return Results.Problem("AI incelemesi tek dosyada toplam 20 KiB ile sınırlıdır; daha küçük bir diff seçin.", statusCode: StatusCodes.Status413PayloadTooLarge);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.code-review.requested", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        var review = await aiProvider.ReviewStudioDiffAsync(project.Name, request.WorkspaceBranchName,
            new StudioDiffContext(diff.Path, diff.Status, diff.BaseContent, diff.CurrentContent, diff.HeadCommitSha), cancellationToken);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.code-review.completed", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(review);
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI sağlayıcısı yapılandırılmadı.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI kod inceleme yanıtı alınamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner veya AI sağlayıcısına bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI sağlayıcısı geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("AI kod incelemesi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("ai-tester");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/knowledge", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    var latestDocumentIds = db.StudioKnowledgeDocuments.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
        .GroupBy(x => x.Path)
        .Select(group => group.OrderByDescending(x => x.IndexedAt).ThenByDescending(x => x.Id).Select(x => x.Id).First());
    var documents = await db.StudioKnowledgeDocuments.AsNoTracking()
        .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId &&
            latestDocumentIds.Contains(x.Id) && x.Content.Length > 0)
        .OrderBy(x => x.Path)
        .Select(x => new { x.Id, x.Path, x.ContentSha256, x.CommitSha, x.IndexedAt, x.EmbeddingModel, CharacterCount = x.Content.Length })
        .ToListAsync(cancellationToken);
    var refreshConsent = await db.StudioKnowledgeRefreshConsents.AsNoTracking().SingleOrDefaultAsync(x =>
        x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId, cancellationToken);
    string[] refreshPaths = [];
    if (refreshConsent is not null)
    {
        try { refreshPaths = JsonSerializer.Deserialize<string[]>(refreshConsent.SelectedPathsJson) ?? []; }
        catch (JsonException) { refreshPaths = []; }
    }
    return Results.Ok(new { documents, indexedFileCount = documents.Count,
        autoRefresh = new { enabled = refreshConsent is not null, allFiles = refreshPaths.Length == 1 && refreshPaths[0] == "*",
            paths = refreshPaths.Where(path => path != "*").ToArray(), lastRefreshedAt = refreshConsent?.LastRefreshedAt } });
}).RequireAuthorization();
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/knowledge/auto-refresh-all", async
    (Guid projectId, Guid requestId, EnableStudioKnowledgeAutoRefreshAll body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirmed) return Results.BadRequest(new { error = "Tüm güvenli kaynak dosyalarını sohbetlerde kullanmak için açık onay gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x =>
        x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    var consent = await db.StudioKnowledgeRefreshConsents.SingleOrDefaultAsync(x =>
        x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId, cancellationToken);
    if (consent is null)
    {
        consent = new StudioKnowledgeRefreshConsent { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = requestId,
            GrantedByUserId = userId, SelectedPathsJson = JsonSerializer.Serialize(new[] { "*" }), GrantedAt = DateTimeOffset.UtcNow,
            LastRefreshedAt = DateTimeOffset.UtcNow };
        db.StudioKnowledgeRefreshConsents.Add(consent);
    }
    else
    {
        consent.GrantedByUserId = userId;
        consent.SelectedPathsJson = JsonSerializer.Serialize(new[] { "*" });
        consent.GrantedAt = DateTimeOffset.UtcNow;
        consent.LastRefreshedAt = DateTimeOffset.UtcNow;
    }
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.knowledge.auto-refresh-all.enabled", Resource = requestId.ToString("D") });
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(new { enabled = true, allFiles = true });
}).RequireAuthorization();
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/knowledge/approved-history", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (!await db.DevelopmentWorkspaceRequests.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken))
        return Results.NotFound();
    var approved = await (from candidate in db.ReleaseCandidateRecords.AsNoTracking()
        join review in db.ReleaseCandidateReviewRecords.AsNoTracking() on new { candidate.TenantId, ReleaseCandidateId = candidate.Id } equals new { review.TenantId, review.ReleaseCandidateId }
        where candidate.TenantId == tenantId && candidate.ProjectId == projectId && review.Decision == "Approved" && review.ReviewedByUserId != candidate.CreatedByUserId
        orderby review.CreatedAt descending
        select new { candidate.Id, candidate.WorkspaceRequestId, candidate.BranchName, candidate.CommitSha, candidate.TestTargetPath, candidate.TestCompletedAt, ApprovedAt = review.CreatedAt })
        .Take(200).ToListAsync(cancellationToken);
    approved = approved.GroupBy(x => x.Id).Select(group => group.OrderByDescending(x => x.ApprovedAt).First()).Take(50).ToList();
    var workspaceIds = approved.Select(x => x.WorkspaceRequestId).Distinct().ToArray();
    var workspaces = await db.DevelopmentWorkspaceRequests.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId && workspaceIds.Contains(x.Id))
        .ToDictionaryAsync(x => x.Id, cancellationToken);
    var developmentRequestIds = workspaces.Values.Where(x => x.DevelopmentRequestId is not null).Select(x => x.DevelopmentRequestId!.Value).Distinct().ToArray();
    var developmentRequests = await db.DevelopmentRequests.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId && developmentRequestIds.Contains(x.Id))
        .ToDictionaryAsync(x => x.Id, cancellationToken);
    var items = approved.Select(candidate =>
    {
        var workspace = workspaces.GetValueOrDefault(candidate.WorkspaceRequestId);
        var developmentRequest = workspace?.DevelopmentRequestId is Guid developmentRequestId ? developmentRequests.GetValueOrDefault(developmentRequestId) : null;
        return new { candidate.Id, candidate.BranchName, candidate.CommitSha, candidate.TestTargetPath, candidate.TestCompletedAt,
            candidate.ApprovedAt, DevelopmentRequestTitle = developmentRequest?.Title };
    });
    return Results.Ok(new { items });
}).RequireAuthorization();
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/knowledge", async (Guid projectId, Guid requestId, IndexStudioKnowledge body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "Kaynak dosyalarını AI Studio bilgi tabanında saklamak için açık onay gerekli." });
    var paths = body.Paths ?? [];
    var historyIds = body.ApprovedHistoryCandidateIds ?? [];
    var sourceCount = paths.Count + historyIds.Count;
    if (paths.Count > 50 || historyIds.Count > 10 || sourceCount == 0 || sourceCount > 50 || paths.Any(path => string.IsNullOrWhiteSpace(path) || path.Length > 500) || body.EnableAutoRefresh && paths.Count == 0)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["sources"] = ["1–50 dosya yolu ve en fazla 10 onaylanmış geçmiş kaydı seçin."] });
    if (paths.Distinct(StringComparer.OrdinalIgnoreCase).Count() != paths.Count || historyIds.Distinct().Count() != historyIds.Count)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = ["Dosya yolları tekrarlanmamalıdır."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    var approvedHistoryRows = new List<(ReleaseCandidateRecord Candidate, ReleaseCandidateReviewRecord Review, DevelopmentWorkspaceRequest Workspace, DevelopmentRequest? DevelopmentRequest)>();
    if (historyIds.Count > 0)
    {
        var candidateReviews = await (from candidate in db.ReleaseCandidateRecords.AsNoTracking()
            join review in db.ReleaseCandidateReviewRecords.AsNoTracking() on new { candidate.TenantId, ReleaseCandidateId = candidate.Id } equals new { review.TenantId, review.ReleaseCandidateId }
            where candidate.TenantId == tenantId && candidate.ProjectId == projectId && historyIds.Contains(candidate.Id)
                && review.Decision == "Approved" && review.ReviewedByUserId != candidate.CreatedByUserId
            orderby review.CreatedAt descending
            select new { Candidate = candidate, Review = review }).ToListAsync(cancellationToken);
        candidateReviews = candidateReviews.GroupBy(x => x.Candidate.Id).Select(group => group.First()).ToList();
        if (candidateReviews.Count != historyIds.Count)
            return Results.Conflict(new { error = "Seçilen geliştirme geçmişi kaydı bu proje için bulunamadı veya bağımsız olarak onaylanmamış." });
        var selectedWorkspaceIds = candidateReviews.Select(x => x.Candidate.WorkspaceRequestId).Distinct().ToArray();
        var selectedWorkspaces = await db.DevelopmentWorkspaceRequests.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && selectedWorkspaceIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, cancellationToken);
        if (selectedWorkspaceIds.Any(id => !selectedWorkspaces.ContainsKey(id)))
            return Results.Conflict(new { error = "Onaylanmış geçmiş kaydının çalışma alanı artık kullanılamıyor." });
        var linkedRequestIds = selectedWorkspaces.Values.Where(x => x.DevelopmentRequestId is not null).Select(x => x.DevelopmentRequestId!.Value).Distinct().ToArray();
        var linkedRequests = await db.DevelopmentRequests.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId && linkedRequestIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, cancellationToken);
        approvedHistoryRows.AddRange(candidateReviews.Select(row =>
        {
            var workspace = selectedWorkspaces[row.Candidate.WorkspaceRequestId];
            var developmentRequest = workspace.DevelopmentRequestId is Guid linkedRequestId ? linkedRequests.GetValueOrDefault(linkedRequestId) : null;
            return (row.Candidate, row.Review, workspace, developmentRequest);
        }));
    }
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (paths.Any(path => !StudioKnowledgePathRules.IsSafeKnowledgePath(path)))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = ["Seçimde desteklenmeyen veya hassas dosya yolu var."] });
    using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
    var indexed = new List<StudioKnowledgeDocument>(); var totalBytes = 0;
    foreach (var path in paths)
    {
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/file-content?path={Uri.EscapeDataString(path)}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read-file"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = [$"Dosya bulunamadı: {path}"] });
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner seçilen dosyayı sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var source = await response.Content.ReadFromJsonAsync<RunnerFileContent>(cancellationToken: cancellationToken);
        if (source is null || source.SizeBytes > 128 * 1024) return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = [$"Dosya 128 KiB sınırını aşıyor veya okunamadı: {path}"] });
        totalBytes += source.SizeBytes;
        if (totalBytes > 512 * 1024) return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = ["Toplam indeks boyutu 512 KiB sınırını aşıyor."] });
        if (StudioApprovedHistoryKnowledge.ContainsPotentialSecret(source.Content))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = [$"Olası anahtar içeren dosya indekslenmedi: {path}"] });
        var sha = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(source.Content))).ToLowerInvariant();
        var latestSha = await db.StudioKnowledgeDocuments.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Path == source.Path)
            .OrderByDescending(x => x.IndexedAt).ThenByDescending(x => x.Id).Select(x => x.ContentSha256).FirstOrDefaultAsync(cancellationToken);
        if (!string.Equals(latestSha, sha, StringComparison.OrdinalIgnoreCase)) indexed.Add(new StudioKnowledgeDocument { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = requestId, IndexedByUserId = userId,
            Path = source.Path, ContentSha256 = sha, CommitSha = "working-tree", Content = source.Content });
    }
    var indexedHistory = 0;
    foreach (var (candidate, review, workspace, developmentRequest) in approvedHistoryRows)
    {
        var path = StudioApprovedHistoryKnowledge.Path(candidate.Id);
        var content = StudioApprovedHistoryKnowledge.Build(new ApprovedDevelopmentHistory(candidate.Id, candidate.BranchName,
            candidate.CommitSha, candidate.TestTargetPath, candidate.TestCompletedAt, review.CreatedAt,
            developmentRequest?.Title, developmentRequest?.Description, review.Note));
        var sizeBytes = Encoding.UTF8.GetByteCount(content);
        if (sizeBytes > 64 * 1024 || (totalBytes += sizeBytes) > 512 * 1024)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["approvedHistoryCandidateIds"] = ["Onaylanmış geçmiş içeriği dosya başına 64 KiB ve toplamda 512 KiB sınırını aşamaz."] });
        if (StudioApprovedHistoryKnowledge.ContainsPotentialSecret(content))
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["approvedHistoryCandidateIds"] = ["Olası anahtar içeren onay geçmişi indekslenmedi."] });
        var sha = StudioApprovedHistoryKnowledge.Sha256(content);
        var latestSha = await db.StudioKnowledgeDocuments.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Path == path)
            .OrderByDescending(x => x.IndexedAt).ThenByDescending(x => x.Id).Select(x => x.ContentSha256).FirstOrDefaultAsync(cancellationToken);
        if (!string.Equals(latestSha, sha, StringComparison.OrdinalIgnoreCase))
        {
            indexed.Add(new StudioKnowledgeDocument { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = requestId,
                IndexedByUserId = userId, Path = path, ContentSha256 = sha, CommitSha = candidate.CommitSha, Content = content });
            indexedHistory++;
        }
    }
    var semanticDocuments = 0;
    if (indexed.Count > 0)
    {
        var chunkSets = indexed.Select(document => StudioKnowledgeEmbeddings.Chunk(document.Content)).ToArray();
        var allChunks = chunkSets.SelectMany(chunks => chunks).ToArray();
        var allVectors = new List<float[]>(allChunks.Length);
        string? embeddingModel = null;
        try
        {
            for (var offset = 0; offset < allChunks.Length; offset += 64)
            {
                var batch = await aiProvider.CreateStudioEmbeddingsAsync(allChunks.Skip(offset).Take(64).Select(chunk => chunk.Text).ToArray(), cancellationToken);
                if (batch is null) { allVectors.Clear(); break; }
                if (embeddingModel is not null && !string.Equals(embeddingModel, batch.Model, StringComparison.Ordinal))
                    throw new AIProviderResponseException("Embedding model changed during indexing.");
                embeddingModel = batch.Model;
                allVectors.AddRange(batch.Vectors);
            }
            if (allVectors.Count == allChunks.Length && embeddingModel is not null)
            {
                var vectorOffset = 0;
                for (var i = 0; i < indexed.Count; i++)
                {
                    var count = chunkSets[i].Count;
                    indexed[i].EmbeddingModel = embeddingModel;
                    indexed[i].EmbeddingJson = StudioKnowledgeEmbeddings.SerializeVectors(chunkSets[i], allVectors.Skip(vectorOffset).Take(count).ToArray());
                    vectorOffset += count;
                }
                semanticDocuments = indexed.Count;
            }
        }
        catch (AIProviderNotConfiguredException)
        {
            // Keep the consented source index usable with keyword retrieval when embeddings are not configured.
        }
        catch (AIProviderRateLimitException) { return Results.Problem("Embedding sağlayıcısı istek sınırına ulaştı. Yeniden deneyin.", statusCode: StatusCodes.Status429TooManyRequests); }
        catch (AIProviderResponseException) { return Results.Problem("Embedding sağlayıcısından geçerli bir yanıt alınamadı.", statusCode: StatusCodes.Status502BadGateway); }
        catch (HttpRequestException) { return Results.Problem("Embedding sağlayıcısına bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Kaynak dosyaların embedding işlemi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
        db.StudioKnowledgeDocuments.AddRange(indexed);
    }
    if (body.EnableAutoRefresh)
    {
        var consent = await db.StudioKnowledgeRefreshConsents.SingleOrDefaultAsync(x =>
            x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId, cancellationToken);
        if (consent is null)
        {
            consent = new StudioKnowledgeRefreshConsent { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = requestId,
                GrantedByUserId = userId, SelectedPathsJson = JsonSerializer.Serialize(paths), GrantedAt = DateTimeOffset.UtcNow, LastRefreshedAt = DateTimeOffset.UtcNow };
            db.StudioKnowledgeRefreshConsents.Add(consent);
        }
        else
        {
            consent.GrantedByUserId = userId; consent.SelectedPathsJson = JsonSerializer.Serialize(paths);
            consent.GrantedAt = DateTimeOffset.UtcNow; consent.LastRefreshedAt = DateTimeOffset.UtcNow;
        }
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.knowledge.auto-refresh.enabled", Resource = $"{requestId:D}:paths={paths.Count}" });
    }
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.knowledge.indexed", Resource = $"{requestId:D}:{indexed.Count}:history={indexedHistory}:semantic={semanticDocuments}" });
    await db.SaveChangesAsync(cancellationToken);
    return Results.Ok(new { indexed = indexed.Count, indexedHistory, semanticIndexed = semanticDocuments, retrievalMode = semanticDocuments == indexed.Count && indexed.Count > 0 ? "semantic" : "keyword", skippedUnchanged = paths.Count + historyIds.Count - indexed.Count, totalBytes, sourceVersion = "working-tree-and-approved-history", baseCommitSha = request.CommitSha });
}).RequireAuthorization().RequireRateLimiting("ai-chat");
app.MapDelete("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/knowledge/auto-refresh", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var consent = await db.StudioKnowledgeRefreshConsents.SingleOrDefaultAsync(x =>
        x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId, cancellationToken);
    if (consent is null) return Results.NoContent();
    db.StudioKnowledgeRefreshConsents.Remove(consent);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.knowledge.auto-refresh.revoked", Resource = requestId.ToString("D") });
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireAuthorization();
app.MapDelete("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/knowledge/{documentId:guid}", async (Guid projectId, Guid requestId, Guid documentId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var document = await db.StudioKnowledgeDocuments.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == documentId, cancellationToken);
    if (document is null) return Results.NotFound();
    var pathSnapshots = await db.StudioKnowledgeDocuments.Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Path == document.Path).ToListAsync(cancellationToken);
    db.StudioKnowledgeDocuments.RemoveRange(pathSnapshots);
    var refreshConsent = await db.StudioKnowledgeRefreshConsents.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId, cancellationToken);
    if (refreshConsent is not null)
    {
        string[] refreshPaths;
        try { refreshPaths = JsonSerializer.Deserialize<string[]>(refreshConsent.SelectedPathsJson) ?? []; }
        catch (JsonException) { refreshPaths = []; }
        var remainingPaths = refreshPaths.Where(path => !string.Equals(path, document.Path, StringComparison.Ordinal)).ToArray();
        if (remainingPaths.Length == 0) db.StudioKnowledgeRefreshConsents.Remove(refreshConsent);
        else refreshConsent.SelectedPathsJson = JsonSerializer.Serialize(remainingPaths);
    }
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.knowledge.document.deleted", Resource = $"{document.Id:D}:{pathSnapshots.Count}:path={document.Path}" });
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireAuthorization();

app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/conversations", async (Guid projectId, Guid requestId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    var conversations = db.StudioConversations.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId);
    var canManage = CanManageProject(user, project.AccessGrants, userId);
    if (!canManage) conversations = conversations.Where(x => x.CreatedByUserId == userId);
    var rows = await conversations.OrderByDescending(x => x.UpdatedAt).Take(50)
        .Select(x => new StudioConversationView(x.Id, x.Title, x.WorkspaceRequestId, x.CreatedAt, x.UpdatedAt, x.CreatedByUserId, canManage || x.CreatedByUserId == userId)).ToListAsync(cancellationToken);
    return Results.Ok(rows);
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/conversations", async (Guid projectId, Guid requestId, CreateStudioConversation body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Önce izole çalışma dalı oluşturulmalı." });
    var title = string.IsNullOrWhiteSpace(body.Title) ? $"AI Chat · {DateTimeOffset.UtcNow:dd.MM.yyyy HH:mm}" : body.Title.Trim();
    if (title.Length > 180) return Results.ValidationProblem(new Dictionary<string, string[]> { ["title"] = ["Başlık en fazla 180 karakter olabilir."] });
    var conversation = new StudioConversation { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = requestId,
        CreatedByUserId = userId, Title = title };
    db.StudioConversations.Add(conversation);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.created", Resource = conversation.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/studio/projects/{projectId}/workspace-requests/{requestId}/conversations/{conversation.Id}",
        new StudioConversationView(conversation.Id, conversation.Title, conversation.WorkspaceRequestId, conversation.CreatedAt, conversation.UpdatedAt, conversation.CreatedByUserId, true));
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapDelete("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/conversations/{conversationId:guid}", async (Guid projectId, Guid requestId, Guid conversationId, [FromBody] DeleteStudioConversation body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirm) return Results.ValidationProblem(new Dictionary<string, string[]> { ["confirm"] = ["Sohbeti silmek için açık onay gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var conversation = await db.StudioConversations.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId &&
        x.WorkspaceRequestId == requestId && x.Id == conversationId, cancellationToken);
    if (conversation is null) return Results.NotFound();
    if (conversation.CreatedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.deleted", Resource = conversation.Id.ToString() });
    db.StudioConversations.Remove(conversation);
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/conversations/{conversationId:guid}/messages", async (Guid projectId, Guid requestId, Guid conversationId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    var conversation = await db.StudioConversations.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == conversationId, cancellationToken);
    if (conversation is null) return Results.NotFound();
    if (conversation.CreatedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var messages = await db.StudioConversationMessages.AsNoTracking().Where(x => x.TenantId == tenantId && x.ConversationId == conversationId)
        .OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id).Take(100).ToListAsync(cancellationToken);
    var result = messages.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).Select(x => new StudioConversationMessageView(x.Id, x.Role, x.Content, x.CreatedAt)).ToList();
    return Results.Ok(result);
}).RequireAuthorization().RequireRateLimiting("workspace-read");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/conversations/{conversationId:guid}/code-changes", async (Guid projectId, Guid requestId, Guid conversationId, CreateStudioChatCodeChange body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var requestText = body.Request?.Trim();
    if (string.IsNullOrWhiteSpace(requestText) || requestText.Length > 2000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["Değişiklik isteği gerekli ve en fazla 2000 karakter olabilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken))
        return Results.Conflict(new { code = "license.source_code_required", error = "Kaynak kodu düzenleme için etkin Orta veya Büyük firma lisansı gereklidir." });
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Önce izole çalışma dalı oluşturulmalı." });
    var conversation = await db.StudioConversations
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == conversationId, cancellationToken);
    if (conversation is null) return Results.NotFound();
    if (conversation.CreatedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();

    var savedConsent = await db.StudioKnowledgeRefreshConsents.AsNoTracking().Where(x =>
        x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
        .Select(x => x.SelectedPathsJson).SingleOrDefaultAsync(cancellationToken);
    var hasPersistentAllFilesConsent = false;
    if (savedConsent is not null)
    {
        try { hasPersistentAllFilesConsent = JsonSerializer.Deserialize<string[]>(savedConsent) is { Length: 1 } paths && paths[0] == "*"; }
        catch (JsonException) { }
    }
    if (!body.AISharingConfirmed)
        return Results.BadRequest(new { error = "AI paylaşımı için açık kullanıcı onayı gerekli." });
    if (!body.SourceSharingConfirmed && !hasPersistentAllFilesConsent)
        return Results.BadRequest(new { error = "Kaynak dosyalarını AI Developer'a göndermek için bu işlemde açık onay veya kalıcı proje erişim izni gerekli." });
    if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"]))
        return Results.Problem("AI Developer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);

    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        var stopWords = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        { "için", "olan", "olarak", "değiştir", "değiştirme", "sayfasının", "menüsünün", "lütfen", "bunu", "şunu", "nasıl", "nedir", "hangi", "bir", "the", "with", "from", "that", "this", "please", "change", "update", "rename", "make" };
        var requestTokens = System.Text.RegularExpressions.Regex.Matches(requestText, "[\\p{L}\\p{N}_-]{4,}")
            .Select(match => match.Value).Where(term => !stopWords.Contains(term)).ToArray();
        var searchTerms = requestTokens.Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderByDescending(term => term.Length).Take(6).ToArray();
        if (searchTerms.Length == 0) return Results.BadRequest(new { error = "Kaynak kodda arama yapacak anlamlı terim bulunamadı. İstek metnine ekran, menü veya alan adını ekleyin." });

        var phraseQueries = Enumerable.Range(0, Math.Max(0, requestTokens.Length - 1))
            .Select(index => $"{requestTokens[index]} {requestTokens[index + 1]}")
            .Where(phrase => phrase.Length <= 120).Distinct(StringComparer.OrdinalIgnoreCase).Take(4);
        var searchQueries = phraseQueries.Concat(searchTerms).Distinct(StringComparer.OrdinalIgnoreCase).Take(10).ToArray();
        var candidateScores = new Dictionary<string, int>(StringComparer.Ordinal);
        var foundMatches = new List<RunnerWorkspaceSearchMatch>();
        foreach (var term in searchQueries)
        {
            using var searchMessage = new HttpRequestMessage(HttpMethod.Get,
                $"/internal/workspaces/{request.Id:D}/search?query={Uri.EscapeDataString(term)}");
            searchMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",
                CreateRunnerToken(configuration, request.Id, "workspace.search"));
            using var searchResponse = await client.SendAsync(searchMessage, cancellationToken);
            if (!searchResponse.IsSuccessStatusCode) continue;
            var result = await searchResponse.Content.ReadFromJsonAsync<RunnerWorkspaceSearchResult>(cancellationToken: cancellationToken);
            if (result is null) continue;
            foreach (var match in result.Matches.Where(match => CodeSourcePolicy.IsEligibleFilePath(match.Path)))
            {
                candidateScores[match.Path] = candidateScores.GetValueOrDefault(match.Path) + 1;
                foundMatches.Add(match);
            }
        }
        var candidatePaths = candidateScores.OrderByDescending(item => item.Value).ThenBy(item => item.Key, StringComparer.Ordinal)
            .Take(5).Select(item => item.Key).ToHashSet(StringComparer.Ordinal);
        var contexts = foundMatches.Where(match => candidatePaths.Contains(match.Path))
            .DistinctBy(match => (match.Path, match.Line)).Take(12)
            .Select(match => new StudioCodeContext(match.Path, match.Line, match.Excerpt)).ToArray();
        if (contexts.Length == 0)
            return Results.Conflict(new { error = "Bu isteği karşılayacak güvenli kaynak eşleşmesi bulunamadı. Ekran, menü veya alan adını isteğe ekleyin." });

        foreach (var path in candidatePaths)
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId,
                Action = "studio.chat.code-change.source-shared", Resource = WorkspaceAuditResource(request.Id, path) });
        await db.SaveChangesAsync(cancellationToken);

        var suggestion = await aiProvider.CreateStudioCodePatchSuggestionAsync(requestText, project.Name,
            request.WorkspaceBranchName, contexts, cancellationToken);
        if (suggestion.Patches.Count is 0 or > 20 || suggestion.Patches.Any(patch => !candidatePaths.Contains(patch.Path)))
            return Results.Conflict(new { error = "AI ilgili kaynaklarda güvenilir ve tekil bir değişiklik noktası bulamadı. Dosya gezgininde hedef dosyayı seçip yeni öneri oluşturun." });
        var patchGroups = suggestion.Patches.GroupBy(patch => patch.Path, StringComparer.Ordinal).OrderBy(group => group.Key, StringComparer.Ordinal).ToArray();
        var preview = new List<StudioChatCodeChangeFilePreview>(patchGroups.Length);
        foreach (var group in patchGroups)
        {
            using var hashMessage = new HttpRequestMessage(HttpMethod.Get,
                $"/internal/workspaces/{request.Id:D}/file-hash?path={Uri.EscapeDataString(group.Key)}");
            hashMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",
                CreateRunnerToken(configuration, request.Id, "workspace.read-file-hash"));
            using var hashResponse = await client.SendAsync(hashMessage, cancellationToken);
            if (hashResponse.StatusCode == HttpStatusCode.RequestEntityTooLarge)
                return Results.Conflict(new { error = $"{group.Key} güvenli yama sınırını aşıyor (2 MiB)." });
            if (!hashResponse.IsSuccessStatusCode) continue;
            var fileHash = await hashResponse.Content.ReadFromJsonAsync<RunnerFileHash>(cancellationToken: cancellationToken);
            if (fileHash is null || !string.Equals(fileHash.Path, group.Key, StringComparison.Ordinal) || !IsSha256(fileHash.Sha256)) continue;
            preview.Add(new StudioChatCodeChangeFilePreview(group.Key, fileHash.Sha256,
                group.Select(patch => new StudioCodePatchPreview(patch.FindText, patch.ReplaceText, patch.Notes)).ToArray()));
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId,
                Action = "studio.chat.code-change.proposed", Resource = WorkspaceAuditResource(request.Id, group.Key) });
        }
        if (preview.Count == 0)
            return Results.Conflict(new { error = "Taslak dosyaları çalışma alanında doğrulanamadı. Dosyaları yenileyip yeniden deneyin." });
        await db.SaveChangesAsync(cancellationToken);
        var userMessage = new StudioConversationMessage { TenantId = tenantId, ConversationId = conversationId, Role = "user", Content = requestText };
        var assistantMessage = new StudioConversationMessage
        {
            TenantId = tenantId,
            ConversationId = conversationId,
            Role = "assistant",
            Content = $"{suggestion.Summary} {preview.Count} dosya için inceleme taslağı hazırlandı; hiçbir dosya henüz değiştirilmedi."
        };
        db.StudioConversationMessages.AddRange(userMessage, assistantMessage);
        conversation.UpdatedAt = DateTimeOffset.UtcNow;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId,
            Action = "studio.chat.code-change.completed", Resource = conversationId.ToString("D") });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new StudioChatCodeChangePreview(suggestion.Summary, preview, suggestion.Risks,
            new StudioConversationMessageView(userMessage.Id, userMessage.Role, userMessage.Content, userMessage.CreatedAt),
            new StudioConversationMessageView(assistantMessage.Id, assistantMessage.Role, assistantMessage.Content, assistantMessage.CreatedAt)));
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI Developer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderRateLimitException) { return Results.Problem("AI sağlayıcısının kotası veya istek limiti dolmuş. OpenAI faturalandırma bakiyesini ve kullanım limitini kontrol edin.", statusCode: StatusCodes.Status429TooManyRequests); }
    catch (AIProviderResponseException) { return Results.Problem("AI Developer geçerli bir kod değişikliği taslağı döndürmedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("AI sağlayıcısına veya Workspace Runner'a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Kod değişikliği taslağı zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (JsonException) { return Results.Problem("AI Developer geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("ai-developer");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/apply-code-patches", async (Guid projectId, Guid requestId, ApplyStudioCodePatches body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken))
        return Results.Conflict(new { code = "license.source_code_required", error = "Kaynak kodu düzenleme için etkin Orta veya Büyük firma lisansı gereklidir." });
    if (!body.ApprovalConfirmed || !CodeSourcePolicy.IsEligibleFilePath(body.FilePath) || !IsSha256(body.ExpectedSha256) ||
        body.Patches is null || body.Patches.Count is 0 or > 20 || body.Patches.Any(patch => string.IsNullOrEmpty(patch.FindText) ||
            patch.ReplaceText is null || patch.FindText == patch.ReplaceText || patch.FindText.Length > 8 * 1024 || patch.ReplaceText.Length > 8 * 1024))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["approval"] = ["Açık onay, güvenli dosya özeti ve 1–20 geçerli literal yama gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(configuration["WorkspaceRunner:BaseUrl"]) ||
        !Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.code-change.approved",
        Resource = WorkspaceAuditResource(request.Id, body.FilePath!) });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/apply-patches")
        {
            Content = System.Net.Http.Json.JsonContent.Create(new RunnerApplyCodePatchesRequest(Guid.NewGuid(), body.FilePath,
                body.ExpectedSha256, body.Patches.Select(patch => new RunnerCodePatch(patch.FindText, patch.ReplaceText)).ToArray(), true))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",
            CreateRunnerToken(configuration, request.Id, "workspace.apply-patches"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Conflict)
            return Results.Conflict(new { error = "Dosya değişmiş veya yama hedefi tekil bulunamadı. Güncel dosya için yeni taslak oluşturun." });
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Çalışma alanı veya dosya bulunamadı." });
        if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (response.StatusCode == HttpStatusCode.UnsupportedMediaType) return Results.StatusCode(StatusCodes.Status415UnsupportedMediaType);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner kod yamasını uygulayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var applied = await response.Content.ReadFromJsonAsync<RunnerFilePatchApplyResponse>(cancellationToken: cancellationToken);
        if (applied is null) return Results.Problem("Workspace Runner geçersiz yama yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.code-change.applied",
            Resource = WorkspaceAuditResource(request.Id, applied.Path) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new AppliedCodeSuggestion(applied.ChangeId, applied.Path, applied.Sha256, applied.AppliedAt));
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Yama uygulama isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/conversations/{conversationId:guid}/messages", async (Guid projectId, Guid requestId, Guid conversationId, SendStudioChatMessage body, ClaimsPrincipal user, AIStudioDbContext db, IAIModelProvider aiProvider, IHttpClientFactory clients, IConfiguration configuration, HttpContext httpContext, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "AI paylaşımı için açık kullanıcı onayı gerekli." });
    var content = body.Content?.Trim();
    if (string.IsNullOrWhiteSpace(content) || content.Length > 4000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["content"] = ["Mesaj gerekli ve en fazla 4000 karakter olabilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Önce izole çalışma dalı oluşturulmalı." });
    var conversation = await db.StudioConversations.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId && x.Id == conversationId, cancellationToken);
    if (conversation is null) return Results.NotFound();
    if (conversation.CreatedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var persistentConsent = await db.StudioKnowledgeRefreshConsents.AsNoTracking().Where(x =>
        x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
        .Select(x => x.SelectedPathsJson).SingleOrDefaultAsync(cancellationToken);
    var persistentAllFilesConsent = false;
    if (persistentConsent is not null)
    {
        try { persistentAllFilesConsent = JsonSerializer.Deserialize<string[]>(persistentConsent) is { Length: 1 } paths && paths[0] == "*"; }
        catch (JsonException) { }
    }
    var includeKnowledge = body.IncludeKnowledgeBase || persistentAllFilesConsent;
    if (includeKnowledge && !body.AISharingConfirmed)
        return Results.BadRequest(new { error = "İndekslenmiş kaynak kodunu bu mesajla AI sağlayıcısına paylaşmak için ayrıca onay gerekli." });
    string? knowledgeContext = null;
    if (includeKnowledge && !persistentAllFilesConsent)
    {
        var refreshed = await StudioKnowledgeAutoRefresher.RefreshAsync(tenantId, projectId, requestId, userId, db, clients, aiProvider, configuration, CreateRunnerToken, cancellationToken);
        if (!refreshed.Success) return Results.Problem(refreshed.Error, statusCode: refreshed.StatusCode);
        var knowledgeSnapshots = await db.StudioKnowledgeDocuments.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.ProjectId == projectId && x.WorkspaceRequestId == requestId)
            .OrderByDescending(x => x.IndexedAt).ThenByDescending(x => x.Id)
            .Take(1000).ToListAsync(cancellationToken);
        var documents = knowledgeSnapshots
            .GroupBy(x => x.Path, StringComparer.Ordinal)
            .Select(group => group.First())
            .Where(x => x.Content.Length > 0)
            .Take(50).ToList();
        var terms = content.Split(new[] { ' ', '\t', '\r', '\n', '.', ',', ':', ';', '(', ')', '{', '}', '[', ']', '"', '\'' }, StringSplitOptions.RemoveEmptyEntries)
            .Where(term => term.Length >= 3).Select(term => term.ToLowerInvariant()).Distinct().Take(12).ToArray();
        var matches = new List<(StudioKnowledgeDocument Document, double Score, IReadOnlyList<(int Number, string Line)> Lines)>();
        try
        {
            var queryBatch = await aiProvider.CreateStudioEmbeddingsAsync([content[..Math.Min(content.Length, StudioKnowledgeEmbeddings.ChunkCharacterLimit)]], cancellationToken);
            if (queryBatch is not null)
            {
                foreach (var document in documents.Where(x => string.Equals(x.EmbeddingModel, queryBatch.Model, StringComparison.Ordinal) && !string.IsNullOrWhiteSpace(x.EmbeddingJson)))
                {
                    var vectors = StudioKnowledgeEmbeddings.DeserializeVectors(document.EmbeddingJson);
                    var ranked = StudioKnowledgeEmbeddings.Rank(document.Content, vectors, queryBatch.Vectors[0]);
                    if (ranked.Count > 0)
                        matches.Add((document, ranked[0].Score, ranked.Select(item => (item.StartLine, item.Text)).ToArray()));
                }
            }
        }
        catch (Exception error) when ((error is AIProviderNotConfiguredException or AIProviderRateLimitException or AIProviderResponseException or HttpRequestException or TaskCanceledException) &&
            !cancellationToken.IsCancellationRequested)
        {
            // A transient embedding outage does not disable the bounded keyword fallback.
        }
        if (matches.Count == 0)
            matches.AddRange(documents.Select(document =>
            {
                var lines = document.Content.Split('\n');
                var scored = lines.Select((line, index) => new { Line = line, Number = index + 1, Score = terms.Count(term => line.Contains(term, StringComparison.OrdinalIgnoreCase)) })
                    .Where(item => item.Score > 0).OrderByDescending(item => item.Score).Take(3).OrderBy(item => item.Number).ToArray();
                return (Document: document, Score: (double)scored.Sum(item => item.Score), Lines: (IReadOnlyList<(int Number, string Line)>)scored.Select(item => (item.Number, item.Line)).ToArray());
            })
            .Where(item => item.Score > 0));
        var selectedMatches = matches.OrderByDescending(item => item.Score).Take(5).ToArray();
        if (selectedMatches.Length > 0)
        {
            var excerpts = selectedMatches.Select(match => $"[{match.Document.Path} — {match.Document.CommitSha}; SHA256 {match.Document.ContentSha256}]\n" +
                string.Join("\n", match.Lines.Select(line => $"L{line.Number}: {line.Line[..Math.Min(line.Line.Length, 700)]}"))).ToArray();
            var bounded = new StringBuilder();
            foreach (var excerpt in excerpts)
            {
                var remaining = 10000 - bounded.Length;
                if (remaining <= 0) break;
                if (bounded.Length > 0) bounded.Append("\n\n");
                bounded.Append(excerpt.AsSpan(0, Math.Min(excerpt.Length, remaining)));
            }
            knowledgeContext = bounded.ToString();
        }
    }
    if (persistentAllFilesConsent)
    {
        var stopWords = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        { "için", "olan", "olarak", "değiştir", "değiştirme", "sayfasının", "menüsünün", "lütfen", "bunu", "şunu", "nasıl", "nedir", "hangi", "bir", "the", "with", "from", "that", "this" };
        var searchTerms = System.Text.RegularExpressions.Regex.Matches(content, "[\\p{L}\\p{N}_-]{4,}")
            .Select(match => match.Value).Where(term => !stopWords.Contains(term)).Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderByDescending(term => term.Length).Take(3).ToArray();
        var sourceMatches = new List<RunnerWorkspaceSearchMatch>();
        if (Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var sourceRunnerUri) && sourceRunnerUri.Scheme == Uri.UriSchemeHttp)
        {
            using var sourceClient = clients.CreateClient("workspace-runner");
            sourceClient.BaseAddress = sourceRunnerUri;
            foreach (var term in searchTerms)
            {
                using var searchMessage = new HttpRequestMessage(HttpMethod.Get,
                    $"/internal/workspaces/{request.Id:D}/search?query={Uri.EscapeDataString(term)}");
                searchMessage.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",
                    CreateRunnerToken(configuration, request.Id, "workspace.search"));
                using var searchResponse = await sourceClient.SendAsync(searchMessage, cancellationToken);
                if (!searchResponse.IsSuccessStatusCode) continue;
                var result = await searchResponse.Content.ReadFromJsonAsync<RunnerWorkspaceSearchResult>(cancellationToken: cancellationToken);
                if (result is not null) sourceMatches.AddRange(result.Matches);
            }
        }
        var safeMatches = sourceMatches
            .Where(match => StudioKnowledgePathRules.IsSafeKnowledgePath(match.Path) &&
                !StudioApprovedHistoryKnowledge.ContainsPotentialSecret(match.Excerpt))
            .GroupBy(match => $"{match.Path}:{match.Line}", StringComparer.Ordinal)
            .Select(group => group.First()).Take(12).ToArray();
        if (safeMatches.Length > 0)
        {
            var bounded = new StringBuilder();
            foreach (var match in safeMatches)
            {
                var excerpt = $"[{match.Path}:L{match.Line}]\n{match.Excerpt}";
                var remaining = 10000 - bounded.Length;
                if (remaining <= 0) break;
                if (bounded.Length > 0) bounded.Append("\n\n");
                bounded.Append(excerpt.AsSpan(0, Math.Min(excerpt.Length, remaining)));
            }
            knowledgeContext = bounded.ToString();
        }
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.source-context-requested",
            Resource = $"{request.Id:D}:terms={searchTerms.Length}:matches={safeMatches.Length}" });
    }
    var previous = await db.StudioConversationMessages.AsNoTracking().Where(x => x.TenantId == tenantId && x.ConversationId == conversationId)
        .OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id).Take(11).ToListAsync(cancellationToken);
    var history = previous.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id)
        .Select(x => new StudioChatTurn(x.Role, x.Content)).Append(new StudioChatTurn("user", content)).ToList();
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.message.requested", Resource = conversation.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    httpContext.Response.Headers.CacheControl = "no-cache";
    httpContext.Response.Headers["X-Accel-Buffering"] = "no";
    return Results.Stream(async stream =>
    {
        var eventOptions = new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web);
        async Task WriteEventAsync(object value)
        {
            var bytes = Encoding.UTF8.GetBytes($"data: {System.Text.Json.JsonSerializer.Serialize(value, eventOptions)}\n\n");
            await stream.WriteAsync(bytes, cancellationToken);
            await stream.FlushAsync(cancellationToken);
        }
        try
        {
            var reply = await aiProvider.ReplyToStudioChatAsync(project.Name, request.WorkspaceBranchName, history, cancellationToken,
                async delta => await WriteEventAsync(new { type = "delta", content = delta }), knowledgeContext);
            var userMessage = new StudioConversationMessage { TenantId = tenantId, ConversationId = conversationId, Role = "user", Content = content };
            var assistantMessage = new StudioConversationMessage { TenantId = tenantId, ConversationId = conversationId, Role = "assistant", Content = reply };
            db.StudioConversationMessages.AddRange(userMessage, assistantMessage);
            conversation.UpdatedAt = DateTimeOffset.UtcNow;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.message.completed", Resource = conversation.Id.ToString() });
            await db.SaveChangesAsync(cancellationToken);
            await WriteEventAsync(new { type = "complete", userMessage = new { userMessage.Id, userMessage.Role, userMessage.Content, userMessage.CreatedAt }, assistantMessage = new { assistantMessage.Id, assistantMessage.Role, assistantMessage.Content, assistantMessage.CreatedAt } });
        }
        catch (AIProviderNotConfiguredException)
        {
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.message.unavailable", Resource = conversation.Id.ToString() });
            await db.SaveChangesAsync(cancellationToken);
            await WriteEventAsync(new { type = "error", message = "AI sağlayıcısı yapılandırılmadı." });
        }
        catch (AIProviderRateLimitException)
        {
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.message.failed", Resource = conversation.Id.ToString() });
            await db.SaveChangesAsync(cancellationToken);
            await WriteEventAsync(new { type = "error", message = "Yapay zeka sağlayıcısı istek sınırına ulaştı. Biraz sonra yeniden deneyin." });
        }
        catch (AIProviderResponseException)
        {
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.message.failed", Resource = conversation.Id.ToString() });
            await db.SaveChangesAsync(cancellationToken);
            await WriteEventAsync(new { type = "error", message = "AI sohbet yanıtı alınamadı. Sağlayıcı/model ayarlarını kontrol edin." });
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.chat.message.failed", Resource = conversation.Id.ToString() });
            await db.SaveChangesAsync(cancellationToken);
            await WriteEventAsync(new { type = "error", message = "AI sağlayıcısı zamanında yanıt vermedi. Modelin erişilebilirliğini kontrol edin." });
        }
    }, "text/event-stream");
}).RequireAuthorization().RequireRateLimiting("ai-chat");
app.MapGet("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/changes/{changeId:guid}", async (Guid projectId, Guid requestId, Guid changeId, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Diff yalnızca hazır çalışma alanlarında görüntülenebilir." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/changes/{changeId:D}");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.changes.read"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Değişiklik kaydı bulunamadı." });
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner diff sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var diff = await response.Content.ReadFromJsonAsync<RunnerWorkspaceChangeDiff>(cancellationToken: cancellationToken);
        if (diff is null) return Results.Problem("Runner geçersiz diff döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.workspace.change.diff.viewed", Resource = WorkspaceAuditResource(request.Id, diff.Path) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(diff);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Diff isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization();
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/changes/{changeId:guid}/restore", async (Guid projectId, Guid requestId, Guid changeId, RestoreCodeChange body, ClaimsPrincipal user, AIStudioDbContext db, PlatformDbContext platformDb, IHttpClientFactory clients, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!await HasSourceCodeLicenseAsync(platformDb, tenantId, cancellationToken)) return Results.Conflict(new { code = "license.source_code_required", error = "Kaynak kodu düzenleme için etkin Orta veya Büyük firma lisansı gereklidir." });
    if (!body.ApprovalConfirmed || !IsSha256(body.ExpectedSha256))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["approval"] = ["Açık onay ve geçerli dosya özeti gerekli."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Değişiklik yalnızca hazır çalışma alanında geri alınabilir." });
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.ai-developer.change.restore-approved", Resource = $"{request.Id:D}:{changeId:D}" });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        using var client = clients.CreateClient("workspace-runner"); client.BaseAddress = runnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Post, $"/internal/workspaces/{request.Id:D}/changes/{changeId:D}/restore")
        {
            Content = System.Net.Http.Json.JsonContent.Create(new RunnerRestoreFileRequest(body.ExpectedSha256, true))
        };
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.restore-file"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Conflict) return Results.Conflict(new { error = "Dosya değişmiş veya bu kayıt daha önce geri alınmış." });
        if (response.StatusCode == HttpStatusCode.NotFound) return Results.NotFound(new { error = "Değişiklik kaydı bulunamadı." });
        if (response.StatusCode == HttpStatusCode.RequestEntityTooLarge) return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
        if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner değişikliği geri alamadı.", statusCode: StatusCodes.Status502BadGateway);
        var restored = await response.Content.ReadFromJsonAsync<RunnerRestoreFileResponse>(cancellationToken: cancellationToken);
        if (restored is null) return Results.Problem("Runner geçersiz geri alma yanıtı döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.ai-developer.change.restored", Resource = WorkspaceAuditResource(request.Id, restored.Path) });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(restored);
    }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner bağlantısı kurulamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Geri alma isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/database-engineering-plan", async (Guid projectId, Guid requestId, CreateDatabaseEngineeringPlan body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.AISharingConfirmed) return Results.BadRequest(new { error = "Seçilen veritabanı şema dosyalarını AI Database Engineer'a göndermek için açık onay gerekli." });
    var requestText = body.Request?.Trim();
    var paths = body.Paths ?? [];
    if (string.IsNullOrWhiteSpace(requestText) || requestText.Length > 2000 || paths.Count is < 1 or > 10 ||
        paths.Distinct(StringComparer.OrdinalIgnoreCase).Count() != paths.Count)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["İstek 1–2000 karakter, farklı ve açıkça seçilmiş 1–10 şema dosyası olmalıdır."] });
    if (paths.Any(path => !StudioDatabaseEngineeringRules.IsSupportedSchemaPath(path)))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = ["Yalnızca güvenli SQL, ORM modeli, uygulama modeli veya proje şema dosyaları seçilebilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId && x.Status == "Ready", cancellationToken);
    if (request is null) return Results.NotFound();
    if (string.IsNullOrWhiteSpace(request.WorkspaceBranchName)) return Results.Conflict(new { error = "Önce izole çalışma dalı oluşturulmalıdır." });
    if (string.IsNullOrWhiteSpace(configuration["AI:OpenAI:ApiKey"]))
        return Results.Problem("AI Database Engineer için OpenAI sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    if (!Uri.TryCreate(configuration["WorkspaceRunner:BaseUrl"], UriKind.Absolute, out var runnerUri) || runnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.database-engineer.plan.requested", Resource = $"{requestId:D}:files={paths.Count}" });
    await db.SaveChangesAsync(cancellationToken);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = runnerUri;
        var sources = new List<CodeSourceFile>(paths.Count);
        var totalBytes = 0;
        foreach (var path in paths)
        {
            using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/file-content?path={Uri.EscapeDataString(path)}");
            message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.read-file"));
            using var response = await client.SendAsync(message, cancellationToken);
            if (response.StatusCode == HttpStatusCode.NotFound) return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = [$"Dosya çalışma alanında bulunamadı: {path}"] });
            if (!response.IsSuccessStatusCode) return Results.Problem("Workspace Runner seçilen veritabanı şema kaynağını okuyamadı.", statusCode: StatusCodes.Status502BadGateway);
            var file = await response.Content.ReadFromJsonAsync<RunnerFileContent>(cancellationToken: cancellationToken);
            if (file is null || file.Content is null || !string.Equals(file.Path, path, StringComparison.Ordinal) || !StudioKnowledgePathRules.IsSafeKnowledgePath(file.Path))
                return Results.Problem("Workspace Runner geçersiz şema dosyası döndürdü.", statusCode: StatusCodes.Status502BadGateway);
            var fileBytes = Encoding.UTF8.GetByteCount(file.Content);
            if (fileBytes > 32 * 1024 || (totalBytes += fileBytes) > 128 * 1024)
                return Results.StatusCode(StatusCodes.Status413PayloadTooLarge);
            if (StudioApprovedHistoryKnowledge.ContainsPotentialSecret(file.Content))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["paths"] = [$"Hassas değer içerebilecek dosya AI analizine gönderilmedi: {path}"] });
            var sha = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(Encoding.UTF8.GetBytes(file.Content))).ToLowerInvariant();
            sources.Add(new CodeSourceFile(path, file.Content, sha));
        }
        var plan = await aiProvider.CreateDatabaseEngineeringPlanAsync(requestText, project.Name, request.WorkspaceBranchName,
            sources, cancellationToken);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.database-engineer.plan.created", Resource = $"{requestId:D}:files={sources.Count}" });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(new { plan, sources = sources.Select(source => new { source.Path, source.Sha256 }), executed = false });
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI Database Engineer sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderRateLimitException) { return Results.Problem("AI sağlayıcısı istek sınırına ulaştı. Yeniden deneyin.", statusCode: StatusCodes.Status429TooManyRequests); }
    catch (AIProviderResponseException) { return Results.Problem("AI sağlayıcısı geçerli bir veritabanı mühendisliği planı döndürmedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("Workspace Runner veya AI sağlayıcısına bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested) { return Results.Problem("Veritabanı mühendisliği analizi zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI sağlayıcısı veya Workspace Runner geçersiz yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("ai-database-engineer");
app.MapPost("/studio/projects/{projectId:guid}/workspace-requests/{requestId:guid}/architecture-plan", async (Guid projectId, Guid requestId, CreateArchitecturePlan body, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, IAIModelProvider aiProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (string.IsNullOrWhiteSpace(body.Request) || body.Request.Trim().Length > 2000)
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["Geliştirme talebi zorunludur ve en fazla 2000 karakter olabilir."] });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == requestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready") return Results.Conflict(new { error = "Mimari plan yalnızca hazır çalışma alanında oluşturulabilir." });
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.architecture.plan.requested", Resource = request.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    var runnerUri = configuration["WorkspaceRunner:BaseUrl"];
    if (!Uri.TryCreate(runnerUri, UriKind.Absolute, out var parsedRunnerUri) || parsedRunnerUri.Scheme != Uri.UriSchemeHttp)
        return Results.Problem("Workspace Runner yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable);
    try
    {
        using var client = clients.CreateClient("workspace-runner");
        client.BaseAddress = parsedRunnerUri;
        using var message = new HttpRequestMessage(HttpMethod.Get, $"/internal/workspaces/{request.Id:D}/analysis");
        message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateRunnerToken(configuration, request.Id, "workspace.analyze"));
        using var response = await client.SendAsync(message, cancellationToken);
        if (!response.IsSuccessStatusCode)
            return response.StatusCode == HttpStatusCode.NotFound
                ? Results.Conflict(new { error = "Checkout bulunamadı; çalışma alanı durumunu yenileyin." })
                : Results.Problem("Workspace Runner envanteri sağlayamadı.", statusCode: StatusCodes.Status502BadGateway);
        var inventory = await response.Content.ReadFromJsonAsync<RunnerWorkspaceAnalysis>(cancellationToken: cancellationToken);
        if (inventory is null) return Results.Problem("Runner geçersiz proje envanteri döndürdü.", statusCode: StatusCodes.Status502BadGateway);
        var plan = await aiProvider.CreateArchitecturePlanAsync(body.Request.Trim(), project.Name, request.WorkspaceBranchName ?? request.BranchName,
            inventory.Technologies.Select(x => new ArchitectureTechnology(x.Name, x.FileCount)).ToList(), inventory.EntryPoints, cancellationToken);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.architecture.plan.created", Resource = request.Id.ToString() });
        await db.SaveChangesAsync(cancellationToken);
        return Results.Ok(plan);
    }
    catch (AIProviderNotConfiguredException) { return Results.Problem("AI Architect sağlayıcısı yapılandırılmamış.", statusCode: StatusCodes.Status503ServiceUnavailable); }
    catch (AIProviderResponseException) { return Results.Problem("AI sağlayıcısı geçerli bir plan döndürmedi.", statusCode: StatusCodes.Status502BadGateway); }
    catch (HttpRequestException) { return Results.Problem("AI sağlayıcısına veya Workspace Runner’a bağlanılamadı.", statusCode: StatusCodes.Status502BadGateway); }
    catch (TaskCanceledException) { return Results.Problem("Mimari plan isteği zaman aşımına uğradı.", statusCode: StatusCodes.Status504GatewayTimeout); }
    catch (System.Text.Json.JsonException) { return Results.Problem("AI sağlayıcısı geçersiz bir yanıt döndürdü.", statusCode: StatusCodes.Status502BadGateway); }
}).RequireAuthorization().RequireRateLimiting("ai-architect");
app.MapGet("/studio/projects/{projectId:guid}/architecture-plans", async (Guid projectId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var canManage = CanManageProject(user, project.AccessGrants, userId);
    var rows = await db.ArchitecturePlanRecords.AsNoTracking().Where(x => x.TenantId == tenantId && x.ProjectId == projectId)
        .OrderByDescending(x => x.CreatedAt).Take(50)
        .Select(x => new SavedArchitecturePlanView(x.Id, x.WorkspaceRequestId, x.BranchName, x.CommitSha, x.Summary, x.CreatedAt, x.CreatedByUserId, canManage || x.CreatedByUserId == userId))
        .ToListAsync(cancellationToken);
    return Results.Ok(rows);
}).RequireAuthorization();
app.MapGet("/studio/projects/{projectId:guid}/architecture-plans/{planId:guid}", async (Guid projectId, Guid planId, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var canManage = CanManageProject(user, project.AccessGrants, userId);
    var record = await db.ArchitecturePlanRecords.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == planId, cancellationToken);
    if (record is null) return Results.NotFound();
    var plan = System.Text.Json.JsonSerializer.Deserialize<ArchitecturePlan>(record.PlanJson);
    if (plan is null) return Results.Problem("Saklanan mimari plan okunamadı.", statusCode: StatusCodes.Status500InternalServerError);
    return Results.Ok(new SavedArchitecturePlanDetail(new SavedArchitecturePlanView(record.Id, record.WorkspaceRequestId,
        record.BranchName, record.CommitSha, record.Summary, record.CreatedAt, record.CreatedByUserId, canManage || record.CreatedByUserId == userId), plan));
}).RequireAuthorization();
app.MapPost("/studio/projects/{projectId:guid}/architecture-plans", async (Guid projectId, SaveArchitecturePlan body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanContributeToProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var request = await db.DevelopmentWorkspaceRequests.AsNoTracking()
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == body.WorkspaceRequestId, cancellationToken);
    if (request is null) return Results.NotFound();
    if (request.Status != "Ready" || string.IsNullOrWhiteSpace(request.CommitSha))
        return Results.Conflict(new { error = "Yalnız commit bilgisi bulunan hazır çalışma alanlarının planları saklanabilir." });
    if (!TrySerializeArchitecturePlan(body.Plan, out var planJson))
        return Results.ValidationProblem(new Dictionary<string, string[]> { ["plan"] = ["Plan alanları veya boyutu geçersiz."] });
    var record = new ArchitecturePlanRecord { TenantId = tenantId, ProjectId = projectId, WorkspaceRequestId = request.Id,
        CreatedByUserId = userId, BranchName = request.WorkspaceBranchName ?? request.BranchName, CommitSha = request.CommitSha!, Summary = body.Plan!.Summary, PlanJson = planJson! };
    db.ArchitecturePlanRecords.Add(record);
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.architecture.plan.saved", Resource = record.Id.ToString() });
    await db.SaveChangesAsync(cancellationToken);
    return Results.Created($"/studio/projects/{projectId}/architecture-plans/{record.Id}",
        new SavedArchitecturePlanView(record.Id, record.WorkspaceRequestId, record.BranchName, record.CommitSha, record.Summary, record.CreatedAt, record.CreatedByUserId, true));
}).RequireAuthorization();
app.MapDelete("/studio/projects/{projectId:guid}/architecture-plans/{planId:guid}", async (Guid projectId, Guid planId, [FromBody] DeleteSavedStudioPlan body, ClaimsPrincipal user, AIStudioDbContext db, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId)) return Results.Forbid();
    if (!body.Confirm) return Results.BadRequest(new { error = "Planı silmek için açık onay gerekli." });
    var project = await db.DevelopmentProjects.AsNoTracking().Include(x => x.AccessGrants)
        .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (!CanViewProject(user, project.AccessGrants, userId)) return Results.Forbid();
    var plan = await db.ArchitecturePlanRecords.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == planId, cancellationToken);
    if (plan is null) return Results.NotFound();
    if (plan.CreatedByUserId != userId && !CanManageProject(user, project.AccessGrants, userId)) return Results.Forbid();
    db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.architecture.plan.deleted", Resource = plan.Id.ToString() });
    db.ArchitecturePlanRecords.Remove(plan);
    await db.SaveChangesAsync(cancellationToken);
    return Results.NoContent();
}).RequireAuthorization().RequireRateLimiting("workspace-write");
app.MapAierpMetrics();
app.MapMethods("/studio/projects/{projectId:guid}/web-image-update", ["GET", "POST"], async (Guid projectId, HttpContext http, ClaimsPrincipal user, AIStudioDbContext db, IHttpClientFactory clients, GitHubAppInstallationTokenProvider tokenProvider, IConfiguration configuration, CancellationToken cancellationToken) =>
{
    if (!TryScope(user, out var tenantId, out var userId) || !user.IsInRole("TenantAdmin")) return Results.Forbid();
    var project = await db.DevelopmentProjects.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == projectId && x.IsActive, cancellationToken);
    if (project is null) return Results.NotFound();
    if (configuration.GetValue<Guid>("WebImageUpdate:TenantId") != tenantId || configuration.GetValue<Guid>("WebImageUpdate:ProjectId") != projectId)
        return http.Request.Method == "GET" ? Results.Ok(new { enabled = false, job = (object?)null }) : Results.Problem("Bu proje için ERP web ve API güncellemesi sunucuda etkinleştirilmemiş.", statusCode: 503);
    var statusPackageId = Guid.Empty;
    if (http.Request.Method == "GET")
    {
        if (!Guid.TryParse(http.Request.Query["packageId"].ToString(), out statusPackageId) || statusPackageId == Guid.Empty)
            return Results.BadRequest(new { error = "Sürüm paketi kimliği gerekli." });
        if (!await db.StudioReleasePackageRecords.AsNoTracking()
            .AnyAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == statusPackageId, cancellationToken))
            return Results.NotFound();
    }
    var jobId = Guid.NewGuid();
    var tokenRecord = new StudioReleaseDeploymentRecord { Id = jobId, TenantId = tenantId, ProjectId = projectId };
    using var client = clients.CreateClient("release-deployer");
    if (!Uri.TryCreate(configuration["ReleaseDeployer:BaseUrl"], UriKind.Absolute, out var baseUri)) return Results.Problem("Dağıtım servisi yapılandırılmamış.", statusCode: 503);
    client.BaseAddress = baseUri;
    using var message = new HttpRequestMessage(http.Request.Method == "GET" ? HttpMethod.Get : HttpMethod.Post,
        http.Request.Method == "GET" ? $"/internal/web-image-updates/{tenantId:D}/{projectId:D}?packageId={statusPackageId:D}" : "/internal/web-image-updates");
    if (http.Request.Method == "POST")
    {
        var input = await http.Request.ReadFromJsonAsync<WebImageUpdateInput>(cancellationToken);
        if (input is null || !input.Confirmation) return Results.BadRequest(new { error = "ERP web ve API güncelleme onayı gerekli." });
        var package = await db.StudioReleasePackageRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == input.PackageId, cancellationToken);
        if (package is null) return Results.NotFound();
        var version = await db.StudioReleaseVersionRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == package.ReleaseVersionId, cancellationToken);
        var candidate = version is null ? null : await db.ReleaseCandidateRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ProjectId == projectId && x.Id == version.ReleaseCandidateId, cancellationToken);
        var review = candidate is null ? null : await db.ReleaseCandidateReviewRecords.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ReleaseCandidateId == candidate.Id, cancellationToken);
        if (candidate is null || review?.Decision != "Approved" || candidate.CommitSha != package.CommitSha || version!.CommitSha != package.CommitSha || !GitHubPullRequestReleaseRules.CanRelease(candidate))
            return Results.Conflict(new { error = "Web ve API güncellemesi için yetkili onaylı, geçerli PR bağlantılı sürüm paketi gerekli." });
        if (project.GitHubInstallationId is not long installationId || installationId <= 0)
            return Results.Problem("Bu Studio projesinin GitHub App bağlantısı eksik. Proje ayarlarından GitHub’ı yeniden bağlayın, ardından güncellemeyi tekrar başlatın.", statusCode: 409);
        var githubRepository = string.IsNullOrWhiteSpace(candidate.GitHubRepository)
            ? GetGitHubRepositoryIdentifier(project.RepositoryUrl)
            : candidate.GitHubRepository;
        if (string.IsNullOrWhiteSpace(githubRepository))
            return Results.Problem("Sürüm adayında GitHub deposu bulunamadı. Proje ayarlarındaki depo adresini doğrulayın.", statusCode: 409);

        using var github = clients.CreateClient("github-api");
        var installationToken = await tokenProvider.CreateRepositoryTokenAsync(installationId, githubRepository, cancellationToken);
        github.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", installationToken);
        var repoPath = string.Join('/', githubRepository.Split('/').Select(Uri.EscapeDataString));
        var revisionsRequest = new HttpRequestMessage(HttpMethod.Get, $"/internal/application-image-revisions/{tenantId:D}/{projectId:D}");
        revisionsRequest.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateReleaseDeployerToken(configuration, tokenRecord, "release.application.update"));
        using var revisionsResponse = await client.SendAsync(revisionsRequest, cancellationToken);
        if (!revisionsResponse.IsSuccessStatusCode) return Results.Problem("Çalışan uygulama sürümleri alınamadı; hiçbir imaj güncellenmedi.", statusCode: 502);
        var revisions = await revisionsResponse.Content.ReadFromJsonAsync<Dictionary<string, string?>>(cancellationToken: cancellationToken) ?? [];
        var targets = new HashSet<string>(StringComparer.Ordinal);
        var compareCache = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        var fallbackRevision = revisions.Values.FirstOrDefault(x => x is not null && System.Text.RegularExpressions.Regex.IsMatch(x, "^[a-fA-F0-9]{40}$"));
        foreach (var (service, revision) in revisions)
        {
            if (string.Equals(revision, package.CommitSha, StringComparison.OrdinalIgnoreCase)) continue;
            if (revision is null && (service is "platform-api" or "erp-web")) { targets.Add(service); continue; }
            var baseRevision = revision ?? fallbackRevision;
            if (baseRevision is null) { targets.Add(service); continue; }
            if (!compareCache.TryGetValue(baseRevision, out var changedFiles))
            {
                using var compareResponse = await github.GetAsync($"repos/{repoPath}/compare/{baseRevision}...{package.CommitSha}", cancellationToken);
                if (!compareResponse.IsSuccessStatusCode) return Results.Problem("Commit farkı GitHub’dan alınamadı; hiçbir imaj güncellenmedi.", statusCode: 502);
                using var compareJson = await System.Text.Json.JsonDocument.ParseAsync(await compareResponse.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
                var root = compareJson.RootElement;
                if (!root.TryGetProperty("files", out var filesElement) || filesElement.ValueKind != System.Text.Json.JsonValueKind.Array)
                    return Results.Problem("GitHub commit farkı doğrulanamadı; hiçbir imaj güncellenmedi.", statusCode: 502);
                changedFiles = filesElement.EnumerateArray().Select(x => x.TryGetProperty("filename", out var name) ? name.GetString() : null)
                    .Where(x => !string.IsNullOrWhiteSpace(x)).Cast<string>().ToArray();
                // GitHub caps compare responses at 300 files. In that case, conservatively
                // rebuild this service because the path list may be incomplete.
                if (changedFiles.Length >= 300) changedFiles = [AIERP.AIService.ApplicationServiceImpact.AllRuntimeProjectsMarker];
                compareCache[baseRevision] = changedFiles;
            }
            foreach (var target in AIERP.AIService.ApplicationServiceImpact.Map(changedFiles))
                if (revisions.ContainsKey(target)) targets.Add(target);
            if (changedFiles.Contains(AIERP.AIService.ApplicationServiceImpact.AllRuntimeProjectsMarker, StringComparer.Ordinal)) targets.Add(service);
        }
        if (targets.Count == 0)
        {
            message.Content = JsonContent.Create(new { deploymentId = jobId, tenantId, projectId, packageId = package.Id, package.PackageSha256, package.CommitSha, package.Version, targets = Array.Empty<string>() });
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.application-update.no-changes", Resource = $"{jobId:D}:{package.Id:D}:{package.CommitSha}" });
        }
        else
        {
            message.Content = JsonContent.Create(new { deploymentId = jobId, tenantId, projectId, packageId = package.Id, package.PackageSha256, package.CommitSha, package.Version, targets = targets.Order(StringComparer.Ordinal).ToArray() });
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "studio.release.application-update.requested", Resource = $"{jobId:D}:{package.Id:D}:{package.CommitSha}:{string.Join(',', targets.Order(StringComparer.Ordinal))}" });
        }
        await db.SaveChangesAsync(cancellationToken);
    }
    message.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", CreateReleaseDeployerToken(configuration, tokenRecord, "release.application.update"));
    try
    {
        using var response = await client.SendAsync(message, cancellationToken);
        var content = await response.Content.ReadAsStringAsync(cancellationToken);
        if (http.Request.Method == "GET" && response.IsSuccessStatusCode)
            return Results.Content("{\"enabled\":true,\"job\":" + (string.IsNullOrWhiteSpace(content) ? "null" : content) + "}", "application/json");
        return Results.Content(content, "application/json", statusCode: (int)response.StatusCode);
    }
    catch (HttpRequestException) { return Results.Problem("Dağıtım servisine erişilemiyor.", statusCode: 503); }
}).RequireAuthorization();
app.Run();

static bool TrySerializeArchitecturePlan(ArchitecturePlan? plan, out string? json)
{
    json = null;
    if (plan is null || string.IsNullOrWhiteSpace(plan.Summary) || plan.Summary.Length > 3000 ||
        plan.AffectedAreas is null || plan.AffectedAreas.Count > 12 || plan.Steps is null || plan.Steps.Count is 0 or > 12 ||
        plan.Assumptions is null || plan.Assumptions.Count > 12 || plan.Risks is null || plan.Risks.Count > 12 ||
        plan.AffectedAreas.Any(x => string.IsNullOrWhiteSpace(x) || x.Length > 180) ||
        plan.Assumptions.Any(x => string.IsNullOrWhiteSpace(x) || x.Length > 500) ||
        plan.Risks.Any(x => string.IsNullOrWhiteSpace(x) || x.Length > 500) ||
        plan.Steps.Any(x => x is null || string.IsNullOrWhiteSpace(x.Title) || x.Title.Length > 180 ||
            string.IsNullOrWhiteSpace(x.Description) || x.Description.Length > 1000 || x.Files is null || x.Files.Count > 20 ||
            x.Files.Any(file => string.IsNullOrWhiteSpace(file) || file.Length > 300))) return false;
    json = System.Text.Json.JsonSerializer.Serialize(plan, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
    return System.Text.Encoding.UTF8.GetByteCount(json) <= 64_000;
}

static bool TrySerializeAITestPlan(AITestPlan? plan, out string? json)
{
    json = null;
    var categories = new HashSet<string>(["Unit", "Integration", "Regression", "Security", "Edge"], StringComparer.Ordinal);
    var priorities = new HashSet<string>(["Low", "Medium", "High"], StringComparer.Ordinal);
    if (plan is null || string.IsNullOrWhiteSpace(plan.Summary) || plan.Summary.Length > 2000 || plan.Scenarios is null || plan.Scenarios.Count is 0 or > 8 ||
        plan.Assumptions is null || plan.Assumptions.Count > 10 || plan.Risks is null || plan.Risks.Count > 10 ||
        plan.Assumptions.Any(x => string.IsNullOrWhiteSpace(x) || x.Length > 400) || plan.Risks.Any(x => string.IsNullOrWhiteSpace(x) || x.Length > 400) ||
        plan.Scenarios.Any(x => x is null || string.IsNullOrWhiteSpace(x.Title) || x.Title.Length > 160 || !categories.Contains(x.Category) ||
            string.IsNullOrWhiteSpace(x.Objective) || x.Objective.Length > 500 || x.Steps is null || x.Steps.Count is 0 or > 8 ||
            x.Steps.Any(step => string.IsNullOrWhiteSpace(step) || step.Length > 300) || string.IsNullOrWhiteSpace(x.ExpectedResult) ||
            x.ExpectedResult.Length > 500 || !priorities.Contains(x.Priority))) return false;
    json = System.Text.Json.JsonSerializer.Serialize(plan, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
    return System.Text.Encoding.UTF8.GetByteCount(json) <= 64_000;
}

static bool TryScope(ClaimsPrincipal user, out Guid tenantId, out Guid userId)
{
    var hasTenant = Guid.TryParse(user.FindFirstValue("tenant_id"), out tenantId);
    var hasUser = Guid.TryParse(user.FindFirstValue(JwtRegisteredClaimNames.Sub), out userId);
    return hasTenant && hasUser;
}

static async Task<bool> HasSourceCodeLicenseAsync(PlatformDbContext db, Guid tenantId, CancellationToken cancellationToken)
{
    var license = await db.TenantLicenses.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId, cancellationToken);
    return license is not null && license.ExpiresAt > DateTimeOffset.UtcNow &&
           LicenseTierCatalog.IsValidStoredLicense(license) &&
           LicenseTierCatalog.TryGet(license.Tier, out var policy) && policy.CustomModuleSource;
}
static Dictionary<string, string[]> ValidateProject(CreateProject body)
{
    var errors = new Dictionary<string, string[]>();
    if (string.IsNullOrWhiteSpace(body.Name) || body.Name.Trim().Length > 120) errors["name"] = ["Proje adı zorunludur ve en fazla 120 karakter olabilir."];
    if (string.IsNullOrWhiteSpace(body.RepositoryUrl) || body.RepositoryUrl.Trim().Length > 2048 || !TryRepositoryUrl(body.RepositoryUrl, out _))
        errors["repositoryUrl"] = ["Depo adresi en fazla 2048 karakter olmalı ve HTTPS, kimlik bilgisi içermeyen geçerli bir adres olmalıdır."];
    if (!IsValidBranchName(body.DefaultBranch?.Trim()))
        errors["defaultBranch"] = ["Geçerli bir Git branch adı girin (en fazla 256 karakter)."];
    return errors;
}

static bool IsValidStudioModuleCode(string? value) => !string.IsNullOrWhiteSpace(value) && value.Length <= 60 &&
    value[0] is >= 'a' and <= 'z' && value.All(c => c is >= 'a' and <= 'z' or >= '0' and <= '9' or '.' or '-' or '_');

static bool TryNormalizeModulePathAllowlist(IReadOnlyList<string>? input, out string[] paths)
{
    paths = [];
    if (input is null || input.Count is < 1 or > 32) return false;
    var normalized = new SortedSet<string>(StringComparer.Ordinal);
    foreach (var raw in input)
    {
        var path = raw?.Trim();
        if (string.IsNullOrWhiteSpace(path) || path.Length > 500 || path.StartsWith('/') || path.Contains('\\') ||
            path.Contains(':') || path.Any(char.IsControl)) return false;
        path = path.TrimEnd('/');
        var segments = path.Split('/');
        if (segments.Length is 0 or > 20 || segments.Any(segment => string.IsNullOrWhiteSpace(segment) || segment is "." or ".." ||
            segment.Equals(".git", StringComparison.OrdinalIgnoreCase) || segment.Equals("node_modules", StringComparison.OrdinalIgnoreCase) ||
            segment.Equals("credentials", StringComparison.OrdinalIgnoreCase) || segment.Contains("secret", StringComparison.OrdinalIgnoreCase) ||
            segment.StartsWith(".env", StringComparison.OrdinalIgnoreCase))) return false;
        normalized.Add(path);
    }
    paths = normalized.ToArray();
    return paths.Length > 0 && JsonSerializer.Serialize(paths).Length <= 12000;
}

static bool TryRepositoryUrl(string? value, out Uri? uri)
{
    uri = null;
    if (!Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var candidate) || candidate.Scheme != Uri.UriSchemeHttps ||
        !string.IsNullOrEmpty(candidate.UserInfo) || !string.IsNullOrEmpty(candidate.Query) || !string.IsNullOrEmpty(candidate.Fragment) ||
        string.IsNullOrWhiteSpace(candidate.Host) || candidate.IsLoopback || candidate.IsDefaultPort == false || candidate.AbsolutePath == "/") return false;
    if (IPAddress.TryParse(candidate.Host, out var address) && (IPAddress.IsLoopback(address) || address.IsIPv6LinkLocal ||
        address.IsIPv6SiteLocal || address.GetAddressBytes()[0] == 10 || address.GetAddressBytes()[0] == 127 ||
        (address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && address.GetAddressBytes()[0] == 192 && address.GetAddressBytes()[1] == 168) ||
        (address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork && address.GetAddressBytes()[0] == 172 && address.GetAddressBytes()[1] is >= 16 and <= 31))) return false;
    uri = candidate;
    return true;
}

static async Task<string?> CreateGitHubReadTokenAsync(string repositoryUrl, long? installationId,
    GitHubAppInstallationTokenProvider tokenProvider, CancellationToken cancellationToken)
{
    if (!TryRepositoryUrl(repositoryUrl, out var uri) || !string.Equals(uri!.Host, "github.com", StringComparison.OrdinalIgnoreCase)) return null;
    if (installationId is null) return null;
    var repository = GetGitHubRepositoryIdentifier(repositoryUrl);
    if (repository is null) throw new GitHubIntegrationException("GitHub repository URL is invalid.");
    return await tokenProvider.CreateRepositoryReadTokenAsync(installationId.Value, repository, cancellationToken);
}

static string? GetGitHubRepositoryIdentifier(string repositoryUrl)
{
    if (!TryRepositoryUrl(repositoryUrl, out var uri) || !string.Equals(uri!.Host, "github.com", StringComparison.OrdinalIgnoreCase)) return null;
    var parts = uri.AbsolutePath.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries);
    if (parts.Length != 2) return null;
    var owner = Uri.UnescapeDataString(parts[0]);
    var name = Uri.UnescapeDataString(parts[1]);
    if (name.EndsWith(".git", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
    if (owner.Length is < 1 or > 100 || name.Length is < 1 or > 100 ||
        owner.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-') ||
        name.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('-' or '_' or '.'))) return null;
    return $"{owner}/{name}";
}

static string NormalizeRepositoryUrl(string value)
{
    var uri = new Uri(value.Trim());
    var builder = new UriBuilder(uri) { Host = uri.Host.ToLowerInvariant(), Path = uri.AbsolutePath.TrimEnd('/') };
    return builder.Uri.AbsoluteUri.TrimEnd('/');
}

static bool CanManageProject(ClaimsPrincipal user, IEnumerable<DevelopmentProjectAccess> grants, Guid userId) =>
    user.IsInRole("TenantAdmin") || grants.Any(x => x.UserId == userId && x.AccessLevel == "Maintainer");
static bool CanViewProject(ClaimsPrincipal user, IEnumerable<DevelopmentProjectAccess> grants, Guid userId) =>
    user.IsInRole("TenantAdmin") || grants.Any(x => x.UserId == userId);
static bool CanContributeToProject(ClaimsPrincipal user, IEnumerable<DevelopmentProjectAccess> grants, Guid userId) =>
    user.IsInRole("TenantAdmin") || grants.Any(x => x.UserId == userId && x.AccessLevel is "Contributor" or "Maintainer");
static bool IsValidBranchName(string? branch) => !string.IsNullOrWhiteSpace(branch) && branch.Length <= 256 &&
    !branch.StartsWith('/') && !branch.EndsWith('/') && !branch.StartsWith('-') && !branch.EndsWith('.') &&
    !branch.Contains("..", StringComparison.Ordinal) && !branch.Contains("//", StringComparison.Ordinal) &&
    !branch.Contains("@{", StringComparison.Ordinal) && !branch.Any(c => char.IsWhiteSpace(c) || char.IsControl(c) || "~^:?*[\\".Contains(c)) &&
    !branch.Split('/').Any(part => part.StartsWith('.') || part.EndsWith(".lock", StringComparison.OrdinalIgnoreCase));
static bool IsUniqueViolation(DbUpdateException exception) => exception.InnerException is SqlException { Number: 2601 or 2627 };
static bool IsCommitSha(string? value) => value is { Length: 40 or 64 } && value.All(Uri.IsHexDigit);
static bool IsSha256(string? value) => value is { Length: 64 } && value.All(Uri.IsHexDigit);
static bool CanParseRowVersion(string? value, out byte[] rowVersion)
{
    try { rowVersion = Convert.FromBase64String(value ?? ""); return rowVersion.Length == 8; }
    catch (FormatException) { rowVersion = []; return false; }
}
static int CountLines(string value) => string.IsNullOrEmpty(value) ? 1 : value.Count(character => character == '\n') + (value.EndsWith('\n') ? 0 : 1);
static string GetEmptyFileSha256() => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData([]));
static string GetWorkspaceBranchName(Guid workspaceId) => $"aierp/workspace-{workspaceId:N}";
static string WorkspaceAuditResource(Guid requestId, string path) => $"{requestId:D}:{path[..Math.Min(path.Length, 200)]}";
static bool IsStudioSourcePath(string? path)
{
    if (string.IsNullOrWhiteSpace(path) || path.Length > 500 || path.StartsWith('/') || path.Contains('\\') || path.Contains(':') || path.Any(char.IsControl)) return false;
    if (path.Split('/').Any(segment => string.IsNullOrWhiteSpace(segment) || segment is "." or ".." || segment.StartsWith('.') ||
        segment.Contains("secret", StringComparison.OrdinalIgnoreCase) || segment.Contains("credential", StringComparison.OrdinalIgnoreCase))) return false;
    return Path.GetExtension(path).ToLowerInvariant() is ".cs" or ".csx" or ".razor" or ".ts" or ".tsx" or ".js" or ".jsx" or ".mjs" or
        ".py" or ".go" or ".rs" or ".java" or ".sql" or ".json" or ".xml" or ".csproj" or ".fsproj" or ".props" or ".targets" or
        ".yml" or ".yaml" or ".md" or ".html" or ".htm" or ".css" or ".scss";
}
static bool IsStudioCargoManifestPath(string? path) => !string.IsNullOrWhiteSpace(path) && path.Length <= 500 &&
    !path.StartsWith('/') && !path.Contains('\\') && !path.Contains(':') && !path.Any(char.IsControl) &&
    Path.GetFileName(path).Equals("Cargo.toml", StringComparison.OrdinalIgnoreCase) &&
    path.Split('/').All(segment => !string.IsNullOrWhiteSpace(segment) && segment is not ("." or "..") &&
        !segment.StartsWith('.') && !segment.Contains("secret", StringComparison.OrdinalIgnoreCase) &&
        !segment.Contains("credential", StringComparison.OrdinalIgnoreCase) && !segment.Contains("password", StringComparison.OrdinalIgnoreCase) &&
        !segment.Contains("apikey", StringComparison.OrdinalIgnoreCase));
static bool IsStudioGoManifestPath(string? path) => !string.IsNullOrWhiteSpace(path) && path.Length <= 500 &&
    !path.StartsWith('/') && !path.Contains('\\') && !path.Contains(':') && !path.Any(char.IsControl) &&
    Path.GetFileName(path).Equals("go.mod", StringComparison.OrdinalIgnoreCase) &&
    path.Split('/').All(segment => !string.IsNullOrWhiteSpace(segment) && segment is not ("." or "..") &&
        !segment.StartsWith('.') && !segment.Contains("secret", StringComparison.OrdinalIgnoreCase) &&
        !segment.Contains("credential", StringComparison.OrdinalIgnoreCase) && !segment.Contains("password", StringComparison.OrdinalIgnoreCase) &&
        !segment.Contains("apikey", StringComparison.OrdinalIgnoreCase));
static string CreateRunnerToken(IConfiguration configuration, Guid workspaceId, string operation)
{
    var now = DateTime.UtcNow;
    var token = new JwtSecurityToken(configuration["Authentication:Issuer"] ?? "AIERP", "AIERP.WorkspaceRunner",
        [new Claim(JwtRegisteredClaimNames.Sub, "AIERP.AIService"), new Claim("service", "AIERP.AIService"),
         new Claim("operation", operation), new Claim("workspace_id", workspaceId.ToString("D"))], now, now.AddMinutes(2),
        new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(ServiceSigningKey(configuration, "WorkspaceRunner:SigningKey"))), SecurityAlgorithms.HmacSha256));
    return new JwtSecurityTokenHandler().WriteToken(token);
}
// Service tokens use a dedicated key per audience when configured, so a service that can verify one kind of
// token cannot mint another; Authentication:SigningKey remains the fallback for stacks without dedicated keys.
static string ServiceSigningKey(IConfiguration configuration, string dedicatedKey) =>
    configuration[dedicatedKey] is { Length: > 0 } key ? key : configuration["Authentication:SigningKey"]!;
static string CreateReleaseDeployerToken(IConfiguration configuration, StudioReleaseDeploymentRecord deployment, string operation)
{
    var now = DateTime.UtcNow;
    var token = new JwtSecurityToken(configuration["Authentication:Issuer"] ?? "AIERP", "AIERP.ReleaseDeployer",
        [new Claim(JwtRegisteredClaimNames.Sub, "AIERP.AIService"), new Claim("service", "AIERP.AIService"),
         new Claim("scope", operation), new Claim("deployment_id", deployment.Id.ToString("D")),
         new Claim("tenant_id", deployment.TenantId.ToString("D")), new Claim("project_id", deployment.ProjectId.ToString("D"))],
        now, now.AddMinutes(2), new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(ServiceSigningKey(configuration, "ReleaseDeployer:SigningKey"))), SecurityAlgorithms.HmacSha256));
    return new JwtSecurityTokenHandler().WriteToken(token);
}
static string CreateProjectRunnerToken(IConfiguration configuration, Guid projectId, string operation)
{
    var now = DateTime.UtcNow;
    var token = new JwtSecurityToken(configuration["Authentication:Issuer"] ?? "AIERP", "AIERP.WorkspaceRunner",
        [new Claim(JwtRegisteredClaimNames.Sub, "AIERP.AIService"), new Claim("service", "AIERP.AIService"),
         new Claim("operation", operation), new Claim("project_id", projectId.ToString("D"))], now, now.AddMinutes(2),
        new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(ServiceSigningKey(configuration, "WorkspaceRunner:SigningKey"))), SecurityAlgorithms.HmacSha256));
    return new JwtSecurityTokenHandler().WriteToken(token);
}
static WorkspaceRequestView ToWorkspaceView(DevelopmentWorkspaceRequest request, bool canReview) => new(request.Id, request.ProjectId,
    request.RequestedByUserId, request.BranchName, request.Status, request.CreatedAt, request.ReviewedByUserId,
    request.ReviewedAt, request.ReviewNote, canReview, request.CommitSha, request.ProvisioningError, request.ProvisionedAt,
    WorkspaceBranchName: request.WorkspaceBranchName);
static StudioReleaseDeploymentView ToReleaseDeploymentView(StudioReleaseDeploymentRecord deployment) => new(
    deployment.Id, deployment.ReleasePackageId, deployment.RollbackOfDeploymentId, deployment.Environment, deployment.Provider,
    deployment.Status, deployment.PackageSha256, deployment.CommitSha, deployment.EnvironmentUrl, deployment.CreatedAt,
    deployment.StartedAt, deployment.CompletedAt, deployment.FailureCode, RollbackTargetDeploymentId: deployment.RollbackTargetDeploymentId);
static StudioProductionApprovalView ToProductionApprovalView(StudioProductionPromotionApprovalRecord approval, StudioReleaseDeploymentRecord staging, string version = "") => new(
    approval.Id, approval.StagingDeploymentId, approval.ReleasePackageId, version, approval.Status, staging.EnvironmentUrl,
    approval.RequestNote, approval.ReviewNote, approval.RequestedByUserId, approval.ReviewedByUserId, approval.CreatedAt,
    approval.ReviewedAt, ProductionDeploymentStarted: false);

internal sealed record CreateRequest(string? Title, string? Description, Guid? ProjectId = null);
internal sealed record UpdateRequest(string? Title, string? Description, Guid? ProjectId = null);
internal sealed record RequestView(Guid Id, string Title, string Description, string Status, DateTimeOffset CreatedAt, Guid? ProjectId, string? ProjectName, bool CanEdit, bool IsMine, string Stage);
internal sealed record CreateProject(string? Name, string? RepositoryUrl, string? DefaultBranch);
internal sealed record CreateModuleSourceMapping(Guid ProjectId, string? ModuleCode, string? Ref, IReadOnlyList<string>? PathAllowlist, bool MappingConfirmed);
internal sealed record ModuleSourceMappingView(Guid Id, string ModuleCode, Guid ProjectId, string ProjectName, string RepositoryUrl,
    string Ref, IReadOnlyList<string> PathAllowlist, DateTimeOffset CreatedAt);
internal sealed record GrantProjectAccess(string? Email, string? AccessLevel);
internal sealed record ProjectView(Guid Id, string Name, string RepositoryUrl, string DefaultBranch, string AccessLevel, DateTimeOffset CreatedAt,
    [property: JsonPropertyName("githubAuthorized")] bool GitHubAuthorized = false);
internal sealed record ProjectBranchesView(string DefaultBranch, IReadOnlyList<string> Branches);
internal sealed record RunnerProjectBranchesRequest(Guid ProjectId, string RepositoryUrl);
internal sealed record RunnerProjectBranchesResponse(string? DefaultBranch, IReadOnlyList<string> Branches);
internal sealed record PendingWorkspaceApprovalView(Guid Id, Guid ProjectId, string ProjectName, Guid RequestedByUserId,
    string RequesterEmail, string BranchName, DateTimeOffset CreatedAt, string? ReviewNote, string? DevelopmentRequestTitle, string? DevelopmentRequestDescription);
internal sealed record PendingWorkspaceApprovalsPage(IReadOnlyList<PendingWorkspaceApprovalView> Items, int? NextOffset);
internal sealed record ProjectMemberView(Guid UserId, string Email, string AccessLevel, DateTimeOffset GrantedAt);
internal sealed record CreateWorkspaceRequest(string? BranchName, Guid? DevelopmentRequestId = null);
internal sealed record ReviewWorkspaceRequest(string? Outcome, string? Note);
internal sealed record CreateArchitecturePlan(string? Request);
internal sealed record CreateDatabaseEngineeringPlan(string? Request, IReadOnlyList<string>? Paths, bool AISharingConfirmed);
internal sealed record CreateTestPlan(string? Request, bool AISharingConfirmed);
internal sealed record CreateWorkspaceTestRun(string? TargetPath, bool ExecutionConfirmed);
internal sealed record CreateWorkspaceTestRequest(string? TargetPath, string? Note);
internal sealed record ReviewTestRequest(string? Outcome, string? Note, bool ExecutionConfirmed);
internal sealed record CreateSandboxErrorAnalysis(string Operation, bool AISharingConfirmed);
internal sealed record SaveAITestPlan(AITestPlan? Plan);
internal sealed record CreateStudioConversation(string? Title);
internal sealed record DeleteStudioConversation(bool Confirm);
internal sealed record DeleteSavedStudioPlan(bool Confirm);
internal sealed record SendStudioChatMessage(string? Content, bool AISharingConfirmed, bool IncludeKnowledgeBase = false);
internal sealed record CreateStudioChatCodeChange(string? Request, bool AISharingConfirmed, bool SourceSharingConfirmed);
internal sealed record ApplyStudioCodePatches(string? FilePath, string? ExpectedSha256, IReadOnlyList<StudioCodePatchPreview>? Patches, bool ApprovalConfirmed);
internal sealed record StudioCodePatchPreview(string FindText, string ReplaceText, IReadOnlyList<string> Notes);
internal sealed record ERPAssistantQuestion(string? Question, bool AISharingConfirmed, IReadOnlyList<StudioChatTurn>? History = null);
internal sealed record IndexStudioKnowledge(IReadOnlyList<string>? Paths, bool AISharingConfirmed, IReadOnlyList<Guid>? ApprovedHistoryCandidateIds = null, bool EnableAutoRefresh = false);
internal sealed record EnableStudioKnowledgeAutoRefreshAll(bool Confirmed);
internal sealed record AnalyzeSelectedSource(string? Question, IReadOnlyList<StudioSourceReference>? Sources, bool AISharingConfirmed);
internal sealed record StudioSourceReference(string Path, int Line, string Excerpt);
internal sealed record ReviewStudioDiff(string? Path, bool AISharingConfirmed);
internal sealed record CreateCodeReviewThreadRequest(string? Path, int LineNumber, string? ExpectedHeadCommitSha, string? Body);
internal sealed record AddCodeReviewCommentRequest(string? Body);
internal sealed record SetCodeReviewThreadStatus(bool Resolved, string? ExpectedRowVersion);
internal sealed record StudioConversationView(Guid Id, string Title, Guid WorkspaceRequestId, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, Guid CreatedByUserId, bool CanDelete);
internal sealed record StudioConversationMessageView(Guid Id, string Role, string Content, DateTimeOffset CreatedAt);
internal sealed record StudioChatReplyView(StudioConversationMessageView UserMessage, StudioConversationMessageView AssistantMessage);
internal sealed record CreateCodeSuggestion(string? Request, string? FilePath, bool SourceSharingConfirmed, bool CreateNewFile = false);
internal sealed record CreateUiDesign(string? Request, string? TargetFilePath, bool AiSharingConfirmed);
internal sealed record UiDesignPreview(string FilePath, string SourceSha256, string Summary, UiDesignPlan Plan, string ProposedContent);
internal sealed record CreateMultiFileCodeSuggestion(string? Request, IReadOnlyList<string>? FilePaths, bool SourceSharingConfirmed);
internal sealed record ApplyCodeSuggestion(string? FilePath, string? ExpectedSha256, string? ProposedContent, bool ApprovalConfirmed, bool CreateNewFile = false, bool ManualEdit = false);
internal sealed record RestoreCodeChange(string? ExpectedSha256, bool ApprovalConfirmed);
internal sealed record CommitWorkspaceChanges(Guid[]? ChangeIds, string? ExpectedHeadCommitSha, string? Message, bool ApprovalConfirmed);
internal sealed record CodeSuggestionPreview(string FilePath, string SourceSha256, string OriginalContent, string Summary, string ProposedContent, IReadOnlyList<string> Notes, bool CreateNewFile = false);
internal sealed record MultiFileCodeSuggestionPreview(string Summary, IReadOnlyList<MultiFileCodeChangePreview> Changes, IReadOnlyList<string> Risks);
internal sealed record StudioChatCodeChangePreview(string Summary, IReadOnlyList<StudioChatCodeChangeFilePreview> Changes, IReadOnlyList<string> Risks,
    StudioConversationMessageView UserMessage, StudioConversationMessageView AssistantMessage);
internal sealed record StudioChatCodeChangeFilePreview(string FilePath, string SourceSha256, IReadOnlyList<StudioCodePatchPreview> Patches);
internal sealed record MultiFileCodeChangePreview(string FilePath, string SourceSha256, string OriginalContent, string ProposedContent, IReadOnlyList<string> Notes);
internal sealed record AppliedCodeSuggestion(Guid ChangeId, string FilePath, string Sha256, DateTimeOffset AppliedAt);
internal sealed record RunnerApplyFileRequest(Guid ChangeId, string? Path, string? ExpectedSha256, string? ProposedContent, bool ApprovalConfirmed, bool AllowEmptyContent = false);
internal sealed record RunnerApplyFileResponse(Guid ChangeId, string Path, string Sha256, DateTimeOffset AppliedAt);
internal sealed record RunnerApplyCodePatchesRequest(Guid ChangeId, string? Path, string? ExpectedSha256, IReadOnlyList<RunnerCodePatch> Patches, bool ApprovalConfirmed);
internal sealed record RunnerCodePatch(string? FindText, string? ReplaceText);
internal sealed record RunnerFilePatchApplyResponse(Guid ChangeId, string Path, string Sha256, DateTimeOffset AppliedAt);
internal sealed record RunnerRestoreFileRequest(string? ExpectedSha256, bool ApprovalConfirmed);
internal sealed record RunnerRestoreFileResponse(Guid ChangeId, string Path, string Sha256);
internal sealed record RunnerWorkspaceChanges(IReadOnlyList<RunnerWorkspaceChangeSummary> Changes, bool Truncated);
internal sealed record RunnerCommitFile(Guid ChangeId, string? Path, string? AppliedSha256);
internal sealed record RunnerCommitApprovedChanges(string? ExpectedHeadCommitSha, string? Message, IReadOnlyList<RunnerCommitFile> Files, bool ApprovalConfirmed);
internal sealed record RunnerCommitResult(Guid WorkspaceId, string BranchName, string ParentCommitSha, string CommitSha, IReadOnlyList<string> Files);
internal sealed record RunnerWorkspaceGitStatus(string BranchName, string HeadCommitSha, int TotalChangedFiles, bool Truncated, IReadOnlyList<RunnerWorkspaceGitFileStatus> Files);
internal sealed record RunnerWorkspaceGitFileStatus(string Path, string Status);
internal sealed record RunnerWorkspaceGitDiff(string Path, string Status, string BaseContent, string CurrentContent, string BaseSha256, string CurrentSha256, string HeadCommitSha);
internal sealed record RunnerWorkspaceChangeSummary(Guid Id, string Path, string OriginalSha256, string AppliedSha256, DateTimeOffset AppliedAt, bool IsRestored, bool IsCurrent, bool WasCreated = false);
internal sealed record RunnerWorkspaceChangeDiff(Guid Id, string Path, string OriginalContent, string CurrentContent, string OriginalSha256, string AppliedSha256, DateTimeOffset AppliedAt, bool IsRestored, bool IsCurrent, bool WasCreated = false);
internal sealed record SaveArchitecturePlan(Guid WorkspaceRequestId, ArchitecturePlan? Plan);
internal sealed record SavedArchitecturePlanView(Guid Id, Guid WorkspaceRequestId, string BranchName, string CommitSha, string Summary, DateTimeOffset CreatedAt, Guid CreatedByUserId, bool CanDelete);
internal sealed record SavedArchitecturePlanDetail(SavedArchitecturePlanView Metadata, ArchitecturePlan Plan);
internal sealed record RunnerProvisionRequest(Guid WorkspaceId, string RepositoryUrl, string BranchName);
internal sealed record RunnerProvisionResponse(Guid WorkspaceId, string CommitSha, string WorkspaceBranchName);
internal sealed record RunnerWorkspaceBranch(Guid WorkspaceId, string BranchName, string CommitSha);
internal sealed record RunnerFileListing(string Path, IReadOnlyList<RunnerFileEntry> Entries, int? NextOffset);
internal sealed record RunnerFileSearchResult(int ScannedEntries, bool Truncated, IReadOnlyList<RunnerFileEntry> Entries);
internal sealed record RunnerFileEntry(string Name, string Path, string Kind, long? SizeBytes);
internal sealed record RunnerFileContent(string Path, string Content, int SizeBytes, string Sha256);
internal sealed record RunnerFileHash(string Path, long SizeBytes, string Sha256);
internal sealed record RunnerNewFileTarget(string Path, bool Exists);
internal sealed record RunnerWorkspaceAnalysis(int ScannedFiles, bool Truncated, IReadOnlyList<RunnerTechnologyCount> Technologies, IReadOnlyList<string> EntryPoints);
internal sealed record RunnerTechnologyCount(string Name, int FileCount);
internal sealed record RunnerTestDiscovery(int ScannedFiles, bool Truncated, IReadOnlyList<RunnerTestTarget> Targets);
internal sealed record RunnerTestTarget(string Path, string Ecosystem, string Evidence, string SuggestedCommand);
internal sealed record RunnerTestRunRequest(string? TargetPath);
internal sealed record RunnerWorkspaceBuildRequest(string? TargetPath);
internal sealed record RunnerTestRunCreated(Guid JobId, string TargetPath, string CommitSha, string SnapshotSha256, bool HasUncommittedChanges, DateTimeOffset CreatedAt);
internal sealed record RunnerTestRunStatus(Guid JobId, string TargetPath, string CommitSha, string SnapshotSha256, bool HasUncommittedChanges, string Status, string? Message, bool? Success, int? ExitCode, int DurationMilliseconds, string Output, DateTime? CompletedAt);
internal sealed record RunnerLatestPassedTest(RunnerTestRunStatus? Test);
internal sealed record CreateReleaseCandidate(Guid TestJobId);
internal sealed record ReleaseCandidateView(Guid Id, Guid WorkspaceRequestId, string BranchName, string CommitSha, Guid TestJobId, string TestTargetPath, string TestSnapshotSha256, DateTimeOffset TestCompletedAt, DateTimeOffset CreatedAt, Guid CreatedByUserId, string? Decision, string? ReviewNote, DateTimeOffset? ReviewedAt, Guid? ReviewedByUserId, bool CanReview, [property: JsonPropertyName("githubPullRequestNumber")] int? GitHubPullRequestNumber, [property: JsonPropertyName("githubPullRequestUrl")] string? GitHubPullRequestUrl, [property: JsonPropertyName("githubPullRequestState")] string? GitHubPullRequestState);
internal sealed record ReviewReleaseCandidate(string? Decision, string? Note);
internal sealed record SubmitGitHubPullRequestReview(string? Event, string? Body);
internal sealed record RequestGitHubReviewers(string[]? Reviewers);
internal sealed record CreateReleaseCandidateDraft(string? ChangeSummary, bool AISharingConfirmed);
internal sealed record PublishStudioPullRequest(long GitHubInstallationId, string? Title, string? Body, bool Confirmation);
internal sealed record AssignReleaseVersion(string? Version, bool Confirmation);
internal sealed record StudioReleaseVersionView(Guid Id, Guid ReleaseCandidateId, string Version, string CommitSha, DateTimeOffset CreatedAt, Guid CreatedByUserId);
internal sealed record ConfirmReleasePackage(bool Confirmation);
internal sealed record RunnerCreateReleasePackage(Guid PackageId, string Version, string CommitSha, Guid TestJobId, string TestTargetPath, string TestSnapshotSha256, bool Confirmation);
internal sealed record RunnerReleasePackage(Guid PackageId, string FileName, string Version, string CommitSha, string PackageSha256, long SizeBytes, int FileCount, DateTimeOffset CreatedAt);
internal sealed record StudioReleasePackageView(Guid Id, Guid ReleaseVersionId, string Version, string CommitSha, string TestSnapshotSha256, string PackageSha256, string FileName, long SizeBytes, DateTimeOffset CreatedAt, Guid CreatedByUserId);
internal sealed record CreateStagingDeployment(Guid IdempotencyKey, bool Confirmation, Guid? ExpectedActiveDeploymentId = null, Guid? RollbackTargetDeploymentId = null);
internal sealed record CreateProductionApproval(bool Confirmation, string? Note);
internal sealed record ReviewProductionApproval(string? Decision, string? Note);
internal sealed record CreateProductionDeployment(Guid IdempotencyKey, bool Confirmation, bool MigrationConfirmation, Guid? ExpectedActiveDeploymentId);
internal sealed record StudioProductionDeploymentOperationResult(StudioReleaseDeploymentView Deployment, string BootstrapEmail, string BootstrapPassword);
internal sealed record StudioProductionApprovalView(Guid Id, Guid StagingDeploymentId, Guid ReleasePackageId, string Version, string Status,
    string? StagingUrl, string RequestNote, string? ReviewNote, Guid RequestedByUserId, Guid? ReviewedByUserId,
    DateTimeOffset CreatedAt, DateTimeOffset? ReviewedAt, bool ProductionDeploymentStarted, Guid? ProductionDeploymentId = null,
    string? ProductionDeploymentStatus = null, string? ProductionEnvironmentUrl = null);
internal sealed record DeployerStagingDeployment(Guid DeploymentId, Guid TenantId, Guid ProjectId, Guid PackageId, Guid IdempotencyKey, Guid? ExpectedActiveDeploymentId, string PackageSha256, string CommitSha, string Version);
internal sealed record DeployerStagingDeploymentResult(Guid DeploymentId, Guid IdempotencyKey, Guid PackageId, string PackageSha256, string CommitSha, string Url, string ProviderDeploymentId, string BootstrapEmail, string BootstrapPassword, DateTimeOffset CreatedAt);
internal sealed record StudioReleaseDeploymentView(Guid Id, Guid ReleasePackageId, Guid? RollbackOfDeploymentId, string Environment, string Provider, string Status, string PackageSha256, string CommitSha, string? EnvironmentUrl, DateTimeOffset CreatedAt, DateTimeOffset? StartedAt, DateTimeOffset? CompletedAt, string? FailureCode, string Version = "", Guid? RollbackTargetDeploymentId = null, bool CanRestoreDatabase = false);
internal sealed record RestoreProductionDatabase(Guid IdempotencyKey, Guid ExpectedActiveDeploymentId, Guid BackupDeploymentId, bool Confirmation, string? ConfirmationText);
internal sealed record DeployerRestoreProductionDeployment(Guid DeploymentId, Guid TenantId, Guid ProjectId, Guid PackageId, Guid IdempotencyKey, Guid ExpectedActiveDeploymentId, Guid BackupDeploymentId, Guid TargetDeploymentId, string PackageSha256, string CommitSha, string Version);
internal sealed record StudioStagingDeploymentOperationResult(StudioReleaseDeploymentView Deployment, string BootstrapEmail, string BootstrapPassword);
internal sealed record RunnerPushBranchResponse(string BranchName, string CommitSha, bool Pushed);
internal sealed record GitHubPullRequestResponse(int Number, [property: JsonPropertyName("html_url")] string? HtmlUrl, string? State, bool Draft, [property: JsonPropertyName("head")] GitHubPullRequestHead? Head, [property: JsonPropertyName("updated_at")] DateTimeOffset? UpdatedAt, [property: JsonPropertyName("node_id")] string? NodeId, bool Merged = false);
internal sealed record GitHubPullRequestHead([property: JsonPropertyName("sha")] string? Sha);
internal sealed record GitHubPullRequestReviewResponse(long Id, string? State, [property: JsonPropertyName("submitted_at")] DateTimeOffset? SubmittedAt);
internal sealed record GitHubReviewCommentResponse(long Id, [property: JsonPropertyName("in_reply_to_id")] long? InReplyToId,
    [property: JsonPropertyName("path")] string? Path, [property: JsonPropertyName("line")] int? Line,
    [property: JsonPropertyName("original_line")] int? OriginalLine, [property: JsonPropertyName("commit_id")] string? CommitSha,
    string? Body, [property: JsonPropertyName("created_at")] DateTimeOffset CreatedAt, GitHubReviewCommentUser? User);
internal sealed record GitHubReviewCommentUser(string? Login);
internal sealed record ReleaseCandidateReviewView(Guid Id, Guid ReleaseCandidateId, string Decision, string Note, DateTimeOffset CreatedAt, Guid ReviewedByUserId);
internal sealed record RunnerWorkspaceSearchResult(int ScannedFiles, bool Truncated, IReadOnlyList<RunnerWorkspaceSearchMatch> Matches);
internal sealed record RunnerWorkspaceSearchMatch(string Path, int Line, string Excerpt);
internal sealed record SavedAITestPlanView(Guid Id, Guid WorkspaceRequestId, string BranchName, string CommitSha, string Summary, DateTimeOffset CreatedAt, Guid CreatedByUserId, bool CanDelete);
internal sealed record SavedAITestPlanDetail(SavedAITestPlanView Metadata, AITestPlan Plan);
internal sealed record WorkspaceRequestView(Guid Id, Guid ProjectId, Guid RequestedByUserId, string BranchName, string Status,
    DateTimeOffset CreatedAt, Guid? ReviewedByUserId, DateTimeOffset? ReviewedAt, string? ReviewNote, bool CanReview,
    string? CommitSha, string? ProvisioningError, DateTimeOffset? ProvisionedAt, bool CanCancel = false,
    Guid? DevelopmentRequestId = null, string? DevelopmentRequestTitle = null, string? DevelopmentRequestDescription = null,
    string? WorkspaceBranchName = null, bool CanDelete = false);

sealed record WebImageUpdateInput(Guid PackageId, bool Confirmation);
