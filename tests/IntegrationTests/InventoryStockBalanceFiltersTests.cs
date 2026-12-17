using AIERP.Api;
using AIERP.Platform.Domain;
using Xunit;

public sealed class InventoryStockBalanceFiltersTests
{
    [Fact]
    public void Category_and_tracking_compose_with_existing_goods_tenant_scope_before_paging()
    {
        var tenant = Guid.NewGuid();
        StockItem Card(string code, string category, InventoryTrackingMode mode = InventoryTrackingMode.Lot,
            bool active = true, StockItemKind kind = StockItemKind.Goods, Guid? owner = null) =>
            new() { TenantId = owner ?? tenant, Code = code, Name = code, Category = category, UnitCode = "EA",
                TrackingMode = mode, IsActive = active, ItemKind = kind };

        var cards = new[]
        {
            Card("00A", "Hammadde Danışmanlık"), Card("00B", "Hammadde", InventoryTrackingMode.Serial),
            Card("00C", "Hammadde", owner: Guid.NewGuid()), Card("00D", "Hammadde", active: false),
            Card("00E", "Hammadde", kind: StockItemKind.Service),
            Card("01A", "Hammadde"), Card("02A", "Hammadde")
        }.AsQueryable();
        Assert.True(InventoryStockBalanceFilters.TryParse(" Hammadde ", "Lot", out var filters, out var errors));
        Assert.Empty(errors);
        var query = filters.Apply(cards.Where(x => x.TenantId == tenant && x.ItemKind == StockItemKind.Goods && x.IsActive));
        Assert.Equal(2, query.Count());
        Assert.Equal("02A", query.OrderBy(x => x.Code).Skip(1).Take(1).Single().Code);
    }

    [Theory]
    [InlineData("None", InventoryTrackingMode.None)]
    [InlineData("lot", InventoryTrackingMode.Lot)]
    [InlineData("Serial", InventoryTrackingMode.Serial)]
    [InlineData(" ", null)]
    public void Accepts_explicit_named_modes_or_omission(string input, InventoryTrackingMode? expected)
    {
        Assert.True(InventoryStockBalanceFilters.TryParse(" ", input, out var filters, out var errors));
        Assert.Empty(errors);
        Assert.Null(filters.Category);
        Assert.Equal(expected, filters.TrackingMode);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("2")]
    [InlineData("Lot, Serial")]
    [InlineData("unknown")]
    public void Rejects_invalid_parameters_instead_of_silently_removing_the_filter(string input)
    {
        Assert.False(InventoryStockBalanceFilters.TryParse(new string('X', 121), input, out _, out var errors));
        Assert.Contains("category", errors.Keys);
        Assert.Contains("trackingMode", errors.Keys);
    }
}
