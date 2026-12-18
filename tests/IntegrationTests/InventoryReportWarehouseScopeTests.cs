using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class InventoryReportWarehouseScopeTests
{
    private static readonly DateOnly Day = new(2026, 11, 20);
    private static readonly DateOnly TransferDay = Day.AddDays(1);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task Assigned_reports_include_only_the_granted_warehouse_rows_and_totals()
    {
        await using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString("N")).Options);
        var tenant = NewTenant("Main");
        var data = await SeedAsync(db, tenant);
        await AssertAssignedResults(db, tenant.Id, data);
    }

    [Fact]
    public async Task An_empty_assignment_is_not_tenant_wide_and_an_explicit_filter_cannot_expand_it()
    {
        await using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString("N")).Options);
        var tenant = NewTenant("Main");
        var data = await SeedAsync(db, tenant);
        Assert.Throws<ArgumentException>(() => InventoryReportWarehouseScope.AssignedOnly(Guid.Empty, [data.A]));
        Assert.Throws<ArgumentNullException>(() => InventoryReportWarehouseScope.AssignedOnly(tenant.Id, null!));

        // Empty or malformed assignments remain restricted. Reading a requested warehouse
        // cannot reveal whether it is unassigned, inactive or absent.
        foreach (var grant in new Guid[][] { [], [Guid.Empty], [data.Foreign, data.Inactive, data.Quarantine] })
        {
            var scope = InventoryReportWarehouseScope.AssignedOnly(tenant.Id, grant);
            Assert.True(scope.IsRestricted);
            var balance = Value(await InventoryReportEndpoints.ReadBalance(Day, data.A, null, false, scope, db, default));
            Assert.Empty(Rows(balance));
            Assert.Equal(0m, balance.GetProperty("totalQuantity").GetDecimal());
            Assert.Empty(Rows(Value(await InventoryReportEndpoints.ReadMovements(Day, Day, data.A, null, null, scope, db, default))));
            Assert.Empty(Rows(Value(await InventoryReportEndpoints.ReadLocations(Day, data.A, scope, db, default))));
            Assert.Empty(Rows(Value(await InventoryReportEndpoints.ReadTransfers(TransferDay, TransferDay, data.A, data.C, null, scope, db, default))));
        }
    }

    [SqlServerAcceptanceFact]
    public async Task Warehouse_scope_translates_on_isolated_SQL_and_the_existing_tenant_wide_route_still_works()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("WhReportScope");
        await using var db = harness.NewTenantDb();
        var data = await SeedAsync(db, harness.Tenant);
        await AssertAssignedResults(db, harness.TenantId, data);

        // Existing routes are deliberately still tenant-wide; do not enroll real identities
        // in a partially wired policy. Verify the base behavior has not changed.
        harness.StartApi();
        var response = await harness.Client.GetAsync($"/api/stock/reports/balances?asOfDate={Day:yyyy-MM-dd}&hideZero=true");
        response.EnsureSuccessStatusCode();
        var actual = await response.Content.ReadFromJsonAsync<JsonElement>();
        var expected = Value(await InventoryReportEndpoints.ReadBalance(Day, null, null, true,
            InventoryReportWarehouseScope.TenantWide(harness.TenantId), db, default));
        Assert.Equal(expected.GetProperty("totalQuantity").GetDecimal(), actual.GetProperty("totalQuantity").GetDecimal());
        Assert.Contains(Rows(actual), x => x.GetProperty("warehouseCode").GetString() == "QA-B");
        Assert.DoesNotContain(Rows(actual), x => x.GetProperty("warehouseCode").GetString() == "QA-OTHER");
    }

    private static async Task AssertAssignedResults(TenantDbContext db, Guid tenant, Fixture data)
    {
        var supplied = new[] { data.A, data.C, data.Foreign, data.Inactive, data.Quarantine, data.A };
        var scope = InventoryReportWarehouseScope.AssignedOnly(tenant, supplied);
        supplied[0] = data.B; // The scope owns an immutable copy of the resolved grants.
        var balances = Value(await InventoryReportEndpoints.ReadBalance(Day, null, null, false, scope, db, default));
        var balance = Assert.Single(Rows(balances));
        Assert.Equal("QA-SHARED", balance.GetProperty("stockCode").GetString());
        Assert.Equal("QA-A", balance.GetProperty("warehouseCode").GetString());
        Assert.Equal(8m, balances.GetProperty("totalQuantity").GetDecimal());
        Assert.Equal(43m, balances.GetProperty("totalValue").GetDecimal());
        Assert.Equal(0m, balances.GetProperty("quarantinedQuantity").GetDecimal());

        var otherOperator = InventoryReportWarehouseScope.AssignedOnly(tenant, [data.B]);
        var theirBalance = Value(await InventoryReportEndpoints.ReadBalance(Day, null, null, false, otherOperator, db, default));
        Assert.Equal(2, Rows(theirBalance).Length);
        Assert.All(Rows(theirBalance), row => Assert.Equal("QA-B", row.GetProperty("warehouseCode").GetString()));
        Assert.Equal(1000m, theirBalance.GetProperty("totalQuantity").GetDecimal());
        Assert.Equal(5080m, theirBalance.GetProperty("totalValue").GetDecimal());

        Assert.Empty(Rows(Value(await InventoryReportEndpoints.ReadBalance(Day, data.B, null, false, scope, db, default))));
        Assert.Empty(Rows(Value(await InventoryReportEndpoints.ReadBalance(Day, data.C, null, false, scope, db, default))));
        var movements = Assert.Single(Rows(Value(await InventoryReportEndpoints.ReadMovements(Day, Day, null, null, null, scope, db, default))));
        Assert.Equal(10m, movements.GetProperty("inQuantity").GetDecimal());
        Assert.Equal(2m, movements.GetProperty("outQuantity").GetDecimal());
        Assert.Equal(8m, movements.GetProperty("closing").GetDecimal());

        var locations = Value(await InventoryReportEndpoints.ReadLocations(Day, null, scope, db, default));
        var bin = Assert.Single(Rows(locations));
        Assert.Equal("QA-A-01", bin.GetProperty("locationCode").GetString());
        Assert.Equal(8m, locations.GetProperty("totalQuantity").GetDecimal());
        Assert.Equal(40m, locations.GetProperty("totalValue").GetDecimal());

        var transfers = Value(await InventoryReportEndpoints.ReadTransfers(TransferDay, TransferDay, null, null, null, scope, db, default));
        var transfer = Assert.Single(Rows(transfers));
        Assert.Equal("QA-A-C", transfer.GetProperty("code").GetString());
        Assert.Equal("QA-C", transfer.GetProperty("targetWarehouseCode").GetString());
        Assert.Equal("QA-SHARED", transfer.GetProperty("stockCode").GetString());
        Assert.Equal(2m, transfer.GetProperty("quantity").GetDecimal());
        Assert.Empty(Rows(Value(await InventoryReportEndpoints.ReadTransfers(TransferDay, TransferDay, null, data.B, null, scope, db, default))));
        Assert.Empty(Rows(Value(await InventoryReportEndpoints.ReadTransfers(TransferDay, TransferDay, null, null, "QA-B", scope, db, default))));
    }

    private static JsonElement Value(IResult result) =>
        JsonSerializer.SerializeToElement(Assert.IsAssignableFrom<IValueHttpResult>(result).Value, Json);

    private static JsonElement[] Rows(JsonElement response) => response.GetProperty("rows").EnumerateArray().ToArray();

    private static Tenant NewTenant(string name) => new() { Name = name, Slug = $"scope-{Guid.NewGuid():N}", BaseCurrencyCode = "TRY" };

    private static async Task<Fixture> SeedAsync(TenantDbContext db, Tenant tenant)
    {
        var other = NewTenant("Synthetic second tenant");
        db.Tenants.AddRange(tenant, other);
        Warehouse WarehouseFor(Tenant company, string code, bool active = true, bool quarantine = false) =>
            new() { TenantId = company.Id, Code = code, Name = code, IsActive = active, IsQualityQuarantine = quarantine };
        var a = WarehouseFor(tenant, "QA-A");
        var b = WarehouseFor(tenant, "QA-B");
        var c = WarehouseFor(tenant, "QA-C");
        var closed = WarehouseFor(tenant, "QA-CLOSED", active: false);
        var quarantine = WarehouseFor(tenant, "QA-HOLD", active: false, quarantine: true);
        var foreign = WarehouseFor(other, "QA-OTHER");
        db.Warehouses.AddRange(a, b, c, closed, quarantine, foreign);

        WarehouseLocation Bin(Warehouse wh) => new() { TenantId = wh.TenantId, WarehouseId = wh.Id, Code = wh.Code + "-01", Name = wh.Code + "-01" };
        var ba = Bin(a);
        var bb = Bin(b);
        db.WarehouseLocations.AddRange(ba, bb);
        StockItem Stock(Tenant owner, string code) => new()
        {
            TenantId = owner.Id, Code = code, Name = code, UnitCode = "EA", ItemKind = StockItemKind.Goods, IsActive = true
        };
        var shared = Stock(tenant, "QA-SHARED");
        var outside = Stock(tenant, "QA-OUTSIDE");
        var never = Stock(tenant, "QA-NEVER-LOCATED");
        var unrelated = Stock(other, "QA-UNRELATED");
        db.StockItems.AddRange(shared, outside, never, unrelated);

        InventoryTransaction Movement(Warehouse wh, StockItem stock, decimal quantity,
            WarehouseLocation? bin = null, InventoryDirection direction = InventoryDirection.Receipt) => new()
        {
            TenantId = wh.TenantId, WarehouseId = wh.Id, StorageLocationId = bin?.Id, StockItemId = stock.Id,
            EntryDate = Day, Direction = direction, Quantity = quantity, UnitCostBase = 5m
        };
        db.InventoryTransactions.AddRange(
            Movement(a, shared, 10m, ba), Movement(a, shared, 2m, ba, InventoryDirection.Issue),
            Movement(b, shared, 900m, bb), Movement(b, outside, 100m, bb),
            Movement(closed, shared, 80m), Movement(quarantine, shared, 40m), Movement(foreign, unrelated, 500m));

        var adjustment = new InventoryCostAdjustment { TenantId = tenant.Id, Code = "QA-ADJ", EntryDate = Day, Kind = InventoryCostAdjustmentKind.Revaluation };
        db.InventoryCostAdjustments.Add(adjustment);
        db.InventoryCostAdjustmentLines.AddRange(
            new InventoryCostAdjustmentLine { TenantId = tenant.Id, AdjustmentId = adjustment.Id, WarehouseId = a.Id, StockItemId = shared.Id, QuantitySnapshot = 8m, AmountBase = 3m },
            new InventoryCostAdjustmentLine { TenantId = tenant.Id, AdjustmentId = adjustment.Id, WarehouseId = b.Id, StockItemId = shared.Id, QuantitySnapshot = 900m, AmountBase = 80m });
        InventoryTransfer Transfer(Warehouse source, Warehouse dest, string code) => new()
        {
            TenantId = tenant.Id, FromWarehouseId = source.Id, ToWarehouseId = dest.Id,
            RequestId = Guid.NewGuid(), Code = code, TransferDate = TransferDay, Status = InventoryTransferStatus.Posted
        };
        void RecordTransfer(InventoryTransfer transfer, Warehouse source, Warehouse dest, decimal quantity)
        {
            db.InventoryTransfers.Add(transfer);
            var issue = Movement(source, shared, quantity, direction: InventoryDirection.Issue);
            var receipt = Movement(dest, shared, quantity);
            issue.InventoryTransferId = receipt.InventoryTransferId = transfer.Id;
            issue.EntryDate = receipt.EntryDate = TransferDay;
            db.InventoryTransactions.AddRange(issue, receipt);
        }
        // Each transfer posts both sides; later movements leave the prior-date stock and location assertions unchanged.
        RecordTransfer(Transfer(a, c, "QA-A-C"), a, c, 2m);
        RecordTransfer(Transfer(a, b, "QA-A-B"), a, b, 1m);
        RecordTransfer(Transfer(b, c, "QA-B-C"), b, c, 1m);
        await db.SaveChangesAsync();
        return new(a.Id, b.Id, c.Id, closed.Id, quarantine.Id, foreign.Id);
    }

    private sealed record Fixture(Guid A, Guid B, Guid C, Guid Inactive, Guid Quarantine, Guid Foreign);
}
