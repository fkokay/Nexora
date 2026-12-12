namespace AIERP.Platform.Domain;

/// <summary>One assigned TRY register per operator in this pilot.</summary>
public sealed class RetailQuickSaleRegister
{
    public Guid TenantId { get; set; }
    public Guid OperatorId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid CustomerId { get; set; }
    public Guid CashAccountId { get; set; }
    public string StoreName { get; set; } = "";
    public bool AllowManualGrossPrice { get; set; }
    public bool IsActive { get; set; } = true;
}

/// <summary>Immutable server-side checkout input. The existing invoice and cash commands own their posting transactions.</summary>
public sealed class RetailQuickSaleIntent
{
    public Guid TenantId { get; set; }
    public Guid Id { get; set; }
    public Guid OperatorId { get; set; }
    public Guid WarehouseId { get; set; }
    public Guid CustomerId { get; set; }
    public Guid CashAccountId { get; set; }
    public DateOnly InvoiceDate { get; set; }
    public string RequestFingerprint { get; set; } = "";
    public string LinesJson { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public Guid? CashRequestId { get; set; }
    public decimal? CashAmount { get; set; }
    public DateOnly? CashDate { get; set; }
}
