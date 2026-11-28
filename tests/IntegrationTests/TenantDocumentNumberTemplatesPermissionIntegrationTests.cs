using System.Net;
using System.Security.Claims;
using System.Text.Encodings.Web;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class TenantDocumentNumberTemplatesPermissionIntegrationTests
{
    private static readonly Guid TenantId = Guid.Parse("8b9dc897-7587-4f7e-9ec8-d3f25bba3282");
    private static readonly Guid AdminId = Guid.Parse("1a198e93-39ec-4e4c-8f79-25ea05eae57e");
    private static readonly Guid UserId = Guid.Parse("2b2a9fa4-a0a5-4507-a429-f0d9061af419");

    [Fact]
    public async Task Tenant_admin_can_read_templates_but_tenant_user_is_denied_by_default()
    {
        var platformName = $"document-number-permission-platform-{Guid.NewGuid():N}";
        var tenantName = $"document-number-permission-tenant-{Guid.NewGuid():N}";
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase(platformName));
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(tenantName));
        builder.Services.AddScoped<IPlatformPermissionAuthorizer, PlatformPermissionAuthorizer>();
        builder.Services.AddAuthentication(TestAuthHandler.SchemeName).AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        builder.Services.AddAuthorization(options => options.DefaultPolicy = new AuthorizationPolicyBuilder(TestAuthHandler.SchemeName)
            .RequireAuthenticatedUser().AddRequirements(new CatalogPermissionRequirement()).Build());
        builder.Services.AddScoped<IAuthorizationHandler, CatalogPermissionHandler>();
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapTenantDocumentNumbering();
        await app.StartAsync();

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            db.Tenants.Add(new Tenant { Id = TenantId, Name = "Permission test", Slug = "permission-test" });
            db.Users.AddRange(
                new AppUser { Id = AdminId, Email = "admin@test.local", DisplayName = "Admin" },
                new AppUser { Id = UserId, Email = "user@test.local", DisplayName = "User" });
            db.TenantMemberships.AddRange(
                new TenantMembership { TenantId = TenantId, UserId = AdminId, Role = "TenantAdmin" },
                new TenantMembership { TenantId = TenantId, UserId = UserId, Role = "TenantUser" });
            await db.SaveChangesAsync();
        }

        using var client = app.GetTestClient();
        using var adminRequest = Request(AdminId, "TenantAdmin");
        using var adminResponse = await client.SendAsync(adminRequest);
        using var userRequest = Request(UserId, "TenantUser");
        using var userResponse = await client.SendAsync(userRequest);

        Assert.Equal(HttpStatusCode.OK, adminResponse.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, userResponse.StatusCode);
    }

    private static HttpRequestMessage Request(Guid userId, string role)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/document-number-templates/");
        request.Headers.Add("X-Test-User", userId.ToString("D"));
        request.Headers.Add("X-Test-Role", role);
        return request;
    }

    private sealed class CatalogPermissionRequirement : IAuthorizationRequirement;

    private sealed class CatalogPermissionHandler(IPlatformPermissionAuthorizer authorizer)
        : AuthorizationHandler<CatalogPermissionRequirement>
    {
        protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, CatalogPermissionRequirement requirement)
        {
            if (context.Resource is not HttpContext http
                || !Guid.TryParse(context.User.FindFirstValue("tenant_id"), out var tenantId)
                || !Guid.TryParse(context.User.FindFirstValue("sub"), out var userId)) return;
            var role = context.User.FindFirstValue("role");
            if (string.IsNullOrWhiteSpace(role)) return;
            var route = (http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "";
            if (!PlatformPermissionCatalog.TryResolve(http.Request.Path.Value ?? "", http.Request.Method,
                    route, http.Request.RouteValues.ToDictionary(x => x.Key, x => x.Value?.ToString()),
                    tenantId, userId, role, out var permission) || permission is null) return;
            if (await authorizer.IsAllowedAsync(tenantId, userId, role, permission, http.RequestAborted))
                context.Succeed(requirement);
        }
    }

    private sealed class TestAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        public const string SchemeName = "document-number-test";

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Guid.TryParse(Request.Headers["X-Test-User"], out var userId)) return Task.FromResult(AuthenticateResult.NoResult());
            var claims = new[]
            {
                new Claim("tenant_id", TenantId.ToString("D")),
                new Claim("sub", userId.ToString("D")),
                new Claim("role", Request.Headers["X-Test-Role"].ToString())
            };
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(
                new ClaimsPrincipal(new ClaimsIdentity(claims, SchemeName)), SchemeName)));
        }
    }
}
