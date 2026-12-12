using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Xunit.Abstractions;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class AlternateUnitInventorySqlAcceptanceTests(ITestOutputHelper output)
{
    [SqlServerAcceptanceFact]
    public async Task Product_unit_definition_preserves_stock_quantity_value_and_reversal()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("UnitConversion");
        var tenantId = harness.TenantId;
        output.WriteLine($"Synthetic fixture: {harness.Suffix}|{tenantId:N}");
        var customer = new CustomerAccount { TenantId = tenantId, Code = "UOM-CUS", Name = "Synthetic UOM buyer", Type = CounterpartyType.Customer, CurrencyCode = "TRY", IsActive = true };
        var supplier = new CustomerAccount { TenantId = tenantId, Code = "UOM-SUP", Name = "Synthetic UOM supplier", Type = CounterpartyType.Supplier, CurrencyCode = "TRY", IsActive = true };
        var warehouse = new Warehouse { TenantId = tenantId, Code = "UOM-WH", Name = "Synthetic conversion warehouse", IsActive = true };
        var pieces = new StockItem { TenantId = tenantId, Code = "UOM-EA", Name = "Synthetic carton item", UnitCode = "EA", IsActive = true };
        var mass = new StockItem { TenantId = tenantId, Code = "UOM-KG", Name = "Synthetic material", UnitCode = "KG", IsActive = true };
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.CustomerAccounts.AddRange(customer, supplier);
            db.Warehouses.Add(warehouse);
            db.StockItems.AddRange(pieces, mass);
            await db.SaveChangesAsync();
        }

        harness.StartApi();
        var client = harness.Client;
        async Task<JsonElement> Call(HttpMethod method, string route, object? body, HttpStatusCode status)
        {
            using var request = new HttpRequestMessage(method, route);
            if (body is not null) request.Content = JsonContent.Create(body);
            using var result = await client.SendAsync(request);
            var raw = await result.Content.ReadAsStringAsync();
            Assert.True(result.StatusCode == status, $"{route}: expected {(int)status}, got {(int)result.StatusCode}: {raw}");
            return raw.Length == 0 ? default : JsonDocument.Parse(raw).RootElement.Clone();
        }

        var piecesUnits = $"/api/stock/items/{pieces.Id}/units";
        var massUnits = $"/api/stock/items/{mass.Id}/units";
        await Call(HttpMethod.Post, piecesUnits, new { unitCode = "NOPE", factorToBase = 0m }, HttpStatusCode.BadRequest);
        await Call(HttpMethod.Post, piecesUnits, new { unitCode = "EA", factorToBase = 1m }, HttpStatusCode.Conflict);
        var carton = await Call(HttpMethod.Post, piecesUnits, new { unitCode = " koli ", factorToBase = 12m }, HttpStatusCode.Created);
        await Call(HttpMethod.Post, piecesUnits, new { unitCode = "KOLI", factorToBase = 99m }, HttpStatusCode.Conflict);
        var factorList = await Call(HttpMethod.Get, piecesUnits, null, HttpStatusCode.OK);
        Assert.Equal("EA", factorList.GetProperty("baseUnitCode").GetString());
        var conversion = Assert.Single(factorList.GetProperty("conversions").EnumerateArray().ToArray());
        Assert.Equal("KOLI", conversion.GetProperty("unitCode").GetString());
        Assert.Equal(12m, conversion.GetProperty("factorToBase").GetDecimal());
        await Call(HttpMethod.Post, massUnits, new { unitCode = "GR", factorToBase = 0.001m }, HttpStatusCode.Created);

        const string receipts = "/api/purchasing/standalone-receipts";
        const string deliveries = "/api/sales/standalone-deliveries";
        object Receipt(string code, params object[] lines) => new { requestId = Guid.NewGuid(), code, supplierId = supplier.Id,
            warehouseId = warehouse.Id, receiptDate = "2026-11-16", lines };
        object Delivery(string code, decimal quantity, string unitCode) => new { requestId = Guid.NewGuid(), code, customerId = customer.Id,
            warehouseId = warehouse.Id, deliveryDate = "2026-11-17", lines = new[] { new { stockItemId = pieces.Id, quantity, unitCode } } };
        var unknown = await Call(HttpMethod.Post, receipts,
            Receipt("UOM-BAD", new { stockItemId = pieces.Id, quantity = 1m, unitCode = "GR", unitCostBase = 25m }), HttpStatusCode.BadRequest);
        Assert.True(unknown.GetProperty("errors").TryGetProperty("lines[0].unitCode", out _));
        var good = Receipt("UOM-RECEIPT", new { stockItemId = pieces.Id, quantity = 2m, unitCode = "KOLI", unitCostBase = 60m },
            new { stockItemId = mass.Id, quantity = 500m, unitCode = "GR", unitPrice = 0.02m, discountPercent = 0m, vatPercent = 0m });
        var receipt = (await Call(HttpMethod.Post, receipts, good, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var receiptRoute = $"{receipts}/{receipt}";
        var receiptView = await Call(HttpMethod.Get, receiptRoute, null, HttpStatusCode.OK);
        var mappedLines = receiptView.GetProperty("lines").EnumerateArray().ToList();
        Assert.Equal(("KOLI", 2m, "EA", 24m, 5m), ReadLine(mappedLines[0]));
        Assert.Equal(("GR", 500m, "KG", 0.5m, 20m), ReadLine(mappedLines[1]));
        Assert.Equal(10m, mappedLines[1].GetProperty("lineNetAmount").GetDecimal());
        var countBefore = 0;
        await using (var db = harness.NewTenantDb()) countBefore = await db.InventoryTransactions.CountAsync();
        Assert.Equal(0, countBefore);
        await Call(HttpMethod.Post, $"{receiptRoute}/post", new { }, HttpStatusCode.OK);
        await Call(HttpMethod.Post, $"{receiptRoute}/post", new { }, HttpStatusCode.OK);
        await AssertBalance(pieces.Id, 24m, 120m);
        await AssertBalance(mass.Id, 0.5m, 10m);

        var delivery = (await Call(HttpMethod.Post, deliveries, Delivery("UOM-DELIVERY", 0.5m, "KOLI"), HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var deliveryView = await Call(HttpMethod.Get, $"{deliveries}/{delivery}", null, HttpStatusCode.OK);
        var deliveredLine = deliveryView.GetProperty("lines")[0];
        Assert.Equal(0.5m, deliveredLine.GetProperty("enteredQuantity").GetDecimal());
        Assert.Equal("KOLI", deliveredLine.GetProperty("enteredUnitCode").GetString());
        Assert.Equal(6m, deliveredLine.GetProperty("quantity").GetDecimal());
        Assert.Equal("EA", deliveredLine.GetProperty("unitCode").GetString());
        await Call(HttpMethod.Post, $"{deliveries}/{delivery}/post", new { }, HttpStatusCode.OK);
        await Call(HttpMethod.Post, $"{deliveries}/{delivery}/post", new { }, HttpStatusCode.OK);
        await AssertBalance(pieces.Id, 18m, 90m);
        var tooMany = (await Call(HttpMethod.Post, deliveries, Delivery("UOM-TOO-MANY", 2m, "KOLI"), HttpStatusCode.Created)).GetProperty("id").GetGuid();
        var shortage = await Call(HttpMethod.Post, $"{deliveries}/{tooMany}/post", new { }, HttpStatusCode.Conflict);
        Assert.Equal(24m, shortage.GetProperty("requestedQuantity").GetDecimal());
        Assert.Equal(18m, shortage.GetProperty("currentBalance").GetDecimal());
        await Call(HttpMethod.Delete, $"{piecesUnits}/{carton.GetProperty("id").GetGuid()}", null, HttpStatusCode.NoContent);
        var after = await Call(HttpMethod.Get, piecesUnits, null, HttpStatusCode.OK);
        Assert.Empty(after.GetProperty("conversions").EnumerateArray().ToArray());
        var inactive = await Call(HttpMethod.Post, deliveries, Delivery("UOM-INACTIVE", 1m, "KOLI"), HttpStatusCode.BadRequest);
        Assert.True(inactive.GetProperty("errors").TryGetProperty("lines[0].unitCode", out _));
        var unchangedReceipt = await Call(HttpMethod.Get, receiptRoute, null, HttpStatusCode.OK);
        Assert.Equal(("KOLI", 2m, "EA", 24m, 5m), ReadLine(unchangedReceipt.GetProperty("lines")[0]));

        await Call(HttpMethod.Post, $"{deliveries}/{delivery}/void", null, HttpStatusCode.OK);
        await Call(HttpMethod.Post, $"{deliveries}/{delivery}/void", null, HttpStatusCode.OK);
        await AssertBalance(pieces.Id, 24m, 120m);

        await using (var db = harness.NewTenantDb())
        {
            var movements = await db.InventoryTransactions.AsNoTracking().ToListAsync();
            Assert.Equal(4, movements.Count);
            Assert.Contains(movements, x => x.StockItemId == pieces.Id && x.Direction == InventoryDirection.Receipt && x.Quantity == 24m && x.UnitCostBase == 5m && x.StandalonePurchaseReceiptLineId != null);
            Assert.Contains(movements, x => x.StockItemId == mass.Id && x.Direction == InventoryDirection.Receipt && x.Quantity == 0.5m && x.UnitCostBase == 20m && x.StandalonePurchaseReceiptLineId != null);
            var issue = Assert.Single(movements.Where(x => x.StockItemId == pieces.Id && x.Direction == InventoryDirection.Issue));
            Assert.Equal(new DateOnly(2026, 11, 17), issue.EntryDate);
            Assert.Equal(6m, issue.Quantity);
            Assert.Equal(5m, issue.UnitCostBase);
            Assert.NotNull(issue.StandaloneSalesDeliveryLineId);
            var reverse = Assert.Single(movements.Where(x => x.ReversalOfId == issue.Id));
            Assert.Equal(InventoryDirection.Receipt, reverse.Direction);
            Assert.Equal((6m, (decimal?)5m), (reverse.Quantity, reverse.UnitCostBase));
            Assert.Empty(await db.JournalEntries.ToListAsync());
        }

        async Task AssertBalance(Guid itemId, decimal onHand, decimal value)
        {
            var balances = await Call(HttpMethod.Get, $"/api/stock/items/{itemId}/balances", null, HttpStatusCode.OK);
            var balance = Assert.Single(balances.EnumerateArray().ToArray());
            Assert.Equal(warehouse.Id, balance.GetProperty("warehouseId").GetGuid());
            Assert.Equal(onHand, balance.GetProperty("quantityOnHand").GetDecimal());
            Assert.Equal(value, balance.GetProperty("valuationAmountBase").GetDecimal());
            Assert.Equal("TRY", balance.GetProperty("baseCurrencyCode").GetString());
        }

        static (string?, decimal, string?, decimal, decimal) ReadLine(JsonElement x) =>
            (x.GetProperty("enteredUnitCode").GetString(), x.GetProperty("enteredQuantity").GetDecimal(), x.GetProperty("unitCode").GetString(),
             x.GetProperty("quantity").GetDecimal(), x.GetProperty("unitCostBase").GetDecimal());
    }

    [SqlServerAcceptanceFact]
    public async Task Orderless_dispatch_keeps_dated_average_and_distinguishes_zero_from_unknown_cost()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("UnitConversion");
        var tenantId = harness.TenantId;
        output.WriteLine($"Synthetic fixture: {harness.Suffix}|{tenantId:N}");
        var customer = new CustomerAccount { TenantId = tenantId, Code = "COST-CUS", Name = "Synthetic buyer", Type = CounterpartyType.Customer, CurrencyCode = "TRY", IsActive = true };
        var main = new Warehouse { TenantId = tenantId, Code = "COST-A", Name = "Synthetic issue warehouse", IsActive = true };
        var other = new Warehouse { TenantId = tenantId, Code = "COST-B", Name = "Synthetic other warehouse", IsActive = true };
        StockItem Item(string code) => new() { TenantId = tenantId, Code = code, Name = code, UnitCode = "EA", IsActive = true };
        var dated = Item("DATE");
        var zero = Item("ZERO");
        var unvalued = Item("UNKNOWN");
        var date = new DateOnly(2026, 11, 18);
        InventoryTransaction Receipt(StockItem item, Warehouse warehouse, DateOnly entry, decimal? cost) => new()
        {
            TenantId = tenantId, StockItemId = item.Id, WarehouseId = warehouse.Id, EntryDate = entry, Direction = InventoryDirection.Receipt,
            Quantity = 12m, UnitCostBase = cost, Description = "Synthetic opening stock for unit cost acceptance"
        };
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.CustomerAccounts.Add(customer);
            db.Warehouses.AddRange(main, other);
            db.StockItems.AddRange(dated, zero, unvalued);
            db.InventoryTransactions.AddRange(
                Receipt(dated, main, date.AddDays(-1), 5m), Receipt(dated, other, date.AddDays(-1), 7m),
                Receipt(dated, other, date.AddDays(1), 40m), Receipt(zero, main, date.AddDays(-1), 0m),
                Receipt(unvalued, main, date.AddDays(-1), null));
            await db.SaveChangesAsync();
        }

        harness.StartApi();
        const string route = "/api/sales/standalone-deliveries";
        using var create = await harness.Client.PostAsJsonAsync(route, new
        {
            requestId = Guid.NewGuid(), code = "UOM-COST-CHECK", customerId = customer.Id, warehouseId = main.Id, deliveryDate = date,
            lines = new[] { dated, dated, zero, unvalued }.Select(item => new { stockItemId = item.Id, quantity = 1m, unitCode = "EA" }).ToArray()
        });
        Assert.True(create.StatusCode == HttpStatusCode.Created, await create.Content.ReadAsStringAsync());
        var id = (await create.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        using var post = await harness.Client.PostAsJsonAsync($"{route}/{id}/post", new { });
        Assert.True(post.StatusCode == HttpStatusCode.OK, await post.Content.ReadAsStringAsync());

        await using var check = harness.NewTenantDb();
        var issues = await check.InventoryTransactions.AsNoTracking().Where(x => x.Direction == InventoryDirection.Issue).ToListAsync();
        Assert.Equal(4, issues.Count);
        Assert.All(issues, movement => Assert.Equal((main.Id, date, 1m), (movement.WarehouseId, movement.EntryDate, movement.Quantity)));
        // The order-linked policy averages valued stock across warehouses as of the document date,
        // not the selected warehouse alone or future receipts.
        Assert.Equal(new decimal?[] { 6m, 6m }, issues.Where(x => x.StockItemId == dated.Id).Select(x => x.UnitCostBase).ToArray());
        Assert.Equal(0m, Assert.Single(issues.Where(x => x.StockItemId == zero.Id)).UnitCostBase);
        Assert.Null(Assert.Single(issues.Where(x => x.StockItemId == unvalued.Id)).UnitCostBase);
        Assert.Empty(await check.JournalEntries.ToListAsync());
    }
}
