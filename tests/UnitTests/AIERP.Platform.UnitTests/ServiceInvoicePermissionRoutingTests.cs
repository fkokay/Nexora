using AIERP.Platform.Application;
using Xunit;

namespace AIERP.Platform.UnitTests;

/// <summary>"Hizmet faturası kes" siparişin altındaki bir yoldur ama fatura yaratır: sipariş değil fatura izni ister.</summary>
public sealed class ServiceInvoicePermissionRoutingTests
{
    [Theory]
    [InlineData("sales", "erp.sales-invoices")]
    [InlineData("purchasing", "erp.purchase-invoices")]
    public void Order_service_invoice_resolves_to_invoice_create(string module, string resourceType)
    {
        var id = Guid.NewGuid();
        var resolved = PlatformPermissionCatalog.TryResolve($"/api/{module}/orders/{id}/service-invoice", "POST", $"/api/{module}/orders/{{id:guid}}/service-invoice",
            new Dictionary<string, string?> { ["id"] = id.ToString() }, Guid.NewGuid(), Guid.NewGuid(), "TenantUser", out var permission);
        Assert.True(resolved);
        Assert.Equal(resourceType, permission!.Permission.ResourceType);
        Assert.Equal("create", permission.Permission.Action);
    }
}
