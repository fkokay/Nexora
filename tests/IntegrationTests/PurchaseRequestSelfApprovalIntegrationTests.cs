using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using AIERP.Api;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace AIERP.Api.IntegrationTests;

/// <summary>
/// Satınalma talebinde öz-onay engeli: talebi açan kullanıcı (yönetici olsa da) kendi talebini onaylayamaz
/// veya reddedemez; karar başka bir yetkili kullanıcıya kalır. İK izin talebindeki kuralla aynıdır.
/// </summary>
public sealed class PurchaseRequestSelfApprovalIntegrationTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Requester_cannot_decide_own_purchase_request(bool approved)
    {
        var tenantId = Guid.NewGuid();
        var requesterId = Guid.NewGuid();
        var requestId = Guid.NewGuid();
        await using var factory = new PurchaseRequestApiFactory();
        await SeedTenantCatalogAsync(factory, tenantId);
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.PurchaseRequests.Add(new PurchaseRequest
            {
                Id = requestId, TenantId = tenantId, RequestedByUserId = requesterId, Code = "PR-SELF-1",
                RequestDate = new DateOnly(2026, 11, 13), Description = "Öz-onay denemesi", Status = PurchaseRequestStatus.Submitted
            });
            await db.SaveChangesAsync();
        }

        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-User", requesterId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-Role", "TenantAdmin");

        using var response = await client.PostAsJsonAsync($"/api/purchasing/requests/{requestId:D}/decision",
            new { approved, note = approved ? null : "Kendi talebimi reddediyorum" });
        await AssertStatusCodeAsync(HttpStatusCode.Conflict, response);
        Assert.Contains("kendi talebini", await response.Content.ReadAsStringAsync());

        await using var verify = factory.Services.CreateAsyncScope();
        var verifyDb = verify.ServiceProvider.GetRequiredService<TenantDbContext>();
        var stored = await verifyDb.PurchaseRequests.AsNoTracking().SingleAsync(x => x.Id == requestId);
        Assert.Equal(PurchaseRequestStatus.Submitted, stored.Status);
        Assert.Null(stored.ReviewedByUserId);
        Assert.False(await verifyDb.AuditEvents.AnyAsync(x => x.TenantId == tenantId && x.Action.StartsWith("purchase-request.")));
    }

    [Fact]
    public async Task Purchase_submission_enforces_current_company_supplier_and_estimate_policy()
    {
        var tenantId = Guid.NewGuid();
        var userId = Guid.NewGuid();
        var stockId = Guid.NewGuid();
        var customerId = Guid.NewGuid();
        var supplierId = Guid.NewGuid();
        var otherProjectId = Guid.NewGuid();
        await using var factory = new PurchaseRequestApiFactory();
        await SeedTenantCatalogAsync(factory, tenantId);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString());
        client.DefaultRequestHeaders.Add("X-Test-User", userId.ToString());
        const string policyRoute = "/api/settings/request-entry-policy";
        const string purchaseRoute = "/api/purchasing/requests/";
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync(policyRoute,
            new { salesCustomerRequired = true, salesEstimatedUnitPriceRequired = false,
                purchaseSupplierRequired = true, purchaseEstimatedUnitPriceRequired = true, purchaseProjectRequired = true })).StatusCode);
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.CustomerAccounts.Add(new CustomerAccount { TenantId = tenantId, Id = customerId, Code = "M-1007",
                Name = "Defne Perakende", IsActive = true, Type = CounterpartyType.Customer });
            db.CustomerAccounts.Add(new CustomerAccount { TenantId = tenantId, Id = supplierId, Code = "T-1007",
                Name = "Ihlamur Endüstri", IsActive = true, Type = CounterpartyType.Supplier });
            db.OperationalProjects.Add(new OperationalProject { TenantId = Guid.NewGuid(), Id = otherProjectId, Code = "DIS-1007",
                Name = "Başka firmanın projesi", Status = OperationalProjectStatus.Active });
            await db.SaveChangesAsync();
        }

        object Body(Guid? supplier, decimal? estimatedPrice, Guid? project = null) => new
        {
            code = "PR-POLICY-1", requestDate = "2026-12-17", description = "Palet donanımı",
            preferredSupplierId = supplier, projectId = project, lines = new[] { new { stockItemId = stockId, quantity = 2, estimatedUnitPrice = estimatedPrice } }
        };
        using var missing = await client.PostAsJsonAsync(purchaseRoute, Body(null, null));
        await AssertStatusCodeAsync(HttpStatusCode.BadRequest, missing);
        using var missingDocument = JsonDocument.Parse(await missing.Content.ReadAsStringAsync());
        var errors = missingDocument.RootElement.GetProperty("errors");
        Assert.True(errors.TryGetProperty("preferredSupplierId", out _));
        Assert.True(errors.TryGetProperty("projectId", out _));
        Assert.True(errors.TryGetProperty("lines[0].estimatedUnitPrice", out _));

        using var emptyProject = await client.PostAsJsonAsync(purchaseRoute, Body(customerId, 0m, Guid.Empty));
        await AssertStatusCodeAsync(HttpStatusCode.BadRequest, emptyProject);
        using var emptyProjectDocument = JsonDocument.Parse(await emptyProject.Content.ReadAsStringAsync());
        Assert.True(emptyProjectDocument.RootElement.GetProperty("errors").TryGetProperty("projectId", out _));

        using var invalidSupplier = await client.PostAsJsonAsync(purchaseRoute, Body(customerId, 0m, Guid.NewGuid()));
        await AssertStatusCodeAsync(HttpStatusCode.BadRequest, invalidSupplier);
        using var invalidDocument = JsonDocument.Parse(await invalidSupplier.Content.ReadAsStringAsync());
        var invalidErrors = invalidDocument.RootElement.GetProperty("errors");
        Assert.True(invalidErrors.TryGetProperty("preferredSupplierId", out _));
        Assert.False(invalidErrors.TryGetProperty("lines[0].estimatedUnitPrice", out _));

        using var otherProject = await client.PostAsJsonAsync(purchaseRoute, Body(supplierId, 0m, otherProjectId));
        await AssertStatusCodeAsync(HttpStatusCode.BadRequest, otherProject);
        using var projectDocument = JsonDocument.Parse(await otherProject.Content.ReadAsStringAsync());
        Assert.True(projectDocument.RootElement.GetProperty("errors").TryGetProperty("projectId", out _));

        await using var verify = factory.Services.CreateAsyncScope();
        var verifyDb = verify.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.Empty(await verifyDb.PurchaseRequests.ToListAsync());
    }

    private static async Task AssertStatusCodeAsync(HttpStatusCode expected, HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected,
            $"Expected {(int)expected} {expected}, received {(int)response.StatusCode} {response.StatusCode}. Response: {body}");
    }

    private static async Task SeedTenantCatalogAsync(PurchaseRequestApiFactory factory, Guid tenantId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
        var tenant = new Tenant
        {
            Id = tenantId,
            Name = "Synthetic purchase tenant",
            Slug = $"synthetic-{tenantId:N}"
        };
        db.Tenants.Add(tenant);
        db.TenantDatabaseCatalog.Add(new TenantDatabaseCatalogEntry
        {
            TenantId = tenantId,
            Tenant = tenant,
            DatabaseName = $"AIERPTenant_{tenantId:N}",
            State = TenantDatabaseProvisioningState.Ready
        });
        await db.SaveChangesAsync();
    }

    private sealed class PurchaseRequestApiFactory : WebApplicationFactory<ApiEntryPointMarker>
    {
        private readonly string _databaseName = $"purchase-request-decision-{Guid.NewGuid():N}";

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment(Environments.Production);
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<PlatformDbContext>();
                services.RemoveAll<DbContextOptions<PlatformDbContext>>();
                services.RemoveAll<IDbContextOptionsConfiguration<PlatformDbContext>>();
                services.AddDbContext<PlatformDbContext>(options => options.UseInMemoryDatabase(_databaseName));
                services.RemoveAll<TenantDbContext>();
                services.RemoveAll<DbContextOptions<TenantDbContext>>();
                services.RemoveAll<IDbContextOptionsConfiguration<TenantDbContext>>();
                services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase($"{_databaseName}-tenant"));
                services.RemoveAll<ITenantSqlCredentialReader>();
                services.AddSingleton<ITenantSqlCredentialReader, PurchaseRequestTenantCredentialReader>();
                services.AddAuthentication(options =>
                {
                    options.DefaultAuthenticateScheme = PurchaseRequestTestAuthenticationHandler.SchemeName;
                    options.DefaultChallengeScheme = PurchaseRequestTestAuthenticationHandler.SchemeName;
                    options.DefaultForbidScheme = PurchaseRequestTestAuthenticationHandler.SchemeName;
                }).AddScheme<AuthenticationSchemeOptions, PurchaseRequestTestAuthenticationHandler>(
                    PurchaseRequestTestAuthenticationHandler.SchemeName, _ => { });
                services.PostConfigure<AuthorizationOptions>(options =>
                    options.DefaultPolicy = new AuthorizationPolicyBuilder(PurchaseRequestTestAuthenticationHandler.SchemeName)
                        .RequireAuthenticatedUser().Build());
                foreach (var worker in services.Where(x => x.ServiceType == typeof(IHostedService)
                             && x.ImplementationType?.Name is "IntegrationOperationWorker" or "AuditRetentionWorker" or "TcmbExchangeRateWorker").ToArray())
                    services.Remove(worker);
            });
        }

        protected override IHost CreateHost(IHostBuilder builder)
        {
            builder.ConfigureHostConfiguration(configuration => configuration.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["Authentication:SigningKey"] = "synthetic-purchase-request-auth-signing-key-32-bytes",
                    ["Authentication:Issuer"] = "AIERP",
                    ["Authentication:Audience"] = "AIERP",
                    ["PluginHost:SigningKey"] = "synthetic-purchase-request-plugin-signing-key-32-bytes",
                    ["PluginHost:BaseUrl"] = "http://plugin-host.invalid",
                    ["ConnectionStrings:Platform"] = "Server=localhost;Database=unused;User Id=test;Password=test;TrustServerCertificate=True",
                    ["ConnectionStrings:Tenant"] = "Server=localhost;Database=unused;User Id=test;Password=test;TrustServerCertificate=True",
                    ["ConnectionStrings:AIStudio"] = "Server=localhost;Database=unused;User Id=test;Password=test;TrustServerCertificate=True",
                    ["Database:SeparationEnabled"] = "true",
                    ["Database:ApplyMigrationsOnStartup"] = "false",
                    ["Vault:Address"] = "https://vault.test",
                    ["Vault:TenantSqlCredentialReader:RoleId"] = "purchase-request-test-role",
                    ["Vault:TenantSqlCredentialReader:SecretId"] = "purchase-request-test-secret",
                    ["AI:SettingsEncryptionKey"] = Convert.ToBase64String(Enumerable.Range(1, 32).Select(x => (byte)x).ToArray()),
                    ["AI:LiveEvaluation:Enabled"] = "false"
                }));
            return base.CreateHost(builder);
        }

        private sealed class PurchaseRequestTestAuthenticationHandler(
            IOptionsMonitor<AuthenticationSchemeOptions> options,
            ILoggerFactory logger,
            UrlEncoder encoder)
            : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
        {
            public const string SchemeName = "purchase-request-decision-test";

            protected override Task<AuthenticateResult> HandleAuthenticateAsync()
            {
                if (!Guid.TryParse(Request.Headers["X-Test-Tenant"], out var tenantId)
                    || !Guid.TryParse(Request.Headers["X-Test-User"], out var userId))
                    return Task.FromResult(AuthenticateResult.NoResult());

                var claims = new[]
                {
                    new Claim("tenant_id", tenantId.ToString("D")),
                    new Claim("sub", userId.ToString("D")),
                    new Claim("role", Request.Headers["X-Test-Role"].FirstOrDefault() ?? "TenantAdmin")
                };
                var identity = new ClaimsIdentity(claims, Scheme.Name);
                return Task.FromResult(AuthenticateResult.Success(
                    new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
            }
        }

        private sealed class PurchaseRequestTenantCredentialReader : ITenantSqlCredentialReader
        {
            public Task<TenantSqlCredential> ReadAsync(Guid tenantId, TenantSqlDatabaseComponent component,
                string secretReference, CancellationToken cancellationToken = default)
            {
                Assert.Equal(TenantSqlCredentialPath.ForTenant(tenantId, component), secretReference);
                var userName = component switch
                {
                    TenantSqlDatabaseComponent.Erp => $"aierp_t_{tenantId:N}",
                    TenantSqlDatabaseComponent.AiStudio => $"aierp_s_{tenantId:N}",
                    _ => throw new ArgumentOutOfRangeException(nameof(component))
                };
                return Task.FromResult(new TenantSqlCredential(
                    TenantSqlCredentialPath.DatabaseName(tenantId, component), userName, "synthetic-password", 1));
            }
        }
    }
}
