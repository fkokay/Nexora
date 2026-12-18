using System.Net;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class PurchaseReceiptListEndpointsTests
{
    [Fact]
    public async Task Receipt_filters_and_supplier_options_are_tenant_scoped_and_precede_paging()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var databaseName = nameof(PurchaseReceiptListEndpointsTests) + Guid.NewGuid();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(databaseName));
        builder.Services.AddAuthentication("receipt-list-test")
            .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("receipt-list-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapGroup("/api/purchasing/receipts").RequireAuthorization().MapPurchaseReceiptListEndpoints();
        await app.StartAsync();

        var tenant = new Tenant { Name = "Kıyı Ambalaj", Slug = "kiyi-ambalaj" };
        var other = new Tenant { Name = "Other tenant", Slug = "other-tenant" };
        var supplier = new CustomerAccount { Tenant = tenant, TenantId = tenant.Id, Code = "SUP-01", Name = "Kuzey Ege Ambalaj", Type = CounterpartyType.Supplier, IsActive = false };
        var differentSupplier = new CustomerAccount { Tenant = tenant, TenantId = tenant.Id, Code = "SUP-07", Name = "Marmara Ambalaj", Type = CounterpartyType.Supplier };
        var foreignSupplier = new CustomerAccount { Tenant = other, TenantId = other.Id, Code = "SUP-88", Name = "Other Tenant Ambalaj", Type = CounterpartyType.Supplier };
        var warehouse = new Warehouse { Tenant = tenant, TenantId = tenant.Id, Code = "WH-01", Name = "Kıyı Hammadde Deposu" };
        var otherWarehouse = new Warehouse { Tenant = tenant, TenantId = tenant.Id, Code = "WH-02", Name = "Yan depo" };
        var foreignWarehouse = new Warehouse { Tenant = other, TenantId = other.Id, Code = "WH-03", Name = "Other warehouse" };
        var first = new DateOnly(2026, 11, 7);
        var last = first.AddDays(2);
        var order = MakeOrder(tenant, supplier, "PO-K04", first);
        var differentOrder = MakeOrder(tenant, differentSupplier, "PO-K07", first);
        var foreignOrder = MakeOrder(other, foreignSupplier, "PO-FOREIGN", first);
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.PurchaseReceipts.AddRange(
                MakeReceipt(tenant, order, warehouse, "GR-001", first),
                MakeReceipt(tenant, order, warehouse, "GR-002", last),
                MakeReceipt(tenant, order, warehouse, "GR-VOID", last, PurchaseReceiptStatus.Voided),
                MakeReceipt(tenant, order, warehouse, "GR-LATE", last.AddDays(1)),
                MakeReceipt(tenant, order, otherWarehouse, "GR-OTHER-W", last),
                MakeReceipt(tenant, differentOrder, warehouse, "GR-OTHER-S", last),
                MakeReceipt(other, foreignOrder, foreignWarehouse, "GR-FOREIGN", last));
            await db.SaveChangesAsync();
        }

        const string route = "/api/purchasing/receipts";
        using var client = app.GetTestClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(route)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(route + "/suppliers")).StatusCode);
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenant.Id.ToString());
        var filters = $"?supplierId={supplier.Id}&warehouseId={warehouse.Id}&status=Posted&dateFrom=2026-11-07&dateTo=2026-11-09&q=Ambalaj&pageSize=1";
        using var page1 = await Read(route + filters + "&page=1");
        using var page2 = await Read(route + filters + "&page=2");
        Assert.Equal(2, page1.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal(2, page2.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal("GR-002", page1.RootElement.GetProperty("items")[0].GetProperty("code").GetString());
        Assert.Equal("GR-001", page2.RootElement.GetProperty("items")[0].GetProperty("code").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(route + "?dateFrom=2026-11-09&dateTo=2026-11-07")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(route + "?status=99")).StatusCode);
        using var supplierPages = await Read(route + "/suppliers?q=Ambalaj&pageSize=1&page=2");
        Assert.Equal(2, supplierPages.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal(differentSupplier.Id, supplierPages.RootElement.GetProperty("items")[0].GetProperty("id").GetGuid());
        var foreign = await Read(route + $"/suppliers?includeId={foreignSupplier.Id}");
        using (foreign) Assert.Empty(foreign.RootElement.GetProperty("items").EnumerateArray());
        using var own = await Read(route + $"/suppliers?includeId={supplier.Id}");
        var ownSupplier = own.RootElement.GetProperty("items")[0];
        Assert.Equal(supplier.Id, ownSupplier.GetProperty("id").GetGuid());
        Assert.Equal(new[] { "id", "code", "name" }, ownSupplier.EnumerateObject().Select(p => p.Name));
        return;

        async Task<JsonDocument> Read(string uri)
        {
            using var response = await client.GetAsync(uri);
            response.EnsureSuccessStatusCode();
            return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        }
    }

    private static PurchaseOrder MakeOrder(Tenant tenant, CustomerAccount supplier, string code, DateOnly date) =>
        new() { Tenant = tenant, TenantId = tenant.Id, Supplier = supplier, SupplierId = supplier.Id, Code = code, OrderDate = date };

    private static PurchaseReceipt MakeReceipt(Tenant tenant, PurchaseOrder order, Warehouse warehouse, string code, DateOnly date,
        PurchaseReceiptStatus status = PurchaseReceiptStatus.Posted) =>
        new() { Tenant = tenant, TenantId = tenant.Id, RequestId = Guid.NewGuid(), PurchaseOrder = order, PurchaseOrderId = order.Id,
            Warehouse = warehouse, WarehouseId = warehouse.Id, Code = code, ReceiptDate = date, Status = status };
}
