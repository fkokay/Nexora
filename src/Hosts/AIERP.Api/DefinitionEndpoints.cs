using AIERP.Platform.Application;
using System.Globalization;
using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Tanım listeleri: ölçü birimleri, ödeme vadeleri ve KDV oranları. Kayıtlar (stok, cari) değeri kendi alanında saklar; listeler yalnız
/// seçicileri besler. Liste okunurken boş listeye başlangıç satırları, kayıtlarda kullanılıp listede olmayan değerler de eklenir; hiçbir
/// stok ya da cari kaydı değişmez. Yazma yalnız firma yöneticisindedir.
/// </summary>
public static class DefinitionEndpoints
{
    public static void MapDefinitionEndpoints(this WebApplication app)
    {
        MapUnits(app);
        MapPaymentTerms(app);
        MapVatRates(app);
    }

    // ---- Ölçü birimleri ----
    private static readonly Dictionary<string, (string Name, string? EInvoice, int Decimals)> KnownUnits = new(StringComparer.Ordinal)
    {
        ["EA"] = ("Adet", "C62", 0), ["AD"] = ("Adet", "C62", 0), ["ADET"] = ("Adet", "C62", 0), ["KG"] = ("Kilogram", "KGM", 3),
        ["G"] = ("Gram", "GRM", 0), ["GR"] = ("Gram", "GRM", 0), ["TON"] = ("Ton", "TNE", 3), ["M"] = ("Metre", "MTR", 2),
        ["M2"] = ("Metrekare", "MTK", 2), ["M3"] = ("Metreküp", "MTQ", 3), ["L"] = ("Litre", "LTR", 3), ["LT"] = ("Litre", "LTR", 3),
        ["KOLI"] = ("Koli", "BX", 0), ["PKT"] = ("Paket", "PA", 0), ["SAAT"] = ("Saat", "HUR", 2), ["GUN"] = ("Gün", "DAY", 2),
        ["AY"] = ("Ay", "MON", 0)
    };

    /// <summary>İlk liste firma kaydındaki sektör profilinden kurulur; profil yalnız boş listede okunur.</summary>
    private static Task<string?> SectorProfile(PlatformDbContext platform, Guid tenantId, CancellationToken ct) =>
        platform.Tenants.AsNoTracking().Where(x => x.Id == tenantId).Select(x => x.SectorProfile).SingleOrDefaultAsync(ct);

    private static void MapUnits(WebApplication app)
    {
        const string taken = "Bu birim kodu firmada zaten kullanılıyor.";
        const string used = "Kullanılan birim silinemez ve kodu değiştirilemez; kullanımdan kaldırmak için Pasifleştirin.";
        var group = app.MapGroup("/api/stock/units").WithTags("Tanımlar").RequireAuthorization();
        group.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, PlatformDbContext platform, CancellationToken ct) =>
        {
            if (!TryTenant(user, out var tenantId)) return Results.Forbid();
            var usage = await UnitUsage(db, tenantId, ct);
            var rows = await db.MeasureUnits.AsNoTracking().Where(x => x.TenantId == tenantId).ToListAsync(ct);
            var known = rows.Select(x => x.Code).ToHashSet(StringComparer.Ordinal);
            var wanted = (rows.Count == 0 ? SectorProfiles.StartingUnits(await SectorProfile(platform, tenantId, ct)).Concat(usage.Keys) : usage.Keys)
                .Where(x => !known.Contains(x)).Distinct().ToList();
            if (wanted.Count > 0)
                rows = await Seed(db, db.MeasureUnits, tenantId, user, "measure-unit.seeded", wanted.Select(code =>
                {
                    var info = KnownUnits.TryGetValue(code, out var value) ? value : (Name: code, EInvoice: (string?)null, Decimals: 0);
                    return new MeasureUnit { TenantId = tenantId, Code = code, Name = info.Name, EInvoiceCode = info.EInvoice, DecimalPlaces = info.Decimals };
                }), x => x.TenantId == tenantId, ct);
            return Results.Ok(rows.OrderBy(x => x.Code, StringComparer.Ordinal).Select(x => View(x, usage.GetValueOrDefault(x.Code))));
        });
        group.MapPost("/", async (MeasureUnitWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            if (Validate(request) is { } errors) return Results.ValidationProblem(errors);
            var item = new MeasureUnit { TenantId = tenantId };
            Apply(item, request);
            if (await db.MeasureUnits.AnyAsync(x => x.TenantId == tenantId && x.Code == item.Code, ct)) return Conflict(taken);
            db.MeasureUnits.Add(item);
            Audit(db, tenantId, user, "measure-unit.created", item.Code);
            if (!await TrySave(db, ct)) return Conflict(taken);
            return Results.Created($"/api/stock/units/{item.Id}", View(item, (await UnitUsage(db, tenantId, ct)).GetValueOrDefault(item.Code)));
        });
        group.MapPut("/{id:guid}", async (Guid id, MeasureUnitWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            if (Validate(request) is { } errors) return Results.ValidationProblem(errors);
            var item = await db.MeasureUnits.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (item is null) return Results.NotFound();
            var usage = await UnitUsage(db, tenantId, ct);
            var previous = item.Code;
            Apply(item, request);
            if (item.Code != previous && usage.GetValueOrDefault(previous) > 0) return Conflict(used);
            if (await db.MeasureUnits.AnyAsync(x => x.TenantId == tenantId && x.Id != id && x.Code == item.Code, ct)) return Conflict(taken);
            Audit(db, tenantId, user, "measure-unit.updated", item.Code);
            if (!await TrySave(db, ct)) return Conflict(taken);
            return Results.Ok(View(item, usage.GetValueOrDefault(item.Code)));
        });
        group.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            var item = await db.MeasureUnits.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (item is null) return Results.NotFound();
            if ((await UnitUsage(db, tenantId, ct)).GetValueOrDefault(item.Code) > 0) return Conflict(used);
            db.MeasureUnits.Remove(item);
            Audit(db, tenantId, user, "measure-unit.deleted", item.Code);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
    }

    /// <summary>Birim koduna göre kullanan stok sayısı (ana birim ya da stok birim çevrimi).</summary>
    private static async Task<Dictionary<string, int>> UnitUsage(TenantDbContext db, Guid tenantId, CancellationToken ct)
    {
        var baseUnits = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId)
            .GroupBy(x => x.UnitCode).Select(x => new { Code = x.Key, Count = x.Count() }).ToListAsync(ct);
        var conversions = await db.StockItemUnitConversions.AsNoTracking().Where(x => x.TenantId == tenantId)
            .GroupBy(x => x.UnitCode).Select(x => new { Code = x.Key, Count = x.Count() }).ToListAsync(ct);
        return baseUnits.Concat(conversions).Where(x => !string.IsNullOrWhiteSpace(x.Code))
            .GroupBy(x => x.Code.Trim().ToUpperInvariant(), StringComparer.Ordinal)
            .ToDictionary(x => x.Key, x => x.Sum(v => v.Count), StringComparer.Ordinal);
    }

    private static Dictionary<string, string[]>? Validate(MeasureUnitWriteRequest x)
    {
        var errors = new Dictionary<string, string[]>();
        Text(errors, "code", x.Code, 8, "Birim kodu");
        Text(errors, "name", x.Name, 80, "Birim adı");
        if (x.EInvoiceCode?.Trim().Length > 8) errors["eInvoiceCode"] = ["e-Fatura kodu en fazla 8 karakter olabilir."];
        if (x.DecimalPlaces is < 0 or > 6) errors["decimalPlaces"] = ["Ondalık basamak 0 ile 6 arasında olmalıdır."];
        return errors.Count == 0 ? null : errors;
    }

    private static void Apply(MeasureUnit item, MeasureUnitWriteRequest x)
    {
        item.Code = x.Code!.Trim().ToUpperInvariant(); item.Name = x.Name!.Trim();
        item.EInvoiceCode = string.IsNullOrWhiteSpace(x.EInvoiceCode) ? null : x.EInvoiceCode.Trim().ToUpperInvariant();
        item.DecimalPlaces = x.DecimalPlaces; item.IsActive = x.IsActive;
    }

    private static MeasureUnitView View(MeasureUnit x, int usage) => new(x.Id, x.Code, x.Name, x.EInvoiceCode, x.DecimalPlaces, x.IsActive, usage);

    // ---- Ödeme vadeleri ----
    private static void MapPaymentTerms(WebApplication app)
    {
        const string taken = "Bu vade kodu firmada zaten kullanılıyor.";
        const string used = "Kullanılan vade silinemez; kullanımdan kaldırmak için Pasifleştirin.";
        var group = app.MapGroup("/api/customers/payment-terms").WithTags("Tanımlar").RequireAuthorization();
        group.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, PlatformDbContext platform, CancellationToken ct) =>
        {
            if (!TryTenant(user, out var tenantId)) return Results.Forbid();
            var usage = await TermUsage(db, tenantId, ct);
            var rows = await db.PaymentTerms.AsNoTracking().Where(x => x.TenantId == tenantId).ToListAsync(ct);
            var days = rows.Select(x => x.Days).ToHashSet();
            var codes = rows.Select(x => x.Code).ToHashSet(StringComparer.Ordinal);
            var wanted = (rows.Count == 0 ? SectorProfiles.StartingPaymentDays(await SectorProfile(platform, tenantId, ct)).Concat(usage.Keys) : usage.Keys)
                .Where(x => x is >= 0 and <= 3650 && !days.Contains(x)).Distinct().Order().ToList();
            if (wanted.Count > 0)
                rows = await Seed(db, db.PaymentTerms, tenantId, user, "payment-term.seeded", wanted.Select(day => new PaymentTerm
                {
                    TenantId = tenantId, Code = FreeCode(codes, day == 0 ? "PESIN" : "V" + day.ToString(CultureInfo.InvariantCulture)),
                    Name = day == 0 ? "Peşin" : day.ToString(CultureInfo.InvariantCulture) + " gün", Days = day
                }).ToList(), x => x.TenantId == tenantId, ct);
            return Results.Ok(rows.OrderBy(x => x.Days).ThenBy(x => x.Code, StringComparer.Ordinal).Select(x => View(x, usage.GetValueOrDefault(x.Days))));
        });
        group.MapPost("/", async (PaymentTermWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            if (Validate(request) is { } errors) return Results.ValidationProblem(errors);
            var item = new PaymentTerm { TenantId = tenantId };
            Apply(item, request);
            if (await db.PaymentTerms.AnyAsync(x => x.TenantId == tenantId && x.Code == item.Code, ct)) return Conflict(taken);
            db.PaymentTerms.Add(item);
            Audit(db, tenantId, user, "payment-term.created", item.Code);
            if (!await TrySave(db, ct)) return Conflict(taken);
            return Results.Created($"/api/customers/payment-terms/{item.Id}", View(item, (await TermUsage(db, tenantId, ct)).GetValueOrDefault(item.Days)));
        });
        group.MapPut("/{id:guid}", async (Guid id, PaymentTermWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            if (Validate(request) is { } errors) return Results.ValidationProblem(errors);
            var item = await db.PaymentTerms.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (item is null) return Results.NotFound();
            Apply(item, request);
            if (await db.PaymentTerms.AnyAsync(x => x.TenantId == tenantId && x.Id != id && x.Code == item.Code, ct)) return Conflict(taken);
            Audit(db, tenantId, user, "payment-term.updated", item.Code);
            if (!await TrySave(db, ct)) return Conflict(taken);
            return Results.Ok(View(item, (await TermUsage(db, tenantId, ct)).GetValueOrDefault(item.Days)));
        });
        group.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            var item = await db.PaymentTerms.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (item is null) return Results.NotFound();
            if ((await TermUsage(db, tenantId, ct)).GetValueOrDefault(item.Days) > 0) return Conflict(used);
            db.PaymentTerms.Remove(item);
            Audit(db, tenantId, user, "payment-term.deleted", item.Code);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
    }

    /// <summary>Gün sayısına göre cari sayısı.</summary>
    private static async Task<Dictionary<int, int>> TermUsage(TenantDbContext db, Guid tenantId, CancellationToken ct) =>
        (await db.CustomerAccounts.AsNoTracking().Where(x => x.TenantId == tenantId)
            .GroupBy(x => x.PaymentTermDays).Select(x => new { Days = x.Key, Count = x.Count() }).ToListAsync(ct))
        .ToDictionary(x => x.Days, x => x.Count);

    private static Dictionary<string, string[]>? Validate(PaymentTermWriteRequest x)
    {
        var errors = new Dictionary<string, string[]>();
        Text(errors, "code", x.Code, 20, "Vade kodu");
        Text(errors, "name", x.Name, 80, "Vade adı");
        if (x.Days is < 0 or > 3650) errors["days"] = ["Gün 0 ile 3650 arasında olmalıdır."];
        return errors.Count == 0 ? null : errors;
    }

    private static void Apply(PaymentTerm item, PaymentTermWriteRequest x)
    {
        item.Code = x.Code!.Trim().ToUpperInvariant(); item.Name = x.Name!.Trim(); item.Days = x.Days; item.IsActive = x.IsActive;
    }

    private static PaymentTermView View(PaymentTerm x, int usage) => new(x.Id, x.Code, x.Name, x.Days, x.IsActive, usage);

    // ---- KDV oranları ----
    private static void MapVatRates(WebApplication app)
    {
        const string taken = "Bu oran kodu firmada zaten kullanılıyor.";
        const string used = "Kullanılan KDV oranı silinemez; kullanımdan kaldırmak için Pasifleştirin.";
        var group = app.MapGroup("/api/stock/vat-rates").WithTags("Tanımlar").RequireAuthorization();
        group.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryTenant(user, out var tenantId)) return Results.Forbid();
            var usage = await VatUsage(db, tenantId, ct);
            var rows = await db.VatRates.AsNoTracking().Where(x => x.TenantId == tenantId).ToListAsync(ct);
            var percents = rows.Select(x => x.Percent).ToHashSet();
            var codes = rows.Select(x => x.Code).ToHashSet(StringComparer.Ordinal);
            var empty = rows.Count == 0;
            var starting = new[] { 20m, 10m, 1m, 0m };
            var wanted = (empty ? starting.Concat(usage.SelectMany(x => new[] { x.Purchase, x.Sales })) : usage.SelectMany(x => new[] { x.Purchase, x.Sales }))
                .Where(x => !percents.Contains(x)).Distinct().ToList();
            if (wanted.Count > 0)
                rows = await Seed(db, db.VatRates, tenantId, user, "vat-rate.seeded", wanted.Select(percent =>
                {
                    var text = percent.ToString("0.##", CultureInfo.InvariantCulture);
                    var name = percent switch { 20m => "Genel oran", 10m => "İndirimli oran", 1m => "Düşük oran", 0m => "KDV yok", _ => "%" + text };
                    return new VatRate
                    {
                        TenantId = tenantId, Code = FreeCode(codes, "KDV" + text), Name = name, Percent = percent,
                        IsDefaultSales = empty && percent == 20m, IsDefaultPurchase = empty && percent == 20m
                    };
                }).ToList(), x => x.TenantId == tenantId, ct);
            return Results.Ok(rows.OrderByDescending(x => x.Percent).ThenBy(x => x.Code, StringComparer.Ordinal).Select(x => View(x, Count(usage, x.Percent))));
        });
        group.MapPost("/", async (VatRateWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            if (Validate(request) is { } errors) return Results.ValidationProblem(errors);
            var item = new VatRate { TenantId = tenantId };
            Apply(item, request);
            if (await db.VatRates.AnyAsync(x => x.TenantId == tenantId && x.Code == item.Code, ct)) return Conflict(taken);
            db.VatRates.Add(item);
            await ClearOtherDefaults(db, tenantId, item, ct);
            Audit(db, tenantId, user, "vat-rate.created", item.Code);
            if (!await TrySave(db, ct)) return Conflict(taken);
            return Results.Created($"/api/stock/vat-rates/{item.Id}", View(item, Count(await VatUsage(db, tenantId, ct), item.Percent)));
        });
        group.MapPut("/{id:guid}", async (Guid id, VatRateWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            if (Validate(request) is { } errors) return Results.ValidationProblem(errors);
            var item = await db.VatRates.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (item is null) return Results.NotFound();
            Apply(item, request);
            if (await db.VatRates.AnyAsync(x => x.TenantId == tenantId && x.Id != id && x.Code == item.Code, ct)) return Conflict(taken);
            await ClearOtherDefaults(db, tenantId, item, ct);
            Audit(db, tenantId, user, "vat-rate.updated", item.Code);
            if (!await TrySave(db, ct)) return Conflict(taken);
            return Results.Ok(View(item, Count(await VatUsage(db, tenantId, ct), item.Percent)));
        });
        group.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryAdmin(user, out var tenantId)) return Results.Forbid();
            var item = await db.VatRates.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (item is null) return Results.NotFound();
            if (Count(await VatUsage(db, tenantId, ct), item.Percent) > 0) return Conflict(used);
            db.VatRates.Remove(item);
            Audit(db, tenantId, user, "vat-rate.deleted", item.Code);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
    }

    private sealed record VatPair(decimal Purchase, decimal Sales, int Count);

    private static async Task<List<VatPair>> VatUsage(TenantDbContext db, Guid tenantId, CancellationToken ct) =>
        (await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId)
            .GroupBy(x => new { x.PurchaseVatPercent, x.SalesVatPercent })
            .Select(x => new { x.Key.PurchaseVatPercent, x.Key.SalesVatPercent, Count = x.Count() }).ToListAsync(ct))
        // Tanım iki ondalık tutar; stok kartı dört ondalık kabul eder. Yuvarlanmazsa her okumada aynı oran yeniden eklenir.
        .Select(x => new VatPair(Round(x.PurchaseVatPercent), Round(x.SalesVatPercent), x.Count)).ToList();

    private static decimal Round(decimal percent) => decimal.Round(percent, 2, MidpointRounding.AwayFromZero);

    private static int Count(List<VatPair> usage, decimal percent) => usage.Where(x => x.Purchase == percent || x.Sales == percent).Sum(x => x.Count);

    private static async Task ClearOtherDefaults(TenantDbContext db, Guid tenantId, VatRate item, CancellationToken ct)
    {
        if (!item.IsDefaultSales && !item.IsDefaultPurchase) return;
        foreach (var other in await db.VatRates.Where(x => x.TenantId == tenantId && x.Id != item.Id && (x.IsDefaultSales || x.IsDefaultPurchase)).ToListAsync(ct))
        {
            if (item.IsDefaultSales) other.IsDefaultSales = false;
            if (item.IsDefaultPurchase) other.IsDefaultPurchase = false;
        }
    }

    private static Dictionary<string, string[]>? Validate(VatRateWriteRequest x)
    {
        var errors = new Dictionary<string, string[]>();
        Text(errors, "code", x.Code, 20, "Oran kodu");
        Text(errors, "name", x.Name, 80, "Oran adı");
        if (x.Percent is < 0 or > 100 || x.Percent != decimal.Round(x.Percent, 2)) errors["percent"] = ["Oran 0 ile 100 arasında, en fazla iki ondalık basamaklı olmalıdır."];
        if (!x.IsActive && (x.IsDefaultSales || x.IsDefaultPurchase)) errors["isActive"] = ["Varsayılan oran pasifleştirilemez; önce başka bir oranı varsayılan yapın."];
        return errors.Count == 0 ? null : errors;
    }

    private static void Apply(VatRate item, VatRateWriteRequest x)
    {
        item.Code = x.Code!.Trim().ToUpperInvariant(); item.Name = x.Name!.Trim(); item.Percent = x.Percent;
        item.IsDefaultSales = x.IsDefaultSales; item.IsDefaultPurchase = x.IsDefaultPurchase; item.IsActive = x.IsActive;
    }

    private static VatRateView View(VatRate x, int usage) =>
        new(x.Id, x.Code, x.Name, x.Percent, x.IsDefaultSales, x.IsDefaultPurchase, x.IsActive, usage);

    // ---- Ortak ----

    /// <summary>Eksik satırları ekler. Aynı anda iki okuma aynı kodu eklerse kaybeden sessizce güncel listeyi okur.</summary>
    private static async Task<List<T>> Seed<T>(TenantDbContext db, DbSet<T> set, Guid tenantId, ClaimsPrincipal user, string action,
        IEnumerable<T> items, System.Linq.Expressions.Expression<Func<T, bool>> mine, CancellationToken ct) where T : class
    {
        var added = items.ToList();
        set.AddRange(added);
        Audit(db, tenantId, user, action, "added=" + added.Count.ToString(CultureInfo.InvariantCulture));
        if (!await TrySave(db, ct)) db.ChangeTracker.Clear();
        return await set.AsNoTracking().Where(mine).ToListAsync(ct);
    }

    private static string FreeCode(HashSet<string> taken, string wanted)
    {
        var code = wanted;
        for (var n = 2; !taken.Add(code); n++) code = wanted + "-" + n.ToString(CultureInfo.InvariantCulture);
        return code;
    }

    private static async Task<bool> TrySave(TenantDbContext db, CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); return true; }
        catch (DbUpdateException) { return false; }
    }

    private static void Text(Dictionary<string, string[]> errors, string key, string? value, int max, string label)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Trim().Length > max) errors[key] = [$"{label} zorunlu, en fazla {max} karakter olmalıdır."];
    }

    private static IResult Conflict(string message) => Results.Conflict(new { error = message });
    private static void Audit(TenantDbContext db, Guid tenantId, ClaimsPrincipal user, string action, string resource) =>
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = UserId(user), Action = action, Resource = resource });
    private static bool TryTenant(ClaimsPrincipal user, out Guid id) => Guid.TryParse(user.FindFirstValue("tenant_id"), out id);
    private static bool TryAdmin(ClaimsPrincipal user, out Guid id) => TryTenant(user, out id) && user.FindFirstValue("role") == "TenantAdmin";
    private static Guid? UserId(ClaimsPrincipal user) => Guid.TryParse(user.FindFirstValue("sub") ?? user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}

public sealed record MeasureUnitWriteRequest(string? Code, string? Name, string? EInvoiceCode, int DecimalPlaces, bool IsActive = true);
public sealed record MeasureUnitView(Guid Id, string Code, string Name, string? EInvoiceCode, int DecimalPlaces, bool IsActive, int UsageCount);
public sealed record PaymentTermWriteRequest(string? Code, string? Name, int Days, bool IsActive = true);
public sealed record PaymentTermView(Guid Id, string Code, string Name, int Days, bool IsActive, int UsageCount);
public sealed record VatRateWriteRequest(string? Code, string? Name, decimal Percent, bool IsDefaultSales = false, bool IsDefaultPurchase = false, bool IsActive = true);
public sealed record VatRateView(Guid Id, string Code, string Name, decimal Percent, bool IsDefaultSales, bool IsDefaultPurchase, bool IsActive, int UsageCount)
{
    /// <summary>Liste sütunu: hangi tarafta varsayılan olduğu.</summary>
    public string DefaultText => IsDefaultSales && IsDefaultPurchase ? "Satış · Alış" : IsDefaultSales ? "Satış" : IsDefaultPurchase ? "Alış" : "—";
}
