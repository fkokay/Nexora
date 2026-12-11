using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class PurchaseOrderNumberSqlAcceptanceTests
{
    private const string Orders = "/api/purchasing/orders/";
    private const string Templates = "/api/document-number-templates/";

    [SqlServerAcceptanceFact]
    public async Task Blank_orders_use_the_same_tenant_series_across_suppliers_and_skip_existing_manual_codes()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("PoCodeConcurrent");
        var (supplierA, supplierB, item) = await SeedAsync(harness);
        harness.StartApi();

        var manual = await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplierA, item, "  SA-2026-0001  "), HttpStatusCode.Created);
        Assert.Equal("SA-2026-0001", Code(manual));
        await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplierB, item, Code(manual)), HttpStatusCode.Conflict);
        await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplierA, item, "", quantity: 0), HttpStatusCode.BadRequest);
        await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(Guid.NewGuid(), item, ""), HttpStatusCode.NotFound);
        await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplierA, item, new string('A', 41)), HttpStatusCode.BadRequest);
        await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplierA, item, "", date: "0001-01-01"), HttpStatusCode.BadRequest);
        await using (var before = harness.NewTenantDb())
        {
            Assert.Empty(await before.TenantDocumentNumberCounters.ToListAsync());
            Assert.Equal("SA-2026-0001", (await before.PurchaseOrders.SingleAsync()).Code);
            Assert.Equal(1, await before.PurchaseOrderLines.CountAsync());
            Assert.Equal(1, await before.AuditEvents.CountAsync(x => x.Action == "purchase-order.created"));
        }

        // Release all requests together, with two suppliers sharing the same company counter.
        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        async Task<JsonElement> Automatic(Guid supplier, string? inputCode, bool omitCode = false)
        {
            await gate.Task;
            var body = Order(supplier, item, inputCode);
            if (omitCode) body.Remove("code");
            return await SendAsync(harness.Client, HttpMethod.Post, Orders, body, HttpStatusCode.Created);
        }
        var tasks = new[] { Automatic(supplierA, ""), Automatic(supplierB, "   "), Automatic(supplierA, null), Automatic(supplierB, null, omitCode: true) };
        gate.SetResult();
        var results = await Task.WhenAll(tasks);
        Assert.Equal(new[] { "SA-2026-0002", "SA-2026-0003", "SA-2026-0004", "SA-2026-0005" }, results.Select(Code).Order());
        Assert.Equal(supplierA, results[0].GetProperty("supplierId").GetGuid());
        Assert.Equal(supplierB, results[1].GetProperty("supplierId").GetGuid());
        Assert.Equal(240m, results[1].GetProperty("grandTotal").GetDecimal());
        var detail = await SendAsync(harness.Client, HttpMethod.Get, Orders + results[1].GetProperty("id").GetGuid(), null, HttpStatusCode.OK);
        Assert.Equal(Code(results[1]), Code(detail));

        var nextYear = await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplierA, item, "", date: "2027-01-02"), HttpStatusCode.Created);
        Assert.Equal("SA-2027-0001", Code(nextYear));
        await using var after = harness.NewTenantDb();
        Assert.Equal(6, await after.PurchaseOrders.CountAsync());
        Assert.Equal("SA-2026-0001", (await after.PurchaseOrders.FindAsync(manual.GetProperty("id").GetGuid()))!.Code);
        Assert.Equal(6, await after.PurchaseOrderLines.CountAsync());
        Assert.Equal(6, await after.AuditEvents.CountAsync(x => x.Action == "purchase-order.created"));
        var counters = await after.TenantDocumentNumberCounters.OrderBy(x => x.PeriodKey).ToListAsync();
        Assert.Equal(new[] { ("2026", 5L), ("2027", 1L) }, counters.Select(x => (x.PeriodKey, x.LastValue)));
        Assert.All(counters, x => Assert.Equal((harness.TenantId, "PurchaseOrder", ""), (x.TenantId, x.DocumentType, x.ScenarioKey)));
    }

    [SqlServerAcceptanceFact]
    public async Task Purchase_order_templates_respect_company_settings_and_reject_broken_series_without_writes()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("PoCodeTemplate");
        var (supplier, _, item) = await SeedAsync(harness);
        harness.StartApi();

        var templates = await SendAsync(harness.Client, HttpMethod.Get, Templates, null, HttpStatusCode.OK);
        var purchaseOrderTemplate = templates.EnumerateArray().Single(x => x.GetProperty("documentType").GetString() == "PurchaseOrder");
        Assert.Equal("SA-{YYYY}-{SEQ:4}", purchaseOrderTemplate.GetProperty("pattern").GetString());
        Assert.True(purchaseOrderTemplate.GetProperty("resetsYearly").GetBoolean());
        await SendAsync(harness.Client, HttpMethod.Post, Templates + "PurchaseOrder/next", null, HttpStatusCode.NotFound);

        object Template(string pattern) => new { documentType = "PurchaseOrder", pattern, resetsYearly = false };
        await SendAsync(harness.Client, HttpMethod.Put, Templates, Template(new string('A', 40) + "{SEQ:2}"), HttpStatusCode.BadRequest);
        await SendAsync(harness.Client, HttpMethod.Put, Templates, Template("MAG-{YY}-{SEQ:3}"), HttpStatusCode.OK);
        var first = await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplier, item, ""), HttpStatusCode.Created);
        Assert.Equal("MAG-26-001", Code(first));

        // A previously persisted malformed pattern (including one that exceeds the stored code length)
        // cannot create a partial order or advance the current counter.
        foreach (var broken in new[] { "NO-SEQUENCE", new string('X', 40) + "{SEQ:2}" })
        {
            await using (var mutate = harness.NewTenantDb())
            {
                var row = await mutate.TenantDocumentNumberTemplates.SingleAsync();
                row.Pattern = broken;
                await mutate.SaveChangesAsync();
            }
            var response = await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplier, item, ""), HttpStatusCode.Conflict);
            Assert.Equal("purchase_order.number_series_unavailable", Code(response));
            await using var verify = harness.NewTenantDb();
            Assert.Equal(1, await verify.PurchaseOrders.CountAsync());
            Assert.Equal(1, await verify.PurchaseOrderLines.CountAsync());
            Assert.Equal(1, await verify.AuditEvents.CountAsync(x => x.Action == "purchase-order.created"));
            Assert.Equal(1, (await verify.TenantDocumentNumberCounters.SingleAsync()).LastValue);
        }
        var manual = await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplier, item, "FIRMA-02"), HttpStatusCode.Created);
        Assert.Equal("FIRMA-02", Code(manual));
        await SendAsync(harness.Client, HttpMethod.Put, Templates, Template("MAG-{YY}-{SEQ:3}"), HttpStatusCode.OK);
        var next = await SendAsync(harness.Client, HttpMethod.Post, Orders, Order(supplier, item, "", date: "2027-01-02"), HttpStatusCode.Created);
        Assert.Equal("MAG-27-002", Code(next));
        await using var after = harness.NewTenantDb();
        var counter = await after.TenantDocumentNumberCounters.SingleAsync();
        Assert.Equal(("GLOBAL", 2L), (counter.PeriodKey, counter.LastValue));
        Assert.Equal(3, await after.PurchaseOrders.CountAsync());
    }

    private static string Code(JsonElement value) => value.GetProperty("code").GetString()!;

    private static Dictionary<string, object?> Order(Guid supplierId, Guid itemId, string? code, decimal quantity = 2m, string date = "2026-12-03") =>
        new()
        {
            ["code"] = code, ["supplierId"] = supplierId, ["orderDate"] = date, ["currencyCode"] = "TRY",
            ["lines"] = new[] { new { stockItemId = itemId, quantity, unitCode = "EA", unitPrice = 100m, vatPercent = 20m } }
        };

    private static async Task<(Guid SupplierA, Guid SupplierB, Guid Item)> SeedAsync(FiscalCloseRouteSqlAcceptanceHarness harness)
    {
        var tenantId = harness.TenantId;
        var a = new CustomerAccount { TenantId = tenantId, Code = "QA-SUP-A", Name = "Synthetic supplier A", Type = CounterpartyType.Supplier, CurrencyCode = "TRY", IsActive = true };
        var b = new CustomerAccount { TenantId = tenantId, Code = "QA-SUP-B", Name = "Synthetic supplier B", Type = CounterpartyType.Supplier, CurrencyCode = "TRY", IsActive = true };
        var item = new StockItem { TenantId = tenantId, Code = "QA-ITEM", Name = "Synthetic fitting", UnitCode = "EA", IsActive = true };
        await using var db = harness.NewTenantDb();
        db.Tenants.Add(harness.Tenant);
        db.CustomerAccounts.AddRange(a, b);
        db.StockItems.Add(item);
        await db.SaveChangesAsync();
        return (a.Id, b.Id, item.Id);
    }

    private static async Task<JsonElement> SendAsync(HttpClient client, HttpMethod method, string url, object? body, HttpStatusCode expected)
    {
        using var request = new HttpRequestMessage(method, url) { Content = body is null ? null : JsonContent.Create(body) };
        using var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"{url}: expected {expected}; got {response.StatusCode}: {text}");
        if (text.Length == 0) return default;
        using var parsed = JsonDocument.Parse(text);
        return parsed.RootElement.Clone();
    }
}
