using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class SalesInvoiceWarehouseGuardTests
{
    [SqlServerAcceptanceFact]
    public async Task Direct_invoice_rejects_mismatched_goods_warehouse_without_posting_and_preserves_single_warehouse()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("InvoiceWarehouseGuard");
        var tenant = harness.TenantId;
        var buyer = new CustomerAccount { TenantId = tenant, Code = "QA-BUY", Name = "Synthetic buyer",
            Type = CounterpartyType.Customer, CurrencyCode = "TRY", IsActive = true };
        var a = new Warehouse { TenantId = tenant, Code = "QA-A", Name = "Synthetic invoice warehouse", IsActive = true };
        var b = new Warehouse { TenantId = tenant, Code = "QA-B", Name = "Synthetic other warehouse", IsActive = true };
        var first = new StockItem { TenantId = tenant, Code = "QA-FIRST", Name = "Synthetic first product", UnitCode = "EA", IsActive = true };
        var second = new StockItem { TenantId = tenant, Code = "QA-SECOND", Name = "Synthetic second product", UnitCode = "EA", IsActive = true };
        var service = new StockItem { TenantId = tenant, Code = "QA-SERVICE", Name = "Synthetic service", UnitCode = "EA",
            ItemKind = StockItemKind.Service, IsActive = true };
        var day = new DateOnly(2026, 12, 21);
        await using (var seed = harness.NewTenantDb())
        {
            seed.Tenants.Add(harness.Tenant);
            seed.CustomerAccounts.Add(buyer);
            seed.Warehouses.AddRange(a, b);
            seed.StockItems.AddRange(first, second, service);
            foreach (var warehouse in new[] { a, b })
            foreach (var item in new[] { first, second })
                seed.InventoryTransactions.Add(new InventoryTransaction {
                    TenantId = tenant, WarehouseId = warehouse.Id, StockItemId = item.Id, EntryDate = day.AddDays(-1),
                    Direction = InventoryDirection.Receipt, Quantity = 10m, UnitCostBase = 2m });
            await seed.SaveChangesAsync();
        }
        harness.StartApi();

        SalesQuoteLineWriteRequest Row(StockItem item, Guid? warehouse) =>
            new(item.Id, 2m, 8m, WarehouseId: warehouse);
        Task<HttpResponseMessage> PostAsync(Guid key, Guid header, params SalesQuoteLineWriteRequest[] lines) =>
            harness.Client.PostAsJsonAsync("/api/sales/invoices/",
                new StandaloneSalesInvoiceWriteRequest(key, buyer.Id, header, day, lines));

        var rejectedKey = Guid.NewGuid();
        using (var response = await PostAsync(rejectedKey, a.Id, Row(first, a.Id), Row(second, b.Id)))
        {
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            var warning = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("sales_invoice_not_posted", warning.GetProperty("code").GetString());
            Assert.Equal(2, warning.GetProperty("lineNumber").GetInt32());
            Assert.Contains("satırının deposu fatura deposundan farklı", warning.GetProperty("error").GetString());
        }
        // A directly posted goods invoice has always required an explicit header warehouse.
        // Do not infer or silently switch it even when every explicitly selected line uses B.
        using (var response = await PostAsync(Guid.NewGuid(), Guid.Empty, Row(first, b.Id), Row(second, b.Id)))
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using (var response = await PostAsync(Guid.NewGuid(), a.Id, Row(first, b.Id), Row(second, b.Id)))
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);

        await using (var verify = harness.NewTenantDb())
        {
            Assert.Equal(4, await verify.InventoryTransactions.CountAsync());
            Assert.Equal(40m, await verify.InventoryTransactions.SumAsync(x => x.Quantity));
            Assert.Equal(20m, await verify.InventoryTransactions.Where(x => x.WarehouseId == b.Id).SumAsync(x => x.Quantity));
            Assert.Empty(await verify.SalesInvoices.ToListAsync());
            Assert.Empty(await verify.SalesDeliveries.ToListAsync());
            Assert.Empty(await verify.CustomerLedgerEntries.ToListAsync());
            Assert.Empty(await verify.JournalEntries.ToListAsync());
            Assert.Empty(await verify.TenantDocumentNumberCounters.ToListAsync());
            Assert.False(await verify.TenantDocumentActivities.AnyAsync(x => x.RequestId == rejectedKey));
        }

        // The rejected idempotency key can be retried with corrected goods lines. Service B does not ship.
        using (var response = await PostAsync(rejectedKey, a.Id, Row(first, a.Id), Row(second, a.Id), Row(service, b.Id)))
            Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        using (var response = await PostAsync(Guid.NewGuid(), Guid.Empty, Row(service, b.Id)))
            Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        await using var posted = harness.NewTenantDb();
        Assert.Equal(2, await posted.SalesInvoices.CountAsync());
        Assert.Equal(2, await posted.CustomerLedgerEntries.CountAsync());
        Assert.Equal(a.Id, (await posted.SalesDeliveries.SingleAsync()).WarehouseId);
        var issues = await posted.InventoryTransactions.Where(x => x.Direction == InventoryDirection.Issue)
            .OrderBy(x => x.StockItemId).ToListAsync();
        Assert.Equal(2, issues.Count);
        Assert.Equal(new[] { first.Id, second.Id }.OrderBy(x => x), issues.Select(x => x.StockItemId).OrderBy(x => x));
        Assert.All(issues, movement => { Assert.Equal(a.Id, movement.WarehouseId); Assert.Equal(2m, movement.Quantity); });
        Assert.Equal(20m, await posted.InventoryTransactions.Where(x => x.WarehouseId == b.Id).SumAsync(x => x.Quantity));
    }
}
