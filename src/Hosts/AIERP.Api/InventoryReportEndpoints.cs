using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

public static class InventoryReportEndpoints
{
    public static void MapInventoryReportEndpoints(this WebApplication app)
    {
        var stock = app.MapGroup("/api/stock/reports").WithTags("Stok Raporları").RequireAuthorization();
        stock.MapGet("/balances", Balance);
        stock.MapGet("/movements", Movements);
        var warehouse = app.MapGroup("/api/warehouses/reports").WithTags("Depo Raporları").RequireAuthorization();
        warehouse.MapGet("/locations", Locations);
        warehouse.MapGet("/transfers", Transfers);
    }

    private static Task<IResult> Balance(DateOnly? asOfDate, Guid? warehouseId, string? category, bool? hideZero,
        ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
        => WithTenant(principal, scope => ReadBalance(asOfDate, warehouseId, category, hideZero, scope, db, ct));

    internal static async Task<IResult> ReadBalance(DateOnly? asOfDate, Guid? warehouseId, string? category, bool? hideZero,
        InventoryReportWarehouseScope scope, TenantDbContext db, CancellationToken ct)
    {
        var tenant = scope.TenantId;
        var cutoff = asOfDate ?? BusinessDate.Today;
        var items = db.StockItems.AsNoTracking().Where(x => x.TenantId == tenant && x.ItemKind == StockItemKind.Goods);
        if (!string.IsNullOrWhiteSpace(category)) items = items.Where(x => x.Category == category);
        var ledgerQuery = scope.Ledger(db).Where(x => x.EntryDate <= cutoff && (warehouseId == null || x.WarehouseId == warehouseId));
        if (scope.IsRestricted)
            items = items.Where(item => ledgerQuery.Any(x => x.StockItemId == item.Id));
        var itemRows = await items.Select(x => new { x.Id, x.Code, x.Name, x.UnitCode, x.Category }).ToListAsync(ct);
        var warehouses = await scope.Warehouses(db).Where(x => (x.IsActive || x.IsQualityQuarantine) && (warehouseId == null || x.Id == warehouseId))
            .OrderBy(x => x.Code).Select(x => new { x.Id, x.Code, x.Name, x.IsQualityQuarantine }).ToListAsync(ct);
        var itemIds = itemRows.Select(x => x.Id).ToArray(); var warehouseIds = warehouses.Select(x => x.Id).ToArray();
        var moves = await ledgerQuery.Where(x => itemIds.Contains(x.StockItemId) && warehouseIds.Contains(x.WarehouseId))
            .Select(x => new { x.StockItemId, x.WarehouseId, x.Direction, x.Quantity, x.UnitCostBase }).ToListAsync(ct);
        var byKey = moves.ToLookup(m => (m.StockItemId, m.WarehouseId));
        // Adjustments are signed, append-only value differences. Receipt/issue values
        // above stay intact (an issue already removes its adjusted cost). Include each
        // difference once, on its own effective date and only in its item/warehouse.
        var adjustments = await scope.CostAdjustments(db)
            .Where(x => itemIds.Contains(x.StockItemId) && warehouseIds.Contains(x.WarehouseId)
                && x.Adjustment.EntryDate <= cutoff)
            .GroupBy(x => new { x.StockItemId, x.WarehouseId })
            .Select(g => new { g.Key.StockItemId, g.Key.WarehouseId, Value = g.Sum(x => x.AmountBase) })
            .ToDictionaryAsync(x => (x.StockItemId, x.WarehouseId), x => x.Value, ct);
        var rows = (from item in itemRows from wh in warehouses
            let ledger = byKey[(item.Id, wh.Id)].ToArray()
            where !scope.IsRestricted || ledger.Length != 0
            let qty = ledger.Sum(m => m.Direction == InventoryDirection.Receipt ? m.Quantity : -m.Quantity)
            let value = ledger.Sum(m => m.UnitCostBase == null ? 0m : (m.Direction == InventoryDirection.Receipt ? m.Quantity : -m.Quantity) * m.UnitCostBase.Value)
                + adjustments.GetValueOrDefault((item.Id, wh.Id))
            let quantity = qty
            select new StockBalanceReportRow(item.Id, item.Code, item.Name, wh.Id, wh.Code, wh.Name, quantity, item.UnitCode,
                quantity == 0 ? 0 : value / quantity, value) { IsQualityQuarantine = wh.IsQualityQuarantine })
            .Where(x => hideZero != true || x.Quantity != 0).OrderBy(x => x.StockCode).ThenBy(x => x.WarehouseCode).ToList();
        return Results.Ok(new { rows, total = rows.Count, totalQuantity = rows.Sum(x => x.Quantity), totalValue = rows.Sum(x => x.Value), quarantinedQuantity = rows.Where(x => x.IsQualityQuarantine).Sum(x => x.Quantity), asOfDate = cutoff });
    }

    private static Task<IResult> Movements(DateOnly? fromDate, DateOnly? toDate, Guid? warehouseId, string? category, string? q,
        ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
        => WithTenant(principal, scope => ReadMovements(fromDate, toDate, warehouseId, category, q, scope, db, ct));

    internal static async Task<IResult> ReadMovements(DateOnly? fromDate, DateOnly? toDate, Guid? warehouseId, string? category, string? q,
        InventoryReportWarehouseScope scope, TenantDbContext db, CancellationToken ct)
    {
        var tenant = scope.TenantId;
        var from = fromDate ?? new DateOnly(DateTime.UtcNow.Year, 1, 1); var to = toDate ?? BusinessDate.Today;
        var ledgerQuery = scope.Ledger(db).Where(x => warehouseId == null || x.WarehouseId == warehouseId);
        var items = db.StockItems.AsNoTracking().Where(x => x.TenantId == tenant && x.ItemKind == StockItemKind.Goods);
        if (!string.IsNullOrWhiteSpace(category)) items = items.Where(x => x.Category == category);
        if (!string.IsNullOrWhiteSpace(q)) { var term = q.Trim(); items = items.Where(x => x.Code.Contains(term) || x.Name.Contains(term)); }
        if (scope.IsRestricted)
            items = items.Where(item => ledgerQuery.Any(x => x.StockItemId == item.Id && x.EntryDate <= to));
        var itemRows = await items.Select(x => new { x.Id, x.Code, x.Name, x.UnitCode, x.Category }).ToListAsync(ct);
        var itemIds = itemRows.Select(x => x.Id).ToArray();
        var whs = await scope.Warehouses(db).Where(x => x.IsActive && (warehouseId == null || x.Id == warehouseId)).Select(x => new { x.Id, x.Code, x.Name }).ToListAsync(ct);
        var ids = whs.Select(x => x.Id).ToArray();
        var ledger = await ledgerQuery.Where(x => itemIds.Contains(x.StockItemId) && ids.Contains(x.WarehouseId))
            .Select(x => new { x.StockItemId, x.WarehouseId, x.EntryDate, x.Direction, x.Quantity, x.UnitCostBase }).ToListAsync(ct);
        var rows = itemRows.Select(item =>
            {
                var entries = ledger.Where(m => m.StockItemId == item.Id).ToArray();
                var opening = entries.Where(m => m.EntryDate < from).Sum(m => m.Direction == InventoryDirection.Receipt ? m.Quantity : -m.Quantity);
                var inQty = entries.Where(m => m.EntryDate >= from && m.EntryDate <= to && m.Direction == InventoryDirection.Receipt).Sum(m => m.Quantity);
                var outQty = entries.Where(m => m.EntryDate >= from && m.EntryDate <= to && m.Direction == InventoryDirection.Issue).Sum(m => m.Quantity);
                var ending = opening + inQty - outQty;
                var value = entries.Where(m => m.EntryDate <= to).Sum(m => m.UnitCostBase == null ? 0m : (m.Direction == InventoryDirection.Receipt ? m.Quantity : -m.Quantity) * m.UnitCostBase.Value);
                return new StockMovementSummaryRow(item.Id, item.Code, item.Name, opening, inQty, outQty, ending, value);
            })
            .Where(x => x.Opening != 0 || x.InQuantity != 0 || x.OutQuantity != 0 || x.Closing != 0).OrderBy(x => x.StockCode).ToList();
        return Results.Ok(new { rows, total = rows.Count, fromDate = from, toDate = to });
    }

    private static Task<IResult> Locations(DateOnly? asOfDate, Guid? warehouseId, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
        => WithTenant(principal, scope => ReadLocations(asOfDate, warehouseId, scope, db, ct));

    internal static async Task<IResult> ReadLocations(DateOnly? asOfDate, Guid? warehouseId,
        InventoryReportWarehouseScope scope, TenantDbContext db, CancellationToken ct)
    {
        var tenant = scope.TenantId;
        var cutoff = asOfDate ?? BusinessDate.Today;
        var moves = await scope.LocatedLedger(db).Where(x => x.EntryDate <= cutoff
                && (warehouseId == null || x.WarehouseId == warehouseId))
            .Select(x => new { x.StockItemId, x.WarehouseId, LocationId = x.StorageLocationId!.Value, x.Direction, x.Quantity, x.UnitCostBase }).ToListAsync(ct);
        var itemIds = moves.Select(x => x.StockItemId).Distinct().ToArray(); var locationIds = moves.Select(x => x.LocationId).Distinct().ToArray();
        var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenant && itemIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        var locations = await db.WarehouseLocations.AsNoTracking().Where(x => x.TenantId == tenant && locationIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Code, x.Name, x.WarehouseId, WarehouseCode = x.Warehouse.Code, WarehouseName = x.Warehouse.Name }).ToDictionaryAsync(x => x.Id, ct);
        var rows = moves.GroupBy(x => (x.StockItemId, x.WarehouseId, x.LocationId)).Select(g =>
        {
            var item = items[g.Key.StockItemId]; var loc = locations[g.Key.LocationId];
            var qty = g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity);
            var value = g.Sum(x => x.UnitCostBase == null ? 0m : (x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) * x.UnitCostBase.Value);
            return new StockLocationReportRow(item.Code, item.Name, loc.WarehouseCode, loc.WarehouseName, loc.Code, loc.Name, qty, item.UnitCode, qty == 0 ? 0 : value / qty, value);
        }).Where(x => x.Quantity != 0).OrderBy(x => x.WarehouseCode).ThenBy(x => x.LocationCode).ThenBy(x => x.StockCode).ToList();
        return Results.Ok(new { rows, total = rows.Count, totalQuantity = rows.Sum(x => x.Quantity), totalValue = rows.Sum(x => x.Value), asOfDate = cutoff });
    }

    private static Task<IResult> Transfers(DateOnly? fromDate, DateOnly? toDate, Guid? sourceWarehouseId, Guid? targetWarehouseId,
        string? q, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
        => WithTenant(principal, scope => ReadTransfers(fromDate, toDate, sourceWarehouseId, targetWarehouseId, q, scope, db, ct));

    internal static async Task<IResult> ReadTransfers(DateOnly? fromDate, DateOnly? toDate, Guid? sourceWarehouseId, Guid? targetWarehouseId,
        string? q, InventoryReportWarehouseScope scope, TenantDbContext db, CancellationToken ct)
    {
        var tenant = scope.TenantId;
        var from = fromDate ?? new DateOnly(DateTime.UtcNow.Year, 1, 1); var to = toDate ?? BusinessDate.Today;
        var query = scope.Transfers(db).Where(x => x.Status == InventoryTransferStatus.Posted
            && x.TransferDate >= from && x.TransferDate <= to && (sourceWarehouseId == null || x.FromWarehouseId == sourceWarehouseId)
            && (targetWarehouseId == null || x.ToWarehouseId == targetWarehouseId));
        // A transfer creates paired movements. Use only outgoing source movements,
        // so a stock line appears once and quantities are never counted twice.
        var lines = from transfer in query
                    join movement in db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenant)
                        on (Guid?)transfer.Id equals movement.InventoryTransferId
                    join stock in db.StockItems.AsNoTracking().Where(x => x.TenantId == tenant)
                        on movement.StockItemId equals stock.Id
                    where movement.WarehouseId == transfer.FromWarehouseId && movement.Direction == InventoryDirection.Issue
                    select new { Transfer = transfer, Movement = movement, Stock = stock };
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            lines = lines.Where(x => x.Stock.Code.Contains(term) || x.Stock.Name.Contains(term)
                || x.Transfer.Code.Contains(term)
                || db.Warehouses.Any(w => w.TenantId == tenant && w.Id == x.Transfer.FromWarehouseId && (w.Code.Contains(term) || w.Name.Contains(term)))
                || db.Warehouses.Any(w => w.TenantId == tenant && w.Id == x.Transfer.ToWarehouseId && (w.Code.Contains(term) || w.Name.Contains(term))));
        }
        var transfers = await lines.OrderBy(x => x.Stock.Code).ThenByDescending(x => x.Transfer.TransferDate)
            .ThenBy(x => x.Transfer.Code).ThenBy(x => x.Movement.Id)
            .Select(x => new { x.Transfer.Id, x.Transfer.Code, x.Transfer.TransferDate, x.Transfer.FromWarehouseId, x.Transfer.ToWarehouseId,
                LineId = x.Movement.Id, StockItemId = x.Stock.Id, StockCode = x.Stock.Code, StockName = x.Stock.Name, x.Stock.UnitCode,
                x.Movement.Quantity, x.Movement.EnteredQuantity, x.Movement.EnteredUnitCode }).ToListAsync(ct);
        var whIds = transfers.SelectMany(x => new[] { x.FromWarehouseId, x.ToWarehouseId }).Distinct().ToArray();
        var warehouses = await scope.Warehouses(db).Where(x => whIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => new { x.Code, x.Name }, ct);
        var rows = transfers.Where(x => warehouses.ContainsKey(x.FromWarehouseId) && warehouses.ContainsKey(x.ToWarehouseId))
            .Select(x => new WarehouseTransferReportRow(x.Id, x.Code, x.TransferDate, warehouses[x.FromWarehouseId].Code, warehouses[x.FromWarehouseId].Name,
                warehouses[x.ToWarehouseId].Code, warehouses[x.ToWarehouseId].Name, x.LineId, x.StockItemId, x.StockCode, x.StockName, x.Quantity, x.UnitCode,
                x.EnteredQuantity, x.EnteredUnitCode)).ToList();
        return Results.Ok(new { rows, total = rows.Count, fromDate = from, toDate = to });
    }

    // Preserve existing behavior; never let request arguments create an assignment.
    // The pilot scope must be wired to an authoritative membership resolver alongside
    // the remaining routes before any scoped account is enabled.
    private static Task<IResult> WithTenant(ClaimsPrincipal principal, Func<InventoryReportWarehouseScope, Task<IResult>> read) =>
        Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenant) && tenant != Guid.Empty
            ? read(InventoryReportWarehouseScope.TenantWide(tenant))
            : Task.FromResult<IResult>(Results.Forbid());
}

public sealed record StockBalanceReportRow(Guid StockItemId, string StockCode, string StockName, Guid WarehouseId, string WarehouseCode, string WarehouseName, decimal Quantity, string UnitCode, decimal UnitCost, decimal Value)
{
    public bool IsQualityQuarantine { get; init; }
}
public sealed record StockMovementSummaryRow(Guid StockItemId, string StockCode, string StockName, decimal Opening, decimal InQuantity, decimal OutQuantity, decimal Closing, decimal Value);
public sealed record StockLocationReportRow(string StockCode, string StockName, string WarehouseCode, string WarehouseName, string LocationCode, string LocationName, decimal Quantity, string UnitCode, decimal UnitCost, decimal Value);
public sealed record WarehouseTransferReportRow(Guid Id, string Code, DateOnly TransferDate, string SourceWarehouseCode, string SourceWarehouseName,
    string TargetWarehouseCode, string TargetWarehouseName, Guid LineId, Guid StockItemId, string StockCode, string StockName,
    decimal Quantity, string UnitCode, decimal? EnteredQuantity, string? EnteredUnitCode);
