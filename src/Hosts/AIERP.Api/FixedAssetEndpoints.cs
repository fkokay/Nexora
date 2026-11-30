using System.Data;
using System.Security.Cryptography;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

public static class FixedAssetEndpoints
{
    private const string DepreciationExpenseAccount = LedgerMappingKeys.FixedAssetDepreciationExpense;
    private const string AccumulatedDepreciationAccount = LedgerMappingKeys.FixedAssetAccumulatedDepreciation;
    private const string AssetCostAccount = LedgerMappingKeys.FixedAssetCost;
    private const string DisposalProceedsAccount = LedgerMappingKeys.FixedAssetDisposalProceeds;
    private const string DisposalGainAccount = LedgerMappingKeys.FixedAssetDisposalGain;
    private const string DisposalLossAccount = LedgerMappingKeys.FixedAssetDisposalLoss;

    public static void MapFixedAssetEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/fixed-assets").WithTags("Sabit Kıymetler").RequireAuthorization();

        group.MapGet("/tax-limits/{taxYear:int}", (int taxYear, ClaimsPrincipal user) =>
        {
            if (!TryIdentity(user, out _, out _)) return Results.Forbid();
            var limit = VukDepreciationLimitCatalog.Get(taxYear);
            return limit is null ? Results.NotFound() : Results.Ok(limit);
        });

        group.MapGet("/vuk-useful-life-catalog", (string? q, ClaimsPrincipal user) =>
        {
            if (!TryIdentity(user, out _, out _)) return Results.Forbid();
            var term = q?.Trim();
            if (!string.IsNullOrEmpty(term) && term.Length > 100)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["q"] = ["Arama en fazla 100 karakter olmalıdır."] });
            return Results.Ok(new
            {
                version = "2026-11-01",
                sourceUrl = "https://cdn.gib.gov.tr/api/gibportal-file/file/getFileResources?objectKey=arsiv%2Fyardim-kaynaklar%2Fyararli-bilgiler%2FAmortismanOranlariTablosu.pdf",
                entries = VukUsefulLifeCatalog.Search(term)
            });
        });

        // q: kod, ad veya kategori; tek karakterlik arama süzmez (sistem sayfası her tuşta sorar), 100 karakteri aşan 400.
        // status: Active | Disposed (büyük/küçük harf duyarsız); başka değer 400. Sıralama kıymet kodu.
        group.MapGet("/", async (string? q, string? status, int? page, int? pageSize, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var currentPage = Math.Max(1, page ?? 1); var size = Math.Clamp(pageSize ?? 50, 1, 200);
            if (SearchError(q) is { } searchError) return searchError;
            if (!TryStatusFilter(status, out var statusFilter))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["Durum Active veya Disposed olmalıdır."] });
            var query = Search(db.FixedAssets.AsNoTracking().Where(x => x.TenantId == tenantId), q);
            if (statusFilter is { } wanted) query = query.Where(x => x.Status == wanted);
            var total = await query.CountAsync(ct);
            var rows = await query.OrderBy(x => x.AssetCode).Skip((currentPage - 1) * size).Take(size)
                .Select(x => new FixedAssetView(x.Id, x.AssetCode, x.Name, x.Category, x.AcquisitionDate, x.InServiceDate,
                    x.AcquisitionCostBase, x.ResidualValueBase, x.UsefulLifeMonths, x.AccumulatedDepreciationBase,
                    x.Status.ToString(), x.SupplierAccountId, x.SourceReference, x.PurchaseInvoiceId, Convert.ToBase64String(x.RowVersion),
                    x.VukTaxYear, x.VukDepreciationLowerLimitTry, x.VukCommuniqueNumber, x.VukSourceUrl,
                    x.VukUsefulLifeCode, x.VukUsefulLifeDescription, x.VukUsefulLifeTableYear, x.VukUsefulLifeCommuniqueNumber,
                    x.VukUsefulLifeMonths, x.VukNormalDepreciationRatePercent, x.VukTaxDepreciationStartDate))
                .ToListAsync(ct);
            return Results.Ok(new { items = rows, page = currentPage, pageSize = size, totalCount = total });
        });

        // Liste kartları ve durum çipi sayaçları: aramaya uyan bütün kıymetler (sayfa ve durum süzgecinden bağımsız). Formüller eski
        // ekranla aynıdır: net defter = maliyet − birikmiş (kalıntı düşülmez); bu ay tahmini yalnız etkin kıymetlerde, kullanıma
        // girişi izleyen 1..ömür. ayda, matrah > 0 ve birikmiş < matrah iken aylık doğrusal tutardır.
        group.MapGet("/summary", async (string? q, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            if (SearchError(q) is { } searchError) return searchError;
            var assets = await Search(db.FixedAssets.AsNoTracking().Where(x => x.TenantId == tenantId), q)
                .ToListAsync(ct);
            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            var month = new DateOnly(today.Year, today.Month, 1);
            var preview = await FixedAssetDepreciationRunEndpoints.BuildPreviewAsync(db, tenantId, month, true, null, ct);
            var matchingIds = assets.Select(x => x.Id).ToHashSet();
            var matchingPending = preview.ToPost.Where(x => matchingIds.Contains(x.AssetId)).ToArray();
            var pending = matchingPending.Sum(x => x.AmountBase);
            var pendingCount = matchingPending.Length;
            var currentMonthEstimate = assets.Where(x => x.Status == FixedAssetStatus.Active
                    && month >= FixedAssetDepreciationCalculation.FirstMonth(x)
                    && month <= FixedAssetDepreciationCalculation.FinalMonth(x)
                    && FixedAssetDepreciationCalculation.Remaining(x) > 0)
                .Sum(x => FixedAssetDepreciationCalculation.Amount(x, month, FixedAssetDepreciationCalculation.Remaining(x)));
            var currentMonthPosted = await db.FixedAssetDepreciationPostings.AsNoTracking()
                .AnyAsync(x => x.TenantId == tenantId && x.PeriodStart == month && matchingIds.Contains(x.AssetId), ct);
            var cost = assets.Sum(x => x.AcquisitionCostBase);
            var accumulated = assets.Sum(x => x.AccumulatedDepreciationBase);
            return Results.Ok(new FixedAssetSummaryView(assets.Count, assets.Count(x => x.Status == FixedAssetStatus.Active),
                assets.Count(x => x.Status == FixedAssetStatus.Disposed), cost, accumulated, cost - accumulated, currentMonthEstimate, pending, pendingCount, currentMonthPosted,
                month.ToString("MMMM yyyy", System.Globalization.CultureInfo.GetCultureInfo("tr-TR"))));
        });

        // Tek kıymet (kart ve liste paneli): görünüm + açık zimmet, bağlı fatura kodu, VUK profili ve gömülü elden çıkarma özeti.
        // Elden çıkarılmamış kıymette elden çıkarma alanları null'dır (ayrı /disposal okumasının 404'ü gerekmez). vukScheduleAssetId
        // yalnız VUK profili varken kimliktir: sayfa vergi planını ona bağlar, profilsiz kıymette plan okunmaz (409 olmaz).
        group.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var asset = await db.FixedAssets.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (asset is null) return Results.NotFound();
            var assignment = await db.FixedAssetAssignments.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.AssetId == id && x.ReturnedDate == null)
                .OrderByDescending(x => x.AssignedDate)
                .Select(x => new
                {
                    x.Id,
                    Employee = db.EmployeeRecords.Where(e => e.TenantId == tenantId && e.Id == x.EmployeeId)
                        .Select(e => e.PersonnelCode + " · " + e.FullName).FirstOrDefault()
                })
                .FirstOrDefaultAsync(ct);
            var invoiceCode = asset.PurchaseInvoiceId is { } invoiceId
                ? await db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == invoiceId).Select(x => x.Code).SingleOrDefaultAsync(ct)
                : null;
            var disposal = await db.FixedAssetDisposals.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.AssetId == id, ct);
            var disposalJournalId = disposal is null ? null : await db.JournalEntries.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.SourceType == "FixedAssetDisposal" && x.SourceId == disposal.Id)
                .Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
            var hasVukProfile = HasVukProfile(asset);
            var record = JsonSerializer.SerializeToNode(ToView(asset), WebJson)!.AsObject();
            record["currentAssignee"] = assignment is null ? null : assignment.Employee ?? "";
            record["currentAssignmentId"] = assignment?.Id;
            record["purchaseInvoiceCode"] = invoiceCode;
            record["hasVukProfile"] = hasVukProfile;
            record["vukScheduleAssetId"] = hasVukProfile ? asset.Id : null;
            record["isDisposed"] = asset.Status == FixedAssetStatus.Disposed;
            record["disposalDate"] = disposal?.DisposalDate.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
            record["disposalReason"] = disposal?.Reason;
            record["disposalProceedsBase"] = disposal?.ProceedsBase;
            record["disposalBookValueBase"] = disposal?.BookValueBase;
            record["disposalGainLossBase"] = disposal?.GainLossBase;
            record["disposalJournalEntryId"] = disposalJournalId;
            return Results.Ok(record);
        });

        group.MapGet("/purchase-invoices", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var invoices = await db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && x.Status == PurchaseInvoiceStatus.Posted)
                .OrderByDescending(x => x.InvoiceDate).ThenBy(x => x.Code)
                .Select(x => new { x.Id, x.Code, x.SupplierId, x.InvoiceDate, x.GrandTotal })
                .ToListAsync(ct);
            var journals = await db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId && x.SourceType == "PurchaseInvoice")
                .ToDictionaryAsync(x => x.SourceId, x => x.Id, ct);
            return Results.Ok(invoices.Select(x => new FixedAssetPurchaseInvoiceOption(x.Id, x.Code, x.SupplierId, x.InvoiceDate,
                x.GrandTotal, journals.GetValueOrDefault(x.Id))));
        });

        group.MapPost("/", async (FixedAssetCreateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var code = request.AssetCode?.Trim().ToUpperInvariant(); var name = request.Name?.Trim();
            if (!ValidCode(code) || string.IsNullOrWhiteSpace(name) || name.Length > 160 || (request.Category?.Length ?? 0) > 80 ||
                request.AcquisitionDate == default || request.InServiceDate < request.AcquisitionDate ||
                request.AcquisitionCostBase <= 0 || request.AcquisitionCostBase > 9999999999999999.99m ||
                request.ResidualValueBase < 0 || request.ResidualValueBase >= request.AcquisitionCostBase ||
                request.UsefulLifeMonths is < 1 or > 1200 || (request.SourceReference?.Length ?? 0) > 120 ||
                !ValidVukUsefulLifeProfile(request, request.AcquisitionDate))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["asset"] = ["Kod, ad, geçerli edinim ve kullanım tarihleri, maliyet, kalıntı değer ve 1–1200 ay faydalı ömür zorunludur."] });
            if (await db.FixedAssets.AnyAsync(x => x.TenantId == tenantId && x.AssetCode == code, ct))
                return Results.Conflict(new { error = "Bu firmada sabit kıymet kodu zaten kullanılıyor." });
            Guid? linkedSupplierId = null;
            if (request.PurchaseInvoiceId is { } invoiceId)
            {
                linkedSupplierId = await db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == invoiceId && x.Status == PurchaseInvoiceStatus.Posted)
                    .Select(x => (Guid?)x.SupplierId).SingleOrDefaultAsync(ct);
                if (linkedSupplierId is null || request.SupplierAccountId is { } requestedSupplier && requestedSupplier != linkedSupplierId)
                    return Results.ValidationProblem(new Dictionary<string, string[]> { ["purchaseInvoiceId"] = ["Aynı tenantta, seçili tedarikçiye ait etkin alış faturası bulunamadı."] });
            }
            FixedAssetCategory? selectedCategory = null;
            if (request.CategoryId is { } categoryId)
            {
                selectedCategory = await db.FixedAssetCategories.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == categoryId && x.IsActive, ct);
                if (selectedCategory is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["categoryId"] = ["Etkin kategori bulunamadı."] });
            }
            var supplierAccountId = request.SupplierAccountId ?? linkedSupplierId;
            if (supplierAccountId is { } supplierId && !await db.CustomerAccounts.AnyAsync(x => x.TenantId == tenantId && x.Id == supplierId && x.IsActive && (x.Type == CounterpartyType.Supplier || x.Type == CounterpartyType.Both), ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["supplierAccountId"] = ["Etkin tedarikçi hesabı bulunamadı."] });
            var asset = new FixedAsset { TenantId = tenantId, AssetCode = code!, Name = name!, Category = selectedCategory?.Name ?? Clean(request.Category), CategoryId = selectedCategory?.Id,
                AcquisitionDate = request.AcquisitionDate, InServiceDate = request.InServiceDate,
                AcquisitionCostBase = decimal.Round(request.AcquisitionCostBase, 2, MidpointRounding.AwayFromZero),
                ResidualValueBase = decimal.Round(request.ResidualValueBase, 2, MidpointRounding.AwayFromZero),
                UsefulLifeMonths = request.UsefulLifeMonths, SupplierAccountId = supplierAccountId, PurchaseInvoiceId = request.PurchaseInvoiceId,
                SourceReference = Clean(request.SourceReference),
                VukUsefulLifeCode = Clean(request.VukUsefulLifeCode), VukUsefulLifeDescription = Clean(request.VukUsefulLifeDescription),
                VukUsefulLifeTableYear = request.VukUsefulLifeTableYear, VukUsefulLifeCommuniqueNumber = request.VukUsefulLifeCommuniqueNumber,
                VukUsefulLifeMonths = request.VukUsefulLifeMonths, VukNormalDepreciationRatePercent = request.VukNormalDepreciationRatePercent,
                VukTaxDepreciationStartDate = request.VukTaxDepreciationStartDate };
            if (VukDepreciationLimitCatalog.Get(request.AcquisitionDate.Year) is { } vukLimit)
            {
                asset.VukTaxYear = vukLimit.TaxYear;
                asset.VukDepreciationLowerLimitTry = vukLimit.LowerLimitTry;
                asset.VukCommuniqueNumber = vukLimit.CommuniqueNumber;
                asset.VukSourceUrl = vukLimit.SourceUrl;
            }
            db.FixedAssets.Add(asset);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.acquired", Resource = asset.AssetCode });
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/fixed-assets/{asset.Id}", ToView(asset));
        });

        group.MapGet("/{id:guid}/acquisition-posting", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var asset = await db.FixedAssets.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (asset is null) return Results.NotFound();
            var entry = await db.JournalEntries.AsNoTracking().Include(x => x.Lines)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.SourceType == "FixedAssetAcquisition" && x.SourceId == id, ct);
            return Results.Ok(await ReadAcquisitionPostingViewAsync(db, tenantId, id, asset.PurchaseInvoiceId, entry, ct));
        });

        group.MapPost("/{id:guid}/acquisition-posting", async (Guid id, FixedAssetAcquisitionPostingRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            await using var transaction = await BeginTenantMutationAsync(db, tenantId, ct);
            if (!await TenantExistsUnderLockAsync(db, tenantId, ct)) return Results.NotFound();
            var prior = await db.JournalEntries.AsNoTracking().Include(x => x.Lines)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.SourceType == "FixedAssetAcquisition" && x.SourceId == id, ct);
            if (prior is not null)
            {
                var priorInvoiceId = await db.FixedAssets.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == id)
                    .Select(x => x.PurchaseInvoiceId).SingleOrDefaultAsync(ct);
                return Results.Ok(await ReadAcquisitionPostingViewAsync(db, tenantId, id, priorInvoiceId, prior, ct));
            }
            var asset = await db.FixedAssets.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (asset is null) return Results.NotFound();
            var closedPeriod = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, asset.AcquisitionDate, ct);
            if (closedPeriod is { } closedAcquisitionPeriod)
                return Results.Conflict(new { error = "Edinim tarihi kapalı mali dönem içinde; yevmiye oluşturulmadı.", fromDate = closedAcquisitionPeriod.FromDate, toDate = closedAcquisitionPeriod.ToDate });
            if (asset.PurchaseInvoiceId is { } purchaseInvoiceId)
            {
                var invoiceJournalId = await db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId && x.SourceType == "PurchaseInvoice" && x.SourceId == purchaseInvoiceId)
                    .Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
                return Results.Conflict(new { error = "Alış faturasıyla ilişkili sabit kıymet için edinim fişi oluşturulmadı. Fatura satırlarının maliyete dağıtımı ve KDV'nin indirilebilirlik politikası doğrulanmadan güvenli muhasebe kaydı yapılamaz.",
                    purchaseInvoiceId, invoiceJournalEntryId = invoiceJournalId, requiresAccountingPolicyDecision = true });
            }
            var assetCostAccountId = await db.LedgerAccountMappings.AsNoTracking().Where(x => x.TenantId == tenantId && x.MappingKey == AssetCostAccount)
                .Join(db.LedgerAccounts.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive), m => new { m.TenantId, AccountId = m.AccountId }, a => new { a.TenantId, AccountId = a.Id }, (_, a) => (Guid?)a.Id)
                .SingleOrDefaultAsync(ct);
            if (assetCostAccountId is null)
                return Results.Conflict(new { error = "Sabit kıymet maliyet eşlemesi eksik veya pasif.", requiredMapping = AssetCostAccount });
            if (request.OffsetAccountId == Guid.Empty || request.OffsetAccountId == assetCostAccountId.Value)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["offsetAccountId"] = ["Edinim karşı hesabı, etkin sabit kıymet maliyet hesabından farklı olmalıdır."] });
            var offsetAccountExists = await db.LedgerAccounts.AnyAsync(x => x.TenantId == tenantId && x.Id == request.OffsetAccountId && x.IsActive, ct);
            if (!offsetAccountExists)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["offsetAccountId"] = ["Etkin tenant defter hesabı bulunamadı."] });
            var entry = new JournalEntry
            {
                TenantId = tenantId, Code = $"FAACQ-{id.ToString("N")[..12]}", EntryDate = asset.AcquisitionDate,
                Description = $"Sabit kıymet edinimi · {asset.AssetCode}", SourceType = "FixedAssetAcquisition", SourceId = asset.Id,
                CreatedByUserId = userId,
                Lines = [new JournalEntryLine { TenantId = tenantId, AccountId = assetCostAccountId.Value, LineNumber = 1,
                        Description = $"Sabit kıymet maliyeti · {asset.AssetCode}", Debit = asset.AcquisitionCostBase },
                    new JournalEntryLine { TenantId = tenantId, AccountId = request.OffsetAccountId, LineNumber = 2,
                        Description = $"Edinim karşı hesabı · {asset.AssetCode}", Credit = asset.AcquisitionCostBase }]
            };
            db.JournalEntries.Add(entry);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.acquisition-posted", Resource = asset.AssetCode });
            try { await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct); }
            catch (DbUpdateException)
            {
                var raced = await db.JournalEntries.AsNoTracking().Include(x => x.Lines)
                    .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.SourceType == "FixedAssetAcquisition" && x.SourceId == id, ct);
                if (raced is not null) return Results.Ok(await ReadAcquisitionPostingViewAsync(db, tenantId, id, asset.PurchaseInvoiceId, raced, ct));
                throw;
            }
            return Results.Created($"/api/fixed-assets/{id}/acquisition-posting",
                await ReadAcquisitionPostingViewAsync(db, tenantId, id, asset.PurchaseInvoiceId, entry, ct));
        });

        group.MapGet("/{id:guid}/depreciation-schedule", async (Guid id, DateOnly? through, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var asset = await db.FixedAssets.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (asset is null) return Results.NotFound();
            var endMonth = through ?? DateOnly.FromDateTime(DateTime.UtcNow);
            if (endMonth > DateOnly.FromDateTime(DateTime.UtcNow).AddYears(20))
                return Results.BadRequest(new { error = "Bitiş tarihi 20 yıldan fazla ileride olamaz." });
            var firstMonth = new DateOnly(asset.InServiceDate.Year, asset.InServiceDate.Month, 1).AddMonths(1);
            var finalMonth = firstMonth.AddMonths(asset.UsefulLifeMonths - 1);
            var lastMonth = new DateOnly(endMonth.Year, endMonth.Month, 1);
            var postings = await db.FixedAssetDepreciationPostings.AsNoTracking().Where(x => x.TenantId == tenantId && x.AssetId == id)
                .ToDictionaryAsync(x => x.PeriodStart, ct);
            var remaining = FixedAssetDepreciationCalculation.Remaining(asset);
            var rows = new List<DepreciationScheduleLine>();
            for (var month = firstMonth; month <= lastMonth && remaining > 0; month = month.AddMonths(1))
            {
                if (postings.TryGetValue(month, out var posted))
                {
                    rows.Add(new(month, posted.AmountBase, true, posted.JournalEntryId));
                    continue;
                }
                // Keep the rounded monthly amount stable, then absorb any cent remainder
                // in the final useful-life period so the schedule reaches residual value.
                var amount = FixedAssetDepreciationCalculation.Amount(asset, month, remaining);
                if (amount > 0) rows.Add(new(month, amount, false, null));
                remaining -= amount;
            }
            // nextPeriodStart / nextAmountBase: ilk kaydedilmemiş satır; sunucu dönemleri sırayla kabul ettiği için yazılabilecek tek dönem.
            var next = rows.FirstOrDefault(x => !x.IsPosted);
            return Results.Ok(new { assetId = id, method = "StraightLineMonthlyAfterInServiceMonth", currencyBasis = "Tenant base currency",
                acquisitionCostBase = asset.AcquisitionCostBase, residualValueBase = asset.ResidualValueBase,
                accumulatedDepreciationBase = asset.AccumulatedDepreciationBase, nextPeriodStart = next?.PeriodStart, nextAmountBase = next?.AmountBase, rows });
        });

        group.MapGet("/{id:guid}/tax-depreciation-schedule", async (Guid id, DateOnly? through, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var asset = await db.FixedAssets.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (asset is null) return Results.NotFound();
            if (!HasVukProfile(asset) || asset.VukUsefulLifeMonths is not { } usefulLife || asset.VukTaxDepreciationStartDate is not { } startDate ||
                asset.VukNormalDepreciationRatePercent is not { } rate)
                return Results.Conflict(new { error = "Bu kıymette mali müşavir tarafından doğrulanmış VUK faydalı ömür profili yok.", requiresApprovedVukProfile = true });
            var endMonth = through ?? DateOnly.FromDateTime(DateTime.UtcNow);
            if (endMonth > DateOnly.FromDateTime(DateTime.UtcNow).AddYears(20)) return Results.BadRequest(new { error = "Bitiş tarihi 20 yıldan fazla ileride olamaz." });
            var firstMonth = new DateOnly(startDate.Year, startDate.Month, 1).AddMonths(1);
            var finalMonth = firstMonth.AddMonths(usefulLife - 1);
            var lastMonth = new DateOnly(endMonth.Year, endMonth.Month, 1);
            var depreciable = asset.AcquisitionCostBase - asset.ResidualValueBase;
            var monthly = decimal.Max(0.01m, decimal.Round(depreciable * rate / 100m / 12m, 2, MidpointRounding.AwayFromZero));
            var sourceType = "FixedAssetTaxDepreciation";
            var sourceIds = TaxDepreciationSourceIds(id, firstMonth, lastMonth < finalMonth ? lastMonth : finalMonth);
            var postedEntries = await db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId && x.SourceType == sourceType && sourceIds.Contains(x.SourceId))
                .Select(x => new { x.Id, x.SourceId, x.EntryDate }).ToListAsync(ct);
            var postedByEntry = postedEntries.Count == 0 ? new Dictionary<Guid, decimal>() : await db.JournalEntryLines.AsNoTracking()
                .Where(x => x.TenantId == tenantId && postedEntries.Select(e => e.Id).Contains(x.JournalEntryId))
                .GroupBy(x => x.JournalEntryId).Select(g => new { JournalEntryId = g.Key, Amount = g.Sum(x => x.Debit) })
                .ToDictionaryAsync(x => x.JournalEntryId, x => x.Amount, ct);
            var postedAmounts = postedEntries.Where(entry => postedByEntry.ContainsKey(entry.Id))
                .ToDictionary(entry => entry.SourceId, entry => postedByEntry[entry.Id]);
            var remaining = depreciable - postedAmounts.Values.Sum();
            var rows = new List<DepreciationScheduleLine>();
            for (var month = firstMonth; month <= lastMonth && remaining > 0; month = month.AddMonths(1))
            {
                var sourceId = TaxDepreciationSourceId(id, month);
                if (postedAmounts.TryGetValue(sourceId, out var postedAmount))
                {
                    rows.Add(new(month, postedAmount, true, postedEntries.Single(x => x.SourceId == sourceId).Id));
                    continue;
                }
                var amount = month == finalMonth ? remaining : decimal.Min(monthly, remaining);
                if (amount > 0) rows.Add(new(month, amount, false, null));
                remaining -= amount;
            }
            return Results.Ok(new { assetId = id, schedule = "VUKNormalDepreciationEstimate", isStatutoryFiling = false,
                confirmationRequired = true, source = "Accountant-confirmed per-asset snapshot; verify against the applicable GİB table and tax rules.",
                vukUsefulLifeCode = asset.VukUsefulLifeCode, vukUsefulLifeDescription = asset.VukUsefulLifeDescription,
                vukUsefulLifeTableYear = asset.VukUsefulLifeTableYear, vukUsefulLifeCommuniqueNumber = asset.VukUsefulLifeCommuniqueNumber,
                vukUsefulLifeMonths = usefulLife, annualRatePercent = rate, taxDepreciationStartDate = startDate,
                commencementRule = "Following month after accountant-confirmed tax commencement date",
                nextPeriodStart = rows.FirstOrDefault(x => !x.IsPosted)?.PeriodStart, nextAmountBase = rows.FirstOrDefault(x => !x.IsPosted)?.AmountBase, rows });
        });

        group.MapPost("/{id:guid}/tax-depreciation-postings", async (Guid id, FixedAssetDepreciationRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var month = request.PeriodStart;
            if (month.Day != 1)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["periodStart"] = ["Dönem başlangıcı ayın ilk günü olmalıdır."] });
            await using var transaction = await BeginTenantMutationAsync(db, tenantId, ct);
            if (!await TenantExistsUnderLockAsync(db, tenantId, ct)) return Results.NotFound();
            var asset = await db.FixedAssets.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == FixedAssetStatus.Active, ct);
            if (asset is null) return Results.NotFound();
            if (asset.VukUsefulLifeMonths is not { } usefulLife || asset.VukTaxDepreciationStartDate is not { } taxStart ||
                asset.VukNormalDepreciationRatePercent is not { } annualRate || asset.VukUsefulLifeCode is null)
                return Results.Conflict(new { error = "Mali müşavir tarafından doğrulanmış VUK profili olmadan vergi amortismanı kaydedilemez." });
            var firstMonth = new DateOnly(taxStart.Year, taxStart.Month, 1).AddMonths(1);
            var finalMonth = firstMonth.AddMonths(usefulLife - 1);
            var currentMonth = new DateOnly(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1);
            if (month < firstMonth || month > currentMonth || month > finalMonth)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["periodStart"] = ["Yalnız doğrulanmış vergi başlangıcını izleyen ve geçerli faydalı ömür içindeki aylar kaydedilebilir."] });

            var sourceType = "FixedAssetTaxDepreciation";
            var existing = await db.JournalEntries.Include(x => x.Lines).SingleOrDefaultAsync(x => x.TenantId == tenantId &&
                x.SourceType == sourceType && x.SourceId == TaxDepreciationSourceId(id, month), ct);
            if (existing is not null) return Results.Conflict(new { error = "Bu kıymetin vergi amortismanı bu dönem için zaten kaydedilmiş." });
            var closedPeriod = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, month.AddMonths(1).AddDays(-1), ct);
            if (closedPeriod is { } closedTaxDepreciationPeriod)
                return Results.Conflict(new { error = "Vergi amortisman dönemi kapalı mali dönem içinde; yevmiye oluşturulmadı.", fromDate = closedTaxDepreciationPeriod.FromDate, toDate = closedTaxDepreciationPeriod.ToDate });

            var sourceIds = TaxDepreciationSourceIds(id, firstMonth, month);
            var postedTaxEntries = await db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId && x.SourceType == sourceType && sourceIds.Contains(x.SourceId))
                .OrderByDescending(x => x.EntryDate).ToListAsync(ct);
            var lastMonth = postedTaxEntries.Select(x => (DateOnly?)new DateOnly(x.EntryDate.Year, x.EntryDate.Month, 1)).FirstOrDefault();
            if (month != (lastMonth?.AddMonths(1) ?? firstMonth))
                return Results.Conflict(new { error = "Vergi amortisman dönemleri sırayla kaydedilmelidir." });

            var postedEntryIds = postedTaxEntries.Select(x => x.Id).ToArray();
            var accumulated = postedEntryIds.Length == 0 ? 0m : await db.JournalEntryLines.AsNoTracking()
                .Where(x => x.TenantId == tenantId && postedEntryIds.Contains(x.JournalEntryId))
                .SumAsync(x => x.Credit, ct);
            var depreciable = asset.AcquisitionCostBase - asset.ResidualValueBase;
            var remaining = depreciable - accumulated;
            var normalMonthly = decimal.Round(depreciable * annualRate / 100m / 12m, 2, MidpointRounding.AwayFromZero);
            var amount = month == finalMonth ? remaining : decimal.Min(normalMonthly, remaining);
            if (amount <= 0) return Results.Conflict(new { error = "Vergi amortismana tabi tutarın tamamı ayrılmış." });

            var taxExpenseKey = LedgerMappingKeys.FixedAssetTaxDepreciationExpense;
            var taxAccumulatedKey = LedgerMappingKeys.FixedAssetTaxAccumulatedDepreciation;
            var mappings = await db.LedgerAccountMappings.AsNoTracking().Where(x => x.TenantId == tenantId &&
                    (x.MappingKey == taxExpenseKey || x.MappingKey == taxAccumulatedKey))
                .Join(db.LedgerAccounts.Where(x => x.TenantId == tenantId && x.IsActive), m => new { m.TenantId, m.AccountId }, a => new { a.TenantId, AccountId = a.Id }, (m, a) => new { m.MappingKey, m.AccountId })
                .ToDictionaryAsync(x => x.MappingKey, x => x.AccountId, ct);
            if (!mappings.TryGetValue(taxExpenseKey, out var expenseId) || !mappings.TryGetValue(taxAccumulatedKey, out var accumulatedId) || expenseId == accumulatedId)
                return Results.Conflict(new { error = "Vergi amortismanı için farklı ve etkin vergi gideri/birikmiş amortisman hesaplarını eşleyin." });

            var entry = new JournalEntry { TenantId = tenantId, Code = $"FATAX-{month:yyyyMM}-{id.ToString("N")[..8]}",
                EntryDate = month.AddMonths(1).AddDays(-1), Description = $"VUK vergi amortismanı {asset.AssetCode} · {month:yyyy-MM}",
                SourceType = sourceType, SourceId = TaxDepreciationSourceId(id, month), CreatedByUserId = userId,
                Lines = [new JournalEntryLine { TenantId = tenantId, AccountId = expenseId, LineNumber = 1, Description = $"Vergi amortisman gideri · {asset.AssetCode}", Debit = amount },
                    new JournalEntryLine { TenantId = tenantId, AccountId = accumulatedId, LineNumber = 2, Description = $"Vergi birikmiş amortismanı · {asset.AssetCode}", Credit = amount }] };
            db.JournalEntries.Add(entry);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.tax-depreciation-posted", Resource = $"{asset.AssetCode}/{month:yyyy-MM}" });
            try { await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Kıymet aynı anda güncellendi; dönemi yenileyip tekrar deneyin." }); }
            return Results.Created($"/api/fixed-assets/{id}/tax-depreciation-postings/{entry.Id}", new { entry.Id, assetId = id, periodStart = month,
                periodEnd = entry.EntryDate, amountBase = amount, journalEntryId = entry.Id, isStatutoryFiling = false });
        });

        group.MapPost("/{id:guid}/depreciation-postings", async (Guid id, FixedAssetDepreciationRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            if (request.PeriodStart.Day != 1 || request.PeriodStart != new DateOnly(request.PeriodStart.Year, request.PeriodStart.Month, 1))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["periodStart"] = ["Dönem başlangıcı ayın ilk günü olmalıdır."] });
            await using var transaction = await BeginTenantMutationAsync(db, tenantId, ct);
            if (!await TenantExistsUnderLockAsync(db, tenantId, ct)) return Results.NotFound();
            var asset = await db.FixedAssets.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == FixedAssetStatus.Active, ct);
            if (asset is null) return Results.NotFound();
            var month = request.PeriodStart;
            var firstMonth = new DateOnly(asset.InServiceDate.Year, asset.InServiceDate.Month, 1).AddMonths(1);
            var finalMonth = firstMonth.AddMonths(asset.UsefulLifeMonths - 1);
            if (month < firstMonth || month > new DateOnly(DateTime.UtcNow.Year, DateTime.UtcNow.Month, 1))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["periodStart"] = ["Yalnız kullanım tarihini izleyen ve geçerli döneme kadar olan aylar kaydedilebilir."] });
            if (await db.FixedAssetDepreciationPostings.AnyAsync(x => x.TenantId == tenantId && x.AssetId == id && x.PeriodStart == month, ct))
                return Results.Conflict(new { error = "Bu kıymet için dönem amortismanı zaten kaydedilmiş." });
            var closedPeriod = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, request.PeriodStart.AddMonths(1).AddDays(-1), ct);
            if (closedPeriod is { } closedDepreciationPeriod)
                return Results.Conflict(new { error = "Amortisman dönemi kapalı mali dönem içinde; yevmiye oluşturulmadı.", fromDate = closedDepreciationPeriod.FromDate, toDate = closedDepreciationPeriod.ToDate });
            var lastPosting = await db.FixedAssetDepreciationPostings.Where(x => x.TenantId == tenantId && x.AssetId == id)
                .OrderByDescending(x => x.PeriodStart).Select(x => (DateOnly?)x.PeriodStart).FirstOrDefaultAsync(ct);
            if (month != (lastPosting?.AddMonths(1) ?? firstMonth))
                return Results.Conflict(new { error = "Amortisman dönemleri sırayla kaydedilmelidir." });
            var remaining = FixedAssetDepreciationCalculation.Remaining(asset);
            var amount = FixedAssetDepreciationCalculation.Amount(asset, month, remaining);
            if (amount <= 0) return Results.Conflict(new { error = "Kıymetin amortismana tabi tutarı tamamen ayrılmış." });
            var mappings = await db.LedgerAccountMappings.AsNoTracking().Where(x => x.TenantId == tenantId &&
                    (x.MappingKey == DepreciationExpenseAccount || x.MappingKey == AccumulatedDepreciationAccount))
                .Join(db.LedgerAccounts.Where(x => x.TenantId == tenantId && x.IsActive), m => new { m.TenantId, m.AccountId }, a => new { a.TenantId, AccountId = a.Id }, (m, a) => new { m.MappingKey, m.AccountId })
                .ToDictionaryAsync(x => x.MappingKey, x => x.AccountId, ct);
            if (!mappings.TryGetValue(DepreciationExpenseAccount, out var expenseId) || !mappings.TryGetValue(AccumulatedDepreciationAccount, out var accumulatedId) || expenseId == accumulatedId)
                return Results.Conflict(new { error = "Amortisman gideri ve birikmiş amortisman için farklı, etkin defter hesapları eşlenmelidir." });
            var posting = new FixedAssetDepreciationPosting { TenantId = tenantId, AssetId = id, PeriodStart = month,
                PeriodEnd = month.AddMonths(1).AddDays(-1), AmountBase = amount, PostedByUserId = userId };
            var entry = new JournalEntry { TenantId = tenantId, Code = $"FADEP-{month:yyyyMM}-{id.ToString("N")[..8]}", EntryDate = posting.PeriodEnd,
                Description = $"Amortisman {asset.AssetCode} · {month:yyyy-MM}", SourceType = "FixedAssetDepreciation", SourceId = posting.Id, CreatedByUserId = userId,
                Lines = [new JournalEntryLine { TenantId = tenantId, AccountId = expenseId, LineNumber = 1, Description = $"Amortisman gideri · {asset.AssetCode}", Debit = amount },
                    new JournalEntryLine { TenantId = tenantId, AccountId = accumulatedId, LineNumber = 2, Description = $"Birikmiş amortisman · {asset.AssetCode}", Credit = amount }] };
            posting.JournalEntryId = entry.Id;
            asset.AccumulatedDepreciationBase += amount;
            db.FixedAssetDepreciationPostings.Add(posting); db.JournalEntries.Add(entry);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.depreciation-posted", Resource = $"{asset.AssetCode}/{month:yyyy-MM}" });
            try { await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Kıymet aynı anda güncellendi; dönemi yenileyip tekrar deneyin." }); }
            return Results.Created($"/api/fixed-assets/{id}/depreciation-postings/{posting.Id}", new { posting.Id, assetId = id, posting.PeriodStart, posting.PeriodEnd, posting.AmountBase, journalEntryId = entry.Id });
        });

        group.MapGet("/{id:guid}/disposal", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var disposal = await db.FixedAssetDisposals.AsNoTracking()
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.AssetId == id, ct);
            if (disposal is null) return Results.NotFound();
            var journalEntryId = await db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId && x.SourceType == "FixedAssetDisposal" && x.SourceId == disposal.Id)
                .Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
            return Results.Ok(ToDisposalView(disposal, journalEntryId));
        });

        group.MapPost("/{id:guid}/disposals", async (Guid id, FixedAssetDisposalRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var reason = request.Reason?.Trim();
            var proceeds = decimal.Round(request.ProceedsBase, 2, MidpointRounding.AwayFromZero);
            if (request.IdempotencyKey == Guid.Empty || request.DisposalDate == default ||
                request.DisposalDate > DateOnly.FromDateTime(DateTime.UtcNow) || string.IsNullOrWhiteSpace(reason) || reason.Length > 500 ||
                request.ProceedsBase < 0 || request.ProceedsBase > 9999999999999999.99m)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["disposal"] = ["İşlem anahtarı, bugünü aşmayan geçerli tarih, açıklama ve sıfır veya daha yüksek tahsilat tutarı zorunludur."] });

            await using var transaction = await BeginTenantMutationAsync(db, tenantId, ct);
            if (!await TenantExistsUnderLockAsync(db, tenantId, ct)) return Results.NotFound();

            var priorRequest = await db.FixedAssetDisposals.AsNoTracking()
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.IdempotencyKey == request.IdempotencyKey, ct);
            if (priorRequest is not null)
            {
                if (!SameDisposalRequest(priorRequest, id, request.DisposalDate, reason!, proceeds))
                    return Results.Conflict(new { error = "Bu işlem anahtarı farklı bir elden çıkarma talebinde kullanılmış." });
                var priorJournalId = await db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId && x.SourceType == "FixedAssetDisposal" && x.SourceId == priorRequest.Id)
                    .Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
                return Results.Ok(ToDisposalView(priorRequest, priorJournalId));
            }

            var closedPeriod = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, request.DisposalDate, ct);
            if (closedPeriod is { } closedDisposalPeriod)
                return Results.Conflict(new { error = "Elden çıkarma tarihi kapalı mali dönem içinde; yevmiye oluşturulmadı.", fromDate = closedDisposalPeriod.FromDate, toDate = closedDisposalPeriod.ToDate });

            var asset = await db.FixedAssets.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == FixedAssetStatus.Active, ct);
            if (asset is null) return Results.NotFound();
            if (request.DisposalDate < asset.InServiceDate)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["disposalDate"] = ["Elden çıkarma tarihi kullanıma giriş tarihinden önce olamaz."] });
            if (await db.FixedAssetDisposals.AnyAsync(x => x.TenantId == tenantId && x.AssetId == id, ct))
                return Results.Conflict(new { error = "Bu kıymet daha önce elden çıkarılmış." });

            var disposalMonth = new DateOnly(request.DisposalDate.Year, request.DisposalDate.Month, 1);
            if (await db.FixedAssetDepreciationPostings.AnyAsync(x => x.TenantId == tenantId && x.AssetId == id && x.PeriodStart >= disposalMonth, ct))
                return Results.Conflict(new { error = "Elden çıkarma ayı veya sonrasına kaydedilmiş amortisman var. Önce tarih sıralamasını düzeltin." });

            var firstMonth = new DateOnly(asset.InServiceDate.Year, asset.InServiceDate.Month, 1).AddMonths(1);
            var finalMonth = firstMonth.AddMonths(asset.UsefulLifeMonths - 1);
            var scheduleThrough = disposalMonth.AddMonths(-1);
            var depreciable = asset.AcquisitionCostBase - asset.ResidualValueBase;
            var plannedPerMonth = decimal.Max(0.01m, decimal.Round(depreciable / asset.UsefulLifeMonths, 2, MidpointRounding.AwayFromZero));
            var postings = await db.FixedAssetDepreciationPostings.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.AssetId == id && x.PeriodStart < disposalMonth)
                .ToDictionaryAsync(x => x.PeriodStart, ct);
            var scheduleAccumulated = 0m;
            var scheduleRemaining = depreciable;
            for (var month = firstMonth; month <= scheduleThrough && scheduleRemaining > 0; month = month.AddMonths(1))
            {
                var amount = postings.TryGetValue(month, out var posting)
                    ? posting.AmountBase
                    : month == finalMonth ? scheduleRemaining : decimal.Min(plannedPerMonth, scheduleRemaining);
                amount = decimal.Min(amount, scheduleRemaining);
                scheduleAccumulated += amount;
                scheduleRemaining -= amount;
            }
            scheduleAccumulated = decimal.Round(scheduleAccumulated, 2, MidpointRounding.AwayFromZero);
            if (scheduleAccumulated < asset.AccumulatedDepreciationBase)
                return Results.Conflict(new { error = "Kaydedilmiş amortisman, elden çıkarma tarihindeki amortisman planını aşıyor. Defter kaydı oluşturulmadı; önce dönemleri ve kıymet bakiyesini inceleyin." });
            var bookValue = decimal.Round(asset.AcquisitionCostBase - scheduleAccumulated, 2, MidpointRounding.AwayFromZero);
            var mappingKeys = new[] { DepreciationExpenseAccount, AccumulatedDepreciationAccount, AssetCostAccount,
                DisposalProceedsAccount, DisposalGainAccount, DisposalLossAccount };
            var mappings = await db.LedgerAccountMappings.AsNoTracking().Where(x => x.TenantId == tenantId && mappingKeys.Contains(x.MappingKey))
                .Join(db.LedgerAccounts.Where(x => x.TenantId == tenantId && x.IsActive), m => new { m.TenantId, m.AccountId }, a => new { a.TenantId, AccountId = a.Id }, (m, a) => new { m.MappingKey, m.AccountId })
                .ToDictionaryAsync(x => x.MappingKey, x => x.AccountId, ct);
            var missingMappings = mappingKeys.Where(x => !mappings.ContainsKey(x)).ToArray();
            if (missingMappings.Length > 0)
                return Results.Conflict(new { error = "Elden çıkarma yevmiye fişi için eksik veya pasif tenant hesap eşleştirmeleri var.", requiredMappings = missingMappings });
            var mappedAccountIds = mappingKeys.Select(x => mappings[x]).ToArray();
            if (mappedAccountIds.Distinct().Count() != mappedAccountIds.Length)
                return Results.Conflict(new { error = "Sabit kıymet elden çıkarma hesapları (maliyet, birikmiş amortisman, amortisman gideri, tahsilat, kâr ve zarar) birbirinden farklı etkin hesaplara eşlenmelidir.", requiredMappings = mappingKeys });
            var disposal = new FixedAssetDisposal
            {
                TenantId = tenantId, AssetId = asset.Id, DisposalDate = request.DisposalDate, Reason = reason!,
                ProceedsBase = proceeds, PostedAccumulatedDepreciationBase = asset.AccumulatedDepreciationBase,
                ScheduleAccumulatedDepreciationBase = scheduleAccumulated, BookValueBase = bookValue,
                GainLossBase = decimal.Round(proceeds - bookValue, 2, MidpointRounding.AwayFromZero),
                ScheduleThroughPeriod = scheduleThrough >= firstMonth ? scheduleThrough : null,
                IdempotencyKey = request.IdempotencyKey, DisposedByUserId = userId
            };
            var catchUpDepreciation = scheduleAccumulated - asset.AccumulatedDepreciationBase;
            var gain = disposal.GainLossBase > 0 ? disposal.GainLossBase : 0m;
            var loss = disposal.GainLossBase < 0 ? -disposal.GainLossBase : 0m;
            var journalLines = new List<JournalEntryLine>();
            void AddLine(Guid accountId, string description, decimal debit = 0, decimal credit = 0)
            {
                if (debit == 0 && credit == 0) return;
                journalLines.Add(new JournalEntryLine { TenantId = tenantId, AccountId = accountId, LineNumber = journalLines.Count + 1,
                    Description = description, Debit = debit, Credit = credit });
            }
            if (catchUpDepreciation > 0)
            {
                AddLine(mappings[DepreciationExpenseAccount], $"Elden çıkarma öncesi amortisman · {asset.AssetCode}", debit: catchUpDepreciation);
                AddLine(mappings[AccumulatedDepreciationAccount], $"Birikmiş amortisman tahakkuku · {asset.AssetCode}", credit: catchUpDepreciation);
            }
            AddLine(mappings[DisposalProceedsAccount], $"Elden çıkarma tahsilatı · {asset.AssetCode}", debit: proceeds);
            AddLine(mappings[AccumulatedDepreciationAccount], $"Birikmiş amortisman kapama · {asset.AssetCode}", debit: scheduleAccumulated);
            AddLine(mappings[AssetCostAccount], $"Sabit kıymet maliyet kapama · {asset.AssetCode}", credit: asset.AcquisitionCostBase);
            AddLine(mappings[DisposalGainAccount], $"Elden çıkarma kârı · {asset.AssetCode}", credit: gain);
            AddLine(mappings[DisposalLossAccount], $"Elden çıkarma zararı · {asset.AssetCode}", debit: loss);
            if (decimal.Round(journalLines.Sum(x => x.Debit), 2) != decimal.Round(journalLines.Sum(x => x.Credit), 2))
                return Results.Conflict(new { error = "Elden çıkarma yevmiye fişi dengelenemedi; kıymet kaydı değiştirilmedi." });
            var entry = new JournalEntry { TenantId = tenantId, Code = $"FADIS-{request.DisposalDate:yyyyMMdd}-{asset.Id.ToString("N")[..8]}",
                EntryDate = request.DisposalDate, Description = $"Sabit kıymet elden çıkarma · {asset.AssetCode}", SourceType = "FixedAssetDisposal",
                SourceId = disposal.Id, CreatedByUserId = userId, Lines = journalLines };
            asset.Status = FixedAssetStatus.Disposed;
            var openAssignment = await db.FixedAssetAssignments.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.AssetId == id && x.ReturnedDate == null, ct);
            if (openAssignment is not null)
            {
                if (openAssignment.AssignedDate > request.DisposalDate)
                    return Results.Conflict(new { error = "Açık zimmet teslim tarihi elden çıkarma tarihinden sonra. Önce zimmet tarihini düzeltin." });
                openAssignment.ReturnedDate = request.DisposalDate;
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.assignment-closed-by-disposal", Resource = $"{asset.AssetCode}/{openAssignment.Id:D}" });
            }
            db.FixedAssetDisposals.Add(disposal);
            db.JournalEntries.Add(entry);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.disposed", Resource = $"{asset.AssetCode}/{disposal.Id:D}" });
            try { await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Kıymet başka bir kullanıcı tarafından değiştirildi. Kaydı yenileyip tekrar deneyin." }); }
            catch (DbUpdateException)
            {
                db.Entry(disposal).State = EntityState.Detached;
                var winner = await db.FixedAssetDisposals.AsNoTracking()
                    .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.IdempotencyKey == request.IdempotencyKey, ct);
                if (winner is not null && SameDisposalRequest(winner, id, request.DisposalDate, reason!, proceeds))
                {
                    var winnerJournalId = await db.JournalEntries.AsNoTracking().Where(x => x.TenantId == tenantId && x.SourceType == "FixedAssetDisposal" && x.SourceId == winner.Id)
                        .Select(x => (Guid?)x.Id).SingleOrDefaultAsync(ct);
                    return Results.Ok(ToDisposalView(winner, winnerJournalId));
                }
                return Results.Conflict(new { error = "Kıymet elden çıkarma sırasında değişti veya başka bir işlem aynı kıymeti kaydetti." });
            }
            return Results.Created($"/api/fixed-assets/{id}/disposal", ToDisposalView(disposal, entry.Id));
        });

        group.MapGet("/{id:guid}/assignments", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            if (!await db.FixedAssets.AnyAsync(x => x.TenantId == tenantId && x.Id == id, ct)) return Results.NotFound();
            var rows = await db.FixedAssetAssignments.AsNoTracking().Where(x => x.TenantId == tenantId && x.AssetId == id)
                .OrderByDescending(x => x.AssignedDate).Select(x => new AssetAssignmentView(x.Id, x.EmployeeId,
                    db.EmployeeRecords.Where(e => e.TenantId == tenantId && e.Id == x.EmployeeId).Select(e => e.PersonnelCode + " · " + e.FullName).FirstOrDefault() ?? "",
                    x.AssignedDate, x.ReturnedDate, x.Location, x.Notes, Convert.ToBase64String(x.RowVersion))).ToListAsync(ct);
            return Results.Ok(rows);
        });

        group.MapPost("/{id:guid}/assignments", async (Guid id, AssetAssignmentCreateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var assetExists = await db.FixedAssets.AnyAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == FixedAssetStatus.Active, ct);
            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            var employeeExists = await db.EmployeeRecords.AnyAsync(x => x.TenantId == tenantId && x.Id == request.EmployeeId &&
                (x.TerminationDate == null || x.TerminationDate >= today), ct);
            if (!assetExists || !employeeExists) return Results.ValidationProblem(new Dictionary<string, string[]> { ["assignment"] = ["Etkin kıymet ve etkin tenant personeli seçilmelidir."] });
            if (request.AssignedDate == default || (request.Location?.Length ?? 0) > 160 || (request.Notes?.Length ?? 0) > 1000)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["assignment"] = ["Geçerli teslim tarihi ve sınırlar içindeki yer/not bilgisi girin."] });
            if (await db.FixedAssetAssignments.AnyAsync(x => x.TenantId == tenantId && x.AssetId == id && x.ReturnedDate == null, ct))
                return Results.Conflict(new { error = "Kıymetin açık bir zimmet kaydı var; önce iade alın." });
            var assignment = new FixedAssetAssignment { TenantId = tenantId, AssetId = id, EmployeeId = request.EmployeeId,
                AssignedDate = request.AssignedDate, Location = Clean(request.Location), Notes = Clean(request.Notes), AssignedByUserId = userId };
            db.FixedAssetAssignments.Add(assignment);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.assigned", Resource = id.ToString("D") });
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/fixed-assets/{id}/assignments/{assignment.Id}", new { assignment.Id, assignment.EmployeeId, assignment.AssignedDate });
        });

        group.MapPost("/{id:guid}/assignments/{assignmentId:guid}/return", async (Guid id, Guid assignmentId, AssetAssignmentReturnRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            if (request.ReturnedDate == default || !TryRowVersion(request.RowVersion, out var version))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["return"] = ["Geçerli iade tarihi ve kayıt sürümü zorunludur."] });
            var assignment = await db.FixedAssetAssignments.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.AssetId == id && x.Id == assignmentId, ct);
            if (assignment is null) return Results.NotFound();
            if (assignment.ReturnedDate is not null) return Results.Conflict(new { error = "Bu zimmet daha önce kapatılmış." });
            if (request.ReturnedDate < assignment.AssignedDate) return Results.BadRequest(new { error = "İade tarihi teslim tarihinden önce olamaz." });
            db.Entry(assignment).Property(x => x.RowVersion).OriginalValue = version;
            assignment.ReturnedDate = request.ReturnedDate;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "fixed-asset.returned", Resource = id.ToString("D") });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Zimmet kaydı başka bir kullanıcı tarafından değiştirildi." }); }
            return Results.Ok(new { assignment.Id, assignment.ReturnedDate, rowVersion = Convert.ToBase64String(assignment.RowVersion) });
        });
    }

    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);
    private static IResult? SearchError(string? q) => q?.Trim().Length > 100
        ? Results.ValidationProblem(new Dictionary<string, string[]> { ["q"] = ["Arama en fazla 100 karakter olmalıdır."] }) : null;
    /// <summary>Kod, ad veya kategori içinde arar; boş ya da tek karakterlik arama süzmez.</summary>
    private static IQueryable<FixedAsset> Search(IQueryable<FixedAsset> query, string? q)
    {
        var term = q?.Trim();
        return string.IsNullOrEmpty(term) || term.Length < 2 ? query
            : query.Where(x => x.AssetCode.Contains(term) || x.Name.Contains(term) || (x.Category != null && x.Category.Contains(term)));
    }
    /// <summary>Boş durum süzmez; yalnız enum adları kabul edilir (Enum.TryParse "1" gibi sayıları da kabul ederdi).</summary>
    private static bool TryStatusFilter(string? status, out FixedAssetStatus? filter)
    {
        filter = null;
        var value = status?.Trim();
        if (string.IsNullOrEmpty(value)) return true;
        if (string.Equals(value, nameof(FixedAssetStatus.Active), StringComparison.OrdinalIgnoreCase)) { filter = FixedAssetStatus.Active; return true; }
        if (string.Equals(value, nameof(FixedAssetStatus.Disposed), StringComparison.OrdinalIgnoreCase)) { filter = FixedAssetStatus.Disposed; return true; }
        return false;
    }
    /// <summary>Eski ekranın aylık doğrusal tutarı: yuvarla2((maliyet − kalıntı) / ömür); matrah ya da ömür yoksa 0.</summary>
    internal static decimal MonthlyDepreciation(decimal cost, decimal residual, int usefulLifeMonths) =>
        usefulLifeMonths > 0 && cost - residual > 0 ? decimal.Round((cost - residual) / usefulLifeMonths, 2, MidpointRounding.AwayFromZero) : 0m;
    private static bool HasVukProfile(FixedAsset x) => x.VukUsefulLifeMonths is not null && x.VukTaxDepreciationStartDate is not null &&
        x.VukNormalDepreciationRatePercent is not null && x.VukUsefulLifeCode is not null;
    private static FixedAssetView ToView(FixedAsset x) => new(x.Id, x.AssetCode, x.Name, x.Category, x.AcquisitionDate, x.InServiceDate,
        x.AcquisitionCostBase, x.ResidualValueBase, x.UsefulLifeMonths, x.AccumulatedDepreciationBase, x.Status.ToString(),
        x.SupplierAccountId, x.SourceReference, x.PurchaseInvoiceId, Convert.ToBase64String(x.RowVersion),
        x.VukTaxYear, x.VukDepreciationLowerLimitTry, x.VukCommuniqueNumber, x.VukSourceUrl, x.VukUsefulLifeCode,
        x.VukUsefulLifeDescription, x.VukUsefulLifeTableYear, x.VukUsefulLifeCommuniqueNumber, x.VukUsefulLifeMonths,
        x.VukNormalDepreciationRatePercent, x.VukTaxDepreciationStartDate);
    /// <summary>
    /// Edinim yevmiyesinin tek görünümü: GET ve POST (ilk kayıt, tekrar, yarış) aynı alanları, hesap kodu ve adıyla döndürür.
    /// Ekran POST yanıtını doğrudan gösterdiği için kod ve ad boş kalmamalıdır.
    /// </summary>
    private static async Task<FixedAssetAcquisitionPostingView> ReadAcquisitionPostingViewAsync(TenantDbContext db, Guid tenantId, Guid assetId,
        Guid? purchaseInvoiceId, JournalEntry? entry, CancellationToken ct)
    {
        var invoiceCode = purchaseInvoiceId is { } invoiceId
            ? await db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == invoiceId).Select(x => x.Code).SingleOrDefaultAsync(ct)
            : null;
        if (entry is null) return new FixedAssetAcquisitionPostingView(assetId, invoiceCode, null, null, []);
        var accountIds = entry.Lines.Select(x => x.AccountId).Distinct().ToArray();
        var accounts = await db.LedgerAccounts.AsNoTracking().Where(x => x.TenantId == tenantId && accountIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => new { x.Code, x.Name }, ct);
        return new FixedAssetAcquisitionPostingView(assetId, invoiceCode, entry.Id, entry.EntryDate,
            entry.Lines.OrderBy(x => x.LineNumber).Select(x => new FixedAssetAcquisitionJournalLineView(x.AccountId,
                accounts.GetValueOrDefault(x.AccountId)?.Code ?? "", accounts.GetValueOrDefault(x.AccountId)?.Name ?? "",
                x.Debit, x.Credit)).ToArray());
    }
    private static FixedAssetDisposalView ToDisposalView(FixedAssetDisposal x, Guid? journalEntryId = null) => new(x.Id, x.AssetId, x.DisposalDate, x.Reason,
        x.ProceedsBase, x.PostedAccumulatedDepreciationBase, x.ScheduleAccumulatedDepreciationBase, x.BookValueBase,
        x.GainLossBase, x.ScheduleThroughPeriod, x.DisposedAt, x.DisposedByUserId, journalEntryId is null ? "NotPosted" : "GeneralLedgerPosted", journalEntryId);
    private static bool SameDisposalRequest(FixedAssetDisposal existing, Guid assetId, DateOnly date, string reason, decimal proceeds) =>
        existing.AssetId == assetId && existing.DisposalDate == date && existing.Reason == reason && existing.ProceedsBase == proceeds;
    private static async Task<IDbContextTransaction?> BeginTenantMutationAsync(TenantDbContext db, Guid tenantId, CancellationToken ct) =>
        db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
    private static Task<bool> TenantExistsUnderLockAsync(TenantDbContext db, Guid tenantId, CancellationToken ct) => db.Database.IsRelational()
        ? db.Tenants.FromSqlInterpolated($"SELECT * FROM [dbo].[Tenants] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {tenantId}").AnyAsync(ct)
        : db.Tenants.AnyAsync(x => x.Id == tenantId, ct);
    private static bool ValidCode(string? value) => !string.IsNullOrWhiteSpace(value) && value.Length <= 40 && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.');
    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static bool ValidVukUsefulLifeProfile(FixedAssetCreateRequest request, DateOnly acquisitionDate)
    {
        var values = new object?[] { request.VukUsefulLifeCode, request.VukUsefulLifeDescription, request.VukUsefulLifeTableYear,
            request.VukUsefulLifeCommuniqueNumber, request.VukUsefulLifeMonths, request.VukNormalDepreciationRatePercent,
            request.VukTaxDepreciationStartDate };
        // Blank text counts as not given (stored as null by Clean): an all-blank profile is "no VUK profile", not a partial one.
        if (values.All(x => x is null || x is string text && string.IsNullOrWhiteSpace(text))) return true;
        return !string.IsNullOrWhiteSpace(request.VukUsefulLifeCode) && request.VukUsefulLifeCode.Length <= 40 &&
            !string.IsNullOrWhiteSpace(request.VukUsefulLifeDescription) && request.VukUsefulLifeDescription.Length <= 500 &&
            request.VukUsefulLifeTableYear is >= 2004 and <= 2100 && request.VukUsefulLifeCommuniqueNumber is > 0 and <= 999 &&
            request.VukUsefulLifeMonths is >= 1 and <= 1200 && request.VukNormalDepreciationRatePercent is > 0 and <= 100 &&
            request.VukTaxDepreciationStartDate is { } start && start >= acquisitionDate;
    }
    private static Guid TaxDepreciationSourceId(Guid assetId, DateOnly month)
    {
        var hash = SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{assetId:N}:{month:yyyy-MM}"));
        return new Guid(hash.AsSpan(0, 16));
    }
    private static Guid[] TaxDepreciationSourceIds(Guid assetId, DateOnly firstMonth, DateOnly lastMonth)
    {
        if (lastMonth < firstMonth) return [];
        var monthCount = (lastMonth.Year - firstMonth.Year) * 12 + lastMonth.Month - firstMonth.Month + 1;
        return Enumerable.Range(0, monthCount).Select(offset => TaxDepreciationSourceId(assetId, firstMonth.AddMonths(offset))).ToArray();
    }
    private static bool TryIdentity(ClaimsPrincipal user, out Guid tenantId, out Guid userId)
    {
        var hasTenant = Guid.TryParse(user.FindFirstValue("tenant_id"), out tenantId);
        var hasUser = Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub"), out userId);
        return hasTenant && hasUser;
    }
    private static bool TryRowVersion(string? value, out byte[] bytes)
    {
        try { bytes = string.IsNullOrWhiteSpace(value) ? [] : Convert.FromBase64String(value); return bytes.Length == 8; }
        catch (FormatException) { bytes = []; return false; }
    }
}

internal static class VukDepreciationLimitCatalog
{
    private const string SourceUrl = "https://cdn.gib.gov.tr/api/gibportal-file/file/getFileResources?objectKey=arsiv/yardim-kaynaklar/yararli-bilgiler/AmortismanAyirmadaAltSinir.pdf";
    private const string Advisory = "Bilgilendirme amaçlı VUK alt sınırıdır. Değerin altında olmak otomatik gider yazma kararı değildir; iktisadi ve teknik bütünlük ile diğer mevzuat koşulları ayrıca değerlendirilmelidir.";
    private static readonly IReadOnlyDictionary<int, VukDepreciationLimitView> Limits = new Dictionary<int, VukDepreciationLimitView>
    {
        [2012] = new(2012, 770m, 411, SourceUrl, Advisory),
        [2013] = new(2013, 800m, 422, SourceUrl, Advisory),
        [2014] = new(2014, 800m, 432, SourceUrl, Advisory),
        [2015] = new(2015, 880m, 442, SourceUrl, Advisory),
        [2016] = new(2016, 900m, 460, SourceUrl, Advisory),
        [2017] = new(2017, 900m, 476, SourceUrl, Advisory),
        [2018] = new(2018, 1_000m, 490, SourceUrl, Advisory),
        [2019] = new(2019, 1_200m, 504, SourceUrl, Advisory),
        [2020] = new(2020, 1_400m, 513, SourceUrl, Advisory),
        [2021] = new(2021, 1_500m, 522, SourceUrl, Advisory),
        [2022] = new(2022, 2_000m, 534, SourceUrl, Advisory),
        [2023] = new(2023, 4_400m, 544, SourceUrl, Advisory),
        [2024] = new(2024, 6_900m, 556, SourceUrl, Advisory),
        [2025] = new(2025, 9_900m, 577, SourceUrl, Advisory),
        [2026] = new(2026, 12_000m, 588, SourceUrl, Advisory)
    };

    public static VukDepreciationLimitView? Get(int taxYear) => Limits.GetValueOrDefault(taxYear);
}

internal sealed record VukDepreciationLimitView(int TaxYear, decimal LowerLimitTry, int CommuniqueNumber, string SourceUrl, string Advisory);

public sealed record FixedAssetCreateRequest(string? AssetCode, string? Name, string? Category, DateOnly AcquisitionDate,
    DateOnly InServiceDate, decimal AcquisitionCostBase, decimal ResidualValueBase, int UsefulLifeMonths,
    string? VukUsefulLifeCode = null, string? VukUsefulLifeDescription = null, int? VukUsefulLifeTableYear = null,
    int? VukUsefulLifeCommuniqueNumber = null, int? VukUsefulLifeMonths = null, decimal? VukNormalDepreciationRatePercent = null,
    DateOnly? VukTaxDepreciationStartDate = null,
    Guid? SupplierAccountId = null, string? SourceReference = null, Guid? PurchaseInvoiceId = null, Guid? CategoryId = null);
public sealed record FixedAssetView(Guid Id, string AssetCode, string Name, string? Category, DateOnly AcquisitionDate,
    DateOnly InServiceDate, decimal AcquisitionCostBase, decimal ResidualValueBase, int UsefulLifeMonths,
    decimal AccumulatedDepreciationBase, string Status, Guid? SupplierAccountId, string? SourceReference, Guid? PurchaseInvoiceId, string RowVersion,
    int? VukTaxYear = null, decimal? VukDepreciationLowerLimitTry = null, int? VukCommuniqueNumber = null, string? VukSourceUrl = null,
    string? VukUsefulLifeCode = null, string? VukUsefulLifeDescription = null, int? VukUsefulLifeTableYear = null,
    int? VukUsefulLifeCommuniqueNumber = null, int? VukUsefulLifeMonths = null, decimal? VukNormalDepreciationRatePercent = null,
    DateOnly? VukTaxDepreciationStartDate = null)
{
    // Computed from the constructor values, outside the positional constructor: every construction site (list, create,
    // AI tools) gets them, and the catalog declares them only on the duranVarlik.* operations.
    /// <summary>Net defter değeri: maliyet − birikmiş amortisman (kalıntı değer düşülmez; eski ekranla aynı).</summary>
    public decimal RemainingBookValueBase => AcquisitionCostBase - AccumulatedDepreciationBase;
    /// <summary>Aylık doğrusal amortisman: yuvarla2((maliyet − kalıntı) / ömür); matrah 0 ya da eksiyse 0.</summary>
    public decimal MonthlyDepreciationBase => FixedAssetEndpoints.MonthlyDepreciation(AcquisitionCostBase, ResidualValueBase, UsefulLifeMonths);
    /// <summary>İlerleme: min(ömür, yuvarla(birikmiş / aylık)); aylık tutar 0 ise 0.</summary>
    public int DepreciatedMonths => MonthlyDepreciationBase == 0 ? 0
        : (int)Math.Min(UsefulLifeMonths, decimal.Round(AccumulatedDepreciationBase / MonthlyDepreciationBase, 0, MidpointRounding.AwayFromZero));
}
public sealed record FixedAssetSummaryView(int Count, int ActiveCount, int DisposedCount, decimal AcquisitionCostBase,
    decimal AccumulatedDepreciationBase, decimal NetBookValueBase, decimal CurrentMonthDepreciationEstimateBase,
    decimal PendingDepreciationBase, int PendingDepreciationAssetCount, bool CurrentMonthPosted, string CurrentMonthLabel);
public sealed record FixedAssetPurchaseInvoiceOption(Guid Id, string Code, Guid SupplierId, DateOnly InvoiceDate, decimal GrandTotal, Guid? JournalEntryId)
{
    private static readonly System.Globalization.CultureInfo Turkish = System.Globalization.CultureInfo.GetCultureInfo("tr-TR");
    /// <summary>Seçici metni: "kod · tarih · genel toplam" (+ " · yevmiye kayıtlı"), eski edinim formundaki gibi.</summary>
    public string Label => $"{Code} · {InvoiceDate.ToString("dd.MM.yyyy", Turkish)} · {GrandTotal.ToString("N2", Turkish)}"
        + (JournalEntryId is null ? "" : " · yevmiye kayıtlı");
}
public sealed record FixedAssetAcquisitionPostingRequest(Guid OffsetAccountId);
public sealed record FixedAssetAcquisitionPostingView(Guid AssetId, string? PurchaseInvoiceCode, Guid? JournalEntryId, DateOnly? EntryDate,
    IReadOnlyList<FixedAssetAcquisitionJournalLineView> Lines);
public sealed record FixedAssetAcquisitionJournalLineView(Guid AccountId, string? AccountCode, string? AccountName, decimal Debit, decimal Credit);
public sealed record FixedAssetDepreciationRequest(DateOnly PeriodStart);
public sealed record FixedAssetDisposalRequest(DateOnly DisposalDate, string? Reason, decimal ProceedsBase, Guid IdempotencyKey);
public sealed record FixedAssetDisposalView(Guid Id, Guid AssetId, DateOnly DisposalDate, string Reason, decimal ProceedsBase,
    decimal PostedAccumulatedDepreciationBase, decimal ScheduleAccumulatedDepreciationBase, decimal BookValueBase,
    decimal GainLossBase, DateOnly? ScheduleThroughPeriod, DateTimeOffset DisposedAt, Guid DisposedByUserId, string AccountingTreatment,
    Guid? JournalEntryId = null);
public sealed record DepreciationScheduleLine(DateOnly PeriodStart, decimal AmountBase, bool IsPosted, Guid? JournalEntryId);
public sealed record AssetAssignmentCreateRequest(Guid EmployeeId, DateOnly AssignedDate, string? Location, string? Notes);
public sealed record AssetAssignmentReturnRequest(DateOnly ReturnedDate, string? RowVersion);
public sealed record AssetAssignmentView(Guid Id, Guid EmployeeId, string Employee, DateOnly AssignedDate,
    DateOnly? ReturnedDate, string? Location, string? Notes, string RowVersion);
