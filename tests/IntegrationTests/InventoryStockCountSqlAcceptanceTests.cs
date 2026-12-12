using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Xunit.Abstractions;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class InventoryStockCountSqlAcceptanceTests(ITestOutputHelper output)
{
    [SqlServerAcceptanceFact]
    public async Task Physical_count_is_atomic_stale_after_committed_bin_change_and_posts_only_approved_delta()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("StockCount");
        var tenant = harness.TenantId;
        output.WriteLine($"Synthetic fixture: {harness.Suffix}|{tenant:N}");
        var reviewerId = Guid.NewGuid();
        await using (var platform = harness.NewPlatformDb())
        {
            platform.Users.Add(new AppUser { Id = reviewerId, Email = $"count-{harness.Suffix}@example.invalid", DisplayName = "Synthetic reviewer", PasswordHash = "test" });
            platform.TenantMemberships.Add(new TenantMembership { TenantId = tenant, UserId = reviewerId, Role = "TenantAdmin" });
            await platform.SaveChangesAsync();
        }
        var warehouse = new Warehouse { TenantId = tenant, Code = "QA-COUNT", Name = "Synthetic warehouse", IsActive = true };
        var a01 = new WarehouseLocation { TenantId = tenant, WarehouseId = warehouse.Id, Code = "A-01", Name = "Synthetic A-01", IsActive = true };
        var a02 = new WarehouseLocation { TenantId = tenant, WarehouseId = warehouse.Id, Code = "A-02", Name = "Synthetic A-02", IsActive = true };
        var item = new StockItem { TenantId = tenant, Code = "QA-COUNT-STK", Name = "Synthetic stock", UnitCode = "EA", IsActive = true };
        var serial = new StockItem { TenantId = tenant, Code = "QA-COUNT-SN", Name = "Synthetic serial stock", UnitCode = "EA", IsActive = true,
            TrackingMode = InventoryTrackingMode.Serial };
        var stock = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "150", "Stock", LedgerAccountStatementSection.Asset);
        var shortage = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "197", "Shortage", LedgerAccountStatementSection.Asset);
        var surplus = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "397", "Surplus", LedgerAccountStatementSection.Liability);
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant); db.Warehouses.Add(warehouse); db.WarehouseLocations.AddRange(a01, a02);
            db.StockItems.AddRange(item, serial); db.LedgerAccounts.AddRange(stock, shortage, surplus);
            db.LedgerAccountMappings.AddRange(
                new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.InventoryAsset, AccountId = stock.Id },
                new LedgerAccountMapping { TenantId = tenant, MappingKey = "inventory.stock-count-surplus", AccountId = surplus.Id });
            await db.SaveChangesAsync();
        }
        harness.StartApi();
        var operatorClient = harness.Client;
        using var reviewer = harness.ClientFor(reviewerId);
        var day = TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
        var countRoute = "/api/warehouses/stock-counts";
        var moves = $"/api/warehouses/{warehouse.Id}/stock/{item.Id}/transactions";
        var serialMoves = $"/api/warehouses/{warehouse.Id}/stock/{serial.Id}/transactions";

        Task<JsonElement> Move(Guid location, decimal quantity, string direction = "Receipt") => Send(operatorClient, HttpMethod.Post, moves,
            new { entryDate = day, direction, quantity, unitCostBase = direction == "Receipt" ? 5m : (decimal?)null, unitCode = "EA", storageLocationId = location, description = "Synthetic bin motion" },
            HttpStatusCode.Created);

        await Move(a01.Id, 10);
        var wrongScope = await Send(operatorClient, HttpMethod.Post, countRoute, new { id = Guid.NewGuid(), warehouseId = Guid.NewGuid(), locationId = a01.Id }, HttpStatusCode.NotFound);
        Assert.NotEmpty(wrongScope.GetProperty("error").GetString()!);
        var firstId = Guid.NewGuid();
        async Task<JsonElement> Start(Guid id) => await Send(operatorClient, HttpMethod.Post, countRoute,
            new { id, warehouseId = warehouse.Id, locationId = a01.Id }, HttpStatusCode.OK);
        static int Rev(JsonElement x) => x.GetProperty("revision").GetInt32();
        static string? State(JsonElement x) => x.GetProperty("status").GetString();
        static object Line(JsonElement row, decimal? value, string note) => new { id = row.GetProperty("id").GetGuid(), countedQuantity = value, note };
        static object Lines(JsonElement count, decimal? value, string note) => new {
            revision = Rev(count), lines = new[] { Line(count.GetProperty("lines")[0], value, note) }
        };
        var first = await Start(firstId);
        Assert.Equal("Draft", State(first));
        Assert.Equal(10m, first.GetProperty("lines")[0].GetProperty("expectedQuantity").GetDecimal());
        Assert.Equal(firstId, (await Start(firstId)).GetProperty("id").GetGuid());
        await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{firstId}/submit", Lines(first, null, ""), HttpStatusCode.BadRequest);
        await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{firstId}/submit", Lines(first, 8, ""), HttpStatusCode.BadRequest);
        var pending = await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{firstId}/submit", Lines(first, 8, "Physical count 8"), HttpStatusCode.OK);
        Assert.Equal("PendingReview", State(pending));
        await Send(operatorClient, HttpMethod.Post, $"{countRoute}/{firstId}/approve", new { revision = Rev(pending) }, HttpStatusCode.Forbidden);
        await Move(a01.Id, 4);
        var stale = await Send(reviewer, HttpMethod.Post, $"{countRoute}/{firstId}/approve", new { revision = Rev(pending) }, HttpStatusCode.Conflict);
        Assert.Contains("Yeniden sayım", stale.GetProperty("error").GetString());
        var frozen = await Send(reviewer, HttpMethod.Get, $"{countRoute}/{firstId}", null, HttpStatusCode.OK);
        Assert.Equal("Stale", State(frozen));
        Assert.Equal(8m, frozen.GetProperty("lines")[0].GetProperty("countedQuantity").GetDecimal());
        await using (var db = harness.NewTenantDb())
        {
            Assert.Equal(14m, await db.InventoryTransactions.Where(x => x.TenantId == tenant && x.StorageLocationId == a01.Id).SumAsync(x => x.Quantity));
            Assert.False(await db.JournalEntries.AnyAsync(x => x.TenantId == tenant));
        }

        var secondId = Guid.NewGuid();
        var second = await Start(secondId);
        Assert.Equal(14m, second.GetProperty("lines")[0].GetProperty("expectedQuantity").GetDecimal());
        var ready = await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{secondId}/submit", Lines(second, 12, "Recount after receipt"), HttpStatusCode.OK);
        await Move(a02.Id, 3);
        await Send(reviewer, HttpMethod.Post, $"{countRoute}/{secondId}/approve", new { revision = Rev(ready) }, HttpStatusCode.Conflict);
        await using (var db = harness.NewTenantDb())
        {
            Assert.Equal(0, await db.InventoryTransactions.Where(x => x.TenantId == tenant && x.Direction == InventoryDirection.Issue).CountAsync());
            Assert.False(await db.JournalEntries.AnyAsync(x => x.TenantId == tenant));
            db.LedgerAccountMappings.Add(new LedgerAccountMapping { TenantId = tenant, MappingKey = "inventory.stock-count-shortage", AccountId = shortage.Id });
            await db.SaveChangesAsync();
        }
        var posted = await Send(reviewer, HttpMethod.Post, $"{countRoute}/{secondId}/approve", new { revision = Rev(ready) }, HttpStatusCode.OK);
        Assert.Equal("Posted", State(posted));
        var movementId = posted.GetProperty("lines")[0].GetProperty("movementId").GetGuid();
        var postedAgain = await Send(reviewer, HttpMethod.Post, $"{countRoute}/{secondId}/approve", new { revision = Rev(ready) }, HttpStatusCode.OK);
        Assert.Equal(movementId, postedAgain.GetProperty("lines")[0].GetProperty("movementId").GetGuid());
        await Send(reviewer, HttpMethod.Post, $"{moves}/{movementId}/reverse", new { reason = "Attempt separate reversal" }, HttpStatusCode.Conflict);
        await using (var db = harness.NewTenantDb())
        {
            var move = await db.InventoryTransactions.SingleAsync(x => x.Id == movementId);
            Assert.Equal(a01.Id, move.StorageLocationId); Assert.Equal(2m, move.Quantity); Assert.Equal(InventoryDirection.Issue, move.Direction); Assert.Equal(5m, move.UnitCostBase);
            var journal = await db.JournalEntries.Include(x => x.Lines).SingleAsync(x => x.SourceId == secondId);
            Assert.Contains(journal.Lines, x => x.AccountId == shortage.Id && x.Debit == 10m);
            Assert.Contains(journal.Lines, x => x.AccountId == stock.Id && x.Credit == 10m);
        }
        await Send(reviewer, HttpMethod.Post, $"/api/finance/general-ledger/entries/{posted.GetProperty("journalEntryId").GetGuid()}/reverse",
            new { entryDate = day, reason = "Attempt accounting-only reversal" }, HttpStatusCode.Conflict);
        var reversed = await Send(reviewer, HttpMethod.Post, $"{countRoute}/{secondId}/reverse", new { revision = Rev(posted), reason = "Synthetic corrected observation" }, HttpStatusCode.OK);
        Assert.Equal("Reversed", State(reversed));
        await Send(reviewer, HttpMethod.Post, $"{countRoute}/{secondId}/reverse", new { revision = Rev(posted), reason = "Synthetic corrected observation" }, HttpStatusCode.OK);
        await Send(reviewer, HttpMethod.Post, $"{countRoute}/{secondId}/reverse", new { revision = Rev(posted), reason = "Different reason" }, HttpStatusCode.Conflict);
        await using (var db = harness.NewTenantDb())
        {
            var reversal = await db.InventoryTransactions.SingleAsync(x => x.ReversalOfId == movementId);
            Assert.Equal(a01.Id, reversal.StorageLocationId); Assert.Equal(2m, reversal.Quantity); Assert.Equal(InventoryDirection.Receipt, reversal.Direction);
            var ledger = await db.JournalEntries.Include(x => x.Lines).Where(x => x.SourceId == secondId).ToListAsync();
            Assert.Equal(2, ledger.Count);
            Assert.Contains(ledger.Single(x => x.SourceType.EndsWith("Reversal")).Lines, x => x.AccountId == stock.Id && x.Debit == 10m);
        }

        var thirdId = Guid.NewGuid(); var third = await Start(thirdId);
        var netZero = await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{thirdId}/submit", Lines(third, 14, ""), HttpStatusCode.OK);
        await Move(a01.Id, 1); await Move(a01.Id, 1, "Issue");
        var netError = await Send(reviewer, HttpMethod.Post, $"{countRoute}/{thirdId}/approve", new { revision = Rev(netZero) }, HttpStatusCode.Conflict);
        Assert.Contains("Yeniden sayım", netError.GetProperty("error").GetString());

        await Send(operatorClient, HttpMethod.Post, serialMoves, new { entryDate = day, direction = "Receipt", quantity = 1m, unitCostBase = 7m,
            unitCode = "EA", storageLocationId = a01.Id, description = "Synthetic serial receipt", tracking = new[] { new { trackingCode = "QA-SN-1", quantity = 1m } } }, HttpStatusCode.Created);
        var fourthId = Guid.NewGuid(); var fourth = await Start(fourthId);
        var rows = fourth.GetProperty("lines").EnumerateArray().ToArray();
        Assert.Equal(2, rows.Length);
        Assert.Equal("QA-SN-1", rows.Single(x => x.GetProperty("trackingMode").GetString() == "Serial").GetProperty("trackingCode").GetString());
        object[] SerialCount(decimal quantity) => rows.Select(row => row.GetProperty("trackingMode").GetString() == "Serial"
            ? Line(row, quantity, "Serial missing") : Line(row, 14m, "")).ToArray();
        await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{fourthId}/submit", new { revision = Rev(fourth), lines = SerialCount(0.5m) }, HttpStatusCode.BadRequest);
        var pendingSerial = await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{fourthId}/submit", new { revision = Rev(fourth), lines = SerialCount(0) }, HttpStatusCode.OK);
        var postedSerial = await Send(reviewer, HttpMethod.Post, $"{countRoute}/{fourthId}/approve", new { revision = Rev(pendingSerial) }, HttpStatusCode.OK);
        var serialMoveId = postedSerial.GetProperty("lines").EnumerateArray().Single(x => x.GetProperty("trackingMode").GetString() == "Serial").GetProperty("movementId").GetGuid();
        await using (var db = harness.NewTenantDb())
        {
            var serialMove = await db.InventoryTransactions.Include(x => x.Tracking).SingleAsync(x => x.Id == serialMoveId);
            Assert.Equal(InventoryDirection.Issue, serialMove.Direction); Assert.Equal(a01.Id, serialMove.StorageLocationId);
            Assert.Equal("QA-SN-1", Assert.Single(serialMove.Tracking).TrackingCode);
        }
        var extra = new StockItem { TenantId = tenant, Code = "QA-COUNT-EXTRA", Barcode = "QA-COUNT-BAR", Name = "Synthetic found item", UnitCode = "EA", IsActive = true };
        await using (var db = harness.NewTenantDb())
        {
            db.StockItems.Add(extra);
            await db.SaveChangesAsync();
        }
        await Send(operatorClient, HttpMethod.Post, $"/api/warehouses/{warehouse.Id}/stock/{extra.Id}/transactions",
            new { entryDate = day, direction = "Receipt", quantity = 5m, unitCostBase = 4m, unitCode = "EA", storageLocationId = a02.Id, description = "Synthetic value in other bin" },
            HttpStatusCode.Created);
        var extraId = Guid.NewGuid(); var extraDraft = await Start(extraId);
        Assert.DoesNotContain(extraDraft.GetProperty("lines").EnumerateArray(), x => x.GetProperty("stockItemId").GetGuid() == extra.Id);
        var added = await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{extraId}/line",
            new { revision = Rev(extraDraft), code = extra.Barcode }, HttpStatusCode.OK);
        var persisted = await Send(operatorClient, HttpMethod.Get, $"{countRoute}/{extraId}", null, HttpStatusCode.OK);
        var extraLine = Assert.Single(persisted.GetProperty("lines").EnumerateArray().Where(x => x.GetProperty("stockItemId").GetGuid() == extra.Id));
        Assert.Equal(added.GetProperty("focusLine").GetGuid(), extraLine.GetProperty("id").GetGuid());
        Assert.Equal(0m, extraLine.GetProperty("expectedQuantity").GetDecimal());
        var extraLines = persisted.GetProperty("lines").EnumerateArray().Select(x => x.GetProperty("stockItemId").GetGuid() == extra.Id
            ? Line(x, 2m, "Two found in counted bin") : Line(x, x.GetProperty("expectedQuantity").GetDecimal(), "")).ToArray();
        var extraPending = await Send(operatorClient, HttpMethod.Put, $"{countRoute}/{extraId}/submit",
            new { revision = Rev(persisted), lines = extraLines }, HttpStatusCode.OK);
        var responsePair = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ =>
            Send(reviewer, HttpMethod.Post, $"{countRoute}/{extraId}/approve", new { revision = Rev(extraPending) }, HttpStatusCode.OK)));
        Assert.Equal(responsePair[0].GetProperty("journalEntryId").GetGuid(), responsePair[1].GetProperty("journalEntryId").GetGuid());
        await using (var db = harness.NewTenantDb())
        {
            var addedMove = await db.InventoryTransactions.SingleAsync(x => x.TenantId == tenant && x.StockItemId == extra.Id && x.StorageLocationId == a01.Id);
            Assert.Equal(2m, addedMove.Quantity); Assert.Equal(4m, addedMove.UnitCostBase);
            var ledger = await db.JournalEntries.Include(x => x.Lines).SingleAsync(x => x.SourceId == extraId);
            Assert.Contains(ledger.Lines, x => x.AccountId == stock.Id && x.Debit == 8m);
            Assert.Contains(ledger.Lines, x => x.AccountId == surplus.Id && x.Credit == 8m);
        }
        output.WriteLine("Unknown-to-bin barcode creates a persistent expected-zero line; surplus +2 @4 posts once under concurrent approval, one 8-TL stock/surplus journal.");

        output.WriteLine("Stock Count: blank rejected, explicit zero serial posted, self-review denied, receipt 10+4 stales old 8, recount 12 posts -2 @5, other bin independent, net-zero moves still stale, one mirrored journal and stock reversal, safe replay.");
    }

    private static async Task<JsonElement> Send(HttpClient client, HttpMethod method, string path, object? payload, HttpStatusCode expected)
    {
        using var request = new HttpRequestMessage(method, path);
        if (payload is not null) request.Content = JsonContent.Create(payload);
        using var response = await client.SendAsync(request);
        var raw = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"{method} {path}: expected {(int)expected}, got {(int)response.StatusCode}: {raw}");
        return JsonDocument.Parse(raw).RootElement.Clone();
    }
}
