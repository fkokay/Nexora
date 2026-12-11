using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class TenantCleanupPreflightTests
{
    [Fact]
    public void Only_an_explicit_test_designation_changes_the_existing_idempotency_payload()
    {
        var original = TenantProvisioningRequestNormalizer.Normalize("Test Firma", "test-firma", "TRY",
            "admin@example.invalid", "Yönetici", "service");
        var ordinary = TenantProvisioningRequestNormalizer.Normalize("Test Firma", "test-firma", "TRY",
            "admin@example.invalid", "Yönetici", "service", isTest: false);
        var test = TenantProvisioningRequestNormalizer.Normalize("Test Firma", "test-firma", "TRY",
            "admin@example.invalid", "Yönetici", "service", isTest: true);

        Assert.False(original.IsTest);
        Assert.Equal(JsonSerializer.Serialize(original), JsonSerializer.Serialize(ordinary));
        Assert.DoesNotContain("IsTest", JsonSerializer.Serialize(ordinary));
        Assert.True(JsonSerializer.SerializeToElement(test).GetProperty("IsTest").GetBoolean());
        Assert.False(new Tenant().IsTest);
    }

    [Fact]
    public async Task Preflight_is_platform_admin_only_read_only_and_never_authorizes_deletion()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var subDb = Guid.NewGuid().ToString();
        builder.Services.AddDbContext<PlatformDbContext>(opts => opts.UseInMemoryDatabase(subDb));
        builder.Services.AddAuthentication("fixture").AddScheme<AuthenticationSchemeOptions, FixtureAuth>("fixture", _ => { });
        builder.Services.AddAuthorization(options => options.AddPolicy("PlatformSuperAdmin",
            policy => policy.RequireAuthenticatedUser().RequireClaim("platform_role", "PlatformSuperAdmin")));
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapTenantProvisioningEndpoints();
        await app.StartAsync();

        var ordinary = new Tenant { Name = "Test Firma", Slug = "test-firma" };
        var test = new Tenant { Name = "Geçici", Slug = "gecici", IsTest = true, IsActive = false };
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
        db.Tenants.AddRange(ordinary, test);
        db.TenantProvisioningJobs.Add(new TenantProvisioningJob { TenantId = test.Id, Status = TenantProvisioningJobStatus.Running });
        await db.SaveChangesAsync();
        var auditIds = await db.AuditEvents.OrderBy(x => x.Id).Select(x => x.Id).ToArrayAsync();

        using var client = app.GetTestClient();
        static string Path(Guid id) => $"/api/platform/tenants/{id:D}/cleanup-preflight";

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Path(test.Id))).StatusCode);
        client.DefaultRequestHeaders.Add("X-Fixture-Role", "TenantAdmin");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(Path(test.Id))).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Fixture-Role");
        client.DefaultRequestHeaders.Add("X-Fixture-Role", "PlatformSuperAdmin");
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Path(Guid.NewGuid()))).StatusCode);
        Assert.Equal(HttpStatusCode.MethodNotAllowed, (await client.DeleteAsync(Path(test.Id))).StatusCode);

        var unmarked = await client.GetFromJsonAsync<Preview>(Path(ordinary.Id));
        Assert.NotNull(unmarked);
        Assert.False(unmarked.IsTest);
        Assert.False(unmarked.CanDelete);
        Assert.Equal(new[] { "not_explicitly_designated_test", "company_active", "cleanup_execution_unavailable" }, unmarked.Blockers);

        using var response = await client.GetAsync(Path(test.Id));
        response.EnsureSuccessStatusCode();
        Assert.True(response.Headers.CacheControl?.NoStore);
        var marked = await response.Content.ReadFromJsonAsync<Preview>();
        Assert.NotNull(marked);
        Assert.True(marked.IsTest);
        Assert.False(marked.CanDelete);
        Assert.Equal(new[] { "provisioning_in_progress", "cleanup_execution_unavailable" }, marked.Blockers);

        Assert.Equal(2, await db.Tenants.CountAsync());
        Assert.Single(await db.TenantProvisioningJobs.ToListAsync());
        Assert.Equal(auditIds, await db.AuditEvents.OrderBy(x => x.Id).Select(x => x.Id).ToArrayAsync());
    }

    private sealed record Preview(bool IsTest, bool CanDelete, string[] Blockers);

    private sealed class FixtureAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var role = Request.Headers["X-Fixture-Role"].ToString();
            if (role.Length == 0) return Task.FromResult(AuthenticateResult.NoResult());
            var identity = new ClaimsIdentity([new Claim("platform_role", role)], Scheme.Name);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }
    }
}
