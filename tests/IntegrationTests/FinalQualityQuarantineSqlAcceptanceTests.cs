using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Api;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class FinalQualityQuarantineSqlAcceptanceTests
{
    private const string Quality = "/api/manufacturing/quality-inspections";

    [SqlServerAcceptanceFact]
    public async Task Partial_final_rejection_moves_only_rejected_units_to_non_operational_stock_at_original_value()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("QualityHold");
        var seed = await Seed(harness, InventoryTrackingMode.None);
        var otherCompany = await harness.AddCompanyAsync();
        var noManufacturingUser = Guid.NewGuid();
        await using (var platform = harness.NewPlatformDb())
        {
            platform.Users.Add(new AppUser { Id = noManufacturingUser, Email = $"{noManufacturingUser:N}@example.invalid",
                DisplayName = "Synthetic unprivileged user", PasswordHash = "test" });
            platform.TenantMemberships.Add(new TenantMembership { TenantId = harness.TenantId, UserId = noManufacturingUser, Role = "TenantUser" });
            await platform.SaveChangesAsync();
        }
        harness.StartApi();
        var completion = await Post(harness.Client, $"/api/manufacturing/orders/{seed.Order}/complete",
            new { actualGoodQuantity = 2m, finishedGoodsStorageLocationId = seed.Location }, HttpStatusCode.OK);
        Assert.Equal(111.25m, completion.GetProperty("unitCostBase").GetDecimal());
        var inspection = await Inspect(harness.Client, seed.Order, seed.Item, 2m);
        using (var forbiddenUser = harness.ClientFor(noManufacturingUser))
        {
            forbiddenUser.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
            await Close(forbiddenUser, inspection, 1m, 1m, HttpStatusCode.Forbidden);
        }
        using (var foreign = harness.ClientFor(otherCompany.UserId, otherCompany.TenantId))
        {
            var foreignList = await Send(foreign, HttpMethod.Get, Quality, null, HttpStatusCode.OK);
            Assert.Equal(0, foreignList.GetProperty("totalCount").GetInt32());
            await Close(foreign, inspection, 1m, 1m, HttpStatusCode.NotFound);
        }
        var closure = await Close(harness.Client, inspection, 1m, 1m, HttpStatusCode.OK);
        await Close(harness.Client, inspection, 1m, 1m, HttpStatusCode.Conflict);
        Assert.Equal(1m, closure.GetProperty("acceptedQuantity").GetDecimal());

        Guid quarantineId, receiptId, transferId;
        await using (var db = harness.NewTenantDb())
        {
            var target = await db.Warehouses.SingleAsync(x => x.IsQualityQuarantine);
            quarantineId = target.Id;
            Assert.False(target.IsActive);
            var saved = await db.ManufacturingQualityInspections.SingleAsync();
            receiptId = saved.QuarantineSourceReceiptId!.Value;
            transferId = saved.QuarantineTransferId!.Value;
            Assert.Equal(seed.Warehouse, saved.WarehouseId);
            var receipt = await db.InventoryTransactions.SingleAsync(x => x.Id == receiptId);
            Assert.Equal(seed.Order, receipt.ManufacturingOrderId);
            Assert.Equal(2m, receipt.Quantity);
            var pair = await db.InventoryTransactions.Where(x => x.InventoryTransferId == transferId).OrderBy(x => x.Direction).ToArrayAsync();
            Assert.Equal(2, pair.Length);
            Assert.Equal((quarantineId, (Guid?)null, InventoryDirection.Receipt, 1m, (decimal?)111.25m),
                (pair[0].WarehouseId, pair[0].StorageLocationId, pair[0].Direction, pair[0].Quantity, pair[0].UnitCostBase));
            Assert.Equal((seed.Warehouse, (Guid?)seed.Location, InventoryDirection.Issue, 1m, (decimal?)111.25m),
                (pair[1].WarehouseId, pair[1].StorageLocationId, pair[1].Direction, pair[1].Quantity, pair[1].UnitCostBase));
            Assert.All(pair, x => Assert.Null(x.ManufacturingOrderId));
            Assert.Equal(1, await db.InventoryTransfers.CountAsync());
            var audit = await db.AuditEvents.SingleAsync(x => x.Action == "manufacturing.quality-inspection.quarantined");
            Assert.Equal(harness.UserId, audit.UserId);
        }

        var detail = await Send(harness.Client, HttpMethod.Get, $"{Quality}/{Id(inspection)}", null, HttpStatusCode.OK);
        Assert.Equal(transferId, detail.GetProperty("quarantineTransferId").GetGuid());
        Assert.StartsWith("TR-", detail.GetProperty("quarantineTransferCode").GetString());
        var normal = await Balance(harness.Client, seed.Warehouse, seed.Item);
        var hold = await Balance(harness.Client, quarantineId, seed.Item);
        Assert.Equal((1m, 1m, 111.25m), Values(normal));
        Assert.Equal((1m, 0m, 111.25m), Values(hold));
        var report = await Send(harness.Client, HttpMethod.Get, "/api/stock/reports/balances?category=QA-Finished&hideZero=true", null, HttpStatusCode.OK);
        Assert.Equal(222.50m, report.GetProperty("totalValue").GetDecimal());
        Assert.Equal(1m, report.GetProperty("quarantinedQuantity").GetDecimal());
        Assert.Single(report.GetProperty("rows").EnumerateArray(), x => x.GetProperty("isQualityQuarantine").GetBoolean());
        var list = await Send(harness.Client, HttpMethod.Get, "/api/warehouses/", null, HttpStatusCode.OK);
        Assert.DoesNotContain(list.EnumerateArray(), x => Id(x) == quarantineId);

        // Cannot make the hidden warehouse operational, move out by cancelling the transfer,
        // or undo the linked source receipt through the manual stock workflow.
        await Post(harness.Client, $"/api/warehouses/{quarantineId}/status", new { isActive = true, confirmation = true }, HttpStatusCode.Conflict);
        await Post(harness.Client, $"/api/warehouses/transfers/{transferId}/void", new { reason = "No ordinary release", confirmation = true }, HttpStatusCode.Conflict);
        await Post(harness.Client, $"/api/warehouses/{seed.Warehouse}/stock/{seed.Item}/transactions/{receiptId}/reverse", new { reason = "No source rollback" }, HttpStatusCode.Conflict);
        await Send(harness.Client, HttpMethod.Put, "/api/tenant-settings/operations/", new { allowNegativeStock = true }, HttpStatusCode.OK);
        await Post(harness.Client, $"/api/warehouses/{quarantineId}/stock/{seed.Item}/transactions", Issue(1m), HttpStatusCode.Conflict);
        await Post(harness.Client, "/api/warehouses/transfers", new { requestId = Guid.NewGuid(), fromWarehouseId = quarantineId,
            toWarehouseId = seed.Warehouse, transferDate = Today, lines = new[] { new { stockItemId = seed.Item, quantity = 1m } } }, HttpStatusCode.Conflict);
        await Post(harness.Client, "/api/manufacturing/mrp/plan", new { warehouseId = quarantineId,
            demand = new[] { new { stockItemId = seed.Item, quantity = 1m } } }, HttpStatusCode.BadRequest);
        await Post(harness.Client, "/api/manufacturing/orders/", new { code = "QA-HOLD-BLOCKED", billOfMaterialId = seed.Bom,
            warehouseId = quarantineId, plannedQuantity = 1m, plannedDate = Today }, HttpStatusCode.BadRequest);
        var sales = await Post(harness.Client, "/api/sales/orders/", new { code = "", customerId = seed.Customer, orderDate = Today, currencyCode = "TRY",
            lines = new[] { new { stockItemId = seed.Item, quantity = 1m, unitPrice = 10m } } }, HttpStatusCode.Created);
        await Post(harness.Client, $"/api/sales/orders/{Id(sales)}/approve", new { requestId = Guid.NewGuid() }, HttpStatusCode.OK);
        await Post(harness.Client, $"/api/sales/orders/{Id(sales)}/reservations", new { requestId = Guid.NewGuid(), warehouseId = quarantineId }, HttpStatusCode.Conflict);
        await Post(harness.Client, $"/api/sales/orders/{Id(sales)}/deliveries", new { requestId = Guid.NewGuid(), warehouseId = quarantineId,
            deliveryDate = Today, lines = new[] { new { orderLineNumber = 1, quantity = 1m } } }, HttpStatusCode.Conflict);
        await Post(harness.Client, "/api/sales/invoices/", new { requestId = Guid.NewGuid(), customerId = seed.Customer, warehouseId = quarantineId,
            invoiceDate = Today, invoiceType = "Wholesale", lines = new[] { new { stockItemId = seed.Item, quantity = 1m, unitPrice = 10m, warehouseId = quarantineId } } }, HttpStatusCode.Conflict);

        Assert.Equal((1m, 0m, 111.25m), Values(await Balance(harness.Client, quarantineId, seed.Item)));
    }

    [SqlServerAcceptanceFact]
    public async Task Tracked_rejection_requires_an_explicit_serial_and_preserves_trace_and_accepted_unit()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("QualityTrace");
        var seed = await Seed(harness, InventoryTrackingMode.Serial);
        harness.StartApi();
        await Post(harness.Client, $"/api/manufacturing/orders/{seed.Order}/complete", new { actualGoodQuantity = 2m,
            finishedGoodsStorageLocationId = seed.Location, finishedGoodsTracking = new[] { new { trackingCode = "SER-A", quantity = 1m }, new { trackingCode = "SER-B", quantity = 1m } } }, HttpStatusCode.OK);
        var inspection = await Inspect(harness.Client, seed.Order, seed.Item, 2m);
        var before = await Send(harness.Client, HttpMethod.Get, $"{Quality}/{Id(inspection)}", null, HttpStatusCode.OK);
        Assert.True(before.GetProperty("quarantineTrackingRequired").GetBoolean());
        Assert.Equal(2, before.GetProperty("quarantineTracking").GetArrayLength());
        await Close(harness.Client, inspection, 1m, 1m, HttpStatusCode.BadRequest);
        await Close(harness.Client, inspection, 1m, 1m, HttpStatusCode.BadRequest, [new("OTHER-ORDER", 1m)]);
        await using (var db = harness.NewTenantDb())
        {
            Assert.Empty(await db.InventoryTransfers.ToListAsync());
            Assert.Equal(ManufacturingQualityStatus.Open, (await db.ManufacturingQualityInspections.SingleAsync()).Status);
        }
        var closed = await Close(harness.Client, inspection, 1m, 1m, HttpStatusCode.OK, [new("SER-B", 1m)]);
        var transfer = closed.GetProperty("quarantineTransferId").GetGuid();
        await using var after = harness.NewTenantDb();
        var tracedPair = await after.InventoryTransactions.Include(x => x.Tracking).Where(x => x.InventoryTransferId == transfer).ToListAsync();
        Assert.Equal(2, tracedPair.Count);
        Assert.All(tracedPair, transaction =>
        {
            var traced = Assert.Single(transaction.Tracking);
            Assert.Equal(("SER-B", 1m, InventoryTrackingMode.Serial), (traced.TrackingCode, traced.Quantity, traced.TrackingMode));
        });
        var serials = await Send(harness.Client, HttpMethod.Get, $"/api/inventory-tracking/balances?warehouseId={seed.Warehouse}&stockItemId={seed.Item}&trackingMode=Serial",
            null, HttpStatusCode.OK);
        Assert.Equal("SER-A", Assert.Single(serials.GetProperty("items").EnumerateArray()).GetProperty("trackingCode").GetString());
    }

    [SqlServerAcceptanceFact]
    public async Task Fractional_lot_rejection_retains_expiry_and_in_process_rejection_does_not_move_stock()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("QualityLot");
        var seed = await Seed(harness, InventoryTrackingMode.Lot);
        harness.StartApi();
        var expiry = Today.AddDays(30);
        await Post(harness.Client, $"/api/manufacturing/orders/{seed.Order}/complete", new { actualGoodQuantity = 2m,
            finishedGoodsTracking = new[] { new { trackingCode = "LOT-QA-A", quantity = 1m, expiryDate = expiry },
                new { trackingCode = "LOT-QA-B", quantity = 1m, expiryDate = expiry.AddDays(1) } } }, HttpStatusCode.OK);
        var interim = await Post(harness.Client, Quality, new { stage = "InProcess", stockItemId = seed.Item,
            manufacturingOrderId = seed.Order, inspectedQuantity = 1m }, HttpStatusCode.Created);
        var inProcessClosed = await Close(harness.Client, interim, 0m, 1m, HttpStatusCode.OK);
        Assert.Equal(JsonValueKind.Null, inProcessClosed.GetProperty("quarantineTransferId").ValueKind);
        var before = await Balance(harness.Client, seed.Warehouse, seed.Item);
        Assert.Equal((2m, 2m, 222.50m), Values(before));

        var inspection = await Inspect(harness.Client, seed.Order, seed.Item, 2m);
        var closed = await Close(harness.Client, inspection, 1.25m, 0.75m, HttpStatusCode.OK, [new("LOT-QA-B", 0.75m)]);
        var transfer = closed.GetProperty("quarantineTransferId").GetGuid();
        await using var db = harness.NewTenantDb();
        var result = await db.InventoryTransactions.Include(x => x.Tracking).Where(x => x.InventoryTransferId == transfer).ToListAsync();
        Assert.Equal(2, result.Count);
        Assert.All(result, x =>
        {
            var trace = Assert.Single(x.Tracking);
            Assert.Equal(("LOT-QA-B", 0.75m, (DateOnly?)expiry.AddDays(1)), (trace.TrackingCode, trace.Quantity, trace.ExpiryDate));
        });
        Assert.Equal((1.25m, 1.25m, 139.0625m), Values(await Balance(harness.Client, seed.Warehouse, seed.Item)));
    }

    [SqlServerAcceptanceFact]
    public async Task Full_rejection_and_stock_issue_cannot_both_consume_the_same_receipt_or_borrow_other_order_stock()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("QualityRace");
        var seed = await Seed(harness, InventoryTrackingMode.None);
        harness.StartApi();
        await Post(harness.Client, $"/api/manufacturing/orders/{seed.Order}/complete", new { actualGoodQuantity = 2m }, HttpStatusCode.OK);
        var inspection = await Inspect(harness.Client, seed.Order, seed.Item, 2m);
        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        async Task<HttpStatusCode> Compete(string url, object payload)
        {
            await gate.Task;
            using var result = await harness.Client.PostAsJsonAsync(url, payload);
            return result.StatusCode;
        }
        var quality = Compete($"{Quality}/{Id(inspection)}/close", CloseBody(inspection, 0m, 2m));
        var shipment = Compete($"/api/warehouses/{seed.Warehouse}/stock/{seed.Item}/transactions", Issue(2m));
        gate.SetResult();
        await Task.WhenAll(quality, shipment);
        Assert.True((quality.Result, shipment.Result) is (HttpStatusCode.OK, HttpStatusCode.Conflict) or (HttpStatusCode.Conflict, HttpStatusCode.Created));
        Assert.Equal(0m, Values(await Balance(harness.Client, seed.Warehouse, seed.Item)).Item1);

        // Receipt B uses the same item and warehouse; it cannot justify a retry or new inspection for A.
        await Post(harness.Client, $"/api/manufacturing/orders/{seed.OtherOrder}/complete", new { actualGoodQuantity = 2m }, HttpStatusCode.OK);
        if (quality.Result == HttpStatusCode.OK)
            inspection = await Inspect(harness.Client, seed.Order, seed.Item, 2m);
        await Close(harness.Client, inspection, 0m, 2m, HttpStatusCode.Conflict);
        Assert.Equal(2m, Values(await Balance(harness.Client, seed.Warehouse, seed.Item)).Item1);
        var later = await Send(harness.Client, HttpMethod.Get, $"{Quality}/{Id(inspection)}", null, HttpStatusCode.OK);
        Assert.Equal("Open", later.GetProperty("status").GetString());
    }


    [SqlServerAcceptanceFact]
    public async Task Approved_full_serial_hold_requires_two_permissions_people_and_releases_once_at_same_cost()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("QualityReleaseSerial");
        var seed = await Seed(harness, InventoryTrackingMode.Serial);
        var foreign = await harness.AddCompanyAsync();
        var inspector = Guid.NewGuid(); var warehouseOnly = Guid.NewGuid(); var executor = Guid.NewGuid();
        await AddQualityReleaseUsers(harness, (inspector, new[] { "erp.manufacturing.execute", "erp.manufacturing.read" }),
            (warehouseOnly, new[] { "erp.inventory-transfers.execute", "erp.manufacturing.read" }),
            (executor, new[] { "erp.inventory-transfers.execute", "erp.manufacturing.execute", "erp.manufacturing.read" }));
        harness.StartApi();
        using var inspectorClient = ReleaseUser(harness, inspector);
        using var warehouseClient = ReleaseUser(harness, warehouseOnly);
        using var executorClient = ReleaseUser(harness, executor);
        using var foreignClient = harness.ClientFor(foreign.UserId, foreign.TenantId);
        await Post(harness.Client, $"/api/manufacturing/orders/{seed.Order}/complete", new {
            actualGoodQuantity = 2m, finishedGoodsStorageLocationId = seed.Location, finishedGoodsTracking = new[]
            {
                new { trackingCode = "REL-SN-01", quantity = 1m },
                new { trackingCode = "REL-SN-02", quantity = 1m }
            } }, HttpStatusCode.OK);
        var inspection = await Inspect(harness.Client, seed.Order, seed.Item, 2m);
        await Close(harness.Client, inspection, 1m, 1m, HttpStatusCode.OK, [new("REL-SN-02", 1m)]);
        var root = $"{Quality}/{Id(inspection)}";
        var closed = await Send(harness.Client, HttpMethod.Get, root, null, HttpStatusCode.OK);
        var holdTransferId = closed.GetProperty("quarantineTransferId").GetGuid();
        var version = closed.GetProperty("rowVersion").GetString();
        var approval = new { allPassed = true, reason = "Second bench verified the held serial", rowVersion = version };
        var startRelease = new { confirmed = true, reason = "Approved release", requestId = Guid.NewGuid(), rowVersion = version };
        await Post(executorClient, $"{root}/quarantine/release", startRelease, HttpStatusCode.Conflict);
        await Post(warehouseClient, $"{root}/quarantine/approve", approval, HttpStatusCode.Forbidden);
        Assert.Equal(0, (await Send(foreignClient, HttpMethod.Get, Quality, null, HttpStatusCode.OK)).GetProperty("totalCount").GetInt32());
        await Post(foreignClient, $"{root}/quarantine/approve", approval, HttpStatusCode.NotFound);
        await Post(inspectorClient, $"{root}/quarantine/approve", new { allPassed = false, approval.reason, rowVersion = version }, HttpStatusCode.BadRequest);
        await Post(inspectorClient, $"{root}/quarantine/approve", new { approval.allPassed, reason = " ", rowVersion = version }, HttpStatusCode.BadRequest);
        var approved = await Post(inspectorClient, $"{root}/quarantine/approve", approval, HttpStatusCode.OK);
        Assert.Equal(approved.GetProperty("releaseRowVersion").GetString(), (await Post(inspectorClient, $"{root}/quarantine/approve", approval, HttpStatusCode.OK)).GetProperty("releaseRowVersion").GetString());
        var ready = (await Send(executorClient, HttpMethod.Get, root, null, HttpStatusCode.OK)).GetProperty("quarantineRelease");
        Assert.True(ready.GetProperty("canRelease").GetBoolean());
        Assert.Equal("REL-SN-02", Assert.Single(ready.GetProperty("tracking").EnumerateArray()).GetProperty("trackingCode").GetString());
        var hold = Guid.Empty;
        await using (var db = harness.NewTenantDb()) hold = (await db.Warehouses.SingleAsync(x => x.IsQualityQuarantine)).Id;
        Assert.Equal((1m, 1m, 111.25m), Values(await Balance(harness.Client, seed.Warehouse, seed.Item)));
        Assert.Equal((1m, 0m, 111.25m), Values(await Balance(harness.Client, hold, seed.Item)));

        var release = new { startRelease.confirmed, startRelease.reason, startRelease.requestId, rowVersion = approved.GetProperty("releaseRowVersion").GetString() };
        await Post(warehouseClient, $"{root}/quarantine/release", release, HttpStatusCode.Forbidden);
        await Post(inspectorClient, $"{root}/quarantine/release", release, HttpStatusCode.Forbidden);
        await Post(foreignClient, $"{root}/quarantine/release", release, HttpStatusCode.NotFound);
        await Post(executorClient, $"{root}/quarantine/release", startRelease, HttpStatusCode.Conflict);
        var results = await Task.WhenAll(Post(executorClient, $"{root}/quarantine/release", release, HttpStatusCode.OK),
            Post(executorClient, $"{root}/quarantine/release", release, HttpStatusCode.OK));
        var transferId = results[0].GetProperty("releaseTransferId").GetGuid();
        Assert.Equal(transferId, results[1].GetProperty("releaseTransferId").GetGuid());
        await Post(executorClient, $"{root}/quarantine/release", new { release.confirmed, release.reason, requestId = Guid.NewGuid(), release.rowVersion }, HttpStatusCode.Conflict);
        await Post(harness.Client, $"/api/warehouses/transfers/{transferId}/void", new { reason = "No generic void", confirmation = true }, HttpStatusCode.Conflict);
        Assert.Equal((2m, 2m, 222.50m), Values(await Balance(harness.Client, seed.Warehouse, seed.Item)));
        Assert.Equal((0m, 0m, 0m), Values(await Balance(harness.Client, hold, seed.Item)));
        var after = await Send(harness.Client, HttpMethod.Get, root, null, HttpStatusCode.OK);
        Assert.Equal(version, after.GetProperty("rowVersion").GetString());
        Assert.Equal(1m, after.GetProperty("rejectedQuantity").GetDecimal());
        Assert.Equal(holdTransferId, after.GetProperty("quarantineTransferId").GetGuid());
        Assert.False(after.GetProperty("quarantineRelease").GetProperty("canRelease").GetBoolean());
        await using var final = harness.NewTenantDb();
        var legs = await final.InventoryTransactions.Include(x => x.Tracking).Where(x => x.InventoryTransferId == transferId).OrderBy(x => x.Direction).ToListAsync();
        Assert.Equal(2, legs.Count);
        Assert.Equal(seed.Location, legs[0].StorageLocationId);
        Assert.All(legs, x =>
        {
            Assert.Equal(111.25m, x.UnitCostBase);
            Assert.Equal("REL-SN-02", Assert.Single(x.Tracking).TrackingCode);
        });
        Assert.Equal(2, await final.InventoryTransfers.CountAsync());
        Assert.Single(await final.AuditEvents.Where(x => x.Action == "manufacturing.quality-inspection.quarantine-reinspection-approved").ToListAsync());
        var evt = Assert.Single(await final.AuditEvents.Where(x => x.Action == "manufacturing.quality-inspection.quarantine-released").ToListAsync());
        Assert.Equal(executor, evt.UserId);
    }

    [SqlServerAcceptanceFact]
    public async Task Approved_hold_stays_held_if_original_rack_is_inactive_and_same_admin_cannot_bypass_two_people()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("QualityReleaseRack");
        var seed = await Seed(harness, InventoryTrackingMode.None);
        var second = Guid.NewGuid(); var qualityOnly = Guid.NewGuid();
        await AddQualityReleaseUsers(harness,
            (second, new[] { "erp.inventory-transfers.execute", "erp.manufacturing.execute", "erp.manufacturing.read" }),
            (qualityOnly, new[] { "erp.manufacturing.execute", "erp.manufacturing.read" }));
        harness.StartApi();
        using var secondClient = ReleaseUser(harness, second);
        using var qualityOnlyClient = ReleaseUser(harness, qualityOnly);
        await Post(harness.Client, $"/api/manufacturing/orders/{seed.Order}/complete", new {
            actualGoodQuantity = 2m, finishedGoodsStorageLocationId = seed.Location }, HttpStatusCode.OK);
        var inspection = await Inspect(harness.Client, seed.Order, seed.Item, 2m);
        await Close(harness.Client, inspection, 1m, 1m, HttpStatusCode.OK);
        var root = $"{Quality}/{Id(inspection)}";
        var closed = await Send(harness.Client, HttpMethod.Get, root, null, HttpStatusCode.OK);
        var approved = await Post(harness.Client, $"{root}/quarantine/approve", new { allPassed = true,
            reason = "Full held item complies", rowVersion = closed.GetProperty("rowVersion").GetString() }, HttpStatusCode.OK);
        var release = new { confirmed = true, reason = "Controlled exact return", requestId = Guid.NewGuid(),
            rowVersion = approved.GetProperty("releaseRowVersion").GetString() };
        await Post(harness.Client, $"{root}/quarantine/release", release, HttpStatusCode.Forbidden);
        await Post(qualityOnlyClient, $"{root}/quarantine/release", release, HttpStatusCode.Forbidden);
        var hold = Guid.Empty;
        await using (var db = harness.NewTenantDb())
        {
            hold = (await db.Warehouses.SingleAsync(x => x.IsQualityQuarantine)).Id;
            (await db.WarehouseLocations.SingleAsync(x => x.Id == seed.Location)).IsActive = false;
            await db.SaveChangesAsync();
        }
        await Post(secondClient, $"{root}/quarantine/release", release, HttpStatusCode.Conflict);
        Assert.Equal((1m, 0m, 111.25m), Values(await Balance(harness.Client, hold, seed.Item)));
        await using var final = harness.NewTenantDb();
        Assert.Equal(1, await final.InventoryTransfers.CountAsync());
        Assert.Null((await final.ManufacturingQuarantineReleases.SingleAsync()).ReleaseTransferId);
    }

    private static async Task AddQualityReleaseUsers(FiscalCloseRouteSqlAcceptanceHarness harness,
        params (Guid Id, string[] Codes)[] users)
    {
        await using var platform = harness.NewPlatformDb();
        foreach (var user in users)
        {
            platform.Users.Add(new AppUser { Id = user.Id, Email = $"{user.Id:N}@example.invalid", DisplayName = "Synthetic quality test user", PasswordHash = "test" });
            platform.TenantMemberships.Add(new TenantMembership { TenantId = harness.TenantId, UserId = user.Id, Role = "TenantUser" });
            foreach (var code in user.Codes)
                platform.TenantPermissionRules.Add(new TenantPermissionRule { TenantId = harness.TenantId, SubjectType = TenantPermissionSubjectType.User, SubjectUserId = user.Id,
                    PermissionCode = code, Effect = TenantPermissionEffect.Allow });
        }
        await platform.SaveChangesAsync();
    }

    private static HttpClient ReleaseUser(FiscalCloseRouteSqlAcceptanceHarness harness, Guid user)
    {
        var client = harness.ClientFor(user);
        client.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        return client;
    }

    private static DateOnly Today => BusinessDate.Today;
    private static Guid Id(JsonElement item) => item.GetProperty("id").GetGuid();
    private static object Issue(decimal quantity) => new { entryDate = Today, direction = "Issue", quantity, description = "Synthetic ordinary issue" };

    private static Task<JsonElement> Inspect(HttpClient client, Guid order, Guid item, decimal qty) =>
        Post(client, Quality, new { stage = "Final", stockItemId = item, manufacturingOrderId = order, inspectedQuantity = qty }, HttpStatusCode.Created);

    private static object CloseBody(JsonElement inspection, decimal accepted, decimal rejected, IReadOnlyList<QualityRejectedTrace>? traces = null) =>
        new { accepted, rejected, defectReason = "Synthetic QC rejection", rowVersion = inspection.GetProperty("rowVersion").GetString(), rejectedTracking = traces };

    private static Task<JsonElement> Close(HttpClient client, JsonElement inspection, decimal accepted, decimal rejected,
        HttpStatusCode status, IReadOnlyList<QualityRejectedTrace>? traces = null) =>
        Post(client, $"{Quality}/{Id(inspection)}/close", CloseBody(inspection, accepted, rejected, traces), status);

    private static async Task<JsonElement> Balance(HttpClient client, Guid warehouse, Guid item)
    {
        var rows = await Send(client, HttpMethod.Get, $"/api/warehouses/{warehouse}/balances", null, HttpStatusCode.OK);
        return rows.EnumerateArray().Single(x => x.GetProperty("stockItemId").GetGuid() == item);
    }
    private static (decimal, decimal, decimal) Values(JsonElement row) =>
        (row.GetProperty("quantityOnHand").GetDecimal(), row.GetProperty("availableQuantity").GetDecimal(), row.GetProperty("valuationAmountBase").GetDecimal());

    private static Task<JsonElement> Post(HttpClient client, string url, object? body, HttpStatusCode status) => Send(client, HttpMethod.Post, url, body, status);
    private static async Task<JsonElement> Send(HttpClient client, HttpMethod method, string url, object? body, HttpStatusCode status)
    {
        using var req = new HttpRequestMessage(method, url) { Content = body is null ? null : JsonContent.Create(body) };
        using var res = await client.SendAsync(req);
        var text = await res.Content.ReadAsStringAsync();
        Assert.True(res.StatusCode == status, $"{method} {url}: expected {status}, got {res.StatusCode}: {text}");
        if (text.Length == 0) return default;
        using var parsed = JsonDocument.Parse(text);
        return parsed.RootElement.Clone();
    }

    private static async Task<(Guid Warehouse, Guid Location, Guid Item, Guid Bom, Guid Order, Guid OtherOrder, Guid Customer)> Seed(
        FiscalCloseRouteSqlAcceptanceHarness harness, InventoryTrackingMode trackingMode)
    {
        var tenant = harness.TenantId;
        var warehouse = new Warehouse { TenantId = tenant, Code = "QA-NORMAL", Name = "Synthetic production warehouse" };
        var location = new WarehouseLocation { TenantId = tenant, WarehouseId = warehouse.Id, Code = "QA-RACK", Name = "Synthetic output rack" };
        var component = new StockItem { TenantId = tenant, Code = "QA-RM", Name = "Synthetic material", UnitCode = "EA" };
        var item = new StockItem { TenantId = tenant, Code = "QA-FG", Name = "Synthetic finished good", UnitCode = "EA", Category = "QA-Finished", TrackingMode = trackingMode };
        var bom = new BillOfMaterial { TenantId = tenant, ProductStockItemId = item.Id, Code = "QA-BOM", Name = "Synthetic recipe" };
        var customer = new CustomerAccount { TenantId = tenant, Code = "QA-CUST", Name = "Synthetic customer", Type = CounterpartyType.Customer };
        var orders = new[] { "MO-QA-A", "MO-QA-B" }.Select(code =>
        {
            var order = new ManufacturingOrder { TenantId = tenant, Code = code, WarehouseId = warehouse.Id, BillOfMaterialId = bom.Id,
                PlannedQuantity = 2m, PlannedDate = Today, Status = ManufacturingOrderStatus.Released };
            order.Lines.Add(new ManufacturingOrderLine { TenantId = tenant, ManufacturingOrderId = order.Id, ComponentStockItemId = component.Id,
                RequiredQuantity = 2m, ComponentCodeSnapshot = component.Code, ComponentNameSnapshot = component.Name });
            return order;
        }).ToArray();

        await using var db = harness.NewTenantDb();
        db.Tenants.Add(harness.Tenant);
        db.CustomerAccounts.Add(customer);
        db.Warehouses.Add(warehouse);
        db.WarehouseLocations.Add(location);
        db.StockItems.AddRange(component, item);
        db.BillOfMaterials.Add(bom);
        db.ManufacturingOrders.AddRange(orders);
        db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenant, WarehouseId = warehouse.Id, StockItemId = component.Id,
            EntryDate = Today.AddDays(-1), Direction = InventoryDirection.Receipt, Quantity = 4m, UnitCostBase = 111.25m, Description = "Synthetic opening material" });
        await db.SaveChangesAsync();
        return (warehouse.Id, location.Id, item.Id, bom.Id, orders[0].Id, orders[1].Id, customer.Id);
    }
}
