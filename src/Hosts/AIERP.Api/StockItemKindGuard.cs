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
