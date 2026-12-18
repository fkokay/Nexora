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


    [Fact]
    public async Task Stock_balance_values_signed_adjustments_as_of_date_without_reapplying_issued_cost()
    {
        await using var app = await StartAsync(addAdjustments: true);
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var mainId = await db.Warehouses.Where(x => x.TenantId == TenantA && x.Code == "W1").Select(x => x.Id).SingleAsync();
        var secondId = await db.Warehouses.Where(x => x.TenantId == TenantA && x.Code == "W3").Select(x => x.Id).SingleAsync();
        var emptyId = await db.Warehouses.Where(x => x.TenantId == TenantA && x.Code == "W0").Select(x => x.Id).SingleAsync();

        async Task<JsonElement> Read(string date, Guid warehouseId, string category = "QA-Imported", bool hideZero = true)
        {
            using var response = await client.GetAsync($"/api/stock/reports/balances?asOfDate={date}&warehouseId={warehouseId:D}&category={category}&hideZero={hideZero}");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            using var report = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return report.RootElement.Clone();
        }
        decimal V(JsonElement obj, string property) => obj.GetProperty(property).GetDecimal();

        var before = await Read("2026-11-30", mainId);
        Assert.Equal(2m, V(before, "totalQuantity"));
        Assert.Equal(20m, V(before, "totalValue"));
        var after = await Read("2026-12-01", mainId);
        Assert.Equal(7m, V(after, "totalQuantity"));
        Assert.Equal(84m, V(after, "totalValue")); // 70 movement value + 14 adjustment, counted once.
        var issued = await Read("2026-12-02", mainId);
        var issuedRow = Assert.Single(issued.GetProperty("rows").EnumerateArray());
        Assert.Equal(6m, V(issuedRow, "quantity"));
        Assert.Equal(72m, V(issuedRow, "value")); // 84 - 12 adjusted issue cost, not 84 - 10.
        Assert.Equal(12m, V(issuedRow, "unitCost"));
        var reversed = await Read("2026-12-04", mainId);
        Assert.Equal(6m, V(reversed, "totalQuantity"));
        Assert.Equal(58m, V(reversed, "totalValue")); // Previous 72 minus the signed 14 reversal.

        Assert.Equal(72m, V(await Read("2026-12-03", mainId), "totalValue")); // Reversal not backdated.
        Assert.Equal(27m, V(await Read("2026-12-03", secondId), "totalValue")); // Only this warehouse's +7.
        Assert.Empty((await Read("2026-12-03", mainId, "missing")).GetProperty("rows").EnumerateArray());
        Assert.Empty((await Read("2026-12-03", emptyId)).GetProperty("rows").EnumerateArray());
        var zero = Assert.Single((await Read("2026-12-03", emptyId, hideZero: false)).GetProperty("rows").EnumerateArray());
        Assert.Equal(0m, V(zero, "quantity"));
        Assert.Equal(0m, V(zero, "value"));
        client.DefaultRequestHeaders.Remove("X-Test-Tenant");
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantB.ToString());
        Assert.Empty((await Read("2026-12-03", mainId)).GetProperty("rows").EnumerateArray());
    }

    [Fact]
    public async Task Warehouse_transfer_report_reports_each_posted_outgoing_stock_line_once()
    {
        await using var app = await StartAsync();
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var source = await db.Warehouses.SingleAsync(x => x.TenantId == TenantA);
        var stock = await db.StockItems.SingleAsync(x => x.TenantId == TenantA);
        var target = new Warehouse { TenantId = TenantA, Code = "W-RECEIVE", Name = "Sevkiyat Deposu" };
        var second = new StockItem { TenantId = TenantA, Code = "ST-ROTOR", Name = "Montaj Rotoru", UnitCode = "KG" };
        var date = new DateOnly(2026, 12, 3);
        var posted = new InventoryTransfer { TenantId = TenantA, Code = "TRF-POSTED", RequestId = Guid.NewGuid(),
            TransferDate = date, FromWarehouseId = source.Id, ToWarehouseId = target.Id };
        var voided = new InventoryTransfer { TenantId = TenantA, Code = "TRF-VOID", RequestId = Guid.NewGuid(),
            TransferDate = date, FromWarehouseId = source.Id, ToWarehouseId = target.Id, Status = InventoryTransferStatus.Voided };
        db.Warehouses.Add(target);
        db.StockItems.Add(second);
        db.InventoryTransfers.AddRange(posted, voided);
        InventoryTransaction Movement(InventoryTransfer transfer, StockItem item, Warehouse warehouse, InventoryDirection direction,
            decimal quantity, decimal? enteredQuantity = null, string? enteredUnitCode = null) => new()
        {
            TenantId = TenantA, StockItemId = item.Id, WarehouseId = warehouse.Id, InventoryTransferId = transfer.Id,
            EntryDate = date, Direction = direction, Quantity = quantity, EnteredQuantity = enteredQuantity, EnteredUnitCode = enteredUnitCode
        };
        var outgoing = Movement(posted, stock, source, InventoryDirection.Issue, 12m, 1m, "KOLI");
        db.InventoryTransactions.AddRange(outgoing, Movement(posted, stock, target, InventoryDirection.Receipt, 12m, 1m, "KOLI"),
            Movement(posted, second, source, InventoryDirection.Issue, 2.125m), Movement(posted, second, target, InventoryDirection.Receipt, 2.125m),
            Movement(voided, stock, source, InventoryDirection.Issue, 99m), Movement(voided, stock, target, InventoryDirection.Receipt, 99m));
        await db.SaveChangesAsync();

        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
        async Task<JsonElement> Read(string filters = "")
        {
            using var response = await client.GetAsync("/api/warehouses/reports/transfers?fromDate=2026-12-01&toDate=2026-12-03" + filters);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            using var content = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return content.RootElement.GetProperty("rows").Clone();
        }

        var rows = await Read();
        Assert.Equal(2, rows.GetArrayLength());
        Assert.All(rows.EnumerateArray(), row => Assert.Equal("TRF-POSTED", row.GetProperty("code").GetString()));
        var line = Assert.Single((await Read("&q=ST-A")).EnumerateArray());
        Assert.Equal(outgoing.Id, line.GetProperty("lineId").GetGuid());
        Assert.Equal(12m, line.GetProperty("quantity").GetDecimal());
        Assert.Equal("EA", line.GetProperty("unitCode").GetString());
        Assert.Equal(1m, line.GetProperty("enteredQuantity").GetDecimal());
        Assert.Equal("KOLI", line.GetProperty("enteredUnitCode").GetString());
        var other = Assert.Single((await Read("&q=Rotor")).EnumerateArray());
        Assert.Equal(2.125m, other.GetProperty("quantity").GetDecimal());
        Assert.Empty((await Read("&sourceWarehouseId=" + target.Id)).EnumerateArray());
        Assert.Equal(2, (await Read("&targetWarehouseId=" + target.Id)).GetArrayLength());
        client.DefaultRequestHeaders.Remove("X-Test-Tenant");
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantB.ToString());
        Assert.Empty((await Read()).EnumerateArray());
    }

    private static async Task<WebApplication> StartAsync(bool addAdjustments = false)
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
            new InventoryTransaction { TenantId = TenantA, WarehouseId = warehouse.Id, Warehouse = warehouse, StockItemId = item.Id, StockItem = item, EntryDate = new DateOnly(2026, 12, 2), Direction = InventoryDirection.Issue, Quantity = 1m, UnitCostBase = addAdjustments ? 12m : 10m },
            new InventoryTransaction { TenantId = TenantB, WarehouseId = otherWarehouse.Id, Warehouse = otherWarehouse, StockItemId = otherItem.Id, StockItem = otherItem, EntryDate = new DateOnly(2026, 12, 1), Direction = InventoryDirection.Receipt, Quantity = 999m, UnitCostBase = 5m });
        if (addAdjustments)
        {
            item.Category = "QA-Imported";
            var second = new Warehouse { TenantId = TenantA, Tenant = tenant, Code = "W3", Name = "Second" };
            var empty = new Warehouse { TenantId = TenantA, Tenant = tenant, Code = "W0", Name = "Empty" };
            db.Warehouses.AddRange(second, empty);
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = TenantA, WarehouseId = second.Id, StockItemId = item.Id,
                EntryDate = new DateOnly(2026, 12, 1), Direction = InventoryDirection.Receipt, Quantity = 2m, UnitCostBase = 10m });
            InventoryCostAdjustment Adjust(Guid tenantId, Guid stockId, Guid warehouseId, string code, int day, decimal amount,
                InventoryCostAdjustment? original = null)
            {
                var adjustment = new InventoryCostAdjustment { TenantId = tenantId, Code = code, EntryDate = new DateOnly(2026, 12, day),
                    Kind = original is null ? InventoryCostAdjustmentKind.Revaluation : InventoryCostAdjustmentKind.Reversal,
                    ReversalOfId = original?.Id, Description = "Test adjustment" };
                adjustment.Lines.Add(new InventoryCostAdjustmentLine { TenantId = tenantId, Adjustment = adjustment,
                    WarehouseId = warehouseId, StockItemId = stockId, QuantitySnapshot = 1m, AmountBase = amount });
                return adjustment;
            }
            var original = Adjust(TenantA, item.Id, warehouse.Id, "COST-1", 1, 14m);
            db.InventoryCostAdjustments.AddRange(original, Adjust(TenantA, item.Id, warehouse.Id, "COST-2", 4, -14m, original),
                Adjust(TenantA, item.Id, second.Id, "COST-3", 1, 7m), Adjust(TenantB, otherItem.Id, otherWarehouse.Id, "COST-4", 1, 999m));
        }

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
