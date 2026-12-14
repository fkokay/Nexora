using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class SalesDocumentListFilterTests
{
    [Fact]
    public async Task Sales_requests_filter_tenant_status_and_both_dates_before_paging()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var local = Customer(ErpOperationCatalogTests.TenantA, "QA-MÜŞTERİ");
            var foreign = Customer(ErpOperationCatalogTests.TenantB, "QA-DIŞ");
            db.CustomerAccounts.AddRange(local, foreign);
            foreach (var n in Enumerable.Range(1, 30))
                db.SalesRequests.Add(Request(local, $"QA-GÜNCEL-{n:D2}", new DateOnly(2026, 12, n), new DateOnly(2027, 1, 10), SalesRequestStatus.Open));
            var date = new DateOnly(2026, 10, 11);
            var need = new DateOnly(2026, 11, 8);
            db.SalesRequests.AddRange(
                Request(local, "QA-HEDEF", date, need, SalesRequestStatus.PartiallyQuoted),
                Request(local, "QA-TARİHSİZ", date, null, SalesRequestStatus.PartiallyQuoted),
                Request(local, "QA-İPTAL", date, need, SalesRequestStatus.Cancelled),
                Request(foreign, "QA-YABANCI", date, need, SalesRequestStatus.PartiallyQuoted));
            await db.SaveChangesAsync();
        }
        using var client = Client(factory);
        const string url = "/api/sales/requests/";
        var first = await client.GetFromJsonAsync<JsonElement>(url + "?page=1&pageSize=25");
        Assert.Equal(33, first.GetProperty("totalCount").GetInt32());
        Assert.DoesNotContain("QA-HEDEF", Codes(first));
        const string conditions = "q=QA&status=PartiallyQuoted&dateFrom=2026-10-11&dateTo=2026-10-11&neededByFrom=2026-11-08&neededByTo=2026-11-08";
        var narrowed = await client.GetFromJsonAsync<JsonElement>(url + "?" + conditions + "&pageSize=1");
        Assert.Equal(1, narrowed.GetProperty("totalCount").GetInt32());
        Assert.Equal(new[] { "QA-HEDEF" }, Codes(narrowed));
        var second = await client.GetFromJsonAsync<JsonElement>(url + "?" + conditions + "&page=2&pageSize=1");
        Assert.Equal(1, second.GetProperty("totalCount").GetInt32());
        Assert.Empty(Codes(second));
        using var badDate = await client.GetAsync(url + "?neededByFrom=2026-12-01&neededByTo=2026-11-30");
        Assert.Equal(HttpStatusCode.BadRequest, badDate.StatusCode);
        using var badStatus = await client.GetAsync(url + "?status=123");
        Assert.Equal(HttpStatusCode.BadRequest, badStatus.StatusCode);
    }

    [Fact]
    public async Task Sales_orders_filter_status_currency_and_both_dates_before_paging()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var local = Customer(ErpOperationCatalogTests.TenantA, "QA-MÜŞTERİ");
            var foreign = Customer(ErpOperationCatalogTests.TenantB, "QA-DIŞ");
            db.CustomerAccounts.AddRange(local, foreign);
            foreach (var n in Enumerable.Range(1, 30))
                db.SalesOrders.Add(Order(local, $"QA-GÜNCEL-{n:D2}", new DateOnly(2026, 12, n), new DateOnly(2027, 1, 10), SalesOrderStatus.Open, "EUR"));
            var date = new DateOnly(2026, 10, 11);
            var delivery = new DateOnly(2026, 11, 8);
            db.SalesOrders.AddRange(
                Order(local, "QA-HEDEF", date, delivery, SalesOrderStatus.Invoiced, "EUR"),
                Order(local, "QA-TRY", date, delivery, SalesOrderStatus.Invoiced, "TRY"),
                Order(local, "QA-TARİHSİZ", date, null, SalesOrderStatus.Invoiced, "EUR"),
                Order(local, "QA-TASLAK", date, delivery, SalesOrderStatus.Draft, "EUR"),
                Order(foreign, "QA-YABANCI", date, delivery, SalesOrderStatus.Invoiced, "EUR"));
            await db.SaveChangesAsync();
        }
        using var client = Client(factory);
        const string url = "/api/sales/orders/";
        var first = await client.GetFromJsonAsync<JsonElement>(url + "?pageSize=25");
        Assert.Equal(34, first.GetProperty("totalCount").GetInt32());
        Assert.DoesNotContain("QA-HEDEF", Codes(first));
        const string conditions = "q=QA&status=Invoiced&dateFrom=2026-10-11&dateTo=2026-10-11&deliveryFrom=2026-11-08&deliveryTo=2026-11-08&currencyCode=eu";
        var narrowed = await client.GetFromJsonAsync<JsonElement>(url + "?" + conditions + "&pageSize=1");
        Assert.Equal(1, narrowed.GetProperty("totalCount").GetInt32());
        Assert.Equal("EUR", narrowed.GetProperty("pageCurrencyCode").GetString());
        Assert.Equal(new[] { "QA-HEDEF" }, Codes(narrowed));
        using var badDate = await client.GetAsync(url + "?dateFrom=2026-12-01&dateTo=2026-11-30");
        Assert.Equal(HttpStatusCode.BadRequest, badDate.StatusCode);
        using var malformed = await client.GetAsync(url + "?deliveryFrom=31-99-26");
        Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
    }

    private static HttpClient Client(ErpOperationCatalogTests.ErpOperationApiFactory factory)
    {
        var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        return client;
    }

    private static string?[] Codes(JsonElement page) => page.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("code").GetString()).ToArray();

    private static CustomerAccount Customer(Guid tenant, string code) => new()
        { TenantId = tenant, Code = code, Name = code, Type = CounterpartyType.Customer, IsActive = true };

    private static SalesRequest Request(CustomerAccount customer, string code, DateOnly date, DateOnly? need, SalesRequestStatus status) => new()
        { TenantId = customer.TenantId, CustomerId = customer.Id, Customer = customer, Code = code, RequestDate = date, NeededByDate = need, Status = status };

    private static SalesOrder Order(CustomerAccount customer, string code, DateOnly date, DateOnly? delivery, SalesOrderStatus status, string currency) => new()
        { TenantId = customer.TenantId, CustomerId = customer.Id, Customer = customer, Code = code, OrderDate = date,
            RequestedDeliveryDate = delivery, Status = status, CurrencyCode = currency, GrandTotal = 100m };
}
