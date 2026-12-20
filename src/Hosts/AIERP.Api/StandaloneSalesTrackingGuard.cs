using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal sealed class StandaloneSalesTrackingGuard(TenantDbContext db, Guid tenantId, Guid warehouseId, DateOnly deliveryDate)
{
    private readonly Dictionary<(Guid Item, string Code), decimal> warehouseDebits = [];
    private readonly Dictionary<(Guid Item, string Code, Guid Location), decimal> locationDebits = [];

    internal async Task<(StandaloneTrackingAllocation? Allocation, string? Error)> ReserveAsync(
        StockItem item, Guid? locationId, StandaloneTrackingAllocation allocation, CancellationToken ct)
    {
        var code = allocation.TrackingCode.Trim();
        var key = (Item: item.Id, Code: code.ToUpperInvariant());
        var serial = item.TrackingMode == InventoryTrackingMode.Serial;
        var pending = warehouseDebits.GetValueOrDefault(key);
        if (serial && pending != 0m)
            return (null, $"Seri numarası {code} aynı satış irsaliyesinde bir kez kullanılabilir.");

        var movements = await (from trace in db.InventoryTransactionTraces.AsNoTracking()
                               join movement in db.InventoryTransactions.AsNoTracking()
                                   on new { trace.TenantId, trace.InventoryTransactionId }
                                   equals new { movement.TenantId, InventoryTransactionId = movement.Id }
                               // Exclude receipts dated after this delivery; include already booked issues even if dated later,
                               // so a backdated issue cannot spend stock committed by another document.
                               where trace.TenantId == tenantId && trace.StockItemId == item.Id && trace.TrackingCode == code
                                   && trace.TrackingMode == item.TrackingMode && movement.StockItemId == item.Id
                                   && movement.WarehouseId == warehouseId
                                   && (movement.Direction == InventoryDirection.Issue || movement.EntryDate <= deliveryDate)
                               select new { trace.TrackingCode, trace.ExpiryDate, trace.Quantity, movement.Direction,
                                   movement.StorageLocationId, movement.EntryDate, trace.Id }).ToListAsync(ct);
        var rows = movements.Where(x => string.Equals(x.TrackingCode, code, StringComparison.OrdinalIgnoreCase)).ToList();
        var receipts = rows.Where(x => x.Direction == InventoryDirection.Receipt)
            .OrderBy(x => x.EntryDate).ThenBy(x => x.Id).ToList();
        var source = receipts.FirstOrDefault();
        if (source is null)
            return (null, $"{item.Code} / {code} için bu depoda sevk edilebilir lot/seri stoku bulunamadı.");

        if (serial)
        {
            if (receipts.Any(x => x.ExpiryDate is not null))
                return (null, $"{item.Code} / {code} için seri stok kaydı tutarsız; önce stok izini düzeltin.");
        }
        else
        {
            // Existing no-expiry lots remain valid (as on the automatic allocator); a caller cannot
            // put a different date on a known lot or choose one interpretation of conflicting receipts.
            var expiry = source.ExpiryDate;
            if (receipts.Any(x => x.ExpiryDate != expiry))
                return (null, $"{item.Code} / {code} için depodaki lotun son kullanma tarihi doğrulanamadı.");
            if (expiry is { } stored && stored < deliveryDate)
                return (null, $"{item.Code} / {code} lotunun son kullanma tarihi geçmiş; bu lot sevk edilemez.");
            if (allocation.ExpiryDate is { } entered && entered != expiry)
                return (null, $"{item.Code} / {code} için seçilen son kullanma tarihi depo kaydıyla eşleşmiyor.");
        }

        var whole = rows.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity);
        if (serial && whole > 1m)
            return (null, $"{item.Code} / {code} için birden fazla seri stoku görünüyor; önce stok izini düzeltin.");
        if (whole - pending < allocation.Quantity)
            return (null, $"{item.Code} / {code} için depoda sevk edilebilir lot/seri miktarı yetersiz.");
        if (locationId is { } location)
        {
            var locationKey = (item.Id, key.Code, location);
            var atLocation = rows.Where(x => x.StorageLocationId == location)
                .Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity);
            var pendingAtLocation = locationDebits.GetValueOrDefault(locationKey);
            if ((serial && atLocation != 1m) || atLocation - pendingAtLocation < allocation.Quantity)
                return (null, $"{item.Code} / {code} için seçilen depo gözünde sevk edilebilir lot/seri miktarı yetersiz.");
            locationDebits[locationKey] = pendingAtLocation + allocation.Quantity;
        }
        warehouseDebits[key] = pending + allocation.Quantity;
        return (allocation with { TrackingCode = source.TrackingCode, ExpiryDate = source.ExpiryDate }, null);
    }
}
