using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>
/// Server-owned warehouse scope for the inventory report query boundary. Request filters
/// can narrow this set, not construct it. Restricted with no grants means no rows.
/// The HTTP adapters retain the existing tenant-wide behavior until an authoritative
/// membership assignment resolver and the remaining access paths are ready.
/// </summary>
internal sealed class InventoryReportWarehouseScope
{
    private readonly Guid[]? grantedWarehouseIds;

    private InventoryReportWarehouseScope(Guid tenantId, Guid[]? grantedWarehouseIds)
    {
        if (tenantId == Guid.Empty) throw new ArgumentException("A tenant is required.", nameof(tenantId));
        TenantId = tenantId;
        this.grantedWarehouseIds = grantedWarehouseIds;
    }

    internal Guid TenantId { get; }
    internal bool IsRestricted => grantedWarehouseIds is not null;

    internal static InventoryReportWarehouseScope TenantWide(Guid tenantId) => new(tenantId, null);

    internal static InventoryReportWarehouseScope AssignedOnly(Guid tenantId, IEnumerable<Guid> grants)
    {
        ArgumentNullException.ThrowIfNull(grants);
        return new(tenantId, grants.Where(id => id != Guid.Empty).Distinct().ToArray());
    }

    internal IQueryable<Warehouse> Warehouses(TenantDbContext db)
    {
        var query = db.Warehouses.AsNoTracking().Where(row => row.TenantId == TenantId);
        if (grantedWarehouseIds is not { } grants) return query;
        if (grants.Length == 0) return query.Where(_ => false);
        // Inactive and system quarantine warehouses are not part of the read-only pilot.
        return query.Where(row => row.IsActive && !row.IsQualityQuarantine && grants.Contains(row.Id));
    }

    internal IQueryable<InventoryTransaction> Ledger(TenantDbContext db)
    {
        var query = db.InventoryTransactions.AsNoTracking().Where(row => row.TenantId == TenantId);
        if (!IsRestricted) return query;
        var visible = Warehouses(db).Select(row => row.Id);
        return query.Where(row => visible.Contains(row.WarehouseId));
    }

    internal IQueryable<InventoryTransaction> LocatedLedger(TenantDbContext db)
    {
        var query = Ledger(db).Where(row => row.StorageLocationId != null);
        if (!IsRestricted) return query;
        // Use the authoritative warehouse of the bin; do not disclose inconsistent legacy links.
        return query.Where(row => db.WarehouseLocations.Any(bin => bin.TenantId == TenantId
                && bin.Id == row.StorageLocationId && bin.WarehouseId == row.WarehouseId)
            && db.StockItems.Any(item => item.TenantId == TenantId && item.Id == row.StockItemId));
    }

    internal IQueryable<InventoryCostAdjustmentLine> CostAdjustments(TenantDbContext db)
    {
        var query = db.InventoryCostAdjustmentLines.AsNoTracking().Where(row => row.TenantId == TenantId);
        if (!IsRestricted) return query;
        var visible = Warehouses(db).Select(row => row.Id);
        return query.Where(row => row.Adjustment.TenantId == TenantId && visible.Contains(row.WarehouseId));
    }

    internal IQueryable<InventoryTransfer> Transfers(TenantDbContext db)
    {
        var query = db.InventoryTransfers.AsNoTracking().Where(row => row.TenantId == TenantId);
        if (!IsRestricted) return query;
        var visible = Warehouses(db).Select(row => row.Id);
        // The record includes both warehouse names: both must be assigned.
        return query.Where(row => visible.Contains(row.FromWarehouseId) && visible.Contains(row.ToWarehouseId));
    }
}
