
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static AIERP.Api.IntegrationTests.FiscalCloseRouteSqlAcceptanceHarness;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class StandaloneCustomerCollectionSqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Standalone_creates_one_atomic_unallocated_receipt_and_cross_route_replays_conflict()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("StandaloneCollect");
        var other = await harness.AddCompanyAsync();
        var tenantId = harness.TenantId;
        var date = BusinessDate.Today;
        var buyer = new CustomerAccount { TenantId = tenantId, Code = "QA-BUYER", Name = "Örnek müşteri", Type = CounterpartyType.Customer, IsActive = true };
        var vendor = new CustomerAccount { TenantId = tenantId, Code = "QA-VENDOR", Name = "Örnek tedarikçi", Type = CounterpartyType.Supplier, IsActive = true };
        var invoice = new SalesInvoice { TenantId = tenantId, CustomerId = buyer.Id, Customer = buyer, Code = "SI-UNALLOCATED",
            InvoiceDate = date.AddDays(-3), CurrencyCode = "TRY", Status = SalesInvoiceStatus.Posted, Subtotal = 100m, GrandTotal = 100m };
        var bank = new FinancialAccount { TenantId = tenantId, Code = "QA-BANK", Name = "Örnek banka", Type = FinancialAccountType.Bank, IsActive = true, CurrencyCode = "TRY" };
        var ledgerBank = Account(tenantId, "102", "Banka", LedgerAccountStatementSection.Asset);
        var receivable = Account(tenantId, "120", "Alıcılar", LedgerAccountStatementSection.Asset);
        await using var db = harness.NewTenantDb();
        db.Tenants.Add(harness.Tenant);
        db.CustomerAccounts.AddRange(buyer, vendor);
        db.SalesInvoices.Add(invoice);
        db.FinancialAccounts.Add(bank);
        db.LedgerAccounts.AddRange(ledgerBank, receivable);
        db.LedgerAccountMappings.AddRange(
            new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.SalesReceivable, AccountId = receivable.Id },
            new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FinancialAccountPrefix + bank.Id.ToString("D"), AccountId = ledgerBank.Id });
        await db.SaveChangesAsync();
        harness.StartApi();

        var request = new StandaloneCustomerCollectionWriteRequest(Guid.NewGuid(), buyer.Id, date, 25m, " try ", "Bank transfer", bank.Id, " Banka dekontu ");
        var first = await Post(harness.Client, request, HttpStatusCode.Created);
        var id = first.GetProperty("id").GetGuid();
        Assert.Equal("TRY", first.GetProperty("currencyCode").GetString());
        Assert.Equal("Banka dekontu", first.GetProperty("reference").GetString());
        Assert.Equal(id, (await Post(harness.Client, request with { CurrencyCode = "TRY", Reference = "Banka dekontu" }, HttpStatusCode.OK)).GetProperty("id").GetGuid());
        var changed = await Post(harness.Client, request with { Amount = 26m }, HttpStatusCode.Conflict);
        Assert.Equal("customer_collection_request_conflict", changed.GetProperty("code").GetString());
        await Post(harness.Client, request with { RequestId = Guid.NewGuid(), CurrencyCode = "USD" }, HttpStatusCode.Conflict);
        await Post(harness.Client, request with { RequestId = Guid.NewGuid(), CustomerId = vendor.Id }, HttpStatusCode.Conflict);
        await Post(harness.Client, request with { RequestId = Guid.NewGuid(), PaymentMethod = "Cash" }, HttpStatusCode.Conflict);
        using var foreignClient = harness.ClientFor(other.UserId, other.TenantId);
        await Post(foreignClient, request, HttpStatusCode.NotFound);

        var invoiceRequest = new CustomerCollectionWriteRequest(request.RequestId, date, 25m, "Bank transfer", "Banka dekontu", bank.Id);
        using var invoiceConflict = await harness.Client.PostAsJsonAsync($"/api/sales/invoices/{invoice.Id}/collections", invoiceRequest);
        Assert.Equal(HttpStatusCode.Conflict, invoiceConflict.StatusCode);
        Assert.Equal(id, (await db.CustomerCollections.AsNoTracking().SingleAsync()).Id);
        Assert.Equal(100m, (await db.SalesInvoices.AsNoTracking().SingleAsync()).GrandTotal);
        Assert.Empty(await db.CustomerCollectionAllocations.AsNoTracking().ToListAsync());
        var customerEntry = await db.CustomerLedgerEntries.AsNoTracking().SingleAsync();
        Assert.Equal(id, customerEntry.CustomerCollectionId);
        Assert.Equal(CustomerLedgerDirection.Credit, customerEntry.Direction);
        Assert.Equal(25m, customerEntry.Amount);
        var movement = await db.FinancialAccountTransactions.AsNoTracking().SingleAsync();
        Assert.Equal(bank.Id, movement.FinancialAccountId);
        Assert.Equal(FinancialDirection.Inflow, movement.Direction);
        Assert.Equal(25m, movement.Amount);
        var journal = await db.JournalEntries.AsNoTracking().Include(x => x.Lines).SingleAsync();
        Assert.Equal(id, journal.SourceId);
        Assert.Equal(25m, journal.Lines.Single(x => x.AccountId == ledgerBank.Id).Debit);
        Assert.Equal(25m, journal.Lines.Single(x => x.AccountId == receivable.Id).Credit);

        var invoiceKey = Guid.NewGuid();
        using var allocated = await harness.Client.PostAsJsonAsync($"/api/sales/invoices/{invoice.Id}/collections", invoiceRequest with { RequestId = invoiceKey });
        Assert.Equal(HttpStatusCode.Created, allocated.StatusCode);
        var reverseConflict = await Post(harness.Client, request with { RequestId = invoiceKey }, HttpStatusCode.Conflict);
        Assert.Equal("customer_collection_request_conflict", reverseConflict.GetProperty("code").GetString());
    }

    [Fact]
    public async Task API_validation_rejects_invalid_standalone_requests_before_opening_transaction()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        var invalid = new StandaloneCustomerCollectionWriteRequest(Guid.Empty, Guid.Empty, default,
            1.001m, "123", "Card", Guid.Empty, new string('x', 101));
        var result = await Post(client, invalid, HttpStatusCode.BadRequest);
        var errors = result.GetProperty("errors");
        foreach (var field in new[] { "requestId", "customerId", "collectionDate", "amount", "currencyCode",
                     "paymentMethod", "financialAccountId", "reference" })
            Assert.True(errors.TryGetProperty(field, out _), field);
    }

    [Fact]
    public void Standalone_collection_uses_existing_create_permission()
    {
        var path = StandaloneCustomerCollectionEndpoints.Route;
        Assert.True(PlatformPermissionCatalog.TryResolve(path, "POST", path, new Dictionary<string, string?>(),
            Guid.NewGuid(), Guid.NewGuid(), "TenantUser", out var result));
        Assert.Equal("erp.customer-collections.create", result!.Permission.Code);
    }

    private static async Task<JsonElement> Post(HttpClient client, StandaloneCustomerCollectionWriteRequest body, HttpStatusCode expected)
    {
        using var response = await client.PostAsJsonAsync(StandaloneCustomerCollectionEndpoints.Route, body);
        var content = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"Expected HTTP {(int)expected}, received {(int)response.StatusCode}: {content}");
        if (string.IsNullOrWhiteSpace(content)) return default;
        using var json = JsonDocument.Parse(content);
        return json.RootElement.Clone();
    }
}
