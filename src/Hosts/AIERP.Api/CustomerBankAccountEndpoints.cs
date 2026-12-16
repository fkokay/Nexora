using System.Data;
using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class CustomerBankAccountEndpoints
{
    internal static void MapCustomerBankAccounts(this RouteGroupBuilder group)
    {
        const string route = "/{id:guid}/bank-accounts";
        group.MapGet(route, ListAsync);
        group.MapPost(route, (Guid id, CustomerBankAccountWrite request, HttpContext http, TenantDbContext db,
            IPlatformPermissionAuthorizer authorizer, CancellationToken ct) => SaveAsync(id, null, request, http, db, authorizer, ct));
        group.MapPut(route + "/{accountId:guid}", (Guid id, Guid accountId, CustomerBankAccountWrite request, HttpContext http,
            TenantDbContext db, IPlatformPermissionAuthorizer authorizer, CancellationToken ct) => SaveAsync(id, accountId, request, http, db, authorizer, ct));
        group.MapPost(route + "/{accountId:guid}/deactivate", (Guid id, Guid accountId, HttpContext http, TenantDbContext db,
            IPlatformPermissionAuthorizer authorizer, CancellationToken ct) => SaveAsync(id, accountId, null, http, db, authorizer, ct));
    }

    private static IQueryable<CustomerBankAccount> Accounts(TenantDbContext db, CustomerAccount customer) =>
        db.CustomerBankAccounts.Where(x => x.TenantId == customer.TenantId && x.CustomerId == customer.Id);

    private static async Task<IResult> ListAsync(Guid id, HttpContext http, TenantDbContext db,
        IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (!Guid.TryParse(http.User.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
        var customer = await db.CustomerAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (customer is null || !await CanAccessAsync(http, customer, authorizer, ct)) return Results.NotFound();
        var rows = await Accounts(db, customer).AsNoTracking()
            .OrderByDescending(x => x.IsPrimary).ThenByDescending(x => x.IsActive).ThenBy(x => x.BankName).ThenBy(x => x.Id).ToListAsync(ct);
        if (rows.Count == 0 && Legacy(customer) is { } legacy) rows.Add(legacy);
        return Results.Ok(rows.Select(View).ToArray());
    }

    private static async Task<IResult> SaveAsync(Guid id, Guid? accountId, CustomerBankAccountWrite? request, HttpContext http,
        TenantDbContext db, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (!Guid.TryParse(http.User.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
        var bank = Clean(request?.BankName);
        var branch = Clean(request?.BankBranchCode);
        var iban = TurkishIdentifierValidation.NormalizeIban(request?.Iban);
        if (request is not null && Validate(bank, branch, iban) is { } invalid) return Results.ValidationProblem(invalid);

        await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var customer = await LockCustomer(db, tenantId, id).SingleOrDefaultAsync(ct);
        if (customer is null || !await CanAccessAsync(http, customer, authorizer, ct)) return Results.NotFound();
        var rows = await Accounts(db, customer).ToListAsync(ct);
        if (rows.Count == 0 && Legacy(customer) is { } legacy)
        {
            db.CustomerBankAccounts.Add(legacy);
            rows.Add(legacy);
        }

        CustomerBankAccount row;
        if (accountId.HasValue)
        {
            var existing = rows.Find(x => x.Id == accountId);
            if (existing is null) return Results.NotFound();
            row = existing;
        }
        else row = new CustomerBankAccount { TenantId = tenantId, CustomerId = id };

        if (request is not null)
        {
            if (!row.IsActive) return Results.Conflict(new { error = "Pasif banka hesabı düzenlenemez." });
            if (rows.Any(x => x.Id != row.Id && x.IsActive && string.Equals(
                    TurkishIdentifierValidation.NormalizeIban(x.Iban), iban, StringComparison.Ordinal)))
                return Results.Conflict(new { code = "customer_bank_iban_duplicate", error = "Bu IBAN cari için zaten kayıtlı." });
            if (!accountId.HasValue && rows.Count(x => x.IsActive) >= 100)
                return Results.Conflict(new { error = "Bir cari için en fazla 100 etkin banka hesabı eklenebilir." });

            row.BankName = bank;
            row.BankBranchCode = branch;
            row.Iban = iban;
            var previous = rows.Find(x => x.IsPrimary);
            if (request.IsPrimary || previous is null)
            {
                // The filtered unique index cannot allow two primary rows even temporarily.
                if (previous is not null && previous.Id != row.Id)
                {
                    previous.IsPrimary = false;
                    await db.SaveChangesAsync(ct);
                }
                row.IsPrimary = true;
            }
            if (!accountId.HasValue)
            {
                db.CustomerBankAccounts.Add(row);
                rows.Add(row);
            }
        }
        else
        {
            if (!row.IsActive) return Results.Ok(View(row));
            var wasPrimary = row.IsPrimary;
            row.IsActive = false;
            row.IsPrimary = false;
            if (wasPrimary && rows.Where(x => x.IsActive).OrderBy(x => x.Id).FirstOrDefault() is { } successor)
            {
                await db.SaveChangesAsync(ct);
                successor.IsPrimary = true;
            }
        }

        Mirror(customer, rows.Find(x => x.IsPrimary));
        db.AuditEvents.Add(new AuditEvent
        {
            TenantId = tenantId,
            UserId = Guid.TryParse(http.User.FindFirstValue("sub"), out var userId) ? userId : null,
            Action = request is null ? "customer-bank-account.deactivated" : accountId.HasValue ? "customer-bank-account.updated" : "customer-bank-account.created",
            Resource = $"{id:D}/{row.Id:D}"
        });
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Json(View(row), statusCode: accountId.HasValue ? StatusCodes.Status200OK : StatusCodes.Status201Created);
    }

    internal static IQueryable<CustomerAccount> LockCustomer(TenantDbContext db, Guid tenantId, Guid id) =>
        db.Database.IsSqlServer()
            ? db.CustomerAccounts.FromSqlInterpolated(
                $"SELECT * FROM [dbo].[CustomerAccounts] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}")
            : db.CustomerAccounts.Where(x => x.TenantId == tenantId && x.Id == id);

    // A card PUT may carry the old bank fields. Omitted fields are not a bank instruction.
    // Keep the existing primary and all secondary rows; only update explicitly supplied legacy values.
    internal static async Task<IResult?> ApplyLegacyEditAsync(CustomerWriteRequest request, CustomerAccount customer, TenantDbContext db)
    {
        if (request.BankName is null && request.BankBranchCode is null && request.Iban is null) return null;
        var bank = request.BankName is null ? customer.BankName : Clean(request.BankName);
        var branch = request.BankBranchCode is null ? customer.BankBranchCode : Clean(request.BankBranchCode);
        var iban = request.Iban is null ? customer.Iban : TurkishIdentifierValidation.NormalizeIban(request.Iban);
        if (bank == customer.BankName && branch == customer.BankBranchCode && iban == customer.Iban) return null;
        var rows = await Accounts(db, customer).Where(x => x.IsActive).ToListAsync();
        if (rows.Find(x => x.IsPrimary) is { } primary)
        {
            if (bank is null && branch is null && iban is null)
                return Results.Conflict(new { error = "Birincil hesabı kaldırmak için Banka Hesapları bölümünde pasife alın." });
            if (iban is not null && rows.Any(x => x.Id != primary.Id && string.Equals(
                    TurkishIdentifierValidation.NormalizeIban(x.Iban), iban, StringComparison.Ordinal)))
                return Results.Conflict(new { code = "customer_bank_iban_duplicate", error = "Bu IBAN cari için zaten kayıtlı." });
            primary.BankName = bank;
            primary.BankBranchCode = branch;
            primary.Iban = iban;
        }
        else if (bank is not null || branch is not null || iban is not null)
        {
            // If the original legacy row has since been deactivated, use a new identity.
            db.CustomerBankAccounts.Add(new CustomerBankAccount
            {
                TenantId = customer.TenantId, CustomerId = customer.Id, BankName = bank, BankBranchCode = branch, Iban = iban, IsPrimary = true
            });
        }
        customer.BankName = bank;
        customer.BankBranchCode = branch;
        customer.Iban = iban;
        return null;
    }

    private static async Task<bool> CanAccessAsync(HttpContext http, CustomerAccount customer, IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!Guid.TryParse(http.User.FindFirstValue("sub"), out var userId) || http.User.FindFirstValue("role") is not { } role) return false;
        var route = (http.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "";
        var values = http.Request.RouteValues.ToDictionary(x => x.Key, x => x.Value?.ToString(), StringComparer.OrdinalIgnoreCase);
        if (!PlatformPermissionCatalog.TryResolve(http.Request.Path.Value ?? "", http.Request.Method, route, values, customer.TenantId,
                userId, role, out var resolved) || resolved is null || resolved.Permission.ResourceType != "erp.customers") return false;
        var attrs = new Dictionary<string, string>(resolved.Attributes, StringComparer.OrdinalIgnoreCase)
        {
            ["resource.customerId"] = customer.Id.ToString("D"),
            ["resource.customerType"] = customer.Type.ToString(),
            ["resource.customerActive"] = customer.IsActive ? "true" : "false"
        };
        if (!await authorizer.IsAllowedAsync(customer.TenantId, userId, role, resolved with { Attributes = attrs }, ct))
            return false;
        // Mutations return the banking row; an update grant must not bypass a read denial.
        if (resolved.Permission.Action == "read") return true;
        if (!PlatformPermissionCatalog.TryResolve($"/api/customers/{customer.Id:D}", "GET", "/api/customers/{id:guid}",
                values, customer.TenantId, userId, role, out var read) || read is null) return false;
        var readAttrs = new Dictionary<string, string>(read.Attributes, StringComparer.OrdinalIgnoreCase)
        {
            ["resource.customerId"] = customer.Id.ToString("D"),
            ["resource.customerType"] = customer.Type.ToString(),
            ["resource.customerActive"] = customer.IsActive ? "true" : "false"
        };
        return await authorizer.IsAllowedAsync(customer.TenantId, userId, role, read with { Attributes = readAttrs }, ct);
    }

    private static CustomerBankAccount? Legacy(CustomerAccount x) =>
        x.BankName is null && x.BankBranchCode is null && x.Iban is null ? null : new CustomerBankAccount
        {
            Id = x.Id, TenantId = x.TenantId, CustomerId = x.Id, BankName = x.BankName, BankBranchCode = x.BankBranchCode, Iban = x.Iban, IsPrimary = true
        };

    private static void Mirror(CustomerAccount customer, CustomerBankAccount? row) =>
        (customer.BankName, customer.BankBranchCode, customer.Iban) = (row?.BankName, row?.BankBranchCode, row?.Iban);

    internal static Dictionary<string, string[]>? Validate(string? bank, string? branch, string? iban)
    {
        var errors = new Dictionary<string, string[]>();
        if (bank is null || bank.Length > 120) errors["bankName"] = ["Banka adı 1–120 karakter olmalıdır."];
        if (branch?.Length > 40) errors["bankBranchCode"] = ["Şube kodu en fazla 40 karakter olabilir."];
        if (!TurkishIdentifierValidation.IsValidIban(iban)) errors["iban"] = ["Geçerli bir IBAN girin."];
        return errors.Count == 0 ? null : errors;
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static CustomerBankAccountView View(CustomerBankAccount x) => new(x.Id, x.BankName, x.BankBranchCode, x.Iban, x.IsPrimary, x.IsActive);
}

internal sealed record CustomerBankAccountWrite(string? BankName, string? BankBranchCode, string? Iban, bool IsPrimary = false);
internal sealed record CustomerBankAccountView(Guid Id, string? BankName, string? BankBranchCode, string? Iban, bool IsPrimary, bool IsActive);
