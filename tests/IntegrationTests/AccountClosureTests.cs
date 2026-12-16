using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class AccountClosureTests
{
    [Fact]
    public void Validates_distinct_rows_and_document_direction()
    {
        var source = Guid.NewGuid();
        var id = Guid.NewGuid();
        var date = BusinessDate.Today;
        var sourceId = Guid.NewGuid();
        var duplicate = new AccountClosureEndpoints.WriteRequest(Guid.NewGuid(), source, "TRY", date, "SupplierRefund", sourceId,
            [new AccountClosureEndpoints.WriteLine("SupplierReturn", id, 10m), new AccountClosureEndpoints.WriteLine("SupplierReturn", id, 20m)]);
        Assert.True(AccountClosureEndpoints.Validate(duplicate).ContainsKey("lines"));
        Assert.Empty(AccountClosureEndpoints.Validate(duplicate with { Lines = [new AccountClosureEndpoints.WriteLine("SupplierReturn", id, 2.02m)] }));
        Assert.True(AccountClosureEndpoints.Validate(duplicate with { Lines = [new AccountClosureEndpoints.WriteLine("PurchaseInvoice", id, 10m)] }).ContainsKey("lines"));
        Assert.True(AccountClosureEndpoints.Validate(duplicate with { Lines = [new AccountClosureEndpoints.WriteLine("SupplierReturn", id, 2.001m)] }).ContainsKey("lines"));
    }

    [Fact]
    public void Account_closure_requires_explicit_permissions()
    {
        var id = Guid.NewGuid();
        foreach (var (method, path, expected) in new[]
        {
            ("GET", "/api/account-closures/options", "erp.account-closures.read"),
            ("POST", "/api/account-closures", "erp.account-closures.create"),
            ("POST", $"/api/account-closures/{id:D}/void", "erp.account-closures.execute")
        })
        {
            Assert.True(PlatformPermissionCatalog.TryResolve(path, method, path, new Dictionary<string, string?>(),
                Guid.NewGuid(), Guid.NewGuid(), "TenantUser", out var result));
            Assert.Equal(expected, result!.Permission.Code);
        }
    }

    [Fact]
    public void Tenant_migration_snapshot_contains_closure_and_refund_schema()
    {
        // A provider-specific model check only; this deliberately never opens a connection.
        using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>()
            .UseSqlServer("Server=(localdb)\\MSSQLLocalDB;Initial Catalog=ModelOnlyNeverOpened;Integrated Security=true").Options);
        Assert.Contains("20261216223000_AddAccountClosures", db.Database.GetMigrations());
        Assert.Contains("20261216224000_AddStandaloneCounterpartyRefunds", db.Database.GetMigrations());
        Assert.False(db.Database.HasPendingModelChanges());
    }
    [SqlServerAcceptanceFact]
    public async Task Sale_partial_close_can_repeat_and_replay_without_cash_or_journal_and_can_be_voided()
    {
        await using var harness = await ClosureHarness.CreateAsync();
        var other = await harness.AddCompanyAsync();
        var tenant = harness.TenantId;
        var date = BusinessDate.Today;
        var customer = new CustomerAccount { TenantId = tenant, Code = "QA-CLOSE", Name = "Meridyen Endustri A.S.", Type = CounterpartyType.Customer, IsActive = true };
        var bank = new FinancialAccount { TenantId = tenant, Code = "QA-CLOSE-BANK", Name = "Konya Ticari Hesap", CurrencyCode = "TRY",
            Type = FinancialAccountType.Bank, IsActive = true };
        var first = new SalesInvoice { TenantId = tenant, CustomerId = customer.Id, InvoiceDate = date, Code = "QA-INV-1",
            CurrencyCode = "TRY", Subtotal = 120, GrandTotal = 120 };
        var second = new SalesInvoice { TenantId = tenant, CustomerId = customer.Id, InvoiceDate = date, Code = "QA-INV-2",
            CurrencyCode = "TRY", Subtotal = 50, GrandTotal = 50 };
        var receipt = new CustomerCollection { TenantId = tenant, CustomerId = customer.Id, Code = "QA-CLOSED-RECEIPT",
            RequestId = Guid.NewGuid(), FinancialAccountId = bank.Id, CurrencyCode = "TRY", CollectionDate = date, Amount = 180m };
        var legacy = new CustomerCollection { TenantId = tenant, CustomerId = customer.Id, Code = "QA-NOT-STANDALONE",
            RequestId = Guid.NewGuid(), FinancialAccountId = bank.Id, CurrencyCode = "TRY", CollectionDate = date, Amount = 99m };
        await using (var db = harness.NewTenantDb())
        {
            db.CustomerAccounts.Add(customer); db.FinancialAccounts.Add(bank);
            db.SalesInvoices.AddRange(first, second);
            db.CustomerCollections.AddRange(receipt, legacy);
            db.Entry(receipt).Property<bool>("IsStandalone").CurrentValue = true;
            await db.SaveChangesAsync();
        }
        var path = "/api/account-closures";
        var source = path + $"/options?customerId={customer.Id:D}&currencyCode=TRY";
        var options = await harness.Client.GetFromJsonAsync<JsonElement>(source);
        Assert.Equal(receipt.Id, Assert.Single(options.GetProperty("sources").EnumerateArray()).GetProperty("id").GetGuid());
        Assert.Equal(2, options.GetProperty("documents").GetArrayLength());

        var request = new AccountClosureEndpoints.WriteRequest(Guid.NewGuid(), customer.Id, "TRY", date, "CustomerCollection", receipt.Id,
            [new("SalesInvoice", first.Id, 120m), new("SalesInvoice", second.Id, 30m)]);
        using var post = await harness.Client.PostAsJsonAsync(path, request);
        var body = await post.Content.ReadAsStringAsync();
        Assert.True(post.StatusCode == HttpStatusCode.Created, body);
        var created = JsonSerializer.Deserialize<JsonElement>(body);
        var closureId = created.GetProperty("id").GetGuid();
        using var repeat = await harness.Client.PostAsJsonAsync(path, request with { Lines = request.Lines!.AsEnumerable().Reverse().ToList() });
        Assert.Equal(HttpStatusCode.OK, repeat.StatusCode);
        using var changed = await harness.Client.PostAsJsonAsync(path, request with { Lines = [new("SalesInvoice", second.Id, 20m)] });
        Assert.Equal(HttpStatusCode.Conflict, changed.StatusCode);
        using var excess = await harness.Client.PostAsJsonAsync(path, request with { RequestId = Guid.NewGuid(), Lines = [new("SalesInvoice", second.Id, 21m)] });
        Assert.Equal(HttpStatusCode.Conflict, excess.StatusCode);
        using var legacyAttempt = await harness.Client.PostAsJsonAsync(path, request with { RequestId = Guid.NewGuid(), SourceId = legacy.Id, Lines = [new("SalesInvoice", second.Id, 1m)] });
        Assert.Equal(HttpStatusCode.NotFound, legacyAttempt.StatusCode);
        using var foreign = harness.ClientFor(other.UserId, other.TenantId);
        using var hidden = await foreign.PostAsJsonAsync(path, request with { RequestId = Guid.NewGuid() });
        Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode);
        using var another = await harness.Client.PostAsJsonAsync(path, request with { RequestId = Guid.NewGuid(), Lines = [new("SalesInvoice", second.Id, 20m)] });
        Assert.Equal(HttpStatusCode.Created, another.StatusCode);
        await using var after = harness.NewTenantDb();
        Assert.Equal(170m, await AccountClosureBalances.SalesSettlements(after, tenant).SumAsync(x => x.Amount));
        Assert.Empty(await after.CustomerCollectionAllocations.AsNoTracking().ToListAsync());
        Assert.Empty(await after.FinancialAccountTransactions.AsNoTracking().ToListAsync());
        Assert.Empty(await after.CustomerLedgerEntries.AsNoTracking().ToListAsync());
        Assert.Empty(await after.JournalEntries.AsNoTracking().ToListAsync());
        using var undo = await harness.Client.PostAsJsonAsync(path + $"/{closureId:D}/void", new { });
        Assert.Equal(HttpStatusCode.OK, undo.StatusCode);
        Assert.Equal(20m, await AccountClosureBalances.SalesSettlements(after, tenant).SumAsync(x => x.Amount));
    }
    [SqlServerAcceptanceFact]
    public async Task Purchase_and_both_refund_directions_respect_open_amount_and_do_not_repost_money()
    {
        await using var harness = await ClosureHarness.CreateAsync();
        var tenant = harness.TenantId;
        var today = BusinessDate.Today;
        var party = new CustomerAccount { TenantId = tenant, Code = "QA-PAIRED", Name = "Meridyen Endustri A.S.", Type = CounterpartyType.Both, IsActive = true };
        var bank = new FinancialAccount { TenantId = tenant, Code = "QA-PAIRED-BNK", Name = "Ticari Hesap",
            CurrencyCode = "TRY", Type = FinancialAccountType.Bank, IsActive = true };
        var warehouse = new Warehouse { TenantId = tenant, Code = "QA-PAIRED-W", Name = "Iade Deposu" };
        var purchaseOrder = new PurchaseOrder { TenantId = tenant, SupplierId = party.Id, Code = "QA-ORD", OrderDate = today };
        var purchase = new PurchaseInvoice { TenantId = tenant, PurchaseOrderId = purchaseOrder.Id, SupplierId = party.Id,
            Code = "QA-PUR-100", GrandTotal = 10000, InvoiceDate = today, DueDate = today };
        var purchasedAndPaid = new PurchaseInvoice { TenantId = tenant, PurchaseOrderId = purchaseOrder.Id, SupplierId = party.Id,
            Code = "QA-PUR-1000", GrandTotal = 30000, InvoiceDate = today, DueDate = today };
        var sale = new SalesInvoice { TenantId = tenant, CustomerId = party.Id, Code = "QA-SALE-1000", GrandTotal = 30000, InvoiceDate = today };
        var purchaseReturnA = new SupplierReturn { TenantId = tenant, SupplierId = party.Id, WarehouseId = warehouse.Id, Code = "QA-PR-A",
            PurchaseInvoiceId = purchasedAndPaid.Id, RequestId = Guid.NewGuid(), ReturnDate = today, GrandTotal = 12000 };
        var purchaseReturnB = new SupplierReturn { TenantId = tenant, SupplierId = party.Id, WarehouseId = warehouse.Id, Code = "QA-PR-B",
            PurchaseInvoiceId = purchasedAndPaid.Id, RequestId = Guid.NewGuid(), ReturnDate = today, GrandTotal = 8000 };
        var saleReturn = new SalesReturn { TenantId = tenant, CustomerId = party.Id, WarehouseId = warehouse.Id, Code = "QA-SR-A",
            SalesInvoiceId = sale.Id, RequestId = Guid.NewGuid(), ReturnDate = today, GrandTotal = 7000 };
        SupplierPayment Payment(string tag, decimal amount, bool refund = false, Guid? invoiceId = null) => new()
        {
            TenantId = tenant, SupplierId = party.Id, PurchaseInvoiceId = invoiceId, Code = tag,
            RequestId = Guid.NewGuid(), FinancialAccountId = bank.Id, PaymentDate = today, Amount = amount, IsCounterpartyRefund = refund
        };
        CustomerCollection Receipt(string tag, decimal amount, bool refund = false) => new()
        {
            TenantId = tenant, CustomerId = party.Id, Code = tag,
            RequestId = Guid.NewGuid(), FinancialAccountId = bank.Id, CollectionDate = today, Amount = amount, IsCounterpartyRefund = refund
        };
        var ordinaryPayment = Payment("QA-PAY-01", 6000);
        var linkedPayment = Payment("QA-PAY-02", 25000, invoiceId: purchasedAndPaid.Id);
        var customerRefund = Payment("QA-CUST-REF", 7000, true);
        var ordinaryReceipt = Receipt("QA-RECEIPT", 30000);
        var supplierRefund = Receipt("QA-SUPP-REF", 18000, true);
        await using (var db = harness.NewTenantDb())
        {
            db.CustomerAccounts.Add(party);
            db.FinancialAccounts.Add(bank);
            db.Warehouses.Add(warehouse);
            db.PurchaseOrders.Add(purchaseOrder);
            db.PurchaseInvoices.AddRange(purchase, purchasedAndPaid);
            db.SalesInvoices.Add(sale);
            db.SupplierReturns.AddRange(purchaseReturnA, purchaseReturnB);
            db.SalesReturns.Add(saleReturn);
            db.SupplierPayments.AddRange(ordinaryPayment, linkedPayment, customerRefund);
            db.CustomerCollections.AddRange(ordinaryReceipt, supplierRefund);
            db.Entry(supplierRefund).Property<bool>("IsStandalone").CurrentValue = true;
            db.CustomerCollectionAllocations.Add(new CustomerCollectionAllocation
            {
                TenantId = tenant, CustomerCollectionId = ordinaryReceipt.Id, SalesInvoiceId = sale.Id, Amount = 30000
            });
            foreach (var p in new[] { ordinaryPayment, linkedPayment, customerRefund })
                db.FinancialAccountTransactions.Add(new FinancialAccountTransaction { TenantId = tenant, FinancialAccountId = bank.Id,
                    SupplierPaymentId = p.Id, Amount = p.Amount, Direction = FinancialDirection.Outflow, TransactionDate = today });
            foreach (var r in new[] { ordinaryReceipt, supplierRefund })
                db.FinancialAccountTransactions.Add(new FinancialAccountTransaction { TenantId = tenant, FinancialAccountId = bank.Id,
                    CustomerCollectionId = r.Id, Amount = r.Amount, Direction = FinancialDirection.Inflow, TransactionDate = today });
            await db.SaveChangesAsync();
        }

        const string path = "/api/account-closures";
        Task<HttpResponseMessage> Close(string kind, Guid source, params AccountClosureEndpoints.WriteLine[] lines) =>
            harness.Client.PostAsJsonAsync(path, new AccountClosureEndpoints.WriteRequest(Guid.NewGuid(), party.Id, "TRY", today, kind, source, lines.ToList()));
        using var paying = await Close("SupplierPayment", ordinaryPayment.Id, new AccountClosureEndpoints.WriteLine("PurchaseInvoice", purchase.Id, 6000));
        Assert.True(paying.StatusCode == HttpStatusCode.Created, await paying.Content.ReadAsStringAsync());
        using var wrongSide = await Close("CustomerCollection", supplierRefund.Id, new AccountClosureEndpoints.WriteLine("SalesInvoice", sale.Id, 100));
        Assert.Equal(HttpStatusCode.NotFound, wrongSide.StatusCode);
        using var jointExcess = await Close("SupplierRefund", supplierRefund.Id,
            new AccountClosureEndpoints.WriteLine("SupplierReturn", purchaseReturnA.Id, 12000), new AccountClosureEndpoints.WriteLine("SupplierReturn", purchaseReturnB.Id, 3001));
        Assert.Equal(HttpStatusCode.Conflict, jointExcess.StatusCode);
        using var supplier = await Close("SupplierRefund", supplierRefund.Id,
            new AccountClosureEndpoints.WriteLine("SupplierReturn", purchaseReturnA.Id, 12000), new AccountClosureEndpoints.WriteLine("SupplierReturn", purchaseReturnB.Id, 3000));
        Assert.True(supplier.StatusCode == HttpStatusCode.Created, await supplier.Content.ReadAsStringAsync());
        using var furtherRefund = await Close("SupplierRefund", supplierRefund.Id, new AccountClosureEndpoints.WriteLine("SupplierReturn", purchaseReturnB.Id, 1));
        Assert.Equal(HttpStatusCode.Conflict, furtherRefund.StatusCode);
        using var customer = await Close("CustomerRefund", customerRefund.Id, new AccountClosureEndpoints.WriteLine("SalesReturn", saleReturn.Id, 7000));
        Assert.True(customer.StatusCode == HttpStatusCode.Created, await customer.Content.ReadAsStringAsync());

        var opts = await harness.Client.GetFromJsonAsync<JsonElement>($"{path}/options?customerId={party.Id:D}&currencyCode=TRY");
        var remaining = Assert.Single(opts.GetProperty("sources").EnumerateArray());
        Assert.Equal(3000, remaining.GetProperty("availableAmount").GetDecimal());
        Assert.Equal("SupplierRefund", remaining.GetProperty("kind").GetString());
        var history = await harness.Client.GetFromJsonAsync<JsonElement>($"{path}/history?customerId={party.Id:D}&currencyCode=TRY");
        var supplierRow = history.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("sourceCode").GetString() == supplierRefund.Code);
        Assert.Contains(supplierRow.GetProperty("lines").EnumerateArray(), x => x.GetProperty("documentCode").GetString() == purchaseReturnB.Code);
        await using var after = harness.NewTenantDb();
        Assert.Equal(5, await after.FinancialAccountTransactions.CountAsync());
        Assert.Equal(1, await after.CustomerCollectionAllocations.CountAsync());
        Assert.Equal(6000m, await AccountClosureBalances.PurchaseSettlements(after, tenant)
            .Where(x => x.PurchaseInvoiceId == purchase.Id).SumAsync(x => x.Amount));
        Assert.Empty(await after.CustomerLedgerEntries.ToListAsync());
        Assert.Empty(await after.JournalEntries.ToListAsync());
    }

    internal sealed class ClosureHarness : IAsyncDisposable
    {
        private readonly string connection;
        private readonly WebApplication app;
        private readonly Guid userId = Guid.NewGuid();
        public Guid TenantId { get; } = Guid.NewGuid();
        public HttpClient Client { get; private set; } = null!;

        private ClosureHarness(string connection, WebApplication app)
        {
            this.connection = connection;
            this.app = app;
        }

        // Only a newly randomized test DB is created, with the supplied disposable server credentials.
        public static async Task<ClosureHarness> CreateAsync(Action<WebApplication>? mapAdditional = null)
        {
            var server = Environment.GetEnvironmentVariable("AIERP_REPORT_TEST_SQL_CONNECTION_STRING");
            Assert.False(string.IsNullOrWhiteSpace(server));
            var name = "AIERP_AccountClosure_QA_" + Guid.NewGuid().ToString("N");
            var connection = new SqlConnectionStringBuilder(server) { InitialCatalog = name }.ConnectionString;
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            builder.Services.AddAuthentication("report-test")
                .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
            builder.Services.AddAuthorization();
            builder.Services.AddDbContext<TenantDbContext>(opts => opts.UseSqlServer(connection));
            builder.Services.AddDbContext<PlatformDbContext>(opts => opts.UseInMemoryDatabase(name));
            builder.Services.AddScoped<IPlatformPermissionAuthorizer, PlatformPermissionAuthorizer>();
            var app = builder.Build();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapAccountClosures();
            mapAdditional?.Invoke(app);
            var fixture = new ClosureHarness(connection, app);
            try
            {
                await app.StartAsync();
                await using var db = fixture.NewTenantDb();
                Assert.True(await db.Database.EnsureCreatedAsync());
                db.Tenants.Add(new Tenant { Id = fixture.TenantId, Name = "Nexora QA", Slug = "closure-qa" });
                await db.SaveChangesAsync();
                await fixture.AddMemberAsync(fixture.TenantId, fixture.userId);
                fixture.Client = fixture.ClientFor(fixture.userId, fixture.TenantId);
                return fixture;
            }
            catch
            {
                await fixture.DisposeAsync();
                throw;
            }
        }

        private async Task AddMemberAsync(Guid tenant, Guid user)
        {
            await using var scope = app.Services.CreateAsyncScope();
            var platform = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            platform.Tenants.Add(new Tenant { Id = tenant, Name = "Synthetic", Slug = $"closure-{tenant:N}" });
            platform.Users.Add(new AppUser { Id = user, Email = $"{user:N}@example.invalid", PasswordHash = "unused", DisplayName = "Synthetic admin" });
            platform.TenantMemberships.Add(new TenantMembership { TenantId = tenant, UserId = user, Role = "TenantAdmin" });
            await platform.SaveChangesAsync();
        }

        public async Task<(Guid TenantId, Guid UserId)> AddCompanyAsync()
        {
            var tenant = Guid.NewGuid();
            var member = Guid.NewGuid();
            await AddMemberAsync(tenant, member);
            await using var db = NewTenantDb();
            db.Tenants.Add(new Tenant { Id = tenant, Name = "Other synthetic", Slug = $"other-{tenant:N}" });
            await db.SaveChangesAsync();
            return (tenant, member);
        }

        public TenantDbContext NewTenantDb() => new(new DbContextOptionsBuilder<TenantDbContext>().UseSqlServer(connection).Options);

        public HttpClient ClientFor(Guid user, Guid tenant)
        {
            var client = app.GetTestClient();
            client.DefaultRequestHeaders.Add("X-Test-User", user.ToString("D"));
            client.DefaultRequestHeaders.Add("X-Test-Tenant", tenant.ToString("D"));
            return client;
        }

        public async ValueTask DisposeAsync()
        {
            Client?.Dispose();
            await app.DisposeAsync();
            await using var db = NewTenantDb();
            await db.Database.EnsureDeletedAsync();
        }
    }
}
