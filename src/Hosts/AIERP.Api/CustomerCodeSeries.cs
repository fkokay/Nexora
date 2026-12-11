using System.Globalization;
using System.Numerics;
using System.Security.Claims;
using System.Text.RegularExpressions;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>Determines the next terminal numeric code without touching another firm's codes or guessing a subseries.</summary>
internal static partial class CustomerCodeSeries
{
    private const int MaxCodeLength = 64;
    private const int DefaultWidth = 3;
    private static readonly char[] Separators = ['.', '-', '_'];

    internal const string InvalidSeries = "Geçerli bir cari kodu serisi girin (ör. 120 veya 120.01).";
    internal const string AmbiguousSeries = "Bu önekte birden fazla seri var. Tam seri önekini yazın (ör. 120.01 veya 120.02).";
    internal const string SeriesExhausted = "Bu seri 64 karakterlik cari kodu sınırını aşıyor. Daha kısa bir seri kullanın.";

    [GeneratedRegex(@"^[A-Z0-9]+(?:[._-][A-Z0-9]+)*[._-]?$", RegexOptions.CultureInvariant)]
    private static partial Regex SeriesPattern();

    internal static bool TryNormalize(string? series, out string value)
    {
        value = series?.Trim().ToUpperInvariant() ?? "";
        return value.Length is > 0 and <= MaxCodeLength - DefaultWidth - 1 && SeriesPattern().IsMatch(value);
    }

    internal static bool TrySuggest(string series, IEnumerable<string> codes, out string code, out string? error)
    {
        code = "";
        error = null;
        if (!TryNormalize(series, out series))
        {
            error = InvalidSeries;
            return false;
        }

        var exact = Separators.Contains(series[^1]);
        string? stem = null;
        BigInteger maximum = BigInteger.Zero;
        var width = DefaultWidth;
        foreach (var existing in codes)
        {
            var normalized = existing.Trim().ToUpperInvariant();
            if (!normalized.StartsWith(series, StringComparison.Ordinal) || normalized.Length <= series.Length
                || (!exact && !Separators.Contains(normalized[series.Length])))
                continue;
            var split = normalized.LastIndexOfAny(Separators);
            if (split < 0 || split == normalized.Length - 1) continue;
            var candidateStem = normalized[..(split + 1)];
            if (exact && candidateStem != series) continue;
            var suffix = normalized.AsSpan(split + 1);
            if (suffix.IndexOfAnyExceptInRange('0', '9') >= 0 || !BigInteger.TryParse(suffix, NumberStyles.None, CultureInfo.InvariantCulture, out var number)) continue;
            if (stem is not null && stem != candidateStem)
            {
                error = AmbiguousSeries;
                return false;
            }
            // Keep leading zeros from the series, even if a manually added code had fewer digits.
            width = stem is null ? suffix.Length : Math.Max(width, suffix.Length);
            stem = candidateStem;
            maximum = BigInteger.Max(maximum, number);
        }

        stem ??= exact ? series : series + ".";
        code = stem + (maximum + 1).ToString(CultureInfo.InvariantCulture).PadLeft(width, '0');
        if (code.Length <= MaxCodeLength) return true;
        code = "";
        error = SeriesExhausted;
        return false;
    }

    internal static async Task<List<string>> ReadCodesAsync(TenantDbContext db, Guid tenantId, string prefix, bool lockForWrite, CancellationToken ct)
    {
        if (lockForWrite && db.Database.IsSqlServer())
        {
            // A tenant+code index range lock covers existing rows AND the insertion gap, including a new series.
            // Caller holds the transaction across this read and the create. Escape SQL LIKE metacharacters.
            var pattern = prefix.Replace("_", "[_]", StringComparison.Ordinal) + "%";
            return await db.Database.SqlQuery<string>($"SELECT [Code] AS [Value] FROM [dbo].[CustomerAccounts] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Code] LIKE {pattern}").ToListAsync(ct);
        }
        return await db.CustomerAccounts.AsNoTracking()
            .Where(row => row.TenantId == tenantId && row.Code.StartsWith(prefix))
            .Select(row => row.Code)
            .ToListAsync(ct);
    }

    internal static void MapCustomerCodeSeriesPreview(this RouteGroupBuilder customers)
    {
        // POST shares the normal customer-create permission even though this endpoint never writes.
        customers.MapPost("/code-series/preview", async (CustomerCodeSeriesRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Guid.TryParse(user.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            if (!TryNormalize(request.Series, out var series))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["code"] = [InvalidSeries] });
            var codes = await ReadCodesAsync(db, tenantId, series, lockForWrite: false, ct);
            return TrySuggest(series, codes, out var code, out var error)
                ? Results.Ok(new { code, series })
                : Results.Conflict(new { error });
        });
    }

    internal sealed record CustomerCodeSeriesRequest(string? Series);
}
