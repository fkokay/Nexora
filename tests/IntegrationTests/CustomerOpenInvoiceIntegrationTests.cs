using System.Net;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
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

public sealed class CustomerOpenInvoiceIntegrationTests
{
    private static readonly Guid TenantA = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid TenantB = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid CustomerA = Guid.Parse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1");
    private static readonly Guid CustomerB = Guid.Parse("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1");

    [Fact]
    public async Task Open_invoices_match_maturity_calculation_and_exclude_voided_and_other_tenant_records()
    {
        await using var app = await StartApplicationAsync();
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());

        using var response = await client.GetAsync($"/api/customers/{CustomerA:D}/open-invoices?asOfDate=2026-11-29");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var rows = json.RootElement.EnumerateArray().ToArray();
        Assert.Equal(2, rows.Length);
        var overdue = Assert.Single(rows, row => row.GetProperty("documentCode").GetString() == "SF-001");
        Assert.Equal("2026-10-30", overdue.GetProperty("documentDate").GetString());
        Assert.Equal("2026-11-18", overdue.GetProperty("dueDate").GetString());
        Assert.Equal(1000m, overdue.GetProperty("total").GetDecimal());
        Assert.Equal(250m, overdue.GetProperty("paid").GetDecimal());
        Assert.Equal(750m, overdue.GetProperty("remaining").GetDecimal());
        Assert.Equal(11, overdue.GetProperty("daysOverdue").GetInt32());
        Assert.True(overdue.GetProperty("isOverdue").GetBoolean());
        var upcoming = Assert.Single(rows, row => row.GetProperty("documentCode").GetString() == "SF-002");
        Assert.Equal(0, upcoming.GetProperty("daysOverdue").GetInt32());
        Assert.False(upcoming.GetProperty("isOverdue").GetBoolean());

        using var overdueOnly = await client.GetAsync($"/api/customers/{CustomerA:D}/open-invoices?asOfDate=2026-11-29&overdueOnly=true");
        using var overdueJson = JsonDocument.Parse(await overdueOnly.Content.ReadAsStringAsync());
        Assert.Single(overdueJson.RootElement.EnumerateArray());
        using var crossTenant = await client.GetAsync($"/api/customers/{CustomerB:D}/open-invoices");
        Assert.Equal(HttpStatusCode.NotFound, crossTenant.StatusCode);

        Assert.True(PlatformPermissionCatalog.TryResolve($"/api/customers/{CustomerA:D}/open-invoices", "GET",
            "/api/customers/{id:guid}/open-invoices", new Dictionary<string, string?> { ["id"] = CustomerA.ToString("D") },
            TenantA, Guid.Parse("33333333-3333-3333-3333-333333333333"), "TenantUser", out var permission));
        Assert.Equal("erp.customers.read", permission!.Permission.Code);
    }

    private static async Task<WebApplication> StartApplicationAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var databaseName = $"customer-open-invoices-{Guid.NewGuid():N}";
        var root = new InMemoryDatabaseRoot();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(databaseName, root));
        builder.Services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase($"{databaseName}-platform", root));
        builder.Services.AddAuthentication("report-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization();
        var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization();
        var customers = app.MapGroup("/api/customers").RequireAuthorization();
        customers.RequireVisibleCustomerRows();
        customers.MapCustomerOpenInvoiceEndpoint();
        await app.StartAsync();

        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        await db.Database.EnsureCreatedAsync();
        var tenantA = new Tenant { Id = TenantA, Name = "Synthetic A", Slug = "synthetic-a" };
        var tenantB = new Tenant { Id = TenantB, Name = "Synthetic B", Slug = "synthetic-b" };
        var customerA = new CustomerAccount { Id = CustomerA, TenantId = TenantA, Tenant = tenantA, Code = "A-001", Name = "Customer A", CurrencyCode = "TRY", PaymentTermDays = 19 };
        var customerB = new CustomerAccount { Id = CustomerB, TenantId = TenantB, Tenant = tenantB, Code = "B-001", Name = "Customer B", CurrencyCode = "TRY" };
        var overdue = Invoice(customerA, "SF-001", new DateOnly(2026, 10, 30), 1000m);
        var upcoming = Invoice(customerA, "SF-002", new DateOnly(2026, 11, 28), 500m);
        var voided = Invoice(customerA, "SF-003", new DateOnly(2026, 10, 1), 400m);
        voided.Status = SalesInvoiceStatus.Voided;
        var otherTenantInvoice = Invoice(customerB, "SF-B01", new DateOnly(2026, 10, 1), 900m);
        var collection = new CustomerCollection { Id = Guid.NewGuid(), TenantId = TenantA, Tenant = tenantA, CustomerId = CustomerA,
            Customer = customerA, RequestId = Guid.NewGuid(), Code = "TH-001", CollectionDate = new DateOnly(2026, 11, 1), Amount = 250m };
        collection.Allocations.Add(new CustomerCollectionAllocation { TenantId = TenantA, CustomerCollectionId = collection.Id,
            CustomerCollection = collection, SalesInvoiceId = overdue.Id, SalesInvoice = overdue, Amount = 250m });
        db.Tenants.AddRange(tenantA, tenantB);
        db.CustomerAccounts.AddRange(customerA, customerB);
        db.SalesInvoices.AddRange(overdue, upcoming, voided, otherTenantInvoice);
        db.CustomerCollections.Add(collection);
        await db.SaveChangesAsync();
        var platformDb = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
        await platformDb.Database.EnsureCreatedAsync();
        platformDb.Tenants.Add(new Tenant { Id = TenantA, Name = "Synthetic A", Slug = "synthetic-a" });
        await platformDb.SaveChangesAsync();
        return app;
    }

    private static SalesInvoice Invoice(CustomerAccount customer, string code, DateOnly date, decimal total) => new()
    {
        Id = Guid.NewGuid(), TenantId = customer.TenantId, Tenant = customer.Tenant, CustomerId = customer.Id, Customer = customer,
        Code = code, InvoiceDate = date, CurrencyCode = customer.CurrencyCode, GrandTotal = total
    };
}
