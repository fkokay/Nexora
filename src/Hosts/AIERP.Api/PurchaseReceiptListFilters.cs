using AIERP.Platform.Domain;

internal static class PurchaseReceiptListFilters
{
    internal static IQueryable<PurchaseReceipt> Apply(IQueryable<PurchaseReceipt> source, Guid tenantId, string? search,
        Guid? supplierId, Guid? warehouseId, PurchaseReceiptStatus? status, DateOnly? dateFrom, DateOnly? dateTo)
    {
        var query = source.Where(x => x.TenantId == tenantId);
        if (!string.IsNullOrEmpty(search)) query = query.Where(x => x.Code.Contains(search) || x.PurchaseOrder.Code.Contains(search)
            || x.Warehouse.Name.Contains(search) || x.PurchaseOrder.Supplier.Name.Contains(search));
        if (supplierId is { } supplier) query = query.Where(x => x.PurchaseOrder.SupplierId == supplier);
        if (warehouseId is { } warehouse) query = query.Where(x => x.WarehouseId == warehouse);
        if (status is { } receiptStatus) query = query.Where(x => x.Status == receiptStatus);
        if (dateFrom is { } first) query = query.Where(x => x.ReceiptDate >= first);
        if (dateTo is { } last) query = query.Where(x => x.ReceiptDate <= last);
        return query;
    }
}
