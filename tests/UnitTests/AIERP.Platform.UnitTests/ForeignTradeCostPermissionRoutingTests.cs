using AIERP.Platform.Application;

namespace AIERP.Platform.UnitTests;

public sealed class ForeignTradeCostPermissionRoutingTests
{
    [Theory]
    [InlineData("POST", "/api/foreign-trade/cases/{id:guid}/cost-links")]
    [InlineData("POST", "/api/foreign-trade/cases/{id:guid}/cost-links/{costLineId:guid}/unlink")]
    [InlineData("POST", "/api/foreign-trade/cases/{id:guid}/cost-distributions")]
    [InlineData("POST", "/api/foreign-trade/cases/{id:guid}/cost-distributions/{distributionId:guid}/reverse")]
    public void Cost_writes_resolve_to_foreign_trade_execute(string method, string route)
    {
        AssertResolved(method, route, "erp.foreign-trade.execute");
    }

    [Theory]
    [InlineData("/api/foreign-trade/cases/{id:guid}/costs")]
    [InlineData("/api/foreign-trade/cost-candidates")]
    public void Cost_reads_resolve_to_foreign_trade_read(string route)
    {
        AssertResolved("GET", route, "erp.foreign-trade.read");
    }

    private static void AssertResolved(string method, string route, string expected)
    {
        var path = route.Replace("{id:guid}", "00000000-0000-0000-0000-000000000001")
            .Replace("{costLineId:guid}", "00000000-0000-0000-0000-000000000002")
            .Replace("{distributionId:guid}", "00000000-0000-0000-0000-000000000003");
        var resolved = PlatformPermissionCatalog.TryResolve(path, method, route, new Dictionary<string, string?>(), Guid.NewGuid(), Guid.NewGuid(), "TenantUser", out var permission);
        Assert.True(resolved);
        Assert.Equal(expected, permission!.Permission.Code);
    }
}
