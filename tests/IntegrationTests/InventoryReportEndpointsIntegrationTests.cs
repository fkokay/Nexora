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

public sealed class InventoryReportEndpointsIntegrationTests
{
    private static readonly Guid TenantA = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid TenantB = Guid.Parse("22222222-2222-2222-2222-222222222222");

    [Fact]
    public async Task Stock_balance_and_movement_reports_use_tenant_scoped_append_only_transactions()
    {
        await using var app = await StartAsync();
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
        using var balanceResponse = await client.GetAsync("/api/stock/reports/balances?asOfDate=2026-12-03&hideZero=false");
        Assert.Equal(HttpStatusCode.OK, balanceResponse.StatusCode);
        using var balance = JsonDocument.Parse(await balanceResponse.Content.ReadAsStringAsync());
        var row = Assert.Single(balance.RootElement.GetProperty("rows").EnumerateArray());
        Assert.Equal("ST-A", row.GetProperty("stockCode").GetString());
        Assert.Equal(6m, row.GetProperty("quantity").GetDecimal());
        Assert.Equal(60m, row.GetProperty("value").GetDecimal());

        using var movementResponse = await client.GetAsync("/api/stock/reports/movements?fromDate=2026-12-01&toDate=2026-12-03");
        Assert.Equal(HttpStatusCode.OK, movementResponse.StatusCode);
        using var movement = JsonDocument.Parse(await movementResponse.Content.ReadAsStringAsync());
        var movementRow = Assert.Single(movement.RootElement.GetProperty("rows").EnumerateArray());
        Assert.Equal(2m, movementRow.GetProperty("opening").GetDecimal());
        Assert.Equal(5m, movementRow.GetProperty("inQuantity").GetDecimal());
        Assert.Equal(1m, movementRow.GetProperty("outQuantity").GetDecimal());
        Assert.Equal(6m, movementRow.GetProperty("closing").GetDecimal());
    }

    private static async Task<WebApplication> StartAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var name = "inventory-reports-" + Guid.NewGuid().ToString("N");
        var root = new InMemoryDatabaseRoot();
        builder.Services.AddDbContext<TenantDbContext>(o => o.UseInMemoryDatabase(name, root));
        builder.Services.AddAuthentication("report-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddAuthorization();
        var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization();
        app.MapInventoryReportEndpoints();
        await app.StartAsync();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        await db.Database.EnsureCreatedAsync();
        var tenant = new Tenant { Id = TenantA, Name = "A", Slug = "a" };
        var otherTenant = new Tenant { Id = TenantB, Name = "B", Slug = "b" };
        var warehouse = new Warehouse { Id = Guid.NewGuid(), TenantId = TenantA, Tenant = tenant, Code = "W1", Name = "Merkez" };
        var item = new StockItem { Id = Guid.NewGuid(), TenantId = TenantA, Tenant = tenant, Code = "ST-A", Name = "Stok A", UnitCode = "EA" };
        var otherWarehouse = new Warehouse { Id = Guid.NewGuid(), TenantId = TenantB, Tenant = otherTenant, Code = "W2", Name = "Other" };
        var otherItem = new StockItem { Id = Guid.NewGuid(), TenantId = TenantB, Tenant = otherTenant, Code = "ST-B", Name = "Other stock", UnitCode = "EA" };
        db.Tenants.AddRange(tenant, otherTenant);
        db.Warehouses.AddRange(warehouse, otherWarehouse); db.StockItems.AddRange(item, otherItem);
        db.InventoryTransactions.AddRange(
            new InventoryTransaction { TenantId = TenantA, WarehouseId = warehouse.Id, Warehouse = warehouse, StockItemId = item.Id, StockItem = item, EntryDate = new DateOnly(2026, 11, 30), Direction = InventoryDirection.Receipt, Quantity = 2m, UnitCostBase = 10m },
            new InventoryTransaction { TenantId = TenantA, WarehouseId = warehouse.Id, Warehouse = warehouse, StockItemId = item.Id, StockItem = item, EntryDate = new DateOnly(2026, 12, 1), Direction = InventoryDirection.Receipt, Quantity = 5m, UnitCostBase = 10m },
            new InventoryTransaction { TenantId = TenantA, WarehouseId = warehouse.Id, Warehouse = warehouse, StockItemId = item.Id, StockItem = item, EntryDate = new DateOnly(2026, 12, 2), Direction = InventoryDirection.Issue, Quantity = 1m, UnitCostBase = 10m },
            new InventoryTransaction { TenantId = TenantB, WarehouseId = otherWarehouse.Id, Warehouse = otherWarehouse, StockItemId = otherItem.Id, StockItem = otherItem, EntryDate = new DateOnly(2026, 12, 1), Direction = InventoryDirection.Receipt, Quantity = 999m, UnitCostBase = 5m });
        await db.SaveChangesAsync();
        return app;
    }

    [Fact]
    public void Report_pages_and_routes_resolve_existing_stock_and_warehouse_read_permissions()
    {
        Assert.Contains("inventory-stock-balance-report", StandardMenuEndpoints.PageKeys);
        Assert.Contains("inventory-stock-movement-report", StandardMenuEndpoints.PageKeys);
        Assert.Contains("warehouse-location-report", StandardMenuEndpoints.PageKeys);
        Assert.Contains("warehouse-transfer-report", StandardMenuEndpoints.PageKeys);
        Assert.True(PlatformPermissionCatalog.TryResolve("/api/stock/reports/balances", "GET", "/api/stock/reports/balances",
            new Dictionary<string, string?>(), TenantA, Guid.NewGuid(), "TenantUser", out var stockPermission));
        Assert.Equal("erp.stock-items.read", stockPermission!.Permission.Code);
        Assert.True(PlatformPermissionCatalog.TryResolve("/api/warehouses/reports/transfers", "GET", "/api/warehouses/reports/transfers",
            new Dictionary<string, string?>(), TenantA, Guid.NewGuid(), "TenantUser", out var warehousePermission));
        Assert.Equal("erp.warehouses.read", warehousePermission!.Permission.Code);
    }
}
