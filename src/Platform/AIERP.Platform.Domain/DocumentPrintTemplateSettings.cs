namespace AIERP.Platform.Domain;

/// <summary>Private literal print settings and a default copy per company/document kind.</summary>
public sealed class TenantDocumentPrintTemplateSettings
{
    public const string DocumentKindCheck =
        "[DocumentKind] IN ('sales-request', 'sales-order', 'sales-delivery', 'sales-invoice', " +
        "'purchase-request', 'purchase-order', 'purchase-delivery', 'purchase-invoice')";

    public Guid TenantId { get; set; }
    public string DocumentKind { get; set; } = "";
    public string SettingsJson { get; set; } = "";
    public Guid UpdatedByUserId { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}
