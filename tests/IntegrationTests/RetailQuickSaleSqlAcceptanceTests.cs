using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Xunit.Abstractions;
using static AIERP.Api.IntegrationTests.FiscalCloseRouteSqlAcceptanceHarness;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class RetailQuickSaleSqlAcceptanceTests(ITestOutputHelper output)
{
    [SqlServerAcceptanceFact]
    public async Task Lost_invoice_and_cash_responses_recover_the_same_sale_without_duplicate_effects()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("RetailQuickSale");
        var tenant = harness.TenantId;
        output.WriteLine($"Synthetic fixture: {harness.Suffix}|{tenant:N}");
        await using (var baselineDb = harness.NewTenantDb())
        {
            Assert.Null(baselineDb.Model.FindEntityType("AIERP.Platform.Domain.RetailCardHold"));
            Assert.Null(baselineDb.Model.FindEntityType("AIERP.Platform.Domain.RetailQuickSaleCashPart"));
            Assert.DoesNotContain(baselineDb.Database.GetMigrations(), x => x.Contains("RetailCard") || x.Contains("RetailQuickSaleCashParts"));
        }
        var otherOperator = Guid.NewGuid();
        await using (var platform = harness.NewPlatformDb())
        {
            platform.Users.Add(new AppUser { Id = otherOperator, Email = $"other-retail-{harness.Suffix}@example.invalid", DisplayName = "Synthetic other cashier", PasswordHash = "test" });
            platform.TenantMemberships.Add(new TenantMembership { TenantId = tenant, UserId = otherOperator, Role = "TenantAdmin" });
            await platform.SaveChangesAsync();
        }
        var customer = new CustomerAccount { TenantId = tenant, Code = "QA-PERAKENDE", Name = "Synthetic retail customer", Type = CounterpartyType.Customer, CurrencyCode = "TRY" };
        var warehouse = new Warehouse { TenantId = tenant, Code = "QA-MAGAZA", Name = "Synthetic shop warehouse", IsActive = true };
        var cash = new FinancialAccount { TenantId = tenant, Code = "QA-KASA", Name = "Synthetic shop register", Type = FinancialAccountType.Cash, CurrencyCode = "TRY", IsActive = true };
        var product = new StockItem { TenantId = tenant, Code = "QA-POS-01", Barcode = "QA-BARCODE", Name = "Synthetic spare part", UnitCode = "EA",
            ItemKind = StockItemKind.Goods, SalesListPrice = 41.6667m, SalesVatPercent = 20m, PriceCurrencyCode = "TRY", IsActive = true };
        var receivable = Account(tenant, "120", "Customer receivable", LedgerAccountStatementSection.Asset);
        var ledgerCash = Account(tenant, "100", "Cash", LedgerAccountStatementSection.Asset);
        var day = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant); db.CustomerAccounts.Add(customer); db.Warehouses.Add(warehouse); db.FinancialAccounts.Add(cash);
            db.StockItems.Add(product);
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenant, WarehouseId = warehouse.Id, StockItemId = product.Id,
                Direction = InventoryDirection.Receipt, Quantity = 10m, UnitCostBase = 5m, EntryDate = day });
            db.LedgerAccounts.AddRange(receivable, ledgerCash);
            db.LedgerAccountMappings.AddRange(
                new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.SalesReceivable, AccountId = receivable.Id },
                new LedgerAccountMapping { TenantId = tenant, MappingKey = LedgerMappingKeys.FinancialAccountPrefix + cash.Id.ToString("D"), AccountId = ledgerCash.Id });
            await db.SaveChangesAsync();
        }
        harness.StartApi();
        var client = harness.Client;
        using var other = harness.ClientFor(otherOperator);
        const string route = "/api/sales/quick-sale";

        var register = await Send(client, HttpMethod.Put, route + "/register", new { storeName = "Synthetic shop",
            warehouseId = warehouse.Id, customerId = customer.Id, cashAccountId = cash.Id, allowManualGrossPrice = false }, HttpStatusCode.OK);
        Assert.Equal("TRY", register.GetProperty("currency").GetString());
        var items = await Send(client, HttpMethod.Get, route + "/items?q=QA-BARCODE", null, HttpStatusCode.OK);
        var found = Assert.Single(items.EnumerateArray());
        Assert.Equal(50m, found.GetProperty("grossPrice").GetDecimal());
        Assert.Equal(10m, found.GetProperty("availableQuantity").GetDecimal());
        Assert.False(found.TryGetProperty("reservedQuantity", out _));
        Assert.False(found.TryGetProperty("unitCostBase", out _));
        await Send(other, HttpMethod.Get, route + "/items?q=QA-BARCODE", null, HttpStatusCode.Forbidden);

        var id = Guid.NewGuid();
        object Basket(Guid key, decimal quantity, decimal? manual = null) => new { id = key, lines = new[] {
            new { stockItemId = product.Id, quantity, expectedGrossPrice = 50m, expectedVat = 20m, grossPrice = manual } } };
        await Send(client, HttpMethod.Post, route + "/intents", Basket(Guid.NewGuid(), 2m, 51m), HttpStatusCode.Forbidden);
        var prepared = await Send(client, HttpMethod.Post, route + "/intents", Basket(id, 2m), HttpStatusCode.OK);
        Assert.Equal(JsonValueKind.Null, prepared.GetProperty("invoice").ValueKind);
        Assert.Equal(100m, prepared.GetProperty("lines")[0].GetProperty("total").GetDecimal());
        Assert.Equal(id, (await Send(client, HttpMethod.Post, route + "/intents", Basket(id, 2m), HttpStatusCode.OK)).GetProperty("id").GetGuid());
        await Send(client, HttpMethod.Post, route + "/intents", Basket(id, 3m), HttpStatusCode.Conflict);
        await Send(other, HttpMethod.Get, $"{route}/intents/{id}", null, HttpStatusCode.NotFound);
        await Send(other, HttpMethod.Post, $"{route}/intents/{id}/invoice", new { }, HttpStatusCode.NotFound);

        // Model response loss after the protected posting has committed: discard the first body.
        using (var hidden = await client.PostAsJsonAsync($"{route}/intents/{id}/invoice", new { }))
            Assert.True(hidden.StatusCode == HttpStatusCode.Created, await hidden.Content.ReadAsStringAsync());
        var invoiceRetry = await Send(client, HttpMethod.Post, $"{route}/intents/{id}/invoice", new { }, HttpStatusCode.OK);
        var invoiceId = invoiceRetry.GetProperty("id").GetGuid();
        var open = await Send(client, HttpMethod.Get, $"{route}/intents/{id}", null, HttpStatusCode.OK);
        Assert.Equal(invoiceId, open.GetProperty("invoice").GetProperty("id").GetGuid());
        Assert.Equal(100m, open.GetProperty("invoice").GetProperty("outstanding").GetDecimal());

        var cashKey = Guid.NewGuid();
        using (var hidden = await client.PostAsJsonAsync($"{route}/intents/{id}/cash", new { requestId = cashKey, amount = 60m }))
            Assert.True(hidden.StatusCode == HttpStatusCode.Created, await hidden.Content.ReadAsStringAsync());
        var receiptRetry = await Send(client, HttpMethod.Post, $"{route}/intents/{id}/cash", new { requestId = cashKey, amount = 60m }, HttpStatusCode.OK);
        var receiptId = receiptRetry.GetProperty("id").GetGuid();
        await Send(client, HttpMethod.Post, $"{route}/intents/{id}/cash", new { requestId = cashKey, amount = 70m }, HttpStatusCode.Conflict);
        await Send(client, HttpMethod.Post, $"{route}/intents/{id}/cash", new { requestId = Guid.NewGuid(), amount = 40m }, HttpStatusCode.Conflict);
        var stored = await Send(client, HttpMethod.Get, $"{route}/intents/{id}", null, HttpStatusCode.OK);
        Assert.Equal(40m, stored.GetProperty("invoice").GetProperty("outstanding").GetDecimal());
        Assert.Equal(60m, stored.GetProperty("cash").GetProperty("amount").GetDecimal());
        Assert.Equal(cashKey, stored.GetProperty("cashRequest").GetProperty("requestId").GetGuid());

        var newId = Guid.NewGuid();
        var next = await Send(client, HttpMethod.Post, route + "/intents", Basket(newId, 1m), HttpStatusCode.OK);
        Assert.Equal(newId, next.GetProperty("id").GetGuid());
        Assert.Equal(JsonValueKind.Null, next.GetProperty("invoice").ValueKind);
        await using (var db = harness.NewTenantDb())
        {
            var published = await db.SalesInvoices.AsNoTracking().SingleAsync(x => x.TenantId == tenant);
            Assert.Equal(invoiceId, published.Id); Assert.Equal(SalesInvoiceType.Retail, published.InvoiceType);
            Assert.Null(published.EDocumentScenario);
            Assert.Single(await db.SalesDeliveries.AsNoTracking().Where(x => x.TenantId == tenant).ToListAsync());
            var moves = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenant).ToListAsync();
            Assert.Equal(2m, Assert.Single(moves.Where(x => x.Direction == InventoryDirection.Issue)).Quantity);
            Assert.Equal(8m, moves.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity));
            var settlement = await db.CustomerCollections.AsNoTracking().SingleAsync(x => x.TenantId == tenant);
            Assert.Equal(receiptId, settlement.Id);
            var cashMove = await db.FinancialAccountTransactions.AsNoTracking().SingleAsync(x => x.TenantId == tenant);
            Assert.Equal(cash.Id, cashMove.FinancialAccountId); Assert.Equal(60m, cashMove.Amount);
            Assert.Equal(2, await db.CustomerLedgerEntries.CountAsync(x => x.TenantId == tenant));
            var journal = await db.JournalEntries.Include(x => x.Lines).SingleAsync(x => x.TenantId == tenant && x.SourceId == receiptId);
            Assert.Contains(journal.Lines, x => x.AccountId == ledgerCash.Id && x.Debit == 60m);
            Assert.Contains(journal.Lines, x => x.AccountId == receivable.Id && x.Credit == 60m);
        }
        // SQL Server CHECK constraints accept UNKNOWN. The database must reject
        // a partial cash request even when its id and date are already present.
        await using (var invariantDb = harness.NewTenantDb())
        {
            var changedId = Guid.NewGuid();
            var checkViolation = await Assert.ThrowsAsync<SqlException>(() =>
                invariantDb.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE dbo.RetailQuickSaleIntents SET CashRequestId={changedId}, CashDate=CONVERT(date,'2026-12-12'), CashAmount=NULL WHERE TenantId={tenant} AND Id={newId}"));
            Assert.Equal(547, checkViolation.Number);
            Assert.Contains("CK_RetailQuickSaleIntents_Cash", checkViolation.Message, StringComparison.Ordinal);
        }

        await CheckOrderReservationAsync(harness, client, other, customer.Id, warehouse.Id, day, output);

        output.WriteLine("Quick Sale: 10 stock -> one 100 TRY retail invoice and one 2-unit issue -> 8 stock; response discarded and recovered; 60 TRY cash once, 40 open; altered retry 409 and fresh intent independent.");
    }

    private static async Task CheckOrderReservationAsync(FiscalCloseRouteSqlAcceptanceHarness harness, HttpClient client, HttpClient reviewer,
        Guid customerId, Guid warehouseId, DateOnly day, ITestOutputHelper output)
    {
        var tenant = harness.TenantId;
        var product = new StockItem
        {
            TenantId = tenant, Code = "QA-POS-RESERVED", Name = "Synthetic reserved part", UnitCode = "EA",
            ItemKind = StockItemKind.Goods, SalesListPrice = 41.6667m, SalesVatPercent = 20m, PriceCurrencyCode = "TRY", IsActive = true
        };
        var bin = new WarehouseLocation { TenantId = tenant, WarehouseId = warehouseId, Code = "POS-COUNT-01",
            Name = "Synthetic counting bin", IsActive = true };
        var elsewhere = new Warehouse { TenantId = tenant, Code = "QA-OTHER-DEPOT", Name = "Other synthetic depot", IsActive = true };
        var elsewhereOnly = new StockItem { TenantId = tenant, Code = "QA-POS-ELSEWHERE", Name = "Synthetic other-depot item", UnitCode = "EA",
            ItemKind = StockItemKind.Goods, SalesListPrice = 10m, PriceCurrencyCode = "TRY", IsActive = true };
        var order = new SalesOrder
        {
            TenantId = tenant, CustomerId = customerId, Code = "QA-RES-ORDER-1", OrderDate = day, Status = SalesOrderStatus.Open,
            CurrencyCode = "TRY", Subtotal = 333.34m, TaxTotal = 66.66m, GrandTotal = 400m
        };
        order.Lines.Add(new SalesOrderLine { TenantId = tenant, OrderId = order.Id, LineNumber = 1,
            StockItemId = product.Id, StockCode = product.Code, StockName = product.Name, UnitCode = "EA", EnteredUnitCode = "EA",
            Quantity = 8m, EnteredUnitPrice = 50m, UnitPrice = 50m, VatPercent = 20m, IsVatIncluded = true,
            LineSubtotal = 333.34m, TaxAmount = 66.66m, LineTotal = 400m });
        await using (var db = harness.NewTenantDb())
        {
            db.StockItems.AddRange(product, elsewhereOnly);
            db.Warehouses.Add(elsewhere);
            db.SalesOrders.Add(order);
            db.WarehouseLocations.Add(bin);
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenant, WarehouseId = warehouseId, StockItemId = product.Id,
                Direction = InventoryDirection.Receipt, Quantity = 10m, UnitCostBase = 5m, EntryDate = day, StorageLocationId = bin.Id });
            db.InventoryTransactions.AddRange(
                new InventoryTransaction { TenantId = tenant, WarehouseId = elsewhere.Id, StockItemId = product.Id,
                    Direction = InventoryDirection.Receipt, Quantity = 100m, UnitCostBase = 5m, EntryDate = day },
                new InventoryTransaction { TenantId = tenant, WarehouseId = elsewhere.Id, StockItemId = elsewhereOnly.Id,
                    Direction = InventoryDirection.Receipt, Quantity = 25m, UnitCostBase = 5m, EntryDate = day });
            await db.SaveChangesAsync();
        }

        const string retail = "/api/sales/quick-sale";
        const string root = retail + "/intents";
        object Basket(Guid id, decimal quantity) => new { id, lines = new[] {
            new { stockItemId = product.Id, quantity, expectedGrossPrice = 50m, expectedVat = 20m } } };
        async Task<decimal> Available(string code) => Assert.Single((await Send(client, HttpMethod.Get,
            $"{retail}/items?q={code}&warehouseId={elsewhere.Id}", null, HttpStatusCode.OK)).EnumerateArray()).GetProperty("availableQuantity").GetDecimal();

        Assert.Equal(10m, await Available(product.Code));
        Assert.Equal(0m, await Available(elsewhereOnly.Code));
        var preparedBeforeReservation = Guid.NewGuid();
        await Send(client, HttpMethod.Post, root, Basket(preparedBeforeReservation, 3m), HttpStatusCode.OK);

        var reservationPath = $"/api/sales/orders/{order.Id}/reservations";
        var reservePayload = new { requestId = Guid.NewGuid(), warehouseId };
        await Send(client, HttpMethod.Post, reservationPath, reservePayload, HttpStatusCode.Created);
        await Send(client, HttpMethod.Post, reservationPath, reservePayload, HttpStatusCode.OK);
        Assert.Equal(2m, await Available(product.Code));
        var tooMany = Guid.NewGuid();
        var blockedPrepare = await Send(client, HttpMethod.Post, root, Basket(tooMany, 3m), HttpStatusCode.Conflict);
        Assert.Equal("retail_stock_unavailable", blockedPrepare.GetProperty("code").GetString());
        Assert.Equal(product.Id, blockedPrepare.GetProperty("stockItemId").GetGuid());
        Assert.Equal(2m, blockedPrepare.GetProperty("availableQuantity").GetDecimal());
        await Send(client, HttpMethod.Get, $"{root}/{tooMany}", null, HttpStatusCode.NotFound);
        const string counts = "/api/warehouses/stock-counts";
        var countId = Guid.NewGuid();
        var draft = await Send(client, HttpMethod.Post, counts, new { id = countId, warehouseId, locationId = bin.Id }, HttpStatusCode.OK);
        var line = Assert.Single(draft.GetProperty("lines").EnumerateArray());
        Assert.Equal(product.Id, line.GetProperty("stockItemId").GetGuid());
        Assert.Equal(10m, line.GetProperty("expectedQuantity").GetDecimal());
        var submitted = await Send(client, HttpMethod.Put, $"{counts}/{countId}/submit", new
        {
            revision = draft.GetProperty("revision").GetInt32(),
            lines = new[] { new { id = line.GetProperty("id").GetGuid(), countedQuantity = 10m, note = "" } }
        }, HttpStatusCode.OK);
        Assert.Equal("PendingReview", submitted.GetProperty("status").GetString());
        var approve = new { revision = submitted.GetProperty("revision").GetInt32() };
        await Send(client, HttpMethod.Post, $"{counts}/{countId}/approve", approve, HttpStatusCode.Forbidden);
        var counted = await Send(reviewer, HttpMethod.Post, $"{counts}/{countId}/approve", approve, HttpStatusCode.OK);
        var countedAgain = await Send(reviewer, HttpMethod.Post, $"{counts}/{countId}/approve", approve, HttpStatusCode.OK);
        Assert.Equal("Posted", counted.GetProperty("status").GetString());
        Assert.Equal(counted.GetProperty("revision").GetInt32(), countedAgain.GetProperty("revision").GetInt32());
        Assert.Equal(JsonValueKind.Null, counted.GetProperty("journalEntryId").ValueKind);
        var countedLine = Assert.Single(counted.GetProperty("lines").EnumerateArray());
        Assert.Equal(10m, countedLine.GetProperty("countedQuantity").GetDecimal());
        Assert.Equal(JsonValueKind.Null, countedLine.GetProperty("movementId").ValueKind);
        await using (var countDb = harness.NewTenantDb())
        {
            var physical = await countDb.InventoryTransactions.SingleAsync(x => x.TenantId == tenant && x.WarehouseId == warehouseId && x.StockItemId == product.Id);
            Assert.Equal(InventoryDirection.Receipt, physical.Direction);
            Assert.Equal(bin.Id, physical.StorageLocationId);
            Assert.Equal(10m, physical.Quantity);
            Assert.False(await countDb.JournalEntries.AnyAsync(x => x.TenantId == tenant && x.SourceId == countId));
            var active = await countDb.SalesOrderReservations.SingleAsync(x => x.TenantId == tenant && x.OrderId == order.Id);
            Assert.Equal(8m, active.Quantity);
            Assert.Equal(0m, active.FulfilledQuantity);
            Assert.Equal(SalesOrderReservationStatus.Active, active.Status);
        }

        var refusal = await Send(client, HttpMethod.Post, $"{root}/{preparedBeforeReservation}/invoice", new { }, HttpStatusCode.Conflict);
        Assert.Equal("sales_invoice_not_posted", refusal.GetProperty("code").GetString());
        Assert.Equal(10m, refusal.GetProperty("currentBalance").GetDecimal());
        Assert.Equal(8m, refusal.GetProperty("reservedQuantity").GetDecimal());
        Assert.Equal(2m, refusal.GetProperty("availableQuantity").GetDecimal());
        Assert.Equal(JsonValueKind.Null, (await Send(client, HttpMethod.Get, $"{root}/{preparedBeforeReservation}", null, HttpStatusCode.OK)).GetProperty("invoice").ValueKind);
        await using (var blockedDb = harness.NewTenantDb())
        {
            Assert.False(await blockedDb.InventoryTransactions.AnyAsync(x => x.TenantId == tenant && x.StockItemId == product.Id && x.Direction == InventoryDirection.Issue));
            Assert.Equal(1, await blockedDb.SalesInvoices.CountAsync(x => x.TenantId == tenant));
            Assert.Equal(1, await blockedDb.CustomerCollections.CountAsync(x => x.TenantId == tenant));
        }

        var allowed = Guid.NewGuid();
        await Send(client, HttpMethod.Post, root, Basket(allowed, 2m), HttpStatusCode.OK);
        var created = await Send(client, HttpMethod.Post, $"{root}/{allowed}/invoice", new { }, HttpStatusCode.Created);
        var replay = await Send(client, HttpMethod.Post, $"{root}/{allowed}/invoice", new { }, HttpStatusCode.OK);
        Assert.Equal(created.GetProperty("id").GetGuid(), replay.GetProperty("id").GetGuid());
        await using var finalDb = harness.NewTenantDb();
        var held = await finalDb.SalesOrderReservations.SingleAsync(x => x.TenantId == tenant && x.OrderId == order.Id);
        Assert.Equal(8m, held.Quantity);
        Assert.Equal(0m, held.FulfilledQuantity);
        Assert.Equal(SalesOrderReservationStatus.Active, held.Status);
        var issue = await finalDb.InventoryTransactions.SingleAsync(x =>
            x.TenantId == tenant && x.StockItemId == product.Id && x.Direction == InventoryDirection.Issue);
        Assert.Equal(warehouseId, issue.WarehouseId);
        Assert.Equal(2m, issue.Quantity);
        Assert.Equal(8m, await finalDb.InventoryTransactions.Where(x => x.TenantId == tenant && x.WarehouseId == warehouseId && x.StockItemId == product.Id)
            .SumAsync(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity));
        Assert.Equal(0m, await Available(product.Code));
        Assert.Equal(2, await finalDb.SalesInvoices.CountAsync(x => x.TenantId == tenant));
        Assert.Equal(1, await finalDb.CustomerCollections.CountAsync(x => x.TenantId == tenant));
        output.WriteLine("STOCK COUNT + POS SQL: book 10 and physical count 10; separate reviewer posted no stock or journal adjustment. Reservation 8 unchanged; prepare and late invoice reject 3; sell 2 once, leaving 8 physical and 8 reserved. Another depot stock never counts.");
    }

    private static async Task<JsonElement> Send(HttpClient client, HttpMethod method, string path, object? payload, HttpStatusCode expected)
    {
        using var req = new HttpRequestMessage(method, path);
        if (payload is not null) req.Content = JsonContent.Create(payload);
        using var res = await client.SendAsync(req);
        var raw = await res.Content.ReadAsStringAsync();
        Assert.True(res.StatusCode == expected, $"{method} {path}: expected {(int)expected}, got {(int)res.StatusCode}: {raw}");
        return string.IsNullOrWhiteSpace(raw) ? default : JsonDocument.Parse(raw).RootElement.Clone();
    }
}
