using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Xunit;
using static AIERP.Api.IntegrationTests.FiscalCloseRouteSqlAcceptanceHarness;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class StandaloneSupplierPaymentSqlAcceptanceTests
{
    [Fact]
    public void Standalone_payment_uses_supplier_payment_create_permission()
    {
        var path = StandaloneSupplierPaymentEndpoints.Route;
        Assert.True(PlatformPermissionCatalog.TryResolve(path, "POST", path, new Dictionary<string, string?>(),
            Guid.NewGuid(), Guid.NewGuid(), "TenantUser", out var result));
        Assert.Equal("erp.supplier-payments.create", result!.Permission.Code);
        var financePath = $"/api/finance/accounts/{Guid.NewGuid():D}";
        Assert.True(PlatformPermissionCatalog.TryResolve(financePath, "GET", "/api/finance/accounts/{id:guid}",
            new Dictionary<string, string?>(), Guid.NewGuid(), Guid.NewGuid(), "TenantUser", out var finance));
        Assert.Equal("erp.finance-accounts.read", finance!.Permission.Code);
    }

    [Fact]
    public void Invalid_payload_is_rejected_instead_of_starting_an_invalid_payment()
    {
        var bad = new StandaloneSupplierPaymentWriteRequest(Guid.Empty, Guid.Empty, default,
            1.001m, "123", "Card", Guid.Empty, new string('x', 101));
        Assert.Equal(new[] { "amount", "currencyCode", "financialAccountId", "paymentDate", "paymentMethod", "reference", "requestId", "supplierId" },
            StandaloneSupplierPaymentEndpoints.Validate(bad).Keys.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Migration_makes_only_the_invoice_optional_and_guards_rollback()
    {
        using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>()
            .UseSqlServer("Server=localhost;Database=unused_script_only;Integrated Security=True;TrustServerCertificate=True").Options);
        var model = db.Model.FindEntityType(typeof(SupplierPayment))!;
        Assert.True(model.FindProperty(nameof(SupplierPayment.PurchaseInvoiceId))!.IsNullable);
        Assert.False(model.FindProperty(nameof(SupplierPayment.SupplierId))!.IsNullable);
        using var platform = new PlatformDbContext(new DbContextOptionsBuilder<PlatformDbContext>()
            .UseSqlServer("Server=localhost;Database=unused_script_only;Integrated Security=True;TrustServerCertificate=True").Options);
        Assert.False(platform.Model.FindEntityType(typeof(SupplierPayment))!.FindProperty(nameof(SupplierPayment.PurchaseInvoiceId))!.IsNullable);
        const string previous = "20261216213000_AddCustomerBankAccounts";
        const string current = "20261216220000_AllowUnallocatedSupplierPayments";
        var migrator = db.GetService<IMigrator>();
        var up = migrator.GenerateScript(previous, current);
        Assert.Contains("ALTER COLUMN [PurchaseInvoiceId] uniqueidentifier NULL", up);
        Assert.Contains("CK_SupplierPayments_StandaloneAccount", up);
        Assert.DoesNotContain("DROP COLUMN", up);
        var down = migrator.GenerateScript(current, previous);
        Assert.Contains("THROW 50001", down);
        Assert.Contains("ALTER COLUMN [PurchaseInvoiceId] uniqueidentifier NOT NULL", down);
    }

    [Fact]
    public async Task Api_route_rejects_invalid_requests_before_opening_transaction()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        var bad = new StandaloneSupplierPaymentWriteRequest(Guid.Empty, Guid.Empty, default, 1.001m,
            "123", "Card", Guid.Empty, new string('x', 101));
        var result = await Post(client, bad, HttpStatusCode.BadRequest);
        Assert.True(result.GetProperty("errors").TryGetProperty("supplierId", out _));
    }

    [SqlServerAcceptanceFact]
    public async Task Standalone_debits_supplier_and_credits_bank_once_without_invoice_allocation()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("StandaloneSupplier");
        var other = await harness.AddCompanyAsync();
        var tenant = harness.TenantId;
        var date = BusinessDate.Today;
        var supplier = new CustomerAccount { TenantId = tenant, Code = "QA-VENDOR", Name = "Örnek tedarikçi", Type = CounterpartyType.Both, IsActive = true };
        var bank = new FinancialAccount { TenantId = tenant, Code = "QA-BANK", Name = "Örnek banka", Type = FinancialAccountType.Bank, IsActive = true, CurrencyCode = "TRY" };
        var cash = new FinancialAccount { TenantId = tenant, Code = "QA-CASH", Name = "Örnek kasa", Type = FinancialAccountType.Cash, IsActive = true, CurrencyCode = "TRY" };
        var bankLedger = Account(tenant, "102", "Banka", LedgerAccountStatementSection.Asset);
        var payable = Account(tenant, "320", "Satıcılar", LedgerAccountStatementSection.Liability);
        await using var db = harness.NewTenantDb();
        db.Tenants.Add(harness.Tenant);
        db.CustomerAccounts.Add(supplier);
        db.FinancialAccounts.AddRange(bank, cash);
        db.LedgerAccounts.AddRange(bankLedger, payable);
        db.LedgerAccountMappings.AddRange(
            new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.PurchasePayable, AccountId = payable.Id },
            new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.FinancialAccountPrefix + bank.Id.ToString("D"), AccountId = bankLedger.Id });
        await db.SaveChangesAsync();
        harness.StartApi();

        var request = new StandaloneSupplierPaymentWriteRequest(Guid.NewGuid(), supplier.Id, date, 25m, " try ", "Bank transfer", bank.Id, " Banka dekontu ");
        var posted = await Post(harness.Client, request, HttpStatusCode.Created);
        var id = posted.GetProperty("id").GetGuid();
        var replay = await Post(harness.Client, request with { CurrencyCode = "TRY", Reference = "Banka dekontu" }, HttpStatusCode.OK);
        Assert.Equal(id, replay.GetProperty("id").GetGuid());
        var changed = await Post(harness.Client, request with { Amount = 26m }, HttpStatusCode.Conflict);
        Assert.Equal("supplier_payment_request_conflict", changed.GetProperty("code").GetString());
        await Post(harness.Client, request with { RequestId = Guid.NewGuid(), CurrencyCode = "EUR" }, HttpStatusCode.Conflict);
        await Post(harness.Client, request with { RequestId = Guid.NewGuid(), FinancialAccountId = cash.Id, PaymentMethod = "Cash" }, HttpStatusCode.Conflict);
        await Post(harness.Client, request with { RequestId = Guid.NewGuid(), PaymentDate = date.AddDays(1) }, HttpStatusCode.BadRequest);
        using var foreign = harness.ClientFor(other.UserId, other.TenantId);
        await Post(foreign, request, HttpStatusCode.NotFound);

        var payment = await db.SupplierPayments.AsNoTracking().SingleAsync();
        Assert.Equal(id, payment.Id);
        Assert.Null(payment.PurchaseInvoiceId);
        Assert.Empty(await db.PurchaseInvoices.AsNoTracking().ToListAsync());
        var entry = await db.CustomerLedgerEntries.AsNoTracking().SingleAsync();
        Assert.Equal(id, entry.SupplierPaymentId);
        Assert.Equal(CustomerLedgerDirection.Debit, entry.Direction);
        Assert.Equal(25m, entry.Amount);
        var movement = await db.FinancialAccountTransactions.AsNoTracking().SingleAsync();
        Assert.Equal(bank.Id, movement.FinancialAccountId);
        Assert.Equal(FinancialDirection.Outflow, movement.Direction);
        Assert.Equal(25m, movement.Amount);
        var journal = await db.JournalEntries.AsNoTracking().Include(x => x.Lines).SingleAsync();
        Assert.Equal(id, journal.SourceId);
        Assert.Equal(25m, journal.Lines.Single(x => x.AccountId == bankLedger.Id).Credit);
        Assert.Equal(25m, journal.Lines.Single(x => x.AccountId == payable.Id).Debit);
    }

    [SqlServerAcceptanceFact]
    public async Task Four_standalone_directions_post_once_with_the_correct_control_account()
    {
        await using var harness = await AccountClosureTests.ClosureHarness.CreateAsync(app =>
        {
            app.MapGroup("/api/customer-collections").RequireAuthorization().MapStandaloneCustomerCollection();
            app.MapGroup("/api/purchasing/payments").RequireAuthorization().MapStandaloneSupplierPayment();
        });
        var tenant = harness.TenantId;
        var date = BusinessDate.Today;
        var buyer = new CustomerAccount { TenantId = tenant, Code = "QA-RF-BUYER", Name = "Örnek müşteri", Type = CounterpartyType.Customer, IsActive = true };
        var vendor = new CustomerAccount { TenantId = tenant, Code = "QA-RF-VENDOR", Name = "Örnek tedarikçi", Type = CounterpartyType.Supplier, IsActive = true };
        var both = new CustomerAccount { TenantId = tenant, Code = "QA-RF-BOTH", Name = "Örnek ortak cari", Type = CounterpartyType.Both, IsActive = true };
        var bank = new FinancialAccount { TenantId = tenant, Code = "QA-RF-BANK", Name = "Örnek banka", Type = FinancialAccountType.Bank, IsActive = true, CurrencyCode = "TRY" };
        var bankLedger = Account(tenant, "10299", "Banka", LedgerAccountStatementSection.Asset);
        var receivable = Account(tenant, "12099", "Alıcılar", LedgerAccountStatementSection.Asset);
        var payable = Account(tenant, "32099", "Satıcılar", LedgerAccountStatementSection.Liability);
        await using var db = harness.NewTenantDb();
        db.CustomerAccounts.AddRange(buyer, vendor, both);
        db.FinancialAccounts.Add(bank);
        db.LedgerAccounts.AddRange(bankLedger, receivable, payable);
        db.LedgerAccountMappings.AddRange(
            new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.PurchasePayable, AccountId = payable.Id },
            new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.SalesReceivable, AccountId = receivable.Id },
            new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.FinancialAccountPrefix + bank.Id.ToString("D"), AccountId = bankLedger.Id });
        await db.SaveChangesAsync();

        var customersPay = new StandaloneCustomerCollectionWriteRequest(Guid.NewGuid(), buyer.Id, date, 13m, "TRY", "Bank transfer", bank.Id, CounterpartySide: "Customer");
        var supplierRefund = new StandaloneCustomerCollectionWriteRequest(Guid.NewGuid(), vendor.Id, date, 17m, "TRY", "Bank transfer", bank.Id, CounterpartySide: "Supplier");
        var paySupplier = new StandaloneSupplierPaymentWriteRequest(Guid.NewGuid(), both.Id, date, 25m, "TRY", "Bank transfer", bank.Id, CounterpartySide: "Supplier");
        var customerRefund = new StandaloneSupplierPaymentWriteRequest(Guid.NewGuid(), buyer.Id, date, 29m, "TRY", "Bank transfer", bank.Id, CounterpartySide: "Customer");
        foreach (var receipt in new[] { customersPay, supplierRefund })
        {
            using var created = await harness.Client.PostAsJsonAsync(StandaloneCustomerCollectionEndpoints.Route, receipt);
            Assert.True(created.StatusCode == HttpStatusCode.Created, await created.Content.ReadAsStringAsync());
            using var replay = await harness.Client.PostAsJsonAsync(StandaloneCustomerCollectionEndpoints.Route, receipt);
            Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        }
        foreach (var payment in new[] { paySupplier, customerRefund })
        {
            await Post(harness.Client, payment, HttpStatusCode.Created);
            await Post(harness.Client, payment, HttpStatusCode.OK);
        }
        await Post(harness.Client, paySupplier with { CounterpartySide = "Customer" }, HttpStatusCode.Conflict);
        using var sideConflict = await harness.Client.PostAsJsonAsync(StandaloneCustomerCollectionEndpoints.Route, supplierRefund with { CounterpartySide = "Customer" });
        Assert.Equal(HttpStatusCode.Conflict, sideConflict.StatusCode);

        var entries = await db.JournalEntries.AsNoTracking().Include(x => x.Lines)
            .Where(x => x.TenantId == tenant).ToDictionaryAsync(x => x.SourceType);
        Assert.Equal(4, entries.Count);
        static void Posting(JournalEntry entry, Guid debit, Guid credit, decimal amount)
        {
            Assert.Equal(amount, entry.Lines.Single(x => x.AccountId == debit).Debit);
            Assert.Equal(amount, entry.Lines.Single(x => x.AccountId == credit).Credit);
        }
        Posting(entries["CustomerCollection"], bankLedger.Id, receivable.Id, 13m);
        Posting(entries["SupplierRefund"], bankLedger.Id, payable.Id, 17m);
        Posting(entries["SupplierPayment"], payable.Id, bankLedger.Id, 25m);
        Posting(entries["CustomerRefund"], receivable.Id, bankLedger.Id, 29m);
        Assert.Equal(2, await db.CustomerCollections.AsNoTracking().CountAsync(x => EF.Property<bool>(x, "IsStandalone")));
        Assert.Equal(2, await db.SupplierPayments.AsNoTracking().CountAsync(x => x.PurchaseInvoiceId == null));
        Assert.Empty(await db.CustomerCollectionAllocations.AsNoTracking().ToListAsync());
        Assert.Equal(4, await db.FinancialAccountTransactions.CountAsync(x => x.FinancialAccountId == bank.Id));
    }


    private static async Task<JsonElement> Post(HttpClient client, StandaloneSupplierPaymentWriteRequest body, HttpStatusCode expected)
    {
        using var response = await client.PostAsJsonAsync(StandaloneSupplierPaymentEndpoints.Route, body);
        var content = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"Expected HTTP {(int)expected}, received {(int)response.StatusCode}: {content}");
        if (string.IsNullOrWhiteSpace(content)) return default;
        using var json = JsonDocument.Parse(content);
        return json.RootElement.Clone();
    }
}
