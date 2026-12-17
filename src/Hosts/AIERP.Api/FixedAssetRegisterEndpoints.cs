using System.Security.Claims;
using System.Security.Cryptography;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

public static class FixedAssetRegisterEndpoints
{
    public static void MapFixedAssetRegisterEndpoints(this WebApplication app)
    {
        var g = app.MapGroup("/api/fixed-assets").RequireAuthorization();
        g.MapGet("/assignments", async (string? status, string? q, string? department, Guid? employeeId, string? category,
            string? employmentStatus, DateOnly? assignedFrom, DateOnly? assignedTo, int? page, int? pageSize,
            ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid)) return Results.Forbid();
            if (assignedFrom > assignedTo) return Results.BadRequest(new { error = "Teslim başlangıcı bitişten sonra olamaz." });
            var query = from x in db.FixedAssetAssignments.AsNoTracking()
                        join a in db.FixedAssets.AsNoTracking() on new { x.TenantId, Id = x.AssetId } equals new { a.TenantId, a.Id }
                        join e in db.EmployeeRecords.AsNoTracking() on new { x.TenantId, Id = x.EmployeeId } equals new { e.TenantId, e.Id }
                        where x.TenantId == tid select new { x, a, e };
            query = status switch { "open" => query.Where(z => z.x.ReturnedDate == null), "returned" => query.Where(z => z.x.ReturnedDate != null), "terminatedEmployee" => query.Where(z => z.x.ReturnedDate == null && z.e.Status == EmployeeEmploymentStatus.Terminated), _ => query };
            if (!string.IsNullOrWhiteSpace(department)) query = query.Where(z => z.e.Department == department);
            if (employeeId is { } employee) query = query.Where(z => z.e.Id == employee);
            if (!string.IsNullOrWhiteSpace(category)) query = query.Where(z => z.a.Category == category);
            if (!string.IsNullOrWhiteSpace(employmentStatus))
            {
                if (!Enum.TryParse<EmployeeEmploymentStatus>(employmentStatus, out var employment) || !Enum.IsDefined(employment))
                    return Results.BadRequest(new { error = "İstihdam durumu geçersiz." });
                query = query.Where(z => z.e.Status == employment);
            }
            if (assignedFrom is { } firstDay) query = query.Where(z => z.x.AssignedDate >= firstDay);
            if (assignedTo is { } lastDay) query = query.Where(z => z.x.AssignedDate <= lastDay);
            if (!string.IsNullOrWhiteSpace(q)) { var term = q.Trim(); query = query.Where(z => z.e.PersonnelCode.Contains(term) || z.e.FullName.Contains(term) || z.a.AssetCode.Contains(term) || z.a.Name.Contains(term) || (z.x.Location != null && z.x.Location.Contains(term))); }
            var size = Math.Clamp(pageSize ?? 25, 1, 100); var p = Math.Clamp(page ?? 1, 1, int.MaxValue / size);
            var total = await query.CountAsync(ct);
            var rows = await query.OrderByDescending(z => z.x.ReturnedDate == null).ThenBy(z => z.e.PersonnelCode).ThenBy(z => z.a.AssetCode).ThenBy(z => z.x.Id).Skip((p - 1) * size).Take(size)
                .Select(z => new { assignmentId = z.x.Id, assetId = z.a.Id, employeeId = z.e.Id, personnelCode = z.e.PersonnelCode, employeeName = z.e.FullName, department = z.e.Department, employmentStatus = z.e.Status.ToString(), assetCode = z.a.AssetCode, assetName = z.a.Name, category = z.a.Category, assignedDate = z.x.AssignedDate, returnedDate = z.x.ReturnedDate, location = z.x.Location, netBookValueBase = z.a.AcquisitionCostBase - z.a.AccumulatedDepreciationBase, rowVersion = Convert.ToBase64String(z.x.RowVersion) }).ToListAsync(ct);
            return Results.Ok(new { items = rows, page = p, pageSize = size, totalCount = total });
        });
        g.MapGet("/assignments/employees", async (string? q, Guid? employeeId, int? page, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid)) return Results.Forbid();
            // Only staff with a visible assignment are exposed; terminated staff are still needed for historical rows.
            var employees = db.EmployeeRecords.AsNoTracking().Where(e => e.TenantId == tid
                && db.FixedAssetAssignments.Any(x => x.TenantId == tid && x.EmployeeId == e.Id
                    && db.FixedAssets.Any(a => a.TenantId == tid && a.Id == x.AssetId)));
            if (employeeId is { } id) employees = employees.Where(e => e.Id == id);
            if (!string.IsNullOrWhiteSpace(q))
            {
                var term = q.Trim();
                employees = employees.Where(e => e.PersonnelCode.Contains(term) || e.FullName.Contains(term));
            }
            const int size = 25;
            var p = Math.Clamp(page ?? 1, 1, int.MaxValue / size);
            var total = await employees.CountAsync(ct);
            var items = await employees.OrderBy(e => e.PersonnelCode).ThenBy(e => e.Id).Skip((p - 1) * size).Take(size)
                .Select(e => new { e.Id, e.PersonnelCode, e.FullName, employmentStatus = e.Status.ToString() }).ToListAsync(ct);
            return Results.Ok(new { items, page = p, pageSize = size, totalCount = total });
        });
        g.MapGet("/assignments/filter-options", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid)) return Results.Forbid();
            var assigned = from x in db.FixedAssetAssignments.AsNoTracking()
                           join a in db.FixedAssets.AsNoTracking() on new { x.TenantId, Id = x.AssetId } equals new { a.TenantId, a.Id }
                           join e in db.EmployeeRecords.AsNoTracking() on new { x.TenantId, Id = x.EmployeeId } equals new { e.TenantId, e.Id }
                           where x.TenantId == tid select new { a.Category, e.Department };
            var categories = await assigned.Where(row => row.Category != null && row.Category != "")
                .Select(row => row.Category).Distinct().OrderBy(value => value).ToArrayAsync(ct);
            var departments = await assigned.Where(row => row.Department != null && row.Department != "")
                .Select(row => row.Department).Distinct().OrderBy(value => value).ToArrayAsync(ct);
            return Results.Ok(new { categories, departments });
        });
        g.MapGet("/assignments/summary", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid)) return Results.Forbid();
            var open = db.FixedAssetAssignments.AsNoTracking().Where(x => x.TenantId == tid && x.ReturnedDate == null);
            var openCount = await open.CountAsync(ct); var employees = await open.Select(x => x.EmployeeId).Distinct().CountAsync(ct);
            var book = await (from x in open join a in db.FixedAssets.AsNoTracking() on new { x.TenantId, Id = x.AssetId } equals new { a.TenantId, a.Id } select a.AcquisitionCostBase - a.AccumulatedDepreciationBase).SumAsync(ct);
            var activeWithout = await db.FixedAssets.CountAsync(a => a.TenantId == tid && a.Status == FixedAssetStatus.Active && !db.FixedAssetAssignments.Any(x => x.TenantId == tid && x.AssetId == a.Id && x.ReturnedDate == null), ct);
            var terminated = await (from x in open join e in db.EmployeeRecords.AsNoTracking() on new { x.TenantId, Id = x.EmployeeId } equals new { e.TenantId, e.Id } where e.Status == EmployeeEmploymentStatus.Terminated select x.Id).CountAsync(ct);
            return Results.Ok(new { openCount, distinctEmployeeCount = employees, openNetBookValueBase = book, activeAssetsWithoutOpenAssignment = activeWithout, terminatedEmployeeOpenAssignmentCount = terminated });
        });
        g.MapGet("/categories", async (bool? activeOnly, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid)) return Results.Forbid();
            var q = db.FixedAssetCategories.AsNoTracking().Where(x => x.TenantId == tid); if (activeOnly == true) q = q.Where(x => x.IsActive);
            return Results.Ok(await q.OrderBy(x => x.Code).Select(x => new { x.Id, x.Code, x.Name, x.DefaultUsefulLifeMonths, x.DefaultResidualPercent, x.DefaultVukUsefulLifeCode, x.IsActive, assetCount = db.FixedAssets.Count(a => a.TenantId == tid && a.CategoryId == x.Id), rowVersion = Convert.ToBase64String(x.RowVersion) }).ToListAsync(ct));
        });
        g.MapPost("/categories", async (CategoryRequest r, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid) || !UserId(user, out var uid)) return Results.Forbid();
            var code = Clean(r.Code, 40); var name = Clean(r.Name, 120);
            if (code is null || name is null || r.DefaultUsefulLifeMonths is < 1 or > 1200 || r.DefaultResidualPercent is < 0 or >= 100) return Results.BadRequest(new { error = "Kategori bilgileri geçersiz." });
            if (await db.FixedAssetCategories.AnyAsync(x => x.TenantId == tid && x.Code == code, ct)) return Results.Conflict(new { error = "Kategori kodu kullanılıyor." });
            var entity = new FixedAssetCategory { TenantId = tid, Code = code, Name = name, DefaultUsefulLifeMonths = r.DefaultUsefulLifeMonths, DefaultResidualPercent = r.DefaultResidualPercent, DefaultVukUsefulLifeCode = Clean(r.DefaultVukUsefulLifeCode, 40) };
            db.FixedAssetCategories.Add(entity); db.AuditEvents.Add(new AuditEvent { TenantId = tid, UserId = uid, Action = "fixed-asset.category-created", Resource = entity.Code }); await db.SaveChangesAsync(ct); return Results.Created($"/api/fixed-assets/categories/{entity.Id}", entity);
        });
        g.MapPut("/categories/{id:guid}", async (Guid id, CategoryRequest r, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid) || !UserId(user, out var uid)) return Results.Forbid();
            var x = await db.FixedAssetCategories.SingleOrDefaultAsync(x => x.TenantId == tid && x.Id == id, ct); if (x is null) return Results.NotFound();
            if (!string.Equals(x.RowVersion.Length == 0 ? "" : Convert.ToBase64String(x.RowVersion), r.RowVersion, StringComparison.Ordinal)) return Results.Conflict(new { error = "Kategori başka bir kullanıcı tarafından güncellendi." });
            var name = Clean(r.Name, 120); if (name is null || r.DefaultUsefulLifeMonths is < 1 or > 1200 || r.DefaultResidualPercent is < 0 or >= 100) return Results.BadRequest(new { error = "Kategori bilgileri geçersiz." });
            x.Name = name; x.DefaultUsefulLifeMonths = r.DefaultUsefulLifeMonths; x.DefaultResidualPercent = r.DefaultResidualPercent; x.DefaultVukUsefulLifeCode = Clean(r.DefaultVukUsefulLifeCode, 40);
            db.AuditEvents.Add(new AuditEvent { TenantId = tid, UserId = uid, Action = "fixed-asset.category-updated", Resource = x.Code }); await db.SaveChangesAsync(ct); return Results.Ok(x);
        });
        g.MapPost("/categories/{id:guid}/deactivate", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid) || !UserId(user, out var uid)) return Results.Forbid();
            var x = await db.FixedAssetCategories.SingleOrDefaultAsync(x => x.TenantId == tid && x.Id == id, ct); if (x is null) return Results.NotFound();
            x.IsActive = false; db.AuditEvents.Add(new AuditEvent { TenantId = tid, UserId = uid, Action = "fixed-asset.category-deactivated", Resource = x.Code }); await db.SaveChangesAsync(ct); return Results.Ok(new { x.Id, x.Code, x.IsActive });
        });
        g.MapDelete("/categories/{id:guid}", async (Guid id, string? rowVersion, ClaimsPrincipal user,
            PlatformDbContext platformDb, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid) || !UserId(user, out var uid)
                || !await CustomPageAccessEndpoints.IsVerifiedTenantAdminAsync(platformDb, tid, uid, user.FindFirstValue("role") ?? "", ct))
                return Results.Forbid();

            var category = await db.FixedAssetCategories.SingleOrDefaultAsync(x => x.TenantId == tid && x.Id == id, ct);
            if (category is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(rowVersion)) return Results.BadRequest(new { error = "Kategoriyi yeniden seçin; satır sürümü eksik." });
            if (!string.Equals(Convert.ToBase64String(category.RowVersion), rowVersion, StringComparison.Ordinal)) return CategoryChanged();
            // Elden çıkarılan kıymetler de tarihsel bağı korur. Eşzamanlı yeni bir bağlantıyı SQL'deki Restrict FK durdurur.
            if (await db.FixedAssets.AnyAsync(x => x.TenantId == tid && x.CategoryId == id, ct)) return CategoryInUse();

            db.FixedAssetCategories.Remove(category);
            db.AuditEvents.Add(new AuditEvent { TenantId = tid, UserId = uid, Action = "fixed-asset.category-deleted", Resource = category.Code });
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateConcurrencyException)
            {
                return CategoryChanged();
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 547 } sql
                && sql.Message.Contains("FK_FixedAssets_FixedAssetCategories_TenantId_CategoryId", StringComparison.Ordinal))
            {
                return CategoryInUse();
            }
            return Results.NoContent();
        });
        // Ekran tablosu için kategori başına bir düz satır; toplam satırını tablo hesaplar.
        g.MapGet("/depreciation-report/rows", async (DateOnly from, DateOnly to, string? book, string? category, bool? includeDisposed, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid)) return Results.Forbid();
            if (!ValidRange(from, to)) return Results.BadRequest(new { error = RangeError });
            var report = await BuildDepreciationReportAsync(db, tid, from, to, book, category, includeDisposed, ct);
            var rows = report.Groups.Select(x => new
            {
                category = x.Category, x.Subtotal.costBase, x.Subtotal.openingAccumulatedBase, x.Subtotal.periodDepreciationBase,
                x.Subtotal.closingAccumulatedBase, x.Subtotal.netBookValueBase,
                taxPeriodDepreciationBase = report.Book == "both" ? x.Subtotal.taxPeriodDepreciationBase : (decimal?)null,
                differenceBase = report.Book == "both" ? x.Subtotal.differenceBase : (decimal?)null
            }).ToArray();
            return Results.Ok(new { from, to, book = report.Book, rows, pendingCurrentMonthAssetCount = report.Pending });
        });
        g.MapGet("/depreciation-report", async (DateOnly from, DateOnly to, string? book, string? category, bool? includeDisposed, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Tenant(user, out var tid)) return Results.Forbid();
            if (!ValidRange(from, to)) return Results.BadRequest(new { error = RangeError });
            var report = await BuildDepreciationReportAsync(db, tid, from, to, book, category, includeDisposed, ct);
            var groups = report.Groups.Select(x => new { category = x.Category, items = x.Items, subtotal = x.Subtotal }).ToArray();
            var totals = Sum(report.Groups.Select(x => x.Subtotal));
            return Results.Ok(new { from, to, book = report.Book, groups, totals, pendingCurrentMonthAssetCount = report.Pending });
        });
    }
    private const string RangeError = "Dönemler ayın ilk günü olmalı; aralık en fazla 24 ay olabilir.";
    private static bool ValidRange(DateOnly from, DateOnly to) => from.Day == 1 && to.Day == 1 && from <= to && from.AddMonths(23) >= to;
    private sealed record DepreciationTotals(decimal costBase, decimal openingAccumulatedBase, decimal periodDepreciationBase, decimal closingAccumulatedBase,
        decimal netBookValueBase, decimal taxPeriodDepreciationBase, decimal differenceBase);
    private sealed record DepreciationGroup(string Category, object[] Items, DepreciationTotals Subtotal);
    private sealed record DepreciationReportData(string Book, DepreciationGroup[] Groups, int Pending);
    private static DepreciationTotals Sum(IEnumerable<DepreciationTotals> x) => new(x.Sum(y => y.costBase), x.Sum(y => y.openingAccumulatedBase),
        x.Sum(y => y.periodDepreciationBase), x.Sum(y => y.closingAccumulatedBase), x.Sum(y => y.netBookValueBase),
        x.Sum(y => y.taxPeriodDepreciationBase), x.Sum(y => y.differenceBase));
    private static async Task<DepreciationReportData> BuildDepreciationReportAsync(TenantDbContext db, Guid tid, DateOnly from, DateOnly to,
        string? book, string? category, bool? includeDisposed, CancellationToken ct)
    {
        book = book is "tax" or "both" ? book : "accounting"; var end = to.AddMonths(1).AddDays(-1);
        var assets = await db.FixedAssets.AsNoTracking().Where(a => a.TenantId == tid && (category == null || a.Category == category) && (a.Status == FixedAssetStatus.Active || (includeDisposed == true && db.FixedAssetDisposals.Any(d => d.TenantId == tid && d.AssetId == a.Id && d.DisposalDate >= from && d.DisposalDate <= end)) || db.FixedAssetDisposals.Any(d => d.TenantId == tid && d.AssetId == a.Id && d.DisposalDate >= from && d.DisposalDate <= end))).ToListAsync(ct);
        var postings = await db.FixedAssetDepreciationPostings.AsNoTracking().Where(p => p.TenantId == tid && p.PeriodStart <= end).ToListAsync(ct);
        var tax = await (from j in db.JournalEntries.AsNoTracking() where j.TenantId == tid && j.SourceType == "FixedAssetTaxDepreciation" && j.EntryDate <= end join l in db.JournalEntryLines.AsNoTracking() on new { j.TenantId, Id = j.Id } equals new { l.TenantId, Id = l.JournalEntryId } where l.Debit > 0 select new { j.SourceId, j.EntryDate, Amount = l.Debit }).ToListAsync(ct);
        var disposals = await db.FixedAssetDisposals.AsNoTracking().Where(d => d.TenantId == tid).ToDictionaryAsync(d => d.AssetId, ct);
        var rows = assets.Select(a => { var ps = postings.Where(p => p.AssetId == a.Id); var opening = ps.Where(p => p.PeriodStart < from).Sum(p => p.AmountBase); var period = ps.Where(p => p.PeriodStart >= from && p.PeriodStart <= end).Sum(p => p.AmountBase); var taxRows = tax.Where(t => t.SourceId == TaxSourceId(a.Id, t.EntryDate)).ToList(); var taxOpening = taxRows.Where(t => t.EntryDate < from).Sum(t => t.Amount); var tx = taxRows.Where(t => t.EntryDate >= from && t.EntryDate <= end).Sum(t => t.Amount); disposals.TryGetValue(a.Id, out var disposal); var disposedInRange = disposal != null && disposal.DisposalDate >= from && disposal.DisposalDate <= end; var periodAmount = disposedInRange ? decimal.Max(0, disposal!.PostedAccumulatedDepreciationBase - opening) : period; var close = disposedInRange ? (decimal?)null : book == "tax" ? taxOpening + tx : opening + period; return new { assetId = a.Id, assetCode = a.AssetCode, name = a.Name, category = a.Category ?? "Diğer", costBase = a.AcquisitionCostBase, openingAccumulatedBase = book == "tax" ? taxOpening : opening, periodDepreciationBase = book == "tax" ? tx : periodAmount, taxPeriodDepreciationBase = book == "both" ? tx : (decimal?)null, differenceBase = book == "both" ? periodAmount - tx : (decimal?)null, closingAccumulatedBase = close, netBookValueBase = disposedInRange ? (decimal?)null : a.AcquisitionCostBase - close, status = a.Status.ToString(), disposalDate = disposal?.DisposalDate }; }).ToList();
        var groups = rows.GroupBy(x => x.category).OrderBy(x => x.Key).Select(x => new DepreciationGroup(x.Key, x.Cast<object>().ToArray(), new DepreciationTotals(x.Sum(y => y.costBase), x.Sum(y => y.openingAccumulatedBase), x.Sum(y => y.periodDepreciationBase), x.Sum(y => y.closingAccumulatedBase ?? 0), x.Sum(y => y.netBookValueBase ?? 0), x.Sum(y => y.taxPeriodDepreciationBase ?? 0), x.Sum(y => y.differenceBase ?? 0)))).ToArray();
        var currentMonth = new DateOnly(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1);
        var pending = await db.FixedAssets.CountAsync(a => a.TenantId == tid && a.Status == FixedAssetStatus.Active && !db.FixedAssetDepreciationPostings.Any(p => p.TenantId == tid && p.AssetId == a.Id && p.PeriodStart == currentMonth), ct);
        return new DepreciationReportData(book, groups, pending);
    }
    private static IResult CategoryInUse() => Results.Conflict(new { error = "Bu kategori bir kıymete bağlı olduğu için silinemez. Bunun yerine pasifleştirebilirsiniz." });
    private static IResult CategoryChanged() => Results.Conflict(new { error = "Kategori değişti. Listeyi yenileyip tekrar deneyin." });

    private static bool Tenant(ClaimsPrincipal u, out Guid id) => Guid.TryParse(u.FindFirstValue("tenant_id"), out id);
    private static bool UserId(ClaimsPrincipal u, out Guid id) => Guid.TryParse(u.FindFirstValue(ClaimTypes.NameIdentifier) ?? u.FindFirstValue("sub"), out id);
    private static string? Clean(string? x, int max) { var s = AuditResourceSanitizer.Sanitize(x)?.Trim(); return string.IsNullOrWhiteSpace(s) ? null : s[..Math.Min(max, s.Length)]; }
    private static Guid TaxSourceId(Guid assetId, DateOnly month) => new(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{assetId:N}:{month:yyyy-MM}")).AsSpan(0, 16));
    public sealed record CategoryRequest(string? Code, string? Name, int DefaultUsefulLifeMonths, decimal DefaultResidualPercent, string? DefaultVukUsefulLifeCode, string? RowVersion = null);
}
