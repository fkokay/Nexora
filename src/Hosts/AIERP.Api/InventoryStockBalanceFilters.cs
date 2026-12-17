using AIERP.Platform.Domain;

namespace AIERP.Api;

internal readonly record struct InventoryStockBalanceFilters(string? Category, InventoryTrackingMode? TrackingMode)
{
    internal static bool TryParse(string? category, string? trackingMode, out InventoryStockBalanceFilters filters,
        out Dictionary<string, string[]> errors)
    {
        var name = category?.Trim();
        var mode = trackingMode?.Trim();
        errors = new();
        InventoryTrackingMode? parsed = mode?.ToUpperInvariant() switch
        {
            "NONE" => InventoryTrackingMode.None,
            "LOT" => InventoryTrackingMode.Lot,
            "SERIAL" => InventoryTrackingMode.Serial,
            _ => null
        };
        if (name is { Length: > 120 }) errors["category"] = ["Kategori adı en fazla 120 karakter olabilir."];
        if (!string.IsNullOrEmpty(mode) && parsed is null) errors["trackingMode"] = ["Takip türü None, Lot veya Serial olmalıdır."];
        filters = new(string.IsNullOrEmpty(name) ? null : name, parsed);
        return errors.Count == 0;
    }

    internal IQueryable<StockItem> Apply(IQueryable<StockItem> query)
    {
        if (Category is { } category) query = query.Where(item => item.Category == category);
        if (TrackingMode is { } mode) query = query.Where(item => item.TrackingMode == mode);
        return query;
    }
}
