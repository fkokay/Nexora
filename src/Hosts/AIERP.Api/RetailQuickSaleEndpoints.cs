using System.Data;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

internal static class RetailQuickSaleEndpoints
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private const string Root = "/api/sales/quick-sale";
    private const string InvalidRegister = "Etkin bir Hızlı Satış mağazası, deposu, perakende müşterisi ve TRY kasası atanmalıdır.";
    internal delegate Task<IResult> InvoiceWriter(StandaloneSalesInvoiceWriteRequest request, ClaimsPrincipal user, TenantDbContext db,
        CancellationToken ct, RetailQuickSaleIntent? intent);
    internal delegate Task<IResult> CashWriter(Guid invoiceId, CustomerCollectionWriteRequest request, ClaimsPrincipal user, TenantDbContext db, RetailQuickSaleIntent? intent);

    public static void Map(WebApplication app, InvoiceWriter invoice, CashWriter cash)
    {
        var g = app.MapGroup(Root).WithTags("Retail quick sale").RequireAuthorization();
        g.MapGet("/register", Register);
        g.MapGet("/setup-options", SetupOptions);
        g.MapPut("/register", SaveRegister);
        g.MapGet("/items", Items);
        g.MapGet("/intents", List);
        g.MapGet("/intents/{id:guid}", Detail);
        g.MapPost("/intents", Prepare);
        g.MapPost("/intents/{id:guid}/invoice", (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) => PostInvoice(id, user, db, ct, invoice));
        g.MapPost("/intents/{id:guid}/cash", (Guid id, CashInput body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) => PostCash(id, body, user, db, ct, cash));
    }

    private static bool Identity(ClaimsPrincipal user, out Guid tenant, out Guid actor)
    {
        tenant = default; actor = default;
        return Guid.TryParse(user.FindFirstValue("tenant_id"), out tenant) && tenant != Guid.Empty
            && (Guid.TryParse(user.FindFirstValue("sub"), out actor) || Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out actor)) && actor != Guid.Empty;
    }

    private static bool Admin(ClaimsPrincipal user) => user.FindFirstValue("role") == "TenantAdmin";

    private static async Task<IResult> Register(ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var x = await Assigned(db, tenant, actor, ct);
        return Results.Ok(new { Register = x is null ? null : await RegisterView(db, x, ct), CanConfigure = Admin(user) });
    }

    private static async Task<IResult> SetupOptions(ClaimsPrincipal user, TenantDbContext db, PlatformDbContext platform, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out _) || !Admin(user)) return Results.Forbid();
        var warehouses = await db.Warehouses.AsNoTracking().Where(x => x.TenantId == tenant && x.IsActive && !x.IsQualityQuarantine)
            .OrderBy(x => x.Code).Select(x => new { x.Id, x.Code, x.Name }).Take(200).ToListAsync(ct);
        var customers = await db.CustomerAccounts.AsNoTracking().Where(x => x.TenantId == tenant && x.IsActive && x.CurrencyCode == "TRY" &&
            (x.Type == CounterpartyType.Customer || x.Type == CounterpartyType.Both || x.Type == CounterpartyType.Dealer))
            .OrderBy(x => x.Code).Select(x => new { x.Id, x.Code, x.Name }).Take(200).ToListAsync(ct);
        var cashAccounts = await db.FinancialAccounts.AsNoTracking().Where(x => x.TenantId == tenant && x.IsActive && x.Type == FinancialAccountType.Cash && x.CurrencyCode == "TRY")
            .OrderBy(x => x.Name).Select(x => new { x.Id, x.Name }).Take(200).ToListAsync(ct);
        var operators = await (from membership in platform.TenantMemberships.AsNoTracking()
            join userRecord in platform.Users.AsNoTracking() on membership.UserId equals userRecord.Id
            where membership.TenantId == tenant orderby userRecord.DisplayName
            select new { userRecord.Id, Name = userRecord.DisplayName }).Take(200).ToListAsync(ct);
        return Results.Ok(new { warehouses, customers, cashAccounts, operators });
    }


    private static async Task<IResult> SaveRegister(RegisterInput body, ClaimsPrincipal user, TenantDbContext db, PlatformDbContext platform, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor) || !Admin(user)) return Results.Forbid();
        if (!db.Database.IsSqlServer()) return Error("Hızlı Satış için SQL Server gereklidir.", 503);
        var op = body.OperatorId ?? actor;
        var name = body.StoreName?.Trim() ?? "";
        if (name.Length is < 1 or > 100 || name.Any(char.IsControl)) return Error("Mağaza adı 1–100 karakter olmalıdır.", 400);
        if (!await platform.TenantMemberships.AsNoTracking().AnyAsync(x => x.TenantId == tenant && x.UserId == op, ct)) return Results.NotFound();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenant, ct)) return Results.NotFound();
        if (!await RegisterValid(db, tenant, body.WarehouseId, body.CustomerId, body.CashAccountId, ct)) return Error(InvalidRegister, 400);
        var saved = await db.RetailQuickSaleRegisters.SingleOrDefaultAsync(x => x.TenantId == tenant && x.OperatorId == op, ct);
        if (saved is null)
        {
            saved = new RetailQuickSaleRegister { TenantId = tenant, OperatorId = op };
            db.RetailQuickSaleRegisters.Add(saved);
        }
        saved.StoreName = name; saved.WarehouseId = body.WarehouseId; saved.CustomerId = body.CustomerId;
        saved.CashAccountId = body.CashAccountId; saved.IsActive = body.IsActive; saved.AllowManualGrossPrice = body.AllowManualGrossPrice;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenant, UserId = actor, Action = "retail-quick-sale.register-updated", Resource = op.ToString("D") });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.Ok(await RegisterView(db, saved, ct));
    }

    private static Task<RetailQuickSaleRegister?> Assigned(TenantDbContext db, Guid tenant, Guid actor, CancellationToken ct) =>
        db.RetailQuickSaleRegisters.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenant && x.OperatorId == actor && x.IsActive, ct);

    private static async Task<bool> RegisterValid(TenantDbContext db, Guid tenant, Guid warehouse, Guid customer, Guid cash, CancellationToken ct) =>
        await db.Tenants.AsNoTracking().AnyAsync(x => x.Id == tenant && x.BaseCurrencyCode == "TRY", ct)
        && await db.Warehouses.AsNoTracking().AnyAsync(x => x.TenantId == tenant && x.Id == warehouse && x.IsActive && !x.IsQualityQuarantine, ct)
        && await db.CustomerAccounts.AsNoTracking().AnyAsync(x => x.TenantId == tenant && x.Id == customer && x.CurrencyCode == "TRY" && x.IsActive &&
            (x.Type == CounterpartyType.Customer || x.Type == CounterpartyType.Both || x.Type == CounterpartyType.Dealer), ct)
        && await db.FinancialAccounts.AsNoTracking().AnyAsync(x => x.TenantId == tenant && x.Id == cash && x.IsActive && x.Type == FinancialAccountType.Cash && x.CurrencyCode == "TRY", ct);

    internal static async Task<bool> IsAllowedToPostAsync(TenantDbContext db, RetailQuickSaleIntent intent, CancellationToken ct)
    {
        var assigned = await Assigned(db, intent.TenantId, intent.OperatorId, ct);
        return assigned is not null && assigned.WarehouseId == intent.WarehouseId && assigned.CustomerId == intent.CustomerId
            && assigned.CashAccountId == intent.CashAccountId && (assigned.AllowManualGrossPrice || !Lines(intent).Any(x => x.Manual)) && await RegisterValid(db, intent.TenantId, intent.WarehouseId, intent.CustomerId, intent.CashAccountId, ct);
    }

    private static async Task<object> RegisterView(TenantDbContext db, RetailQuickSaleRegister x, CancellationToken ct)
    {
        var warehouseName = await db.Warehouses.Where(w => w.TenantId == x.TenantId && w.Id == x.WarehouseId).Select(w => w.Name).SingleOrDefaultAsync(ct);
        var customerName = await db.CustomerAccounts.Where(c => c.TenantId == x.TenantId && c.Id == x.CustomerId).Select(c => c.Name).SingleOrDefaultAsync(ct);
        var cashName = await db.FinancialAccounts.Where(a => a.TenantId == x.TenantId && a.Id == x.CashAccountId).Select(a => a.Name).SingleOrDefaultAsync(ct);
        return new { x.StoreName, x.WarehouseId, WarehouseName = warehouseName, x.CustomerId, CustomerName = customerName,
            x.CashAccountId, CashName = cashName, Currency = "TRY", x.AllowManualGrossPrice, x.IsActive };
    }

    private static IQueryable<StockItem> Eligible(TenantDbContext db, Guid tenant) =>
        db.StockItems.AsNoTracking().Where(x => x.TenantId == tenant && x.IsActive && x.ItemKind == StockItemKind.Goods &&
            x.TrackingMode == InventoryTrackingMode.None && !x.IsVariantParent && x.PriceCurrencyCode == "TRY" &&
            x.ExciseTaxPercent == 0 && x.CommunicationTaxPercent == 0 && x.WithholdingTaxPercent == 0 && x.StampTaxPercent == 0);

    private static decimal? Gross(StockItem item) => item.SalesListPrice is { } price && price >= 0
        ? decimal.Round(price * (1 + item.SalesVatPercent / 100m), 2, MidpointRounding.AwayFromZero) : null;

    internal static Task<int> EligibleItemCountAsync(TenantDbContext db, Guid tenant, Guid[] ids, CancellationToken ct) =>
        Eligible(db, tenant).CountAsync(x => ids.Contains(x.Id), ct);

    private static async Task<IResult> Items(string? q, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var assigned = await Assigned(db, tenant, actor, ct);
        if (assigned is null || !await RegisterValid(db, tenant, assigned.WarehouseId, assigned.CustomerId, assigned.CashAccountId, ct))
            return Error(InvalidRegister, 403);
        var text = q?.Trim() ?? "";
        if (text.Length < 1 || text.Length > 100 || text.Any(char.IsControl)) return Results.Ok(Array.Empty<object>());
        var items = await Eligible(db, tenant).Where(x => x.Code.Contains(text) || x.Barcode == text || x.Name.Contains(text))
            .OrderByDescending(x => x.Barcode == text || x.Code == text).ThenBy(x => x.Code).Take(15).ToListAsync(ct);
        var balances = await StockAvailability.ForWarehouseAsync(db, tenant, assigned.WarehouseId, items.Select(x => x.Id).ToArray(), ct);
        return Results.Ok(items.Select(x => new
        {
            x.Id, x.Code, x.Name, x.Barcode, x.UnitCode, VatPercent = x.SalesVatPercent, GrossPrice = Gross(x),
            AvailableQuantity = Math.Max(0m, balances.GetValueOrDefault(x.Id).Available)
        }));
    }

    private static async Task<IResult> List(ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var intents = await db.RetailQuickSaleIntents.AsNoTracking().Where(x => x.TenantId == tenant && x.OperatorId == actor)
            .OrderByDescending(x => x.CreatedAt).Take(15).ToListAsync(ct);
        var results = new List<object>();
        foreach (var entry in intents) results.Add(await View(db, entry, ct));
        return Results.Ok(results);
    }

    private static async Task<IResult> Detail(Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var item = await Intent(db, tenant, actor, id, ct);
        return item is null ? Results.NotFound() : Results.Ok(await View(db, item, ct));
    }

    private static async Task<IResult> Prepare(BasketInput body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        if (!db.Database.IsSqlServer()) return Error("Hızlı Satış için SQL Server gereklidir.", 503);
        if (body.Id == Guid.Empty || body.Lines is null || body.Lines.Count is < 1 or > 50 ||
            body.Lines.Any(x => x is null || x.StockItemId == Guid.Empty || x.Quantity <= 0 || x.Quantity > 99999 || x.Quantity != decimal.Round(x.Quantity, 4)
                || x.GrossPrice is { } p && (p < 0 || p > 9999999m || p != decimal.Round(p, 2))) ||
            body.Lines.Select(x => x.StockItemId).Distinct().Count() != body.Lines.Count) return Error("Sepet satırlarını, fiyatı ve miktarları kontrol edin.", 400);
        var fingerprint = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(body.Lines, Json)));
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenant, ct)) return Results.NotFound();
        var previous = await Intent(db, tenant, actor, body.Id, ct);
        if (previous is not null)
            return previous.RequestFingerprint == fingerprint ? Results.Ok(await View(db, previous, ct)) : Error("Bu satış anahtarı farklı bir sepetle kullanılmış.");
        if (await db.RetailQuickSaleIntents.AnyAsync(x => x.TenantId == tenant && x.Id == body.Id, ct)) return Results.NotFound();
        var assigned = await Assigned(db, tenant, actor, ct);
        if (assigned is null || !await RegisterValid(db, tenant, assigned.WarehouseId, assigned.CustomerId, assigned.CashAccountId, ct)) return Error(InvalidRegister);
        var ids = body.Lines.Select(x => x.StockItemId).ToArray();
        var items = await Eligible(db, tenant).Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        if (items.Count != ids.Length) return Error("Hızlı Satış yalnızca etkin, TRY fiyatlı ve lot/seri takibi olmayan standart ürünleri kabul eder.", 400);
        var available = await StockAvailability.ForWarehouseAsync(db, tenant, assigned.WarehouseId, ids, ct);
        var result = new List<FrozenLine>();
        foreach (var row in body.Lines)
        {
            var item = items[row.StockItemId];
            var manual = row.GrossPrice.HasValue;
            if (manual && !assigned.AllowManualGrossPrice) return Results.Forbid();
            var price = row.GrossPrice ?? Gross(item);
            if (price is null or < 0 or > 9999999m) return Error($"{item.Code}: geçerli TRY satış fiyatı bulunamadı.", 400);
            if (row.ExpectedGrossPrice != price || row.ExpectedVat != item.SalesVatPercent) return Error($"{item.Code}: fiyat veya KDV değişti. Ürünü yeniden seçin.");
            var sellable = Math.Max(0m, available.GetValueOrDefault(item.Id).Available);
            if (row.Quantity > sellable)
                return Results.Conflict(new { code = "retail_stock_unavailable", error = $"{item.Code}: mağaza deposunda satılabilir stok yetersiz.",
                    stockItemId = item.Id, availableQuantity = sellable, requestedQuantity = row.Quantity });
            var previewLine = new SalesQuoteLineWriteRequest(item.Id, row.Quantity, price.Value, VatPercent: item.SalesVatPercent, IsVatIncluded: true);
            var amounts = SalesQuoteValidation.Calculate(previewLine);
            result.Add(new FrozenLine(item.Id, item.Code, item.Name, item.UnitCode, row.Quantity, price.Value, item.SalesVatPercent, manual,
                amounts.LineSubtotal, amounts.TaxAmount, amounts.LineTotal));
        }
        var intent = new RetailQuickSaleIntent { TenantId = tenant, Id = body.Id, OperatorId = actor, CustomerId = assigned.CustomerId,
            WarehouseId = assigned.WarehouseId, CashAccountId = assigned.CashAccountId, InvoiceDate = Today(), RequestFingerprint = fingerprint,
            LinesJson = JsonSerializer.Serialize(result, Json) };
        db.RetailQuickSaleIntents.Add(intent);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.Ok(await View(db, intent, ct));
    }

    private static async Task<IResult> PostInvoice(Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct, InvoiceWriter writer)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var intent = await Intent(db, tenant, actor, id, ct);
        if (intent is null) return Results.NotFound();
        var lineItems = Lines(intent).Select(x => new SalesQuoteLineWriteRequest(x.StockItemId, x.Quantity, x.GrossPrice,
            VatPercent: x.VatPercent, UnitCode: x.UnitCode, WarehouseId: intent.WarehouseId, CurrencyCode: "TRY", IsVatIncluded: true)).ToArray();
        return await writer(new StandaloneSalesInvoiceWriteRequest(intent.Id, intent.CustomerId, intent.WarehouseId, intent.InvoiceDate,
            lineItems, InvoiceType: SalesInvoiceType.Retail), user, db, ct, intent);
    }

    private static async Task<IResult> PostCash(Guid id, CashInput body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct, CashWriter writer)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        if (!db.Database.IsSqlServer()) return Error("Hızlı Satış için SQL Server gereklidir.", 503);
        if (body.RequestId == Guid.Empty || body.Amount <= 0 || body.Amount != decimal.Round(body.Amount, 2) || body.Amount > 9999999999999999.99m)
            return Error("Geçerli bir nakit tahsilat tutarı girin.", 400);
        Guid invoiceId;
        CustomerCollectionWriteRequest request;
        RetailQuickSaleIntent current;
        await using (var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct))
        {
            if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenant, ct)) return Results.NotFound();
            var intent = await db.RetailQuickSaleIntents.SingleOrDefaultAsync(x => x.TenantId == tenant && x.Id == id && x.OperatorId == actor, ct);
            if (intent is null) return Results.NotFound();
            var invoice = await Invoice(db, intent, ct);
            if (invoice is null || invoice.Status != SalesInvoiceStatus.Posted) return Error("Önce geçerli satış faturası oluşturulmalıdır.");
            invoiceId = invoice.Id;
            current = intent;
            if (intent.CashRequestId is { } previous)
            {
                if (previous != body.RequestId || intent.CashAmount != body.Amount)
                    return Error("Bu satış için farklı bir nakit tahsilat isteği zaten hazırlanmış.");
            }
            else
            {
                if (!await IsAllowedToPostAsync(db, intent, ct)) return Error(InvalidRegister);
                if (body.Amount > await Remaining(db, invoice, ct)) return Error("Nakit tutarı fatura bakiyesini aşamaz.");
                if (await db.RetailQuickSaleIntents.AnyAsync(x => x.TenantId == tenant && x.CashRequestId == body.RequestId, ct)
                    || await db.CustomerCollections.AnyAsync(x => x.TenantId == tenant && x.RequestId == body.RequestId, ct))
                    return Error("Nakit istek anahtarı başka bir işlemde kullanılmış.");
                intent.CashRequestId = body.RequestId; intent.CashAmount = body.Amount; intent.CashDate = Today();
                await db.SaveChangesAsync(ct);
            }
            request = new CustomerCollectionWriteRequest(intent.CashRequestId!.Value, intent.CashDate!.Value, intent.CashAmount!.Value,
                "Cash", FinancialAccountId: intent.CashAccountId);
            await tx.CommitAsync(ct);
        }
        return await writer(invoiceId, request, user, db, current);
    }

    private static Task<RetailQuickSaleIntent?> Intent(TenantDbContext db, Guid tenant, Guid actor, Guid id, CancellationToken ct) =>
        db.RetailQuickSaleIntents.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenant && x.OperatorId == actor && x.Id == id, ct);
    internal static bool MatchesTotals(RetailQuickSaleIntent x, SalesQuoteTotals totals)
    {
        var rows = Lines(x);
        return rows.Sum(r => r.Net) == totals.Subtotal && rows.Sum(r => r.Tax) == totals.TaxTotal && rows.Sum(r => r.Total) == totals.GrandTotal;
    }

    private static IReadOnlyList<FrozenLine> Lines(RetailQuickSaleIntent x) => JsonSerializer.Deserialize<FrozenLine[]>(x.LinesJson, Json) ?? [];

    private static async Task<SalesInvoice?> Invoice(TenantDbContext db, RetailQuickSaleIntent intent, CancellationToken ct)
    {
        var activities = await db.TenantDocumentActivities.AsNoTracking().Where(x => x.TenantId == intent.TenantId && x.DocumentType == DocumentActivityLog.SalesInvoice
            && x.Transition == "kes" && x.RequestId == intent.Id).Select(x => x.DocumentId).Take(2).ToListAsync(ct);
        return activities.Count != 1 ? null : await db.SalesInvoices.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == intent.TenantId
            && x.Id == activities[0] && x.CustomerId == intent.CustomerId && x.InvoiceType == SalesInvoiceType.Retail && x.CurrencyCode == "TRY", ct);
    }

    private static async Task<decimal> Remaining(TenantDbContext db, SalesInvoice invoice, CancellationToken ct)
    {
        var paid = await db.CustomerCollectionAllocations.AsNoTracking().Where(x => x.TenantId == invoice.TenantId && x.SalesInvoiceId == invoice.Id
            && x.CustomerCollection.Status == CustomerCollectionStatus.Posted).SumAsync(x => (decimal?)x.Amount, ct) ?? 0m;
        var returned = await db.SalesReturns.AsNoTracking().Where(x => x.TenantId == invoice.TenantId && x.SalesInvoiceId == invoice.Id
            && x.Status == SalesReturnStatus.Posted).SumAsync(x => (decimal?)x.GrandTotal, ct) ?? 0m;
        return Math.Max(0, invoice.GrandTotal - paid - returned);
    }

    private static async Task<object> View(TenantDbContext db, RetailQuickSaleIntent intent, CancellationToken ct)
    {
        var invoice = await Invoice(db, intent, ct);
        var cash = intent.CashRequestId is { } id && invoice is not null ? await db.CustomerCollections.AsNoTracking()
            .Where(x => x.TenantId == intent.TenantId && x.RequestId == id && x.FinancialAccountId == intent.CashAccountId
                && x.Allocations.Any(a => a.SalesInvoiceId == invoice.Id))
            .Select(x => new { x.Code, x.Amount, Status = x.Status.ToString() }).SingleOrDefaultAsync(ct) : null;
        return new { intent.Id, intent.InvoiceDate, intent.CreatedAt, Lines = Lines(intent),
            Invoice = invoice is null ? null : new { invoice.Id, invoice.Code, invoice.GrandTotal,
                Status = invoice.Status.ToString(), Outstanding = await Remaining(db, invoice, ct) },
            CashRequest = intent.CashRequestId is null ? null : new { RequestId = intent.CashRequestId, Amount = intent.CashAmount }, Cash = cash };
    }

    private static DateOnly Today() => TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
    private static IResult Error(string error, int status = 409) => Results.Json(new { error }, statusCode: status);
    private sealed record RegisterInput(string StoreName, Guid WarehouseId, Guid CustomerId, Guid CashAccountId,
        bool AllowManualGrossPrice, Guid? OperatorId = null, bool IsActive = true);
    private sealed record BasketLine(Guid StockItemId, decimal Quantity, decimal? GrossPrice, decimal ExpectedGrossPrice, decimal ExpectedVat);
    private sealed record BasketInput(Guid Id, IReadOnlyList<BasketLine>? Lines);
    private sealed record CashInput(Guid RequestId, decimal Amount);
    private sealed record FrozenLine(Guid StockItemId, string Code, string Name, string UnitCode, decimal Quantity,
        decimal GrossPrice, decimal VatPercent, bool Manual, decimal Net, decimal Tax, decimal Total);
}
