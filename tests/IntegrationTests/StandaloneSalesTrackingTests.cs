using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class StandaloneSalesTrackingTests
{
    private static readonly DateOnly Day = new(2026, 12, 21);

    [SqlServerAcceptanceFact]
    public async Task Standalone_dispatch_uses_canonical_stock_in_scope_and_never_posts_invalid_explicit_tracking()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("StandaloneTracking");
        var tenant = harness.TenantId;
        var buyer = Party(tenant, CounterpartyType.Customer);
        var warehouse = Depot(tenant, "A");
        var secondWarehouse = Depot(tenant, "B");
        var firstBin = new WarehouseLocation { TenantId = tenant, WarehouseId = warehouse.Id, Code = "QA-BIN-1", Name = "Synthetic first bin" };
        var secondBin = new WarehouseLocation { TenantId = tenant, WarehouseId = warehouse.Id, Code = "QA-BIN-2", Name = "Synthetic second bin" };
        var lot = Item(tenant, InventoryTrackingMode.Lot);
        var serial = Item(tenant, InventoryTrackingMode.Serial);
        InventoryTransaction Receipt(StockItem item, string code, DateOnly? expiry, decimal quantity = 1m,
            Guid? bin = null, Guid? receiptWarehouse = null, DateOnly? receivedAt = null) =>
            new() { TenantId = tenant, WarehouseId = receiptWarehouse ?? warehouse.Id, StorageLocationId = bin,
                StockItemId = item.Id, Direction = InventoryDirection.Receipt, Quantity = quantity,
                EntryDate = receivedAt ?? Day.AddDays(-7), UnitCostBase = 2m,
                Tracking = [new InventoryTransactionTrace { TenantId = tenant, StockItemId = item.Id, TrackingMode = item.TrackingMode,
                    TrackingCode = code, Quantity = quantity, ExpiryDate = expiry }] };
        await using (var seed = harness.NewTenantDb())
        {
            seed.Tenants.Add(harness.Tenant);
            seed.CustomerAccounts.Add(buyer);
            seed.Warehouses.AddRange(warehouse, secondWarehouse);
            seed.WarehouseLocations.AddRange(firstBin, secondBin);
            seed.StockItems.AddRange(lot, serial);
            seed.InventoryTransactions.AddRange(
                Receipt(lot, "EXPIRED", Day.AddDays(-1), 2m),
                Receipt(lot, "BOUNDARY", Day, 1m, firstBin.Id),
                Receipt(lot, "SHARED", Day.AddDays(1), 2m, firstBin.Id),
                Receipt(lot, "SHARED", Day.AddDays(1), 1m, secondBin.Id),
                Receipt(lot, "IN-OTHER-WAREHOUSE", Day.AddDays(1), receiptWarehouse: secondWarehouse.Id),
                Receipt(lot, "LEGACY", null),
                Receipt(lot, "AMBIGUOUS", Day, 1m),
                Receipt(lot, "AMBIGUOUS", Day.AddDays(1), 1m),
                Receipt(lot, "FUTURE-RECEIPT", Day.AddDays(3), receivedAt: Day.AddDays(1)),
                Receipt(serial, "SER-EXISTING", null, 1m, firstBin.Id),
                Receipt(serial, "SER-OTHER", null),
                Receipt(serial, "SER-DUPLICATE-HISTORY", null, 2m));
            await seed.SaveChangesAsync();
        }
        harness.StartApi();

        StandaloneSalesDeliveryLineWrite Lot(string code, DateOnly? expiry, decimal qty = 1m, Guid? bin = null) =>
            new(lot.Id, qty, "EA", code, expiry, bin);
        StandaloneSalesDeliveryLineWrite Serial(string code, Guid? bin = null) =>
            new(serial.Id, 1m, "EA", code, null, bin);
        async Task<Guid> Draft(string suffix, params StandaloneSalesDeliveryLineWrite[] lines)
        {
            using var response = await harness.Client.PostAsJsonAsync("/api/sales/standalone-deliveries/",
                new StandaloneSalesDeliveryWrite(Guid.NewGuid(), $"QA-{suffix}", buyer.Id, warehouse.Id, Day, [.. lines]));
            Assert.True(response.StatusCode == HttpStatusCode.Created, $"Draft {suffix}: {await response.Content.ReadAsStringAsync()}");
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        }
        async Task<Guid> FirstLine(Guid draft)
        {
            using var response = await harness.Client.GetAsync($"/api/sales/standalone-deliveries/{draft}");
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("lines")[0].GetProperty("id").GetGuid();
        }
        async Task Post(Guid id, HttpStatusCode status, string? reason = null, StandaloneTrackingAllocation? allocation = null)
        {
            using var response = await harness.Client.PostAsJsonAsync($"/api/sales/standalone-deliveries/{id}/post",
                new StandalonePostRequest(allocation is null ? null : [allocation]));
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == status, $"Post {id}: {response.StatusCode} {body}");
            if (reason is not null)
                Assert.Contains(reason, JsonDocument.Parse(body).RootElement.GetProperty("error").GetString());
        }

        var expired = await Draft("EXPIRED", Lot("EXPIRED", Day.AddDays(-1)));
        var spoofExpiry = await Draft("SPOOF-EXPIRY", Lot("EXPIRED", Day.AddDays(3)));
        var wrongDate = await Draft("WRONG-DATE", Lot("BOUNDARY", Day.AddDays(1), bin: firstBin.Id));
        var unknownLot = await Draft("NO-LOT", Lot("UNKNOWN", Day));
        var wrongWarehouse = await Draft("WRONG-W", Lot("IN-OTHER-WAREHOUSE", Day.AddDays(1)));
        var wrongBin = await Draft("WRONG-L", Lot("BOUNDARY", Day, bin: secondBin.Id));
        var repeatedLot = await Draft("SHORT", Lot("SHARED", Day.AddDays(1), 3m), Lot("SHARED", Day.AddDays(1), 1m, firstBin.Id));
        var ambiguous = await Draft("AMBIGUOUS", Lot("AMBIGUOUS", Day));
        var future = await Draft("FUTURE", Lot("FUTURE-RECEIPT", Day.AddDays(3)));
        var legacy = await Draft("LEGACY", Lot("LEGACY", Day));
        var unknownSerial = await Draft("NO-SER", Serial("SER-UNKNOWN"));
        var repeatedSerial = await Draft("REPEAT-SER", Serial("SER-EXISTING"), Serial("SER-EXISTING", firstBin.Id));
        var corruptSerial = await Draft("CORRUPT-SER", Serial("SER-DUPLICATE-HISTORY"));
        var rejected = new[] { expired, spoofExpiry, wrongDate, unknownLot, wrongWarehouse, wrongBin, repeatedLot,
            ambiguous, future, legacy, unknownSerial, repeatedSerial, corruptSerial };
        int auditBefore;
        await using (var before = harness.NewTenantDb()) auditBefore = await before.AuditEvents.CountAsync();

        await Post(expired, HttpStatusCode.Conflict, "tarihi geçmiş");
        await Post(spoofExpiry, HttpStatusCode.Conflict, "tarihi geçmiş");
        await Post(wrongDate, HttpStatusCode.Conflict, "depo kaydıyla eşleşmiyor");
        await Post(unknownLot, HttpStatusCode.Conflict, "bulunamadı");
        await Post(wrongWarehouse, HttpStatusCode.Conflict, "bulunamadı");
        await Post(wrongBin, HttpStatusCode.Conflict, "seçilen depo gözünde");
        await Post(repeatedLot, HttpStatusCode.Conflict, "miktarı yetersiz");
        await Post(ambiguous, HttpStatusCode.Conflict, "doğrulanamadı");
        await Post(future, HttpStatusCode.Conflict, "bulunamadı");
        await Post(legacy, HttpStatusCode.Conflict, "depo kaydıyla eşleşmiyor");
        await Post(unknownSerial, HttpStatusCode.Conflict, "bulunamadı");
        await Post(repeatedSerial, HttpStatusCode.Conflict, "bir kez");
        await Post(corruptSerial, HttpStatusCode.Conflict, "birden fazla");
        await using (var unchanged = harness.NewTenantDb())
        {
            Assert.Equal(auditBefore, await unchanged.AuditEvents.CountAsync());
            Assert.Equal(rejected.Length, await unchanged.StandaloneSalesDeliveries
                .CountAsync(x => rejected.Contains(x.Id) && x.Status == StandaloneInventoryDocumentStatus.Draft));
            Assert.Empty(await unchanged.InventoryTransactions.Where(x => x.Direction == InventoryDirection.Issue).ToListAsync());
            Assert.Empty(await unchanged.TenantDocumentActivities.ToListAsync());
            Assert.Empty(await unchanged.TenantDocumentNumberCounters.ToListAsync());
            Assert.Empty(await unchanged.JournalEntries.ToListAsync());
            Assert.Empty(await unchanged.CustomerLedgerEntries.ToListAsync());
            Assert.Empty(await unchanged.SalesInvoices.ToListAsync());
        }

        var boundary = await Draft("BOUNDARY", Lot("BOUNDARY", Day, bin: firstBin.Id));
        await Post(boundary, HttpStatusCode.OK, allocation: new(await FirstLine(boundary), "boundary", 1m, null));
        await Post(legacy, HttpStatusCode.OK, allocation: new(await FirstLine(legacy), "LEGACY", 1m, null));
        var shared = await Draft("SHARED", Lot("SHARED", Day.AddDays(1)), Lot("SHARED", Day.AddDays(1), 2m, firstBin.Id));
        await Post(shared, HttpStatusCode.OK);
        var knownSerial = await Draft("VALID-SER", Serial("SER-EXISTING", firstBin.Id));
        await Post(knownSerial, HttpStatusCode.OK);
        await Post(knownSerial, HttpStatusCode.OK); // Idempotent replay of a posted draft.
        var alreadyIssued = await Draft("USED-SER", Serial("SER-EXISTING", firstBin.Id));
        await Post(alreadyIssued, HttpStatusCode.Conflict, "miktarı yetersiz");
        await using var posted = harness.NewTenantDb();
        var traces = await posted.InventoryTransactionTraces.Where(x => x.InventoryTransaction.Direction == InventoryDirection.Issue)
            .Select(x => new { x.TrackingCode, x.ExpiryDate, x.Quantity, x.InventoryTransaction.StorageLocationId }).ToListAsync();
        Assert.Equal(5, traces.Count);
        Assert.Equal(Day, Assert.Single(traces, x => x.TrackingCode == "BOUNDARY").ExpiryDate);
        Assert.Null(Assert.Single(traces, x => x.TrackingCode == "LEGACY").ExpiryDate);
        Assert.Equal(3m, traces.Where(x => x.TrackingCode == "SHARED").Sum(x => x.Quantity));
        Assert.Equal(firstBin.Id, Assert.Single(traces, x => x.TrackingCode == "SER-EXISTING").StorageLocationId);
        Assert.Equal(4, await posted.StandaloneSalesDeliveries.CountAsync(x => x.Status == StandaloneInventoryDocumentStatus.Posted));
        Assert.Empty(await posted.SalesInvoices.ToListAsync());
    }

    [SqlServerAcceptanceFact]
    public async Task Standalone_purchase_receipt_still_accepts_new_serial_and_rejects_reusing_it()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("StandaloneReceiptTracking");
        var tenant = harness.TenantId;
        var supplier = Party(tenant, CounterpartyType.Supplier);
        var warehouse = Depot(tenant, "A");
        var serial = Item(tenant, InventoryTrackingMode.Serial);
        await using (var seed = harness.NewTenantDb())
        {
            seed.Tenants.Add(harness.Tenant);
            seed.CustomerAccounts.Add(supplier);
            seed.Warehouses.Add(warehouse);
            seed.StockItems.Add(serial);
            await seed.SaveChangesAsync();
        }
        harness.StartApi();
        async Task<Guid> Draft(string code)
        {
            using var response = await harness.Client.PostAsJsonAsync("/api/purchasing/standalone-receipts/",
                new StandalonePurchaseReceiptWrite(Guid.NewGuid(), code, supplier.Id, warehouse.Id, Day,
                    [new(serial.Id, 1m, "EA", 2m, "SER-RECEIPT", null)]));
            Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        }
        var first = await Draft("RECEIPT-01");
        var duplicate = await Draft("RECEIPT-02");
        using (var response = await harness.Client.PostAsJsonAsync($"/api/purchasing/standalone-receipts/{first}/post", new StandalonePostRequest(null)))
            Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        using (var response = await harness.Client.PostAsJsonAsync($"/api/purchasing/standalone-receipts/{duplicate}/post", new StandalonePostRequest(null)))
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        await using var posted = harness.NewTenantDb();
        var movement = await posted.InventoryTransactions.Include(x => x.Tracking).SingleAsync();
        Assert.Equal(InventoryDirection.Receipt, movement.Direction);
        Assert.Equal("SER-RECEIPT", Assert.Single(movement.Tracking).TrackingCode);
        Assert.Equal(StandaloneInventoryDocumentStatus.Draft, (await posted.StandalonePurchaseReceipts.SingleAsync(x => x.Id == duplicate)).Status);
    }

    private static CustomerAccount Party(Guid tenant, CounterpartyType type) =>
        new() { TenantId = tenant, Code = "QA-PARTY", Name = "Synthetic counterparty", Type = type, CurrencyCode = "TRY", IsActive = true };
    private static Warehouse Depot(Guid tenant, string name) =>
        new() { TenantId = tenant, Code = $"QA-DEPOT-{name}", Name = $"Synthetic warehouse {name}", IsActive = true };
    private static StockItem Item(Guid tenant, InventoryTrackingMode mode) =>
        new() { TenantId = tenant, Code = $"QA-{mode}", Name = $"Synthetic {mode}", UnitCode = "EA", IsActive = true, TrackingMode = mode };
}
