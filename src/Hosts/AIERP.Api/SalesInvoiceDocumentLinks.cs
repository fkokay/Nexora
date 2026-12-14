using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>Enrich only the current invoice page, checking the same resource and route as the destination documents.</summary>
internal static class SalesInvoiceDocumentLinks
{
    internal static async Task<List<SalesInvoiceSummary>> ApplyAsync(List<SalesInvoiceSummary> rows, TenantDbContext db,
        IPlatformPermissionAuthorizer authorizer, Guid tenantId, Guid userId, string role, CancellationToken ct)
    {
        var orderIds = rows.Where(x => x.OrderId.HasValue).Select(x => x.OrderId!.Value).Distinct().ToArray();
        var regularIds = rows.Where(x => x.DeliveryId.HasValue).Select(x => x.DeliveryId!.Value).Distinct().ToArray();
        var standaloneIds = rows.Where(x => !x.DeliveryId.HasValue && x.DeliveryDocumentId.HasValue)
            .Select(x => x.DeliveryDocumentId!.Value).Distinct().ToArray();
        var checks = new List<(string Kind, Guid Id, ResolvedPlatformPermission Permission)>();
        void Check(string kind, Guid id, string? status = null, Guid? customerId = null)
        {
            var idText = id.ToString("D");
            var path = $"/api/sales/{kind}/{idText}/document";
            if (id == Guid.Empty || !PlatformPermissionCatalog.TryResolve(path, "GET", $"/api/sales/{kind}/{{id:guid}}/document",
                new Dictionary<string, string?> { ["id"] = idText }, tenantId, userId, role, out var permission) || permission is null) return;
            var attributes = new Dictionary<string, string>(permission.Attributes, StringComparer.OrdinalIgnoreCase);
            if (!string.Equals(role, "TenantAdmin", StringComparison.Ordinal))
            {
                // Match PermissionAuthorizationHandler: sales deliveries receive attributes only for standalone records.
                if (status is not null) attributes["resource.status"] = status;
                if (customerId.HasValue) attributes["resource.customerId"] = customerId.Value.ToString("D");
            }
            checks.Add((kind, id, permission with { Attributes = attributes }));
        }
        if (orderIds.Length > 0)
        {
            var orders = await db.SalesOrders.AsNoTracking().Where(x => x.TenantId == tenantId && orderIds.Contains(x.Id))
                .Select(x => new { x.Id, x.Status, x.CustomerId }).ToListAsync(ct);
            foreach (var order in orders) Check("orders", order.Id, order.Status.ToString(), order.CustomerId);
        }
        if (regularIds.Length > 0)
        {
            var deliveries = await db.SalesDeliveries.AsNoTracking()
                .Where(x => x.TenantId == tenantId && regularIds.Contains(x.Id) && x.Status != SalesDeliveryStatus.Deleted)
                .Select(x => x.Id).ToListAsync(ct);
            foreach (var id in deliveries) Check("deliveries", id);
        }
        if (standaloneIds.Length > 0)
        {
            var deliveries = await db.StandaloneSalesDeliveries.AsNoTracking().Where(x => x.TenantId == tenantId && standaloneIds.Contains(x.Id))
                .Select(x => new { x.Id, x.Status, x.CustomerId }).ToListAsync(ct);
            foreach (var delivery in deliveries) Check("deliveries", delivery.Id, delivery.Status.ToString(), delivery.CustomerId);
        }
        var allowed = checks.Count == 0 ? Array.Empty<bool>() : await authorizer.IsAllowedManyAsync(tenantId, userId, role,
            checks.Select(x => x.Permission).ToList(), ct);
        var targets = checks.Where((_, i) => allowed[i]).Select(x => (x.Kind, x.Id)).ToHashSet();
        return rows.Select(x => x with
        {
            OrderDocumentId = x.OrderId is { } order && targets.Contains(("orders", order)) ? order : null,
            DeliveryDocumentId = x.DeliveryDocumentId is { } delivery && targets.Contains(("deliveries", delivery)) ? delivery : null,
        }).ToList();
    }
}
