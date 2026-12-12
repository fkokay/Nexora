namespace AIERP.Platform.Application;

/// <summary>
/// Firma açılırken seçilen sektör profili (taslak 33). Yalnız başlangıç ayarıdır: menüde varsayılan olarak gizli ekranlar ve
/// ilk tanım listeleri. Yetkileri ve verileri değiştirmez. Boş (null) değer "Genel"dir; mevcut firmalar böyledir.
/// </summary>
public static class SectorProfiles
{
    public const string Manufacturing = "manufacturing";
    public const string Distribution = "distribution";
    public const string Service = "service";

    /// <summary>İstek değerini saklanan koda çevirir: "general" ya da boş → null; tanınmayan değer hatadır.</summary>
    public static string? Normalize(string? value)
    {
        var code = value?.Trim().ToLowerInvariant();
        return code switch
        {
            null or "" or "general" => null,
            Manufacturing or Distribution or Service => code,
            _ => throw new ArgumentException("TenantProvisioning:SectorProfile must be general, manufacturing, distribution or service.")
        };
    }

    private static readonly string[] ForeignTrade = ["foreign-trade", "foreign-trade-case", "foreign-trade-reports"];
    private static readonly string[] ManufacturingPages =
    [
        "manufacturing-recipes", "manufacturing-recipe-create", "manufacturing-work-centers", "manufacturing-setup-families",
        "manufacturing-work-center-create", "manufacturing-orders", "manufacturing-operations", "manufacturing-order-create",
        "manufacturing-mrp", "manufacturing-capacity", "manufacturing-quality", "manufacturing-completions", "manufacturing-oee",
        "manufacturing-cost-variance"
    ];
    private static readonly string[] SalesLogistics = ["sales-distribution", "sales-promotions"];
    private static readonly string[] Goods =
    [
        "sales-deliveries", "sales-purchase-delivery-notes", "sales-purchase-receipts",
        "inventory-warehouses", "inventory-stock-count", "inventory-transfers", "inventory-locations", "inventory-tracking",
        "inventory-stock-balance-report", "inventory-stock-movement-report", "warehouse-location-report", "warehouse-transfer-report"
    ];

    /// <summary>Kayıtlı menü düzeni olmayan firmada varsayılan olarak gizlenen standart menü sayfaları.</summary>
    public static IReadOnlySet<string> HiddenPages(string? profile) => new HashSet<string>(profile switch
    {
        Manufacturing => [.. ForeignTrade, .. SalesLogistics],
        Distribution => [.. ManufacturingPages, .. ForeignTrade],
        Service => [.. ManufacturingPages, .. ForeignTrade, .. SalesLogistics, .. Goods],
        _ => Array.Empty<string>()
    }, StringComparer.Ordinal);

    public static IReadOnlyList<string> StartingUnits(string? profile) => profile switch
    {
        Manufacturing => ["EA", "KG", "G", "TON", "M", "M2", "M3", "LT"],
        Distribution => ["EA", "KOLI", "PKT", "KG", "M", "LT"],
        Service => ["EA", "SAAT", "GUN", "AY"],
        _ => ["EA", "KG", "M", "LT"]
    };

    public static IReadOnlyList<int> StartingPaymentDays(string? profile) => profile switch
    {
        Distribution => [0, 15, 30, 45, 60, 90],
        Service => [0, 15, 30],
        _ => [0, 30, 60, 90]
    };
}
