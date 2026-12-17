using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class FixedAssetRegisterIntegrationTests
{
    private static readonly Guid Tenant = ErpOperationCatalogTests.TenantA;
    private static readonly Guid EmployeeActive = Guid.Parse("ee000000-0000-0000-0000-000000000001");
    private static readonly Guid EmployeeTerminated = Guid.Parse("ee000000-0000-0000-0000-000000000002");
    private static readonly Guid Asset = Guid.Parse("fa000000-0000-0000-0000-000000000001");
    private static readonly Guid AssetDisposed = Guid.Parse("fa000000-0000-0000-0000-000000000002");
    private static readonly Guid CategoryA = Guid.Parse("fc000000-0000-0000-0000-000000000001");
    private static readonly Guid CategoryB = Guid.Parse("fc000000-0000-0000-0000-000000000002");

    [Fact]
    public async Task Assignment_filters_and_summary_are_tenant_scoped()
    {
        await using var factory = await SeededFactoryAsync();
        using var client = AdminClient(factory);
        using var all = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments")).Content.ReadAsStringAsync());
        Assert.Equal(3, all.RootElement.GetProperty("totalCount").GetInt32());
        using var open = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments?status=open")).Content.ReadAsStringAsync());
        Assert.Equal(2, open.RootElement.GetProperty("totalCount").GetInt32());
        using var returned = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments?status=returned")).Content.ReadAsStringAsync());
        Assert.Single(returned.RootElement.GetProperty("items").EnumerateArray());
        using var terminated = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments?status=terminatedEmployee")).Content.ReadAsStringAsync());
        Assert.Single(terminated.RootElement.GetProperty("items").EnumerateArray());
        using var query = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments?q=DV-REG&department=IT")).Content.ReadAsStringAsync());
        Assert.Equal(2, query.RootElement.GetProperty("totalCount").GetInt32());
        using var byQuery = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments?q=DV-REG")).Content.ReadAsStringAsync());
        Assert.Equal(2, byQuery.RootElement.GetProperty("totalCount").GetInt32());
        using var byDepartment = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments?department=IT")).Content.ReadAsStringAsync());
        Assert.Equal(3, byDepartment.RootElement.GetProperty("totalCount").GetInt32());
        using var none = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments?department=Finance")).Content.ReadAsStringAsync());
        Assert.Equal(0, none.RootElement.GetProperty("totalCount").GetInt32());
        using var summary = JsonDocument.Parse(await (await client.GetAsync("/api/fixed-assets/assignments/summary")).Content.ReadAsStringAsync());
        Assert.Equal(2, summary.RootElement.GetProperty("openCount").GetInt32());
        Assert.Equal(2, summary.RootElement.GetProperty("distinctEmployeeCount").GetInt32());
        Assert.Equal(0, summary.RootElement.GetProperty("activeAssetsWithoutOpenAssignment").GetInt32());
        Assert.Equal(1400m, summary.RootElement.GetProperty("openNetBookValueBase").GetDecimal());
        Assert.Equal(1, summary.RootElement.GetProperty("terminatedEmployeeOpenAssignmentCount").GetInt32());
    }

    [Fact]
    public async Task Assignment_lookups_share_the_read_permission_and_exclude_foreign_records()
    {
        await using var factory = await SeededFactoryAsync();
        using var client = factory.CreateClient();
        var reader = Guid.Parse("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
        var routes = new[] { "/api/fixed-assets/assignments", "/api/fixed-assets/assignments/employees", "/api/fixed-assets/assignments/filter-options" };
        foreach (var endpoint in routes)
        {
            Assert.True(PlatformPermissionCatalog.TryResolve(endpoint, "GET", endpoint, new Dictionary<string, string?>(), Tenant, reader, "TenantUser", out var permission));
            Assert.Equal("erp.fixed-assets.read", permission!.Permission.Code);
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(endpoint)).StatusCode);
        }
        ErpOperationCatalogTests.SetIdentity(client, reader, "TenantUser");
        foreach (var endpoint in routes)
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync(endpoint)).StatusCode);
        var foreignTenant = ErpOperationCatalogTests.TenantB;
        var foreignStaff = new EmployeeRecord { TenantId = foreignTenant, PersonnelCode = "P-OTHER", FullName = "Foreign Person", Department = "Foreign department", HireDate = new(2020, 1, 1) };
        var foreignAsset = new FixedAsset { TenantId = foreignTenant, AssetCode = "DV-B", Name = "Foreign asset", Category = "Foreign category", AcquisitionDate = new(2023, 1, 1), InServiceDate = new(2023, 1, 1), UsefulLifeMonths = 60 };
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.AddRange(foreignStaff, foreignAsset, new FixedAssetAssignment { TenantId = foreignTenant, AssetId = foreignAsset.Id, EmployeeId = foreignStaff.Id, AssignedDate = new(2024, 2, 1) });
            await db.SaveChangesAsync();
            var platform = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            platform.TenantPermissionRules.Add(new TenantPermissionRule
            {
                TenantId = Tenant, SubjectType = TenantPermissionSubjectType.User, SubjectUserId = reader,
                PermissionCode = "erp.fixed-assets.read", ResourceType = "erp.fixed-assets", Effect = TenantPermissionEffect.Allow, IsActive = true
            });
            await platform.SaveChangesAsync();
        }
        foreach (var endpoint in routes)
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(endpoint)).StatusCode);
        using var people = JsonDocument.Parse(await client.GetStringAsync(routes[1] + "?q=P-T"));
        Assert.Equal(EmployeeTerminated, Assert.Single(people.RootElement.GetProperty("items").EnumerateArray()).GetProperty("id").GetGuid());
        using var foreign = JsonDocument.Parse(await client.GetStringAsync(routes[1] + "?employeeId=" + foreignStaff.Id));
        Assert.Equal(0, foreign.RootElement.GetProperty("totalCount").GetInt32());
        using var options = JsonDocument.Parse(await client.GetStringAsync(routes[2]));
        Assert.Equal(new[] { "Makine", "Taşıt" }, options.RootElement.GetProperty("categories").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal("IT", Assert.Single(options.RootElement.GetProperty("departments").EnumerateArray()).GetString());
        using var filtered = JsonDocument.Parse(await client.GetStringAsync(routes[0] + $"?employeeId={EmployeeTerminated}&employmentStatus=Terminated&category=Makine&assignedFrom=2024-02-01&assignedTo=2024-02-01&page=1&pageSize=1"));
        Assert.Equal(1, filtered.RootElement.GetProperty("totalCount").GetInt32());
        Assert.Equal(EmployeeTerminated, Assert.Single(filtered.RootElement.GetProperty("items").EnumerateArray()).GetProperty("employeeId").GetGuid());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(routes[0] + "?assignedFrom=2024-03-01&assignedTo=2024-02-01")).StatusCode);
        using var farPage = JsonDocument.Parse(await client.GetStringAsync(routes[0] + "?page=2147483647&pageSize=100"));
        Assert.Empty(farPage.RootElement.GetProperty("items").EnumerateArray());
    }

    [Fact]
    public async Task Depreciation_report_sums_opening_period_and_closing_and_validates_range()
    {
        await using var factory = await SeededFactoryAsync();
        using var client = AdminClient(factory);
        using var response = await client.GetAsync("/api/fixed-assets/depreciation-report?from=2025-02-01&to=2025-03-01&book=both&includeDisposed=true");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var groups = body.RootElement.GetProperty("groups").EnumerateArray().ToArray();
        Assert.Equal(new[] { "Makine", "Taşıt" }, groups.Select(x => x.GetProperty("category").GetString()));
        var machine = groups.Single(x => x.GetProperty("category").GetString() == "Makine");
        Assert.Equal(100m, machine.GetProperty("subtotal").GetProperty("openingAccumulatedBase").GetDecimal());
        Assert.Equal(200m, machine.GetProperty("subtotal").GetProperty("periodDepreciationBase").GetDecimal());
        Assert.Equal(300m, machine.GetProperty("subtotal").GetProperty("closingAccumulatedBase").GetDecimal());
        var row = machine.GetProperty("items").EnumerateArray().Single();
        Assert.Equal(40m, row.GetProperty("taxPeriodDepreciationBase").GetDecimal());
        Assert.Equal(160m, row.GetProperty("differenceBase").GetDecimal());
        Assert.True(row.GetProperty("netBookValueBase").GetDecimal() > 0);
        var disposed = groups.Single(x => x.GetProperty("category").GetString() == "Taşıt").GetProperty("items").EnumerateArray().Single();
        Assert.True(disposed.GetProperty("netBookValueBase").ValueKind == JsonValueKind.Null);
        using var flat = JsonDocument.Parse(await client.GetStringAsync("/api/fixed-assets/depreciation-report/rows?from=2025-02-01&to=2025-03-01&book=both&includeDisposed=true"));
        var flatMachine = flat.RootElement.GetProperty("rows").EnumerateArray().Single(x => x.GetProperty("category").GetString() == "Makine");
        Assert.Equal(300m, flatMachine.GetProperty("closingAccumulatedBase").GetDecimal());
        Assert.Equal(40m, flatMachine.GetProperty("taxPeriodDepreciationBase").GetDecimal());
        using var accountingOnly = JsonDocument.Parse(await client.GetStringAsync("/api/fixed-assets/depreciation-report/rows?from=2025-02-01&to=2025-03-01"));
        Assert.True(accountingOnly.RootElement.GetProperty("rows")[0].GetProperty("taxPeriodDepreciationBase").ValueKind == JsonValueKind.Null);
        using var reversed = await client.GetAsync("/api/fixed-assets/depreciation-report?from=2025-04-01&to=2025-03-01");
        Assert.Equal(HttpStatusCode.BadRequest, reversed.StatusCode);
        using var tooLong = await client.GetAsync("/api/fixed-assets/depreciation-report?from=2023-01-01&to=2025-02-01");
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
    }

    [Fact]
    public async Task Category_create_update_deactivate_and_asset_create_enforce_rules()
    {
        await using var factory = await SeededFactoryAsync();
        using var client = AdminClient(factory);
        using var create = await client.PostAsJsonAsync("/api/fixed-assets/categories", new { code = "IT", name = "Bilişim", defaultUsefulLifeMonths = 48, defaultResidualPercent = 10m, defaultVukUsefulLifeCode = "4.2" });
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        using var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync());
        var id = created.RootElement.GetProperty("id").GetGuid();
        var rowVersion = created.RootElement.GetProperty("rowVersion").GetString();
        using var stale = await client.PutAsJsonAsync($"/api/fixed-assets/categories/{id}", new { code = "CHANGED", name = "Bilişim güncel", defaultUsefulLifeMonths = 60, defaultResidualPercent = 5m, defaultVukUsefulLifeCode = "4.3", rowVersion = "stale" });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        using var update = await client.PutAsJsonAsync($"/api/fixed-assets/categories/{id}", new { code = "CHANGED", name = "Bilişim güncel", defaultUsefulLifeMonths = 60, defaultResidualPercent = 5m, defaultVukUsefulLifeCode = "4.3", rowVersion });
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        using var updated = JsonDocument.Parse(await update.Content.ReadAsStringAsync());
        Assert.Equal("IT", updated.RootElement.GetProperty("code").GetString());
        using var deactivate = await client.PostAsync($"/api/fixed-assets/categories/{id}/deactivate", null);
        Assert.Equal(HttpStatusCode.OK, deactivate.StatusCode);
        using var inactive = await client.PostAsJsonAsync("/api/fixed-assets", new { assetCode = "DV-INACTIVE", name = "No category", categoryId = id, acquisitionDate = "2025-01-01", inServiceDate = "2025-01-01", acquisitionCostBase = 100m, residualValueBase = 0m, usefulLifeMonths = 48 });
        Assert.Equal(HttpStatusCode.BadRequest, inactive.StatusCode);
        using var active = await client.PostAsJsonAsync("/api/fixed-assets", new { assetCode = "DV-CAT", name = "Category asset", categoryId = CategoryA, acquisitionDate = "2025-01-01", inServiceDate = "2025-01-01", acquisitionCostBase = 100m, residualValueBase = 0m, usefulLifeMonths = 48 });
        Assert.Equal(HttpStatusCode.Created, active.StatusCode);
        using var activeBody = JsonDocument.Parse(await active.Content.ReadAsStringAsync());
        Assert.Equal("Makine", activeBody.RootElement.GetProperty("category").GetString());
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.FixedAssetCategories.Add(new FixedAssetCategory { TenantId = ErpOperationCatalogTests.TenantB, Code = "YAB", Name = "Başka firma", DefaultUsefulLifeMonths = 12 });
            await db.SaveChangesAsync();
        }
        using var isolatedList = await client.GetAsync("/api/fixed-assets/categories");
        using var isolatedBody = JsonDocument.Parse(await isolatedList.Content.ReadAsStringAsync());
        Assert.DoesNotContain(isolatedBody.RootElement.EnumerateArray(), x => x.GetProperty("code").GetString() == "YAB");
    }

    [Fact]
    public async Task Category_delete_requires_current_admin_and_blocks_active_and_disposed_asset_links()
    {
        await using var factory = await SeededFactoryAsync();
        var versionBytes = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        var unused = new FixedAssetCategory { TenantId = Tenant, Code = "BOS", Name = "Boş kategori", DefaultUsefulLifeMonths = 12, RowVersion = versionBytes };
        var foreign = new FixedAssetCategory { TenantId = ErpOperationCatalogTests.TenantB, Code = "YAB", Name = "Başka firma", DefaultUsefulLifeMonths = 12, RowVersion = versionBytes };
        var tenantUser = Guid.Parse("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"); // Reader from shared fixture.
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.FixedAssetCategories.AddRange(unused, foreign);
            await db.SaveChangesAsync();
            var platform = scope.ServiceProvider.GetRequiredService<PlatformDbContext>();
            platform.TenantPermissionRules.Add(new TenantPermissionRule
            {
                TenantId = Tenant, SubjectType = TenantPermissionSubjectType.User, SubjectUserId = tenantUser,
                PermissionCode = "erp.fixed-assets.delete", ResourceType = "erp.fixed-assets", Effect = TenantPermissionEffect.Allow, IsActive = true
            });
            await platform.SaveChangesAsync();
        }
        var version = Convert.ToBase64String(versionBytes);
        static string Route(Guid id, string version) => $"/api/fixed-assets/categories/{id}?rowVersion={Uri.EscapeDataString(version)}";
        using var client = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.DeleteAsync(Route(unused.Id, version))).StatusCode);
        ErpOperationCatalogTests.SetIdentity(client, tenantUser, "TenantUser");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync(Route(unused.Id, version))).StatusCode);
        ErpOperationCatalogTests.SetIdentity(client, tenantUser, "TenantAdmin");
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync(Route(unused.Id, version))).StatusCode);

        ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin");
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync(Route(foreign.Id, version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.DeleteAsync($"/api/fixed-assets/categories/{unused.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.DeleteAsync(Route(unused.Id, "old-revision"))).StatusCode);
        foreach (var linked in new[] { CategoryA, CategoryB })
        {
            using var rejected = await client.DeleteAsync(Route(linked, version));
            Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
            using var body = JsonDocument.Parse(await rejected.Content.ReadAsStringAsync());
            Assert.Contains("bir kıymete bağlı", body.RootElement.GetProperty("error").GetString());
        }
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Route(unused.Id, version))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteAsync(Route(unused.Id, version))).StatusCode);

        await using var finalScope = factory.Services.CreateAsyncScope();
        var finalDb = finalScope.ServiceProvider.GetRequiredService<TenantDbContext>();
        Assert.Equal(new[] { CategoryA, CategoryB }, await finalDb.FixedAssets.Where(x => x.TenantId == Tenant)
            .OrderBy(x => x.Id).Select(x => x.CategoryId!.Value).ToArrayAsync());
        Assert.True(await finalDb.FixedAssetCategories.AnyAsync(x => x.Id == foreign.Id));
        Assert.Equal(2, await finalDb.FixedAssetCategories.CountAsync(x => x.TenantId == Tenant));
        var audit = Assert.Single(await finalDb.AuditEvents.Where(x => x.Action == "fixed-asset.category-deleted").ToListAsync());
        Assert.Equal(Tenant, audit.TenantId);
        Assert.Equal(ErpOperationCatalogTests.Admin, audit.UserId);
        Assert.Equal("BOS", audit.Resource);
    }

    private static async Task<ErpOperationCatalogTests.ErpOperationApiFactory> SeededFactoryAsync()
    {
        var factory = new ErpOperationCatalogTests.ErpOperationApiFactory();
        await ErpOperationCatalogTests.SeedAsync(factory, _ => { });
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var active = new EmployeeRecord { Id = EmployeeActive, TenantId = Tenant, PersonnelCode = "P-A", FullName = "Active Person", Department = "IT", HireDate = new DateOnly(2020, 1, 1) };
        var exited = new EmployeeRecord { Id = EmployeeTerminated, TenantId = Tenant, PersonnelCode = "P-T", FullName = "Exited Person", Department = "IT", Status = EmployeeEmploymentStatus.Terminated, HireDate = new DateOnly(2020, 1, 1) };
        db.EmployeeRecords.AddRange(active, exited);
        db.FixedAssetCategories.AddRange(new FixedAssetCategory { Id = CategoryA, TenantId = Tenant, Code = "MAK", Name = "Makine", DefaultUsefulLifeMonths = 60, RowVersion = [1, 2, 3, 4, 5, 6, 7, 8] }, new FixedAssetCategory { Id = CategoryB, TenantId = Tenant, Code = "TAS", Name = "Taşıt", DefaultUsefulLifeMonths = 60, RowVersion = [1, 2, 3, 4, 5, 6, 7, 8] });
        db.FixedAssets.AddRange(new FixedAsset { Id = Asset, TenantId = Tenant, AssetCode = "DV-REG", Name = "Test asset", Category = "Makine", CategoryId = CategoryA, AcquisitionDate = new DateOnly(2024, 1, 1), InServiceDate = new DateOnly(2024, 1, 1), AcquisitionCostBase = 1000m, AccumulatedDepreciationBase = 300m, UsefulLifeMonths = 60 },
            new FixedAsset { Id = AssetDisposed, TenantId = Tenant, AssetCode = "DV-DISP", Name = "Disposed", Category = "Taşıt", CategoryId = CategoryB, AcquisitionDate = new DateOnly(2024, 1, 1), InServiceDate = new DateOnly(2024, 1, 1), AcquisitionCostBase = 500m, AccumulatedDepreciationBase = 100m, UsefulLifeMonths = 60, Status = FixedAssetStatus.Disposed });
        db.FixedAssetAssignments.AddRange(new FixedAssetAssignment { TenantId = Tenant, AssetId = Asset, EmployeeId = EmployeeActive, AssignedDate = new DateOnly(2024, 1, 1) }, new FixedAssetAssignment { TenantId = Tenant, AssetId = Asset, EmployeeId = EmployeeTerminated, AssignedDate = new DateOnly(2024, 2, 1) }, new FixedAssetAssignment { TenantId = Tenant, AssetId = AssetDisposed, EmployeeId = EmployeeActive, AssignedDate = new DateOnly(2024, 1, 1), ReturnedDate = new DateOnly(2024, 6, 1) });
        db.FixedAssetDepreciationPostings.AddRange(Posting(Asset, new DateOnly(2025, 1, 1), 100m), Posting(Asset, new DateOnly(2025, 2, 1), 80m), Posting(Asset, new DateOnly(2025, 3, 1), 120m), Posting(Asset, new DateOnly(2025, 4, 1), 200m));
        db.FixedAssetDisposals.Add(new FixedAssetDisposal { TenantId = Tenant, AssetId = AssetDisposed, DisposalDate = new DateOnly(2025, 2, 15), Reason = "Sold", PostedAccumulatedDepreciationBase = 150m, BookValueBase = 350m, IdempotencyKey = Guid.NewGuid() });
        var month = new DateOnly(2025, 2, 1);
        var taxSource = TaxSourceId(Asset, month);
        var journal = new JournalEntry { TenantId = Tenant, EntryDate = new DateOnly(2025, 2, 28), Code = "TAX-1", Description = "Tax depreciation", SourceType = "FixedAssetTaxDepreciation", SourceId = taxSource, CreatedByUserId = ErpOperationCatalogTests.Admin };
        journal.Lines.Add(new JournalEntryLine { TenantId = Tenant, AccountId = Guid.NewGuid(), Debit = 40m, Credit = 0m, LineNumber = 1 });
        db.JournalEntries.Add(journal);
        await db.SaveChangesAsync();
        return factory;
    }
    private static FixedAssetDepreciationPosting Posting(Guid asset, DateOnly month, decimal amount) => new() { TenantId = Tenant, AssetId = asset, PeriodStart = month, PeriodEnd = month.AddMonths(1).AddDays(-1), AmountBase = amount, JournalEntryId = Guid.NewGuid() };
    private static Guid TaxSourceId(Guid asset, DateOnly month) => new(SHA256.HashData(Encoding.UTF8.GetBytes($"{asset:N}:{month:yyyy-MM}")).AsSpan(0, 16));
    private static HttpClient AdminClient(ErpOperationCatalogTests.ErpOperationApiFactory factory)
    {
        var client = factory.CreateClient(); ErpOperationCatalogTests.SetIdentity(client, ErpOperationCatalogTests.Admin, "TenantAdmin"); return client;
    }
}


