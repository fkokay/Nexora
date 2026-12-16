
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class CustomerListLedgerTotalsTests
{
    [Fact]
    public async Task Aggregates_visible_page_by_currency_and_ignores_future_and_other_company_movements()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        var tenant = ErpOperationCatalogTests.TenantA;
        var foreignTenant = ErpOperationCatalogTests.TenantB;
        var today = BusinessDate.Today;
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var account = new CustomerAccount { TenantId = tenant, Code = "QA.001", Name = "Örnek Mutabakat", CurrencyCode = "TRY", IsActive = true };
            var zero = new CustomerAccount { TenantId = tenant, Code = "QA.002", Name = "Örnek Sıfır", CurrencyCode = "EUR", IsActive = true };
            var other = new CustomerAccount { TenantId = foreignTenant, Code = "QA.001", Name = "Örnek Başka Firma", CurrencyCode = "TRY", IsActive = true };
            db.CustomerAccounts.AddRange(account, zero, other);
            CustomerLedgerEntry Entry(CustomerAccount owner, string currency, decimal amount, CustomerLedgerDirection direction, DateOnly date)
                => new() { TenantId = owner.TenantId, CustomerId = owner.Id, CurrencyCode = currency, Direction = direction, Amount = amount, EntryDate = date };
            db.CustomerLedgerEntries.AddRange(
                Entry(account, "TRY", 150m, CustomerLedgerDirection.Debit, today),
                Entry(account, "TRY", 60m, CustomerLedgerDirection.Credit, today),
                Entry(account, "EUR", 8m, CustomerLedgerDirection.Credit, today),
                Entry(account, "TRY", 500m, CustomerLedgerDirection.Debit, today.AddDays(1)),
                Entry(other, "TRY", 990m, CustomerLedgerDirection.Debit, today));
            await db.SaveChangesAsync();
        }
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        async Task<JsonElement> Item(string code, bool include)
        {
            using var result = await client.GetFromJsonAsync<JsonDocument>("/api/customers?q=" + code + "&pageSize=1&includeLedgerTotals=" + include.ToString().ToLowerInvariant());
            var rows = result!.RootElement.GetProperty("items");
            Assert.Equal(1, rows.GetArrayLength());
            return rows[0].Clone();
        }
        var posted = await Item("QA.001", true);
        Assert.Equal("-8,00 EUR · 90,00 TRY", posted.GetProperty("ledgerBalanceText").GetString());
        Assert.Equal("0,00 EUR · 150,00 TRY", posted.GetProperty("ledgerDebitText").GetString());
        Assert.Equal("8,00 EUR · 60,00 TRY", posted.GetProperty("ledgerCreditText").GetString());
        Assert.Equal("0,00 EUR", (await Item("QA.002", true)).GetProperty("ledgerBalanceText").GetString());
        Assert.Null((await Item("QA.001", false)).GetProperty("ledgerBalanceText").GetString());
    }
}
