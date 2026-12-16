
using System.Globalization;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class CustomerListLedgerTotals
{
    private static readonly CultureInfo DisplayCulture = CultureInfo.GetCultureInfo("tr-TR");

    // The caller has already applied tenant and customer row authorization and page filtering.
    // Use the same as-of and direction as Cari Bakiye Listesi; Borç/Alacak here are ledger
    // movement totals (gross debit/credit), not the directional open balance shown there.
    internal static async Task<List<CustomerView>> AddAsync(TenantDbContext db, Guid tenantId,
        List<CustomerView> page, DateOnly asOf, CancellationToken cancellationToken)
    {
        var ids = page.Select(row => row.Id).ToArray();
        var totals = await db.CustomerLedgerEntries.AsNoTracking()
            .Where(row => row.TenantId == tenantId && ids.Contains(row.CustomerId) && row.EntryDate <= asOf)
            .GroupBy(row => new { row.CustomerId, row.CurrencyCode })
            .Select(g => new
            {
                g.Key.CustomerId,
                g.Key.CurrencyCode,
                Debit = g.Sum(row => row.Direction == CustomerLedgerDirection.Debit ? row.Amount : 0m),
                Credit = g.Sum(row => row.Direction == CustomerLedgerDirection.Credit ? row.Amount : 0m)
            }).ToListAsync(cancellationToken);
        var lookup = totals.ToLookup(row => row.CustomerId);
        return page.Select(row =>
        {
            var sums = lookup[row.Id].OrderBy(sum => sum.CurrencyCode, StringComparer.Ordinal).ToArray();
            var zero = Format(0m, row.CurrencyCode);
            return row with
            {
                LedgerBalanceText = sums.Length == 0 ? zero : string.Join(" · ", sums.Select(sum => Format(sum.Debit - sum.Credit, sum.CurrencyCode))),
                LedgerDebitText = sums.Length == 0 ? zero : string.Join(" · ", sums.Select(sum => Format(sum.Debit, sum.CurrencyCode))),
                LedgerCreditText = sums.Length == 0 ? zero : string.Join(" · ", sums.Select(sum => Format(sum.Credit, sum.CurrencyCode)))
            };
        }).ToList();
    }

    private static string Format(decimal amount, string currencyCode) => amount.ToString("N2", DisplayCulture) + " " + currencyCode;
}
