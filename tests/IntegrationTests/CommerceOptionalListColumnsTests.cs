using System.Text.Json.Nodes;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class CommerceOptionalListColumnsTests
{
    public static TheoryData<string> Screens => new()
    {
        "sales-customer-requests", "sales-quotes", "sales-orders", "sales-deliveries", "sales-invoices",
        "sales-returns", "sales-promotions", "sales-campaign-performance", "sales-requests", "sales-purchase-quotes",
        "sales-purchasing", "sales-purchase-delivery-notes", "sales-purchase-receipts", "sales-purchase-invoices",
        "sales-purchase-invoice-drafts", "sales-purchase-returns", "foreign-trade",
    };

    [Theory]
    [MemberData(nameof(Screens))]
    public void Standard_rollout_adds_only_fields_already_in_the_list_operation_and_skips_edited_profiles(string screen)
    {
        var standard = SystemPageStandards.All[screen];
        var definition = JsonNode.Parse(standard.DefinitionJson)!.AsObject();
        var props = SystemPageUpdates.Find(definition, "liste")!["props"]!.AsObject();
        var columns = Strings(props["columns"]);
        var optional = Strings(props["optionalColumns"]);
        var introduced = Strings(props["optionalColumnsRollout"]);
        Assert.NotEmpty(introduced);
        Assert.Equal(introduced, columns.TakeLast(introduced.Length));
        Assert.Equal(introduced, optional.TakeLast(introduced.Length));

        var queryId = props["query"]!.GetValue<string>();
        var query = definition["queries"]!.AsArray().OfType<JsonObject>()
            .Single(q => q["id"]?.GetValue<string>() == queryId);
        Assert.True(ErpOperationCatalog.TryGet(query["operation"]!.GetValue<string>(), out var operation));
        Assert.Equal("GET", operation.Method);
        Assert.All(introduced, code =>
        {
            var column = Assert.Single(operation.Result.Columns, field => field.Code == code);
            Assert.NotEqual("guid", column.DataType);
        });

        var update = Assert.Single(standard.Updates, item => item.Id == "opt-cols");
        // The separate v6 row label change must not reset the v5 optional-column rollout boundary.
        Assert.Equal(screen == "sales-customer-requests" ? 5 : standard.Version, update.Below);
        if (screen == "sales-customer-requests")
            Assert.Equal(standard.Version, Assert.Single(standard.Updates, item => item.Id == "view-row-label").Below);
        var previous = definition.DeepClone().AsObject();
        var previousProps = SystemPageUpdates.Find(previous, "liste")!["props"]!.AsObject();
        Assert.Empty(update.Set);
        foreach (var item in update.Append)
        {
            Assert.Equal("liste", item.Component);
            var old = Strings(previousProps[item.Prop]).Where(value => !item.Values.Contains(value)).ToArray();
            if (old.Length == 0) previousProps.Remove(item.Prop);
            else previousProps[item.Prop] = new JsonArray(old.Select(value => (JsonNode?)JsonValue.Create(value)).ToArray());
        }
        Assert.Equal(Strings(previousProps["columns"]).Except(Strings(previousProps["optionalColumns"])), columns.Except(optional));

        var edited = previous.DeepClone().AsObject();
        var editedProps = SystemPageUpdates.Find(edited, "liste")!["props"]!.AsObject();
        var editedColumns = editedProps["columns"]!.AsArray();
        var moved = editedColumns[0]!.DeepClone();
        editedColumns.RemoveAt(0);
        editedColumns.Add(moved);
        var savedEdit = edited.DeepClone();
        Assert.False(SystemPageUpdates.TryApply(update, definition, edited));
        Assert.True(JsonNode.DeepEquals(savedEdit, edited));

        var rebound = previous.DeepClone().AsObject();
        var reboundQuery = rebound["queries"]!.AsArray().OfType<JsonObject>()
            .Single(q => q["id"]?.GetValue<string>() == queryId);
        reboundQuery["operation"] = "custom.other.projection";
        Assert.False(SystemPageUpdates.TryApply(update, definition, rebound));

        Assert.True(SystemPageUpdates.TryApply(update, definition, previous));
        Assert.True(JsonNode.DeepEquals(definition, previous));
        Assert.False(SystemPageUpdates.TryApply(update, definition, previous));
    }

    private static string[] Strings(JsonNode? node) =>
        node is JsonArray array ? array.Select(item => item!.GetValue<string>()).ToArray() : [];
}
