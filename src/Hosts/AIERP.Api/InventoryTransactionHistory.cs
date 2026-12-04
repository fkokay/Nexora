using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Movement history reads (card route and per-warehouse route): the stable newest-first order, the source document of each
/// movement and the running balance after it. Every lookup is tenant-scoped.
/// </summary>
internal static class InventoryTransactionHistory
{
    /// <summary>Newest first; the id breaks ties so paging and the running balance use one total order.</summary>
    internal static IOrderedQueryable<InventoryTransaction> NewestFirst(IQueryable<InventoryTransaction> query) =>
        query.OrderByDescending(x => x.EntryDate).ThenByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id);

    /// <summary>
    /// The base-unit balance after each movement of the page (same order as <paramref name="movements"/>): the balance after
    /// the page's newest movement is the total of all movements minus the movements on earlier (newer) pages; each older
    /// movement's balance is the newer one's minus the newer movement's signed quantity.
    /// </summary>
    internal static async Task<decimal[]> BalancesAsync(IQueryable<InventoryTransaction> query, int page, int pageSize, IReadOnlyList<InventoryTransaction> movements)
    {
        var balances = new decimal[movements.Count];
        if (movements.Count == 0) return balances;
        var total = await query.SumAsync(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity);
        var first = movements[0];
        var newer = await query.Where(x => x.EntryDate > first.EntryDate || (x.EntryDate == first.EntryDate && x.CreatedAt > first.CreatedAt))
            .SumAsync(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity);
        // Rows sharing the entry date and creation time are ordered by id in SQL (not .NET) order, so resolve ties by that same ordering.
        var sameMoment = await NewestFirst(query.Where(x => x.EntryDate == first.EntryDate && x.CreatedAt == first.CreatedAt)).ToListAsync();
        foreach (var row in sameMoment)
        {
            if (row.Id == first.Id) break;
            newer += Signed(row);
        }
        var balance = total - newer;
        for (var i = 0; i < movements.Count; i++)
        {
            balances[i] = balance;
            balance -= Signed(movements[i]);
        }
        return balances;
    }

    /// <summary>
    /// Lot / serial allocations of the page's movements, grouped in memory (a grouped projection into lists does not translate
    /// on every provider).
    /// </summary>
    internal static async Task<Dictionary<Guid, IReadOnlyList<InventoryTrackingAllocationView>>> AllocationsAsync(TenantDbContext db, Guid tenantId,
        IReadOnlyList<InventoryTransaction> movements)
    {
        var ids = movements.Select(x => x.Id).ToArray();
        var traces = await db.InventoryTransactionTraces.AsNoTracking()
            .Where(x => x.TenantId == tenantId && ids.Contains(x.InventoryTransactionId))
            .OrderBy(x => x.TrackingCode).ThenBy(x => x.Id)
            .Select(x => new { x.InventoryTransactionId, x.TrackingCode, x.Quantity, x.ExpiryDate }).ToListAsync();
        return traces.GroupBy(x => x.InventoryTransactionId).ToDictionary(g => g.Key,
            g => (IReadOnlyList<InventoryTrackingAllocationView>)g.Select(x => new InventoryTrackingAllocationView(x.TrackingCode, x.Quantity, x.ExpiryDate)).ToList());
    }

    private static decimal Signed(InventoryTransaction movement) => movement.Direction == InventoryDirection.Receipt ? movement.Quantity : -movement.Quantity;

    /// <summary>The source document (type, header id, code) of each movement that has one.</summary>
    internal static async Task<Dictionary<Guid, (string Type, Guid Id, string Code)>> DocumentsAsync(TenantDbContext db, Guid tenantId,
        IReadOnlyList<InventoryTransaction> movements)
    {
        var result = new Dictionary<Guid, (string Type, Guid Id, string Code)>();
        static Guid[] Ids(IEnumerable<Guid?> ids) => ids.Where(x => x.HasValue).Select(x => x!.Value).Distinct().ToArray();

        var deliveryLines = Ids(movements.Select(x => x.SalesDeliveryLineId));
        var deliveries = deliveryLines.Length == 0 ? new() : await db.SalesDeliveryLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && deliveryLines.Contains(x.Id))
            .Select(x => new { x.Id, HeaderId = x.DeliveryId, x.Delivery.Code }).ToDictionaryAsync(x => x.Id, x => (x.HeaderId, x.Code));
        var standaloneDeliveryLines = Ids(movements.Select(x => x.StandaloneSalesDeliveryLineId));
        var standaloneDeliveries = standaloneDeliveryLines.Length == 0 ? new() : await db.StandaloneSalesDeliveryLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && standaloneDeliveryLines.Contains(x.Id))
            .Select(x => new { x.Id, HeaderId = x.DeliveryId, x.Delivery.Code }).ToDictionaryAsync(x => x.Id, x => (x.HeaderId, x.Code));
        var receiptLines = Ids(movements.Select(x => x.PurchaseReceiptLineId));
        var receipts = receiptLines.Length == 0 ? new() : await db.PurchaseReceiptLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && receiptLines.Contains(x.Id))
            .Select(x => new { x.Id, HeaderId = x.ReceiptId, x.Receipt.Code }).ToDictionaryAsync(x => x.Id, x => (x.HeaderId, x.Code));
        var standaloneReceiptLines = Ids(movements.Select(x => x.StandalonePurchaseReceiptLineId));
        var standaloneReceipts = standaloneReceiptLines.Length == 0 ? new() : await db.StandalonePurchaseReceiptLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && standaloneReceiptLines.Contains(x.Id))
            .Select(x => new { x.Id, HeaderId = x.ReceiptId, x.Receipt.Code }).ToDictionaryAsync(x => x.Id, x => (x.HeaderId, x.Code));
        var salesReturnLines = Ids(movements.Select(x => x.SalesReturnLineId));
        var salesReturns = salesReturnLines.Length == 0 ? new() : await db.SalesReturnLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && salesReturnLines.Contains(x.Id))
            .Select(x => new { x.Id, HeaderId = x.SalesReturnId, x.SalesReturn.Code }).ToDictionaryAsync(x => x.Id, x => (x.HeaderId, x.Code));
        var supplierReturnLines = Ids(movements.Select(x => x.SupplierReturnLineId));
        var supplierReturns = supplierReturnLines.Length == 0 ? new() : await db.SupplierReturnLines.AsNoTracking()
            .Where(x => x.TenantId == tenantId && supplierReturnLines.Contains(x.Id))
            .Select(x => new { x.Id, HeaderId = x.SupplierReturnId, x.SupplierReturn.Code }).ToDictionaryAsync(x => x.Id, x => (x.HeaderId, x.Code));
        var orderIds = Ids(movements.Select(x => x.ManufacturingOrderId));
        var orders = orderIds.Length == 0 ? new() : await db.ManufacturingOrders.AsNoTracking()
            .Where(x => x.TenantId == tenantId && orderIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Code);
        var transferIds = Ids(movements.Select(x => x.InventoryTransferId));
        var transfers = transferIds.Length == 0 ? new() : await db.InventoryTransfers.AsNoTracking()
            .Where(x => x.TenantId == tenantId && transferIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Code);

        foreach (var movement in movements)
        {
            (string, Guid, string)? document =
                movement.SalesDeliveryLineId is { } a && deliveries.TryGetValue(a, out var d) ? ("SalesDelivery", d.HeaderId, d.Code)
                : movement.StandaloneSalesDeliveryLineId is { } b && standaloneDeliveries.TryGetValue(b, out var sd) ? ("StandaloneSalesDelivery", sd.HeaderId, sd.Code)
                : movement.PurchaseReceiptLineId is { } c && receipts.TryGetValue(c, out var r) ? ("PurchaseReceipt", r.HeaderId, r.Code)
                : movement.StandalonePurchaseReceiptLineId is { } e && standaloneReceipts.TryGetValue(e, out var sr) ? ("StandalonePurchaseReceipt", sr.HeaderId, sr.Code)
                : movement.SalesReturnLineId is { } f && salesReturns.TryGetValue(f, out var ret) ? ("SalesReturn", ret.HeaderId, ret.Code)
                : movement.SupplierReturnLineId is { } g && supplierReturns.TryGetValue(g, out var sup) ? ("SupplierReturn", sup.HeaderId, sup.Code)
                : movement.ManufacturingOrderId is { } h && orders.TryGetValue(h, out var order) ? ("ManufacturingOrder", h, order)
                : movement.InventoryTransferId is { } i && transfers.TryGetValue(i, out var transfer) ? ("InventoryTransfer", i, transfer)
                : null;
            if (document is { } found) result[movement.Id] = found;
        }
        return result;
    }
}
