using System.Text.Json.Nodes;
using AIERP.Api;
using AIERP.Platform.Application;
using Xunit;

/// <summary>
/// "Ana alanlar" updates: a record card's identity section moves from the first tab to the <c>head</c> slot (above the tabs).
/// An older firm copy (section slot, the previous tabs list) gets the move once and still validates.
/// </summary>
internal static class HeadSlotUpdateAssertions
{
    internal static void MovesSectionToHead(string key, string updateId, string section, string tabsId, string[] oldTabs)
    {
        var standard = SystemPageStandards.All[key];
        var update = Assert.Single(standard.Updates, x => x.Id == updateId);
        // Later standard versions may add updates of their own; this one still targets copies below its version.
        Assert.InRange(update.Below, 2, standard.Version);
        Assert.True(update.Label.Length is > 0 and <= 80, update.Label);
        var current = JsonNode.Parse(standard.DefinitionJson)!;
        Assert.Equal("head", (string)Props(current, section)["slot"]!);
        Assert.DoesNotContain(section, TabIds(current, tabsId));

        var copy = OldCopy(standard.DefinitionJson, section, tabsId, oldTabs);
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var oldError), oldError);
        Assert.True(SystemPageUpdates.TryApply(update, current, copy));
        Assert.Equal("head", (string)Props(copy, section)["slot"]!);
        Assert.Equal(Strings(Props(current, tabsId)["tabs"]), Strings(Props(copy, tabsId)["tabs"]));
        Assert.True(TenantCustomPageSchema.Validate(copy.ToJsonString(), out var error), error);
        Assert.False(SystemPageUpdates.TryApply(update, current, copy));
    }

    /// <summary>The definition with <paramref name="section"/> back in the <c>section</c> slot and the tabs list set to <paramref name="oldTabs"/>.</summary>
    internal static JsonObject OldCopy(string definitionJson, string section, string tabsId, string[] oldTabs)
    {
        var copy = JsonNode.Parse(definitionJson)!.AsObject();
        Props(copy, section)["slot"] = "section";
        Props(copy, tabsId)["tabs"] = new JsonArray(oldTabs.Select(x => (JsonNode?)JsonValue.Create(x)).ToArray());
        return copy;
    }

    private static JsonObject Props(JsonNode definition, string id) =>
        (JsonObject)definition["components"]!.AsArray().OfType<JsonObject>().Single(x => (string)x["id"]! == id)["props"]!;

    private static string[] Strings(JsonNode? node) => node!.AsArray().Select(x => (string)x!).ToArray();

    private static string[] TabIds(JsonNode definition, string tabsId) =>
        Strings(Props(definition, tabsId)["tabs"]).SelectMany(x => x.Split('=', 2)[1].Split(',')).ToArray();
}
