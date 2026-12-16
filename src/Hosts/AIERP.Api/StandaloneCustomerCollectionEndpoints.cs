
using AIERP.Api;
using System.Data;
using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class StandaloneCustomerCollectionEndpoints
{
    internal const string Route = "/api/customer-collections/standalone";
    // This metadata is only used for initial admission. The handler verifies the exact customer before any write.
    internal sealed class RequiresCustomerScope { }

    internal static void MapStandaloneCustomerCollection(this RouteGroupBuilder group) =>
        group.MapPost("/standalone", CreateAsync).WithMetadata(new RequiresCustomerScope());

    private static async Task<IResult> CreateAsync(StandaloneCustomerCollectionWriteRequest request, HttpContext http,
        TenantDbContext db, PlatformDbContext platformDb, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        var principal = http.User;
        if (!TryScope(principal, out var tenantId, out var userId, out var role)) return Results.Forbid();
        var side = request.CounterpartySide?.Trim() ?? "Customer";
        var isRefund = side == "Supplier";
        var method = request.PaymentMethod?.Trim();
        var currency = request.CurrencyCode?.Trim().ToUpperInvariant();
        var reference = string.IsNullOrWhiteSpace(request.Reference) ? null : request.Reference.Trim();
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar deneme güvenliği için requestId zorunludur."];
        if (request.CustomerId == Guid.Empty) errors["customerId"] = ["Cari hesap seçilmelidir."];
        if (request.CollectionDate == default) errors["collectionDate"] = ["Tahsilat tarihi zorunludur."];
        if (request.Amount <= 0m || request.Amount > 9999999999999999.99m || request.Amount != decimal.Round(request.Amount, 2))
            errors["amount"] = ["Tahsilat tutarı pozitif olmalı ve en fazla iki ondalık basamak içermelidir."];
        if (method is not ("Cash" or "Bank transfer")) errors["paymentMethod"] = ["Serbest tahsilat yalnız nakit veya havale ile kaydedilebilir."];
        if (request.FinancialAccountId == Guid.Empty) errors["financialAccountId"] = ["Kasa veya banka hesabı seçilmelidir."];
        if (currency is not { Length: 3 } || currency.Any(c => c is < 'A' or > 'Z')) errors["currencyCode"] = ["Geçerli bir döviz kodu seçilmelidir."];
        if (side is not ("Customer" or "Supplier")) errors["counterpartySide"] = ["Geçerli bir cari tarafı seçin."];
        if (reference?.Length > 100) errors["reference"] = ["Referans en fazla 100 karakter olabilir."];
        if (errors.Count != 0) return Results.ValidationProblem(errors);

        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId, ct)) return Results.NotFound();

        var customer = await db.CustomerAccounts
            .FromSqlInterpolated($"SELECT * FROM [dbo].[CustomerAccounts] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {request.CustomerId}")
            .SingleOrDefaultAsync(ct);
        if (customer is null || !await CanActOnCustomerAsync(http, db, platformDb, authorizer, customer, ct))
            return Results.NotFound();

        if (await db.RetailQuickSaleIntents.AnyAsync(row => row.TenantId == tenantId && row.CashRequestId == request.RequestId, ct))
            return RequestConflict();
        var saved = await db.CustomerCollections.AsNoTracking()
            .Where(row => row.TenantId == tenantId && row.RequestId == request.RequestId)
            .Select(row => new { Row = row, Standalone = EF.Property<bool>(row, "IsStandalone"), Account = row.FinancialAccount })
            .SingleOrDefaultAsync(ct);
        var existing = saved?.Row;
        if (existing is not null)
        {
            // Account closure does not change the original standalone provenance.
            if (saved?.Standalone != true || existing.IsCounterpartyRefund != isRefund || existing.CustomerId != customer.Id
                || existing.CollectionDate != request.CollectionDate || existing.Amount != request.Amount
                || !string.Equals(existing.PaymentMethod, method, StringComparison.Ordinal)
                || existing.FinancialAccountId != request.FinancialAccountId
                || !string.Equals(existing.CurrencyCode, currency, StringComparison.Ordinal)
                || !string.Equals(existing.Reference, reference, StringComparison.Ordinal))
                return RequestConflict();
            if (isRefund && (saved?.Account is not { } savedAccount
                    || !await StandaloneSupplierPaymentEndpoints.CanReadAccountAsync(http, authorizer, savedAccount, ct)))
                return Results.NotFound();
            return Results.Ok(ToView(existing, customer.Name, saved?.Account?.Name));
        }

        if (request.CollectionDate > BusinessDate.Today)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["collectionDate"] = ["Gelecek tarihli tahsilat kaydedilemez."] });
        if (!customer.IsActive || (isRefund ? customer.Type is not (CounterpartyType.Supplier or CounterpartyType.Both) : customer.Type is not (CounterpartyType.Customer or CounterpartyType.Both or CounterpartyType.Dealer))
            || !string.Equals(customer.CurrencyCode, currency, StringComparison.Ordinal))
            return Results.Conflict(new { error = "Cari hesap, seçilen cari tarafı ve tahsilat döviziyle eşleşmeli ve aktif olmalıdır." });
        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
                await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, request.CollectionDate, ct), "serbest tahsilat") is { } closed)
            return closed;

        var account = await db.FinancialAccounts
            .FromSqlInterpolated($"SELECT * FROM [dbo].[FinancialAccounts] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {request.FinancialAccountId}")
            .SingleOrDefaultAsync(ct);
        if (account is null || isRefund && !await StandaloneSupplierPaymentEndpoints.CanReadAccountAsync(http, authorizer, account, ct)) return Results.NotFound();
        if (!account.IsActive || account.Type != (method == "Cash" ? FinancialAccountType.Cash : FinancialAccountType.Bank)
            || !string.Equals(account.CurrencyCode, currency, StringComparison.Ordinal))
            return Results.Conflict(new { error = "Kasa veya banka hesabı, tahsilat yöntemi ve döviziyle eşleşmelidir." });

        var date = request.CollectionDate;
        var code = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.CustomerCollection, null, date, ct);
        var journalCode = await TenantDocumentNumbering.NextAsync(db, tenantId, TenantDocumentNumbering.Internal.JournalEntry, null, date, ct);
        var collection = new CustomerCollection
        {
            TenantId = tenantId, CustomerId = customer.Id, FinancialAccountId = account.Id, RequestId = request.RequestId,
            Code = code, CollectionDate = date, CurrencyCode = currency!, Amount = request.Amount, PaymentMethod = method!, Reference = reference, IsCounterpartyRefund = isRefund
        };
        var description = isRefund ? $"Tedarikçiden para iadesi {code}" : $"Serbest tahsilat {code}";
        var journal = await InvoiceSettlementJournalPosting.CreateAsync(db, tenantId, isRefund ? "SupplierRefund" : "CustomerCollection", collection.Id,
            code, customer.Name, date, currency!, request.Amount, method!, account.Id, userId, ct, journalCode);
        if (!journal.Succeeded) return Results.Conflict(new { error = journal.Error });

        db.CustomerCollections.Add(collection);
        db.Entry(collection).Property<bool>("IsStandalone").CurrentValue = true;
        db.CustomerLedgerEntries.Add(new CustomerLedgerEntry
        {
            TenantId = tenantId, CustomerId = customer.Id, CustomerCollection = collection,
            EntryDate = date, Direction = CustomerLedgerDirection.Credit, Amount = request.Amount, CurrencyCode = currency!,
            Description = description
        });
        db.FinancialAccountTransactions.Add(new FinancialAccountTransaction
        {
            TenantId = tenantId, FinancialAccountId = account.Id, CustomerCollection = collection, TransactionDate = date,
            Direction = FinancialDirection.Inflow, CashFlowCategory = CashFlowCategory.Operating, Amount = request.Amount,
            CurrencyCode = currency!, Reference = reference, Description = description
        });
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "customer-collection.posted", Resource = code });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return Results.Json(ToView(collection, customer.Name, account.Name), statusCode: StatusCodes.Status201Created);
    }

    internal static async Task<bool> CanActOnCustomerAsync(HttpContext http, TenantDbContext db, PlatformDbContext platformDb,
        IPlatformPermissionAuthorizer authorizer, CustomerAccount customer, CancellationToken ct)
    {
        if (!TryScope(http.User, out var tenantId, out var userId, out var role) || customer.TenantId != tenantId) return false;
        var visible = await CustomerCollectionPermissionFilter.ApplyAsync(platformDb, tenantId, userId, role,
            db.CustomerAccounts.AsNoTracking().Where(row => row.TenantId == tenantId && row.Id == customer.Id), ct);
        if (!await visible.AnyAsync(ct)) return false;
        var route = (http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? string.Empty;
        var routeValues = http.Request.RouteValues.ToDictionary(pair => pair.Key, pair => pair.Value?.ToString(), StringComparer.OrdinalIgnoreCase);
        if (!PlatformPermissionCatalog.TryResolve(http.Request.Path.Value ?? string.Empty, http.Request.Method,
                route, routeValues, tenantId, userId, role, out var resolved) || resolved is null
            || resolved.Permission.ResourceType != "erp.customer-collections") return false;
        var attributes = new Dictionary<string, string>(resolved.Attributes, StringComparer.OrdinalIgnoreCase)
        {
            ["resource.customerId"] = customer.Id.ToString("D"),
            ["resource.customerType"] = customer.Type.ToString(),
            ["resource.customerActive"] = customer.IsActive ? "true" : "false",
            ["resource.status"] = CustomerCollectionStatus.Posted.ToString(),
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

    private static IResult RequestConflict() => Results.Conflict(new { code = "customer_collection_request_conflict", error = "Bu istek kimliği daha önce farklı bir tahsilat için kullanılmış." });
    private static StandaloneCustomerCollectionView ToView(CustomerCollection row, string customerName, string? accountName) =>
        new(row.Id, row.Code, row.CustomerId, customerName, row.CollectionDate, row.Amount, row.CurrencyCode,
            row.PaymentMethod, row.Reference, row.Status, row.CreatedAt, row.FinancialAccountId, accountName, row.IsCounterpartyRefund ? "Supplier" : "Customer");
}

internal sealed record StandaloneCustomerCollectionWriteRequest(Guid RequestId, Guid CustomerId, DateOnly CollectionDate,
    decimal Amount, string? CurrencyCode, string? PaymentMethod, Guid FinancialAccountId, string? Reference = null, string? CounterpartySide = null);
internal sealed record StandaloneCustomerCollectionView(Guid Id, string Code, Guid CustomerId, string CustomerName, DateOnly CollectionDate,
    decimal Amount, string CurrencyCode, string PaymentMethod, string? Reference, CustomerCollectionStatus Status, DateTimeOffset CreatedAt,
    Guid? FinancialAccountId, string? FinancialAccountName, string CounterpartySide);
