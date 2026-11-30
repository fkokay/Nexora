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

public sealed class FixedAssetDepreciationIntegrationTests
{
    [Fact]
    public async Task Depreciation_posts_in_order_and_schedule_matches_balanced_tenant_journals()
    {
        var tenantId = Guid.NewGuid();
        var otherTenantId = Guid.NewGuid();
        var userId = Guid.NewGuid();
        var asset = new FixedAsset
        {
            TenantId = tenantId,
            AssetCode = "DEP-001",
            Name = "Three month test asset",
            AcquisitionDate = new DateOnly(2025, 1, 1),
            InServiceDate = new DateOnly(2025, 1, 1),
            AcquisitionCostBase = 1000m,
            ResidualValueBase = 0m,
            UsefulLifeMonths = 3,
            VukUsefulLifeCode = "TEST-VUK",
            VukUsefulLifeDescription = "Test profile",
            VukUsefulLifeTableYear = DateTime.UtcNow.Year,
            VukUsefulLifeCommuniqueNumber = 1,
            VukUsefulLifeMonths = 60,
            VukNormalDepreciationRatePercent = 20m,
            VukTaxDepreciationStartDate = new DateOnly(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1).AddMonths(-1)
        };
        var batchAsset = new FixedAsset
        {
            TenantId = tenantId, AssetCode = "DEP-BATCH", Name = "Batch test asset", Category = "Makine", AcquisitionDate = new DateOnly(2025, 1, 1),
            InServiceDate = new DateOnly(2025, 1, 1), AcquisitionCostBase = 1000m, ResidualValueBase = 0m, UsefulLifeMonths = 5
        };
        var databaseName = $"fixed-asset-depreciation-{Guid.NewGuid():N}";
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddDbContext<TenantDbContext>(options => options.UseInMemoryDatabase(databaseName));
        builder.Services.AddAuthentication("asset-test").AddScheme<AuthenticationSchemeOptions, ReportTestAuthenticationHandler>("asset-test", _ => { });
        builder.Services.AddAuthorization();
        await using var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapFixedAssetEndpoints();
        app.MapFixedAssetDepreciationRunEndpoints();
        await app.StartAsync();

        Guid expenseId;
        Guid accumulatedId;
        Guid taxExpenseId;
        Guid taxAccumulatedId;
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            await db.Database.EnsureCreatedAsync();
            db.Tenants.AddRange(
                new Tenant { Id = tenantId, Name = "Depreciation test", Slug = $"depreciation-{tenantId:N}" },
                new Tenant { Id = otherTenantId, Name = "Other tenant", Slug = $"depreciation-{otherTenantId:N}" });
            var expense = new LedgerAccount { TenantId = tenantId, Code = "FA-EXP", Name = "Depreciation expense" };
            var accumulated = new LedgerAccount { TenantId = tenantId, Code = "FA-ACC", Name = "Accumulated depreciation" };
            var taxExpense = new LedgerAccount { TenantId = tenantId, Code = "FA-TAX-EXP", Name = "Tax depreciation expense" };
            var taxAccumulated = new LedgerAccount { TenantId = tenantId, Code = "FA-TAX-ACC", Name = "Tax accumulated depreciation" };
            expenseId = expense.Id;
            accumulatedId = accumulated.Id;
            taxExpenseId = taxExpense.Id;
            taxAccumulatedId = taxAccumulated.Id;
            db.LedgerAccounts.AddRange(expense, accumulated, taxExpense, taxAccumulated);
            db.LedgerAccountMappings.AddRange(
                new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FixedAssetDepreciationExpense, AccountId = expense.Id },
                new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FixedAssetAccumulatedDepreciation, AccountId = accumulated.Id },
                new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FixedAssetTaxDepreciationExpense, AccountId = taxExpense.Id },
                new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FixedAssetTaxAccumulatedDepreciation, AccountId = taxAccumulated.Id });
            db.FixedAssets.AddRange(asset, batchAsset);
            await db.SaveChangesAsync();
        }

        using var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Test-Tenant", tenantId.ToString("D"));
        client.DefaultRequestHeaders.Add("X-Test-User", userId.ToString("D"));

        using var invalidDate = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/depreciation-postings", new { periodStart = "2025-02-15" });
        Assert.Equal(HttpStatusCode.BadRequest, invalidDate.StatusCode);

        using var marchOutOfOrder = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/depreciation-postings", new { periodStart = "2025-03-01" });
        Assert.Equal(HttpStatusCode.Conflict, marchOutOfOrder.StatusCode);

        using var february = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/depreciation-postings", new { periodStart = "2025-02-01" });
        Assert.Equal(HttpStatusCode.Created, february.StatusCode);
        using var februaryBody = JsonDocument.Parse(await february.Content.ReadAsStringAsync());
        Assert.Equal(333.33m, februaryBody.RootElement.GetProperty("amountBase").GetDecimal());

        using var duplicate = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/depreciation-postings", new { periodStart = "2025-02-01" });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);

        using var scheduleResponse = await client.GetAsync($"/api/fixed-assets/{asset.Id}/depreciation-schedule?through=2025-04-30");
        Assert.Equal(HttpStatusCode.OK, scheduleResponse.StatusCode);
        using var schedule = JsonDocument.Parse(await scheduleResponse.Content.ReadAsStringAsync());
        var rows = schedule.RootElement.GetProperty("rows").EnumerateArray().ToArray();
        Assert.Equal(3, rows.Length);
        Assert.Equal("2025-02-01", rows[0].GetProperty("periodStart").GetString());
        Assert.Equal(333.33m, rows[0].GetProperty("amountBase").GetDecimal());
        Assert.True(rows[0].GetProperty("isPosted").GetBoolean());
        Assert.Equal("2025-03-01", rows[1].GetProperty("periodStart").GetString());
        Assert.Equal(333.33m, rows[1].GetProperty("amountBase").GetDecimal());
        Assert.False(rows[1].GetProperty("isPosted").GetBoolean());
        Assert.Equal(1000m, rows.Sum(row => row.GetProperty("amountBase").GetDecimal()));
        Assert.Equal(333.34m, rows[2].GetProperty("amountBase").GetDecimal());

        using var march = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/depreciation-postings", new { periodStart = "2025-03-01" });
        Assert.Equal(HttpStatusCode.Created, march.StatusCode);
        using var marchBody = JsonDocument.Parse(await march.Content.ReadAsStringAsync());
        Assert.Equal(333.33m, marchBody.RootElement.GetProperty("amountBase").GetDecimal());
        using var april = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/depreciation-postings", new { periodStart = "2025-04-01" });
        Assert.Equal(HttpStatusCode.Created, april.StatusCode);
        using var aprilBody = JsonDocument.Parse(await april.Content.ReadAsStringAsync());
        Assert.Equal(333.34m, aprilBody.RootElement.GetProperty("amountBase").GetDecimal());

        using var preview = await client.GetAsync("/api/fixed-assets/depreciation-runs/preview?through=2025-03-01&catchUp=true");
        Assert.Equal(HttpStatusCode.OK, preview.StatusCode);
        using var previewBody = JsonDocument.Parse(await preview.Content.ReadAsStringAsync());
        var batchRow = previewBody.RootElement.GetProperty("toPost").EnumerateArray().Single(x => x.GetProperty("assetId").GetGuid() == batchAsset.Id);
        Assert.Equal(2, batchRow.GetProperty("months").GetInt32());
        Assert.Equal(400m, batchRow.GetProperty("amountBase").GetDecimal());
        using var filteredPreview = await client.GetAsync("/api/fixed-assets/depreciation-runs/preview?through=2025-03-01&catchUp=true&category=Taşıt");
        using var filteredBody = JsonDocument.Parse(await filteredPreview.Content.ReadAsStringAsync());
        Assert.Empty(filteredBody.RootElement.GetProperty("toPost").EnumerateArray());
        using var noCatchUp = await client.GetAsync("/api/fixed-assets/depreciation-runs/preview?through=2025-03-01&catchUp=false");
        using var noCatchUpBody = JsonDocument.Parse(await noCatchUp.Content.ReadAsStringAsync());
        Assert.Contains(noCatchUpBody.RootElement.GetProperty("skipped").EnumerateArray(), x =>
            x.GetProperty("assetId").GetGuid() == batchAsset.Id && x.GetProperty("reason").GetString() == "behind");
        using var invalidThrough = await client.GetAsync("/api/fixed-assets/depreciation-runs/preview?through=2025-03-02");
        Assert.Equal(HttpStatusCode.BadRequest, invalidThrough.StatusCode);
        var futureMonth = new DateOnly(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1).AddMonths(1);
        using var futureThrough = await client.GetAsync($"/api/fixed-assets/depreciation-runs/preview?through={futureMonth:yyyy-MM-dd}");
        Assert.Equal(HttpStatusCode.BadRequest, futureThrough.StatusCode);

        using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var mappings = await db.LedgerAccountMappings.Where(x => x.TenantId == tenantId &&
                (x.MappingKey == LedgerMappingKeys.FixedAssetDepreciationExpense || x.MappingKey == LedgerMappingKeys.FixedAssetAccumulatedDepreciation)).ToListAsync();
            db.LedgerAccountMappings.RemoveRange(mappings);
            await db.SaveChangesAsync();
        }
        using (var missingMappings = await client.GetAsync("/api/fixed-assets/depreciation-runs/preview?through=2025-03-01"))
        using (var missingMappingsBody = JsonDocument.Parse(await missingMappings.Content.ReadAsStringAsync()))
        {
            Assert.Equal(HttpStatusCode.OK, missingMappings.StatusCode);
            Assert.False(missingMappingsBody.RootElement.GetProperty("canPost").GetBoolean());
            Assert.Contains("hesaplar", missingMappingsBody.RootElement.GetProperty("blockingReason").GetString(), StringComparison.OrdinalIgnoreCase);
        }
        using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            db.LedgerAccountMappings.AddRange(
                new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FixedAssetDepreciationExpense, AccountId = expenseId },
                new LedgerAccountMapping { TenantId = tenantId, MappingKey = LedgerMappingKeys.FixedAssetAccumulatedDepreciation, AccountId = accumulatedId });
            db.JournalEntries.Add(new JournalEntry { TenantId = tenantId, Code = "FY-CLOSE-20250201-20250228", EntryDate = new DateOnly(2025, 2, 28),
                Description = "Test fiscal close", SourceType = "FiscalYearClose", SourceId = Guid.NewGuid(), CreatedByUserId = userId });
            await db.SaveChangesAsync();
        }
        using (var selectedClosedMonth = await client.GetAsync("/api/fixed-assets/depreciation-runs/preview?through=2025-02-01"))
        using (var selectedClosedBody = JsonDocument.Parse(await selectedClosedMonth.Content.ReadAsStringAsync()))
        {
            Assert.False(selectedClosedBody.RootElement.GetProperty("canPost").GetBoolean());
            Assert.Contains("kapalı", selectedClosedBody.RootElement.GetProperty("blockingReason").GetString(), StringComparison.OrdinalIgnoreCase);
        }
        using (var earlierClosedMonth = await client.GetAsync("/api/fixed-assets/depreciation-runs/preview?through=2025-03-01"))
        using (var earlierClosedBody = JsonDocument.Parse(await earlierClosedMonth.Content.ReadAsStringAsync()))
            Assert.Contains(earlierClosedBody.RootElement.GetProperty("skipped").EnumerateArray(), x =>
                x.GetProperty("assetId").GetGuid() == batchAsset.Id && x.GetProperty("reason").GetString() == "closedPeriod");
        using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            var close = await db.JournalEntries.SingleAsync(x => x.TenantId == tenantId && x.SourceType == "FiscalYearClose");
            db.JournalEntries.Remove(close);
            await db.SaveChangesAsync();
        }

        var idempotencyKey = Guid.NewGuid();
        var batchRequest = new { through = "2025-03-01", catchUp = true, idempotencyKey };
        using var batchPost = await client.PostAsJsonAsync("/api/fixed-assets/depreciation-runs", batchRequest);
        Assert.Equal(HttpStatusCode.Created, batchPost.StatusCode);
        using var batchBody = JsonDocument.Parse(await batchPost.Content.ReadAsStringAsync());
        Assert.Equal(2, batchBody.RootElement.GetProperty("journalEntryCodes").GetArrayLength());
        using var replay = await client.PostAsJsonAsync("/api/fixed-assets/depreciation-runs", batchRequest);
        Assert.Equal(HttpStatusCode.OK, replay.StatusCode);
        using var duplicatePeriod = await client.PostAsJsonAsync("/api/fixed-assets/depreciation-runs", new { through = "2025-03-01", catchUp = true, idempotencyKey = Guid.NewGuid() });
        Assert.Equal(HttpStatusCode.Conflict, duplicatePeriod.StatusCode);
        using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TenantDbContext>();
            Assert.Equal(2, await db.FixedAssetDepreciationPostings.CountAsync(x => x.AssetId == batchAsset.Id));
            Assert.Single(await db.FixedAssetDepreciationRuns.ToListAsync());
            var runId = batchBody.RootElement.GetProperty("id").GetGuid();
            Assert.Equal(2, await db.JournalEntries.CountAsync(x => x.SourceType == "FixedAssetDepreciation" && x.Code.Contains("-T")));
            foreach (var batchPosting in await db.FixedAssetDepreciationPostings.Where(x => x.RunId == runId).ToListAsync())
                Assert.Equal(2, await db.JournalEntryLines.CountAsync(x => x.JournalEntryId == batchPosting.JournalEntryId));
        }
        using var afterBatchSingle = await client.PostAsJsonAsync($"/api/fixed-assets/{batchAsset.Id}/depreciation-postings", new { periodStart = "2025-04-01" });
        Assert.Equal(HttpStatusCode.Created, afterBatchSingle.StatusCode);
        using var history = await client.GetAsync("/api/fixed-assets/depreciation-runs?page=1&pageSize=10");
        Assert.Equal(HttpStatusCode.OK, history.StatusCode);
        using var historyBody = JsonDocument.Parse(await history.Content.ReadAsStringAsync());
        Assert.Single(historyBody.RootElement.GetProperty("items").EnumerateArray());

        var taxMonth = new DateOnly(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1);
        using var taxPosting = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/tax-depreciation-postings", new { periodStart = taxMonth.ToString("yyyy-MM-dd") });
        Assert.Equal(HttpStatusCode.Created, taxPosting.StatusCode);
        using var taxPostingBody = JsonDocument.Parse(await taxPosting.Content.ReadAsStringAsync());
        Assert.Equal(16.67m, taxPostingBody.RootElement.GetProperty("amountBase").GetDecimal());
        Assert.False(taxPostingBody.RootElement.GetProperty("isStatutoryFiling").GetBoolean());
        using var duplicateTaxPosting = await client.PostAsJsonAsync($"/api/fixed-assets/{asset.Id}/tax-depreciation-postings", new { periodStart = taxMonth.ToString("yyyy-MM-dd") });
        Assert.Equal(HttpStatusCode.Conflict, duplicateTaxPosting.StatusCode);
        using var taxScheduleResponse = await client.GetAsync($"/api/fixed-assets/{asset.Id}/tax-depreciation-schedule?through={taxMonth.AddMonths(1).AddDays(-1):yyyy-MM-dd}");
        Assert.Equal(HttpStatusCode.OK, taxScheduleResponse.StatusCode);
        using var taxSchedule = JsonDocument.Parse(await taxScheduleResponse.Content.ReadAsStringAsync());
        var postedTaxRow = taxSchedule.RootElement.GetProperty("rows").EnumerateArray().Single(row => row.GetProperty("periodStart").GetString() == taxMonth.ToString("yyyy-MM-dd"));
        Assert.True(postedTaxRow.GetProperty("isPosted").GetBoolean());
        Assert.Equal(16.67m, postedTaxRow.GetProperty("amountBase").GetDecimal());

        using var foreignClient = app.GetTestClient();
        foreignClient.DefaultRequestHeaders.Add("X-Test-Tenant", otherTenantId.ToString("D"));
        Assert.Equal(HttpStatusCode.NotFound, (await foreignClient.GetAsync($"/api/fixed-assets/{asset.Id}/depreciation-schedule")).StatusCode);

        await using var verifyScope = app.Services.CreateAsyncScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<TenantDbContext>();
        var posting = await verifyDb.FixedAssetDepreciationPostings.SingleAsync(x => x.TenantId == tenantId && x.AssetId == asset.Id
            && x.PeriodStart == new DateOnly(2025, 2, 1));
        Assert.Equal(new DateOnly(2025, 2, 1), posting.PeriodStart);
        Assert.Equal(new DateOnly(2025, 2, 28), posting.PeriodEnd);
        Assert.Equal(333.33m, posting.AmountBase);
        Assert.Equal(userId, posting.PostedByUserId);
        var journal = await verifyDb.JournalEntries.Include(x => x.Lines).SingleAsync(x => x.Id == posting.JournalEntryId);
        Assert.Equal("FixedAssetDepreciation", journal.SourceType);
        Assert.Equal(333.33m, journal.Lines.Sum(x => x.Debit));
        Assert.Equal(333.33m, journal.Lines.Sum(x => x.Credit));
        Assert.Equal(expenseId, journal.Lines.Single(x => x.Debit > 0).AccountId);
        Assert.Equal(accumulatedId, journal.Lines.Single(x => x.Credit > 0).AccountId);
        Assert.Equal(1000m, (await verifyDb.FixedAssets.SingleAsync(x => x.Id == asset.Id)).AccumulatedDepreciationBase);
        Assert.True(await verifyDb.AuditEvents.AnyAsync(x => x.TenantId == tenantId && x.Action == "fixed-asset.depreciation-posted"));
        var assetJournalIds = await verifyDb.FixedAssetDepreciationPostings.Where(x => x.TenantId == tenantId && x.AssetId == asset.Id)
            .Select(x => x.JournalEntryId).ToArrayAsync();
        var depreciationJournals = await verifyDb.JournalEntries.Include(x => x.Lines)
            .Where(x => x.TenantId == tenantId && x.SourceType == "FixedAssetDepreciation" && assetJournalIds.Contains(x.Id)).ToListAsync();
        Assert.Equal(3, depreciationJournals.Count);
        Assert.Equal(1000m, depreciationJournals.Sum(x => x.Lines.Sum(line => line.Debit)));
        Assert.Equal(1000m, depreciationJournals.Sum(x => x.Lines.Sum(line => line.Credit)));
        var taxJournal = await verifyDb.JournalEntries.Include(x => x.Lines).SingleAsync(x => x.TenantId == tenantId &&
            x.SourceType == "FixedAssetTaxDepreciation" && x.SourceId == TaxDepreciationSourceId(asset.Id, taxMonth));
        Assert.Equal(16.67m, taxJournal.Lines.Sum(line => line.Debit));
        Assert.Equal(taxExpenseId, taxJournal.Lines.Single(line => line.Debit > 0).AccountId);
        Assert.Equal(taxAccumulatedId, taxJournal.Lines.Single(line => line.Credit > 0).AccountId);
        Assert.Equal(1000m, (await verifyDb.FixedAssets.SingleAsync(x => x.TenantId == tenantId && x.Id == asset.Id)).AccumulatedDepreciationBase);
    }

    private static Guid TaxDepreciationSourceId(Guid assetId, DateOnly month)
    {
        var hash = System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{assetId:N}:{month:yyyy-MM}"));
        return new Guid(hash.AsSpan(0, 16));
    }
}
