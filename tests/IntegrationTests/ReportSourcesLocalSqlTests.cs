using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed partial class ReportEndpointsIntegrationTests
{
    private static readonly string? LocalSqlInstance = Environment.GetEnvironmentVariable("NEXORA_REPORT_SOURCE_SQL_INSTANCE");

    public sealed class ReportLocalSqlFactAttribute : FactAttribute
    {
        public ReportLocalSqlFactAttribute()
        {
            if (!OperatingSystem.IsWindows() || !IsOwnedLocalSqlInstance())
                Skip = "Requires a generated, disposable NexoraReportSourceQA LocalDB instance.";
        }
    }

    private static bool IsOwnedLocalSqlInstance() =>
        Regex.IsMatch(LocalSqlInstance ?? "", @"^\(localdb\)\\NexoraReportSourceQA[0-9a-fA-F]{12}$");

    [ReportLocalSqlFact]
    public async Task Approved_invoice_source_actual_SQL_Server_relation_permissions_and_audit()
    {
        await using var app = await StartSqlReportFixtureAsync();
        await SeedSqlReportFixtureAsync(app);
        using var client = app.GetTestClient();
        await AssertSqlInvoiceScopeAsync(client);
        await AssertSqlInvoicePermissionAsync(client);
        await AssertSqlInvoiceGuardAndAuditAsync(app, client);
    }

    private static async Task<WebApplication> StartSqlReportFixtureAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseSqlServer(OwnedSqlConnection("ReportTenant")));
        builder.Services.AddDbContext<PlatformDbContext>(options => options.UseSqlServer(OwnedSqlConnection("ReportPlatform")));
        builder.Services.AddAuthentication("report-test")
            .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddSingleton<IPlatformPermissionAuthorizer>(new SourceDenyingPermissionAuthorizer("erp.sales-invoices"));
        builder.Services.AddAuthorization();
        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapReportEndpoints();
        await app.StartAsync();
        return app;
    }

    private static string OwnedSqlConnection(string catalog)
    {
        if (!IsOwnedLocalSqlInstance()) throw new InvalidOperationException("Only a fresh owned LocalDB instance may be used.");
        return new SqlConnectionStringBuilder { DataSource = LocalSqlInstance, InitialCatalog = catalog,
            IntegratedSecurity = true, TrustServerCertificate = true, ConnectTimeout = 10 }.ConnectionString;
    }

    private static async Task SeedSqlReportFixtureAsync(WebApplication app)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var platform = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
        Assert.True(await db.Database.EnsureCreatedAsync());
        Assert.True(await platform.Database.EnsureCreatedAsync());
        Assert.True(await db.Database.SqlQueryRaw<int>("SELECT CONVERT(int, SERVERPROPERTY('IsLocalDB')) AS [Value]").SingleAsync() == 1);
        SeedSqlCompany(db, TenantA, "A", "O-A", 250m, true);
        SeedSqlCompany(db, TenantB, "B", "O-B", 900000m, false);
        await db.SaveChangesAsync();
    }

    private static void SeedSqlCompany(TenantDbContext db, Guid tenantId, string suffix, string orderCode, decimal total, bool partial)
    {
        var tenant = new Tenant { Id = tenantId, Slug = "qa-" + suffix, Name = "Synthetic " + suffix };
        var customer = new CustomerAccount { TenantId = tenantId, Code = "CUST-" + suffix, Name = "Synthetic Customer " + suffix, Type = CounterpartyType.Customer };
        var order = new SalesOrder { TenantId = tenantId, CustomerId = customer.Id, Code = orderCode, OrderDate = new DateOnly(2026, 12, 1), GrandTotal = total };
        db.Tenants.Add(tenant);
        db.CustomerAccounts.Add(customer);
        db.SalesOrders.Add(order);
        db.SalesInvoices.Add(SqlInvoice(tenantId, customer.Id, order.Id, "INV-" + suffix, total));
        if (!partial) return;
        db.SalesInvoices.Add(SqlInvoice(tenantId, customer.Id, order.Id, "INV-PART", 12m));
        db.SalesInvoices.Add(SqlInvoice(tenantId, customer.Id, null, "INV-UNLINKED", 900m));
    }

    private static SalesInvoice SqlInvoice(Guid tenantId, Guid customerId, Guid? orderId, string code, decimal total) =>
        new() { TenantId = tenantId, CustomerId = customerId, OrderId = orderId, Code = code, GrandTotal = total, InvoiceDate = new DateOnly(2026, 12, 2) };

    private static async Task AssertSqlInvoiceScopeAsync(HttpClient client)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/api/reports/run", ApprovedInvoiceRequest())).StatusCode);
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
        var response = await client.PostAsJsonAsync("/api/reports/run", ApprovedInvoiceRequest());
        response.EnsureSuccessStatusCode();
        using var result = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var rows = result.RootElement.GetProperty("rows").EnumerateArray().ToArray();
        Assert.Equal(new[] { "INV-A", "INV-PART" }, rows.Select(row => row.GetProperty("code").GetString()));
        Assert.Equal(new[] { 250m, 12m }, rows.Select(row => row.GetProperty("grandTotal").GetDecimal()));
        Assert.All(rows, row => Assert.Equal("CUST-A", row.GetProperty("customerCode").GetString()));
        client.DefaultRequestHeaders.Remove("X-Test-Tenant");
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantB.ToString());
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync("/api/reports/run", ApprovedInvoiceRequest())).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Test-Tenant");
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
    }

    private static async Task AssertSqlInvoicePermissionAsync(HttpClient client)
    {
        client.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/reports/run", ApprovedInvoiceRequest())).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Test-Role");
        var broad = ApprovedInvoiceRequest() with { Filters = [new ReportFilter("orderCode", "contains", "O")] };
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/reports/run", broad)).StatusCode);
    }

    private static async Task AssertSqlInvoiceGuardAndAuditAsync(WebApplication app, HttpClient client)
    {
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var events = await db.AuditEvents.Where(row => row.Resource == "salesInvoices:approvedOrder").ToListAsync();
        Assert.Equal(TenantA, Assert.Single(events).TenantId);
        var customer = new CustomerAccount { TenantId = TenantA, Code = "CUST-MISMATCH", Name = "Synthetic mismatch", Type = CounterpartyType.Customer };
        db.CustomerAccounts.Add(customer);
        var invoice = await db.SalesInvoices.SingleAsync(row => row.Code == "INV-A");
        invoice.CustomerId = customer.Id;
        await db.SaveChangesAsync();
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/reports/run", ApprovedInvoiceRequest())).StatusCode);
        Assert.Equal(1, await db.AuditEvents.CountAsync(row => row.Resource == "salesInvoices:approvedOrder"));
        var foreignOrder = await db.SalesOrders.SingleAsync(row => row.Code == "O-B");
        invoice.OrderId = foreignOrder.Id;
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }
}
