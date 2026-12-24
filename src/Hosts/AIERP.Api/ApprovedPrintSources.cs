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
    private static readonly HashSet<string> NumericFields = new(
        ["grandTotal", "lineNumber", "orderedQuantity", "reservedQuantity", "fulfilledQuantity",
         "remainingQuantity", "totalQuantity", "paymentTermDays", "subtotal", "discountTotal", "taxTotal"], StringComparer.Ordinal);

    internal static bool ValidRules(JsonElement rules, IReadOnlyDictionary<string, string[]>? sources)
    {
        if (sources is null || !TryReadObject(rules, out var entries) || entries.Count > Fields.Count) return false;
        return entries.All(entry => sources.TryGetValue(entry.Key, out var selectedFields) &&
            ValidSourceRule(entry.Value, selectedFields));
    }

    private static bool ValidSourceRule(JsonElement rule, string[] selectedFields)
    {
        if (!TryReadObject(rule, out var properties)) return false;
        return properties.All(property => property.Key switch
        {
            "filter" => ValidFilter(property.Value, selectedFields),
            "sort" => ValidSort(property.Value, selectedFields),
            _ => false
        });
    }

    private static bool ValidFilter(JsonElement filter, string[] selectedFields)
    {
        if (!TryReadObject(filter, out var properties) || properties.Count != 3 ||
            !TryReadSelectedField(properties, selectedFields, out var field) ||
            !properties.TryGetValue("operator", out var comparison) || comparison.ValueKind != JsonValueKind.String ||
            !properties.TryGetValue("value", out var value)) return false;
        return NumericFields.Contains(field)
            ? ValidNumericFilter(comparison.GetString(), value)
            : comparison.GetString() == "equals" && ValidTextFilter(value);
    }

    private static bool ValidNumericFilter(string? comparison, JsonElement value) =>
        comparison is "equals" or "greaterThan" or "lessThan" &&
        value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) &&
        double.IsFinite(number) && Math.Abs(number) <= 1e15;

    private static bool ValidTextFilter(JsonElement value) => value.ValueKind == JsonValueKind.String &&
        value.GetString() is { Length: > 0 and <= 128 } text && !text.Any(character => character < ' ' || character == '\u007f');

    private static bool ValidSort(JsonElement sort, string[] selectedFields) =>
        TryReadObject(sort, out var properties) && properties.Count == 2 &&
        TryReadSelectedField(properties, selectedFields, out _) &&
        properties.TryGetValue("direction", out var direction) && direction.ValueKind == JsonValueKind.String &&
        direction.GetString() is "asc" or "desc";

    private static bool TryReadSelectedField(Dictionary<string, JsonElement> properties, string[] selectedFields, out string field)
    {
        field = string.Empty;
        if (!properties.TryGetValue("field", out var value) || value.ValueKind != JsonValueKind.String) return false;
        field = value.GetString()!;
        return selectedFields.Contains(field, StringComparer.Ordinal);
    }

    private static bool TryReadObject(JsonElement value, out Dictionary<string, JsonElement> properties)
    {
        properties = new(StringComparer.Ordinal);
        if (value.ValueKind != JsonValueKind.Object) return false;
        foreach (var property in value.EnumerateObject())
            if (!properties.TryAdd(property.Name, property.Value)) return false;
        return properties.Count > 0;
    }
}
