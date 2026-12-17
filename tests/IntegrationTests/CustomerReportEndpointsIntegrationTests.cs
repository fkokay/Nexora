using System.Net;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Application;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class CustomerReportEndpointsIntegrationTests
{
    private static readonly Guid TenantA = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid TenantB = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid CustomerA = Guid.Parse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1");
    private static readonly Guid CustomerB = Guid.Parse("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1");

    [Fact]
    public void Both_reports_are_available_in_the_standard_customer_menu()
    {
        Assert.Contains("customer-balance-report", StandardMenuEndpoints.PageKeys);
        Assert.Contains("customer-aging-report", StandardMenuEndpoints.PageKeys);
    }

    [Theory]
    [InlineData("balances")]
    [InlineData("aging")]
    public async Task Exact_customer_filter_excludes_same_named_and_other_tenant_accounts(string report)
    {
        await using var app = await StartAsync();
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
        var sameName = Guid.NewGuid();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var customer = await db.CustomerAccounts.Include(x => x.Tenant).SingleAsync(x => x.Id == CustomerA);
            var twin = new CustomerAccount { Id = sameName, TenantId = TenantA, Tenant = customer.Tenant,
                Code = "A-002", Name = customer.Name, Type = CounterpartyType.Customer, CurrencyCode = "TRY" };
            db.CustomerAccounts.Add(twin);
            db.CustomerLedgerEntries.Add(new CustomerLedgerEntry { TenantId = TenantA, Customer = twin,
                EntryDate = new DateOnly(2026, 10, 1), Direction = CustomerLedgerDirection.Debit, Amount = 999m, CurrencyCode = "TRY" });
            db.SalesInvoices.Add(Invoice(twin, "F-TWIN", new DateOnly(2026, 12, 1), 555m));
            await db.SaveChangesAsync();
        }
        var endpoint = $"/api/customers/reports/{report}?asOfDate=2026-12-03&hideZero=false";
        using var all = JsonDocument.Parse(await client.GetStringAsync(endpoint));
        Assert.Equal(2, all.RootElement.GetProperty("total").GetInt32());
        using var filtered = JsonDocument.Parse(await client.GetStringAsync(endpoint + $"&customerId={CustomerA:D}"));
        Assert.Equal(1, filtered.RootElement.GetProperty("total").GetInt32());
        Assert.Equal(CustomerA, Assert.Single(filtered.RootElement.GetProperty("rows").EnumerateArray()).GetProperty("customerId").GetGuid());
        if (report == "balances")
            Assert.Equal(100m, filtered.RootElement.GetProperty("totals").GetProperty("net").GetProperty("TRY").GetDecimal());
        else
            Assert.All(filtered.RootElement.GetProperty("invoices").EnumerateArray(), x => Assert.Equal(CustomerA, x.GetProperty("customerId").GetGuid()));
        using var foreign = JsonDocument.Parse(await client.GetStringAsync(endpoint + $"&customerId={CustomerB:D}"));
        Assert.Equal(0, foreign.RootElement.GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Balance_and_aging_reports_are_tenant_scoped_and_use_invoice_maturity_buckets()
    {
        await using var app = await StartAsync();
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
        using var balanceResponse = await client.GetAsync("/api/customers/reports/balances?asOfDate=2026-12-03&hideZero=false");
        Assert.Equal(HttpStatusCode.OK, balanceResponse.StatusCode);
        using var balanceJson = JsonDocument.Parse(await balanceResponse.Content.ReadAsStringAsync());
        var balanceRows = balanceJson.RootElement.GetProperty("rows").EnumerateArray().ToArray();
        Assert.Single(balanceRows);
        Assert.Equal("A-001", balanceRows[0].GetProperty("code").GetString());
        Assert.Equal(100m, balanceRows[0].GetProperty("balance").GetDecimal());

        using var agingResponse = await client.GetAsync("/api/customers/reports/aging?asOfDate=2026-12-03");
        Assert.Equal(HttpStatusCode.OK, agingResponse.StatusCode);
        using var agingJson = JsonDocument.Parse(await agingResponse.Content.ReadAsStringAsync());
        var agingRows = agingJson.RootElement.GetProperty("rows").EnumerateArray().ToArray();
        Assert.Single(agingRows);
        var row = agingRows[0];
        Assert.Equal("A-001", row.GetProperty("code").GetString());
        Assert.Equal(100m, row.GetProperty("days1To30").GetDecimal());
        Assert.Equal(200m, row.GetProperty("days31To60").GetDecimal());
        Assert.Equal(300m, row.GetProperty("days61To90").GetDecimal());
        Assert.Equal(400m, row.GetProperty("over90").GetDecimal());
        Assert.True(PlatformPermissionCatalog.TryResolve("/api/customers/reports/aging", "GET", "/api/customers/reports/aging",
            new Dictionary<string, string?>(), TenantA, Guid.Parse("33333333-3333-3333-3333-333333333333"), "TenantUser", out var permission));
        Assert.Equal("erp.customers.read", permission!.Permission.Code);
    }

    private static async Task<WebApplication> StartAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var name = $"customer-reports-{Guid.NewGuid():N}";
        var root = new InMemoryDatabaseRoot();
        builder.Services.AddDbContext<TenantDbContext>(o => o.UseInMemoryDatabase(name, root));
        builder.Services.AddDbContext<PlatformDbContext>(o => o.UseInMemoryDatabase($"{name}-platform", root));
        builder.Services.AddAuthentication("report-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization();
        var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization();
        app.MapCustomerReportEndpoints();
        await app.StartAsync();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        await db.Database.EnsureCreatedAsync();
        var ta = new Tenant { Id = TenantA, Name = "A", Slug = "a" };
        var tb = new Tenant { Id = TenantB, Name = "B", Slug = "b" };
        var a = new CustomerAccount { Id = CustomerA, TenantId = TenantA, Tenant = ta, Code = "A-001", Name = "Cari A", Type = CounterpartyType.Customer, CurrencyCode = "TRY", PaymentTermDays = 0 };
        var b = new CustomerAccount { Id = CustomerB, TenantId = TenantB, Tenant = tb, Code = "B-001", Name = "Cari B", Type = CounterpartyType.Customer, CurrencyCode = "TRY" };
        db.Tenants.AddRange(ta, tb); db.CustomerAccounts.AddRange(a, b);
        var original = new CustomerLedgerEntry { Id = Guid.NewGuid(), TenantId = TenantA, CustomerId = CustomerA, Customer = a, EntryDate = new DateOnly(2026, 10, 1), Direction = CustomerLedgerDirection.Debit, Amount = 125m, CurrencyCode = "TRY" };
        db.CustomerLedgerEntries.AddRange(original, new CustomerLedgerEntry { TenantId = TenantA, CustomerId = CustomerA, Customer = a, EntryDate = new DateOnly(2026, 11, 1), Direction = CustomerLedgerDirection.Credit, Amount = 25m, CurrencyCode = "TRY", ReversalOfId = original.Id });
        var voided = Invoice(a, "VOID", new DateOnly(2026, 9, 2), 999m); voided.Status = SalesInvoiceStatus.Voided;
        db.SalesInvoices.AddRange(Invoice(a, "F-001", new DateOnly(2026, 12, 2), 100m), Invoice(a, "F-031", new DateOnly(2026, 11, 2), 200m), Invoice(a, "F-061", new DateOnly(2026, 10, 2), 300m), Invoice(a, "F-091", new DateOnly(2026, 9, 2), 400m), voided, Invoice(b, "OTHER", new DateOnly(2026, 9, 2), 999m));
        await db.SaveChangesAsync();
        var platform = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
        await platform.Database.EnsureCreatedAsync();
        platform.Tenants.Add(new Tenant { Id = TenantA, Name = "A", Slug = "a" }); await platform.SaveChangesAsync();
        return app;
    }

    private static SalesInvoice Invoice(CustomerAccount customer, string code, DateOnly date, decimal total) => new()
    {
        Id = Guid.NewGuid(), TenantId = customer.TenantId, Tenant = customer.Tenant, CustomerId = customer.Id, Customer = customer,
        Code = code, InvoiceDate = date, CurrencyCode = "TRY", GrandTotal = total
    };
}
