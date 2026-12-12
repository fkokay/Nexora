using System.Data;
using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using AIERP.Api;

internal static class ForeignTradeCostEndpoints
{
    internal static RouteGroupBuilder MapForeignTradeCostEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/cost-candidates", CandidatesAsync);
        group.MapGet("/cases/{id:guid}/costs", GetCostsAsync);
        group.MapPost("/cases/{id:guid}/cost-links", LinkAsync);
        group.MapPost("/cases/{id:guid}/cost-links/{costLineId:guid}/unlink", UnlinkAsync);
        group.MapPost("/cases/{id:guid}/cost-distributions", DistributeAsync);
        group.MapPost("/cases/{id:guid}/cost-distributions/{distributionId:guid}/reverse", ReverseAsync);
        return group;
    }

    private static Guid? UserId(ClaimsPrincipal user) => Guid.TryParse(user.FindFirstValue("sub") ?? user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
    private static bool Tenant(ClaimsPrincipal user, out Guid id) => Guid.TryParse(user.FindFirstValue("tenant_id"), out id);
    private static async Task<bool> Allowed(ClaimsPrincipal user, Guid tenantId, string code, IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        var userId = UserId(user); var role = user.FindFirstValue("role");
        if (userId is null || role is null) return false;
        var definition = PlatformPermissionCatalog.Definitions.Single(x => x.Code == code);
        return await auth.IsAllowedAsync(tenantId, userId.Value, role, new ResolvedPlatformPermission(definition,
            new Dictionary<string, string> { ["subject.userId"] = userId.Value.ToString("D"), ["subject.role"] = role,
                ["resource.type"] = definition.ResourceType, ["resource.tenantId"] = tenantId.ToString("D"), ["request.action"] = definition.Action }), ct);
    }

    private static async Task<IResult> CandidatesAsync(Guid? supplierId, string? q, ClaimsPrincipal user, TenantDbContext db,
        IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        if (!Tenant(user, out var tenantId) || !await Allowed(user, tenantId, "erp.foreign-trade.read", auth, ct)) return Results.Forbid();
        var query = from line in db.PurchaseInvoiceDraftLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.ExpenseAccountId.HasValue)
                    join invoice in db.PurchaseInvoiceDrafts.AsNoTracking() on new { line.TenantId, Id = line.PurchaseInvoiceDraftId } equals new { invoice.TenantId, invoice.Id }
                    join supplier in db.CustomerAccounts.AsNoTracking() on new { invoice.TenantId, Id = invoice.SupplierId } equals new { supplier.TenantId, supplier.Id }
                    join account in db.LedgerAccounts.AsNoTracking() on new { line.TenantId, Id = line.ExpenseAccountId!.Value } equals new { account.TenantId, account.Id }
                    where invoice.Status == PurchaseInvoiceDraftStatus.Posted
                        && !db.ForeignTradeCostLines.Any(link => link.TenantId == tenantId && link.PurchaseInvoiceDraftLineId == line.Id)
                    select new ForeignTradeCostCandidateView(line.Id, invoice.Id, invoice.InvoiceNumber, invoice.InvoiceDate, supplier.Id, supplier.Name,
                        line.LineNumber, line.Description, invoice.CurrencyCode, line.Subtotal - line.DiscountAmount, account.Name);
        if (supplierId.HasValue) query = query.Where(x => x.SupplierId == supplierId.Value);
        if (!string.IsNullOrWhiteSpace(q)) query = query.Where(x => x.InvoiceNumber.Contains(q) || x.SupplierName.Contains(q) || x.Description.Contains(q));
        return Results.Ok(await query.OrderByDescending(x => x.InvoiceDate).ThenBy(x => x.InvoiceNumber).ThenBy(x => x.LineNumber).Take(100).ToListAsync(ct));
    }

    private static async Task<IResult> GetCostsAsync(Guid id, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        if (!Tenant(user, out var tenantId) || !await Allowed(user, tenantId, "erp.foreign-trade.read", auth, ct)) return Results.Forbid();
        var tradeCase = await db.Set<ForeignTradeCase>().AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (tradeCase is null) return Results.NotFound();
        return Results.Ok(await BuildCostsAsync(db, tenantId, tradeCase, ct));
    }

    private static async Task<IResult> LinkAsync(Guid id, ForeignTradeCostLinkRequest request, ClaimsPrincipal user, TenantDbContext db,
        IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        if (!Tenant(user, out var tenantId) || !await Allowed(user, tenantId, "erp.foreign-trade.execute", auth, ct)) return Results.Forbid();
        if (request.Lines is null || request.Lines.Count == 0) return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["En az bir fatura satırı seçilmelidir."] });
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        var tradeCase = db.Database.IsSqlServer()
            ? await db.Set<ForeignTradeCase>().FromSqlInterpolated($"SELECT * FROM [dbo].[ForeignTradeCases] WITH (UPDLOCK, ROWLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(ct)
            : await db.Set<ForeignTradeCase>().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (tradeCase is null) return Results.NotFound();
        if (tradeCase.Direction != ForeignTradeDirection.Import || tradeCase.Status == ForeignTradeStatus.Cancelled) return Results.Conflict(new { error = "Masraf satırları yalnızca iptal edilmemiş ithalat dosyasına bağlanabilir." });
        if (request.Lines.Select(x => x.InvoiceLineId).Distinct().Count() != request.Lines.Count) return Results.Conflict(new { error = "Aynı fatura satırı istekte birden fazla kez seçilemez." });
        var ids = request.Lines.Select(x => x.InvoiceLineId).ToArray();
        var lines = await db.PurchaseInvoiceDraftLines.Where(x => x.TenantId == tenantId && ids.Contains(x.Id)).ToListAsync(ct);
        if (lines.Count != ids.Length) return Results.Conflict(new { error = "Seçilen fatura satırı bulunamadı." });
        var invoices = await db.PurchaseInvoiceDrafts.Where(x => x.TenantId == tenantId && lines.Select(l => l.PurchaseInvoiceDraftId).Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        var baseCurrency = await db.Tenants.Where(x => x.Id == tenantId).Select(x => x.BaseCurrencyCode).SingleAsync(ct);
        var toAdd = new List<ForeignTradeCostLine>();
        foreach (var requested in request.Lines)
        {
            var line = lines.Single(x => x.Id == requested.InvoiceLineId); var invoice = invoices[line.PurchaseInvoiceDraftId];
            if (!Enum.TryParse<ForeignTradeCostType>(requested.CostType, true, out var type) || !Enum.IsDefined(type)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["costType"] = ["Masraf türü geçersiz."] });
            if (invoice.Status != PurchaseInvoiceDraftStatus.Posted || line.ExpenseAccountId is null || invoice.SupplierId == Guid.Empty || line.Subtotal - line.DiscountAmount <= 0)
                return Results.Conflict(new { error = "Yalnızca kayıtlı faturanın pozitif tutarlı gider satırları bağlanabilir." });
            var other = await db.ForeignTradeCostLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.PurchaseInvoiceDraftLineId == line.Id)
                .Join(db.Set<ForeignTradeCase>().AsNoTracking(), x => new { x.TenantId, Id = x.ForeignTradeCaseId }, x => new { x.TenantId, x.Id }, (x, c) => c.ReferenceCode).FirstOrDefaultAsync(ct);
            if (other is not null) return Results.Conflict(new { error = $"Fatura satırı başka dosyaya bağlı: {other}." });
            var rate = invoice.ExchangeRate ?? (invoice.CurrencyCode == baseCurrency ? 1m : await db.TenantExchangeRates.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.CurrencyCode == invoice.CurrencyCode && x.RateDate <= invoice.InvoiceDate)
                .OrderByDescending(x => x.RateDate).ThenByDescending(x => x.Revision).Select(x => (decimal?)x.Rate).FirstOrDefaultAsync(ct) ?? 0m);
            if (rate <= 0 || (invoice.ExchangeRate is null && invoice.CurrencyCode != baseCurrency && invoice.PostedAt.HasValue
                && await db.TenantExchangeRates.AnyAsync(x => x.TenantId == tenantId && x.CurrencyCode == invoice.CurrencyCode && x.RateDate <= invoice.InvoiceDate && x.CreatedAt > invoice.PostedAt, ct)))
                return Results.Conflict(new { error = "Fatura kaydından sonra kur değişmiş; tutar doğrulanamıyor." });
            var amount = line.Subtotal - line.DiscountAmount;
            var amountBase = decimal.Round(amount * rate, 2, MidpointRounding.AwayFromZero);
            if (amountBase <= 0m) return Results.Conflict(new { error = "Masraf satırının baz para birimi tutarı sıfırdan büyük olmalıdır." });
            toAdd.Add(new ForeignTradeCostLine { TenantId = tenantId, ForeignTradeCaseId = id, PurchaseInvoiceDraftId = invoice.Id,
                PurchaseInvoiceDraftLineId = line.Id, SupplierId = invoice.SupplierId, CostType = type, CurrencyCode = invoice.CurrencyCode,
                AmountTransaction = amount, ExchangeRate = rate, AmountBase = amountBase,
                ExpenseAccountId = line.ExpenseAccountId.Value, LinkedAt = DateTimeOffset.UtcNow, LinkedByUserId = UserId(user) });
        }
        db.ForeignTradeCostLines.AddRange(toAdd);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = "foreign-trade-cost.linked", Resource = AuditResourceSanitizer.Sanitize($"{tradeCase.ReferenceCode}:satır={toAdd.Count}") });
        try { await db.SaveChangesAsync(ct); } catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 }) { return Results.Conflict(new { error = "Fatura satırı başka bir dosyaya bağlanmış." }); }
        if (tx is not null) await tx.CommitAsync(ct);
        return Results.Ok(await BuildCostsAsync(db, tenantId, tradeCase, ct));
    }

    private static async Task<IResult> UnlinkAsync(Guid id, Guid costLineId, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        if (!Tenant(user, out var tenantId) || !await Allowed(user, tenantId, "erp.foreign-trade.execute", auth, ct)) return Results.Forbid();
        var line = await db.ForeignTradeCostLines.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ForeignTradeCaseId == id && x.Id == costLineId, ct);
        if (line is null) return Results.NotFound();
        var assigned = await db.ForeignTradeCostDistributionItems.AnyAsync(x => x.TenantId == tenantId && x.CostLineId == line.Id
            && db.ForeignTradeCostDistributions.Any(d => d.TenantId == tenantId && d.Id == x.DistributionId && d.ReversalOfId == null
                && !db.ForeignTradeCostDistributions.Any(r => r.TenantId == tenantId && r.ReversalOfId == d.Id)), ct);
        if (assigned) return Results.Conflict(new { error = "Dağıtılmış masraf satırının bağı kaldırılamaz." });
        db.ForeignTradeCostLines.Remove(line);
        var tradeCase = await db.Set<ForeignTradeCase>().AsNoTracking().SingleAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = "foreign-trade-cost.unlinked", Resource = AuditResourceSanitizer.Sanitize($"{tradeCase.ReferenceCode}:{line.Id:D}") });
        await db.SaveChangesAsync(ct);
        return Results.Ok(await BuildCostsAsync(db, tenantId, tradeCase, ct));
    }

    private static async Task<IResult> DistributeAsync(Guid id, ForeignTradeCostDistributeRequest request, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        if (!Tenant(user, out var tenantId) || !await Allowed(user, tenantId, "erp.foreign-trade.execute", auth, ct)) return Results.Forbid();
        if (request.RequestId == Guid.Empty || !Enum.TryParse<ForeignTradeCostAllocationMethod>(request.AllocationMethod, true, out var method) || !Enum.IsDefined(method)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["allocationMethod"] = ["Dağıtım yöntemi geçersiz."] });
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId, ct)) return Results.NotFound();
        var tradeCase = db.Database.IsSqlServer() ? await db.Set<ForeignTradeCase>().FromSqlInterpolated($"SELECT * FROM [dbo].[ForeignTradeCases] WITH (UPDLOCK, ROWLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(ct) : await db.Set<ForeignTradeCase>().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (tradeCase is null) return Results.NotFound();
        if (tradeCase.Direction != ForeignTradeDirection.Import || tradeCase.Status == ForeignTradeStatus.Cancelled) return Results.Conflict(new { error = "Masraflar yalnızca iptal edilmemiş ithalat dosyasına dağıtılabilir." });
        var prior = await db.ForeignTradeCostDistributions.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ForeignTradeCaseId == id && x.RequestId == request.RequestId, ct);
        if (prior is not null) return Results.Ok(await BuildCostsAsync(db, tenantId, tradeCase, ct));
        if (!tradeCase.PurchaseReceiptId.HasValue) return Results.Conflict(new { error = "Önce stok belgesini bağlayın." });
        var receipt = await db.PurchaseReceipts.Include(x => x.Lines).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == tradeCase.PurchaseReceiptId && x.Status == PurchaseReceiptStatus.Posted, ct);
        if (receipt is null) return Results.Conflict(new { error = "Bağlı mal kabul kayıtlı değil." });
        var closedPeriod = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, request.EntryDate);
        if (closedPeriod is not null) return Results.Conflict(new { error = $"{closedPeriod.Value.FromDate:yyyy-MM-dd}–{closedPeriod.Value.ToDate:yyyy-MM-dd} dönemi kapalı; dağıtım bu tarihe kaydedilemez." });
        var costs = await db.ForeignTradeCostLines.Where(x => x.TenantId == tenantId && x.ForeignTradeCaseId == id).ToListAsync(ct);
        var activeDistributionIds = await db.ForeignTradeCostDistributions.Where(d => d.TenantId == tenantId && d.ForeignTradeCaseId == id && d.ReversalOfId == null && !db.ForeignTradeCostDistributions.Any(r => r.TenantId == tenantId && r.ReversalOfId == d.Id)).Select(d => d.Id).ToListAsync(ct);
        var already = await db.ForeignTradeCostDistributionItems.Where(x => x.TenantId == tenantId && activeDistributionIds.Contains(x.DistributionId)).Select(x => x.CostLineId).ToListAsync(ct);
        var pending = costs.Where(x => !already.Contains(x.Id)).ToList();
        if (pending.Count == 0) return Results.Conflict(new { error = "Dağıtılacak bekleyen masraf satırı bulunmuyor." });
        if (await db.PurchaseInvoiceDrafts.AnyAsync(x => x.TenantId == tenantId && pending.Select(c => c.PurchaseInvoiceDraftId).Contains(x.Id) && x.Status != PurchaseInvoiceDraftStatus.Posted, ct))
            return Results.Conflict(new { error = "Masraf satırlarının tüm faturaları kayıtlı olmalıdır." });
        var latestInvoiceDate = await db.PurchaseInvoiceDrafts.Where(x => x.TenantId == tenantId && pending.Select(c => c.PurchaseInvoiceDraftId).Contains(x.Id)).MaxAsync(x => (DateOnly?)x.InvoiceDate, ct);
        if (request.EntryDate > BusinessDate.Today || request.EntryDate < receipt.ReceiptDate || latestInvoiceDate.HasValue && request.EntryDate < latestInvoiceDate.Value) return Results.Conflict(new { error = "Dağıtım tarihi mal kabul ve fatura tarihlerinden önce veya bugünden ileri olamaz." });
        var allocated = new List<(PurchaseReceiptLine Line, InventoryTransaction Movement, decimal Amount)>();
        var total = pending.Sum(x => x.AmountBase); var remaining = total;
        var receiptLines = receipt.Lines.OrderBy(x => x.Id).ToList();
        var receiptLineIds = receiptLines.Select(x => x.Id).ToArray();
        var movements = await db.InventoryTransactions.Where(x => x.TenantId == tenantId && x.PurchaseReceiptLineId.HasValue && receiptLineIds.Contains(x.PurchaseReceiptLineId.Value)
            && x.Direction == InventoryDirection.Receipt && x.UnitCostBase != null && x.ReversalOfId == null
            && !db.InventoryTransactions.Any(reversal => reversal.TenantId == tenantId && reversal.ReversalOfId == x.Id)).ToListAsync(ct);
        if (movements.Count != receiptLines.Count) return Results.Conflict(new { error = "Mal kabul satırlarının değerlenmiş stok hareketleri bulunamadı." });
        var weights = receiptLines.Select(line => (Line: line, Movement: movements.Single(m => m.PurchaseReceiptLineId == line.Id), Weight: method switch { ForeignTradeCostAllocationMethod.Value => line.Quantity * movements.Single(m => m.PurchaseReceiptLineId == line.Id).UnitCostBase!.Value, ForeignTradeCostAllocationMethod.Quantity => line.Quantity, _ => 1m })).ToList();
        var weightTotal = weights.Sum(x => x.Weight);
        foreach (var (line, movement, weight) in weights)
        {
            var amount = line == weights[^1].Line ? remaining : decimal.Round(total * weight / weightTotal, 2, MidpointRounding.AwayFromZero); remaining -= amount;
            allocated.Add((line, movement, amount));
        }
        decimal capitalized = 0m, consumed = 0m;
        var adjustment = new InventoryCostAdjustment { TenantId = tenantId, Code = "", EntryDate = request.EntryDate, Kind = InventoryCostAdjustmentKind.LandedCost, PurchaseReceiptId = receipt.Id,
            Description = "", CreatedByUserId = UserId(user) };
        foreach (var (line, movement, amount) in allocated)
        {
            var split = await InventoryCostDifferenceAllocator.AllocateAsync(db, tenantId, movement, request.EntryDate, amount, ct);
            if (split.Error is not null) return Results.Conflict(new { error = $"Mal kabul satırı {line.OrderLineNumber}: {split.Error}" });
            consumed += split.ConsumedAmountBase; capitalized += split.RemainingAmountBase;
            foreach (var warehouse in split.RemainingByWarehouse) adjustment.Lines.Add(new InventoryCostAdjustmentLine { TenantId = tenantId, Adjustment = adjustment, PurchaseReceiptLineId = line.Id, WarehouseId = warehouse.WarehouseId, StockItemId = movement.StockItemId, QuantitySnapshot = warehouse.Quantity, UnitCostSnapshotBase = movement.UnitCostBase, AmountBase = warehouse.AmountBase });
        }
        var description = string.IsNullOrWhiteSpace(request.Description) ? "İthalat masraf dağıtımı" : request.Description.Trim();
        var code = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.ForeignTradeCostDistribution, null, request.EntryDate, ct);
        var distribution = new ForeignTradeCostDistribution { TenantId = tenantId, ForeignTradeCaseId = id, Code = code, RequestId = request.RequestId, EntryDate = request.EntryDate, AllocationMethod = method, TotalBase = total, CapitalizedBase = capitalized, ConsumedBase = consumed, Description = description, CreatedByUserId = UserId(user) };
        foreach (var cost in pending) distribution.Items.Add(new ForeignTradeCostDistributionItem { TenantId = tenantId, DistributionId = distribution.Id, CostLineId = cost.Id, AmountBase = cost.AmountBase });
        if (adjustment.Lines.Count > 0)
        {
            adjustment.Code = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.LandedCost, null, request.EntryDate, ct);
            adjustment.Description = $"{code} · {tradeCase.ReferenceCode}";
        }
        await StageDistributionAsync(db, distribution, adjustment.Lines.Count > 0 ? adjustment : null, ct);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = "foreign-trade-cost.distributed", Resource = AuditResourceSanitizer.Sanitize($"{tradeCase.ReferenceCode}:{code}") });
        await db.SaveChangesAsync(ct); if (tx is not null) await tx.CommitAsync(ct);
        return Results.Created($"/api/foreign-trade/cases/{id}/cost-distributions/{distribution.Id}", await BuildCostsAsync(db, tenantId, tradeCase, ct));
    }

    private static async Task<IResult> ReverseAsync(Guid id, Guid distributionId, ForeignTradeCostReverseRequest request, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        if (!Tenant(user, out var tenantId) || !await Allowed(user, tenantId, "erp.foreign-trade.execute", auth, ct)) return Results.Forbid();
        if (string.IsNullOrWhiteSpace(request.Reason)) return Results.ValidationProblem(new Dictionary<string, string[]> { ["reason"] = ["Ters kayıt gerekçesi zorunludur."] });
        await using var tx = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId, ct)) return Results.NotFound();
        var original = await db.ForeignTradeCostDistributions.Include(x => x.Items).SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ForeignTradeCaseId == id && x.Id == distributionId && x.ReversalOfId == null, ct);
        if (original is null) return Results.NotFound();
        if (await db.ForeignTradeCostDistributions.AnyAsync(x => x.TenantId == tenantId && x.ReversalOfId == original.Id, ct)) return Results.Conflict(new { error = "Bu dağıtım daha önce ters kayıtla iptal edilmiştir." });
        var today = BusinessDate.Today;
        var closedPeriod = await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, today);
        if (closedPeriod is not null) return Results.Conflict(new { error = $"{closedPeriod.Value.FromDate:yyyy-MM-dd}–{closedPeriod.Value.ToDate:yyyy-MM-dd} dönemi kapalı; ters kayıt yapılamaz." });
        var code = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.ForeignTradeCostDistributionReversal, null, today, ct);
        var reversal = new ForeignTradeCostDistribution { TenantId = tenantId, ForeignTradeCaseId = id, Code = code, RequestId = Guid.NewGuid(), EntryDate = today, AllocationMethod = original.AllocationMethod, TotalBase = -original.TotalBase, CapitalizedBase = -original.CapitalizedBase, ConsumedBase = -original.ConsumedBase, ReversalOfId = original.Id, Description = request.Reason.Trim(), CreatedByUserId = UserId(user) };
        foreach (var item in original.Items) reversal.Items.Add(new ForeignTradeCostDistributionItem { TenantId = tenantId, DistributionId = reversal.Id, CostLineId = item.CostLineId, AmountBase = -item.AmountBase });
        InventoryCostAdjustment? invReversal = null;
        if (original.InventoryCostAdjustmentId is { } adjustmentId)
        {
            var source = await db.InventoryCostAdjustments.Include(x => x.Lines).SingleAsync(x => x.TenantId == tenantId && x.Id == adjustmentId, ct);
            var reversalCode = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.LandedCostReversal, null, today, ct);
            invReversal = new InventoryCostAdjustment { TenantId = tenantId, Code = reversalCode, EntryDate = today, Kind = InventoryCostAdjustmentKind.Reversal, PurchaseReceiptId = source.PurchaseReceiptId, ReversalOfId = source.Id, Description = $"{code} · ters kayıt", CreatedByUserId = UserId(user) };
            foreach (var line in source.Lines) invReversal.Lines.Add(new InventoryCostAdjustmentLine { TenantId = tenantId, Adjustment = invReversal, PurchaseReceiptLineId = line.PurchaseReceiptLineId, WarehouseId = line.WarehouseId, StockItemId = line.StockItemId, QuantitySnapshot = line.QuantitySnapshot, UnitCostSnapshotBase = line.UnitCostSnapshotBase, AmountBase = -line.AmountBase });
        }
        await StageDistributionAsync(db, reversal, invReversal, ct);
        var tradeCase = await db.Set<ForeignTradeCase>().AsNoTracking().SingleAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = "foreign-trade-cost.reversed", Resource = AuditResourceSanitizer.Sanitize($"{tradeCase.ReferenceCode}:{code}:{request.Reason}") });
        await db.SaveChangesAsync(ct); if (tx is not null) await tx.CommitAsync(ct);
        return Results.Created($"/api/foreign-trade/cases/{id}/cost-distributions/{reversal.Id}", await BuildCostsAsync(db, tenantId, tradeCase, ct));
    }

    private static async Task StageDistributionAsync(TenantDbContext db, ForeignTradeCostDistribution distribution,
        InventoryCostAdjustment? adjustment, CancellationToken ct)
    {
        db.ForeignTradeCostDistributions.Add(distribution);
        if (adjustment is null) return;

        // Both composite foreign keys are optional. Inserting both populated creates
        // a cycle in EF's relational insert order. Stage the links inside the caller's
        // transaction; the final save also records the audit event before commit.
        await db.SaveChangesAsync(ct);
        adjustment.ForeignTradeCostDistributionId = distribution.Id;
        db.InventoryCostAdjustments.Add(adjustment);
        await db.SaveChangesAsync(ct);
        distribution.InventoryCostAdjustmentId = adjustment.Id;
    }

    private static async Task<ForeignTradeCostsView> BuildCostsAsync(TenantDbContext db, Guid tenantId, ForeignTradeCase tradeCase, CancellationToken ct)
    {
        var costs = await (from link in db.ForeignTradeCostLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.ForeignTradeCaseId == tradeCase.Id)
                           join invoice in db.PurchaseInvoiceDrafts.AsNoTracking() on new { link.TenantId, Id = link.PurchaseInvoiceDraftId } equals new { invoice.TenantId, invoice.Id }
                           join line in db.PurchaseInvoiceDraftLines.AsNoTracking() on new { link.TenantId, Id = link.PurchaseInvoiceDraftLineId } equals new { line.TenantId, line.Id }
                           join supplier in db.CustomerAccounts.AsNoTracking() on new { link.TenantId, Id = link.SupplierId } equals new { supplier.TenantId, supplier.Id }
                           select new { link, invoice, line, supplier }).ToListAsync(ct);
        var distributions = await db.ForeignTradeCostDistributions.AsNoTracking().Where(x => x.TenantId == tenantId && x.ForeignTradeCaseId == tradeCase.Id).OrderBy(x => x.EntryDate).ThenBy(x => x.Code).ToListAsync(ct);
        var reversed = distributions.Where(x => x.ReversalOfId.HasValue).Select(x => x.ReversalOfId!.Value).ToHashSet();
        var active = distributions.Where(x => !x.ReversalOfId.HasValue && !reversed.Contains(x.Id)).ToList();
        var activeIds = active.Select(x => x.Id).ToArray(); var items = await db.ForeignTradeCostDistributionItems.AsNoTracking().Where(x => x.TenantId == tenantId && activeIds.Contains(x.DistributionId)).ToListAsync(ct);
        var statusByLine = items.GroupBy(x => x.CostLineId).ToDictionary(x => x.Key, x => x.First().DistributionId);
        var lineViews = costs.Select(x => new ForeignTradeCostLineView(x.link.Id, x.link.CostType.ToString(), x.supplier.Id, x.supplier.Name, x.invoice.Id, x.invoice.InvoiceNumber, x.invoice.InvoiceDate, x.line.Description, x.link.CurrencyCode, x.link.AmountTransaction, x.link.ExchangeRate, x.link.AmountBase, statusByLine.ContainsKey(x.link.Id) ? "Distributed" : "Pending", statusByLine.GetValueOrDefault(x.link.Id))).ToList();
        var total = costs.Sum(x => x.link.AmountBase); var distributed = costs.Where(x => statusByLine.ContainsKey(x.link.Id)).Sum(x => x.link.AmountBase);
        var blocked = tradeCase.PurchaseReceiptId is null ? "Önce stok belgesini bağlayın." : null;
        return new ForeignTradeCostsView(lineViews, distributions.Select(x => new ForeignTradeCostDistributionView(x.Id, x.Code, x.EntryDate, x.AllocationMethod.ToString(), x.TotalBase, x.CapitalizedBase, x.ConsumedBase, x.ReversalOfId, reversed.Contains(x.Id), x.Description)).ToList(), total, distributed, total-distributed, blocked is null && total > distributed, blocked);
    }
}

public sealed record ForeignTradeCostLinkRequest(IReadOnlyList<ForeignTradeCostLinkItem> Lines);
public sealed record ForeignTradeCostLinkItem(Guid InvoiceLineId, string CostType);
public sealed record ForeignTradeCostCandidateView(Guid InvoiceLineId, Guid InvoiceId, string InvoiceNumber, DateOnly InvoiceDate, Guid SupplierId, string SupplierName, int LineNumber, string Description, string CurrencyCode, decimal AmountTransaction, string ExpenseAccountName);
public sealed record ForeignTradeCostLineView(Guid Id, string CostType, Guid SupplierId, string SupplierName, Guid InvoiceId, string InvoiceNumber, DateOnly InvoiceDate, string Description, string CurrencyCode, decimal AmountTransaction, decimal ExchangeRate, decimal AmountBase, string Status, Guid? DistributionId);
public sealed record ForeignTradeCostDistributionView(Guid Id, string Code, DateOnly EntryDate, string AllocationMethod, decimal TotalBase, decimal CapitalizedBase, decimal ConsumedBase, Guid? ReversalOfId, bool IsReversed, string Description);
public sealed record ForeignTradeCostsView(IReadOnlyList<ForeignTradeCostLineView> Lines, IReadOnlyList<ForeignTradeCostDistributionView> Distributions, decimal TotalBase, decimal DistributedBase, decimal PendingBase, bool CanDistribute, string? DistributeBlockedReason);
public sealed record ForeignTradeCostDistributeRequest(Guid RequestId, DateOnly EntryDate, string AllocationMethod, string? Description);
public sealed record ForeignTradeCostReverseRequest(string Reason);
