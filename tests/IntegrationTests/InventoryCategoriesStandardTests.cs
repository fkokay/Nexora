using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using AIERP.Api;
using AIERP.Api.IntegrationTests;
using Xunit;

/// <summary>
/// "Kategoriler" standard (inventory-categories, Liste kalıbı): stock card categories with Yeni kategori, Pasife al and
/// Etkinleştir. Pasife al only clears IsActive, and Etkinleştir adds the
/// passive category's name again, which the handler turns into a reactivation. The permanent delete contract is separate.
/// </summary>
public sealed class InventoryCategoriesStandardTests
{
    private const string Key = "inventory-categories";
    private static readonly Guid TenantUser = Guid.Parse("cccccccc-cccc-cccc-cccc-cccccccccccc");

    [Fact]
    public void Header_is_a_preview_list_on_the_stock_menu()
    {
        var standard = SystemPageStandards.All[Key];
        Assert.Equal((3, "preview", "Kategoriler", "Stok & Depo"), (standard.Version, standard.Stage, standard.Title, standard.Module));
        Assert.Equal("list", (string)Definition()["template"]!["name"]!);
        Assert.Contains(Key, StandardMenuEndpoints.PageKeys);
        Assert.True(TenantCustomPageSchema.Validate(standard.DefinitionJson, out var error), error);
        Assert.All(standard.Items, x => Assert.True(x.Since is >= 1 and <= 3 && x.Label.Length is > 0 and <= 80, x.Key));
    }

    [Fact]
    public void Writes_are_add_and_deactivate_and_etkinlestir_re_adds_the_row_name()
    {
        var queries = Definition()["queries"]!.AsArray().OfType<JsonObject>().ToDictionary(x => (string)x["id"]!);
        Assert.Equal(new[] { "kategoriler", "ekle", "pasifeAl", "aktifEt", "sil", "ustKategoriKaydet" }, queries.Keys);
        foreach (var query in queries.Values)
        {
            Assert.True(ErpOperationCatalog.TryGet((string)query["operation"]!, out var operation), (string)query["operation"]!);
            var bound = query["parameters"]!.AsArray().OfType<JsonObject>().Select(x => (string)x["name"]!).ToArray();
            // Every required parameter is bound, and only declared parameters are.
            Assert.All(operation.Parameters.Where(x => x.Required), parameter => Assert.Contains(parameter.Name, bound));
            Assert.All(bound, name => Assert.Contains(operation.Parameters, parameter => parameter.Name == name));
            if (query["id"]!.GetValue<string>() != "kategoriler") Assert.True(operation.RequiresTenantAdmin, operation.Name);
        }
        Assert.Equal(("stok.kategori.ekle", "{{yeniKategoriAdi.value}}"), ((string)queries["ekle"]["operation"]!, Binding(queries["ekle"], "name")));
        Assert.Equal(("stok.kategori.ekle", "{{liste.seciliSatir.name}}"), ((string)queries["aktifEt"]["operation"]!, Binding(queries["aktifEt"], "name")));
        Assert.Equal(("stok.kategori.pasifeAl", "{{liste.seciliSatir.id}}"), ((string)queries["pasifeAl"]["operation"]!, Binding(queries["pasifeAl"], "id")));
        Assert.True(ErpOperationCatalog.TryGet("stok.kategori.pasifeAl", out var deactivate));
        Assert.Equal(("DELETE", "update"), (deactivate.Method, deactivate.PageKind));

        // Row actions follow the row state; the window's name is required and bounded like the handler (120).
        Assert.Equal(new[] { "pasifeAlDugmesi", "etkinlestirDugmesi", "ustKategoriDugmesi", "silDugmesi" }, Strings(Props("liste")["rowActions"]));
        Assert.Equal("liste.seciliSatir.isActive == true", (string)Props("pasifeAlDugmesi")["visibleWhen"]!);
        Assert.Equal("liste.seciliSatir.isActive == false", (string)Props("etkinlestirDugmesi")["visibleWhen"]!);
        Assert.Equal((true, 120), ((bool)Props("yeniKategoriAdi")["required"]!, (int)Props("yeniKategoriAdi")["maxLength"]!));
        Assert.All(new[] { "yeniKategoriDugmesi", "pasifeAlDugmesi", "etkinlestirDugmesi", "ustKategoriDugmesi" },
            id => Assert.Equal("kullanici.rol != 'TenantAdmin'", (string)Props(id)["disabledWhen"]!));
        Assert.DoesNotContain("delete", Strings(Props("komutlar")["hiddenCommands"]));
        Assert.Equal("sil", (string)Props("komutlar")["deleteQuery"]!);
        Assert.Equal("liste.seciliSatir.canDelete == true", (string)Props("silDugmesi")["visibleWhen"]!);
        Assert.True(ErpOperationCatalog.TryGet("stok.kategori.sil", out var delete));
        Assert.Equal(("DELETE", "delete", "/api/stock/categories/{id}/permanent"), (delete.Method, delete.PageKind, delete.Route));
    }

    [Fact]
    public async Task Handlers_reactivate_by_name_deactivate_only_and_reject_tenant_users()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");

        using var created = await client.PostAsJsonAsync("/api/stock/categories", new { name = " Hammadde " });
        Assert.True(created.IsSuccessStatusCode, await created.Content.ReadAsStringAsync());
        var category = await created.Content.ReadFromJsonAsync<JsonElement>();
        var id = category.GetProperty("id").GetGuid();
        Assert.Equal(("Hammadde", true), (category.GetProperty("name").GetString(), category.GetProperty("isActive").GetBoolean()));
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/stock/categories", new { name = "Hammadde" })).StatusCode);

        // Pasife al: the row stays (no delete), only inactive.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/stock/categories/{id}")).StatusCode);
        var listed = Assert.Single(await client.GetFromJsonAsync<JsonElement[]>("/api/stock/categories") ?? []);
        Assert.Equal((id, false), (listed.GetProperty("id").GetGuid(), listed.GetProperty("isActive").GetBoolean()));

        // Etkinleştir (the same add with the row's name) brings the same category back rather than a second one.
        using var reactivated = await client.PostAsJsonAsync("/api/stock/categories", new { name = "Hammadde" });
        Assert.True(reactivated.IsSuccessStatusCode, await reactivated.Content.ReadAsStringAsync());
        var back = await reactivated.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal((id, true), (back.GetProperty("id").GetGuid(), back.GetProperty("isActive").GetBoolean()));
        Assert.Single(await client.GetFromJsonAsync<JsonElement[]>("/api/stock/categories") ?? []);

        // A tenant user cannot change categories (the handlers accept TenantAdmin only; the catalog folds that into "allowed").
        ErpOperationCatalogTests.SetIdentity(client, TenantUser, "TenantUser");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/stock/categories", new { name = "Ambalaj" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/stock/categories/{id}")).StatusCode);
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        Assert.True(Assert.Single(await client.GetFromJsonAsync<JsonElement[]>("/api/stock/categories") ?? []).GetProperty("isActive").GetBoolean());
    }


    [Fact]
    public async Task Permanent_delete_is_admin_only_and_leaves_referenced_categories_and_other_tenants_untouched()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        var tenant = ErpOperationCatalogTests.TenantA;
        var tenantB = ErpOperationCatalogTests.TenantB;
        var used = new StockItemCategory { TenantId = tenant, Name = "Metal" };
        var parent = new StockItemCategory { TenantId = tenant, Name = "Hammadde" };
        var child = new StockItemCategory { TenantId = tenant, Name = "Levha", ParentCategoryId = parent.Id };
        var unused = new StockItemCategory { TenantId = tenant, Name = "Ambalaj" };
        var foreign = new StockItemCategory { TenantId = tenantB, Name = "Yabancı" };
        await ErpOperationCatalogTests.SeedAsync(factory, db =>
        {
            foreach (var code in new[] { "erp.custom-menus.read", "erp.stock-items.delete" })
                db.TenantPermissionRules.Add(new TenantPermissionRule
                {
                    TenantId = tenant, SubjectType = TenantPermissionSubjectType.Role, SubjectRole = "TenantUser",
                    PermissionCode = code, ResourceType = PlatformPermissionCatalog.Definitions.Single(x => x.Code == code).ResourceType,
                    Effect = TenantPermissionEffect.Allow, IsActive = true
                });
        });
        using (var seedScope = factory.Services.CreateScope())
        {
            var setupDb = seedScope.ServiceProvider.GetRequiredService<TenantDbContext>();
            setupDb.StockItemCategories.AddRange(used, parent, child, unused, foreign);
            setupDb.StockItems.AddRange(
                new StockItem { TenantId = tenant, Code = "HZ-01", Name = "Pasif hizmet", UnitCode = "EA", Category = " METAL ", IsActive = false, ItemKind = StockItemKind.Service },
                new StockItem { TenantId = tenantB, Code = "ST-01", Name = "Başka firmanın stoku", UnitCode = "EA", Category = unused.Name, IsActive = true });
            await setupDb.SaveChangesAsync();
        }
        using var client = factory.CreateClient();
        async Task<bool> CatalogAllowsDelete() => (await client.GetFromJsonAsync<JsonElement>("/api/custom-pages/erp-operations"))
            .GetProperty("operations").EnumerateArray()
            .Single(x => x.GetProperty("name").GetString() == "stok.kategori.sil").GetProperty("allowed").GetBoolean();
        ErpOperationCatalogTests.SetIdentity(client, TenantUser, "TenantUser");
        Assert.False(await CatalogAllowsDelete());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/stock/categories/{unused.Id}/permanent")).StatusCode);
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        Assert.True(await CatalogAllowsDelete());
        var listing = (await client.GetFromJsonAsync<JsonElement[]>("/api/stock/categories") ?? [])
            .ToDictionary(x => x.GetProperty("id").GetGuid(), x => x.GetProperty("canDelete").GetBoolean());
        Assert.False(listing[used.Id]);
        Assert.False(listing[parent.Id]);
        Assert.True(listing[unused.Id]);
        Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync($"/api/stock/categories/{used.Id}/permanent")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync($"/api/stock/categories/{parent.Id}/permanent")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/api/stock/categories/{foreign.Id}/permanent")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/stock/categories/{unused.Id}/permanent")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync($"/api/stock/categories/{unused.Id}/permanent")).StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var audit = Assert.Single(db.AuditEvents, x => x.Action == "stock-category.deleted");
        Assert.Equal((tenant, unused.Name), (audit.TenantId, audit.Resource));
        Assert.NotNull(db.StockItemCategories.Find(foreign.Id));
    }

    [Fact]
    public async Task Hierarchy_persists_and_rejects_cycles_foreign_parents_and_unauthorized_changes()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        var foreign = Guid.NewGuid();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.StockItemCategories.Add(new StockItemCategory { Id = foreign, TenantId = Guid.NewGuid(), Name = "Foreign category" });
            await db.SaveChangesAsync();
        }
        async Task<Guid> Add(string name, Guid? parent = null)
        {
            using var response = await client.PostAsJsonAsync("/api/stock/categories", new { name, parentCategoryId = parent });
            Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
            return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        }
        Task<HttpResponseMessage> Move(Guid id, Guid? parent) => client.PutAsJsonAsync(
            $"/api/stock/categories/{id}/parent", new { parentCategoryId = parent });
        async Task<Guid?> Parent(Guid id)
        {
            var row = Assert.Single((await client.GetFromJsonAsync<JsonElement[]>("/api/stock/categories") ?? [])
                .Where(row => row.GetProperty("id").GetGuid() == id));
            return row.TryGetProperty("parentCategoryId", out var value) && value.ValueKind != JsonValueKind.Null ? value.GetGuid() : null;
        }
        var root = await Add("Hammadde");
        var child = await Add("Paslanmaz çelik", root);
        var grandchild = await Add("Çelik levha", child);
        Assert.Null(await Parent(root));
        Assert.Equal(root, await Parent(child));
        Assert.Equal(child, await Parent(grandchild));
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(root, grandchild)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(child, child)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(child, Guid.NewGuid())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Move(child, foreign)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Move(foreign, root)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/stock/categories", new { name = "Rejected", parentCategoryId = foreign })).StatusCode);
        Assert.Equal(root, await Parent(child));
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/stock/categories/{child}")).StatusCode);
        using var restored = await client.PostAsJsonAsync("/api/stock/categories", new { name = "Paslanmaz çelik" });
        Assert.True(restored.IsSuccessStatusCode);
        Assert.Equal(root, await Parent(child));
        Assert.Equal(HttpStatusCode.OK, (await Move(child, null)).StatusCode);
        Assert.Null(await Parent(child));
        Assert.Equal(child, await Parent(grandchild));
        ErpOperationCatalogTests.SetIdentity(client, TenantUser, "TenantUser");
        Assert.Equal(HttpStatusCode.Forbidden, (await Move(child, root)).StatusCode);
    }

    [Fact]
    public async Task Frontend_fixture_matches_catalog()
    {
        await using var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        using var client = factory.CreateClient();
        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        var live = (await client.GetFromJsonAsync<JsonElement>("/api/custom-pages/erp-operations")).GetProperty("operations")
            .EnumerateArray().ToDictionary(x => x.GetProperty("name").GetString()!, x => JsonNode.Parse(x.GetRawText())!);
        var fixture = JsonNode.Parse(File.ReadAllText(Path.Combine(RepositoryRoot(), "frontend", "erp-web", "src", "system-pages",
            "inventoryCategoriesOperations.fixture.json")))!["operations"]!.AsArray();
        // Etkinleştir reuses stok.kategori.ekle, so the fixture holds the distinct operations.
        var used = Definition()["queries"]!.AsArray().OfType<JsonObject>().Select(x => (string)x["operation"]!).Distinct().Order(StringComparer.Ordinal);
        Assert.Equal(used, fixture.Select(x => (string)x!["name"]!).Order(StringComparer.Ordinal));
        foreach (var operation in fixture)
            Assert.True(JsonNode.DeepEquals(live[(string)operation!["name"]!], operation), (string)operation["name"]!);
    }

    private static string RepositoryRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
            if (File.Exists(Path.Combine(directory.FullName, "AIERP.slnx"))) return directory.FullName;
        throw new InvalidOperationException("AIERP.slnx bulunamadı.");
    }

    private static JsonObject Definition() => JsonNode.Parse(SystemPageStandards.All[Key].DefinitionJson)!.AsObject();

    private static JsonObject Props(string id) =>
        (Definition()["components"]!.AsArray().OfType<JsonObject>().SingleOrDefault(x => (string)x["id"]! == id)
         ?? throw new Xunit.Sdk.XunitException($"Bileşen yok: {id}"))["props"]!.AsObject();

    private static string? Binding(JsonObject query, string parameter) =>
        (string?)query["parameters"]!.AsArray().OfType<JsonObject>().SingleOrDefault(x => (string)x["name"]! == parameter)?["binding"];

    private static string[] Strings(JsonNode? node) => node!.AsArray().Select(x => (string)x!).ToArray();
}
