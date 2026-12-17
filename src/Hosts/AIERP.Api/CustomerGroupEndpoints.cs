using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

/// <summary>Cari grupları.</summary>
public static class CustomerGroupEndpoints
{
    public static void MapCustomerGroupEndpoints(this WebApplication app)
    {
        var customerGroups = app.MapGroup("/api/customer-groups").WithTags("Cari Grupları").RequireAuthorization();
        customerGroups.MapGet("/", async (ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var items = await db.CustomerGroups.AsNoTracking().Where(x => x.TenantId == tenantId)
                .OrderBy(x => x.Name).Select(x => new CustomerGroupView(x.Id, x.Code, x.Name, x.IsActive)).ToListAsync();
            return Results.Ok(items);
        });
        customerGroups.MapPost("/", async (CustomerGroupWriteRequest request, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var code = request.Code?.Trim().ToUpperInvariant() ?? ""; var name = request.Name?.Trim() ?? "";
            var errors = new Dictionary<string, string[]>();
            if (code.Length is 0 or > 40) errors["code"] = ["Grup kodu zorunludur ve en fazla 40 karakter olabilir."];
            if (name.Length is 0 or > 120) errors["name"] = ["Grup adı zorunludur ve en fazla 120 karakter olabilir."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await db.CustomerGroups.AnyAsync(x => x.TenantId == tenantId && x.Code == code)) return Results.Conflict(new { error = "Bu grup kodu bu firmada zaten kullanılıyor." });
            var group = new CustomerGroup { TenantId = tenantId, Code = code, Name = name };
            db.CustomerGroups.Add(group);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "customer-group.created", Resource = code });
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Results.Conflict(new { error = "Bu grup kodu bu firmada zaten kullanılıyor." }); }
            return Results.Created($"/api/customer-groups/{group.Id}", new CustomerGroupView(group.Id, group.Code, group.Name, group.IsActive));
        });
        customerGroups.MapPut("/{id:guid}", async (Guid id, CustomerGroupWriteRequest request, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var group = await db.CustomerGroups.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id);
            if (group is null) return Results.NotFound();
            var code = request.Code?.Trim().ToUpperInvariant() ?? ""; var name = request.Name?.Trim() ?? "";
            var errors = new Dictionary<string, string[]>();
            if (code.Length is 0 or > 40) errors["code"] = ["Grup kodu zorunludur ve en fazla 40 karakter olabilir."];
            if (name.Length is 0 or > 120) errors["name"] = ["Grup adı zorunludur ve en fazla 120 karakter olabilir."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await db.CustomerGroups.AnyAsync(x => x.TenantId == tenantId && x.Id != id && x.Code == code))
                return Results.Conflict(new { error = "Bu grup kodu bu firmada zaten kullanılıyor." });
            group.Code = code; group.Name = name;
            if (request.IsActive is { } active && group.IsActive != active)
            {
                group.IsActive = active;
                db.AuditEvents.Add(StatusAudit(group, GetUserId(principal)));
            }
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "customer-group.updated", Resource = code });
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Results.Conflict(new { error = "Bu grup kodu bu firmada zaten kullanılıyor." }); }
            return Results.Ok(new CustomerGroupView(group.Id, group.Code, group.Name, group.IsActive));
        });
        customerGroups.MapPatch("/{id:guid}/status", async (Guid id, CustomerGroupStatusRequest request, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            if (request.IsActive is not { } active)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["isActive"] = ["Aktif veya pasif durumu belirtilmelidir."] });
            var group = await db.CustomerGroups.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (group is null) return Results.NotFound();
            if (group.IsActive != active)
            {
                group.IsActive = active;
                db.AuditEvents.Add(StatusAudit(group, GetUserId(principal)));
                await db.SaveChangesAsync(ct);
            }
            return Results.Ok(new CustomerGroupView(group.Id, group.Code, group.Name, group.IsActive));
        });
        customerGroups.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var group = await db.CustomerGroups.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id);
            if (group is null) return Results.NotFound();
            if (await db.CustomerAccounts.AnyAsync(x => x.TenantId == tenantId && x.GroupId == id))
                return Results.Conflict(new { error = "Bu gruba bağlı cari kartları var. Önce bu kartları başka bir gruba taşıyın veya grup alanını boşaltın." });
            db.CustomerGroups.Remove(group);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "customer-group.deleted", Resource = group.Code });
            await db.SaveChangesAsync();
            return Results.NoContent();
        });
    }

    private static AuditEvent StatusAudit(CustomerGroup group, Guid? userId) => new()
    {
        TenantId = group.TenantId, UserId = userId,
        Action = group.IsActive ? "customer-group.activated" : "customer-group.deactivated", Resource = group.Code
    };
    private static bool TryGetTenantId(ClaimsPrincipal principal, out Guid tenantId) => Guid.TryParse(principal.FindFirstValue("tenant_id"), out tenantId);
    private static Guid? GetUserId(ClaimsPrincipal principal) => Guid.TryParse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id) ? id : null;
    private static bool IsUniqueViolation(DbUpdateException exception) => exception.InnerException is SqlException { Number: 2601 or 2627 };
}
