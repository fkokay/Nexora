using System.Data;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

internal static class ServiceUnitTariffEndpoints
{
    internal const string FeatureKey = "ServiceUnitTariffs:Enabled";
    private const decimal MaxPrice = 99_999_999_999_999.9999m;
    private static readonly StringComparer Codes = StringComparer.OrdinalIgnoreCase;

    internal static void MapServiceUnitTariffEndpoints(this RouteGroupBuilder stockItems)
    {
        stockItems.MapGet("/{id:guid}/service-tariffs", Read);
        stockItems.MapPut("/{id:guid}/service-tariffs", Update);
    }

    private static async Task<IResult> Read(Guid id, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
    {
        if (!TryTenant(principal, out var tenantId)) return Results.Forbid();
        var service = await FindService(db, tenantId, id, ct);
        if (service is null) return Results.NotFound();
        return Results.Ok((await Load(db, service, tracking: false, ct)).View);
    }

    private static async Task<IResult> Update(Guid id, ServiceUnitTariffWrite request, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
    {
        if (!TryTenant(principal, out var tenantId) || !principal.IsInRole("TenantAdmin")
            || !Guid.TryParse(principal.FindFirstValue("sub") ?? principal.FindFirstValue(ClaimTypes.NameIdentifier), out var actor) || actor == Guid.Empty)
            return Results.Forbid();
        if (request.Version is not { Length: 64 } || request.Tariffs is null || request.Tariffs.Count > 2)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["tariffs"] = ["Geçerli sürüm ve en fazla iki hizmet tarifesi gereklidir."] });

        try
        {
            // Keep the card currency, kind and unit definitions stable from the validation read through the save.
            await using var transaction = db.Database.IsRelational()
                ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
            var service = await FindService(db, tenantId, id, ct);
            if (service is null) return Results.NotFound();
            var frame = await Load(db, service, tracking: true, ct);
            if (!string.Equals(frame.View.Version, request.Version, StringComparison.Ordinal))
                return Results.Conflict(new { error = "Hizmet kartı veya tarifeleri değişti. Güncel kaydı yeniden açın." });
            if (request.Tariffs.Count > 0 && !IsCurrencyCode(frame.View.PriceCurrencyCode))
                return Results.Conflict(new { error = "Hizmet kartında geçerli bir fiyat dövizi bulunmuyor." });
            if (request.Tariffs.Count > 0 && frame.Rows.Any(row => !Codes.Equals(row.PriceCurrencyCode, frame.View.PriceCurrencyCode)))
                return Results.Conflict(new { error = "Kartın fiyat dövizi değişmiş. Önce eski dövizdeki tarifeleri kaldırın, sonra yeni fiyatları girin." });
            if (Validate(request.Tariffs, frame.Options, out var desired) is { } errors)
                return Results.ValidationProblem(errors);

            var existing = frame.Rows.ToDictionary(x => x.UnitCode, Codes);
            if (desired.Keys.Any(code => existing.TryGetValue(code, out var row) && row.MeasureUnitId != frame.Options[code].Id))
                return Results.Conflict(new { error = "Ölçü birimi tanımı değişmiş. Önce eski tarifeyi kaldırın, sonra yeni fiyatları girin." });
            foreach (var removed in existing.Values.Where(x => !desired.ContainsKey(x.UnitCode)))
                db.Set<ServiceUnitTariff>().Remove(removed);
            foreach (var (unitCode, price) in desired)
            {
                if (!existing.TryGetValue(unitCode, out var row))
                {
                    row = new ServiceUnitTariff { TenantId = tenantId, StockItemId = id, UnitCode = unitCode };
                    db.Set<ServiceUnitTariff>().Add(row);
                }
                row.MeasureUnitId = frame.Options[unitCode].Id;
                row.PriceCurrencyCode = frame.View.PriceCurrencyCode;
                row.PurchaseListPrice = price.PurchaseListPrice;
                row.SalesListPrice = price.SalesListPrice;
            }
            if (db.ChangeTracker.HasChanges())
            {
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = actor, Action = "service-unit-tariff.updated", Resource = id.ToString("D") });
                await db.SaveChangesAsync(ct);
            }
            var refreshed = await Load(db, service, tracking: false, ct);
            if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(refreshed.View);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 1205 or 2601 or 2627 })
        {
            return Results.Conflict(new { error = "Hizmet tarifeleri başka bir oturumda değişti. Kataloğu yenileyin." });
        }
        catch (SqlException ex) when (ex.Number == 1205)
        {
            return Results.Conflict(new { error = "Hizmet tarifeleri başka bir oturumda değişti. Kataloğu yenileyin." });
        }
    }

    private static Task<StockItem?> FindService(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct) =>
        db.StockItems.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id && x.ItemKind == StockItemKind.Service, ct);

    private static async Task<Frame> Load(TenantDbContext db, StockItem service, bool tracking, CancellationToken ct)
    {
        var configured = await db.MeasureUnits.AsNoTracking().Where(x => x.TenantId == service.TenantId && x.IsActive
            && (x.Code == "SAAT" || x.Code == "GUN")).OrderBy(x => x.Code).ToListAsync(ct);
        var options = configured.Where(unit => !Codes.Equals(unit.Code, service.UnitCode)
            && SupportedUnit(unit.Code, unit.EInvoiceCode)).ToDictionary(x => x.Code, Codes);

        var query = db.Set<ServiceUnitTariff>().Where(x => x.TenantId == service.TenantId && x.StockItemId == service.Id).OrderBy(x => x.UnitCode);
        var rows = await (tracking ? query : query.AsNoTracking()).ToListAsync(ct);
        var currency = service.PriceCurrencyCode.Trim().ToUpperInvariant();
        var viewRows = rows.Select(row => new ServiceUnitTariffEntry(row.UnitCode, row.PriceCurrencyCode, row.PurchaseListPrice, row.SalesListPrice,
            Codes.Equals(row.PriceCurrencyCode, currency) && options.TryGetValue(row.UnitCode, out var option) && option.Id == row.MeasureUnitId)).ToArray();
        var version = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new
        {
            service.Id,
            service.RowVersion,
            service.UnitCode,
            currency,
            Options = options.Values.Select(unit => new { unit.Id, unit.Code, unit.Name, unit.EInvoiceCode }),
            Rows = rows.Select(row => new { row.UnitCode, row.MeasureUnitId, row.PriceCurrencyCode, row.PurchaseListPrice, row.SalesListPrice })
        })));
        var view = new ServiceUnitTariffView(version, service.UnitCode, currency, service.PurchaseListPrice, service.SalesListPrice,
            options.Values.Select(unit => new ServiceUnitTariffOption(unit.Code, unit.Name)).ToArray(), viewRows);
        return new(view, rows, options);
    }

    internal static Dictionary<string, string[]>? Validate(IReadOnlyList<ServiceUnitTariffInput?> input,
        IReadOnlyDictionary<string, MeasureUnit> options, out Dictionary<string, ServiceUnitTariffInput> desired)
    {
        desired = new(Codes);
        var seen = new HashSet<string>(Codes);
        var errors = new Dictionary<string, string[]>();
        for (var i = 0; i < input.Count; i++)
        {
            var row = input[i];
            var path = $"tariffs[{i}]";
            if (row?.UnitCode is not { Length: > 0 and <= 8 } rawUnit || !options.TryGetValue(rawUnit, out var unit) || !seen.Add(unit.Code))
            { errors[path + ".unitCode"] = ["Hizmetin ana biriminden farklı, etkin ve benzersiz bir Saat/Gün birimi seçin."]; continue; }
            if (!ValidPrice(row.PurchaseListPrice)) errors[path + ".purchaseListPrice"] = ["Alış fiyatı 0 veya pozitif olmalı ve en fazla 4 ondalık basamak içermelidir."];
            if (!ValidPrice(row.SalesListPrice)) errors[path + ".salesListPrice"] = ["Satış fiyatı 0 veya pozitif olmalı ve en fazla 4 ondalık basamak içermelidir."];
            if (row.PurchaseListPrice is not null || row.SalesListPrice is not null) desired.Add(unit.Code, row);
        }
        return errors.Count == 0 ? null : errors;
    }

    private static bool SupportedUnit(string code, string? officialCode) =>
        (code, officialCode?.Trim().ToUpperInvariant()) is ("SAAT", null or "" or "HUR") or ("GUN", null or "" or "DAY");

    private static bool IsCurrencyCode(string value) => value.Length == 3 && value.All(ch => ch is >= 'A' and <= 'Z');

    private static bool ValidPrice(decimal? value) =>
        value is null || value is >= 0m and <= MaxPrice && value == decimal.Round(value.Value, 4);

    private static bool TryTenant(ClaimsPrincipal principal, out Guid tenantId) =>
        Guid.TryParse(principal.FindFirstValue("tenant_id"), out tenantId) && tenantId != Guid.Empty;

    private sealed record Frame(ServiceUnitTariffView View, List<ServiceUnitTariff> Rows, Dictionary<string, MeasureUnit> Options);
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ServiceUnitTariffWrite(string? Version, IReadOnlyList<ServiceUnitTariffInput?>? Tariffs);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ServiceUnitTariffInput(string? UnitCode,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] decimal? PurchaseListPrice = null,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] decimal? SalesListPrice = null);
// Send decimals as exact JSON strings: JavaScript Number cannot hold the full precision of decimal(18,4).
public sealed record ServiceUnitTariffView(string Version, string BaseUnitCode, string PriceCurrencyCode,
    [property: JsonNumberHandling(JsonNumberHandling.WriteAsString | JsonNumberHandling.AllowReadingFromString)] decimal? BasePurchaseListPrice,
    [property: JsonNumberHandling(JsonNumberHandling.WriteAsString | JsonNumberHandling.AllowReadingFromString)] decimal? BaseSalesListPrice,
    IReadOnlyList<ServiceUnitTariffOption> Options, IReadOnlyList<ServiceUnitTariffEntry> Tariffs);
public sealed record ServiceUnitTariffOption(string UnitCode, string Name);
public sealed record ServiceUnitTariffEntry(string UnitCode, string PriceCurrencyCode,
    [property: JsonNumberHandling(JsonNumberHandling.WriteAsString | JsonNumberHandling.AllowReadingFromString)] decimal? PurchaseListPrice,
    [property: JsonNumberHandling(JsonNumberHandling.WriteAsString | JsonNumberHandling.AllowReadingFromString)] decimal? SalesListPrice,
    bool Applicable);
