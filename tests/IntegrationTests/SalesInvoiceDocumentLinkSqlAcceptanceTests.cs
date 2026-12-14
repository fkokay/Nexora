using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Xunit;

namespace AIERP.Api.IntegrationTests;

[Collection("SQL Server acceptance")]
public sealed class SalesInvoiceDocumentLinkSqlAcceptanceTests
{
    [SqlServerAcceptanceFact]
    public async Task Invoice_page_links_point_to_the_exact_documents_visible_to_the_current_user()
    {
        await using var harness = await FiscalCloseRouteSqlAcceptanceHarness.CreateAsync("InvoiceLinks");
        var tenantId = harness.TenantId;
        var reader = new AppUser { Email = $"invoice-links-{harness.Suffix}@example.invalid", DisplayName = "Synthetic reader", PasswordHash = "test", IsActive = true };
        var current = new CustomerAccount { TenantId = tenantId, Type = CounterpartyType.Customer, Code = "C-LINK", Name = "Atlas Makine", CurrencyCode = "TRY", IsActive = true };
        var warehouse = new Warehouse { TenantId = tenantId, Code = "WH-LINK", Name = "Synthetic warehouse" };
        var order = new SalesOrder { TenantId = tenantId, Customer = current, Code = "SIP-LINK-1", OrderDate = new DateOnly(2026, 11, 1) };
        SalesDelivery Dispatch(string code, int day, SalesDeliveryStatus status) => new()
        {
            TenantId = tenantId, RequestId = Guid.NewGuid(), Order = order, Warehouse = warehouse,
            Code = code, DeliveryDate = new DateOnly(2026, 11, day), Status = status
        };
        var direct = Dispatch("IRS-LINK-1", 5, SalesDeliveryStatus.Posted);
        var deleted = Dispatch("IRS-LINK-REMOVED", 9, SalesDeliveryStatus.Deleted);
        var standalone = new StandaloneSalesDelivery
        {
            TenantId = tenantId, RequestId = Guid.NewGuid(), Customer = current, Warehouse = warehouse, Code = "IRS-LINK-STANDALONE",
            DeliveryDate = new DateOnly(2026, 11, 15), Status = StandaloneInventoryDocumentStatus.Posted
        };
        SalesInvoice Invoice(int day, SalesDelivery? delivery = null, StandaloneSalesDelivery? standaloneDelivery = null) => new()
        {
            TenantId = tenantId, Customer = current, Order = delivery is null ? null : order,
            Delivery = delivery, StandaloneDeliveryId = standaloneDelivery?.Id, Code = $"F-LINK-{day:00}",
            InvoiceDate = new DateOnly(2026, 11, day), CurrencyCode = "TRY", GrandTotal = 120m,
        };
        await using (var db = harness.NewTenantDb())
        {
            db.Tenants.Add(harness.Tenant);
            db.CustomerAccounts.Add(current);
            db.Warehouses.Add(warehouse);
            db.SalesOrders.Add(order);
            db.SalesDeliveries.AddRange(direct, deleted);
            db.StandaloneSalesDeliveries.Add(standalone);
            db.SalesInvoices.AddRange(Invoice(5, direct), Invoice(9, deleted), Invoice(15, standaloneDelivery: standalone), Invoice(20));
            await db.SaveChangesAsync();
        }
        await using (var platform = harness.NewPlatformDb())
        {
            platform.Users.Add(reader);
            platform.TenantMemberships.Add(new TenantMembership { TenantId = tenantId, User = reader, Role = "TenantUser" });
            TenantPermissionRule Allow(string code, string? attribute = null, string? value = null) => new()
            {
                TenantId = tenantId, SubjectType = TenantPermissionSubjectType.User, SubjectUserId = reader.Id, PermissionCode = code,
                ResourceType = PlatformPermissionCatalog.Definitions.Single(x => x.Code == code).ResourceType,
                Effect = TenantPermissionEffect.Allow, IsActive = true, AttributeName = attribute, AttributeValue = value,
                AttributeOperator = attribute is null ? null : TenantPermissionConditionOperator.Equals
            };
            platform.TenantPermissionRules.AddRange(
                Allow("erp.sales-invoices.read"),
                Allow("erp.sales-deliveries.read", "resource.customerId", current.Id.ToString("D")));
            await platform.SaveChangesAsync();
        }
        harness.StartApi();
        using var restricted = harness.ClientFor(reader.Id);
        restricted.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");

        async Task<JsonElement> List(HttpClient client, string query)
        {
            using var response = await client.GetAsync("/api/sales/invoices/?" + query);
            Assert.True(response.StatusCode == HttpStatusCode.OK, $"{response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
            return await response.Content.ReadFromJsonAsync<JsonElement>();
        }
        static JsonElement Row(JsonElement page) => Assert.Single(page.GetProperty("items").EnumerateArray());
        static Guid? DocumentId(JsonElement row, string property) =>
            row.GetProperty(property).ValueKind == JsonValueKind.Null ? null : row.GetProperty(property).GetGuid();
        static async Task Status(HttpClient client, string route, HttpStatusCode expected)
        {
            using var response = await client.GetAsync(route);
            Assert.True(response.StatusCode == expected, $"{route} -> {response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
        }
        var all = await List(harness.Client, "pageSize=1");
        Assert.Equal(4, all.GetProperty("totalCount").GetInt32());
        Assert.Equal("F-LINK-20", Row(all).GetProperty("code").GetString());
        Assert.Null(DocumentId(Row(all), "deliveryDocumentId"));
        Assert.Null(DocumentId(Row(all), "orderDocumentId"));

        var deliveries = await List(harness.Client, "hasDelivery=true&page=3&pageSize=1");
        Assert.Equal(3, deliveries.GetProperty("totalCount").GetInt32());
        var linked = Row(deliveries);
        Assert.Equal("F-LINK-05", linked.GetProperty("code").GetString());
        Assert.Equal(direct.Id, DocumentId(linked, "deliveryDocumentId"));
        Assert.Equal(order.Id, DocumentId(linked, "orderDocumentId"));
        var standaloneLink = Row(await List(harness.Client, "q=IRS-LINK-STANDALONE&pageSize=1"));
        Assert.Equal(standalone.Id, DocumentId(standaloneLink, "deliveryDocumentId"));
        Assert.Null(DocumentId(standaloneLink, "orderDocumentId"));
        var deletedLink = Row(await List(harness.Client, "q=F-LINK-09&pageSize=1"));
        Assert.Equal(deleted.Code, deletedLink.GetProperty("deliveryCode").GetString());
        Assert.Null(DocumentId(deletedLink, "deliveryDocumentId"));

        var orderRoute = $"/api/sales/orders/{order.Id:D}/document";
        var deliveryRoute = $"/api/sales/deliveries/{direct.Id:D}/document";
        var standaloneRoute = $"/api/sales/deliveries/{standalone.Id:D}/document";
        await Status(harness.Client, orderRoute, HttpStatusCode.OK);
        await Status(harness.Client, deliveryRoute, HttpStatusCode.OK);
        await Status(harness.Client, standaloneRoute, HttpStatusCode.OK);

        var notAccessible = Row(await List(restricted, "q=F-LINK-05&pageSize=1"));
        Assert.Equal(direct.Code, notAccessible.GetProperty("deliveryCode").GetString());
        Assert.Equal(order.Code, notAccessible.GetProperty("orderCode").GetString());
        Assert.Null(DocumentId(notAccessible, "deliveryDocumentId"));
        Assert.Null(DocumentId(notAccessible, "orderDocumentId"));
        Assert.Equal(standalone.Id, DocumentId(Row(await List(restricted, "q=F-LINK-15&pageSize=1")), "deliveryDocumentId"));
        await Status(restricted, orderRoute, HttpStatusCode.Forbidden);
        await Status(restricted, deliveryRoute, HttpStatusCode.Forbidden);
        await Status(restricted, standaloneRoute, HttpStatusCode.OK);
    }
}
