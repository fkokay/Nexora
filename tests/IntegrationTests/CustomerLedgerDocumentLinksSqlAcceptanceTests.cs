using System.Net;
using System.Net.Http.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class CustomerLedgerDocumentLinksSqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Recent_ledger_page_links_exact_document_and_redacts_unauthorized_target()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("CustomerLedgerLinks");
        var tenantId = harness.TenantId;
        var reader = new AppUser { Email = $"ledger-links-{harness.Suffix}@example.invalid", DisplayName = "Synthetic ledger reader", PasswordHash = "test", IsActive = true };
        var customer = new CustomerAccount { TenantId = tenantId, Type = CounterpartyType.Customer, Code = "CAR-LINK", Name = "Atlas Makine", CurrencyCode = "TRY", IsActive = true };
        var invoice = new SalesInvoice
        {
            TenantId = tenantId, Customer = customer, Code = "SAT-2026-0042", Status = SalesInvoiceStatus.Posted,
            InvoiceDate = new DateOnly(2026, 12, 10), CurrencyCode = "TRY", GrandTotal = 100m
        };
        CustomerLedgerEntry Entry(int day, SalesInvoice? document = null, CustomerLedgerEntry? original = null) => new()
        {
            TenantId = tenantId, Customer = customer, EntryDate = new DateOnly(2026, 12, day),
            Direction = original is null ? CustomerLedgerDirection.Debit : CustomerLedgerDirection.Credit,
            CurrencyCode = "TRY", Amount = 100m, Description = "Description deliberately has no document number",
            SalesInvoice = document, ReversalOf = original
        };
        var original = Entry(10, invoice);
        var reversal = Entry(15, original: original);
        var manual = Entry(14);
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.CustomerAccounts.Add(customer);
            db.SalesInvoices.Add(invoice);
            db.CustomerLedgerEntries.AddRange(original, reversal, manual);
            await db.SaveChangesAsync();
        }
        await using (var platform = harness.NewPlatformDb())
        {
            platform.Users.Add(reader);
            platform.TenantMemberships.Add(new TenantMembership { TenantId = tenantId, User = reader, Role = "TenantUser" });
            platform.TenantPermissionRules.Add(new TenantPermissionRule
            {
                TenantId = tenantId, SubjectType = TenantPermissionSubjectType.User, SubjectUserId = reader.Id,
                PermissionCode = "erp.customers.read", ResourceType = "erp.customers",
                Effect = TenantPermissionEffect.Allow, IsActive = true
            });
            await platform.SaveChangesAsync();
        }
        harness.StartApi();
        using var restricted = harness.ClientFor(reader.Id);
        restricted.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        var ledgerPath = $"/api/customers/{customer.Id:D}/ledger";

        async Task<CustomerLedgerPage> Read(HttpClient client, string query)
        {
            using var response = await client.GetAsync(ledgerPath + "?" + query);
            Assert.True(response.StatusCode == HttpStatusCode.OK, $"{response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
            return (await response.Content.ReadFromJsonAsync<CustomerLedgerPage>())!;
        }

        var page = await Read(harness.Client, "includeSources=true&page=1&pageSize=2");
        Assert.Equal(3, page.TotalCount);
        Assert.Equal(new[] { reversal.Id, manual.Id }, page.Items.Select(x => x.Id));
        Assert.Equal(invoice.Code, page.Items[0].SourceCode);
        Assert.Equal(invoice.Id, page.Items[0].SourceOpenId);
        Assert.Equal("SalesInvoice", page.Items[0].SourceType);
        Assert.True(page.Items[0].IsReversal);
        Assert.Null(page.Items[1].SourceCode);
        Assert.Null(page.Items[1].SourceOpenId);
        Assert.Null((await Read(harness.Client, "page=1&pageSize=1")).Items[0].SourceOpenId);

        var denied = Assert.Single((await Read(restricted, "includeSources=true&page=1&pageSize=1")).Items);
        Assert.Equal(invoice.Code, denied.SourceCode);
        Assert.Null(denied.SourceOpenId);
        using var destination = await restricted.GetAsync($"/api/sales/invoices/{invoice.Id:D}");
        Assert.Equal(HttpStatusCode.Forbidden, destination.StatusCode);
    }
}
