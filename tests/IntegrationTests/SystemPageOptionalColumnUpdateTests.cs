using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class SystemPageOptionalColumnUpdateTests
{
    private static readonly JsonNode Standard = JsonNode.Parse("""
        {
          "components": [
            {"id":"liste","type":"dataTable","props":{"query":"listeVerisi","columns":["code","name","createdAt"],
             "optionalColumns":["createdAt"],"optionalColumnsRollout":["createdAt"],"columnLabels":["createdAt=Kayıt tarihi"]}}
          ],
          "queries": [{"id":"listRead","name":"listeVerisi","kind":"read","operation":"finans.hesap.listele"}]
        }
        """)!;
    private const string UpdateEnvelope = """
        {"updates":[{"id":"optional-cols","label":"İsteğe bağlı liste sütunları","below":2,
         "append":[
            {"component":"liste","prop":"columns","values":["createdAt"]},
            {"component":"liste","prop":"optionalColumns","values":["createdAt"]},
            {"component":"liste","prop":"optionalColumnsRollout","values":["createdAt"]},
            {"component":"liste","prop":"columnLabels","values":["createdAt=Kayıt tarihi"]}
         ]}]}
        """;

    private static JsonObject Previous() => JsonNode.Parse("""
        {
          "components": [{"id":"liste","type":"dataTable","props":{"query":"listeVerisi","columns":["code","name"],
                          "columnLabels":["code=Firma hesabı"]}}],
          "queries": [{"id":"listRead","name":"listeVerisi","kind":"read","operation":"finans.hesap.listele"}]
        }
        """)!.AsObject();

    private static JsonObject Props(JsonObject definition) => definition["components"]![0]!["props"]!.AsObject();

    [Fact]
    public void Guarded_append_keeps_the_existing_column_indices_and_label_then_stays_idempotent()
    {
        using var envelope = JsonDocument.Parse(UpdateEnvelope);
        var errors = new List<string>();
        var update = Assert.Single(SystemPageUpdates.Parse("fixture", envelope.RootElement, 2, [], Standard, errors));
        Assert.Empty(errors);

        var copy = Previous();
        Assert.True(SystemPageUpdates.TryApply(update, Standard, copy));
        var props = Props(copy);
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse("""["code","name","createdAt"]"""), props["columns"]));
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse("""["createdAt"]"""), props["optionalColumns"]));
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse("""["createdAt"]"""), props["optionalColumnsRollout"]));
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse("""["code=Firma hesabı","createdAt=Kayıt tarihi"]"""), props["columnLabels"]));
        Assert.False(SystemPageUpdates.TryApply(update, Standard, copy));
    }

    [Theory]
    [InlineData("no-columns")]
    [InlineData("reordered")]
    [InlineData("already-selected")]
    [InlineData("chooser-disabled")]
    [InlineData("different-operation")]
    public void Required_rollout_does_not_overwrite_the_firms_custom_grid(string change)
    {
        using var envelope = JsonDocument.Parse(UpdateEnvelope);
        var errors = new List<string>();
        var update = Assert.Single(SystemPageUpdates.Parse("fixture", envelope.RootElement, 2, [], Standard, errors));
        var copy = Previous();
        var props = Props(copy);
        switch (change)
        {
            case "no-columns": props.Remove("columns"); break;
            case "reordered": props["columns"] = JsonNode.Parse("""["name","code"]"""); break;
            case "already-selected": props["columns"] = JsonNode.Parse("""["code","createdAt","name"]"""); break;
            case "chooser-disabled": props["showColumnChooser"] = false; break;
            case "different-operation": copy["queries"]![0]!["operation"] = "finans.muhasebe.hesap.listele"; break;
        }

        var original = copy.DeepClone();
        Assert.False(SystemPageUpdates.TryApply(update, Standard, copy));
        Assert.True(JsonNode.DeepEquals(original, copy));
    }

    [Fact]
    public void Historical_set_references_rollout_fields_only_when_its_grid_has_those_columns()
    {
        var standard = Standard.DeepClone().AsObject();
        Props(standard)["optionalColumns"] = JsonNode.Parse("""["name","createdAt"]""");
        var older = new SystemPageUpdate("old-visibility", "Existing optional columns", 2, [],
            [new("liste", "optionalColumns", [null])], [], [], []);

        var first = Previous();
        Assert.True(SystemPageUpdates.TryApply(older, standard, first));
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse("""["name"]"""), Props(first)["optionalColumns"]));
        Assert.False(SystemPageUpdates.TryApply(older, standard, first));

        var implicitColumns = Previous();
        Props(implicitColumns).Remove("columns");
        Assert.False(SystemPageUpdates.TryApply(older, standard, implicitColumns));
        Assert.Null(Props(implicitColumns)["optionalColumns"]);

        var custom = Previous();
        Props(custom)["optionalColumns"] = JsonNode.Parse("""["code"]""");
        Assert.False(SystemPageUpdates.TryApply(older, standard, custom));
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse("""["code"]"""), Props(custom)["optionalColumns"]));

        var atomic = older with { Set = [.. older.Set, new("liste", "columns", [Props(Previous())["columns"]])] };
        var second = Previous();
        Assert.True(SystemPageUpdates.TryApply(atomic, standard, second));
        Assert.True(JsonNode.DeepEquals(Props(standard)["optionalColumns"], Props(second)["optionalColumns"]));
        Assert.False(SystemPageUpdates.TryApply(atomic, standard, second));
    }

    [Fact]
    public void Unguarded_append_or_mismatched_rollout_is_invalid()
    {
        var envelope = JsonNode.Parse(UpdateEnvelope)!;
        envelope["updates"]![0]!["append"]!.AsArray().RemoveAt(1);
        using var json = JsonDocument.Parse(envelope.ToJsonString());
        var errors = new List<string>();
        Assert.Empty(SystemPageUpdates.Parse("fixture", json.RootElement, 2, [], Standard, errors));
        Assert.NotEmpty(errors);

        envelope["updates"]![0]!["append"]!.AsArray().RemoveAt(1);
        using var unguarded = JsonDocument.Parse(envelope.ToJsonString());
        errors.Clear();
        Assert.Empty(SystemPageUpdates.Parse("fixture", unguarded.RootElement, 2, [], Standard, errors));
        Assert.NotEmpty(errors);
    }
}
