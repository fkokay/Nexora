using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class TenantLifecycleIntegrationTests
{
    [Fact]
    public async Task A_platform_admin_can_remove_and_restore_any_own_platform_company_without_erasing_data_or_reviving_sessions()
    {
        await using var f = await Fixture.StartAsync();
        var preview = await f.PreviewAsync(f.Target);
        Assert.Equal("archive", preview.Action);
        Assert.Empty(preview.Blockers);
        Assert.False(preview.IsTest); // the regular/demo designation is deliberately not required
        Assert.False(string.IsNullOrEmpty(preview.ConfirmationToken));

        Assert.Equal(HttpStatusCode.BadRequest, (await f.ChangeAsync(f.Target, "archive", preview, "typo")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await f.ChangeAsync(f.Neighbor, "archive", preview, "adjacent")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.ChangeAsync(f.Target, "archive", preview, "nexora-demo")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await f.ChangeAsync(f.Target, "archive", preview, "nexora-demo")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await f.Client.PostAsync(Path(f.Target) + "/provisioning/retry", null)).StatusCode);

        var current = await f.Client.GetFromJsonAsync<Summary[]>("/api/platform/tenants");
        Assert.Equal(f.Neighbor, Assert.Single(current!).Id);
        var accessible = await f.Client.GetFromJsonAsync<Summary[]>("/api/auth/tenants");
        Assert.Equal(f.Neighbor, Assert.Single(accessible!).Id);
        var archived = await f.Client.GetFromJsonAsync<Summary[]>("/api/platform/tenants?archived=true");
        var row = Assert.Single(archived!);
        Assert.Equal(f.Target, row.Id);
        Assert.NotNull(row.ArchivedAt);
        Assert.False(row.IsActive);

        await f.WithDb(async db =>
        {
            Assert.False((await db.Tenants.FindAsync(f.Target))!.IsActive);
            Assert.True((await db.Tenants.FindAsync(f.Neighbor))!.IsActive);
            Assert.Equal(TenantDatabaseProvisioningState.Archived, (await db.TenantDatabaseCatalog.FindAsync(f.Target))!.State);
            Assert.Equal(TenantDatabaseProvisioningState.Archived, (await db.DatabaseSeparationComponentStates.FindAsync(TenantDatabaseRouting.StudioComponentKey(f.Target)))!.State);
            Assert.Equal(TenantDatabaseProvisioningState.Ready, (await db.TenantDatabaseCatalog.FindAsync(f.Neighbor))!.State);
            Assert.Equal("Keep me", (await db.TenantCompanyProfiles.FindAsync(f.Target))!.LegalName);
            Assert.Equal(2, await db.TenantMemberships.CountAsync());
            Assert.NotNull((await db.PlatformRefreshSessions.SingleAsync(s => s.TenantId == f.Target)).RevokedAt);
            Assert.Null((await db.PlatformRefreshSessions.SingleAsync(s => s.TenantId == f.Neighbor)).RevokedAt);
            Assert.Null((await db.PlatformAdminRefreshSessions.FindAsync(f.PlatformSession))!.RevokedAt);
            var erp = f.TenantRequest("/api/customers");
            await TenantDatabaseRouting.ResolveRequestAsync(erp, f.App.Services, "");
            Assert.True(erp.Items.ContainsKey("AIERP.TenantDatabaseUnavailable"));
            var studio = f.TenantRequest("/studio/projects");
            await TenantDatabaseRouting.ResolveAIStudioRequestAsync(studio, f.App.Services, "");
            Assert.True(studio.Items.ContainsKey("AIERP.AIStudioDatabaseUnavailable"));
        });

        preview = await f.PreviewAsync(f.Target);
        Assert.Equal("restore", preview.Action);
        Assert.Equal(HttpStatusCode.OK, (await f.ChangeAsync(f.Target, "restore", preview, "nexora-demo")).StatusCode);
        await f.WithDb(async db =>
        {
            Assert.True((await db.Tenants.FindAsync(f.Target))!.IsActive);
            Assert.Null((await db.Tenants.FindAsync(f.Target))!.ArchivedAt);
            Assert.Equal(TenantDatabaseProvisioningState.Ready, (await db.TenantDatabaseCatalog.FindAsync(f.Target))!.State);
            Assert.Equal(TenantDatabaseProvisioningState.Ready, (await db.DatabaseSeparationComponentStates.FindAsync(TenantDatabaseRouting.StudioComponentKey(f.Target)))!.State);
            Assert.NotNull((await db.PlatformRefreshSessions.SingleAsync(s => s.TenantId == f.Target)).RevokedAt);
            Assert.Equal(2, await db.AuditEvents.CountAsync(e => e.TenantId == f.Target && e.UserId == f.Actor
                && (e.Action == "tenant.company.archived" || e.Action == "tenant.company.restored")));
        });
        Assert.Equal(2, (await f.Client.GetFromJsonAsync<Summary[]>("/api/platform/tenants"))!.Length);
        Assert.Empty((await f.Client.GetFromJsonAsync<Summary[]>("/api/platform/tenants?archived=true"))!);
    }

    [Fact]
    public async Task A_provisioning_race_a_wrong_session_and_a_wrong_database_fail_closed()
    {
        await using var f = await Fixture.StartAsync();
        var preview = await f.PreviewAsync(f.Target);
        f.Client.DefaultRequestHeaders.Remove("X-Fixture-Authority");
        f.Client.DefaultRequestHeaders.Add("X-Fixture-Authority", "tenant");
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Client.GetAsync(Path(f.Target) + "/lifecycle-preview")).StatusCode);
        f.Client.DefaultRequestHeaders.Remove("X-Fixture-Authority");
        f.Client.DefaultRequestHeaders.Add("X-Fixture-Authority", "platform");

        await f.WithDb(async db =>
        {
            db.TenantProvisioningJobs.Add(new TenantProvisioningJob { TenantId = f.Target, Status = TenantProvisioningJobStatus.Running });
            db.IntegrationOperations.Add(new IntegrationOperation { TenantId = f.Target, Status = "AwaitingApproval" });
            (await db.TenantDatabaseCatalog.FindAsync(f.Neighbor))!.DatabaseName = TenantSqlCredentialPath.DatabaseName(f.Target, TenantSqlDatabaseComponent.Erp);
            await db.SaveChangesAsync();
        });
        Assert.Equal(HttpStatusCode.Conflict, (await f.ChangeAsync(f.Target, "archive", preview, "nexora-demo")).StatusCode);
        var blockers = (await f.PreviewAsync(f.Target)).Blockers;
        Assert.Contains("provisioning_in_progress", blockers);
        Assert.Contains("company_integration_in_progress", blockers);
        var neighbor = await f.PreviewAsync(f.Neighbor);
        Assert.Contains("company_catalog_identity_unknown", neighbor.Blockers);
        Assert.Null(neighbor.ConfirmationToken);
        await f.WithDb(async db =>
        {
            (await db.PlatformAdminRefreshSessions.FindAsync(f.PlatformSession))!.RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
        });
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Client.GetAsync(Path(f.Target) + "/lifecycle-preview")).StatusCode);
        await f.WithDb(async db => Assert.All(await db.Tenants.ToListAsync(), x => Assert.Null(x.ArchivedAt)));
    }

    [Fact]
    public async Task A_legacy_company_without_tenant_specific_catalogs_is_archived_without_touching_shared_data()
    {
        await using var f = await Fixture.StartAsync();
        await f.WithDb(async db =>
        {
            (await db.Tenants.FindAsync(f.Neighbor))!.IsActive = false; // removal leaves no selectable companies
            db.TenantDatabaseCatalog.Remove((await db.TenantDatabaseCatalog.FindAsync(f.Target))!);
            db.DatabaseSeparationComponentStates.Remove((await db.DatabaseSeparationComponentStates.FindAsync(TenantDatabaseRouting.StudioComponentKey(f.Target)))!);
            db.DatabaseSeparationComponentStates.Add(new DatabaseSeparationComponentState
            {
                Component = "AIStudio", DatabaseName = "AIERPStudio", State = TenantDatabaseProvisioningState.Ready
            });
            await db.SaveChangesAsync();
        });
        Assert.Equal(HttpStatusCode.OK, (await f.ChangeAsync(f.Target, "archive", await f.PreviewAsync(f.Target), "nexora-demo")).StatusCode);
        Assert.Empty((await f.Client.GetFromJsonAsync<Summary[]>("/api/auth/tenants"))!);
        Assert.Equal(f.Target, Assert.Single((await f.Client.GetFromJsonAsync<Summary[]>("/api/platform/tenants?archived=true"))!).Id);
        Assert.Equal(HttpStatusCode.OK, (await f.ChangeAsync(f.Target, "restore", await f.PreviewAsync(f.Target), "nexora-demo")).StatusCode);
        await f.WithDb(async db =>
        {
            Assert.True((await db.Tenants.FindAsync(f.Target))!.IsActive);
            Assert.Null(await db.TenantDatabaseCatalog.FindAsync(f.Target));
            Assert.Null(await db.DatabaseSeparationComponentStates.FindAsync(TenantDatabaseRouting.StudioComponentKey(f.Target)));
            Assert.Equal(TenantDatabaseProvisioningState.Ready, (await db.DatabaseSeparationComponentStates.FindAsync("AIStudio"))!.State);
        });
    }

    [Fact]
    public void Platform_schema_and_rollback_guard_generate_offline()
    {
        // Model and DDL generation do not open this deliberately non-routable SQL connection.
        using var db = new PlatformDbContext(new DbContextOptionsBuilder<PlatformDbContext>()
            .UseSqlServer("Server=127.0.0.1,1;Database=LifecycleModelOnly;Integrated Security=true;Connect Timeout=1")
            .Options);
        Assert.False(db.Database.HasPendingModelChanges());
        var migrator = db.GetService<IMigrator>();
        var expand = migrator.GenerateScript("20261210212000_AddTenantTestDesignation", "20261211113000_AddTenantArchive");
        Assert.Contains("ADD [ArchivedAt]", expand);
        Assert.Contains("ADD [ArchiveRevision]", expand);
        var rollback = migrator.GenerateScript("20261211113000_AddTenantArchive", "20261210212000_AddTenantTestDesignation");
        Assert.Contains("Restore archived companies", rollback);
        Assert.Contains("DROP COLUMN [ArchivedAt]", rollback);
    }

    private static string Path(Guid id) => $"/api/platform/tenants/{id:D}";
    private sealed record Preview(string Action, bool IsTest, string? ConfirmationToken, string[] Blockers);
    private sealed record Summary(Guid Id, bool IsActive, DateTimeOffset? ArchivedAt);

    private sealed class Fixture : IAsyncDisposable
    {
        public WebApplication App { get; private set; } = null!;
        public HttpClient Client { get; private set; } = null!;
        public Guid Actor { get; } = Guid.NewGuid();
        public Guid PlatformSession { get; } = Guid.NewGuid();
        public Guid Target { get; } = Guid.NewGuid();
        public Guid Neighbor { get; } = Guid.NewGuid();

        public static async Task<Fixture> StartAsync()
        {
            var f = new Fixture();
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            var name = Guid.NewGuid().ToString();
            builder.Services.AddDbContext<PlatformDbContext>(o => o.UseInMemoryDatabase(name)
                .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
            builder.Services.AddSingleton<IDataProtectionProvider>(new EphemeralDataProtectionProvider());
            builder.Services.AddSingleton(f);
            builder.Services.AddAuthentication("fixture").AddScheme<AuthenticationSchemeOptions, FixtureAuth>("fixture", _ => { });
            builder.Services.AddAuthorization(o => o.AddPolicy("PlatformSuperAdmin", p => p.RequireAuthenticatedUser().RequireClaim("platform_role", "PlatformSuperAdmin")));
            f.App = builder.Build();
            f.App.UseAuthentication();
            f.App.UseAuthorization();
            f.App.MapTenantProvisioningEndpoints();
            f.App.MapGroup("/api/auth").MapAccessibleTenantsEndpoint();
            await f.App.StartAsync();
            await f.WithDb(async db =>
            {
                db.Users.Add(new AppUser { Id = f.Actor, Email = "fixture-operator@example.invalid" });
                db.PlatformUserRoles.Add(new PlatformUserRole { UserId = f.Actor, Role = "PlatformSuperAdmin" });
                db.PlatformAdminRefreshSessions.Add(new PlatformAdminRefreshSession { Id = f.PlatformSession, UserId = f.Actor, ExpiresAt = DateTimeOffset.UtcNow.AddHours(1) });
                foreach (var (id, slug) in new[] { (f.Target, "nexora-demo"), (f.Neighbor, "adjacent") })
                {
                    db.Tenants.Add(new Tenant { Id = id, Name = slug, Slug = slug });
                    db.TenantMemberships.Add(new TenantMembership { TenantId = id, UserId = f.Actor, Role = "TenantAdmin" });
                    db.PlatformRefreshSessions.Add(new PlatformRefreshSession { TenantId = id, UserId = f.Actor, TokenHash = id.ToString(), ExpiresAt = DateTimeOffset.UtcNow.AddHours(1) });
                    db.TenantDatabaseCatalog.Add(new TenantDatabaseCatalogEntry { TenantId = id, DatabaseName = TenantSqlCredentialPath.DatabaseName(id, TenantSqlDatabaseComponent.Erp), State = TenantDatabaseProvisioningState.Ready });
                    db.DatabaseSeparationComponentStates.Add(new DatabaseSeparationComponentState { Component = TenantDatabaseRouting.StudioComponentKey(id), DatabaseName = TenantSqlCredentialPath.DatabaseName(id, TenantSqlDatabaseComponent.AiStudio), State = TenantDatabaseProvisioningState.Ready });
                }
                db.TenantCompanyProfiles.Add(new TenantCompanyProfile { TenantId = f.Target, LegalName = "Keep me" });
                await db.SaveChangesAsync();
            });
            f.Client = f.App.GetTestClient();
            f.Client.DefaultRequestHeaders.Add("X-Fixture-Authority", "platform");
            return f;
        }

        public async Task WithDb(Func<PlatformDbContext, Task> action)
        {
            await using var scope = App.Services.CreateAsyncScope();
            await action(scope.ServiceProvider.GetRequiredService<PlatformDbContext>());
        }

        public DefaultHttpContext TenantRequest(string requestPath)
        {
            var http = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("tenant_id", Target.ToString())], "fixture")) };
            http.Request.Path = requestPath;
            return http;
        }

        public async Task<Preview> PreviewAsync(Guid id) => (await Client.GetFromJsonAsync<Preview>(Path(id) + "/lifecycle-preview"))!;
        public Task<HttpResponseMessage> ChangeAsync(Guid id, string action, Preview preview, string typedSlug) =>
            Client.PostAsJsonAsync(Path(id) + "/" + action, new { preview.ConfirmationToken, typedSlug });

        public async ValueTask DisposeAsync()
        {
            Client.Dispose();
            await App.DisposeAsync();
        }
    }

    private sealed class FixtureAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger,
        UrlEncoder encoder, Fixture f) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var authority = Request.Headers["X-Fixture-Authority"].ToString();
            if (authority.Length == 0) return Task.FromResult(AuthenticateResult.NoResult());
            var claims = new List<Claim>
            {
                new("sub", f.Actor.ToString()), new("platform_role", "PlatformSuperAdmin"),
                new("session", authority == "tenant" ? "tenant" : "platform-admin"),
                new("platform_session_id", f.PlatformSession.ToString())
            };
            if (authority == "tenant") claims.Add(new Claim("tenant_id", f.Target.ToString()));
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(
                new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme.Name)), Scheme.Name)));
        }
    }
}
