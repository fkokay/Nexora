using AIERP.Platform.Application;
using AIERP.Platform.Domain;

namespace AIERP.Platform.UnitTests;

public sealed class ServiceStockItemValidationTests
{
    private static StockItemWriteRequest Service(Action<Dictionary<string, object?>>? _ = null) =>
        new("SRV-1", "Montaj hizmeti", null, "SAAT", ItemKind: StockItemKind.Service);

    [Fact]
    public void Goods_is_the_default_kind_and_stays_valid()
    {
        var request = new StockItemWriteRequest("MAT-1", "Malzeme", null);
        Assert.Equal(StockItemKind.Goods, request.ItemKind);
        Assert.Null(InventoryValidation.Validate(request));
    }

    [Fact]
    public void Accepts_a_plain_service_card()
    {
        Assert.Null(InventoryValidation.Validate(Service()));
    }

    [Theory]
    [InlineData(InventoryTrackingMode.Lot)]
    [InlineData(InventoryTrackingMode.Serial)]
    public void Service_cannot_use_lot_or_serial_tracking(InventoryTrackingMode mode)
    {
        var errors = InventoryValidation.Validate(Service() with { TrackingMode = mode });
        Assert.NotNull(errors);
        Assert.Contains("trackingMode", errors!.Keys);
    }

    [Fact]
    public void Service_cannot_have_variants()
    {
        var errors = InventoryValidation.Validate(Service() with
        {
            Variants = [new StockItemVariantWriteRequest("SRV-1-A", "Varyant", null, new Dictionary<string, string> { ["Beden"] = "L" })]
        });
        Assert.NotNull(errors);
        Assert.Contains("variants", errors!.Keys);
    }

    [Fact]
    public void Service_cannot_carry_stock_levels()
    {
        Assert.Contains("minimumStock", InventoryValidation.Validate(Service() with { MinimumStock = 5m })!.Keys);
        Assert.Contains("minimumStock", InventoryValidation.Validate(Service() with { ReorderPoint = 3m })!.Keys);
        Assert.Contains("minimumStock", InventoryValidation.Validate(Service() with { SafetyStock = 1m })!.Keys);
    }

    [Fact]
    public void Service_cannot_carry_weights_or_dimensions()
    {
        Assert.Contains("netWeight", InventoryValidation.Validate(Service() with { NetWeight = 2m })!.Keys);
        Assert.Contains("netWeight", InventoryValidation.Validate(Service() with { Height = 10m })!.Keys);
    }

    [Fact]
    public void Service_keeps_pricing_tax_and_account_fields()
    {
        Assert.Null(InventoryValidation.Validate(Service() with
        {
            SalesListPrice = 750m, PurchaseListPrice = 500m, SalesVatPercent = 20m, SalesAccountCode = "600.01", CostAccountCode = "740.01"
        }));
    }

    [Fact]
    public void Goods_may_still_carry_stock_levels_and_dimensions()
    {
        Assert.Null(InventoryValidation.Validate(new StockItemWriteRequest("MAT-1", "Malzeme", null, MinimumStock: 5m, NetWeight: 2m, Height: 10m)));
    }

    [Fact]
    public void Rejects_an_undefined_item_kind()
    {
        var errors = InventoryValidation.Validate(Service() with { ItemKind = (StockItemKind)9 });
        Assert.Contains("itemKind", errors!.Keys);
    }
}
