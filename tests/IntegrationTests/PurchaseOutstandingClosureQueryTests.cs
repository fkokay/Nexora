using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class PurchaseOutstandingClosureQueryTests
{
    [Fact]
    public void Purchase_invoices_can_filter_and_sort_by_the_combined_settlement_in_sql()
    {
        using var db = NewTranslationContext();
        var tenant = Guid.Parse("08e84388-523f-4469-9b15-da56321fdc75");
        var paid = AccountClosureBalances.PurchaseSettlements(db, tenant);
        var projection = from invoice in db.PurchaseInvoices
            where invoice.TenantId == tenant
            let totalPaid = paid.Where(x => x.PurchaseInvoiceId == invoice.Id).Sum(x => (decimal?)x.Amount) ?? 0m
            where invoice.GrandTotal - totalPaid > 0m
            orderby totalPaid descending, invoice.Id
            select new { invoice.Id, invoice.GrandTotal, Paid = totalPaid };
        var sql = projection.ToQueryString();
        Assert.Contains("UNION ALL", sql);
        Assert.Contains("[AccountClosureLines]", sql);
        Assert.Contains("[SupplierPayments]", sql);
        Assert.Contains("ORDER BY", sql);
    }

    [Fact]
    public void As_of_reports_can_group_direct_and_matched_payments_with_a_cutoff_in_sql()
    {
        using var db = NewTranslationContext();
        var tenant = Guid.Parse("08e84388-523f-4469-9b15-da56321fdc75");
        var cutoff = new DateOnly(2026, 12, 17);
        var query = AccountClosureBalances.PurchaseSettlements(db, tenant)
            .Where(x => x.SettlementDate <= cutoff)
            .GroupBy(x => x.PurchaseInvoiceId)
            .Select(group => new { Id = group.Key, Total = group.Sum(x => x.Amount) });
        var sql = query.ToQueryString();
        Assert.Contains("UNION ALL", sql);
        Assert.Contains("[PaymentDate]", sql);
        Assert.Contains("[ClosingDate]", sql);
        Assert.Contains("GROUP BY", sql);
        Assert.Contains("<= ", sql);
    }

    private static TenantDbContext NewTranslationContext() =>
        new(new DbContextOptionsBuilder<TenantDbContext>()
            .UseSqlServer("Server=localhost;Database=unused_translation_only;Integrated Security=True;TrustServerCertificate=True")
            .Options);
}