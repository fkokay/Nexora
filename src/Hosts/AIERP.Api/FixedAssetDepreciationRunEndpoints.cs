using System.Data;
using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

/// <summary>Shared book-depreciation arithmetic used by schedule, single posting and batch posting.</summary>
internal static class FixedAssetDepreciationCalculation
{
    public static DateOnly FirstMonth(FixedAsset asset) => new DateOnly(asset.InServiceDate.Year, asset.InServiceDate.Month, 1).AddMonths(1);
    public static DateOnly FinalMonth(FixedAsset asset) => FirstMonth(asset).AddMonths(asset.UsefulLifeMonths - 1);
    public static decimal Remaining(FixedAsset asset) => asset.AcquisitionCostBase - asset.ResidualValueBase - asset.AccumulatedDepreciationBase;
    public static decimal Amount(FixedAsset asset, DateOnly month, decimal remaining)
    {
        var depreciable = asset.AcquisitionCostBase - asset.ResidualValueBase;
        var plannedPerMonth = decimal.Max(0.01m, decimal.Round(depreciable / asset.UsefulLifeMonths, 2, MidpointRounding.AwayFromZero));
        return month == FinalMonth(asset) ? remaining : decimal.Min(plannedPerMonth, remaining);
    }
}

public static class FixedAssetDepreciationRunEndpoints
{
    private const string ExpenseKey = LedgerMappingKeys.FixedAssetDepreciationExpense;
    private const string AccumulatedKey = LedgerMappingKeys.FixedAssetAccumulatedDepreciation;
    private sealed record AmountLine(DateOnly PeriodStart, decimal AmountBase);
    private sealed record AssetPlan(FixedAsset Asset, List<AmountLine> Periods);

    public static void MapFixedAssetDepreciationRunEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/fixed-assets/depreciation-runs").WithTags("Sabit Kıymetler").RequireAuthorization();
        group.MapGet("/preview", async (DateOnly? through, bool? catchUp, string? category, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out _)) return Results.Forbid();
            var month = through ?? CurrentMonth();
            if (month.Day != 1 || month > CurrentMonth()) return Results.BadRequest(new { error = "Dönem ayın ilk günü olmalı ve geçerli ayı aşmamalıdır." });
            return Results.Ok(await PreviewAsync(db, tenantId, month, catchUp ?? true, Clean(category), ct));
        });
        group.MapPost("/", async (FixedAssetDepreciationRunRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out var userId)) return Results.Forbid();
            if (request.Through == default || request.Through.Day != 1 || request.Through > CurrentMonth() || request.IdempotencyKey == Guid.Empty ||
                request.Category?.Length > 80 || request.Description?.Length > 200)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["request"] = ["Dönem, işlem anahtarı, kategori veya açıklama geçersiz."] });
            await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
            if (!await TenantExistsUnderLockAsync(db, tenantId, ct)) return Results.NotFound();
            var prior = await db.FixedAssetDepreciationRuns.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.IdempotencyKey == request.IdempotencyKey, ct);
            if (prior is not null)
            {
                if (prior.Through != request.Through || prior.CatchUp != request.CatchUp || prior.Category != Clean(request.Category))
                    return Results.Conflict(new { error = "Bu işlem anahtarı farklı bir amortisman çalıştırmasında kullanılmış." });
                if (tx is not null) await tx.CommitAsync(ct);
                return Results.Ok(await RunResultAsync(db, tenantId, prior, ct));
            }
            var preview = await BuildPreviewAsync(db, tenantId, request.Through, request.CatchUp, Clean(request.Category), ct);
            if (preview.BlockingReason is not null) return Results.Conflict(new { error = preview.BlockingReason, preview });
            if (preview.ToPost.Length == 0) return Results.Conflict(new { error = "Bu döneme kadar kaydedilecek amortisman yok." });
            var mappings = await ReadMappingsAsync(db, tenantId, ct);
            var run = new FixedAssetDepreciationRun { TenantId = tenantId, Through = request.Through, CatchUp = request.CatchUp,
                Category = Clean(request.Category), AssetCount = preview.ToPost.Length, PeriodLineCount = preview.Totals.PeriodLineCount,
                AmountBase = preview.Totals.AmountBase, IdempotencyKey = request.IdempotencyKey, PostedByUserId = userId,
                PostedByDisplayName = user.FindFirstValue("name") ?? user.FindFirstValue(ClaimTypes.Name) ?? user.FindFirstValue("preferred_username") ?? userId.ToString("D") };
            var linesByMonth = preview.ToPost.SelectMany(x => x.Periods.Select(p => (Asset: x.Asset, Period: p)))
                .GroupBy(x => x.Period.PeriodStart).OrderBy(x => x.Key).ToList();
            foreach (var monthLines in linesByMonth)
            {
                var month = monthLines.Key;
                var index = await db.JournalEntries.CountAsync(x => x.TenantId == tenantId && x.Code.StartsWith($"FADEP-{month:yyyyMM}-T"), ct) + 1;
                var entry = new JournalEntry { TenantId = tenantId, Code = $"FADEP-{month:yyyyMM}-T{index:00}",
                    EntryDate = month.AddMonths(1).AddDays(-1), Description = Clean(request.Description) ?? $"Amortisman · {month:yyyy-MM}",
                    SourceType = "FixedAssetDepreciation", SourceId = Guid.NewGuid(), CreatedByUserId = userId };
                var lineNo = 1;
                foreach (var item in monthLines.OrderBy(x => x.Asset.AssetCode))
                {
                    var amount = item.Period.AmountBase;
                    entry.Lines.Add(new JournalEntryLine { TenantId = tenantId, AccountId = mappings.Expense, LineNumber = lineNo++, Description = $"Amortisman gideri · {item.Asset.AssetCode}", Debit = amount });
                    entry.Lines.Add(new JournalEntryLine { TenantId = tenantId, AccountId = mappings.Accumulated, LineNumber = lineNo++, Description = $"Birikmiş amortisman · {item.Asset.AssetCode}", Credit = amount });
                    db.FixedAssetDepreciationPostings.Add(new FixedAssetDepreciationPosting { TenantId = tenantId, AssetId = item.Asset.Id,
                        PeriodStart = month, PeriodEnd = entry.EntryDate, AmountBase = amount, JournalEntryId = entry.Id,
                        PostedByUserId = userId, RunId = run.Id });
                    item.Asset.AccumulatedDepreciationBase += amount;
                }
                db.JournalEntries.Add(entry);
            }
            db.FixedAssetDepreciationRuns.Add(run);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.depreciation-run-posted", Resource = $"{run.Id}/{run.Through:yyyy-MM}" });
            try { await db.SaveChangesAsync(ct); if (tx is not null) await tx.CommitAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Kıymetler aynı anda güncellendi; ön izlemeyi yenileyip tekrar deneyin." }); }
            catch (DbUpdateException) { return Results.Conflict(new { error = "Dönem amortismanı eşzamanlı olarak kaydedildi; ön izlemeyi yenileyin." }); }
            return Results.Created($"/api/fixed-assets/depreciation-runs/{run.Id}", await RunResultAsync(db, tenantId, run, ct));
        });
        group.MapGet("/", async (int? page, int? pageSize, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out _)) return Results.Forbid();
            var p = Math.Max(1, page ?? 1); var size = Math.Clamp(pageSize ?? 25, 1, 100);
            var query = db.FixedAssetDepreciationRuns.AsNoTracking().Where(x => x.TenantId == tenantId);
            var total = await query.CountAsync(ct);
            var rows = await query.OrderByDescending(x => x.PostedAt).Skip((p - 1) * size).Take(size).ToListAsync(ct);
            var result = new List<object>();
            foreach (var run in rows) result.Add(await RunResultAsync(db, tenantId, run, ct));
            return Results.Ok(new { items = result, page = p, pageSize = size, totalCount = total });
        });
        group.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out _)) return Results.Forbid();
            var run = await db.FixedAssetDepreciationRuns.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (run is null) return Results.NotFound();
            var lines = await (from p in db.FixedAssetDepreciationPostings.AsNoTracking()
                               join a in db.FixedAssets.AsNoTracking() on new { p.TenantId, Id = p.AssetId } equals new { a.TenantId, a.Id }
                               join j in db.JournalEntries.AsNoTracking() on new { p.TenantId, Id = p.JournalEntryId } equals new { j.TenantId, j.Id }
                               where p.TenantId == tenantId && p.RunId == id
                               orderby p.PeriodStart, a.AssetCode
                               select new { p.AssetId, a.AssetCode, a.Name, a.Category, p.PeriodStart, p.AmountBase, p.JournalEntryId, journalEntryCode = j.Code }).ToListAsync(ct);
            return Results.Ok(new { run, lines });
        });
    }

    private static async Task<object> PreviewAsync(TenantDbContext db, Guid tenantId, DateOnly through, bool catchUp, string? category, CancellationToken ct) =>
        await BuildPreviewAsync(db, tenantId, through, catchUp, category, ct);

    internal sealed record PreviewPeriod(DateOnly PeriodStart, decimal AmountBase);
    internal sealed record PreviewAsset(Guid AssetId, string AssetCode, string Name, string? Category, PreviewPeriod[] Periods,
        int Months, decimal AmountBase, decimal NetBookAfterBase)
    {
        [System.Text.Json.Serialization.JsonIgnore]
        internal FixedAsset Asset { get; init; } = null!;
    }
    internal sealed record PreviewTotals(int AssetCount, int PeriodLineCount, decimal AmountBase, int JournalEntryCount, DateOnly[] JournalPeriods);
    internal sealed record PreviewResult(DateOnly Through, bool CatchUp, bool CanPost, string? BlockingReason, PreviewAsset[] ToPost, object[] Skipped,
        object[] AlreadyPosted, PreviewTotals Totals);

    internal static async Task<PreviewResult> BuildPreviewAsync(TenantDbContext db, Guid tenantId, DateOnly through, bool catchUp, string? category, CancellationToken ct)
    {
        var assets = await db.FixedAssets.AsNoTracking().Where(x => x.TenantId == tenantId && x.Status == FixedAssetStatus.Active && (category == null || x.Category == category))
            .OrderBy(x => x.AssetCode).ToListAsync(ct);
        var postings = await db.FixedAssetDepreciationPostings.AsNoTracking().Where(x => x.TenantId == tenantId && x.PeriodStart <= through)
            .Join(db.FixedAssets.AsNoTracking().Where(x => x.TenantId == tenantId), p => p.AssetId, a => a.Id, (p, a) => new { Posting = p, a.AssetCode, a.Name })
            .Join(db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId), x => x.Posting.JournalEntryId, j => j.Id,
                (x, j) => new { x.Posting, x.AssetCode, x.Name, JournalEntryCode = j.Code }).ToListAsync(ct);
        var closedMonth = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, through.AddMonths(1).AddDays(-1), ct);
        var mapping = await ReadMappingsAsync(db, tenantId, ct);
        var toPost = new List<PreviewAsset>(); var skipped = new List<object>(); var already = new List<object>();
        var periodLineCount = 0; decimal amountTotal = 0;
        foreach (var asset in assets)
        {
            var posted = postings.Where(x => x.Posting.AssetId == asset.Id).OrderBy(x => x.Posting.PeriodStart).ToList();
            foreach (var p in posted) already.Add(new { assetId = asset.Id, assetCode = asset.AssetCode, name = asset.Name,
                periodStart = p.Posting.PeriodStart, amountBase = p.Posting.AmountBase, journalEntryCode = p.JournalEntryCode });
            var first = FixedAssetDepreciationCalculation.FirstMonth(asset); var final = FixedAssetDepreciationCalculation.FinalMonth(asset);
            var end = through < final ? through : final;
            if (through < first) { skipped.Add(new { assetId = asset.Id, assetCode = asset.AssetCode, name = asset.Name, reason = "notStarted", detail = $"İlk dönem {first:yyyy-MM}." }); continue; }
            if (FixedAssetDepreciationCalculation.Remaining(asset) <= 0 || through >= final && FixedAssetDepreciationCalculation.Remaining(asset) <= 0)
            { skipped.Add(new { assetId = asset.Id, assetCode = asset.AssetCode, name = asset.Name, reason = "fullyDepreciated", detail = "Amortismana tabi tutar tamamen ayrılmış." }); continue; }
            var expected = posted.Count == 0 ? first : posted[^1].Posting.PeriodStart.AddMonths(1);
            if (expected > end) continue;
            if (!catchUp && expected < through)
            { skipped.Add(new { assetId = asset.Id, assetCode = asset.AssetCode, name = asset.Name, reason = "behind", detail = $"Eksik ilk dönem {expected:yyyy-MM}." }); continue; }
            var periods = new List<PreviewPeriod>(); var localRemaining = FixedAssetDepreciationCalculation.Remaining(asset);
            for (var month = expected; month <= end; month = month.AddMonths(1))
            {
                var closed = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, month.AddMonths(1).AddDays(-1), ct);
                if (closed is not null)
                { skipped.Add(new { assetId = asset.Id, assetCode = asset.AssetCode, name = asset.Name, reason = "closedPeriod", detail = $"Bekleyen {month:yyyy-MM} kapalı mali dönemde." }); periods.Clear(); break; }
                var amount = FixedAssetDepreciationCalculation.Amount(asset, month, localRemaining);
                if (amount <= 0) break;
                periods.Add(new PreviewPeriod(month, amount)); localRemaining -= amount;
            }
            if (periods.Count == 0) continue;
            var count = periods.Count; var typedPeriods = periods.ToArray();
            var sum = typedPeriods.Sum(x => x.AmountBase);
            periodLineCount += count; amountTotal += sum;
            toPost.Add(new PreviewAsset(asset.Id, asset.AssetCode, asset.Name, asset.Category, typedPeriods,
                count, sum, asset.AcquisitionCostBase - asset.AccumulatedDepreciationBase - sum) { Asset = asset });
        }
        var blocking = !mapping.Valid ? "Amortisman gideri ve birikmiş amortisman için farklı, etkin defter hesapları eşlenmelidir."
            : closedMonth is not null ? "Seçilen dönem kapalı mali dönemde; bu döneme kadar fiş yazılamaz."
            : toPost.Count == 0 ? "Bu döneme kadar kaydedilecek amortisman yok." : null;
        var journalPeriods = toPost.SelectMany(x => x.Periods).Select(x => x.PeriodStart).Distinct().Order().ToArray();
        var totals = new PreviewTotals(toPost.Count, periodLineCount, amountTotal, journalPeriods.Length, journalPeriods);
        return new PreviewResult(through, catchUp, blocking is null, blocking, toPost.ToArray(), skipped.ToArray(), already.ToArray(), totals);
    }

    private sealed record Mapping(Guid Expense, Guid Accumulated, bool Valid);
    private static async Task<Mapping> ReadMappingsAsync(TenantDbContext db, Guid tenantId, CancellationToken ct)
    {
        var rows = await db.LedgerAccountMappings.AsNoTracking().Where(x => x.TenantId == tenantId && (x.MappingKey == ExpenseKey || x.MappingKey == AccumulatedKey))
            .Join(db.LedgerAccounts.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive), m => new { m.TenantId, m.AccountId }, a => new { a.TenantId, AccountId = a.Id }, (m, a) => new { m.MappingKey, m.AccountId })
            .ToDictionaryAsync(x => x.MappingKey, x => x.AccountId, ct);
        rows.TryGetValue(ExpenseKey, out var expense);
        rows.TryGetValue(AccumulatedKey, out var accumulated);
        var valid = expense != Guid.Empty && accumulated != Guid.Empty && expense != accumulated;
        return new Mapping(valid ? expense : Guid.Empty, valid ? accumulated : Guid.Empty, valid);
    }
    private static async Task<object> RunResultAsync(TenantDbContext db, Guid tenantId, FixedAssetDepreciationRun run, CancellationToken ct)
    {
        var entries = await (from p in db.FixedAssetDepreciationPostings.AsNoTracking().Where(x => x.TenantId == tenantId && x.RunId == run.Id)
                             join j in db.JournalEntries.AsNoTracking() on new { p.TenantId, Id = p.JournalEntryId } equals new { j.TenantId, j.Id }
                             select new { p.PeriodStart, j.Code }).Distinct().OrderBy(x => x.PeriodStart).ToListAsync(ct);
        return new { run.Id, run.Through, run.CatchUp, run.Category, run.AssetCount, run.PeriodLineCount, run.AmountBase, run.PostedAt,
            postedByUserId = run.PostedByUserId, postedByDisplayName = run.PostedByDisplayName,
            journalEntryCodes = entries.Select(x => x.Code).ToArray(), journalPeriods = entries.Select(x => x.PeriodStart).ToArray() };
    }
    private static DateOnly CurrentMonth() { var now = DateTime.UtcNow; return new DateOnly(now.Year, now.Month, 1); }
    private static string? Clean(string? x) => string.IsNullOrWhiteSpace(x) ? null : x.Trim();
    private static bool Identity(ClaimsPrincipal user, out Guid tenant, out Guid actor)
    {
        var hasTenant = Guid.TryParse(user.FindFirst("tenant_id")?.Value, out tenant);
        var hasUser = Guid.TryParse(user.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? user.FindFirst("sub")?.Value, out actor);
        return hasTenant && hasUser;
    }
    private static Task<bool> TenantExistsUnderLockAsync(TenantDbContext db, Guid tenant, CancellationToken ct) => db.Database.IsRelational()
        ? db.Tenants.FromSqlInterpolated($"SELECT * FROM [dbo].[Tenants] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {tenant}").AnyAsync(ct)
        : db.Tenants.AnyAsync(x => x.Id == tenant, ct);
}

public sealed record FixedAssetDepreciationRunRequest(DateOnly Through, bool CatchUp, string? Category, string? Description, Guid IdempotencyKey);
