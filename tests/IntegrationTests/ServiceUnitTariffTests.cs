extern alias Api;

using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class ServiceUnitTariffTests
{
    private static readonly Guid MainTenant = Guid.Parse("ab100000-0000-0000-0000-000000000001");
    private static readonly Guid OtherTenant = Guid.Parse("ab100000-0000-0000-0000-000000000002");
    private static readonly Guid ServiceId = Guid.Parse("ab100000-0000-0000-0000-000000000101");
    private static readonly Guid HourlyServiceId = Guid.Parse("ab100000-0000-0000-0000-000000000102");
    private static readonly Guid GoodsId = Guid.Parse("ab100000-0000-0000-0000-000000000103");
    private static readonly Guid OtherServiceId = Guid.Parse("ab100000-0000-0000-0000-000000000104");
    private static readonly Guid StaffAllowed = Guid.Parse("ab100000-0000-0000-0000-000000000201");
    private static readonly Guid StaffDenied = Guid.Parse("ab100000-0000-0000-0000-000000000202");
    private static readonly Guid AdminAllowed = Guid.Parse("ab100000-0000-0000-0000-000000000203");

    [Fact]
    public Task Hourly_and_daily_prices_belong_to_one_service_without_changing_its_base_or_stock() =>
        InFixture(async (app, client) =>
        {
            var before = await Get(client, ServiceId);
            Assert.Equal(("EA", "EUR", 25m, 40m), (before.BaseUnitCode, before.PriceCurrencyCode, before.BasePurchaseListPrice, before.BaseSalesListPrice));
            Assert.Equal(["GUN", "SAAT"], before.Options.Select(x => x.UnitCode));
            Assert.Empty(before.Tariffs);

            var put = await Save(client, ServiceId, before, new("SAAT", 25.7891m, 45.1234m), new("GUN", 0m, 99_999_999_999_999.9999m));
            Assert.True(put.IsSuccessStatusCode, await put.Content.ReadAsStringAsync());
            var response = await put.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("99999999999999.9999", response.GetProperty("tariffs")[0].GetProperty("salesListPrice").GetString());
            var saved = await Get(client, ServiceId);
            Assert.NotEqual(before.Version, saved.Version);
            Assert.All(saved.Tariffs, tariff => Assert.True(tariff.Applicable && tariff.PriceCurrencyCode == "EUR"));
            Assert.Equal((25.7891m, 45.1234m), Price(saved, "SAAT"));
            Assert.Equal((0m, 99_999_999_999_999.9999m), Price(saved, "GUN"));

            var otherBase = await Get(client, HourlyServiceId);
            Assert.Equal(["GUN"], otherBase.Options.Select(x => x.UnitCode));
            Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, HourlyServiceId, otherBase, new ServiceUnitTariffInput("SAAT", null, 85m))).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, ServiceId, saved,
                new ServiceUnitTariffInput("SAAT", -1m), new ServiceUnitTariffInput("GUN", 0.00001m))).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, ServiceId, saved,
                new ServiceUnitTariffInput("HUR", null, 10m))).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await Save(client, ServiceId, saved,
                new ServiceUnitTariffInput("SAAT", 1m), new ServiceUnitTariffInput("saat", 0m))).StatusCode);
            var unknown = new StringContent($$"""{"version":"{{saved.Version}}","tariffs":[{"unitCode":"SAAT","barcodes":["000130"]}]}""", Encoding.UTF8, "application/json");
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsync(Route(ServiceId), unknown)).StatusCode);
            Assert.Equal(HttpStatusCode.Conflict, (await Save(client, ServiceId, before, new ServiceUnitTariffInput("SAAT", 1m))).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await Save(client, ServiceId, saved, new ServiceUnitTariffInput("SAAT", null, 0m))).StatusCode);
            var after = await Get(client, ServiceId);
            Assert.Equal((null, 0m), Price(after, "SAAT"));
            Assert.Single(after.Tariffs);

            // With one optimistic version, competing edits must never both be accepted.
            Task<HttpResponseMessage> Quote(decimal amount) => Save(client, ServiceId, after, new ServiceUnitTariffInput("SAAT", null, amount));
            var changes = Environment.GetEnvironmentVariable("NEXORA_SERVICE_TARIFFS_SQL_INSTANCE") is not null
                ? await Task.WhenAll(Quote(47m), Quote(49m)) : [await Quote(47m), await Quote(49m)];
            Assert.Single(changes, result => result.StatusCode == HttpStatusCode.OK);
            Assert.Single(changes, result => result.StatusCode == HttpStatusCode.Conflict);
            Assert.Contains(Price(await Get(client, ServiceId), "SAAT").Item2, new decimal?[] { 47m, 49m });

            await using var scope = app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var stock = await db.StockItems.AsNoTracking().SingleAsync(x => x.Id == ServiceId);
            Assert.Equal((StockItemKind.Service, "EA", "EUR", 25m, 40m), (stock.ItemKind, stock.UnitCode, stock.PriceCurrencyCode, stock.PurchaseListPrice, stock.SalesListPrice));
            Assert.Empty(await db.StockItemUnitConversions.ToListAsync());
            Assert.Empty(await db.InventoryTransactions.ToListAsync());
            Assert.Empty(await db.JournalEntries.ToListAsync());
            Assert.Null(stock.Barcode);
        });

    [Fact]
    public Task Stale_currency_and_replaced_measurement_definition_require_explicit_removal() =>
        InFixture(async (app, client) =>
        {
            var original = await Get(client, ServiceId);
            Assert.Equal(HttpStatusCode.OK, (await Save(client, ServiceId, original, new ServiceUnitTariffInput("SAAT", 20m, 40m))).StatusCode);
            await using (var scope = app.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
                var stock = await db.StockItems.SingleAsync(x => x.Id == ServiceId);
                stock.PriceCurrencyCode = "TRY";
                await db.SaveChangesAsync();
            }
            var oldCurrency = await Get(client, ServiceId);
            var stale = Assert.Single(oldCurrency.Tariffs);
            Assert.Equal(("TRY", "EUR", false), (oldCurrency.PriceCurrencyCode, stale.PriceCurrencyCode, stale.Applicable));
            Assert.Equal(HttpStatusCode.Conflict, (await Save(client, ServiceId, oldCurrency, new ServiceUnitTariffInput("GUN", 700m))).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await Save(client, ServiceId, oldCurrency)).StatusCode);
            var clear = await Get(client, ServiceId);
            Assert.Empty(clear.Tariffs);
            Assert.Equal(HttpStatusCode.OK, (await Save(client, ServiceId, clear, new ServiceUnitTariffInput("SAAT", null, 700m))).StatusCode);
            await using (var scope = app.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
                var unit = await db.MeasureUnits.SingleAsync(x => x.TenantId == MainTenant && x.Code == "SAAT");
                db.MeasureUnits.Remove(unit);
                await db.SaveChangesAsync();
                db.MeasureUnits.Add(new MeasureUnit { TenantId = MainTenant, Code = "SAAT", Name = "Yeni saat tanımı", EInvoiceCode = "HUR" });
                await db.SaveChangesAsync();
            }
            var oldUnit = await Get(client, ServiceId);
            Assert.False(Assert.Single(oldUnit.Tariffs).Applicable);
            Assert.Equal(HttpStatusCode.Conflict, (await Save(client, ServiceId, oldUnit, new ServiceUnitTariffInput("SAAT", null, 800m))).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await Save(client, ServiceId, oldUnit, new ServiceUnitTariffInput("GUN", 5000m))).StatusCode);
            var current = await Get(client, ServiceId);
            Assert.Equal(("GUN", "TRY", true), (current.Tariffs[0].UnitCode, current.Tariffs[0].PriceCurrencyCode, current.Tariffs[0].Applicable));
        });

    [Fact]
    public Task Authorization_tenant_scope_and_unit_status_apply_to_native_route() =>
        InFixture(async (app, client) =>
        {
            using var anon = app.GetTestClient();
            using var permitted = Client(app, MainTenant, StaffAllowed, "TenantUser");
            using var denied = Client(app, MainTenant, StaffDenied, "TenantUser");
            using var adminWithoutGrant = Client(app, MainTenant, StaffDenied);
            using var other = Client(app, OtherTenant, AdminAllowed);
            var own = await Get(permitted, ServiceId);
            Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(Route(ServiceId))).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await denied.GetAsync(Route(ServiceId))).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await Save(permitted, ServiceId, own, new ServiceUnitTariffInput("SAAT", 20m))).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await Save(adminWithoutGrant, ServiceId, own, new ServiceUnitTariffInput("SAAT", 20m))).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync(Route(ServiceId))).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await Save(other, ServiceId, own)).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Route(GoodsId))).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await Save(client, GoodsId, own, new ServiceUnitTariffInput("SAAT", 20m))).StatusCode);
            var otherOwn = await Get(other, OtherServiceId);
            Assert.Equal("TRY", otherOwn.PriceCurrencyCode);
            Assert.Empty(otherOwn.Options);
            Assert.Equal(HttpStatusCode.BadRequest, (await Save(other, OtherServiceId, otherOwn, new ServiceUnitTariffInput("SAAT", 20m))).StatusCode);
        });

    [Fact]
    public async Task Default_flag_omits_surface_and_migration_is_tenant_only_without_drift()
    {
        await InFixture(async (_, client) => Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(Route(ServiceId))).StatusCode), enable: false);
        const string connection = "Server=127.0.0.1,1;Initial Catalog=ServiceTariffModelOnly;Integrated Security=true;TrustServerCertificate=true;";
        await using var tenant = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>().UseSqlServer(connection).Options);
        await using var platform = new PlatformDbContext(new DbContextOptionsBuilder<PlatformDbContext>().UseSqlServer(connection).Options);
        Assert.Null(platform.Model.FindEntityType(typeof(ServiceUnitTariff)));
        var migrations = tenant.GetService<IMigrationsAssembly>();
        Assert.Contains("20261218002000_AddServiceUnitTariffs", migrations.Migrations.Keys);
        var snapshot = tenant.GetService<IModelRuntimeInitializer>().Initialize(migrations.ModelSnapshot!.Model);
        Assert.Empty(tenant.GetService<IMigrationsModelDiffer>().GetDifferences(snapshot.GetRelationalModel(), tenant.GetService<IDesignTimeModel>().Model.GetRelationalModel()));
    }

    [Fact]
    public Task Sql_migration_cycle_preserves_the_original_service_and_enforces_tenant_ownership() =>
        InFixture(async (app, _) =>
        {
            await using var scope = app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            if (!db.Database.IsSqlServer()) return; // Run the SQL proof only in the guarded disposable fixture.
            var migrations = db.GetService<IMigrationsAssembly>();
            var entry = migrations.CreateMigration(migrations.Migrations["20261218002000_AddServiceUnitTariffs"], db.Database.ProviderName!);
            var generator = db.GetService<IMigrationsSqlGenerator>();
            var model = db.GetService<IDesignTimeModel>().Model;
            foreach (var sql in generator.Generate(entry.DownOperations, model)) await db.Database.ExecuteSqlRawAsync(sql.CommandText);
            foreach (var sql in generator.Generate(entry.UpOperations, model)) await db.Database.ExecuteSqlRawAsync(sql.CommandText);

            var measure = await db.MeasureUnits.AsNoTracking().FirstAsync(x => x.TenantId == MainTenant && x.Code == "SAAT");
            var good = new ServiceUnitTariff
            {
                TenantId = MainTenant, StockItemId = ServiceId, UnitCode = "SAAT", PriceCurrencyCode = "EUR", MeasureUnitId = measure.Id, SalesListPrice = 95,
            };
            db.Set<ServiceUnitTariff>().Add(good);
            await db.SaveChangesAsync();
            Assert.Equal(95m, (await db.Set<ServiceUnitTariff>().AsNoTracking().SingleAsync()).SalesListPrice);
            db.Set<ServiceUnitTariff>().Add(new ServiceUnitTariff
            {
                TenantId = OtherTenant, StockItemId = ServiceId, UnitCode = "SAAT", PriceCurrencyCode = "TRY", MeasureUnitId = measure.Id, SalesListPrice = 50,
            });
            await Assert.ThrowsAsync<DbUpdateException>(async () => await db.SaveChangesAsync());
            db.ChangeTracker.Clear();

            foreach (var sql in generator.Generate(entry.DownOperations, model)) await db.Database.ExecuteSqlRawAsync(sql.CommandText);
            var service = await db.StockItems.AsNoTracking().SingleAsync(x => x.Id == ServiceId);
            Assert.Equal(("EA", "EUR", 25m, 40m), (service.UnitCode, service.PriceCurrencyCode, service.PurchaseListPrice, service.SalesListPrice));
        });

    private static string Route(Guid id) => $"/api/stock/items/{id:D}/service-tariffs";
    private static (decimal?, decimal?) Price(ServiceUnitTariffView view, string code)
    {
        var row = view.Tariffs.Single(x => x.UnitCode == code);
        return (row.PurchaseListPrice, row.SalesListPrice);
    }
    private static async Task<ServiceUnitTariffView> Get(HttpClient client, Guid id)
        => (await client.GetFromJsonAsync<ServiceUnitTariffView>(Route(id)))!;
    private static Task<HttpResponseMessage> Save(HttpClient client, Guid id, ServiceUnitTariffView view, params ServiceUnitTariffInput[] rows)
        => client.PutAsJsonAsync(Route(id), new ServiceUnitTariffWrite(view.Version, rows));

    private static HttpClient Client(WebApplication app, Guid tenant, Guid user, string role = "TenantAdmin")
    {
        var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenant.ToString());
        client.DefaultRequestHeaders.Add("X-Test-User", user.ToString());
        client.DefaultRequestHeaders.Add("X-Test-Role", role);
        return client;
    }

    private static async Task InFixture(Func<WebApplication, HttpClient, Task> exercise, bool? enable = true)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        if (enable == true) builder.Configuration[ServiceUnitTariffEndpoints.FeatureKey] = "true";
        else builder.Configuration[ServiceUnitTariffEndpoints.FeatureKey] = null;
        var catalog = $"NexoraServiceTariffs_{Guid.NewGuid():N}";
        var instance = Environment.GetEnvironmentVariable("NEXORA_SERVICE_TARIFFS_SQL_INSTANCE");
        if (instance is not null && !System.Text.RegularExpressions.Regex.IsMatch(instance, @"^\(localdb\)\\NexoraServiceTariffsQa[0-9A-Fa-f]{6,20}$"))
            throw new InvalidOperationException("Only an explicitly isolated service tariff LocalDB instance is allowed.");
        builder.Services.AddDbContext<TenantDbContext>(options =>
        {
            if (instance is null) options.UseInMemoryDatabase(catalog).ConfigureWarnings(x => x.Ignore(InMemoryEventId.TransactionIgnoredWarning));
            else options.UseSqlServer(new SqlConnectionStringBuilder { DataSource = instance, InitialCatalog = catalog,
                IntegratedSecurity = true, TrustServerCertificate = true, ConnectTimeout = 10 }.ConnectionString);
        });
        builder.Services.AddAuthentication("service-tariff-test")
            .AddScheme<AuthenticationSchemeOptions, FixtureIdentity>("service-tariff-test", _ => { });
        builder.Services.AddSingleton<IPlatformPermissionAuthorizer>(new FixturePermissions());
        builder.Services.AddScoped<IAuthorizationHandler, Api::PermissionAuthorizationHandler>();
        builder.Services.AddAuthorization(options =>
            options.DefaultPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().AddRequirements(new Api::PermissionRequirement()).Build());
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        var stockItems = app.MapGroup("/api/stock/items").RequireAuthorization();
        if (builder.Configuration.GetValue<bool>(ServiceUnitTariffEndpoints.FeatureKey)) stockItems.MapServiceUnitTariffEndpoints();

        try
        {
            await using (var scope = app.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
                await db.Database.EnsureCreatedAsync();
                db.Tenants.AddRange(new Tenant { Id = MainTenant, Name = "Yaprak Pompa Bakım", Slug = "yaprak-pompa" },
                    new Tenant { Id = OtherTenant, Name = "Poyraz Servis", Slug = "poyraz-servis" });
                db.StockItems.AddRange(
                    new StockItem { Id = ServiceId, TenantId = MainTenant, Code = "SV-026", Name = "Fabrika ekipmanı teknik servis",
                        ItemKind = StockItemKind.Service, UnitCode = "EA", PriceCurrencyCode = "EUR", PurchaseListPrice = 25m, SalesListPrice = 40m },
                    new StockItem { Id = HourlyServiceId, TenantId = MainTenant, Code = "SV-027", Name = "Saha teknik destek",
                        ItemKind = StockItemKind.Service, UnitCode = "SAAT", PurchaseListPrice = 1100m, SalesListPrice = 1500m },
                    new StockItem { Id = GoodsId, TenantId = MainTenant, Code = "MM-110", Name = "Yedek vakum pompası" },
                    new StockItem { Id = OtherServiceId, TenantId = OtherTenant, Code = "SV-026", Name = "İşletme bakımı", ItemKind = StockItemKind.Service });
                db.MeasureUnits.AddRange(
                    new MeasureUnit { TenantId = MainTenant, Code = "SAAT", Name = "Saat", EInvoiceCode = "HUR" },
                    new MeasureUnit { TenantId = MainTenant, Code = "GUN", Name = "Gün", EInvoiceCode = "DAY" },
                    new MeasureUnit { TenantId = OtherTenant, Code = "SAAT", Name = "Saat", EInvoiceCode = "HUR", IsActive = false },
                    new MeasureUnit { TenantId = OtherTenant, Code = "GUN", Name = "Yanlış tanımlı", EInvoiceCode = "EA" });
                await db.SaveChangesAsync();
            }
            await app.StartAsync();
            using var client = Client(app, MainTenant, AdminAllowed);
            await exercise(app, client);
        }
        finally
        {
            await using var scope = app.Services.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<TenantDbContext>().Database.EnsureDeletedAsync();
        }
    }

    public sealed class FixtureIdentity(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Guid.TryParse(Request.Headers["X-Test-Tenant"], out var tenant) || !Guid.TryParse(Request.Headers["X-Test-User"], out var user))
                return Task.FromResult(AuthenticateResult.NoResult());
            var role = Request.Headers["X-Test-Role"].ToString();
            var identity = new ClaimsIdentity([
                new("tenant_id", tenant.ToString()), new("sub", user.ToString()), new("role", role)
            ], Scheme.Name, "name", "role");
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }
    }

    private sealed class FixturePermissions : IPlatformPermissionAuthorizer
    {
        public Task<bool> IsAllowedAsync(Guid tenantId, Guid userId, string role, ResolvedPlatformPermission permission,
            CancellationToken cancellationToken = default) =>
            // Permit delegated test staff for both at the catalog level; the native handler must still enforce TenantAdmin on PUT.
            Task.FromResult(userId != StaffDenied && permission.Permission.Code is "erp.stock-items.read" or "erp.stock-items.update");
    }
}
