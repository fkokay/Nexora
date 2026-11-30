using System.Net;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class ForeignTradeCostEndpointsIntegrationTests
{
    [Fact]
    public async Task Cost_routes_require_permission()
    {
        var tenantId = Guid.NewGuid();
        var databaseName = $"foreign-trade-costs-{Guid.NewGuid():N}";
        var tenant = new Tenant { Id = tenantId, Name = "Trade costs", Slug = $"trade-costs-{tenantId:N}" };
        var userId = Guid.Parse("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(databaseName));
        builder.Services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase($"{databaseName}-platform"));
        builder.Services.AddScoped<IPlatformPermissionAuthorizer, PlatformPermissionAuthorizer>();
        builder.Services.AddAuthentication("trade-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("trade-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization(); app.MapForeignTradeEndpoints();
        await app.StartAsync();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            var platformTenant = new Tenant { Id = tenantId, Name = tenant.Name, Slug = tenant.Slug, IsActive = true };
            var user = new AppUser { Id = userId, Email = "trade-user@example.invalid", DisplayName = "Trade User", IsActive = true };
            db.Tenants.Add(platformTenant); db.Users.Add(user);
            db.TenantMemberships.Add(new TenantMembership { TenantId = tenantId, UserId = userId, Tenant = platformTenant, User = user, Role = "TenantUser" });
            await db.SaveChangesAsync();
        }
        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-User", userId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        using var response = await client.GetAsync("/api/foreign-trade/cost-candidates");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}
