using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class CustomFieldAdminTests
{
    private static readonly Guid TenantA = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid TenantB = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid UserId = Guid.Parse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");

    [Fact]
    public async Task Definitions_generate_unique_codes_validate_choice_and_preserve_tenant_scope()
    {
        Assert.True(StockCustomFieldValidation.TryNormalize(CustomFieldDataType.Choice, 0, "Ankara", out _, "[\"Ankara\"]"));
        Assert.False(StockCustomFieldValidation.TryNormalize(CustomFieldDataType.Choice, 0, "İzmir", out _, "[\"Ankara\"]"));
        Assert.True(new CustomerCustomFieldValueView(Guid.NewGuid(), "city", "Şehir", CustomFieldDataType.Choice, 0, 1, false, "Bursa", "[\"Ankara\"]").Unmatched);
        await using var app = await StartApplication();
        using var client = app.GetTestClient(); Identify(client, TenantA, "TenantAdmin");
        var first = await client.PostAsJsonAsync("/api/custom-field-admin/customers/definitions", new { label = "Şehir Kodu", dataType = CustomFieldDataType.Choice, options = new[] { "Ankara", "İzmir" }, defaultValue = "Ankara" });
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        using var one = JsonDocument.Parse(await first.Content.ReadAsStringAsync());
        Assert.Equal("sehir_kodu", one.RootElement.GetProperty("code").GetString());
        var firstId = one.RootElement.GetProperty("id").GetGuid();
        var second = await client.PostAsJsonAsync("/api/custom-field-admin/customers/definitions", new { label = "Şehir Kodu", dataType = CustomFieldDataType.Text, maxLength = 40 });
        using var two = JsonDocument.Parse(await second.Content.ReadAsStringAsync());
        Assert.Equal("sehir_kodu_2", two.RootElement.GetProperty("code").GetString());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/custom-field-admin/customers/definitions", new { label = "Bozuk", dataType = CustomFieldDataType.Choice, options = new[] { "A", "A" } })).StatusCode);
        Identify(client, TenantB, "TenantAdmin");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/custom-field-admin/customers/definitions/{firstId}")).StatusCode);
        Assert.Empty(await client.GetFromJsonAsync<JsonElement[]>("/api/custom-field-admin/customers/definitions?includeInactive=true") ?? []);
    }

    [Fact]
    public async Task Reorder_activation_usage_and_unauthorized_access_follow_admin_policy()
    {
        await using var app = await StartApplication();
        using var client = app.GetTestClient(); Identify(client, TenantA, "TenantAdmin");
        var create = await client.PostAsJsonAsync("/api/custom-field-admin/customers/definitions", new { label = "Özel Not", dataType = CustomFieldDataType.Text, maxLength = 100 });
        using var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()); var id = created.RootElement.GetProperty("id").GetGuid();
        var createSecond = await client.PostAsJsonAsync("/api/custom-field-admin/customers/definitions", new { label = "İkinci Alan", dataType = CustomFieldDataType.Text, maxLength = 100 });
        using var createdSecond = JsonDocument.Parse(await createSecond.Content.ReadAsStringAsync()); var secondId = createdSecond.RootElement.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/api/custom-field-admin/customers/definitions/{id}/deactivate", null)).StatusCode);
        var inactive = await client.GetFromJsonAsync<JsonElement[]>("/api/custom-field-admin/customers/definitions?includeInactive=true");
        Assert.False(inactive!.Single(x => x.GetProperty("id").GetGuid() == id).GetProperty("isActive").GetBoolean());
        Assert.Equal("ikinci_alan", createdSecond.RootElement.GetProperty("code").GetString());
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/api/custom-field-admin/customers/definitions/{id}/activate", null)).StatusCode);
        var beforeOrder = await client.GetFromJsonAsync<JsonElement[]>("/api/custom-field-admin/customers/definitions?includeInactive=true");
        var versions = beforeOrder!.ToDictionary(x => x.GetProperty("id").GetGuid(), x => x.GetProperty("version").GetInt32());
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync("/api/custom-field-admin/customers/order", new { ids = new[] { secondId, id }, expectedVersions = versions })).StatusCode);
        var ordered = await client.GetFromJsonAsync<JsonElement[]>("/api/custom-field-admin/customers/definitions?includeInactive=true");
        Assert.Equal(secondId, ordered![0].GetProperty("id").GetGuid());
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.TenantCustomPages.Add(new TenantCustomPage
            {
                TenantId = TenantA, Code = "custom-fields-page", Name = "Özel alan sayfası",
                DefinitionJson = "{\"schemaVersion\":2,\"components\":[{\"type\":\"customFieldsBlock\",\"props\":{\"valuesQuery\":\"values\"}}],\"queries\":[{\"id\":\"values\",\"operation\":\"cari.ozelAlanDegerleri\"}]}",
                CreatedByUserId = UserId, UpdatedByUserId = UserId
            });
            await db.SaveChangesAsync();
        }
        var usage = await client.GetFromJsonAsync<JsonElement[]>("/api/custom-field-admin/customers/usage");
        Assert.Equal("Özel alan sayfası", Assert.Single(usage!).GetProperty("name").GetString());
        Assert.True(usage[0].GetProperty("isDraft").GetBoolean());
        Identify(client, TenantA, "TenantUser");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/custom-field-admin/customers/definitions", new { label = "Yetkisiz", dataType = CustomFieldDataType.Text, maxLength = 10 })).StatusCode);
    }

    private static async Task<WebApplication> StartApplication()
    {
        var builder = WebApplication.CreateBuilder(); builder.WebHost.UseTestServer();
        var databaseName = $"custom-fields-{Guid.NewGuid():N}";
        builder.Services.AddDbContext<TenantDbContext>(o => o.UseInMemoryDatabase(databaseName));
        builder.Services.AddAuthentication("report-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("report-test", _ => { });
        builder.Services.AddSingleton<IPlatformPermissionAuthorizer, CustomizationTestPermissionAuthorizer>(); builder.Services.AddAuthorization();
        var app = builder.Build(); app.UseAuthentication(); app.UseAuthorization(); app.MapCustomFieldAdminEndpoints(); await app.StartAsync();
        await using var scope = app.Services.CreateAsyncScope(); await scope.ServiceProvider.GetRequiredService<TenantDbContext>().Database.EnsureCreatedAsync(); return app;
    }
    private static void Identify(HttpClient client, Guid tenant, string role)
    {
        foreach (var key in new[] { "X-Test-Tenant", "X-Test-User", "X-Test-Role" }) client.DefaultRequestHeaders.Remove(key);
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenant.ToString()); client.DefaultRequestHeaders.Add("X-Test-User", UserId.ToString()); client.DefaultRequestHeaders.Add("X-Test-Role", role);
    }
}
