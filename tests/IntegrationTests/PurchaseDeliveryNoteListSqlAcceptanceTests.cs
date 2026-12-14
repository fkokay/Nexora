using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

/// <summary>Real tenant-routed API queries and pagination on disposable SQL Server databases.</summary>
[Collection("SQL Server acceptance")]
public sealed class PurchaseDeliveryNoteListSqlAcceptanceTests
{
    private const string Route = "/api/purchasing/delivery-notes/";

    [SqlServerAcceptanceFact]
    public async Task Supplier_date_and_receipt_filters_translate_before_count_and_pagination()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("PurchaseDeliveryList");
        var tenantId = harness.TenantId;
        var warehouse = new Warehouse { TenantId = tenantId, Code = "QA-PDN-WH", Name = "Synthetic warehouse" };
        var orderDate = new DateOnly(2026, 11, 1);
        var created = new DateTimeOffset(2026, 11, 1, 8, 0, 0, TimeSpan.Zero);

        CustomerAccount Supplier(string code, string name) => new()
        {
            TenantId = tenantId, Code = code, Name = name, Type = CounterpartyType.Supplier, CurrencyCode = "TRY", IsActive = true
        };
        PurchaseOrder Order(string code, CustomerAccount supplier) => new()
        {
            TenantId = tenantId, Supplier = supplier, Code = code, OrderDate = orderDate
        };
        PurchaseReceipt Receipt(string code, int day, PurchaseOrder order) => new()
        {
            TenantId = tenantId, PurchaseOrder = order, Warehouse = warehouse,
            RequestId = Guid.NewGuid(), Code = code, ReceiptDate = new DateOnly(2026, 11, day)
        };
        PurchaseDeliveryNote Note(string code, int day, PurchaseOrder order, PurchaseReceipt? receipt = null) => new()
        {
            TenantId = tenantId, PurchaseOrder = order, PurchaseReceipt = receipt, DocumentNumber = code,
            DocumentDate = new DateOnly(2026, 11, day), CreatedAt = created.AddDays(day)
        };

        var supplierA = Supplier("QA-320.01.046", "\u0130leri Pompa");
        var supplierB = Supplier("QA-320.01.047", "I\u015f\u0131k Metal");
        var orderA = Order("QA-PDN-PO1", supplierA);
        var orderB = Order("QA-PDN-PO2", supplierB);
        var fromReceipt = Receipt("QA-PDN-MK10", 10, orderA);
        var toReceipt = Receipt("QA-PDN-MK13", 13, orderA);
        var lowerBound = Note("QA-PDN-10", 10, orderA, fromReceipt);
        var upperBound = Note("QA-PDN-13", 13, orderA, toReceipt);
        lowerBound.Lines.Add(new PurchaseDeliveryNoteLine
        {
            TenantId = tenantId, PurchaseOrderId = orderA.Id, OrderLineNumber = 1, Quantity = 2m, UnitCode = "EA", UnitPrice = 12.50m
        });

        string collation;
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.CustomerAccounts.AddRange(supplierA, supplierB);
            db.Warehouses.Add(warehouse);
            db.PurchaseOrders.AddRange(orderA, orderB);
            db.PurchaseReceipts.AddRange(fromReceipt, toReceipt);
            db.PurchaseDeliveryNotes.AddRange(lowerBound, upperBound, Note("QA-PDN-09", 9, orderA),
                Note("QA-PDN-11", 11, orderA), Note("QA-PDN-12", 12, orderB), Note("QA-PDN-15", 15, orderB));
            await db.SaveChangesAsync();
            await db.Database.OpenConnectionAsync();
            await using var command = db.Database.GetDbConnection().CreateCommand();
            command.CommandText = "SELECT CAST(DATABASEPROPERTYEX(DB_NAME(), 'Collation') AS nvarchar(128))";
            collation = Assert.IsType<string>(await command.ExecuteScalarAsync());
        }
        harness.StartApi();

        async Task<JsonElement> ListAsync(string query)
        {
            using var result = await harness.Client.GetAsync(Route + "?" + query);
            Assert.True(result.StatusCode == HttpStatusCode.OK, $"{result.StatusCode}: {await result.Content.ReadAsStringAsync()}");
            return await result.Content.ReadFromJsonAsync<JsonElement>();
        }

        static string[] Numbers(JsonElement result) => result.GetProperty("items").EnumerateArray()
            .Select(x => x.GetProperty("documentNumber").GetString()!).ToArray();
        static int Total(JsonElement result) => result.GetProperty("totalCount").GetInt32();
        const string range = "&dateFrom=2026-11-10&dateTo=2026-11-13";

        var unfiltered = await ListAsync("pageSize=1");
        Assert.Equal(6, Total(unfiltered));
        Assert.Equal(["QA-PDN-15"], Numbers(unfiltered));
        var codeFilter = "&supplier=" + Uri.EscapeDataString(" 320.01.046 ");
        var linkedParameters = "q=QA-PDN" + range + codeFilter + "&hasReceipt=true";
        var linkedFirst = await ListAsync(linkedParameters + "&page=1&pageSize=1");
        var linkedSecond = await ListAsync(linkedParameters + "&page=2&pageSize=1");
        var fullLinked = await ListAsync(linkedParameters + "&page=1&pageSize=100");
        Assert.Equal(2, Total(linkedFirst));
        Assert.Equal(2, Total(linkedSecond));
        Assert.Equal(2, Total(fullLinked));
        Assert.Equal(["QA-PDN-13"], Numbers(linkedFirst));
        Assert.Equal(["QA-PDN-10"], Numbers(linkedSecond));
        Assert.Equal(Numbers(linkedFirst).Concat(Numbers(linkedSecond)).ToArray(), Numbers(fullLinked));
        var detail = linkedSecond.GetProperty("items")[0];
        Assert.Equal("QA-PDN-MK10", detail.GetProperty("purchaseReceiptCode").GetString());
        Assert.Equal(1, detail.GetProperty("lineCount").GetInt32());
        Assert.Equal(25m, detail.GetProperty("pricedNetTotal").GetDecimal());

        // SQL Server uses the tenant collation, not invariant uppercasing; localized cases
        // are asserted when this suite runs against a Turkish case-insensitive SQL instance.
        var turkish = collation.StartsWith("Turkish_", StringComparison.OrdinalIgnoreCase)
            && collation.Contains("_CI_", StringComparison.OrdinalIgnoreCase);
        var nameA = turkish ? "iLER\u0130" : "\u0130leri";
        var nameB = turkish ? "\u0131\u015f\u0131K" : "I\u015f\u0131k";
        Assert.Equal(["QA-PDN-11"], Numbers(await ListAsync("supplier=" + Uri.EscapeDataString(nameA) + range + "&hasReceipt=false")));
        Assert.Equal(["QA-PDN-12"], Numbers(await ListAsync("supplier=" + Uri.EscapeDataString(nameB) + range + "&hasReceipt=false")));
        Assert.Equal(0, Total(await ListAsync("pageSize=1&supplier=NO-SUCH-SUPPLIER" + range)));
        using var reversed = await harness.Client.GetAsync(Route + "?dateFrom=2026-11-13&dateTo=2026-11-10");
        Assert.Equal(HttpStatusCode.BadRequest, reversed.StatusCode);
    }
}
