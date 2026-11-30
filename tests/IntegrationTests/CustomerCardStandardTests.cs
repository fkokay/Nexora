using System.Text.Json.Nodes;
using AIERP.Api;
using Xunit;

public sealed class CustomerCardStandardTests
{
    private const string Key = "customer-card";
    private static JsonObject Root => JsonNode.Parse(SystemPageStandards.All[Key].DefinitionJson)!.AsObject();
    private static JsonArray Components => Root["components"]!.AsArray();
    private static JsonArray Queries => Root["queries"]!.AsArray();
    private static JsonObject Component(string id) => Components.OfType<JsonObject>().Single(x => (string)x["id"]! == id);
    private static JsonObject Props(string id) => Component(id)["props"]!.AsObject();
    private static JsonObject Query(string id) => Queries.OfType<JsonObject>().Single(x => (string)x["id"]! == id);
    private static string[] Strings(JsonNode? value) => value?.AsArray().Select(x => (string)x!).ToArray() ?? [];

    [Fact]
    public void Definition_is_a_navigable_read_only_record_card()
    {
        var standard = SystemPageStandards.All[Key];
        Assert.Equal((1, "preview", "Cari hesap görüntüleme", "Satış & cari"), (standard.Version, standard.Stage, standard.Title, standard.Module));
        Assert.Equal("record", (string)Root["template"]!["name"]!);
        Assert.True(TenantCustomPageSchema.Validate(standard.DefinitionJson, out var error), error);
        Assert.DoesNotContain(Key, StandardMenuEndpoints.PageKeys);
        Assert.Contains(Key, StandardMenuEndpoints.NavigablePageKeys);
        Assert.All(Queries.OfType<JsonObject>(), query => Assert.Equal("read", (string)query["kind"]!));
        Assert.All(standard.Items, item => Assert.True(item.Since <= standard.Version && item.Label.Length is > 0 and <= 80, item.Key));
    }

    [Fact]
    public void Every_read_is_filtered_by_the_opened_customer_id()
    {
        Assert.Equal("{{sayfa.parametre.id}}", (string)Query("kart")["parameters"]![0]!["binding"]!);
        foreach (var query in Queries.OfType<JsonObject>())
        {
            var operationName = (string)query["operation"]!;
            Assert.True(ErpOperationCatalog.TryGet(operationName, out var operation), operationName);
            var parameters = query["parameters"]!.AsArray().OfType<JsonObject>().ToArray();
            var id = Assert.Single(parameters.Where(x => (string)x["name"]! == "id"));
            Assert.Equal("{{sayfa.parametre.id}}", (string)id["binding"]!);
            Assert.True(operation.Parameters.Single(x => x.Name == "id").Required, operationName);
        }
    }

    [Fact]
    public void Display_fields_and_tables_exist_in_their_read_operation_results()
    {
        var customerFields = OperationColumns("cari.getir");
        foreach (var input in Components.OfType<JsonObject>().Where(x => (string)x["type"]! == "input" && (bool?)x["props"]!["readOnly"] == true))
        {
            var value = (string)input["props"]!["defaultValue"]!;
            var field = System.Text.RegularExpressions.Regex.Match(value, @"^\{\{kart\.rows\[0\]\.([A-Za-z]+)\}\}$");
            Assert.True(field.Success, (string)input["id"]!);
            Assert.Contains(field.Groups[1].Value, customerFields);
        }
        var balanceFields = OperationColumns("cari.bakiye");
        foreach (var metric in Components.OfType<JsonObject>().Where(x => (string)x["type"]! == "metric" && x["props"]!["value"] is not null))
        {
            foreach (System.Text.RegularExpressions.Match value in System.Text.RegularExpressions.Regex.Matches((string)metric["props"]!["value"]!, @"\{\{bakiye\.rows\[0\]\.([A-Za-z]+)\}\}"))
                Assert.Contains(value.Groups[1].Value, balanceFields);
        }
        foreach (var table in Components.OfType<JsonObject>().Where(x => (string)x["type"]! == "dataTable"))
        {
            var query = (string)table["props"]!["query"]!;
            var operation = (string)Query(query)["operation"]!;
            var columns = OperationColumns(operation);
            Assert.All(Strings(table["props"]!["columns"]), column => Assert.Contains(column, columns));
        }
        Assert.Equal("cari.acikFaturalar", (string)Query("acikFaturalar")["operation"]!);
        Assert.Equal("cari.acikFaturalar", (string)Query("vadesiGecenFaturalar")["operation"]!);
        Assert.Equal("{{sadeceVadesiGecmis.value}}", (string)Query("vadesiGecenFaturalar")["parameters"]![1]!["binding"]!);
        Assert.Equal("remaining", (string)Props("vadesiGecmisGostergesi")["sumField"]!);
        Assert.Equal("acikFaturalar", (string)Props("acikFaturaGostergesi")["sumValueQuery"]!);
        Assert.Equal("total", (string)Props("acikFaturaGostergesi")["sumField"]!);
        Assert.Equal("Vadesi geçmiş borç", (string)Props("kartOzeti")["badgeText"]!);
        Assert.Equal("vadesiGecenFaturalar.rows[0].isOverdue == true", (string)Props("kartOzeti")["badgeVisibleWhen"]!);
    }

    [Fact]
    public void Edit_passes_the_customer_create_parameter_and_list_update_adds_its_child()
    {
        var edit = Props("duzenleDugmesi");
        Assert.Equal(("page", "@customer-create", "sameTab"), ((string)edit["actionType"]!, (string)edit["pageCode"]!, (string)edit["target"]!));
        Assert.Equal("customerId={{kart.rows[0].id}}", Assert.Single(Strings(edit["params"])));
        var form = JsonNode.Parse(SystemPageStandards.All["customer-create"].DefinitionJson)!;
        var idBinding = form["queries"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == "kart")["parameters"]!.AsArray()
            .OfType<JsonObject>().Single(x => (string)x["name"]! == "id");
        Assert.Equal("{{sayfa.parametre.customerId}}", (string)idBinding["binding"]!);

        var update = Assert.Single(SystemPageStandards.All["customers"].Updates, x => x.Id == "v6-kart-ac");
        Assert.Empty(update.Set);
        Assert.Equal("detayKarti", Assert.Single(update.Children).Parent);
        Assert.Equal(new[] { "detayKartiAc" }, update.Children.Single().Ids);
        var standardDefinition = JsonNode.Parse(SystemPageStandards.All["customers"].DefinitionJson)!;
        var copy = JsonNode.Parse(SystemPageStandards.Restrict(SystemPageStandards.All["customers"], 5))!.AsObject();
        var panel = copy["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == "detayKarti");
        // Restrict drops whole components, not nested children: the older copy is the panel without the child.
        var children = panel["children"]!.AsArray();
        children.Remove(children.OfType<JsonObject>().Single(x => (string)x["id"]! == "detayKartiAc"));
        Assert.DoesNotContain(children.OfType<JsonObject>(), x => (string)x["id"]! == "detayKartiAc");
        Assert.True(SystemPageUpdates.TryApply(update, standardDefinition, copy));
        panel = copy["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == "detayKarti");
        var open = panel["children"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == "detayKartiAc")["props"]!;
        Assert.Equal(("page", "@customer-card", "newTab"), ((string)open["actionType"]!, (string)open["pageCode"]!, (string)open["target"]!));
        Assert.Equal("id={{liste.seciliSatir.id}}", Assert.Single(Strings(open["params"])));
        Assert.False(SystemPageUpdates.TryApply(update, standardDefinition, copy));
    }

    private static string[] OperationColumns(string operation)
    {
        Assert.True(ErpOperationCatalog.TryGet(operation, out var definition), operation);
        return definition.Result.Columns.Select(x => x.Code).ToArray();
    }
}
