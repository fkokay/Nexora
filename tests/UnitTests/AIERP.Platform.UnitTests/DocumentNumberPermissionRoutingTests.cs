using AIERP.Platform.Application;

namespace AIERP.Platform.UnitTests;

public sealed class DocumentNumberPermissionRoutingTests
{
    [Theory]
    [InlineData("GET", "/api/document-number-templates/", "/api/document-number-templates/")]
    [InlineData("PUT", "/api/document-number-templates/", "/api/document-number-templates/")]
    [InlineData("POST", "/api/document-number-templates/preview", "/api/document-number-templates/preview")]
    public void Document_number_template_routes_resolve_to_the_company_numbering_permission(
        string method, string path, string routePattern)
    {
        var resolved = PlatformPermissionCatalog.TryResolve(path, method, routePattern,
            new Dictionary<string, string?>(), Guid.NewGuid(), Guid.NewGuid(), "TenantAdmin", out var permission);

        Assert.True(resolved);
        Assert.NotNull(permission);
        Assert.Equal("erp.document-number-templates", permission.Permission.ResourceType);
        Assert.Equal(method == "GET" || method == "POST" ? "erp.document-number-templates.read"
            : "erp.document-number-templates.update", permission.Permission.Code);
    }
}
