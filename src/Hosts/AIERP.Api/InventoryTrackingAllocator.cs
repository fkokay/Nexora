using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal sealed record SalesTrackingDemand(int LineNumber, StockItem Item, decimal Quantity, Guid? StorageLocationId = null);

internal static class InventoryTrackingAllocator
{
    // Build the whole outgoing sales trace plan before mutating reservations or creating a document.
    // A routed location is more specific than warehouse-wide availability; process it first so
    // aggregate allocation never consumes stock needed by a line tied to a location.
    internal static async Task<(Dictionary<int, List<InventoryTrackingAllocationRequest>> Lines, string? MissingStockCode)> PlanSalesAsync(
        TenantDbContext db, Guid tenantId, Guid warehouseId, DateOnly movementDate,
        IEnumerable<SalesTrackingDemand> demands, CancellationToken ct)
    {
        var result = new Dictionary<int, List<InventoryTrackingAllocationRequest>>();
        var reservedSerials = new HashSet<(Guid Stock, string Tracking)>();
        var byWarehouse = new Dictionary<(Guid Stock, string Tracking, DateOnly? Expiry), decimal>();
        var byLocation = new Dictionary<(Guid Location, Guid Stock, string Tracking, DateOnly? Expiry), decimal>();
        foreach (var demand in demands.OrderByDescending(x => x.StorageLocationId.HasValue).ThenBy(x => x.LineNumber))
        {
            var item = demand.Item;
            var scope = demand.StorageLocationId;
            var allocations = await AllocateAsync(db, tenantId, warehouseId, item, demand.Quantity, scope, movementDate,
                (tracking, expiry) => item.TrackingMode == InventoryTrackingMode.Serial
                    ? (reservedSerials.Contains((item.Id, tracking.ToUpperInvariant())) ? 1m : 0m)
                    : scope is { } location
                        ? byLocation.GetValueOrDefault((location, item.Id, tracking.ToUpperInvariant(), expiry))
                        : byWarehouse.GetValueOrDefault((item.Id, tracking.ToUpperInvariant(), expiry)), ct);
            if (allocations is null) return ([], item.Code);
            result.Add(demand.LineNumber, allocations);
            foreach (var allocation in allocations)
            {
                var tracking = allocation.TrackingCode.ToUpperInvariant();
                if (item.TrackingMode == InventoryTrackingMode.Serial)
                {
                    reservedSerials.Add((item.Id, tracking));
                    continue;
                }
                var key = (item.Id, tracking, allocation.ExpiryDate);
                byWarehouse[key] = byWarehouse.GetValueOrDefault(key) + allocation.Quantity;
                if (scope is { } location)
                {
                    var locationKey = (location, item.Id, tracking, allocation.ExpiryDate);
                    byLocation[locationKey] = byLocation.GetValueOrDefault(locationKey) + allocation.Quantity;
                }
            }
        }
        return (result, null);
    }

    // Transfers and supplier returns do not pass a customer-outbound date; their existing expiry
    // behavior is preserved so users can move or return expired inventory.
    internal static async Task<List<InventoryTrackingAllocationRequest>?> AllocateAsync(
        TenantDbContext db, Guid tenantId, Guid warehouseId, StockItem item, decimal quantity, Guid? storageLocationId = null,
        DateOnly? salesMovementDate = null, Func<string, DateOnly?, decimal>? pendingOutbound = null, CancellationToken ct = default)
    {
        if (item.TrackingMode == InventoryTrackingMode.None) return [];
        var stock = await (from trace in db.InventoryTransactionTraces.AsNoTracking()
            join movement in db.InventoryTransactions.AsNoTracking()
                on new { trace.TenantId, trace.InventoryTransactionId } equals new { movement.TenantId, InventoryTransactionId = movement.Id }
            where trace.TenantId == tenantId && movement.WarehouseId == warehouseId && trace.StockItemId == item.Id
                && (storageLocationId == null || movement.StorageLocationId == storageLocationId)
                && (salesMovementDate == null || trace.ExpiryDate == null || trace.ExpiryDate >= salesMovementDate)
            group new { trace, movement } by new { trace.TrackingCode, trace.ExpiryDate } into groupRows
            select new { groupRows.Key.TrackingCode, groupRows.Key.ExpiryDate,
                Quantity = groupRows.Sum(x => x.movement.Direction == InventoryDirection.Receipt ? x.trace.Quantity : -x.trace.Quantity) })
            .Where(x => x.Quantity > 0m).OrderBy(x => x.ExpiryDate).ThenBy(x => x.TrackingCode).ToListAsync(ct);
        var allocations = new List<InventoryTrackingAllocationRequest>();
        var remaining = quantity;
        var saleSerials = salesMovementDate.HasValue && item.TrackingMode == InventoryTrackingMode.Serial
            ? new HashSet<string>(StringComparer.OrdinalIgnoreCase) : null;
        foreach (var row in stock)
        {
            var pending = pendingOutbound?.Invoke(row.TrackingCode, row.ExpiryDate) ?? 0m;
            // A serial identifies one physical unit, not an expiry-dated batch. Do not sell
            // malformed historical serial rows or spend this identity twice in one document.
            if (saleSerials is not null && (row.ExpiryDate is not null || pending > 0m || !saleSerials.Add(row.TrackingCode)))
                continue;
            var available = row.Quantity - pending;
            var take = item.TrackingMode == InventoryTrackingMode.Serial ? Math.Min(1m, available) : Math.Min(remaining, available);
            if (take <= 0m) continue;
            if (item.TrackingMode == InventoryTrackingMode.Serial && take != 1m) return null;
            allocations.Add(new InventoryTrackingAllocationRequest(row.TrackingCode, take, row.ExpiryDate));
            remaining -= take;
            if (remaining <= 0m) break;
        }
        return remaining == 0m ? allocations : null;
    }
}
