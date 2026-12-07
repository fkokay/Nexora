using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Xunit;

namespace AIERP.Api.IntegrationTests;

/// <summary>Hizmet kartı (StockItemKind.Service): stok hareketi reddi ve stok raporlarından hariç tutma.</summary>
public sealed class ServiceStockItemIntegrationTests
{
    private sealed record Seed(Guid TenantId, Guid CustomerId, Guid SupplierId, Guid WarehouseId, Guid GoodsId, Guid ServiceId);

    private static async Task<(WebApplication App, HttpClient Client, Seed Seed)> StartAsync()
    {
        var tenantId = Guid.NewGuid();
        var tenant = new Tenant { Id = tenantId, Name = "Service test", Slug = $"service-{tenantId:N}" };
        var customer = new CustomerAccount { TenantId = tenantId, Tenant = tenant, Code = "C-1", Name = "Müşteri", Type = CounterpartyType.Customer, CurrencyCode = "TRY" };
        var supplier = new CustomerAccount { TenantId = tenantId, Tenant = tenant, Code = "S-1", Name = "Tedarikçi", Type = CounterpartyType.Supplier, CurrencyCode = "TRY" };
        var warehouse = new Warehouse { TenantId = tenantId, Tenant = tenant, Code = "MAIN", Name = "Ana depo" };
        var goods = new StockItem { TenantId = tenantId, Tenant = tenant, Code = "MAL-1", Name = "Mal", UnitCode = "EA", SalesListPrice = 10m };
        var service = new StockItem { TenantId = tenantId, Tenant = tenant, Code = "HZM-1", Name = "Montaj", UnitCode = "SAAT", ItemKind = StockItemKind.Service, SalesListPrice = 750m };
        var builder = WebApplication.CreateBuilder(); builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(o => o.UseInMemoryDatabase($"service-items-{tenantId:N}").ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
        builder.Services.AddAuthentication("service-test").AddScheme<AuthenticationSchemeOptions, ServiceTestAuthHandler>("service-test", _ => { });
        builder.Services.AddAuthorization();
        var app = builder.Build(); app.UseAuthentication(); app.UseAuthorization();
        app.MapStandaloneInventoryDocumentEndpoints(); app.MapInventoryReportEndpoints();
        await app.StartAsync();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>(); await db.Database.EnsureCreatedAsync();
            db.Tenants.Add(tenant); db.CustomerAccounts.AddRange(customer, supplier); db.Warehouses.Add(warehouse); db.StockItems.AddRange(goods, service);
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenantId, WarehouseId = warehouse.Id, StockItemId = goods.Id, EntryDate = new DateOnly(2026, 10, 1),
                Direction = InventoryDirection.Receipt, Quantity = 10m, UnitCostBase = 5m, Description = "Açılış" });
            await db.SaveChangesAsync();
        }
        var client = app.GetTestClient(); client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-User", Guid.NewGuid().ToString("D"));
        return (app, client, new Seed(tenantId, customer.Id, supplier.Id, warehouse.Id, goods.Id, service.Id));
    }

    [Fact]
    public async Task Standalone_sales_delivery_rejects_a_service_line_with_a_turkish_message()
    {
        var (app, client, seed) = await StartAsync();
        await using var _ = app; using var __ = client;
        var response = await client.PostAsJsonAsync("/api/sales/standalone-deliveries", new
        {
            requestId = Guid.NewGuid(), code = "SD-SRV", customerId = seed.CustomerId, warehouseId = seed.WarehouseId, deliveryDate = "2026-11-20",
            lines = new[] { new { stockItemId = seed.ServiceId, quantity = 1m, unitCode = "SAAT" } }
        });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("Hizmet kartları stok hareketi oluşturamaz", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Standalone_purchase_receipt_rejects_a_service_line()
    {
        var (app, client, seed) = await StartAsync();
        await using var _ = app; using var __ = client;
        var response = await client.PostAsJsonAsync("/api/purchasing/standalone-receipts", new
        {
            requestId = Guid.NewGuid(), code = "SR-SRV", supplierId = seed.SupplierId, warehouseId = seed.WarehouseId, receiptDate = "2026-11-20",
            lines = new[] { new { stockItemId = seed.ServiceId, quantity = 1m, unitCode = "SAAT" } }
        });
        Assert.NotEqual(HttpStatusCode.Created, response.StatusCode);
        Assert.Contains("Hizmet kartları stok hareketi oluşturamaz", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Database_backstop_blocks_any_inventory_transaction_for_a_service_card()
    {
        var (app, client, seed) = await StartAsync();
        await using var _ = app; using var __ = client;
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        db.InventoryTransactions.Add(new InventoryTransaction { TenantId = seed.TenantId, WarehouseId = seed.WarehouseId, StockItemId = seed.ServiceId,
            EntryDate = new DateOnly(2026, 11, 1), Direction = InventoryDirection.Receipt, Quantity = 1m, UnitCostBase = 1m, Description = "Yasak" });
        var error = await Assert.ThrowsAsync<ServiceStockItemMovementException>(() => db.SaveChangesAsync());
        Assert.Contains("HZM-1", error.Message);
    }

    [Fact]
    public async Task Stock_balance_and_movement_reports_exclude_service_cards()
    {
        var (app, client, _) = await StartAsync();
        await using var _a = app; using var _c = client;
        using var balance = JsonDocument.Parse(await client.GetStringAsync("/api/stock/reports/balances?asOfDate=2026-12-03&hideZero=false"));
        var codes = balance.RootElement.GetProperty("rows").EnumerateArray().Select(x => x.GetProperty("stockCode").GetString()).ToArray();
        Assert.Equal(["MAL-1"], codes);
        using var movements = JsonDocument.Parse(await client.GetStringAsync("/api/stock/reports/movements?fromDate=2026-10-01&toDate=2026-12-03"));
        var movementCodes = movements.RootElement.GetProperty("rows").EnumerateArray().Select(x => x.GetProperty("stockCode").GetString()).ToArray();
        Assert.DoesNotContain("HZM-1", movementCodes);
    }

    [Fact]
    public async Task Goods_card_can_become_service_only_with_zero_balance_and_no_document_usage()
    {
        var (app, client, seed) = await StartAsync();
        await using var _ = app; using var __ = client;
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        Task<string?> Blocker() => StockItemKindGuard.GoodsToServiceBlockerAsync(db, seed.TenantId, seed.GoodsId);

        Assert.Contains("bakiyesi", await Blocker());

        // Elle girilen hareketler kalır; bakiye karşı hareketle sıfırlanınca çevrilebilir.
        db.InventoryTransactions.Add(new InventoryTransaction { TenantId = seed.TenantId, WarehouseId = seed.WarehouseId, StockItemId = seed.GoodsId,
            EntryDate = new DateOnly(2026, 11, 1), Direction = InventoryDirection.Issue, Quantity = 10m, Description = "Sıfırlama" });
        await db.SaveChangesAsync();
        Assert.Null(await Blocker());

        db.SalesQuoteLines.Add(new SalesQuoteLine { TenantId = seed.TenantId, QuoteId = Guid.NewGuid(), StockItemId = seed.GoodsId, StockCode = "MAL-1", StockName = "Mal", UnitCode = "EA", Quantity = 1m });
        await db.SaveChangesAsync();
        Assert.Contains("Belge", await Blocker());
    }

    private sealed class ServiceTestAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Guid.TryParse(Request.Headers["X-Test-Tenant"], out var tenantId)) return Task.FromResult(AuthenticateResult.NoResult());
            var userId = Request.Headers.TryGetValue("X-Test-User", out var value) && Guid.TryParse(value, out var parsed) ? parsed : Guid.Empty;
            var identity = new ClaimsIdentity([new Claim("tenant_id", tenantId.ToString()), new Claim("sub", userId.ToString()), new Claim("role", "TenantAdmin")], Scheme.Name);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }
    }
}
