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

    [SqlServerAcceptanceFact]
    public async Task Purchase_service_lines_are_invoiced_without_goods_receipt()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("ServicePurchase");
        var tenantId = harness.TenantId;
        var supplier = new CustomerAccount { TenantId = tenantId, Code = "T-SRV", Name = "Synthetic supplier", Type = CounterpartyType.Supplier, CurrencyCode = "TRY", IsActive = true };
        var warehouse = new Warehouse { TenantId = tenantId, Code = "WH-SRV", Name = "Synthetic warehouse" };
        var goods = new StockItem { TenantId = tenantId, Code = "S-MAL", Name = "Synthetic goods", UnitCode = "EA" };
        var service = new StockItem { TenantId = tenantId, Code = "S-HZM", Name = "Synthetic service", UnitCode = "SAAT", ItemKind = StockItemKind.Service };
        await using (var seedDb = harness.NewTenantDb())
        {
            seedDb.Tenants.Add(harness.Tenant);
            seedDb.CustomerAccounts.Add(supplier);
            seedDb.Warehouses.Add(warehouse);
            seedDb.StockItems.AddRange(goods, service);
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
        async Task<Guid> OpenOrder(params object[] lines)
        {
            var id = (await Send("/api/purchasing/orders", new { code = "PO-" + Guid.NewGuid().ToString("N")[..8], supplierId = supplier.Id, orderDate = "2026-11-20", currencyCode = "TRY", lines },
                HttpStatusCode.Created)).GetProperty("id").GetGuid();
            // Yeni satınalma siparişi onay kuralı yoksa doğrudan açık oluşur.
            Assert.Equal(PurchaseOrderStatus.Open, await Status(id));
            return id;
        }
        async Task<PurchaseOrderStatus> Status(Guid orderId)
        {
            await using var db = harness.NewTenantDb();
            return (await db.PurchaseOrders.AsNoTracking().SingleAsync(x => x.Id == orderId)).Status;
        }
        async Task<string?[]> Creations(Guid orderId)
        {
            var document = await harness.Client.GetFromJsonAsync<JsonElement>($"/api/purchasing/orders/{orderId}/document");
            return document.GetProperty("allowedCreations").EnumerateArray().Select(x => x.GetString()).ToArray();
        }

        // Karma sipariş: hizmet mal kabulsüz faturalanır, mal ayrıca kabul edilir.
        var mixed = await OpenOrder(Line(goods.Id, 3m), Line(service.Id, 4m));
        Assert.Equal(["hizmetFaturasi"], await Creations(mixed));
        await Send($"/api/purchasing/orders/{mixed}/service-invoice", new { code = "" }, HttpStatusCode.BadRequest);
        var body = new { code = "HZM-1", invoiceDate = "2026-11-21" };
        var first = await Send($"/api/purchasing/orders/{mixed}/service-invoice", body, HttpStatusCode.Created);
        var firstId = first.GetProperty("id").GetGuid();
        Assert.Equal(48m, first.GetProperty("grandTotal").GetDecimal());
        Assert.Equal(firstId, (await Send($"/api/purchasing/orders/{mixed}/service-invoice", body, HttpStatusCode.OK)).GetProperty("id").GetGuid());
        await Send($"/api/purchasing/orders/{mixed}/service-invoice", new { code = "HZM-X", invoiceDate = "2026-11-21" }, HttpStatusCode.Conflict);
        Assert.Empty(await Creations(mixed));
        Assert.Equal(PurchaseOrderStatus.PartiallyReceived, await Status(mixed));
        await Send($"/api/purchasing/orders/{mixed}/receipts", new { requestId = Guid.NewGuid(), warehouseId = warehouse.Id, receiptDate = "2026-11-22",
            lines = new[] { new { orderLineNumber = 1, quantity = 3m } } }, HttpStatusCode.Created);
        Assert.Equal(PurchaseOrderStatus.Received, await Status(mixed));
        Guid receiptId;
        await using (var db = harness.NewTenantDb())
            receiptId = (await db.PurchaseReceipts.AsNoTracking().SingleAsync(x => x.TenantId == tenantId && x.PurchaseOrderId == mixed)).Id;
        await Send($"/api/purchasing/receipts/{receiptId}/void", null, HttpStatusCode.OK);
        Assert.Equal(PurchaseOrderStatus.PartiallyReceived, await Status(mixed));

        // İkinci mal kabulsüz fatura (filtreli benzersiz indeks NULL'ları saymaz); iptal siparişi açar.
        var serviceOnly = await OpenOrder(Line(service.Id, 2m));
        var second = (await Send($"/api/purchasing/orders/{serviceOnly}/service-invoice", new { code = "HZM-2", invoiceDate = "2026-11-21" },
            HttpStatusCode.Created)).GetProperty("id").GetGuid();
        Assert.Equal(PurchaseOrderStatus.Received, await Status(serviceOnly));

        // Okuma uçları mal kabulsüz faturayla çalışır; hizmet iade edilemez.
        var detail = await harness.Client.GetFromJsonAsync<JsonElement>($"/api/purchasing/invoices/{firstId}");
        Assert.Equal(JsonValueKind.Null, detail.GetProperty("receiptCode").ValueKind);
        var list = await harness.Client.GetStringAsync("/api/purchasing/invoices?q=HZM");
        Assert.Contains("HZM-1", list);
        Assert.Contains("HZM-2", list);
        await harness.Client.GetFromJsonAsync<JsonElement>($"/api/purchasing/orders/{mixed}");
        await harness.Client.GetFromJsonAsync<JsonElement>("/api/purchasing/orders");
        await Send($"/api/purchasing/invoices/{firstId}/returns", new { requestId = Guid.NewGuid(), warehouseId = warehouse.Id, returnDate = "2026-11-23",
            lines = new[] { new { purchaseInvoiceLineId = detail.GetProperty("lines")[0].GetProperty("id").GetGuid(), quantity = 1m } } }, HttpStatusCode.Conflict);

        // Mal kabulü olmayan satır içeren yeni SQL çevirileri: raporlar ve defter aktarımı.
        foreach (var source in new[] { "purchaseInvoices", "purchaseOrderFulfillment" })
        {
            var invoices = source == "purchaseInvoices";
            await Send("/api/reports/run", new { source, columns = invoices ? new[] { "code", "receiptCode" } : new[] { "orderCode", "receivedQuantity", "outstandingQuantity" },
                filters = Array.Empty<object>(), sortBy = invoices ? "receiptCode" : "receivedQuantity", descending = false }, HttpStatusCode.OK);
        }
        await Send("/api/reports/run", new { source = "purchaseInvoices", columns = new[] { "code", "receiptCode" },
            filters = new[] { new { field = "receiptCode", @operator = "contains", value = "MK" } }, descending = false }, HttpStatusCode.OK);
        await harness.Client.GetFromJsonAsync<JsonElement>("/api/finance/general-ledger/sources");
        await Send("/api/finance/general-ledger/transfer/preview", new { sourceType = "PurchaseInvoice", sourceId = firstId }, HttpStatusCode.OK);

        await Send($"/api/purchasing/invoices/{second}/void", null, HttpStatusCode.OK);
        // İptal edilen numara, mal faturasındaki gibi yeniden kullanılamaz.
        await Send($"/api/purchasing/orders/{serviceOnly}/service-invoice", new { code = "HZM-2", invoiceDate = "2026-11-21" }, HttpStatusCode.Conflict);
        Assert.Equal(PurchaseOrderStatus.Open, await Status(serviceOnly));
        Assert.Equal(["hizmetFaturasi"], await Creations(serviceOnly));
        await using (var db = harness.NewTenantDb())
        {
            Assert.False(await db.InventoryTransactions.AnyAsync(x => x.TenantId == tenantId && x.StockItemId == service.Id));
            Assert.Equal(3, await db.CustomerLedgerEntries.CountAsync(x => x.TenantId == tenantId));
        }
    }
}
