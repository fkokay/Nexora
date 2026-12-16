using System.Data;
using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using static AccountClosureBalances;

internal static class AccountClosureEndpoints
{
    private const int MaxLines = 100;
    private const decimal MaxAmount = 9999999999999999.99m;

    internal static void MapAccountClosures(this WebApplication app)
    {
        var group = app.MapGroup("/api/account-closures").RequireAuthorization();
        group.MapGet("/options", Options);
        group.MapPost("", Create);
        group.MapGet("/history", History);
        group.MapPost("/{id:guid}/void", Void);
    }

    private static async Task<IResult> Options(Guid customerId, string? currencyCode, HttpContext http,
        TenantDbContext db, PlatformDbContext platform, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!Scope(http, out var scope)) return Results.Forbid();
        if (customerId == Guid.Empty || !TryCurrency(currencyCode, out var currency)) return Results.BadRequest();
        if (!await CustomerAllowed(db, platform, scope, customerId, ct)) return Results.NotFound();
        var sources = new List<Movement>();
        var documents = new List<Document>();
        foreach (var pair in new[] { (Source: Receipt, Doc: Sale), (Source: Payment, Doc: Purchase), (Source: SupplierRefund, Doc: AccountClosureBalances.SupplierReturn), (Source: CustomerRefund, Doc: AccountClosureBalances.SalesReturn) })
        {
            var candidates = await Sources(db, scope.Tenant, customerId, currency, pair.Source)
                .Where(x => x.AvailableAmount > 0).OrderBy(x => x.Date).ThenBy(x => x.Id).Take(200).ToListAsync(ct);
            foreach (var row in candidates)
                if (await ReadAllowed(authorizer, scope, row.Kind, row.Id, customerId, ct)) sources.Add(row);
            var open = IsRefundDocument(pair.Doc)
                ? await RefundDocuments(db, scope.Tenant, customerId, currency, pair.Doc, null, BusinessDate.Today, ct)
                : await Documents(db, scope.Tenant, customerId, currency, pair.Doc, null)
                    .Where(x => x.OpenAmount > 0).OrderBy(x => x.Date).ThenBy(x => x.Id).Take(200).ToListAsync(ct);
            foreach (var row in open)
                if (row.OpenAmount > 0m && await ReadAllowed(authorizer, scope, row.Kind, row.Id, customerId, ct)) documents.Add(row);
        }
        return Results.Ok(new { sources, documents });
    }

    private static async Task<IResult> Create(WriteRequest request, HttpContext http,
        TenantDbContext db, PlatformDbContext platform, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!Scope(http, out var scope)) return Results.Forbid();
        var errors = Validate(request);
        if (errors.Count > 0) return Results.ValidationProblem(errors);
        TryCurrency(request.CurrencyCode, out var currency);
        var lines = request.Lines!;
        var target = TargetKind(request.SourceKind)!;
        var fingerprint = Fingerprint(request, currency);

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, scope.Tenant, ct)) return Results.NotFound();
        if (!await CustomerAllowed(db, platform, scope, request.CustomerId, ct)
            || !await ReadAllowed(authorizer, scope, request.SourceKind, request.SourceId, request.CustomerId, ct)) return Results.NotFound();

        var previous = await db.Set<AccountClosure>().AsNoTracking().Include(x => x.Lines)
            .SingleOrDefaultAsync(x => x.TenantId == scope.Tenant && x.RequestId == request.RequestId, ct);
        if (previous is not null)
        {
            if (previous.Fingerprint != fingerprint) return Conflict("Bu istek kimliği başka bir eşleştirmede kullanılmış.");
            foreach (var line in previous.Lines)
                if (!await ReadAllowed(authorizer, scope, line.DocumentKind, line.DocumentId, request.CustomerId, ct)) return Results.NotFound();
            return Results.Ok(View(previous));
        }

        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
                await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, scope.Tenant, request.ClosingDate, ct), "hesap kapatma") is { } closed) return closed;
        var source = await Sources(db, scope.Tenant, request.CustomerId, currency, request.SourceKind)
            .SingleOrDefaultAsync(x => x.Id == request.SourceId, ct);
        if (source is null) return Results.NotFound();
        if (request.ClosingDate < source.Date) return Conflict("Kapatma tarihi para hareketinin tarihinden önce olamaz.");
        if (lines.Sum(x => x.Amount) > source.AvailableAmount) return Conflict("Kapatılacak tutar para hareketinin kullanılabilir tutarını aşıyor.");
        var ids = lines.Select(x => x.DocumentId).ToArray();
        var targets = IsRefundDocument(target)
            ? (await RefundDocuments(db, scope.Tenant, request.CustomerId, currency, target, ids, request.ClosingDate, ct)).ToDictionary(x => x.Id)
            : await Documents(db, scope.Tenant, request.CustomerId, currency, target, ids).ToDictionaryAsync(x => x.Id, ct);
        foreach (var line in lines)
        {
            if (!targets.TryGetValue(line.DocumentId, out var doc)
                || !await ReadAllowed(authorizer, scope, target, doc.Id, request.CustomerId, ct)) return Results.NotFound();
            if (request.ClosingDate < doc.Date || line.Amount > doc.OpenAmount)
                return Conflict("Kapatma tarihi veya tutarı açık belgeyle uyuşmuyor. Listeyi yenileyin.");
        }

        if (IsRefundDocument(target) && lines.GroupBy(x => targets[x.DocumentId].InvoiceId).Any(group =>
                group.Sum(x => x.Amount) > targets[group.First().DocumentId].InvoiceRefundAvailable))
            return Conflict("Aynı faturaya bağlı iadelerin toplamı iade edilebilir tutarı aşıyor.");

        var closure = new AccountClosure
        {
            TenantId = scope.Tenant, RequestId = request.RequestId, CustomerId = request.CustomerId,
            SourceId = request.SourceId, SourceKind = request.SourceKind, ClosingDate = request.ClosingDate,
            CurrencyCode = currency, Fingerprint = fingerprint, CreatedByUserId = scope.User
        };
        foreach (var row in lines)
        {
            closure.Lines.Add(new AccountClosureLine { TenantId = scope.Tenant, DocumentKind = target,
                DocumentId = row.DocumentId, Amount = row.Amount });
        }
        db.Set<AccountClosure>().Add(closure);
        db.AuditEvents.Add(new AuditEvent { TenantId = scope.Tenant, UserId = scope.User, Action = "account-closure.created", Resource = closure.Id.ToString("D") });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.Json(View(closure), statusCode: StatusCodes.Status201Created);
    }

    private static IQueryable<Movement> Sources(TenantDbContext db, Guid tenant, Guid customer, string currency, string kind)
    {
        var closures = db.Set<AccountClosureLine>().Where(y => y.TenantId == tenant && y.Closure.VoidedDate == null && y.Closure.SourceKind == kind);
        var refund = kind is SupplierRefund or CustomerRefund;
        if (kind is Receipt or SupplierRefund)
            return db.CustomerCollections.AsNoTracking().Where(x => x.TenantId == tenant && x.CustomerId == customer
                && x.CurrencyCode == currency && x.Status == CustomerCollectionStatus.Posted && x.FinancialAccountId != null
                && EF.Property<bool>(x, "IsStandalone") && x.IsCounterpartyRefund == refund)
                .Select(x => new Movement
                {
                    Id = x.Id, Kind = kind, Code = x.Code, Date = x.CollectionDate, Amount = x.Amount, CurrencyCode = x.CurrencyCode,
                    AvailableAmount = x.Amount - (closures.Where(y => y.Closure.SourceId == x.Id).Sum(y => (decimal?)y.Amount) ?? 0m)
                });
        return db.SupplierPayments.AsNoTracking().Where(x => x.TenantId == tenant && x.SupplierId == customer && x.CurrencyCode == currency
            && x.Status == SupplierPaymentStatus.Posted && x.PurchaseInvoiceId == null && x.FinancialAccountId != null && x.IsCounterpartyRefund == refund)
            .Select(x => new Movement
            {
                Id = x.Id, Kind = kind, Code = x.Code, Date = x.PaymentDate, Amount = x.Amount, CurrencyCode = x.CurrencyCode,
                AvailableAmount = x.Amount - (closures.Where(y => y.Closure.SourceId == x.Id).Sum(y => (decimal?)y.Amount) ?? 0m)
            });
    }

    private static IQueryable<Document> Documents(TenantDbContext db, Guid tenant, Guid customer, string currency, string kind, Guid[]? ids)
    {
        if (kind == Sale)
        {
            var list = db.SalesInvoices.AsNoTracking().Where(x => x.TenantId == tenant && x.CustomerId == customer
                && x.CurrencyCode == currency && x.Status == SalesInvoiceStatus.Posted);
            if (ids != null) list = list.Where(x => ids.Contains(x.Id));
            var settlements = SalesSettlements(db, tenant);
            return list.Select(x => new Document
            {
                Id = x.Id, Kind = Sale, Code = x.Code, Date = x.InvoiceDate, Amount = x.GrandTotal, CurrencyCode = x.CurrencyCode,
                OpenAmount = x.GrandTotal - (settlements.Where(y => y.SalesInvoiceId == x.Id).Sum(y => (decimal?)y.Amount) ?? 0m)
                    - (db.SalesReturns.Where(y => y.TenantId == tenant && y.SalesInvoiceId == x.Id
                        && y.Status == SalesReturnStatus.Posted).Sum(y => (decimal?)y.GrandTotal) ?? 0m)
            });
        }
        var purchase = db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == tenant && x.SupplierId == customer
            && x.CurrencyCode == currency && x.Status == PurchaseInvoiceStatus.Posted);
        if (ids != null) purchase = purchase.Where(x => ids.Contains(x.Id));
        var payments = PurchaseSettlements(db, tenant);
        return purchase.Select(x => new Document
        {
            Id = x.Id, Kind = Purchase, Code = x.Code, Date = x.InvoiceDate, Amount = x.GrandTotal, CurrencyCode = x.CurrencyCode,
            OpenAmount = x.GrandTotal - (payments.Where(y => y.PurchaseInvoiceId == x.Id).Sum(y => (decimal?)y.Amount) ?? 0m)
                - (db.SupplierReturns.Where(y => y.TenantId == tenant && y.PurchaseInvoiceId == x.Id
                    && y.Status == SupplierReturnStatus.Posted).Sum(y => (decimal?)y.GrandTotal) ?? 0m)
        });
    }

    private static async Task<List<Document>> RefundDocuments(TenantDbContext db, Guid tenant, Guid customer, string currency,
        string kind, Guid[]? ids, DateOnly asOf, CancellationToken ct)
    {
        var caps = db.Set<AccountClosureLine>().AsNoTracking().Where(x => x.TenantId == tenant && x.DocumentKind == kind
            && (x.Closure.VoidedDate == null || x.Closure.VoidedDate > asOf));
        var purchases = db.SupplierReturns.AsNoTracking().Where(x => x.TenantId == tenant && x.SupplierId == customer
            && x.Status == SupplierReturnStatus.Posted && x.PurchaseInvoice.Status == PurchaseInvoiceStatus.Posted
            && x.PurchaseInvoice.TenantId == tenant && x.PurchaseInvoice.SupplierId == customer && x.PurchaseInvoice.CurrencyCode == currency);
        var sales = db.SalesReturns.AsNoTracking().Where(x => x.TenantId == tenant && x.CustomerId == customer
            && x.Status == SalesReturnStatus.Posted && x.SalesInvoice.Status == SalesInvoiceStatus.Posted
            && x.SalesInvoice.TenantId == tenant && x.SalesInvoice.CustomerId == customer && x.SalesInvoice.CurrencyCode == currency);
        var returns = kind == AccountClosureBalances.SupplierReturn
            ? purchases.Select(x => new ReturnItem { Id = x.Id, InvoiceId = x.PurchaseInvoiceId, PurchaseTotal = x.PurchaseInvoice.GrandTotal,
                Code = x.Code, Date = x.ReturnDate, Amount = x.GrandTotal })
            : sales.Select(x => new ReturnItem { Id = x.Id, InvoiceId = x.SalesInvoiceId, PurchaseTotal = x.SalesInvoice.GrandTotal,
                Code = x.Code, Date = x.ReturnDate, Amount = x.GrandTotal });
        var dated = returns.Where(x => x.Date <= asOf);
        var candidates = await (ids is null ? dated : dated.Where(x => ids.Contains(x.Id)))
            .OrderBy(x => x.Date).ThenBy(x => x.Id).Take(200).ToListAsync(ct);
        var targetInvoices = candidates.Select(x => x.InvoiceId).Distinct().ToArray();
        var siblings = await returns.Where(x => targetInvoices.Contains(x.InvoiceId)).ToListAsync(ct);
        var siblingIds = siblings.Select(x => x.Id).ToArray();
        var used = await caps.Where(x => siblingIds.Contains(x.DocumentId)).GroupBy(x => x.DocumentId)
            .Select(g => new { Id = g.Key, Amount = g.Sum(x => x.Amount) }).ToDictionaryAsync(x => x.Id, x => x.Amount, ct);
        var paid = kind == AccountClosureBalances.SupplierReturn
            ? await PurchaseSettlements(db, tenant, asOf).Where(x => x.SettlementDate <= asOf && targetInvoices.Contains(x.PurchaseInvoiceId))
                .GroupBy(x => x.PurchaseInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(x => x.Amount) }).ToDictionaryAsync(x => x.Id, x => x.Amount, ct)
            : await SalesSettlements(db, tenant, asOf).Where(x => x.SettlementDate <= asOf && targetInvoices.Contains(x.SalesInvoiceId))
                .GroupBy(x => x.SalesInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(x => x.Amount) }).ToDictionaryAsync(x => x.Id, x => x.Amount, ct);
        var invoiceRemaining = siblings.GroupBy(x => x.InvoiceId).ToDictionary(g => g.Key, g => Math.Max(0m,
            paid.GetValueOrDefault(g.Key) + g.Sum(x => (x.Date <= asOf ? x.Amount : 0m) - used.GetValueOrDefault(x.Id)) - g.First().PurchaseTotal));
        return candidates.Select(x => new Document { Id = x.Id, Code = x.Code, Date = x.Date, Amount = x.Amount, CurrencyCode = currency,
            Kind = kind, InvoiceId = x.InvoiceId, InvoiceRefundAvailable = invoiceRemaining.GetValueOrDefault(x.InvoiceId),
            OpenAmount = Math.Max(0m, Math.Min(x.Amount - used.GetValueOrDefault(x.Id), invoiceRemaining.GetValueOrDefault(x.InvoiceId))) }).ToList();
    }

    private sealed class ReturnItem
    {
        public Guid Id { get; init; }
        public Guid InvoiceId { get; init; }
        public decimal PurchaseTotal { get; init; }
        public string Code { get; init; } = "";
        public DateOnly Date { get; init; }
        public decimal Amount { get; init; }
    }

    private static async Task<IResult> History(Guid customerId, string? currencyCode, HttpContext http,
        TenantDbContext db, PlatformDbContext platform, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!Scope(http, out var scope)) return Results.Forbid();
        if (customerId == Guid.Empty || !TryCurrency(currencyCode, out var currency)) return Results.BadRequest();
        if (!await CustomerAllowed(db, platform, scope, customerId, ct)) return Results.NotFound();
        var closures = await db.Set<AccountClosure>().AsNoTracking().Include(x => x.Lines)
            .Where(x => x.TenantId == scope.Tenant && x.CustomerId == customerId && x.CurrencyCode == currency)
            .OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Id).Take(50).ToListAsync(ct);
        var allowed = new List<AccountClosure>();
        foreach (var x in closures)
            if (await ClosureAllowed(authorizer, scope, x, ct)) allowed.Add(x);
        var sourceIds = allowed.Select(x => x.SourceId).Distinct().ToArray();
        var lineIds = allowed.SelectMany(x => x.Lines.Select(y => y.DocumentId)).Distinct().ToArray();
        var labels = new Dictionary<(string Kind, Guid Id), string>();
        foreach (var x in await db.CustomerCollections.AsNoTracking().Where(x => x.TenantId == scope.Tenant
                && x.CustomerId == customerId && x.CurrencyCode == currency && sourceIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Code, x.IsCounterpartyRefund }).ToListAsync(ct))
            labels[(x.IsCounterpartyRefund ? SupplierRefund : Receipt, x.Id)] = x.Code;
        foreach (var x in await db.SupplierPayments.AsNoTracking().Where(x => x.TenantId == scope.Tenant
                && x.SupplierId == customerId && x.CurrencyCode == currency && sourceIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Code, x.IsCounterpartyRefund }).ToListAsync(ct))
            labels[(x.IsCounterpartyRefund ? CustomerRefund : Payment, x.Id)] = x.Code;
        foreach (var x in await db.SalesInvoices.AsNoTracking().Where(x => x.TenantId == scope.Tenant
                && x.CustomerId == customerId && x.CurrencyCode == currency && lineIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Code }).ToListAsync(ct))
            labels[(Sale, x.Id)] = x.Code;
        foreach (var x in await db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == scope.Tenant
                && x.SupplierId == customerId && x.CurrencyCode == currency && lineIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Code }).ToListAsync(ct))
            labels[(Purchase, x.Id)] = x.Code;
        foreach (var x in await db.SalesReturns.AsNoTracking().Where(x => x.TenantId == scope.Tenant
                && x.CustomerId == customerId && x.SalesInvoice.CurrencyCode == currency && lineIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Code }).ToListAsync(ct))
            labels[(AccountClosureBalances.SalesReturn, x.Id)] = x.Code;
        foreach (var x in await db.SupplierReturns.AsNoTracking().Where(x => x.TenantId == scope.Tenant
                && x.SupplierId == customerId && x.PurchaseInvoice.CurrencyCode == currency && lineIds.Contains(x.Id))
            .Select(x => new { x.Id, x.Code }).ToListAsync(ct))
            labels[(AccountClosureBalances.SupplierReturn, x.Id)] = x.Code;
        return Results.Ok(new { items = allowed.Select(x => View(x, labels)) });
    }

    private static async Task<IResult> Void(Guid id, HttpContext http, TenantDbContext db, PlatformDbContext platform,
        IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!Scope(http, out var scope)) return Results.Forbid();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, scope.Tenant, ct)) return Results.NotFound();
        var closure = await db.Set<AccountClosure>().Include(x => x.Lines)
            .SingleOrDefaultAsync(x => x.TenantId == scope.Tenant && x.Id == id, ct);
        if (closure is null || !await CustomerAllowed(db, platform, scope, closure.CustomerId, ct)
            || !await ClosureAllowed(authorizer, scope, closure, ct)) return Results.NotFound();
        if (closure.VoidedDate is not null) return Results.Ok(View(closure));
        var date = BusinessDate.Today;
        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, scope.Tenant, date, ct),
            "hesap kapatma iptali") is { } closed) return closed;
        var target = TargetKind(closure.SourceKind);
        var invoiceIds = closure.Lines.Select(x => x.DocumentId).ToArray();
        var activeRefunds = db.Set<AccountClosureLine>().Where(x => x.TenantId == scope.Tenant && x.Closure.VoidedDate == null);
        if (target == Sale && await activeRefunds.AnyAsync(x => x.DocumentKind == AccountClosureBalances.SalesReturn && db.SalesReturns.Any(r =>
                r.TenantId == scope.Tenant && r.Id == x.DocumentId && invoiceIds.Contains(r.SalesInvoiceId)), ct)
            || target == Purchase && await activeRefunds.AnyAsync(x => x.DocumentKind == AccountClosureBalances.SupplierReturn && db.SupplierReturns.Any(r =>
                r.TenantId == scope.Tenant && r.Id == x.DocumentId && invoiceIds.Contains(r.PurchaseInvoiceId)), ct))
            return Conflict("Bu eşleştirmeye bağlı iade kapatma kaydı var. Önce iade eşleştirmesini kaldırın.");
        closure.VoidedDate = date;
        closure.VoidedByUserId = scope.User;
        db.AuditEvents.Add(new AuditEvent { TenantId = scope.Tenant, UserId = scope.User, Action = "account-closure.voided", Resource = closure.Id.ToString("D") });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.Ok(View(closure));
    }

    private static async Task<bool> ClosureAllowed(IPlatformPermissionAuthorizer authorizer, UserScope scope, AccountClosure closure, CancellationToken ct)
    {
        if (!await ReadAllowed(authorizer, scope, closure.SourceKind, closure.SourceId, closure.CustomerId, ct)) return false;
        foreach (var line in closure.Lines)
            if (!await ReadAllowed(authorizer, scope, line.DocumentKind, line.DocumentId, closure.CustomerId, ct)) return false;
        return true;
    }

    private static async Task<bool> CustomerAllowed(TenantDbContext db, PlatformDbContext platform, UserScope scope, Guid customer, CancellationToken ct)
    {
        return await (await CustomerCollectionPermissionFilter.ApplyAsync(platform, scope.Tenant, scope.User, scope.Role,
            db.CustomerAccounts.AsNoTracking().Where(x => x.TenantId == scope.Tenant && x.Id == customer && x.IsActive), ct)).AnyAsync(ct);
    }

    private static Task<bool> ReadAllowed(IPlatformPermissionAuthorizer authorizer, UserScope scope, string kind, Guid id,
        Guid customer, CancellationToken ct)
    {
        var route = kind switch
        {
            Receipt or SupplierRefund => "/api/customer-collections",
            Payment or CustomerRefund => "/api/purchasing/payments",
            Sale => "/api/sales/invoices",
            Purchase => "/api/purchasing/invoices",
            AccountClosureBalances.SupplierReturn => "/api/purchasing/returns",
            AccountClosureBalances.SalesReturn => "/api/sales/returns",
            _ => ""
        };
        if (route.Length == 0 || !PlatformPermissionCatalog.TryResolve(route + "/" + id.ToString("D"), "GET",
            route + "/{id:guid}", new Dictionary<string, string?> { ["id"] = id.ToString("D") },
            scope.Tenant, scope.User, scope.Role, out var permission) || permission is null) return Task.FromResult(false);
        var attributes = new Dictionary<string, string>(permission.Attributes, StringComparer.OrdinalIgnoreCase)
        {
            ["resource.id"] = id.ToString("D"), ["resource.customerId"] = customer.ToString("D"),
            ["resource.supplierId"] = customer.ToString("D"), ["resource.status"] = "Posted"
        };
        return authorizer.IsAllowedAsync(scope.Tenant, scope.User, scope.Role, permission with { Attributes = attributes }, ct);
    }

    internal static Dictionary<string, string[]> Validate(WriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.CustomerId == Guid.Empty || request.SourceId == Guid.Empty || request.RequestId == Guid.Empty)
            errors["sourceId"] = ["Cari, hareket ve istek kimliği zorunludur."];
        if (TargetKind(request.SourceKind) is null) errors["sourceKind"] = ["Desteklenmeyen hareket türü."];
        if (!TryCurrency(request.CurrencyCode, out _)) errors["currencyCode"] = ["Geçerli bir döviz kodu seçin."];
        if (request.ClosingDate == default || request.ClosingDate > BusinessDate.Today)
            errors["closingDate"] = ["Kapatma tarihi boş veya gelecekte olamaz."];
        var pair = TargetKind(request.SourceKind);
        if (request.Lines is not { Count: > 0 and <= MaxLines } lines
            || lines.Any(x => x is null || x.DocumentKind != pair || x.DocumentId == Guid.Empty || x.Amount <= 0
                || x.Amount > MaxAmount || x.Amount != decimal.Round(x.Amount, 2))
            || lines.Select(x => x.DocumentId).Distinct().Count() != lines.Count)
            errors["lines"] = ["Birbirinden farklı açık belgeler ve en çok iki ondalıklı pozitif tutarlar girin."];
        return errors;
    }

    private static string? TargetKind(string? source) => source switch
    {
        Receipt => Sale, Payment => Purchase, SupplierRefund => AccountClosureBalances.SupplierReturn, CustomerRefund => AccountClosureBalances.SalesReturn, _ => null
    };
    private static bool IsRefundDocument(string kind) => kind is AccountClosureBalances.SupplierReturn or AccountClosureBalances.SalesReturn;

    private static bool TryCurrency(string? raw, out string currency)
    {
        currency = raw?.Trim().ToUpperInvariant() ?? "";
        return currency.Length == 3 && currency.All(x => x is >= 'A' and <= 'Z');
    }
    private static bool Scope(HttpContext http, out UserScope scope)
    {
        var role = http.User.FindFirstValue("role");
        if (Guid.TryParse(http.User.FindFirstValue("tenant_id"), out var tenant) && tenant != Guid.Empty
            && Guid.TryParse(http.User.FindFirstValue("sub"), out var user) && user != Guid.Empty && !string.IsNullOrEmpty(role))
        {
            scope = new(tenant, user, role);
            return true;
        }
        scope = default;
        return false;
    }

    private static string Fingerprint(WriteRequest request, string currency)
    {
        var header = $"{request.CustomerId:D}|{request.SourceKind}|{request.SourceId:D}|{currency}|{request.ClosingDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}";
        var lines = string.Join("|", request.Lines!.OrderBy(x => x.DocumentId).Select(x =>
            $"{x.DocumentKind}:{x.DocumentId:D}:{x.Amount.ToString("0.00", CultureInfo.InvariantCulture)}"));
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(header + "|" + lines)));
    }
    private static IResult Conflict(string message) => Results.Conflict(new { error = message });
    private static object View(AccountClosure x, Dictionary<(string Kind, Guid Id), string>? labels = null) => new
    {
        x.Id, x.RequestId, x.CustomerId, x.SourceKind, x.SourceId, x.CurrencyCode, x.ClosingDate, x.VoidedDate,
        sourceCode = labels?.GetValueOrDefault((x.SourceKind, x.SourceId)),
        amount = x.Lines.Sum(y => y.Amount),
        lines = x.Lines.OrderBy(y => y.DocumentId).Select(y => new { y.DocumentKind, y.DocumentId, y.Amount, documentCode = labels?.GetValueOrDefault((y.DocumentKind, y.DocumentId)) })
    };
    private readonly record struct UserScope(Guid Tenant, Guid User, string Role);
    internal sealed class Movement
    {
        public Guid Id { get; init; }
        public string Kind { get; init; } = "";
        public string Code { get; init; } = "";
        public DateOnly Date { get; init; }
        public decimal Amount { get; init; }
        public decimal AvailableAmount { get; init; }
        public string CurrencyCode { get; init; } = "";
    }

    internal sealed class Document
    {
        public Guid Id { get; init; }
        public string Kind { get; init; } = "";
        public string Code { get; init; } = "";
        public DateOnly Date { get; init; }
        public decimal Amount { get; init; }
        public decimal OpenAmount { get; init; }
        public Guid InvoiceId { get; init; }
        public decimal InvoiceRefundAvailable { get; init; }
        public string CurrencyCode { get; init; } = "";
    }
    internal record WriteLine(string DocumentKind, Guid DocumentId, decimal Amount);
    internal record WriteRequest(Guid RequestId, Guid CustomerId, string? CurrencyCode, DateOnly ClosingDate, string SourceKind, Guid SourceId, List<WriteLine>? Lines);
}
