using System;

namespace AIERP.Platform.Domain;

public enum InventoryStockCountStatus { Draft, PendingReview, Posted, Cancelled, Stale, Reversed }

public sealed class InventoryStockCount
{
    public Guid TenantId { get; set; }
    public Guid Id { get; set; }
    public Guid WarehouseId { get; set; }
    // A null location represents the entire scope of an authoritatively rackless warehouse.
    public Guid? LocationId { get; set; }
    public Guid CreatedBy { get; set; }
    public DateTimeOffset CutoffAt { get; set; }
    public InventoryStockCountStatus Status { get; set; }
    public string MovementFingerprint { get; set; } = "";
    public string? PostedFingerprint { get; set; }
    public int Revision { get; set; } = 1;
    public DateTimeOffset? SubmittedAt { get; set; }
    public Guid? ReviewedBy { get; set; }
    public DateTimeOffset? PostedAt { get; set; }
    public Guid? JournalEntryId { get; set; }
    public Guid? ReversalJournalEntryId { get; set; }
    public DateTimeOffset? ReversedAt { get; set; }
    public Guid? ReversedBy { get; set; }
    public string? ReversalReason { get; set; }
    public ICollection<InventoryStockCountLine> Lines { get; set; } = new List<InventoryStockCountLine>();
}

public sealed class InventoryStockCountLine
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid TenantId { get; set; }
    public Guid CountId { get; set; }
    public Guid StockItemId { get; set; }
    public string ItemCode { get; set; } = "";
    public string ItemName { get; set; } = "";
    public string UnitCode { get; set; } = "";
    public InventoryTrackingMode TrackingMode { get; set; }
    public string TrackingCode { get; set; } = "";
    public DateOnly? ExpiryDate { get; set; }
    public decimal ExpectedQuantity { get; set; }
    public decimal? CountedQuantity { get; set; }
    public string? Note { get; set; }
    public Guid? MovementId { get; set; }
}
