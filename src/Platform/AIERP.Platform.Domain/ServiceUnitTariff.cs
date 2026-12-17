namespace AIERP.Platform.Domain;

/// <summary>A price-only option on a non-inventory service, not a stock unit, conversion or barcode.</summary>
public sealed class ServiceUnitTariff
{
    public Guid TenantId { get; set; }
    public Guid StockItemId { get; set; }
    public string UnitCode { get; set; } = "";
    // Preserve the exact tenant definition, not just a label a different definition may later reuse.
    public Guid MeasureUnitId { get; set; }
    public string PriceCurrencyCode { get; set; } = "";
    public decimal? PurchaseListPrice { get; set; }
    public decimal? SalesListPrice { get; set; }
}
