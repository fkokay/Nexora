using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

public static class CustomerReportEndpoints
{
    public static void MapCustomerReportEndpoints(this WebApplication app)
    {
        var reports = app.MapGroup("/api/customers/reports").WithTags("Cari Raporları").RequireAuthorization();
        reports.RequireVisibleCustomerRows();
        reports.MapGet("/balances", BalanceList);
        reports.MapGet("/aging", AgingList);
    }

    private static async Task<IResult> BalanceList(DateOnly? asOfDate, string? type, string? currencyCode, bool? hideZero,
        int? page, int? pageSize, Guid? customerId, ClaimsPrincipal principal, TenantDbContext db, PlatformDbContext platformDb, CancellationToken ct)
    {
        if (!TryScope(principal, out var tenantId, out var userId, out var role)) return Results.Forbid();
        var asOf = asOfDate ?? BusinessDate.Today;
        var accounts = db.CustomerAccounts.AsNoTracking().Where(x => x.TenantId == tenantId);
        accounts = await CustomerCollectionPermissionFilter.ApplyAsync(platformDb, tenantId, userId, role, accounts, ct);
        if (customerId is { } selectedId) accounts = accounts.Where(x => x.Id == selectedId);
        if (type?.ToLowerInvariant() is "customer" or "müşteri") accounts = accounts.Where(x => x.Type == CounterpartyType.Customer);
        else if (type?.ToLowerInvariant() is "supplier" or "tedarikçi") accounts = accounts.Where(x => x.Type == CounterpartyType.Supplier);
        else if (type?.ToLowerInvariant() is "both" or "her-ikisi") accounts = accounts.Where(x => x.Type == CounterpartyType.Both);
        var accountRows = await accounts.Select(x => new { x.Id, x.Code, x.Name, x.Type, x.CurrencyCode }).ToListAsync(ct);
        var ids = accountRows.Select(x => x.Id).ToArray();
        var ledger = await db.CustomerLedgerEntries.AsNoTracking()
            .Where(x => x.TenantId == tenantId && ids.Contains(x.CustomerId) && x.EntryDate <= asOf)
            .Select(x => new { x.CustomerId, x.Direction, x.Amount, x.CurrencyCode }).ToListAsync(ct);
        var sums = ledger.GroupBy(x => (x.CustomerId, x.CurrencyCode)).ToDictionary(g => g.Key,
            g => (Debit: g.Where(x => x.Direction == CustomerLedgerDirection.Debit).Sum(x => x.Amount),
                  Credit: g.Where(x => x.Direction == CustomerLedgerDirection.Credit).Sum(x => x.Amount)));
        var rows = accountRows.SelectMany(x =>
        {
            var currencies = sums.Keys.Where(k => k.CustomerId == x.Id).Select(k => k.CurrencyCode).ToList();
            if (currencies.Count == 0) currencies.Add(x.CurrencyCode);
            return currencies.Where(c => string.IsNullOrWhiteSpace(currencyCode) || c == currencyCode.Trim().ToUpperInvariant()).Select(currency =>
            {
                var totals = sums.GetValueOrDefault((x.Id, currency));
                var signed = totals.Debit - totals.Credit;
                return new CustomerBalanceReportRow(x.Id, x.Code, x.Name, x.Type.ToString(), currency,
                    Math.Max(0m, signed), Math.Max(0m, -signed), Math.Abs(signed), signed >= 0 ? "B" : "A");
            });
        }).Where(x => hideZero != true || x.Balance != 0m)
          .OrderBy(x => x.Code).ThenBy(x => x.CurrencyCode).ThenBy(x => x.CustomerId).ToList();
        var totalsRow = new CustomerBalanceReportTotals(rows.GroupBy(x => x.CurrencyCode).ToDictionary(g => g.Key, g => g.Sum(x => x.Debit)),
            rows.GroupBy(x => x.CurrencyCode).ToDictionary(g => g.Key, g => g.Sum(x => x.Credit)),
            rows.GroupBy(x => x.CurrencyCode).ToDictionary(g => g.Key, g => g.Sum(x => x.BalanceDirection == "B" ? x.Balance : -x.Balance)));
        var p = Math.Max(1, page ?? 1); var size = Math.Clamp(pageSize ?? 50, 1, 200);
        return Results.Ok(new CustomerBalanceReportResult(rows.Skip((p - 1) * size).Take(size).ToList(), rows.Count, p, size, totalsRow, asOf));
    }

    private static async Task<IResult> AgingList(DateOnly? asOfDate, string? direction, string? currencyCode, string? q,
        int? page, int? pageSize, Guid? customerId, ClaimsPrincipal principal, TenantDbContext db, PlatformDbContext platformDb, CancellationToken ct)
    {
        if (!TryScope(principal, out var tenantId, out var userId, out var role)) return Results.Forbid();
        var asOf = asOfDate ?? BusinessDate.Today;
        var accounts = db.CustomerAccounts.AsNoTracking().Where(x => x.TenantId == tenantId);
        accounts = await CustomerCollectionPermissionFilter.ApplyAsync(platformDb, tenantId, userId, role, accounts, ct);
        if (customerId is { } selectedId) accounts = accounts.Where(x => x.Id == selectedId);
        var wanted = direction?.Equals("Borçlar", StringComparison.OrdinalIgnoreCase) == true || direction?.Equals("payables", StringComparison.OrdinalIgnoreCase) == true;
        accounts = wanted
            ? accounts.Where(x => x.Type == CounterpartyType.Supplier || x.Type == CounterpartyType.Both)
            : accounts.Where(x => x.Type == CounterpartyType.Customer || x.Type == CounterpartyType.Both);
        if (!string.IsNullOrWhiteSpace(q)) { var term = q.Trim(); accounts = accounts.Where(x => x.Code.Contains(term) || x.Name.Contains(term)); }
        var accountRows = await accounts.Select(x => new { x.Id, x.Code, x.Name, x.CurrencyCode, x.PaymentTermDays }).ToListAsync(ct);
        var ids = accountRows.Select(x => x.Id).ToArray();
        var invoices = new List<AgingInvoice>();
        if (!wanted)
        {
            var sales = await db.SalesInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.CustomerId) && x.Status == SalesInvoiceStatus.Posted && x.InvoiceDate <= asOf)
                .Select(x => new AgingInvoice(x.Id, x.CustomerId, x.Code, x.InvoiceDate, x.InvoiceDate.AddDays(x.Customer.PaymentTermDays), x.CurrencyCode, x.GrandTotal)).ToListAsync(ct);
            var salesIds = sales.Select(x => x.Id).ToArray();
            var collected = await AccountClosureBalances.SalesSettlements(db, tenantId, asOf).Where(x => salesIds.Contains(x.SalesInvoiceId) && x.SettlementDate <= asOf)
                .GroupBy(x => x.SalesInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(y => y.Amount) }).ToDictionaryAsync(x => x.Id, x => x.Amount, ct);
            var returned = await db.SalesReturns.AsNoTracking().Where(x => x.TenantId == tenantId && salesIds.Contains(x.SalesInvoiceId) && x.Status == SalesReturnStatus.Posted)
                .GroupBy(x => x.SalesInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(y => y.GrandTotal) }).ToDictionaryAsync(x => x.Id, x => x.Amount, ct);
            invoices.AddRange(sales.Select(x =>
            {
                var calculated = SalesInvoiceReceivableCalculator.Calculate(
                    new SalesInvoiceReceivableCalculator.Source(x.Id, x.Code, "", x.InvoiceDate, x.Currency, x.Total, x.DueDate.DayNumber - x.InvoiceDate.DayNumber),
                    collected.GetValueOrDefault(x.Id), returned.GetValueOrDefault(x.Id), asOf);
                return x with { Remaining = calculated.Remaining, DueDate = calculated.DueDate };
            }));
        }
        if (wanted)
        {
            var purchases = await db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.SupplierId) && x.Status == PurchaseInvoiceStatus.Posted && x.InvoiceDate <= asOf)
                .Select(x => new AgingInvoice(x.Id, x.SupplierId, x.Code, x.InvoiceDate, x.DueDate, x.CurrencyCode, x.GrandTotal)).ToListAsync(ct);
            var purchaseIds = purchases.Select(x => x.Id).ToArray();
            var paid = await AccountClosureBalances.PurchaseSettlements(db, tenantId, asOf).Where(x => purchaseIds.Contains(x.PurchaseInvoiceId) && x.SettlementDate <= asOf)
                .GroupBy(x => x.PurchaseInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(y => y.Amount) }).ToDictionaryAsync(x => x.Id, x => x.Amount, ct);
            var returned = await db.SupplierReturns.AsNoTracking().Where(x => x.TenantId == tenantId && purchaseIds.Contains(x.PurchaseInvoiceId) && x.Status == SupplierReturnStatus.Posted)
                .GroupBy(x => x.PurchaseInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(y => y.GrandTotal) }).ToDictionaryAsync(x => x.Id, x => x.Amount, ct);
            invoices.AddRange(purchases.Select(x => x with { Remaining = PurchaseInvoiceWorkflow.Outstanding(x.Total, paid.GetValueOrDefault(x.Id), returned.GetValueOrDefault(x.Id)) }));
        }
        invoices = invoices.Where(x => x.Remaining > 0 && (string.IsNullOrWhiteSpace(currencyCode) || x.Currency == currencyCode.Trim().ToUpperInvariant())).ToList();
        var accountMap = accountRows.ToDictionary(x => x.Id);
        var rows = invoices.GroupBy(x => (x.CustomerId, x.Currency)).Select(g =>
        {
            var account = accountMap[g.Key.CustomerId];
            decimal current = 0, d30 = 0, d60 = 0, d90 = 0, over90 = 0;
            foreach (var invoice in g)
            {
                var overdue = asOf.DayNumber - invoice.DueDate.DayNumber;
                if (overdue <= 0) current += invoice.Remaining;
                else if (overdue <= 30) d30 += invoice.Remaining;
                else if (overdue <= 60) d60 += invoice.Remaining;
                else if (overdue <= 90) d90 += invoice.Remaining;
                else over90 += invoice.Remaining;
            }
            return new CustomerAgingReportRow(account.Id, account.Code, account.Name, g.Key.Currency, current, d30, d60, d90, over90, current + d30 + d60 + d90 + over90);
        }).OrderBy(x => x.Code).ThenBy(x => x.CurrencyCode).ToList();
        var totals = rows.GroupBy(x => x.CurrencyCode).ToDictionary(g => g.Key, g => new CustomerAgingCurrencyTotals(g.Sum(x => x.NotDue), g.Sum(x => x.Days1To30), g.Sum(x => x.Days31To60), g.Sum(x => x.Days61To90), g.Sum(x => x.Over90), g.Sum(x => x.Total)));
        var p = Math.Max(1, page ?? 1); var size = Math.Clamp(pageSize ?? 50, 1, 200);
        return Results.Ok(new CustomerAgingReportResult(rows.Skip((p - 1) * size).Take(size).ToList(), rows.Count, p, size, totals, asOf,
            invoices.Select(x => new CustomerAgingInvoice(x.Id, x.CustomerId, x.Code, x.InvoiceDate, x.DueDate, x.Currency, x.Remaining)).ToList()));
    }

    private static bool TryScope(ClaimsPrincipal p, out Guid tenant, out Guid user, out string role)
    {
        role = p.FindFirstValue("role") ?? string.Empty;
        var hasTenant = Guid.TryParse(p.FindFirstValue("tenant_id"), out tenant);
        var hasUser = Guid.TryParse(p.FindFirstValue(ClaimTypes.NameIdentifier) ?? p.FindFirstValue("sub"), out user);
        return hasTenant && hasUser;
    }
    private sealed record AgingInvoice(Guid Id, Guid CustomerId, string Code, DateOnly InvoiceDate, DateOnly DueDate, string Currency, decimal Total, decimal Remaining = 0m);
}

public sealed record CustomerBalanceReportRow(Guid CustomerId, string Code, string Name, string Type, string CurrencyCode, decimal Debit, decimal Credit, decimal Balance, string BalanceDirection);
public sealed record CustomerBalanceReportTotals(IReadOnlyDictionary<string, decimal> Debit, IReadOnlyDictionary<string, decimal> Credit, IReadOnlyDictionary<string, decimal> Net);
public sealed record CustomerBalanceReportResult(IReadOnlyList<CustomerBalanceReportRow> Rows, int Total, int Page, int PageSize, CustomerBalanceReportTotals Totals, DateOnly AsOfDate);
public sealed record CustomerAgingReportRow(Guid CustomerId, string Code, string Name, string CurrencyCode, decimal NotDue, decimal Days1To30, decimal Days31To60, decimal Days61To90, decimal Over90, decimal Total);
public sealed record CustomerAgingCurrencyTotals(decimal NotDue, decimal Days1To30, decimal Days31To60, decimal Days61To90, decimal Over90, decimal Total);
public sealed record CustomerAgingInvoice(Guid Id, Guid CustomerId, string Code, DateOnly InvoiceDate, DateOnly DueDate, string CurrencyCode, decimal Remaining);
public sealed record CustomerAgingReportResult(IReadOnlyList<CustomerAgingReportRow> Rows, int Total, int Page, int PageSize, IReadOnlyDictionary<string, CustomerAgingCurrencyTotals> Totals, DateOnly AsOfDate, IReadOnlyList<CustomerAgingInvoice> Invoices);
