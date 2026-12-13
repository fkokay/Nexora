using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

/// <summary>Denetim kayıtları ve saklama süresi; yalnız firma yöneticisi.</summary>
public static class AuditEndpoints
{
    public static void MapAuditEndpoints(this WebApplication app)
    {
        app.MapGet("/api/audit-events", async (ClaimsPrincipal principal, TenantDbContext db, PlatformDbContext platformDb, int page = 1, int pageSize = 50, DateOnly? from = null, DateOnly? to = null, string? q = null) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            if (principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            if (from is { } fromDate && to is { } toDate && fromDate > toDate)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["to"] = ["Bitiş tarihi başlangıç tarihinden önce olamaz."] });
            if (to == DateOnly.MaxValue) return Results.ValidationProblem(new Dictionary<string, string[]> { ["to"] = ["Bitiş tarihi desteklenen son günden önce olmalıdır."] });
            page = Math.Clamp(page, 1, 1_000_000); pageSize = Math.Clamp(pageSize, 1, 100);
            q = string.IsNullOrWhiteSpace(q) ? null : q.Trim();
            if (q?.Length > 120) return Results.ValidationProblem(new Dictionary<string, string[]> { ["q"] = ["Arama en fazla 120 karakter olabilir."] });
            var query = db.AuditEvents.AsNoTracking().Where(x => x.TenantId == tenantId);
            if (from is { } start) query = query.Where(x => x.OccurredAt >= new DateTimeOffset(start.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc)));
            if (to is { } end) query = query.Where(x => x.OccurredAt <= new DateTimeOffset(end.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc)));
            if (q is not null) query = query.Where(x => x.Action.Contains(q) || x.Resource.Contains(q));
            var total = await query.CountAsync();
            var rows = await query.OrderByDescending(x => x.OccurredAt).ThenByDescending(x => x.Id)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .Select(x => new
                {
                    x.Id, x.Action, x.Resource, x.UserId, x.OccurredAt
                }).ToListAsync();
            var userIds = rows.Where(x => x.UserId.HasValue).Select(x => x.UserId!.Value).Distinct().ToArray();
            var userNames = await platformDb.Users.AsNoTracking().Where(x => userIds.Contains(x.Id))
                .ToDictionaryAsync(x => x.Id, x => x.DisplayName);
            var items = rows.Select(x => new AuditEventView(x.Id, x.Action, AuditResourceSanitizer.Sanitize(x.Resource), x.UserId,
                x.UserId is { } userId ? userNames.GetValueOrDefault(userId) : null, x.OccurredAt)).ToList();
            return Results.Ok(new AuditEventPage(items, page, pageSize, total));
        }).RequireAuthorization();

        var auditRetention = app.MapGroup("/api/audit-retention").RequireAuthorization();
        auditRetention.MapGet("/", async (ClaimsPrincipal principal, PlatformDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId) || principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var settings = await db.Tenants.AsNoTracking().Where(x => x.Id == tenantId)
                .Select(x => new AuditRetentionPolicyView(x.AuditRetentionDays, 30, 3650, x.AuditLastPurgeAt)).SingleOrDefaultAsync();
            return settings is null ? Results.NotFound() : Results.Ok(settings);
        });
        auditRetention.MapPut("/", async (AuditRetentionPolicyWriteRequest request, ClaimsPrincipal principal, PlatformDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId) || principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            if (request.RetentionDays is < 30 or > 3650)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["retentionDays"] = ["Saklama süresi 30 ile 3650 gün arasında olmalıdır."] });
            await using var transaction = await db.Database.BeginTransactionAsync();
            var tenant = await db.Tenants.FromSqlInterpolated($"SELECT * FROM [dbo].[Tenants] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {tenantId}").SingleOrDefaultAsync();
            if (tenant is null) return Results.NotFound();
            var previous = tenant.AuditRetentionDays;
            if (previous != request.RetentionDays)
            {
                tenant.AuditRetentionDays = request.RetentionDays;
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal),
                    Action = "audit.retention.updated", Resource = $"days={previous}->{request.RetentionDays}" });
                await db.SaveChangesAsync();
            }
            await transaction.CommitAsync();
            return Results.Ok(new AuditRetentionPolicyView(tenant.AuditRetentionDays, 30, 3650, tenant.AuditLastPurgeAt));
        });
    }

    private static bool TryGetTenantId(ClaimsPrincipal principal, out Guid tenantId) => Guid.TryParse(principal.FindFirstValue("tenant_id"), out tenantId);
    private static Guid? GetUserId(ClaimsPrincipal principal) => Guid.TryParse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id) ? id : null;
}
