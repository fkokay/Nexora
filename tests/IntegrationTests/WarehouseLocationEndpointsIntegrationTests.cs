using AIERP.Platform.Application;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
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

public sealed class WarehouseLocationEndpointsIntegrationTests
{
    private static readonly Guid TenantA = Guid.Parse("11111111-1111-1111-1111-111111111111");
    private static readonly Guid TenantB = Guid.Parse("22222222-2222-2222-2222-222222222222");
    private static readonly Guid WarehouseId = Guid.Parse("eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee");
    private static readonly Guid StockItemId = Guid.Parse("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static readonly Guid EarlierStockItemId = Guid.Parse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");

    [Fact]
    public async Task Warehouse_locations_are_admin_managed_tenant_scoped_and_report_as_of_balances()
    {
        var databaseName = $"warehouse-locations-{Guid.NewGuid():N}";
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(databaseName));
        builder.Services.AddAuthentication("location-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("location-test", _ => { });
        builder.Services.AddAuthorization();
        var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization();
        app.MapGroup("/api/warehouses").RequireAuthorization().MapWarehouseLocationEndpoints();
        await app.StartAsync();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            await db.Database.EnsureCreatedAsync();
            var tenantA = new Tenant { Id = TenantA, Name = "Tenant A", Slug = "tenant-a" };
            var tenantB = new Tenant { Id = TenantB, Name = "Tenant B", Slug = "tenant-b" };
            var warehouse = new Warehouse { Id = WarehouseId, TenantId = TenantA, Tenant = tenantA, Code = "WH-A", Name = "Main" };
            var stock = new StockItem { Id = StockItemId, TenantId = TenantA, Tenant = tenantA, Code = "MAT-1", Name = "Synthetic material", UnitCode = "EA" };
            var earlierStock = new StockItem { Id = EarlierStockItemId, TenantId = TenantA, Tenant = tenantA, Code = "MAT-0", Name = "Earlier synthetic material", UnitCode = "EA" };
            db.Tenants.AddRange(tenantA, tenantB); db.Warehouses.Add(warehouse); db.StockItems.AddRange(stock, earlierStock);
            await db.SaveChangesAsync();
        }

        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString("D"));
        var parentResponse = await client.PostAsJsonAsync($"/api/warehouses/{WarehouseId}/locations", new { code = "A-01", name = "Aisle A" });
        Assert.Equal(HttpStatusCode.Created, parentResponse.StatusCode);
        using var parentJson = JsonDocument.Parse(await parentResponse.Content.ReadAsStringAsync());
        var parentId = parentJson.RootElement.GetProperty("id").GetGuid();
        Assert.Equal("A-01", parentJson.RootElement.GetProperty("code").GetString());

        client.DefaultRequestHeaders.Remove("X-Test-Role"); client.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/warehouses/{WarehouseId}/locations", new { code = "BIN-1", name = "Bin 1" })).StatusCode);
        client.DefaultRequestHeaders.Remove("X-Test-Role");
        var invalidParent = await client.PostAsJsonAsync($"/api/warehouses/{WarehouseId}/locations", new { code = "BIN-1", name = "Bin 1", parentLocationId = Guid.NewGuid() });
        Assert.Equal(HttpStatusCode.BadRequest, invalidParent.StatusCode);
        var childResponse = await client.PostAsJsonAsync($"/api/warehouses/{WarehouseId}/locations", new { code = "BIN-1", name = "Bin 1", parentLocationId = parentId });
        Assert.Equal(HttpStatusCode.Created, childResponse.StatusCode);
        using var childJson = JsonDocument.Parse(await childResponse.Content.ReadAsStringAsync());
        var childId = childJson.RootElement.GetProperty("id").GetGuid();
        Assert.Equal(parentId, childJson.RootElement.GetProperty("parentLocationId").GetGuid());

        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            _ = await db.WarehouseLocations.SingleAsync(x => x.Id == childId);
            db.InventoryTransactions.AddRange(
                new InventoryTransaction { TenantId = TenantA, WarehouseId = WarehouseId, StockItemId = StockItemId, StorageLocationId = childId,
                    EntryDate = new DateOnly(2026, 10, 1), Direction = InventoryDirection.Receipt, Quantity = 8m, Description = "Synthetic receipt" },
                new InventoryTransaction { TenantId = TenantA, WarehouseId = WarehouseId, StockItemId = StockItemId, StorageLocationId = childId,
                    EntryDate = new DateOnly(2026, 10, 4), Direction = InventoryDirection.Issue, Quantity = 3m, Description = "Synthetic issue" },
                new InventoryTransaction { TenantId = TenantA, WarehouseId = WarehouseId, StockItemId = StockItemId,
                    EntryDate = new DateOnly(2026, 10, 1), Direction = InventoryDirection.Receipt, Quantity = 5m, Description = "Unlocated legacy receipt" },
                new InventoryTransaction { TenantId = TenantA, WarehouseId = WarehouseId, StockItemId = StockItemId,
                    EntryDate = new DateOnly(2026, 10, 3), Direction = InventoryDirection.Issue, Quantity = 2m, Description = "Unlocated legacy issue" },
                new InventoryTransaction { TenantId = TenantA, WarehouseId = WarehouseId, StockItemId = EarlierStockItemId,
                    EntryDate = new DateOnly(2026, 10, 1), Direction = InventoryDirection.Receipt, Quantity = 3m, Description = "Earlier unlocated receipt" });
            await db.SaveChangesAsync();
        }
        using var balanceResponse = await client.GetAsync($"/api/warehouses/{WarehouseId}/locations/{childId}/balances?asOfDate=2026-10-02");
        Assert.Equal(HttpStatusCode.OK, balanceResponse.StatusCode);
        using var balanceJson = JsonDocument.Parse(await balanceResponse.Content.ReadAsStringAsync());
        Assert.Equal(8m, balanceJson.RootElement.GetProperty("items")[0].GetProperty("quantity").GetDecimal());
        Assert.Equal("MAT-1", balanceJson.RootElement.GetProperty("items")[0].GetProperty("stockItemCode").GetString());

        using var reconciliationResponse = await client.GetAsync($"/api/warehouses/{WarehouseId}/location-reconciliation?asOfDate=2026-10-02");
        Assert.Equal(HttpStatusCode.OK, reconciliationResponse.StatusCode);
        using var reconciliationJson = JsonDocument.Parse(await reconciliationResponse.Content.ReadAsStringAsync());
        var reconciledItems = reconciliationJson.RootElement.GetProperty("items").EnumerateArray().ToArray();
        Assert.Equal(2, reconciledItems.Length);
        Assert.Equal("MAT-0", reconciledItems[0].GetProperty("stockItemCode").GetString());
        Assert.Equal(3m, reconciledItems[0].GetProperty("warehouseQuantity").GetDecimal());
        Assert.Equal(0m, reconciledItems[0].GetProperty("locatedQuantity").GetDecimal());
        Assert.Equal(3m, reconciledItems[0].GetProperty("unlocatedQuantity").GetDecimal());
        Assert.Equal("MAT-1", reconciledItems[1].GetProperty("stockItemCode").GetString());
        Assert.Equal(13m, reconciledItems[1].GetProperty("warehouseQuantity").GetDecimal());
        Assert.Equal(8m, reconciledItems[1].GetProperty("locatedQuantity").GetDecimal());
        Assert.Equal(5m, reconciledItems[1].GetProperty("unlocatedQuantity").GetDecimal());

        client.DefaultRequestHeaders.Remove("X-Test-Tenant"); client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantB.ToString("D"));
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/warehouses/{WarehouseId}/locations")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/warehouses/{WarehouseId}/locations/{childId}/balances")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/warehouses/{WarehouseId}/location-reconciliation")).StatusCode);
        await app.StopAsync();
    }

    [Fact]
    public Task Bulk_preserves_scope_validates_each_row_and_creates_the_whole_hierarchy() => ExerciseBulkAsync(null);

    [SqlServerAcceptanceFact]
    public Task Bulk_hierarchy_and_uniqueness_race_are_atomic_in_sql_server() =>
        ExerciseBulkAsync(Environment.GetEnvironmentVariable("AIERP_REPORT_TEST_SQL_CONNECTION_STRING")!);

    private static async Task ExerciseBulkAsync(string? sql)
    {
        var connection = sql is null ? null : new SqlConnectionStringBuilder(sql)
        {
            InitialCatalog = $"AIERP_BulkLocations_{Guid.NewGuid():N}", ConnectTimeout = 15, TrustServerCertificate = true
        }.ConnectionString;
        var database = $"bulk-locations-{Guid.NewGuid():N}";
        var transitionWarehouseId = Guid.NewGuid();
        var rendezvous = new BulkRaceGateInterceptor(transitionWarehouseId);
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options =>
        {
            if (connection is null) options.UseInMemoryDatabase(database);
            else options.UseSqlServer(connection).AddInterceptors(rendezvous);
        });
        builder.Services.AddAuthentication("location-test")
            .AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("location-test", _ => { });
        builder.Services.AddAuthorization();
        builder.Services.AddScoped<IPlatformPermissionAuthorizer, PlatformPermissionAuthorizer>();
        await using var app = builder.Build();
        app.UseAuthentication(); app.UseAuthorization();
        app.MapGroup("/api/warehouses").RequireAuthorization().MapWarehouseLocationEndpoints();
        app.MapInventoryStockCountEndpoints();
        await app.StartAsync();

        var tenant = new Tenant { Id = TenantA, Name = "Synthetic A", Slug = "bulk-test-a" };
        var other = new Tenant { Id = TenantB, Name = "Synthetic B", Slug = "bulk-test-b" };
        var warehouse = new Warehouse { Id = WarehouseId, TenantId = TenantA, Code = "WH-A", Name = "Main", IsActive = true };
        var inactive = new Warehouse { TenantId = TenantA, Code = "WH-OFF", Name = "Inactive", IsActive = false };
        var otherWarehouse = new Warehouse { TenantId = TenantA, Code = "WH-OTHER", Name = "Other", IsActive = true };
        var foreign = new Warehouse { TenantId = TenantB, Code = "WH-FOREIGN", Name = "Foreign", IsActive = true };
        var existing = new WarehouseLocation { TenantId = TenantA, WarehouseId = WarehouseId, Code = "EXISTING", Name = "Existing" };
        var inactiveParent = new WarehouseLocation { TenantId = TenantA, WarehouseId = WarehouseId, Code = "INACTIVE", Name = "Inactive", IsActive = false };
        var otherParent = new WarehouseLocation { TenantId = TenantA, WarehouseId = otherWarehouse.Id, Code = "OTHER", Name = "Other warehouse" };
        var foreignParent = new WarehouseLocation { TenantId = TenantB, WarehouseId = foreign.Id, Code = "FOREIGN", Name = "Other tenant" };
        await using var scope = app.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var createdDb = false;
        try
        {
            createdDb = await db.Database.EnsureCreatedAsync();
            Assert.True(createdDb);
            db.Tenants.AddRange(tenant, other);
            db.Warehouses.AddRange(warehouse, inactive, otherWarehouse, foreign);
            db.WarehouseLocations.AddRange(existing, inactiveParent, otherParent, foreignParent);
            await db.SaveChangesAsync();

            using var client = app.GetTestClient();
            client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
            var route = $"/api/warehouses/{WarehouseId}/locations/bulk";
            static object Row(string code, string name = "Location", Guid? parentLocationId = null, string? parentCode = null) =>
                new { code, name, parentLocationId, parentCode };
            async Task Reject(HttpStatusCode status, string? errorKey, object[] rows, string? path = null)
            {
                using var response = await client.PostAsJsonAsync(path ?? route, new { items = rows });
                Assert.Equal(status, response.StatusCode);
                if (errorKey is null) return;
                using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                Assert.True(body.RootElement.GetProperty("errors").TryGetProperty(errorKey, out _), body.RootElement.ToString());
            }

            client.DefaultRequestHeaders.Add("X-Test-Role", "TenantUser");
            await Reject(HttpStatusCode.Forbidden, null, [Row("DENIED")]);
            client.DefaultRequestHeaders.Remove("X-Test-Role");
            client.DefaultRequestHeaders.Remove("X-Test-Tenant");
            client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantB.ToString());
            await Reject(HttpStatusCode.NotFound, null, [Row("DENIED")]);
            client.DefaultRequestHeaders.Remove("X-Test-Tenant");
            client.DefaultRequestHeaders.Add("X-Test-Tenant", TenantA.ToString());
            await Reject(HttpStatusCode.Conflict, null, [Row("DENIED")], $"/api/warehouses/{inactive.Id}/locations/bulk");
            await Reject(HttpStatusCode.BadRequest, "items", []);
            await Reject(HttpStatusCode.BadRequest, "items", Enumerable.Range(0, 201).Select(i => Row($"BIN-{i}")).ToArray());
            await Reject(HttpStatusCode.BadRequest, "items[1].name", [Row("NO-PARTIAL"), Row("EMPTY-NAME", " ")]);
            await Reject(HttpStatusCode.BadRequest, "items[1].code", [Row(" DuPe "), Row("DUPE")]);
            await Reject(HttpStatusCode.Conflict, "items[1].code", [Row("NO-PARTIAL"), Row(" existing ")]);
            await Reject(HttpStatusCode.BadRequest, "items[1].parentLocationId", [Row("NO-PARTIAL"), Row("WITH-PARENT", parentLocationId: otherParent.Id)]);
            await Reject(HttpStatusCode.BadRequest, "items[0].parentLocationId", [Row("WITH-PARENT", parentLocationId: foreignParent.Id)]);
            await Reject(HttpStatusCode.BadRequest, "items[0].parentLocationId", [Row("WITH-PARENT", parentLocationId: inactiveParent.Id)]);
            await Reject(HttpStatusCode.BadRequest, "items[0].parentCode", [Row("WITH-PARENT", parentLocationId: existing.Id, parentCode: "NEW"), Row("NEW")]);
            await Reject(HttpStatusCode.BadRequest, "items[0].parentCode", [Row("WITH-PARENT", parentCode: "EXISTING")]);
            await Reject(HttpStatusCode.BadRequest, "items[0].parentCode", [Row("SELF", parentCode: " self ")]);
            await Reject(HttpStatusCode.BadRequest, "items[1].parentCode", [Row("NO-PARTIAL"), Row("CYCLE-A", parentCode: "CYCLE-B"), Row("CYCLE-B", parentCode: "CYCLE-A")]);
            Assert.Equal(2, await db.WarehouseLocations.CountAsync(x => x.WarehouseId == WarehouseId));
            Assert.False(await db.AuditEvents.AnyAsync(x => x.TenantId == TenantA && x.Action == "warehouse-location.created"));

            using var success = await client.PostAsJsonAsync(route, new { items = new[] {
                Row(" aisle-1-bin ", " Bin 1 ", parentCode: " Aisle-1 "), Row("shelf-a", parentCode: "Aisle-1-Bin"),
                Row("aisle-1", "Main aisle"), Row("existing-child", parentLocationId: existing.Id) } });
            success.EnsureSuccessStatusCode();
            Assert.Equal(HttpStatusCode.Created, success.StatusCode);
            using var result = JsonDocument.Parse(await success.Content.ReadAsStringAsync());
            var views = result.RootElement.GetProperty("created");
            Assert.Equal(new[] { "AISLE-1-BIN", "SHELF-A", "AISLE-1", "EXISTING-CHILD" }, views.EnumerateArray().Select(x => x.GetProperty("code").GetString()));
            Assert.Equal("Bin 1", views[0].GetProperty("name").GetString());
            Assert.Equal(views[2].GetProperty("id").GetGuid(), views[0].GetProperty("parentLocationId").GetGuid());
            Assert.Equal(views[0].GetProperty("id").GetGuid(), views[1].GetProperty("parentLocationId").GetGuid());
            Assert.Equal(existing.Id, views[3].GetProperty("parentLocationId").GetGuid());
            if (connection is not null) Assert.Equal(8, views[0].GetProperty("rowVersion").GetBytesFromBase64().Length);
            Assert.Equal(4, await db.AuditEvents.CountAsync(x => x.TenantId == TenantA && x.Action == "warehouse-location.created"));

            if (connection is null) return;
            // Force both requests through the existing-code probe before either attempts its SaveChanges.
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            var racers = await Task.WhenAll(
                client.PostAsJsonAsync(route, new { items = new[] { Row("UNIQUE-A"), Row("RACE-SAME") } }, timeout.Token),
                client.PostAsJsonAsync(route, new { items = new[] { Row("UNIQUE-B"), Row("RACE-SAME") } }, timeout.Token));
            try
            {
                Assert.Equal(2, rendezvous.Arrivals);
                Assert.Single(racers, x => x.StatusCode == HttpStatusCode.Created);
                Assert.Single(racers, x => x.StatusCode == HttpStatusCode.Conflict);
                var winner = racers[0].StatusCode == HttpStatusCode.Created ? "UNIQUE-A" : "UNIQUE-B";
                var loser = winner == "UNIQUE-A" ? "UNIQUE-B" : "UNIQUE-A";
                Assert.Single(await db.WarehouseLocations.Where(x => x.WarehouseId == WarehouseId && x.Code == "RACE-SAME").ToListAsync());
                Assert.Single(await db.WarehouseLocations.Where(x => x.WarehouseId == WarehouseId && x.Code == winner).ToListAsync());
                Assert.False(await db.WarehouseLocations.AnyAsync(x => x.WarehouseId == WarehouseId && x.Code == loser));
                Assert.False(await db.AuditEvents.AnyAsync(x => x.TenantId == TenantA && x.Resource == $"WH-A/{loser}"));
                Assert.Equal(6, await db.AuditEvents.CountAsync(x => x.TenantId == TenantA && x.Action == "warehouse-location.created"));
            }
            finally
            {
                foreach (var response in racers) response.Dispose();
            }

            var withOpenCount = new Warehouse { TenantId = TenantA, Code = "WH-COUNT", Name = "Open count", IsActive = true };
            var withLooseStock = new Warehouse { TenantId = TenantA, Code = "WH-STOCK", Name = "Unlocated stock", IsActive = true };
            var withTrackingMismatch = new Warehouse { TenantId = TenantA, Code = "WH-LOT", Name = "Unlocated lots", IsActive = true };
            var empty = new Warehouse { TenantId = TenantA, Code = "WH-EMPTY", Name = "Empty", IsActive = true };
            var ordinaryItem = new StockItem { TenantId = TenantA, Code = "BULK-STOCK", Name = "Synthetic stock", UnitCode = "EA", IsActive = true };
            var lotItem = new StockItem { TenantId = TenantA, Code = "BULK-LOT", Name = "Synthetic lot item", UnitCode = "EA", IsActive = true, TrackingMode = InventoryTrackingMode.Lot };
            db.Warehouses.AddRange(withOpenCount, withLooseStock, withTrackingMismatch, empty);
            db.StockItems.AddRange(ordinaryItem, lotItem);
            var open = new InventoryStockCount { TenantId = TenantA, WarehouseId = withOpenCount.Id, CreatedBy = Guid.NewGuid(),
                MovementFingerprint = new string('A', 64), CutoffAt = DateTimeOffset.UtcNow };
            db.InventoryStockCounts.Add(open);
            var day = BusinessDate.Today;
            InventoryTransaction Movement(Guid warehouseId, Guid itemId, InventoryDirection direction, decimal quantity, string? lot = null) =>
                new()
                {
                    TenantId = TenantA, WarehouseId = warehouseId, StockItemId = itemId, EntryDate = day,
                    Direction = direction, Quantity = quantity, UnitCostBase = 5, Description = "Bulk transition synthetic data",
                    Tracking = lot is null ? [] : [new InventoryTransactionTrace { TenantId = TenantA, StockItemId = itemId,
                        TrackingMode = InventoryTrackingMode.Lot, TrackingCode = lot, Quantity = quantity }]
                };
            db.InventoryTransactions.AddRange(
                Movement(withLooseStock.Id, ordinaryItem.Id, InventoryDirection.Receipt, 12),
                Movement(withTrackingMismatch.Id, lotItem.Id, InventoryDirection.Receipt, 5, "LOT-RECEIPT"),
                Movement(withTrackingMismatch.Id, lotItem.Id, InventoryDirection.Issue, 5, "LOT-ISSUE"),
                Movement(WarehouseId, ordinaryItem.Id, InventoryDirection.Receipt, 12));
            await db.SaveChangesAsync();

            async Task<string> FirstRack(Guid id, HttpStatusCode expected)
            {
                using var response = await client.PostAsJsonAsync($"/api/warehouses/{id}/locations/bulk", new { items = new[] { Row("FIRST-RACK") } });
                Assert.Equal(expected, response.StatusCode);
                if (response.IsSuccessStatusCode) return "";
                using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                return body.RootElement.GetProperty("error").GetString()!;
            }
            Assert.Contains("açık bir tüm depo sayımı", await FirstRack(withOpenCount.Id, HttpStatusCode.Conflict));
            open.Status = InventoryStockCountStatus.PendingReview;
            await db.SaveChangesAsync();
            Assert.Contains("açık bir tüm depo sayımı", await FirstRack(withOpenCount.Id, HttpStatusCode.Conflict));
            Assert.Contains("konumu boş stok bakiyesi", await FirstRack(withLooseStock.Id, HttpStatusCode.Conflict));
            Assert.Contains("konumu boş stok bakiyesi", await FirstRack(withTrackingMismatch.Id, HttpStatusCode.Conflict));
            await FirstRack(empty.Id, HttpStatusCode.Created);
            // This is a first-rack transition guard, not a restriction on an already racked warehouse.
            await FirstRack(WarehouseId, HttpStatusCode.Created);
            var blockedWarehouses = new[] { withOpenCount.Id, withLooseStock.Id, withTrackingMismatch.Id };
            Assert.False(await db.WarehouseLocations.AnyAsync(x => x.TenantId == TenantA && blockedWarehouses.Contains(x.WarehouseId)));
            Assert.Equal(4, await db.InventoryTransactions.CountAsync(x => x.TenantId == TenantA));
            Assert.Equal(12m, await db.InventoryTransactions.Where(x => x.TenantId == TenantA && x.WarehouseId == withLooseStock.Id && x.StorageLocationId == null).SumAsync(x => x.Quantity));
            Assert.False(await db.JournalEntries.AnyAsync(x => x.TenantId == TenantA));
            Assert.Equal(8, await db.AuditEvents.CountAsync(x => x.TenantId == TenantA && x.Action == "warehouse-location.created"));

            var transition = new Warehouse { Id = transitionWarehouseId, TenantId = TenantA, Code = "WH-TRANSITION", Name = "Transition", IsActive = true };
            db.Warehouses.Add(transition);
            await db.SaveChangesAsync();
            var countId = Guid.NewGuid();
            using var transitionTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(45));
            var countTask = client.PostAsJsonAsync("/api/warehouses/stock-counts", new
                { id = countId, warehouseId = transition.Id, locationId = (Guid?)null }, transitionTimeout.Token);
            var firstBulkTask = client.PostAsJsonAsync($"/api/warehouses/{transition.Id}/locations/bulk", new
                { items = new[] { Row("TRANSITION-CHILD", parentCode: "TRANSITION-PARENT"), Row("TRANSITION-PARENT") } }, transitionTimeout.Token);
            await Task.WhenAll(countTask, firstBulkTask);
            using var blockedCount = await countTask;
            using var successfulRack = await firstBulkTask;
            Assert.Equal(2, rendezvous.TransitionArrivals);
            Assert.Equal(HttpStatusCode.Conflict, blockedCount.StatusCode);
            Assert.Equal(HttpStatusCode.Created, successfulRack.StatusCode);
            Assert.Equal(2, await db.WarehouseLocations.CountAsync(x => x.TenantId == TenantA && x.WarehouseId == transition.Id));
            Assert.False(await db.InventoryStockCounts.AnyAsync(x => x.TenantId == TenantA && x.WarehouseId == transition.Id));
            Assert.False(await db.AuditEvents.AnyAsync(x => x.TenantId == TenantA && x.Resource == countId.ToString("D")));
            Assert.Equal(2, await db.AuditEvents.CountAsync(x => x.TenantId == TenantA && x.Action == "warehouse-location.created" && x.Resource.StartsWith("WH-TRANSITION/")));


        }
        finally
        {
            if (createdDb && connection is not null) await db.Database.EnsureDeletedAsync();
        }
    }

    private sealed class BulkRaceGateInterceptor(Guid transitionWarehouseId) : SaveChangesInterceptor
    {
        private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _arrivals;
        public int Arrivals => _arrivals;
        private readonly TaskCompletionSource _releaseTransition = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int _transitionArrivals;
        public int TransitionArrivals => _transitionArrivals;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context?.ChangeTracker.Entries<WarehouseLocation>()
                .Any(entry => entry.State == EntityState.Added && entry.Entity.Code == "RACE-SAME") == true)
            {
                if (Interlocked.Increment(ref _arrivals) == 2) _release.TrySetResult();
                await _release.Task.WaitAsync(TimeSpan.FromSeconds(25), cancellationToken);
            }

            if (eventData.Context is { } db)
            {
                var count = db.ChangeTracker.Entries<InventoryStockCount>().Any(entry =>
                    entry.State == EntityState.Added && entry.Entity.WarehouseId == transitionWarehouseId);
                var location = db.ChangeTracker.Entries<WarehouseLocation>().Any(entry =>
                    entry.State == EntityState.Added && entry.Entity.WarehouseId == transitionWarehouseId);
                if (count || location)
                {
                    // In the synthetic race only, force the count to be the deterministic SQL deadlock victim.
                    if (count) await db.Database.ExecuteSqlRawAsync("SET DEADLOCK_PRIORITY LOW", cancellationToken);
                    if (Interlocked.Increment(ref _transitionArrivals) == 2) _releaseTransition.TrySetResult();
                    await _releaseTransition.Task.WaitAsync(TimeSpan.FromSeconds(25), cancellationToken);
                }
            }
            return result;
        }
    }
}
