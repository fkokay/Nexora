using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>Moves only provably remaining units of the completed order's finished-goods receipt.</summary>
internal static class FinalQualityQuarantine
{
    internal static async Task<(InventoryTransaction? Receipt, string? Error)> FindSourceAsync(
        TenantDbContext db, ManufacturingQualityInspection inspection, CancellationToken ct)
    {
        var tenantId = inspection.TenantId;
        var order = await db.ManufacturingOrders.AsNoTracking().SingleOrDefaultAsync(
            x => x.TenantId == tenantId && x.Id == inspection.ManufacturingOrderId, ct);
        if (order is null || order.Status != ManufacturingOrderStatus.Completed ||
            !await db.BillOfMaterials.AnyAsync(x => x.TenantId == tenantId && x.Id == order.BillOfMaterialId && x.ProductStockItemId == inspection.StockItemId, ct))
            return (null, "Karantina için tamamlanmış üretim emri ve emrin mamulü gerekir.");

        var receipts = await db.InventoryTransactions.AsNoTracking().Include(x => x.Tracking)
            .Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == order.Id && x.StockItemId == inspection.StockItemId &&
                x.Direction == InventoryDirection.Receipt && x.ReversalOfId == null && x.InventoryTransferId == null)
            .Take(2).ToListAsync(ct);
        if (receipts.Count != 1)
            return (null, "Bu üretim emrine ait tek bir mamul girişi doğrulanamadı. Kalite kontrol açık kaldı.");
        var receipt = receipts[0];
        if (receipt.WarehouseId != order.WarehouseId || (inspection.WarehouseId is { } specified && specified != receipt.WarehouseId))
            return (null, "Kontrol deposu üretimin gerçek mamul giriş deposuyla eşleşmiyor.");
        if (await db.InventoryTransactions.AnyAsync(x => x.TenantId == tenantId && x.ReversalOfId == receipt.Id, ct))
            return (null, "Üretimin mamul girişi ters kaydedilmiş. Kalite kontrol açık kaldı.");
        return (receipt, null);
    }

    /// <summary>Caller owns the tenant inventory-posting lock and commits with the inspection.</summary>
    internal static async Task<IResult?> MoveAsync(TenantDbContext db, ManufacturingQualityInspection inspection,
        QualityInspectionCloseRequest request, Guid actor, CancellationToken ct)
    {
        var tenantId = inspection.TenantId;
        var date = BusinessDate.Today;
        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
            await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, date, ct), "kalite karantinası") is { } closedPeriod) return closedPeriod;
        var (receipt, error) = await FindSourceAsync(db, inspection, ct);
        if (receipt is null) return Conflict(error!);

        var warehouse = await InventoryTransferLocks.Warehouse(db, tenantId, receipt.WarehouseId).SingleOrDefaultAsync(ct);
        if (warehouse is null || !warehouse.IsActive || warehouse.IsQualityQuarantine || receipt.EntryDate > date)
            return Conflict("Mamul girişinin aktif kaynak deposu ve kayıt tarihi doğrulanamadı.");
        var item = db.Database.IsSqlServer()
            ? await db.StockItems.FromSqlInterpolated($"SELECT * FROM [dbo].[StockItems] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {inspection.StockItemId}").SingleOrDefaultAsync(ct)
            : await db.StockItems.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == inspection.StockItemId, ct);
        if (item is null || !item.IsActive) return Conflict("Mamul stok kartı bulunamadı veya pasif.");
        var assessed = await db.ManufacturingQualityInspections.AsNoTracking()
            .Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == inspection.ManufacturingOrderId && x.StockItemId == item.Id &&
                x.Stage == ManufacturingQualityStage.Final && x.Status == ManufacturingQualityStatus.Closed)
            .SumAsync(x => (decimal?)x.InspectedQuantity, ct) ?? 0m;
        if (inspection.InspectedQuantity > receipt.Quantity - assessed)
            return Conflict("Bu mamul girişinin daha önce kontrol edilmemiş miktarı yeterli değil.");

        var sameStock = db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId &&
            x.StockItemId == item.Id && x.WarehouseId == receipt.WarehouseId);
        // Treat any subsequent issue that could have used this receipt as used from it.
        // Later, unrelated receipts or returns do not prove the original units are still there.
        var possibleIssues = sameStock.Where(x => x.Direction == InventoryDirection.Issue &&
            (x.CreatedAt >= receipt.CreatedAt || x.EntryDate > receipt.EntryDate) &&
            (receipt.StorageLocationId == null || x.StorageLocationId == null || x.StorageLocationId == receipt.StorageLocationId));
        var globalBalance = await SignedBalanceAsync(sameStock, ct);
        var sourceBalance = receipt.StorageLocationId is null ? globalBalance : await SignedBalanceAsync(
            sameStock.Where(x => x.StorageLocationId == receipt.StorageLocationId), ct);
        var reserved = await db.SalesOrderReservations.AsNoTracking().Where(x => x.TenantId == tenantId &&
            x.WarehouseId == receipt.WarehouseId && x.OrderLine.StockItemId == item.Id && x.Status == SalesOrderReservationStatus.Active)
            .SumAsync(x => (decimal?)(x.Quantity - x.FulfilledQuantity), ct) ?? 0m;
        if (request.Rejected > Math.Min(sourceBalance, globalBalance - reserved))
            return Conflict("Kaynak depoda satış rezervasyonu dışında yeterli mamul yok. Kalite kontrol açık kaldı.");

        var selected = request.RejectedTracking ?? [];
        var traces = new List<InventoryTransactionTrace>();
        if (item.TrackingMode == InventoryTrackingMode.None)
        {
            if (selected.Count != 0 || receipt.Tracking.Count != 0)
                return Conflict("Bu mamul girişi için lot/seri bilgisi stok kartıyla eşleşmiyor.");
            var possibleUsed = await possibleIssues.SumAsync(x => (decimal?)x.Quantity, ct) ?? 0m;
            if (request.Rejected > receipt.Quantity - possibleUsed)
                return Conflict("Bu üretim girişinden yeterli miktarın kaynakta kaldığı doğrulanamadı. Başka stok karantinaya alınmadı.");
        }
        else
        {
            if (selected.Count == 0 || selected.Count > receipt.Tracking.Count ||
                selected.Any(x => string.IsNullOrWhiteSpace(x.TrackingCode) || x.TrackingCode.Trim().Length > 80 ||
                    x.Quantity <= 0 || x.Quantity > request.Rejected || x.Quantity != decimal.Round(x.Quantity, 4)) ||
                selected.Select(x => x.TrackingCode.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Count() != selected.Count ||
                selected.Sum(x => x.Quantity) != request.Rejected)
                return Results.BadRequest(new { error = "Ret miktarına karşılık gelen lot/seri numaralarını ve miktarlarını açıkça seçin. Kalite kontrol açık kaldı." });

            foreach (var selection in selected)
            {
                var matching = receipt.Tracking.Where(x => x.TrackingMode == item.TrackingMode &&
                    string.Equals(x.TrackingCode, selection.TrackingCode.Trim(), StringComparison.OrdinalIgnoreCase)).ToArray();
                if (matching.Length != 1 || (item.TrackingMode == InventoryTrackingMode.Serial && selection.Quantity != 1m))
                    return Results.BadRequest(new { error = "Lot/seri, bu üretim emrinin mamul girişine ait olmalı; seri miktarı bir olmalıdır." });
                var source = matching[0];
                var partialLot = from tx in possibleIssues
                                 join trace in db.InventoryTransactionTraces.AsNoTracking()
                                     on new { tx.TenantId, InventoryTransactionId = tx.Id } equals new { trace.TenantId, trace.InventoryTransactionId }
                                 where trace.TrackingCode == source.TrackingCode && trace.ExpiryDate == source.ExpiryDate
                                 select trace.Quantity;
                var possibleUsed = await partialLot.SumAsync(x => (decimal?)x, ct) ?? 0m;
                if (selection.Quantity > source.Quantity - possibleUsed)
                    return Conflict("Seçilen lot/seri için bu üretim girişinden kalan miktar doğrulanamadı.");
                traces.Add(new InventoryTransactionTrace { TenantId = tenantId, StockItemId = item.Id, TrackingMode = item.TrackingMode,
                    TrackingCode = source.TrackingCode, ExpiryDate = source.ExpiryDate, Quantity = selection.Quantity });
            }

            // An old untracked issue leaves no way to verify which lot/serial it diminished.
            if (await possibleIssues.AnyAsync(x => !x.Tracking.Any(), ct))
                return Conflict("Kaynak depoda izi belirsiz bir çıkış var. Seçilen lot/seri doğrulanamadı.");
        }

        var quarantine = await db.Warehouses.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.IsQualityQuarantine, ct);
        var code = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.InventoryTransfer, null, date, ct);
        if (quarantine is null)
        {
            var quarantineCode = "KALITE-KARANTINA";
            if (await db.Warehouses.AnyAsync(x => x.TenantId == tenantId && x.Code == quarantineCode, ct))
                quarantineCode = $"QH-{Guid.NewGuid():N}";
            quarantine = new Warehouse { TenantId = tenantId, Code = quarantineCode, Name = "Kalite karantinası",
                IsActive = false, IsQualityQuarantine = true };
            db.Warehouses.Add(quarantine);
        }
        var transfer = new InventoryTransfer { TenantId = tenantId, RequestId = Guid.NewGuid(), Code = code, TransferDate = date,
            FromWarehouseId = warehouse.Id, ToWarehouseId = quarantine.Id, ProjectId = receipt.ProjectId };
        db.InventoryTransfers.Add(transfer);
        InventoryTransaction Movement(Guid warehouseId, Guid? locationId, InventoryDirection direction) => new()
        {
            TenantId = tenantId, WarehouseId = warehouseId, StorageLocationId = locationId, StockItemId = item.Id, ProjectId = receipt.ProjectId,
            EntryDate = date, Direction = direction, Quantity = request.Rejected, UnitCostBase = receipt.UnitCostBase,
            CostPending = receipt.CostPending, InventoryTransfer = transfer, Description = $"Kalite karantinası {inspection.Code} ({code})",
        };
        var issue = Movement(warehouse.Id, receipt.StorageLocationId, InventoryDirection.Issue);
        issue.Tracking = traces;
        var intake = Movement(quarantine.Id, null, InventoryDirection.Receipt);
        intake.Tracking = traces.Select(x => new InventoryTransactionTrace { TenantId = x.TenantId, StockItemId = x.StockItemId, TrackingMode = x.TrackingMode,
            TrackingCode = x.TrackingCode, ExpiryDate = x.ExpiryDate, Quantity = x.Quantity }).ToList();
        db.InventoryTransactions.AddRange(issue, intake);
        inspection.WarehouseId ??= receipt.WarehouseId;
        inspection.QuarantineSourceReceiptId = receipt.Id;
        inspection.QuarantineTransferId = transfer.Id;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = actor, Action = "manufacturing.quality-inspection.quarantined",
            Resource = AuditResourceSanitizer.Sanitize($"{inspection.Code}: {code}") });
        return null;
    }

    private static async Task<decimal> SignedBalanceAsync(IQueryable<InventoryTransaction> moves, CancellationToken ct)
        => await moves.SumAsync(x => (decimal?)(x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity), ct) ?? 0m;

    private static IResult Conflict(string message) => Results.Conflict(new { error = message, code = "quality.quarantine_source_unavailable" });
}
