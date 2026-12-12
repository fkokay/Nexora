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
        Assert.Equal(50m, Assert.Single(items.EnumerateArray()).GetProperty("grossPrice").GetDecimal());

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

        output.WriteLine("Quick Sale: 10 stock -> one 100 TRY retail invoice and one 2-unit issue -> 8 stock; response discarded and recovered; 60 TRY cash once, 40 open; altered retry 409 and fresh intent independent.");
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
