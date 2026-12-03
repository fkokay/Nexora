using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class ForeignTradeReportEndpoints
{
    internal static RouteGroupBuilder MapForeignTradeReportEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/reports/cases", CasesAsync);
        group.MapGet("/reports/import-costs", ImportCostsAsync);
        group.MapGet("/reports/cost-types", CostTypesAsync);
        return group;
    }

    private static bool TryTenant(ClaimsPrincipal user, out Guid tenantId) => Guid.TryParse(user.FindFirstValue("tenant_id"), out tenantId);
    private static Guid? UserId(ClaimsPrincipal user) => Guid.TryParse(user.FindFirstValue("sub") ?? user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    private static async Task<bool> CanRead(ClaimsPrincipal user, Guid tenantId, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        var userId = UserId(user); var role = user.FindFirstValue("role");
        if (userId is null || role is null) return false;
        var definition = PlatformPermissionCatalog.Definitions.Single(x => x.Code == "erp.foreign-trade.read");
        return await authorizer.IsAllowedAsync(tenantId, userId.Value, role, new ResolvedPlatformPermission(definition,
            new Dictionary<string, string> { ["subject.userId"] = userId.Value.ToString("D"), ["subject.role"] = role,
                ["resource.type"] = definition.ResourceType, ["resource.tenantId"] = tenantId.ToString("D"), ["request.action"] = definition.Action }), ct);
    }

    private static async Task<IResult> CasesAsync(string? q, string? direction, string? status, ClaimsPrincipal user, TenantDbContext db,
        IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!TryTenant(user, out var tenantId) || !await CanRead(user, tenantId, authorizer, ct)) return Results.Forbid();
        var query = db.Set<ForeignTradeCase>().AsNoTracking().Where(x => x.TenantId == tenantId);
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(x => x.ReferenceCode.Contains(q) || (x.CustomsReference != null && x.CustomsReference.Contains(q)));
        if (!string.IsNullOrWhiteSpace(direction) && Enum.TryParse<ForeignTradeDirection>(direction, true, out var parsedDirection)) query = query.Where(x => x.Direction == parsedDirection);
        else if (!string.IsNullOrWhiteSpace(direction)) return Results.BadRequest(new { error = "Dış ticaret yönü geçersiz." });
        if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<ForeignTradeStatus>(status, true, out var parsedStatus)) query = query.Where(x => x.Status == parsedStatus);
        else if (!string.IsNullOrWhiteSpace(status)) return Results.BadRequest(new { error = "Durum geçersiz." });
        var rows = await query.OrderByDescending(x => x.UpdatedAt).ThenBy(x => x.ReferenceCode)
            .Select(x => new { x.Id, x.ReferenceCode, Direction = x.Direction.ToString(), Status = x.Status.ToString(), x.OriginCountryCode,
                x.DestinationCountryCode, x.CustomsReference, x.CurrencyCode, x.DeclaredValue, x.PlannedShipDate, x.ActualShipDate,
                x.PlannedArrivalDate, x.ActualArrivalDate, x.UpdatedAt }).ToListAsync(ct);
        return Results.Ok(rows);
    }

    private static async Task<IResult> ImportCostsAsync(string? q, DateOnly? fromDate, DateOnly? toDate, ClaimsPrincipal user, TenantDbContext db,
        IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!TryTenant(user, out var tenantId) || !await CanRead(user, tenantId, authorizer, ct)) return Results.Forbid();
        var query = from cost in db.ForeignTradeCostLines.AsNoTracking().Where(x => x.TenantId == tenantId)
                    join dossier in db.Set<ForeignTradeCase>().AsNoTracking() on new { cost.TenantId, Id = cost.ForeignTradeCaseId } equals new { dossier.TenantId, dossier.Id }
                    join invoice in db.PurchaseInvoiceDrafts.AsNoTracking() on new { cost.TenantId, Id = cost.PurchaseInvoiceDraftId } equals new { invoice.TenantId, invoice.Id }
                    join supplier in db.CustomerAccounts.AsNoTracking() on new { cost.TenantId, Id = cost.SupplierId } equals new { supplier.TenantId, supplier.Id }
                    select new { cost.Id, CaseCode = dossier.ReferenceCode, Direction = dossier.Direction.ToString(), InvoiceNumber = invoice.InvoiceNumber,
                        invoice.InvoiceDate, Supplier = supplier.Name, CostType = cost.CostType.ToString(), cost.CurrencyCode, cost.AmountTransaction,
                        cost.ExchangeRate, cost.AmountBase, cost.LinkedAt };
        query = query.Where(x => x.Direction == ForeignTradeDirection.Import.ToString());
        if (fromDate.HasValue) query = query.Where(x => x.InvoiceDate >= fromDate.Value);
        if (toDate.HasValue) query = query.Where(x => x.InvoiceDate <= toDate.Value);
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(x => x.CaseCode.Contains(q) || x.InvoiceNumber.Contains(q) || x.Supplier.Contains(q));
        return Results.Ok(await query.OrderByDescending(x => x.InvoiceDate).ThenBy(x => x.CaseCode).ToListAsync(ct));
    }

    private static async Task<IResult> CostTypesAsync(ClaimsPrincipal user, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!TryTenant(user, out var tenantId) || !await CanRead(user, tenantId, authorizer, ct)) return Results.Forbid();
        return Results.Ok(Enum.GetValues<ForeignTradeCostType>().Select(value => new { code = value.ToString(), id = (int)value }));
    }
}
