using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;
using Xunit.Abstractions;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class RoutedManufacturingSalesCostSqlAcceptanceTests(ITestOutputHelper output)
{
    [SqlServerAcceptanceFact]
    public async Task Recorded_material_labor_overhead_and_energy_flow_into_stock_delivery_and_two_distinct_journals()
    {
        await using var fixture = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("RoutedCost");
        var tenant = fixture.TenantId;
        output.WriteLine($"Synthetic fixture: {fixture.Suffix}|{tenant:N}");
        var day = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(3)); // Application's Istanbul business day.
        var date = day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        var wh = new Warehouse { TenantId = tenant, Code = "QA-ROUTE", Name = "Synthetic cost test warehouse", IsActive = true };
        var component = new StockItem { TenantId = tenant, Code = "QA-COMP", Name = "Synthetic component", UnitCode = "EA", IsActive = true };
        var product = new StockItem { TenantId = tenant, Code = "QA-FG", Name = "Synthetic assembled product", UnitCode = "EA", IsActive = true };
        var customer = new CustomerAccount { TenantId = tenant, Code = "QA-RC", Name = "Synthetic customer", Type = CounterpartyType.Customer, CurrencyCode = "TRY", IsActive = true };
        var performer = new EmployeeRecord { TenantId = tenant, PersonnelCode = "QA-RC-OP", FullName = "Synthetic operator",
            HireDate = day.AddDays(-90), Status = EmployeeEmploymentStatus.Active };
        var inventory = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "152-QA", "Synthetic inventory", LedgerAccountStatementSection.Asset);
        var cogs = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "620-QA", "Synthetic cost of sale", LedgerAccountStatementSection.Expense);
        var ar = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "120-QA", "Synthetic receivable", LedgerAccountStatementSection.Asset);
        var revenue = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "600-QA", "Synthetic revenue", LedgerAccountStatementSection.Revenue);
        var vat = FiscalCloseRouteSqlAcceptanceHarness.Account(tenant, "391-QA", "Synthetic VAT", LedgerAccountStatementSection.Liability);
        await using (var seed = fixture.NewTenantDb())
        {
            seed.Tenants.Add(fixture.Tenant);
            seed.Warehouses.Add(wh);
            seed.StockItems.AddRange(component, product);
            seed.CustomerAccounts.Add(customer);
            seed.EmployeeRecords.Add(performer);
            seed.LedgerAccounts.AddRange(inventory, cogs, ar, revenue, vat);
            seed.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenant, WarehouseId = wh.Id, StockItemId = component.Id,
                EntryDate = day.AddDays(-1), Direction = InventoryDirection.Receipt, Quantity = 10m, UnitCostBase = 30m, Description = "Synthetic opening component stock" });
            await seed.SaveChangesAsync();
        }
        fixture.StartApi();
        var client = fixture.Client;
        const string mfg = "/api/manufacturing";
        const string ledger = "/api/finance/general-ledger";

        async Task<JsonElement> Send(HttpMethod method, string route, HttpStatusCode status, object? body = null)
        {
            using var req = new HttpRequestMessage(method, route) { Content = body == null ? null : JsonContent.Create(body) };
            using var response = await client.SendAsync(req);
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == status, $"{route}: expected {status}, got {response.StatusCode}: {text}");
            if (string.IsNullOrWhiteSpace(text)) return default;
            using var parsed = JsonDocument.Parse(text);
            return parsed.RootElement.Clone();
        }
        Task<JsonElement> Post(string route, object? body, HttpStatusCode status = HttpStatusCode.OK) => Send(HttpMethod.Post, route, status, body);
        static Guid Id(JsonElement j) => j.GetProperty("id").GetGuid();
        static decimal Amount(JsonElement j, string key) => j.GetProperty(key).GetDecimal();
        static (Guid Account, decimal Debit, decimal Credit)[] Lines(JsonElement journal) =>
            journal.GetProperty("lines").EnumerateArray().Select(l => (l.GetProperty("accountId").GetGuid(),
                Amount(l, "debit"), Amount(l, "credit"))).ToArray();
        async Task Map(string key, LedgerAccount account)
        {
            var row = await Send(HttpMethod.Put, $"{ledger}/mappings/{Uri.EscapeDataString(key)}", HttpStatusCode.OK,
                new { mappingKey = key, accountId = account.Id });
            Assert.Equal(account.Id, row.GetProperty("accountId").GetGuid());
        }

        var center = Id(await Post(mfg + "/work-centers/", new { code = "QA-ROUTED", name = "Synthetic assembly", capacityMinutesPerDay = 480,
            laborCostPerHourBase = 80m, overheadCostPerHourBase = 20m, workingDaysMask = 127 }, HttpStatusCode.Created));
        var bom = Id(await Post(mfg + "/boms/", new { code = "QA-ROUTED-BOM", name = "Synthetic route", productStockItemId = product.Id,
            outputQuantity = 1m, lines = new[] { new { componentStockItemId = component.Id, quantity = 2m, scrapPercent = 0m, standardUnitCostBase = 25m } },
            operations = new[] { new { sequence = 1, workCenterId = center, setupMinutes = 30m, runMinutesPerOutputUnit = 45m,
                plannedEnergyKwhPerOutput = 2m, plannedEnergyCostPerKwhBase = 3m } } }, HttpStatusCode.Created));
        var workOrder = Id(await Post(mfg + "/orders/", new { code = "QA-ROUTED-MO", billOfMaterialId = bom, warehouseId = wh.Id,
            plannedQuantity = 2m, plannedDate = date }, HttpStatusCode.Created));
        var work = mfg + $"/orders/{workOrder:D}";
        var scheduled = await Post(work + "/schedule", new { });
        Assert.Equal(100m, Amount(scheduled, "plannedMaterialCostBase"));
        Assert.Equal(212m, Amount(scheduled, "plannedOperationCostBase"));
        Assert.Equal(312m, Amount(scheduled, "plannedCostBase"));
        var op = Id(scheduled.GetProperty("operations")[0]);
        var opRoute = work + $"/operations/{op:D}";
        await Post(work + "/release", new { });
        await Post(work + "/complete", new { actualGoodQuantity = 2m }, HttpStatusCode.Conflict);
        await Post(opRoute + "/start", new { });
        var operation = (await Post(opRoute + "/complete", new { actualSetupMinutes = 30m, actualRunMinutes = 90m,
            actualEnergyQuantityKwh = 5m, actualEnergyCostPerKwhBase = 3m, performedByEmployeeId = performer.Id })).GetProperty("operations")[0];
        Assert.Equal(15m, Amount(operation, "actualEnergyCostBase"));
        Assert.Equal(215m, Amount(operation, "actualCostBase"));
        var completed = await Post(work + "/complete", new { actualGoodQuantity = 2m });
        Assert.Equal("Valued", completed.GetProperty("costStatus").GetString());
        Assert.Equal(215m, Amount(completed, "operationCostBase"));
        Assert.Equal(335m, Amount(completed, "totalCostBase"));
        Assert.Equal(167.5m, Amount(completed, "unitCostBase"));
        await Post(work + "/complete", new { actualGoodQuantity = 2m }, HttpStatusCode.Conflict);

        async Task<JsonElement> ReportOrder()
        {
            var report = await Send(HttpMethod.Get, $"/api/reports/manufacturing-cost-variance?from={date}&to={date}", HttpStatusCode.OK);
            return Assert.Single(report.GetProperty("orders").EnumerateArray(), x => x.GetProperty("orderCode").GetString() == "QA-ROUTED-MO");
        }

        var costs = await ReportOrder();
        Assert.Equal(100m, Amount(costs, "plannedMaterialBase"));
        Assert.Equal(120m, Amount(costs, "actualMaterialBase"));
        Assert.Equal(160m, Amount(costs, "actualLaborBase"));
        Assert.Equal(40m, Amount(costs, "actualOverheadBase"));
        Assert.Equal(15m, Amount(costs, "actualEnergyBase"));
        Assert.Equal(215m, Amount(costs, "actualConversionBase"));
        Assert.Equal(3m, Amount(costs, "conversionVarianceBase")); // Actual 5 kWh versus planned 4 kWh.
        Assert.Equal(20m, Amount(costs, "actualMaterialBase") - Amount(costs, "plannedMaterialBase"));
        Assert.Equal(335m, Amount(costs, "actualTotalCostBase"));
        Assert.Equal(23m, Amount(costs, "totalVarianceBase"));
        await using (var db = fixture.NewTenantDb())
        {
            var manufacturingMovements = await db.InventoryTransactions.AsNoTracking().Where(x => x.ManufacturingOrderId == workOrder).ToListAsync();
            Assert.Equal(2, manufacturingMovements.Count);
            var issue = Assert.Single(manufacturingMovements, x => x.StockItemId == component.Id && x.Direction == InventoryDirection.Issue);
            var receipt = Assert.Single(manufacturingMovements, x => x.StockItemId == product.Id && x.Direction == InventoryDirection.Receipt);
            Assert.Equal(4m, issue.Quantity); Assert.Equal(30m, issue.UnitCostBase);
            Assert.Equal(2m, receipt.Quantity); Assert.Equal(167.5m, receipt.UnitCostBase);
            Assert.Empty(await db.JournalEntries.AsNoTracking().ToListAsync());
        }

        var order = Id(await Post("/api/sales/orders", new { code = "", customerId = customer.Id, orderDate = date, currencyCode = "TRY",
            lines = new[] { new { stockItemId = product.Id, quantity = 1m, unitPrice = 210m, vatPercent = 20m } } }, HttpStatusCode.Created));
        var saleRoute = $"/api/sales/orders/{order:D}";
        await Post(saleRoute + "/approve", new { requestId = Guid.NewGuid() });
        var dispatchBody = new { requestId = Guid.NewGuid(), warehouseId = wh.Id, deliveryDate = date,
            lines = new[] { new { orderLineNumber = 1, quantity = 1m } } };
        var delivery = Id(await Post(saleRoute + "/deliveries", dispatchBody, HttpStatusCode.Created));
        Assert.Equal(delivery, Id(await Post(saleRoute + "/deliveries", dispatchBody, HttpStatusCode.Created)));
        var invoice = await Post($"/api/sales/deliveries/{delivery:D}/invoice", null, HttpStatusCode.Created);
        var invoiceId = Id(invoice);
        Assert.Equal(252m, Amount(invoice, "grandTotal"));
        var invoiceDetail = await Send(HttpMethod.Get, $"/api/sales/invoices/{invoiceId:D}", HttpStatusCode.OK);
        Assert.Equal(210m, Amount(invoiceDetail, "subtotal"));
        Assert.Equal(42m, Amount(invoiceDetail, "taxTotal"));
        Assert.Equal(delivery, invoiceDetail.GetProperty("deliveryId").GetGuid());

        await Map(LedgerMappingKeys.InventoryAsset, inventory);
        await Map(LedgerMappingKeys.SalesCost, cogs);
        await Map(LedgerMappingKeys.SalesReceivable, ar);
        await Map(LedgerMappingKeys.SalesRevenue, revenue);
        await Map(LedgerMappingKeys.SalesTaxPayable, vat);
        async Task VerifyTransfer(string kind, Guid source, (Guid Account, decimal Debit, decimal Credit)[] expected)
        {
            var body = new { sourceType = kind, sourceId = source };
            var preview = await Post(ledger + "/transfer/preview", body);
            Assert.True(preview.GetProperty("canTransfer").GetBoolean(), preview.ToString());
            Assert.Equal(expected, Lines(preview));
            var transfer = await Post(ledger + "/transfer", body, HttpStatusCode.Created);
            Assert.Equal(kind, transfer.GetProperty("sourceType").GetString());
            Assert.Equal(source, transfer.GetProperty("sourceId").GetGuid());
            using var db = fixture.NewTenantDb();
            var journalId = Id(transfer);
            var journal = await db.JournalEntries.AsNoTracking().Include(x => x.Lines).SingleAsync(x => x.Id == journalId);
            Assert.Equal(expected, journal.Lines.OrderBy(x => x.LineNumber).Select(x => (x.AccountId, x.Debit, x.Credit)).ToArray());
            await Post(ledger + "/transfer", body, HttpStatusCode.Conflict);
        }
        await VerifyTransfer("SalesDelivery", delivery, [(cogs.Id, 167.5m, 0m), (inventory.Id, 0m, 167.5m)]);
        await VerifyTransfer("SalesInvoice", invoiceId, [(ar.Id, 252m, 0m), (revenue.Id, 0m, 210m), (vat.Id, 0m, 42m)]);

        await using (var db = fixture.NewTenantDb())
        {
            var deliveryLines = await db.SalesDeliveryLines.AsNoTracking().Where(x => x.DeliveryId == delivery).Select(x => x.Id).ToListAsync();
            var productMoves = await db.InventoryTransactions.AsNoTracking().Where(x => x.StockItemId == product.Id).ToListAsync();
            var shipped = Assert.Single(productMoves, x => x.SalesDeliveryLineId.HasValue && deliveryLines.Contains(x.SalesDeliveryLineId.Value));
            Assert.Equal(InventoryDirection.Issue, shipped.Direction);
            Assert.Equal(1m, shipped.Quantity); Assert.Equal(167.5m, shipped.UnitCostBase);
            Assert.Equal(2, productMoves.Count);
            Assert.Equal(1m, productMoves.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity));
            Assert.Equal(167.5m, productMoves.Sum(x => (x.Direction == InventoryDirection.Receipt ? 1 : -1) * x.Quantity * x.UnitCostBase!.Value));
            Assert.Equal(2, await db.JournalEntries.AsNoTracking().CountAsync());
        }
        var tb = await Send(HttpMethod.Get, $"{ledger}/trial-balance?from={date}&to={date}&basis=TDHP", HttpStatusCode.OK);
        Assert.Equal(419.5m, Amount(tb, "totalDebit"));
        Assert.Equal(419.5m, Amount(tb, "totalCredit"));
        Assert.True(tb.GetProperty("isBalanced").GetBoolean());
        var afterShipment = await ReportOrder();
        Assert.Equal(335m, Amount(afterShipment, "actualTotalCostBase")); // Original production, not the remaining 167.50.
        Assert.Equal(23m, Amount(afterShipment, "totalVarianceBase"));
        // Simulate legacy missing or inconsistent evidence only inside this disposable database.
        async Task EditPlannedConversion(decimal amount)
        {
            await using var db = fixture.NewTenantDb();
            var row = await db.ManufacturingOrderOperations.SingleAsync(x => x.TenantId == tenant && x.Id == op);
            row.PlannedCostBase = amount;
            await db.SaveChangesAsync();
        }
        await EditPlannedConversion(0m);
        var missingPlan = await ReportOrder();
        Assert.Equal(335m, Amount(missingPlan, "actualTotalCostBase"));
        Assert.Equal(20m, Amount(missingPlan, "actualMaterialBase") - Amount(missingPlan, "plannedMaterialBase"));
        Assert.Equal(JsonValueKind.Null, missingPlan.GetProperty("totalVarianceBase").ValueKind);
        await EditPlannedConversion(212m);

        async Task<Guid> ChangeMovement(Guid stockItemId, Action<InventoryTransaction> change)
        {
            await using var db = fixture.NewTenantDb();
            var row = await db.InventoryTransactions.SingleAsync(x => x.TenantId == tenant &&
                x.StockItemId == stockItemId && x.SalesDeliveryLineId == null &&
                (x.ManufacturingOrderId == workOrder || x.ManufacturingOrderId == null && x.Quantity == 2m));
            change(row);
            await db.SaveChangesAsync();
            return row.Id;
        }
        async Task AssertTotalsUnknown()
        {
            var unproven = await ReportOrder();
            Assert.Equal(JsonValueKind.Null, unproven.GetProperty("actualTotalCostBase").ValueKind);
            Assert.Equal(JsonValueKind.Null, unproven.GetProperty("totalVarianceBase").ValueKind);
        }

        await ChangeMovement(product.Id, row => row.UnitCostBase = 166m);
        await AssertTotalsUnknown();
        await ChangeMovement(product.Id, row => { row.UnitCostBase = 167.5m; row.Quantity = 1m; });
        await AssertTotalsUnknown();
        await ChangeMovement(product.Id, row => { row.Quantity = 2m; row.ManufacturingOrderId = null; });
        await AssertTotalsUnknown();
        await ChangeMovement(product.Id, row => row.ManufacturingOrderId = workOrder);
        await ChangeMovement(component.Id, row => row.UnitCostBase = null);
        await AssertTotalsUnknown();
        var componentIssue = await ChangeMovement(component.Id, row => row.UnitCostBase = 30m);
        Assert.Equal(335m, Amount(await ReportOrder(), "actualTotalCostBase"));

        await Post($"/api/warehouses/{wh.Id:D}/stock/{component.Id:D}/transactions/{componentIssue:D}/reverse",
            new { reason = "Synthetic reversal for production report acceptance" }, HttpStatusCode.Created);
        await AssertTotalsUnknown();
        output.WriteLine("SYNTHETIC_ROUTE: material 120 + labor 160 + overhead 40 + energy 15 = 335; full plan 312, total variance +23. One delivery left 167.50 in inventory and did not change the production total. Missing plan leaves variance blank; missing, inconsistent and reversed movements withhold the total.");
    }
}
