using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Api.IntegrationTests;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

/// <summary>Tanım listeleri: ilk okumada başlangıç satırları ve kayıtlarda kullanılan değerler eklenir; kullanılan tanım silinemez; yazma yalnız firma yöneticisinde.</summary>
public class DefinitionListsTests
{
    private static async Task<JsonElement[]> ListAsync(HttpClient client, string route) => await client.GetFromJsonAsync<JsonElement[]>(route) ?? [];
    private static JsonElement Single(JsonElement[] rows, string code) => Assert.Single(rows, x => x.GetProperty("code").GetString() == code);

    [Fact]
    public async Task First_read_lists_starting_and_used_values_and_used_definitions_cannot_be_deleted()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();

        var stockRead = PlatformPermissionCatalog.Definitions.Single(x => x.ResourceType == "erp.stock-items" && x.Code.EndsWith(".read", StringComparison.Ordinal));
        await ErpOperationCatalogTests.SeedAsync(factory, db => db.TenantPermissionRules.Add(new TenantPermissionRule
        {
            TenantId = ErpOperationCatalogTests.TenantA, SubjectType = TenantPermissionSubjectType.Role, SubjectRole = "TenantUser",
            PermissionCode = stockRead.Code, ResourceType = stockRead.ResourceType, Effect = TenantPermissionEffect.Allow, IsActive = true
        }));
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.StockItems.Add(new StockItem { TenantId = ErpOperationCatalogTests.TenantA, Code = "STK-1", Name = "Ürün", UnitCode = "KUTU", PurchaseVatPercent = 8m, SalesVatPercent = 17.125m });
            await db.SaveChangesAsync();
        }

        var units = await ListAsync(client, "/api/stock/units");
        Assert.Equal(["EA", "KG", "KUTU", "LT", "M"], units.Select(x => x.GetProperty("code").GetString()!).ToArray());
        var used = Single(units, "KUTU");
        Assert.Equal(1, used.GetProperty("usageCount").GetInt32());
        Assert.Equal(units.Length, (await ListAsync(client, "/api/stock/units")).Length);
        Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync($"/api/stock/units/{used.GetProperty("id").GetGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PutAsJsonAsync($"/api/stock/units/{used.GetProperty("id").GetGuid()}",
            new { code = "BASKA", name = "Kutu", decimalPlaces = 0 })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/stock/units/{Single(units, "KG").GetProperty("id").GetGuid()}")).StatusCode);

        var rates = await ListAsync(client, "/api/stock/vat-rates");
        Assert.Equal([20m, 17.13m, 10m, 8m, 1m, 0m], rates.Select(x => x.GetProperty("percent").GetDecimal()).ToArray());
        Assert.Equal(1, Single(rates, "KDV17.13").GetProperty("usageCount").GetInt32());
        Assert.Equal(rates.Length, (await ListAsync(client, "/api/stock/vat-rates")).Length);
        Assert.Equal("Satış · Alış", Single(rates, "KDV20").GetProperty("defaultText").GetString());
        using var added = await client.PostAsJsonAsync("/api/stock/vat-rates", new { code = "yeni", name = "Yeni oran", percent = 18, isDefaultSales = true });
        Assert.Equal(HttpStatusCode.Created, added.StatusCode);
        rates = await ListAsync(client, "/api/stock/vat-rates");
        Assert.Equal("Alış", Single(rates, "KDV20").GetProperty("defaultText").GetString());
        Assert.Equal("Satış", Single(rates, "YENI").GetProperty("defaultText").GetString());

        var terms = await ListAsync(client, "/api/customers/payment-terms");
        Assert.Contains(terms, x => x.GetProperty("code").GetString() == "PESIN");
        Assert.Contains(terms, x => x.GetProperty("days").GetInt32() == 90);

        ErpOperationCatalogTests.SetIdentity(client, Guid.Parse("cccccccc-cccc-cccc-cccc-cccccccccccc"), "TenantUser");
        Assert.NotEmpty(await ListAsync(client, "/api/stock/units"));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/stock/units", new { code = "X", name = "X", decimalPlaces = 0 })).StatusCode);
    }
}
