using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

internal sealed record RequestEntryPolicySettings(bool SalesCustomerRequired, bool SalesEstimatedUnitPriceRequired,
    bool PurchaseSupplierRequired, bool PurchaseEstimatedUnitPriceRequired, bool PurchaseProjectRequired);

internal sealed record RequestEntryPolicyWrite(bool? SalesCustomerRequired, bool? SalesEstimatedUnitPriceRequired,
    bool? PurchaseSupplierRequired, bool? PurchaseEstimatedUnitPriceRequired, bool? PurchaseProjectRequired);

internal static class RequestEntryPolicyEndpoints
{
    internal const string Route = "/api/settings/request-entry-policy";
    private static readonly RequestEntryPolicySettings Defaults = new(true, false, false, false, false);

    internal static void MapRequestEntryPolicyEndpoints(this WebApplication app)
    {
        var policy = app.MapGroup(Route).RequireAuthorization().WithTags("Firma Ayarları");
        policy.MapGet("", async (ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            return Results.Ok(await GetPolicyAsync(db, tenantId, ct));
        });
        policy.MapPut("", async (RequestEntryPolicyWrite body, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct) =>
        {
            if (principal.FindFirstValue("role") != "TenantAdmin"
                || !Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)
                || !Guid.TryParse(principal.FindFirstValue("sub"), out var userId))
                return Results.Forbid();
            if (body is not (true or false, true or false, true or false, true or false, true or false))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["policy"] = ["Beş ayarın da değeri belirtilmelidir."] });

            await using var transaction = db.Database.IsSqlServer() ? await db.Database.BeginTransactionAsync(ct) : null;
            var policies = db.Set<TenantRequestEntryPolicy>();
            var row = db.Database.IsSqlServer()
                ? await policies.FromSqlInterpolated($"SELECT * FROM [dbo].[TenantRequestEntryPolicies] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId}").SingleOrDefaultAsync(ct)
                : await policies.SingleOrDefaultAsync(x => x.TenantId == tenantId, ct);
            if (row is null)
            {
                row = new TenantRequestEntryPolicy { TenantId = tenantId };
                policies.Add(row);
            }
            row.SalesCustomerRequired = body.SalesCustomerRequired!.Value;
            row.SalesEstimatedUnitPriceRequired = body.SalesEstimatedUnitPriceRequired!.Value;
            row.PurchaseSupplierRequired = body.PurchaseSupplierRequired!.Value;
            row.PurchaseEstimatedUnitPriceRequired = body.PurchaseEstimatedUnitPriceRequired!.Value;
            row.PurchaseProjectRequired = body.PurchaseProjectRequired!.Value;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "request-entry-policy.updated", Resource = "request-entry-policy" });
            await db.SaveChangesAsync(ct);
            if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(ToSettings(row));
        });
    }

    internal static async Task<RequestEntryPolicySettings> GetPolicyAsync(TenantDbContext db, Guid tenantId, CancellationToken ct)
    {
        var row = await db.Set<TenantRequestEntryPolicy>().AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId, ct);
        return row is null ? Defaults : ToSettings(row);
    }

    internal static string? EstimatedPriceError(decimal? price, bool required) => price switch
    {
        null when required => "Tahmini birim fiyat girilmelidir.",
        { } value when value < 0 || value > 99999999999999.9999m || decimal.Round(value, 4) != value =>
            "Tahmini birim fiyat negatif olamaz, en fazla dört ondalık basamak içerebilir ve desteklenen sınırı aşamaz.",
        _ => null
    };

    private static RequestEntryPolicySettings ToSettings(TenantRequestEntryPolicy x) => new(
        x.SalesCustomerRequired, x.SalesEstimatedUnitPriceRequired, x.PurchaseSupplierRequired, x.PurchaseEstimatedUnitPriceRequired, x.PurchaseProjectRequired);
}
