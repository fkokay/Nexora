using System.Net;
using System.Net.Http.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class SalesTrackingAllocationTests
{
    private static readonly DateOnly Day = new(2026, 12, 21);

    [Fact]
    public async Task Sales_trace_plan_is_date_location_and_pending_balance_aware()
    {
        await using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>()
            .UseInMemoryDatabase($"sales-tracing-{Guid.NewGuid():N}").Options);
        var tenant = Guid.NewGuid();
        var warehouse = Guid.NewGuid();
        var location = Guid.NewGuid();
        var anotherLocation = Guid.NewGuid();
        var lot = Item(tenant, "LOT", InventoryTrackingMode.Lot);
        var serial = Item(tenant, "SER", InventoryTrackingMode.Serial);
        db.InventoryTransactions.AddRange(
            Receipt(tenant, warehouse, lot, "A-EXPIRED", 5m, Day.AddDays(-1), location),
            Receipt(tenant, warehouse, lot, "B-BOUNDARY", 1m, Day, location),
            Receipt(tenant, warehouse, lot, "C-LATER", 1m, Day.AddDays(1), anotherLocation),
            Receipt(tenant, Guid.NewGuid(), lot, "X-NOT-THIS-WAREHOUSE", 5m, Day, location),
            Receipt(Guid.NewGuid(), warehouse, lot, "X-NOT-THIS-TENANT", 5m, Day, location),
            Receipt(tenant, warehouse, serial, "S1", 1m, null, location),
            Receipt(tenant, warehouse, serial, "S1", 1m, null, location),
            Receipt(tenant, warehouse, serial, "s1", 1m, Day.AddDays(1), anotherLocation),
            Receipt(tenant, warehouse, serial, "S2", 1m, null, anotherLocation));
        await db.SaveChangesAsync();

        var lots = await InventoryTrackingAllocator.PlanSalesAsync(db, tenant, warehouse, Day,
            [new(1, lot, 1m), new(2, lot, 1m, location)], default);
        Assert.Null(lots.MissingStockCode);
        Assert.Equal(("B-BOUNDARY", Day), (Assert.Single(lots.Lines[2]).TrackingCode, Assert.Single(lots.Lines[2]).ExpiryDate!.Value));
        Assert.Equal(("C-LATER", Day.AddDays(1)), (Assert.Single(lots.Lines[1]).TrackingCode, Assert.Single(lots.Lines[1]).ExpiryDate!.Value));

        var insufficient = await InventoryTrackingAllocator.PlanSalesAsync(db, tenant, warehouse, Day,
            [new(1, lot, 1m, location), new(2, lot, 2m)], default);
        Assert.Equal(lot.Code, insufficient.MissingStockCode);
        Assert.Empty(insufficient.Lines);
        Assert.Equal(9, await db.InventoryTransactions.CountAsync()); // planning has no write side effects

        var serials = await InventoryTrackingAllocator.PlanSalesAsync(db, tenant, warehouse, Day,
            [new(1, serial, 1m), new(2, serial, 1m, location)], default);
        Assert.Null(serials.MissingStockCode);
        Assert.Equal("S2", Assert.Single(serials.Lines[1]).TrackingCode);
        Assert.Equal("S1", Assert.Single(serials.Lines[2]).TrackingCode);
        Assert.All(serials.Lines.Values.SelectMany(x => x), x => Assert.Null(x.ExpiryDate));
        var singleLineSerials = await InventoryTrackingAllocator.PlanSalesAsync(db, tenant, warehouse, Day,
            [new(1, serial, 3m)], default);
        Assert.Equal(serial.Code, singleLineSerials.MissingStockCode);
        Assert.Empty(singleLineSerials.Lines);

        var legacyReturn = Assert.Single((await InventoryTrackingAllocator.AllocateAsync(db, tenant, warehouse, lot, 1m, location))!);
        Assert.Equal("A-EXPIRED", legacyReturn.TrackingCode); // non-sales returns and transfers may move expired lots
        var futureSale = await InventoryTrackingAllocator.PlanSalesAsync(db, tenant, warehouse, Day.AddDays(2),
            [new(1, lot, 1m)], default);
        Assert.Equal(lot.Code, futureSale.MissingStockCode);
        var backdatedSale = await InventoryTrackingAllocator.PlanSalesAsync(db, tenant, warehouse, Day.AddDays(-1),
            [new(1, lot, 1m)], default);
        Assert.Equal("A-EXPIRED", Assert.Single(backdatedSale.Lines[1]).TrackingCode);
    }

    [SqlServerAcceptanceFact]
    public Task Order_delivery_issues_valid_lots_and_distinct_serials_without_posting_a_shortfall() =>
        ExerciseSalesRouteAsync(orderBacked: true);

    [SqlServerAcceptanceFact]
    public Task Direct_invoice_issues_valid_lots_and_rejects_shortfall_without_posting() =>
        ExerciseSalesRouteAsync(orderBacked: false);

    private static async Task ExerciseSalesRouteAsync(bool orderBacked)
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("SalesTrace");
        var tenant = harness.TenantId;
        var buyer = new CustomerAccount { TenantId = tenant, Code = "C-TRACK", Name = "Synthetic buyer",
            Type = CounterpartyType.Customer, CurrencyCode = "TRY", IsActive = true };
        var warehouse = new Warehouse { TenantId = tenant, Code = "W-TRACK", Name = "Synthetic warehouse", IsActive = true };
        var lot = Item(tenant, "LOT", InventoryTrackingMode.Lot);
        var scarce = Item(tenant, "SCARCE", InventoryTrackingMode.Lot);
        var serial = Item(tenant, "SER", InventoryTrackingMode.Serial);
        await using (var seed = harness.NewTenantDb())
        {
            seed.Tenants.Add(harness.Tenant);
            seed.CustomerAccounts.Add(buyer);
            seed.Warehouses.Add(warehouse);
            seed.StockItems.AddRange(lot, scarce, serial);
            seed.InventoryTransactions.AddRange(
                Receipt(tenant, warehouse.Id, lot, "A-EXPIRED", 1m, Day.AddDays(-1)),
                Receipt(tenant, warehouse.Id, lot, "B-BOUNDARY", 1m, Day),
                Receipt(tenant, warehouse.Id, lot, "C-LATER", 1m, Day.AddDays(1)),
                Receipt(tenant, warehouse.Id, scarce, "D-EXPIRED-SCARCE", 3m, Day.AddDays(-1)),
                Receipt(tenant, warehouse.Id, scarce, "E-VALID-SCARCE", 1m, Day),
                Receipt(tenant, warehouse.Id, serial, "S1", 1m, null),
                Receipt(tenant, warehouse.Id, serial, "S2", 1m, null));
            await seed.SaveChangesAsync();
        }
        harness.StartApi();

        async Task PostAsync(StockItem item, decimal[] quantities, HttpStatusCode expected)
        {
            var rows = quantities.Select(quantity => new SalesQuoteLineWriteRequest(item.Id, quantity, 5m)).ToArray();
            if (!orderBacked)
            {
                using var response = await harness.Client.PostAsJsonAsync("/api/sales/invoices/",
                    new StandaloneSalesInvoiceWriteRequest(Guid.NewGuid(), buyer.Id, warehouse.Id, Day, rows));
                Assert.True(response.StatusCode == expected, $"Invoice: {response.StatusCode} {await response.Content.ReadAsStringAsync()}");
                return;
            }

            using var order = await harness.Client.PostAsJsonAsync("/api/sales/orders", new {
                code = "", customerId = buyer.Id, orderDate = Day.AddDays(-1), currencyCode = "TRY", lines = rows
            });
            Assert.True(order.StatusCode == HttpStatusCode.Created, $"Order: {order.StatusCode} {await order.Content.ReadAsStringAsync()}");
            var orderId = (await order.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("id").GetGuid();
            using var approval = await harness.Client.PostAsJsonAsync($"/api/sales/orders/{orderId}/approve", new { requestId = Guid.NewGuid() });
            Assert.True(approval.StatusCode == HttpStatusCode.OK, $"Approval: {approval.StatusCode} {await approval.Content.ReadAsStringAsync()}");
            using var delivery = await harness.Client.PostAsJsonAsync($"/api/sales/orders/{orderId}/deliveries",
                new SalesDeliveryWriteRequest(Guid.NewGuid(), warehouse.Id, Day, quantities.Select((quantity, index) =>
                    new SalesDeliveryLineWriteRequest(index + 1, quantity)).ToArray()));
            Assert.True(delivery.StatusCode == expected, $"Delivery: {delivery.StatusCode} {await delivery.Content.ReadAsStringAsync()}");
        }

        await PostAsync(scarce, orderBacked ? [1m, 2m] : [2m], HttpStatusCode.Conflict);
        await using (var rejected = harness.NewTenantDb())
        {
            Assert.Empty(await rejected.SalesDeliveries.ToListAsync());
            Assert.Empty(await rejected.SalesInvoices.ToListAsync());
            Assert.Equal(7, await rejected.InventoryTransactionTraces.CountAsync());
            Assert.Empty(await rejected.InventoryTransactions.Where(x => x.Direction == InventoryDirection.Issue).ToListAsync());
            Assert.Empty(await rejected.CustomerLedgerEntries.ToListAsync());
            Assert.Empty(await rejected.TenantDocumentNumberCounters.Where(x =>
                x.DocumentType == "SalesDelivery" || x.DocumentType.StartsWith("SalesInvoice")).ToListAsync());
        }

        await PostAsync(lot, [2m], HttpStatusCode.Created);
        if (orderBacked) await PostAsync(serial, [1m, 1m], HttpStatusCode.Created);
        else
        {
            // The direct-invoice rule has always required one line per tracked item.
            await PostAsync(serial, [1m, 1m], HttpStatusCode.BadRequest);
            await PostAsync(serial, [2m], HttpStatusCode.Created);
        }
        await using var finalDb = harness.NewTenantDb();
        var issuedTraces = await finalDb.InventoryTransactionTraces.AsNoTracking()
            .Where(trace => trace.InventoryTransaction.Direction == InventoryDirection.Issue)
            .OrderBy(trace => trace.TrackingCode).ToListAsync();
        Assert.Equal(["B-BOUNDARY", "C-LATER", "S1", "S2"], issuedTraces.Select(x => x.TrackingCode));
        Assert.All(issuedTraces, x => Assert.Equal(1m, x.Quantity));
        Assert.Equal(2, await finalDb.SalesDeliveries.CountAsync());
        Assert.Equal(orderBacked ? 0 : 2, await finalDb.SalesInvoices.CountAsync());
    }

    private static StockItem Item(Guid tenant, string code, InventoryTrackingMode mode) =>
        new() { TenantId = tenant, Name = $"Synthetic {code}", Code = code, UnitCode = "EA", TrackingMode = mode, IsActive = true };

    private static InventoryTransaction Receipt(Guid tenant, Guid warehouse, StockItem item, string trackingCode, decimal quantity,
        DateOnly? expiry, Guid? location = null) => new()
    {
        TenantId = tenant, WarehouseId = warehouse, StockItemId = item.Id, StorageLocationId = location,
        EntryDate = Day.AddDays(-5), Direction = InventoryDirection.Receipt, Quantity = quantity, UnitCostBase = 2m,
        Tracking = [new InventoryTransactionTrace { TenantId = tenant, StockItemId = item.Id, TrackingMode = item.TrackingMode,
            TrackingCode = trackingCode, Quantity = quantity, ExpiryDate = expiry }]
    };
}
