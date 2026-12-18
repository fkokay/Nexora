using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

public static partial class FinanceCreditFacilityEndpoints
{
    private static void MapFinancingInstitutionEndpoints(RouteGroupBuilder facilities)
    {
        // This subroute uses the existing credit-facilities permissions. It does not share account or posting identities.
        var institutions = facilities.MapGroup("/institutions");
        institutions.MapGet("", async (bool? activeOnly, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(user, out var tenantId)) return Results.Forbid();
            var query = db.FinancingInstitutions.AsNoTracking().Where(x => x.TenantId == tenantId);
            if (activeOnly == true) query = query.Where(x => x.IsActive);
            return Results.Ok(await query.OrderBy(x => x.Name).ThenBy(x => x.Code)
                .Select(x => new FinancingInstitutionView(x.Id, x.Code, x.Name, x.Kind, x.IsActive, x.RowVersion)).ToListAsync(ct));
        });

        institutions.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(user, out var tenantId)) return Results.Forbid();
            var row = await db.FinancingInstitutions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id && x.TenantId == tenantId, ct);
            return row is null ? Results.NotFound() : Results.Ok(ToFinancingInstitutionView(row));
        });

        institutions.MapPost("", async (FinancingInstitutionCreateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(user, out var tenantId) || !IsTenantAdmin(user)) return Results.Forbid();
            var (code, name, kind, errors) = ReadFinancingInstitutionFields(request.Code, request.Name, request.Kind);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await db.FinancingInstitutions.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct)) return FinancingInstitutionCodeConflict();
            var row = new FinancingInstitution { TenantId = tenantId, Code = code, Name = name, Kind = kind };
            db.FinancingInstitutions.Add(row);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(user), Action = "finance.financing-institution.created", Resource = row.Id.ToString("D") });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException ex) when (IsUniqueCreditCatalogViolation(ex)) { return FinancingInstitutionCodeConflict(); }
            return Results.Created($"/api/finance/credit-facilities/institutions/{row.Id}", ToFinancingInstitutionView(row));
        });

        institutions.MapPut("/{id:guid}", async (Guid id, FinancingInstitutionUpdateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryGetTenantId(user, out var tenantId) || !IsTenantAdmin(user)) return Results.Forbid();
            var row = await db.FinancingInstitutions.SingleOrDefaultAsync(x => x.Id == id && x.TenantId == tenantId, ct);
            if (row is null) return Results.NotFound();
            var (code, name, kind, errors) = ReadFinancingInstitutionFields(request.Code, request.Name, request.Kind);
            if (request.RowVersion is not { } version || version == Guid.Empty) errors["rowVersion"] = ["Kayıt sürümü zorunludur."];
            if (!request.IsActive.HasValue) errors["isActive"] = ["Kurum durumu zorunludur."];
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (row.RowVersion != request.RowVersion) return FinancingInstitutionVersionConflict();
            if (await db.FinancingInstitutions.AnyAsync(x => x.TenantId == tenantId && x.Id != id && x.Code == code, ct)) return FinancingInstitutionCodeConflict();
            var active = request.IsActive!.Value;
            if (row.Code == code && row.Name == name && row.Kind == kind && row.IsActive == active)
                return Results.Ok(ToFinancingInstitutionView(row));
            row.Code = code;
            row.Name = name;
            row.Kind = kind;
            row.IsActive = active;
            row.RowVersion = Guid.NewGuid();
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(user), Action = "finance.financing-institution.updated", Resource = row.Id.ToString("D") });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return FinancingInstitutionVersionConflict(); }
            catch (DbUpdateException ex) when (IsUniqueCreditCatalogViolation(ex)) { return FinancingInstitutionCodeConflict(); }
            return Results.Ok(ToFinancingInstitutionView(row));
        });
    }

    private static (string Code, string Name, string Kind, Dictionary<string, string[]> Errors) ReadFinancingInstitutionFields(string? rawCode, string? rawName, string? rawKind)
    {
        var code = rawCode?.Trim().ToUpperInvariant() ?? "";
        var name = rawName?.Trim() ?? "";
        var kind = rawKind?.Trim() ?? "";
        var errors = new Dictionary<string, string[]>();
        if (code.Length is < 1 or > 40 || code.Any(c => !(char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or '-')))
            errors["code"] = ["Kurum kodu 1–40 karakter olmalı; A–Z, rakam, nokta, alt çizgi veya kısa çizgi kullanın."];
        if (name.Length is < 1 or > 160 || name.Any(char.IsControl)) errors["name"] = ["Kurum adı 1–160 karakter olmalıdır."];
        if (kind is not ("Bank" or "Other")) errors["kind"] = ["Kurum türü Banka veya Diğer olmalıdır."];
        return (code, name, kind, errors);
    }

    private static FinancingInstitutionView ToFinancingInstitutionView(FinancingInstitution row) => new(row.Id, row.Code, row.Name, row.Kind, row.IsActive, row.RowVersion);
    private static bool IsUniqueCreditCatalogViolation(DbUpdateException ex) => ex.InnerException is SqlException { Number: 2601 or 2627 };
    private static IResult FinancingInstitutionCodeConflict() => Results.Conflict(new { error = "Bu kurum kodu şirkette zaten kullanılıyor." });
    private static IResult FinancingInstitutionVersionConflict() => Results.Conflict(new { error = "Kurum başka bir işlemde değişti. Listeyi yenileyip tekrar deneyin." });
}

public sealed record FinancingInstitutionCreateRequest(string? Code, string? Name, string? Kind);
public sealed record FinancingInstitutionUpdateRequest(string? Code, string? Name, string? Kind, bool? IsActive, Guid? RowVersion);
public sealed record FinancingInstitutionView(Guid Id, string Code, string Name, string Kind, bool IsActive, Guid RowVersion);
