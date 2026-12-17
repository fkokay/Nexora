using AIERP.Api;
using System.Data;
using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class StandaloneSupplierPaymentEndpoints
{
    internal const string Route = "/api/purchasing/payments/standalone";
    internal sealed class RequiresSupplierScope { }

    internal static void MapStandaloneSupplierPayment(this RouteGroupBuilder group)
    {
        group.MapPost("/standalone", CreateAsync).WithMetadata(new RequiresSupplierScope());
        group.MapGet("/{id:guid}", ReadAsync);
    }

    internal static async Task<IResult> ReadAsync(Guid id, HttpContext http, TenantDbContext db,
        IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!TryScope(http.User, out var tenantId, out _, out _)) return Results.Forbid();
        var row = await db.SupplierPayments.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id
            && x.PurchaseInvoiceId == null && !x.IsCounterpartyRefund, ct);
        if (row is null) return Results.NotFound();
        var supplier = await db.CustomerAccounts.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == row.SupplierId)
            .Select(x => x.Name).SingleOrDefaultAsync(ct);
        if (supplier is null) return Results.NotFound();

        var account = row.FinancialAccountId is { } accountId
            ? await db.FinancialAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == accountId, ct)
            : null;
        var canReadAccount = account is not null && await CanReadAccountAsync(http, authorizer, account, ct);
        var view = ToView(row, supplier, canReadAccount ? account!.Name : "");
        return Results.Ok(canReadAccount ? view : view with { FinancialAccountId = null });
    }

    internal static async Task<IResult> CreateAsync(StandaloneSupplierPaymentWriteRequest request, HttpContext http,
        TenantDbContext db, PlatformDbContext platformDb, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!TryScope(http.User, out var tenantId, out var userId, out _)) return Results.Forbid();
        if (Validate(request) is { Count: > 0 } errors) return Results.ValidationProblem(errors);
        var side = request.CounterpartySide?.Trim() ?? "Supplier";
        var isRefund = side == "Customer";
        var method = request.PaymentMethod!.Trim();
        var currency = request.CurrencyCode!.Trim().ToUpperInvariant();
        var reference = string.IsNullOrWhiteSpace(request.Reference) ? null : request.Reference.Trim();
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId, ct)) return Results.NotFound();
        var supplier = await db.CustomerAccounts
            .FromSqlInterpolated($"SELECT * FROM [dbo].[CustomerAccounts] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {request.SupplierId}")
            .SingleOrDefaultAsync(ct);
        if (supplier is null || !await CanActOnSupplierAsync(http, db, platformDb, authorizer, supplier, SupplierPaymentStatus.Posted, ct))
            return Results.NotFound();

        var existing = await db.SupplierPayments.AsNoTracking()
            .SingleOrDefaultAsync(row => row.TenantId == tenantId && row.RequestId == request.RequestId, ct);
        if (existing is not null && (existing.PurchaseInvoiceId is not null || existing.IsCounterpartyRefund != isRefund || existing.SupplierId != supplier.Id
            || existing.PaymentDate != request.PaymentDate || existing.Amount != request.Amount || existing.PaymentMethod != method
            || existing.CurrencyCode != currency || existing.FinancialAccountId != request.FinancialAccountId || existing.Reference != reference))
            return Results.Conflict(new { code = "supplier_payment_request_conflict", error = "Bu istek kimliği daha önce farklı bir ödeme için kullanılmış." });

        var account = await db.FinancialAccounts
            .FromSqlInterpolated($"SELECT * FROM [dbo].[FinancialAccounts] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {request.FinancialAccountId}")
            .SingleOrDefaultAsync(ct);
        if (account is null || !await CanReadAccountAsync(http, authorizer, account, ct)) return Results.NotFound();
        // Replays do not post again, including when the original has been voided.
        if (existing is not null) return Results.Ok(ToView(existing, supplier.Name, account.Name));

        if (request.PaymentDate > BusinessDate.Today)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["paymentDate"] = ["Gelecek tarihli ödeme kaydedilemez."] });
        if (!supplier.IsActive || (isRefund ? supplier.Type is not (CounterpartyType.Customer or CounterpartyType.Dealer or CounterpartyType.Both) : supplier.Type is not (CounterpartyType.Supplier or CounterpartyType.Both)) || supplier.CurrencyCode != currency)
            return Results.Conflict(new { error = "Cari hesap, seçilen cari tarafı ve ödeme döviziyle eşleşmeli ve aktif olmalıdır." });
        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
                await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, request.PaymentDate, ct), "serbest ödeme") is { } closed)
            return closed;
        if (!account.IsActive || account.Type != (method == "Cash" ? FinancialAccountType.Cash : FinancialAccountType.Bank) || account.CurrencyCode != currency)
            return Results.Conflict(new { error = "Kasa veya banka hesabı, ödeme yöntemi ve döviziyle eşleşmelidir." });

        // Match invoice-payment policy: cash cannot overdraw; bank balances may go negative.
        if (account.Type == FinancialAccountType.Cash)
        {
            var balance = await db.FinancialAccountTransactions.Where(x => x.TenantId == tenantId && x.FinancialAccountId == account.Id)
                .SumAsync(x => (decimal?)(x.Direction == FinancialDirection.Inflow ? x.Amount : -x.Amount), ct) ?? 0m;
            if (request.Amount > balance) return Results.Conflict(new { error = "Kasa bakiyesi ödemeyi karşılamıyor.", currentBalance = balance });
        }
        var date = request.PaymentDate;
        var code = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.SupplierPayment, null, date, ct);
        var journalCode = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.JournalEntry, null, date, ct);
        var payment = new SupplierPayment
        {
            TenantId = tenantId, SupplierId = supplier.Id, FinancialAccountId = account.Id, RequestId = request.RequestId,
            Code = code, PaymentDate = date, CurrencyCode = currency, Amount = request.Amount, PaymentMethod = method, Reference = reference, IsCounterpartyRefund = isRefund
        };
        var description = isRefund ? $"Müşteriye para iadesi {code}" : $"Serbest ödeme {code}";
        var journal = await InvoiceSettlementJournalPosting.CreateAsync(db, tenantId, isRefund ? "CustomerRefund" : "SupplierPayment", payment.Id,
            code, supplier.Name, date, currency, request.Amount, method, account.Id, userId, ct, journalCode);
        if (!journal.Succeeded) return Results.Conflict(new { error = journal.Error });

        db.SupplierPayments.Add(payment);
        db.CustomerLedgerEntries.Add(new CustomerLedgerEntry
        {
            TenantId = tenantId, CustomerId = supplier.Id, SupplierPayment = payment, EntryDate = date,
            Direction = CustomerLedgerDirection.Debit, Amount = request.Amount, CurrencyCode = currency, Description = description
        });
        db.FinancialAccountTransactions.Add(new FinancialAccountTransaction
        {
            TenantId = tenantId, FinancialAccountId = account.Id, SupplierPayment = payment, TransactionDate = date,
            Direction = FinancialDirection.Outflow, CashFlowCategory = CashFlowCategory.Operating, Amount = request.Amount,
            CurrencyCode = currency, Reference = reference, Description = description
        });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "supplier-payment.posted", Resource = code });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.Json(ToView(payment, supplier.Name, account.Name), statusCode: StatusCodes.Status201Created);
    }

    internal static Dictionary<string, string[]> Validate(StandaloneSupplierPaymentWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar deneme güvenliği için requestId zorunludur."];
        if (request.SupplierId == Guid.Empty) errors["supplierId"] = ["Tedarikçi seçilmelidir."];
        if (request.PaymentDate == default) errors["paymentDate"] = ["Ödeme tarihi zorunludur."];
        if (request.Amount <= 0m || request.Amount > 9999999999999999.99m || request.Amount != decimal.Round(request.Amount, 2))
            errors["amount"] = ["Ödeme tutarı pozitif olmalı ve en fazla iki ondalık basamak içermelidir."];
        if (request.PaymentMethod?.Trim() is not ("Cash" or "Bank transfer")) errors["paymentMethod"] = ["Serbest ödeme yalnız nakit veya havale ile kaydedilebilir."];
        if (request.FinancialAccountId == Guid.Empty) errors["financialAccountId"] = ["Kasa veya banka hesabı seçilmelidir."];
        if (request.CurrencyCode?.Trim().ToUpperInvariant() is not { Length: 3 } currency || currency.Any(c => c is < 'A' or > 'Z'))
            errors["currencyCode"] = ["Geçerli bir döviz kodu seçilmelidir."];
        if (request.CounterpartySide is not null && request.CounterpartySide.Trim() is not ("Customer" or "Supplier"))
            errors["counterpartySide"] = ["Geçerli bir cari tarafı seçin."];
        if (request.Reference?.Trim().Length > 100) errors["reference"] = ["Referans en fazla 100 karakter olabilir."];
        return errors;
    }

    internal static async Task<bool> CanActOnSupplierAsync(HttpContext http, TenantDbContext db, PlatformDbContext platformDb,
        IPlatformPermissionAuthorizer authorizer, CustomerAccount supplier, SupplierPaymentStatus status, CancellationToken ct)
    {
        if (!TryScope(http.User, out var tenantId, out var userId, out var role) || supplier.TenantId != tenantId) return false;
        var visible = await CustomerCollectionPermissionFilter.ApplyAsync(platformDb, tenantId, userId, role,
            db.CustomerAccounts.AsNoTracking().Where(row => row.TenantId == tenantId && row.Id == supplier.Id), ct);
        if (!await visible.AnyAsync(ct)) return false;
        var route = (http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? string.Empty;
        var values = http.Request.RouteValues.ToDictionary(p => p.Key, p => p.Value?.ToString(), StringComparer.OrdinalIgnoreCase);
        if (!PlatformPermissionCatalog.TryResolve(http.Request.Path.Value ?? string.Empty, http.Request.Method,
                route, values, tenantId, userId, role, out var resolved) || resolved is null
            || resolved.Permission.ResourceType != "erp.supplier-payments") return false;
        var attributes = new Dictionary<string, string>(resolved.Attributes, StringComparer.OrdinalIgnoreCase)
        {
            ["resource.customerId"] = supplier.Id.ToString("D"),
            ["resource.supplierId"] = supplier.Id.ToString("D"),
            ["resource.route.supplierId"] = supplier.Id.ToString("D"),
            ["resource.customerType"] = supplier.Type.ToString(),
            ["resource.customerActive"] = supplier.IsActive ? "true" : "false",
            ["resource.status"] = status.ToString(),
        };
        return await authorizer.IsAllowedAsync(tenantId, userId, role, resolved with { Attributes = attributes }, ct);
    }

    internal static async Task<bool> CanReadAccountAsync(HttpContext http, IPlatformPermissionAuthorizer authorizer,
        FinancialAccount account, CancellationToken ct)
    {
        if (!TryScope(http.User, out var tenantId, out var userId, out var role) || account.TenantId != tenantId) return false;
        var route = $"/api/finance/accounts/{account.Id:D}";
        if (!PlatformPermissionCatalog.TryResolve(route, "GET", "/api/finance/accounts/{id:guid}",
                new Dictionary<string, string?> { ["id"] = account.Id.ToString("D") }, tenantId, userId, role, out var resolved)
            || resolved?.Permission.Code != "erp.finance-accounts.read") return false;
        var attributes = new Dictionary<string, string>(resolved.Attributes, StringComparer.OrdinalIgnoreCase)
        {
            ["resource.id"] = account.Id.ToString("D"),
            ["resource.financialAccountId"] = account.Id.ToString("D"),
            ["resource.route.accountId"] = account.Id.ToString("D"),
            ["resource.accountType"] = account.Type.ToString(),
            ["resource.currencyCode"] = account.CurrencyCode,
            ["resource.status"] = account.IsActive ? "Active" : "Inactive",
        };
        return await authorizer.IsAllowedAsync(tenantId, userId, role, resolved with { Attributes = attributes }, ct);
    }

    private static bool TryScope(ClaimsPrincipal principal, out Guid tenantId, out Guid userId, out string role)
    {
        role = principal.FindFirstValue("role") ?? string.Empty;
        var hasTenant = Guid.TryParse(principal.FindFirstValue("tenant_id"), out tenantId);
        var hasUser = Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier) ?? principal.FindFirstValue("sub"), out userId);
        return hasTenant && hasUser && tenantId != Guid.Empty && userId != Guid.Empty && role.Length > 0;
    }

    private static StandaloneSupplierPaymentView ToView(SupplierPayment row, string supplierName, string accountName) =>
        new(row.Id, row.Code, row.SupplierId, supplierName, row.PaymentDate, row.Amount, row.CurrencyCode,
            row.PaymentMethod, row.Reference, row.Status, row.CreatedAt, row.FinancialAccountId, accountName, row.IsCounterpartyRefund ? "Customer" : "Supplier");
}
internal sealed record StandaloneSupplierPaymentWriteRequest(Guid RequestId, Guid SupplierId, DateOnly PaymentDate,
    decimal Amount, string? CurrencyCode, string? PaymentMethod, Guid FinancialAccountId, string? Reference = null, string? CounterpartySide = null);
internal sealed record StandaloneSupplierPaymentView(Guid Id, string Code, Guid SupplierId, string SupplierName, DateOnly PaymentDate,
    decimal Amount, string CurrencyCode, string PaymentMethod, string? Reference, SupplierPaymentStatus Status, DateTimeOffset CreatedAt,
    Guid? FinancialAccountId, string FinancialAccountName, string CounterpartySide);
