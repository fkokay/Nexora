using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>Hizmet kartları (StockItemKind.Service) stok hareketi yaratamaz; yalnızca fatura/teklif/sipariş satırlarında kullanılır.</summary>
public static class StockItemKindGuard
{
    public const string Message = "Hizmet kartları stok hareketi oluşturamaz; yalnızca fatura satırlarında kullanılabilir.";

    public static async Task<bool> HasMovementOrDocumentUsageAsync(TenantDbContext db, Guid tenantId, Guid stockItemId)
        => await db.InventoryTransactions.AnyAsync(x => x.TenantId == tenantId && x.StockItemId == stockItemId)
           || await HasDocumentUsageAsync(db, tenantId, stockItemId);

    /// <summary>
    /// Why an existing goods card cannot become a service card; null when it can. Manual stock movements may stay (they are never
    /// changed) once every warehouse and location balance is zero. A card used by any document is refused: voiding that document
    /// later would have to write a stock movement for a service card.
    /// </summary>
    public static async Task<string?> GoodsToServiceBlockerAsync(TenantDbContext db, Guid tenantId, Guid stockItemId)
    {
        var movements = db.InventoryTransactions.Where(x => x.TenantId == tenantId && x.StockItemId == stockItemId);
        if (await HasDocumentUsageAsync(db, tenantId, stockItemId)
            || await movements.AnyAsync(x => x.SalesDeliveryLineId != null || x.SalesReturnLineId != null || x.PurchaseReceiptLineId != null
                || x.StandaloneSalesDeliveryLineId != null || x.StandalonePurchaseReceiptLineId != null || x.SupplierReturnLineId != null
                || x.ManufacturingOrderId != null || x.InventoryTransferId != null))
            return "Belge satırında veya belgeden doğan stok hareketinde kullanılan kart Hizmet'e çevrilemez; yeni bir hizmet kartı açıp bu kartı pasifleştirin.";
        var open = await movements.GroupBy(x => new { x.WarehouseId, x.StorageLocationId })
            .Select(g => g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity))
            .ToListAsync();
        return open.Any(x => x != 0m)
            ? "Depoda bakiyesi olan kart Hizmet'e çevrilemez; önce her depo ve konumdaki bakiyeyi stok çıkışı veya ters kayıtla sıfırlayın."
            : null;
    }

    private static async Task<bool> HasDocumentUsageAsync(TenantDbContext db, Guid tenantId, Guid stockItemId)
        => await db.StandaloneSalesDeliveryLines.AnyAsync(x => x.StockItemId == stockItemId)
           || await db.StandalonePurchaseReceiptLines.AnyAsync(x => x.StockItemId == stockItemId)
           || await db.SalesQuoteLines.AnyAsync(x => x.StockItemId == stockItemId)
           || await db.SalesOrderLines.AnyAsync(x => x.StockItemId == stockItemId)
           || await db.SalesInvoiceLines.AnyAsync(x => x.StockItemId == stockItemId)
           || await db.PurchaseOrderLines.AnyAsync(x => x.StockItemId == stockItemId)
           || await db.PurchaseInvoiceLines.AnyAsync(x => x.StockItemId == stockItemId)
           || await db.BillOfMaterialLines.AnyAsync(x => x.ComponentStockItemId == stockItemId);

    /// <summary>Verilen kartlar arasında hizmet olan varsa kodunu döndürür; yoksa null.</summary>
    public static async Task<string?> FindServiceCodeAsync(TenantDbContext db, Guid tenantId, IEnumerable<Guid> stockItemIds)
    {
        var ids = stockItemIds.Distinct().ToList();
        if (ids.Count == 0) return null;
        return await db.StockItems.AsNoTracking()
            .Where(x => x.TenantId == tenantId && ids.Contains(x.Id) && x.ItemKind == StockItemKind.Service)
            .Select(x => x.Code).FirstOrDefaultAsync();
    }

    public static IResult Reject(string code) => Results.ValidationProblem(new Dictionary<string, string[]>
    {
        ["stockItemId"] = [$"{code}: {Message}"]
    });
}
