using System.Text.Json;

namespace AIERP.Api;

internal static class PrintSectionHeightValidation
{
    private static readonly HashSet<string> Keys = new(StringComparer.Ordinal) { "title", "identity", "totals", "footer" };
    private const int MaximumHeightMm = 100;

    internal static bool TryRead(JsonElement input, out Dictionary<string, int>? heights)
    {
        heights = null;
        if (input.ValueKind != JsonValueKind.Object) return false;
        var candidate = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var property in input.EnumerateObject())
        {
            if (!Keys.Contains(property.Name) || property.Value.ValueKind != JsonValueKind.Number
                || !property.Value.TryGetInt32(out var height) || height is < 1 or > MaximumHeightMm
                || !candidate.TryAdd(property.Name, height)) return false;
        }
        if (!Valid(candidate)) return false;
        heights = candidate;
        return true;
    }

    internal static bool Valid(IReadOnlyDictionary<string, int> heights) =>
        heights.Count > 0 && heights.All(entry => Keys.Contains(entry.Key) && entry.Value is >= 1 and <= MaximumHeightMm);
}
