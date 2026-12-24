using System.Text.Json;

internal static class ApprovedPrintSources
{
    private static readonly IReadOnlyDictionary<string, HashSet<string>> Fields =
        new Dictionary<string, HashSet<string>>(StringComparer.Ordinal)
        {
            ["salesOrders"] = new(["customerCode", "customerName", "orderDate", "currencyCode", "status", "grandTotal"], StringComparer.Ordinal),
            ["salesOrderFulfillment"] = new(["lineNumber", "stockCode", "stockName", "unitCode", "orderedQuantity", "reservedQuantity", "fulfilledQuantity", "remainingQuantity"], StringComparer.Ordinal),
            ["salesDeliveries"] = new(["code", "deliveryDate", "warehouseCode", "warehouseName", "status", "totalQuantity", "invoiceCode"], StringComparer.Ordinal),
            ["customers"] = new(["name", "type", "currencyCode", "paymentTermDays"], StringComparer.Ordinal),
            ["salesInvoices"] = new(["code", "invoiceDate", "currencyCode", "status", "subtotal", "taxTotal", "grandTotal"], StringComparer.Ordinal),
            ["salesQuotes"] = new(["code", "quoteDate", "validUntil", "currencyCode", "status", "subtotal", "discountTotal", "taxTotal", "grandTotal"], StringComparer.Ordinal)
        };

    internal static bool Valid(IReadOnlyDictionary<string, string[]> sources) =>
        sources.Count >= 1 && sources.Count <= Fields.Count && sources.All(source => ValidSource(source.Key, source.Value));

    private static bool ValidSource(string source, string[]? fields) =>
        Fields.TryGetValue(source, out var allowed) && fields is { Length: > 0 } &&
        fields.Length <= allowed.Count && fields.Distinct(StringComparer.Ordinal).Count() == fields.Length &&
        fields.All(allowed.Contains);

    internal static bool TryRead(JsonElement input, out Dictionary<string, string[]>? sources)
    {
        sources = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        var candidate = new Dictionary<string, string[]>(StringComparer.Ordinal);
        foreach (var item in input.EnumerateObject())
        {
            if (!Fields.TryGetValue(item.Name, out var allowed) || item.Value.ValueKind != JsonValueKind.Array ||
                item.Value.GetArrayLength() < 1 || item.Value.GetArrayLength() > allowed.Count ||
                item.Value.EnumerateArray().Any(field => field.ValueKind != JsonValueKind.String)) return false;
            var selected = item.Value.EnumerateArray().Select(field => field.GetString()!).ToArray();
            if (!ValidSource(item.Name, selected) || !candidate.TryAdd(item.Name, selected)) return false;
        }
        if (!Valid(candidate)) return false;
        sources = candidate;
        return true;
    }
}
