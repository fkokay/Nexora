using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

/// <summary>
/// Hizmet satırları SQL Server üzerinde: bağımsız satış faturası irsaliyesiz/stok hareketsiz kesilir; siparişten hizmet faturası
/// sipariş durumunu tamamlar. Tek kullanımlık SQL Server yoksa atlanır.
/// </summary>
[Collection("SQL Server acceptance")]
public sealed class ServiceInvoiceSqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Service_lines_are_invoiced_without_delivery_or_stock_movement()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("ServiceInvoice");
        var tenantId = harness.TenantId;
        var customer = new CustomerAccount { TenantId = tenantId, Code = "C-SRV", Name = "Synthetic customer", Type = CounterpartyType.Customer, CurrencyCode = "TRY", IsActive = true };
        var warehouse = new Warehouse { TenantId = tenantId, Code = "WH-SRV", Name = "Synthetic warehouse" };
        var goods = new StockItem { TenantId = tenantId, Code = "S-MAL", Name = "Synthetic goods", UnitCode = "EA" };
        var service = new StockItem { TenantId = tenantId, Code = "S-HZM", Name = "Synthetic service", UnitCode = "SAAT", ItemKind = StockItemKind.Service };
        await using (var seedDb = harness.NewTenantDb())
        {
            seedDb.Tenants.Add(harness.Tenant);
            seedDb.CustomerAccounts.Add(customer);
            seedDb.Warehouses.Add(warehouse);
            seedDb.StockItems.AddRange(goods, service);
            seedDb.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenantId, Warehouse = warehouse, StockItem = goods, EntryDate = new DateOnly(2026, 11, 1),
                Direction = InventoryDirection.Receipt, Quantity = 100m, UnitCostBase = 1m, Description = "Synthetic opening stock" });
            await seedDb.SaveChangesAsync();
        }
        harness.StartApi();

        async Task<JsonElement> Send(string url, object? body, HttpStatusCode expected)
        {
            using var response = await harness.Client.PostAsJsonAsync(url, body ?? new { });
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == expected, $"{url} {response.StatusCode}: {text}");
            return text.Length == 0 ? default : JsonDocument.Parse(text).RootElement.Clone();
        }
        object Line(Guid itemId, decimal quantity) => new { stockItemId = itemId, quantity, unitPrice = 10m, vatPercent = 20m };

        // Yalnız hizmet: irsaliye ve hareket yok; aynı requestId aynı faturayı döndürür.
        var request = new { requestId = Guid.NewGuid(), customerId = customer.Id, warehouseId = warehouse.Id, invoiceDate = "2026-11-20", lines = new[] { Line(service.Id, 2m) } };
        var serviceOnly = await Send("/api/sales/invoices", request, HttpStatusCode.Created);
        var replay = await Send("/api/sales/invoices", request, HttpStatusCode.OK);
        Assert.Equal(serviceOnly.GetProperty("id").GetGuid(), replay.GetProperty("id").GetGuid());

        // Depo yalnız mal satırı için zorunludur.
        var noWarehouse = new { requestId = Guid.NewGuid(), customerId = customer.Id, invoiceDate = "2026-11-20", lines = new[] { Line(service.Id, 1m) } };
        var withoutWarehouse = await Send("/api/sales/invoices", noWarehouse, HttpStatusCode.Created);
        Assert.Equal(withoutWarehouse.GetProperty("id").GetGuid(), (await Send("/api/sales/invoices", noWarehouse, HttpStatusCode.OK)).GetProperty("id").GetGuid());
        await Send("/api/sales/invoices", new { requestId = Guid.NewGuid(), customerId = customer.Id, invoiceDate = "2026-11-20",
            lines = new[] { Line(goods.Id, 1m) } }, HttpStatusCode.BadRequest);

        // Karma: irsaliye yalnız mal satırını taşır.
        var mixed = await Send("/api/sales/invoices", new { requestId = Guid.NewGuid(), customerId = customer.Id, warehouseId = warehouse.Id, invoiceDate = "2026-11-20",
            lines = new[] { Line(goods.Id, 3m), Line(service.Id, 1m) } }, HttpStatusCode.Created);
        var mixedId = mixed.GetProperty("id").GetGuid();
        await using (var db = harness.NewTenantDb())
        {
            Assert.Equal(1, await db.SalesDeliveries.CountAsync(x => x.TenantId == tenantId));
            Assert.Equal(1, await db.SalesDeliveryLines.CountAsync(x => x.TenantId == tenantId));
            Assert.False(await db.InventoryTransactions.AnyAsync(x => x.TenantId == tenantId && x.StockItemId == service.Id));
            Assert.Equal(2, await db.SalesInvoiceLines.CountAsync(x => x.TenantId == tenantId && x.InvoiceId == mixedId));
            Assert.Equal(3, await db.CustomerLedgerEntries.CountAsync(x => x.TenantId == tenantId));
        }

        // Sipariş: mal sevk edilir, hizmet siparişten faturalanır; ikinci istek reddedilir.
        var order = (await Send("/api/sales/orders", new { code = "", customerId = customer.Id, orderDate = "2026-11-20", currencyCode = "TRY",
            lines = new[] { Line(service.Id, 4m) } }, HttpStatusCode.Created)).GetProperty("id").GetGuid();
        async Task<string?[]> Creations()
        {
            var document = await harness.Client.GetFromJsonAsync<JsonElement>($"/api/sales/orders/{order}/document");
            return document.GetProperty("allowedCreations").EnumerateArray().Select(x => x.GetString()).ToArray();
        }
        await Send($"/api/sales/orders/{order}/service-invoice", null, HttpStatusCode.Conflict);
        await Send($"/api/sales/orders/{order}/approve", new { requestId = Guid.NewGuid() }, HttpStatusCode.OK);
        Assert.Equal(["hizmetFaturasi"], await Creations());
        var fromOrder = await Send($"/api/sales/orders/{order}/service-invoice", new { invoiceDate = "2026-11-21" }, HttpStatusCode.Created);
        Assert.Empty(await Creations());
        Assert.Equal(48m, fromOrder.GetProperty("grandTotal").GetDecimal());
        await using (var db = harness.NewTenantDb())
            Assert.Equal(SalesOrderStatus.Invoiced, (await db.SalesOrders.AsNoTracking().SingleAsync(x => x.Id == order)).Status);
        await Send($"/api/sales/orders/{order}/service-invoice", null, HttpStatusCode.Conflict);

        // İptal: sipariş onaylıya döner.
        await Send($"/api/sales/invoices/{fromOrder.GetProperty("id").GetGuid()}/void", null, HttpStatusCode.OK);
        await using (var db = harness.NewTenantDb())
            Assert.Equal(SalesOrderStatus.Open, (await db.SalesOrders.AsNoTracking().SingleAsync(x => x.Id == order)).Status);
    }
}
