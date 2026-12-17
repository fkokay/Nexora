using System.Text.Json.Nodes;
using AIERP.Platform.Application;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class PurchasingQuoteCreateStandardUpdateTests
{
    [Fact]
    public void Existing_v2_quote_page_gets_new_quote_command_once_and_the_result_validates()
    {
        var fixturePath = Path.Combine(AppContext.BaseDirectory, "SystemPageCopies", "sales-purchase-quotes-v2.json");
        var oldEnvelope = JsonNode.Parse(File.ReadAllText(fixturePath))!;
        var copy = oldEnvelope["definition"]!.DeepClone().AsObject();
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var oldError), oldError);

        Assert.True(SystemPageStandards.TryGet("sales-purchase-quotes", out var standard));
        var standardDefinition = JsonNode.Parse(standard.DefinitionJson)!;
        Assert.Equal(new[] { "yeni-teklif", "belge-sekmeleri", "opt-cols" }, standard.Updates.Select(x => x.Id));
        var update = Assert.Single(standard.Updates, x => x.Id == "yeni-teklif");

        Assert.True(SystemPageUpdates.TryApply(update, standardDefinition, copy));
        Assert.Equal("yeniTeklifDugmesi", copy["components"]!.AsArray().Single(x => (string?)x!["id"] == "komutlar")["props"]!["newButton"]!.GetValue<string>());
        Assert.Equal(new[] { "save", "delete", "print" }, copy["components"]!.AsArray().Single(x => (string?)x!["id"] == "komutlar")["props"]!["hiddenCommands"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var error), error);
        Assert.False(SystemPageUpdates.TryApply(update, standardDefinition, copy));
        var command = Props(copy, "yeniTeklifDugmesi");
        Assert.Equal(("openDialog", "yeniTeklifPenceresi"), ((string?)command["actionType"], (string?)command["dialogId"]));

        var tabs = Assert.Single(standard.Updates, x => x.Id == "belge-sekmeleri");
        Assert.True(SystemPageUpdates.TryApply(tabs, standardDefinition, copy));
        Assert.False(SystemPageUpdates.TryApply(tabs, standardDefinition, copy));
        Assert.Equal(["Teklif Bilgileri=kalemTablosu", "İlgili Belgeler=teklifBagliBelgeBilgileri,teklifTalebiAc,teklifSiparisiAc"],
            Props(copy, "teklifSekmeleri")["tabs"]!.AsArray().Select(x => x!.GetValue<string>()));

        var rollout = Assert.Single(standard.Updates, x => x.Id == "opt-cols");
        var customized = copy.DeepClone().AsObject();
        Props(customized, "liste")["columns"] = JsonNode.Parse("""["supplierName","code","status"]""");
        var before = customized.DeepClone();
        Assert.False(SystemPageUpdates.TryApply(rollout, standardDefinition, customized));
        Assert.True(JsonNode.DeepEquals(before, customized));

        Assert.True(SystemPageUpdates.TryApply(rollout, standardDefinition, copy));
        Assert.False(SystemPageUpdates.TryApply(rollout, standardDefinition, copy));
        var list = Props(copy, "liste");
        string[] extra = ["currencyCode", "lineCount"];
        Assert.Equal(extra, list["optionalColumnsRollout"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Equal(extra, list["optionalColumns"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Equal(extra, list["columns"]!.AsArray().TakeLast(extra.Length).Select(x => x!.GetValue<string>()));
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var finalError), finalError);
    }

    private static JsonNode Props(JsonNode definition, string id) =>
        definition["components"]!.AsArray().Single(x => (string?)x?["id"] == id)!["props"]!;
}
