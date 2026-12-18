using System.Data;
using AIERP.Api;
using AIERP.Platform.Application;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

public static class InventoryStockCountEndpoints
{
    private const string ActiveStatesMessage = "Bu sayım kapsamıyla çakışan açık bir sayım var. Mevcut sayımı açın.";
    private const string RacklessScopeChanged = "Depoda raf tanımı veya raflı hareket var. Raf seçin; varsa açık depo sayımını iptal edin.";
    private const int MaxLines = 500;
    private const int MaxHistory = 20000;
    private const decimal MaxQuantity = 99999999999999.9999m;
    private const string Source = "InventoryStockCount";
    internal const string SurplusMapping = "inventory.stock-count-surplus";
    internal const string ShortageMapping = "inventory.stock-count-shortage";

    public static void MapInventoryStockCountEndpoints(this WebApplication app)
    {
        var g = app.MapGroup("/api/warehouses/stock-counts").WithTags("Physical stock counts").RequireAuthorization();
        g.MapGet("", ListAsync);
        g.MapGet("/capabilities", CapabilitiesAsync);
        g.MapGet("/scope", ScopeAsync);
        g.MapGet("/{id:guid}", DetailAsync);
        g.MapPost("", StartAsync);
        g.MapPut("/{id:guid}", SaveAsync);
        g.MapPut("/{id:guid}/line", AddAsync);
        g.MapPut("/{id:guid}/submit", SubmitAsync);
        g.MapPut("/{id:guid}/cancel", CancelAsync);
        g.MapPost("/{id:guid}/approve", ApproveAsync);
        g.MapPost("/{id:guid}/reverse", ReverseAsync);
    }

    private static async Task<IResult> CapabilitiesAsync(Guid? countId, ClaimsPrincipal user, IPlatformPermissionAuthorizer auth, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var role = user.FindFirstValue("role") ?? user.FindFirstValue(ClaimTypes.Role) ?? "";
        async Task<bool> Allowed(string action)
        {
            var definition = PlatformPermissionCatalog.Definitions.Single(x => x.ResourceType == "erp.inventory-stock-counts" && x.Action == action);
            var attributes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
            {
                ["subject.userId"] = actor.ToString("D"), ["subject.role"] = role,
                ["resource.type"] = definition.ResourceType, ["resource.tenantId"] = tenant.ToString("D"),
                ["request.method"] = action == "update" ? "PUT" : "POST", ["request.action"] = action
            };
            if (action != "create" && countId.HasValue) attributes["resource.route.id"] = countId.Value.ToString("D");
            return await auth.IsAllowedAsync(tenant, actor, role, new ResolvedPlatformPermission(definition, attributes), ct);
        }
        // One DbContext can back the authorizer; do not run its reads concurrently.
        return Results.Ok(new { Create = await Allowed("create"), Update = await Allowed("update"), Execute = await Allowed("execute") });
    }


    private static bool Identity(ClaimsPrincipal user, out Guid tenant, out Guid actor)
    {
        tenant = default; actor = default;
        return Guid.TryParse(user.FindFirstValue("tenant_id"), out tenant) && tenant != Guid.Empty
            && (Guid.TryParse(user.FindFirstValue("sub"), out actor) || Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out actor))
            && actor != Guid.Empty;
    }

    private static async Task<IResult> ListAsync(ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var items = await db.InventoryStockCounts.AsNoTracking().Where(x => x.TenantId == tenant)
            .OrderBy(x => x.Status == InventoryStockCountStatus.PendingReview ? 0 : x.Status == InventoryStockCountStatus.Draft ? 1 : 2)
            .ThenByDescending(x => x.CutoffAt).ThenBy(x => x.Id).Take(100)
            .Select(x => new
            {
                x.Id, x.WarehouseId, x.LocationId, x.CutoffAt, Status = x.Status.ToString(), x.Revision,
                WarehouseName = db.Warehouses.Where(w => w.TenantId == tenant && w.Id == x.WarehouseId).Select(w => w.Name).FirstOrDefault(),
                LocationCode = db.WarehouseLocations.Where(w => w.TenantId == tenant && w.WarehouseId == x.WarehouseId && w.Id == x.LocationId)
                    .Select(w => w.Code).FirstOrDefault(),
                IsOwn = x.CreatedBy == actor
            }).ToListAsync(ct);
        return Results.Ok(items);
    }

    private sealed record ScopeLocation(Guid Id, string Code, string Name);
    private sealed record StockCountScope(string Mode, IReadOnlyList<ScopeLocation> Locations, string? Reason = null);

    private static async Task<IResult> ScopeAsync(Guid warehouseId, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out _)) return Results.Forbid();
        if (!db.Database.IsSqlServer()) return Error("Stok sayımı için SQL Server gereklidir.", 503);
        if (!await ActiveWarehouse(db, tenant, warehouseId, ct)) return Results.NotFound();
        var locations = WarehouseLocations(db, tenant, warehouseId);
        var active = await locations.Where(x => x.IsActive).OrderBy(x => x.Code)
            .Select(x => new ScopeLocation(x.Id, x.Code, x.Name)).ToListAsync(ct);
        if (active.Count > 0) return Results.Ok(new StockCountScope("location", active));
        if (await locations.AnyAsync(ct)) return Results.Ok(new StockCountScope("unavailable", [],
            "Bu depoda raf tanımı var ancak etkin raf yok. Sayım başlatılamaz."));
        if (await HasLocatedMovements(db, tenant, warehouseId, ct))
            return Results.Ok(new StockCountScope("unavailable", [],
                "Bu deponun raflı hareket geçmişi var. Rafsız sayım başlatılamaz."));
        return Results.Ok(new StockCountScope("warehouse", []));
    }

    private static async Task<IResult> DetailAsync(Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        var count = await Load(db, tenant, id, ct);
        return count is null ? Results.NotFound() : View(count, actor);
    }

    private static Task<IResult> StartAsync(StartRequest body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        Write(user, db, ct, async (tenant, actor) =>
        {
            if (body.Id == Guid.Empty || body.WarehouseId == Guid.Empty || body.LocationId == Guid.Empty)
                return Error("Depo ve sayım kimliği gereklidir; raf kimliği boş GUID olamaz.", 400);
            var existing = await Load(db, tenant, body.Id, ct);
            if (existing is not null) return existing.CreatedBy == actor && existing.WarehouseId == body.WarehouseId && existing.LocationId == body.LocationId
                ? View(existing, actor) : Error("Sayım kimliği başka bir kayıt için kullanılmış.");
            if (await ScopeGuard(db, tenant, body.WarehouseId, body.LocationId, ct, starting: true) is { } invalid) return invalid;
            if (await db.InventoryStockCounts.AnyAsync(x => x.TenantId == tenant && x.WarehouseId == body.WarehouseId
                && (body.LocationId == null || x.LocationId == null || x.LocationId == body.LocationId)
                && (x.Status == InventoryStockCountStatus.Draft || x.Status == InventoryStockCountStatus.PendingReview), ct))
                return Error(ActiveStatesMessage);
            var beforeSnapshot = DateTimeOffset.UtcNow;
            var snapshot = await ReadScope(db, tenant, body.WarehouseId, body.LocationId, beforeSnapshot, ct, buildLines: true);
            if (snapshot.Error is not null) return Error(snapshot.Error);
            // The selected ledger is now protected by the serializable range locks.
            var now = DateTimeOffset.UtcNow;
            if (AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(beforeSnapshot) != AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(now))
                return Error("İş günü sayım başlatılırken değişti. Yeniden deneyin.");
            var count = new InventoryStockCount { TenantId = tenant, Id = body.Id, WarehouseId = body.WarehouseId, LocationId = body.LocationId,
                CreatedBy = actor, CutoffAt = now, MovementFingerprint = snapshot.Fingerprint! };
            foreach (var row in snapshot.Lines!)
            {
                row.TenantId = tenant;
                row.CountId = count.Id;
                count.Lines.Add(row);
            }
            db.InventoryStockCounts.Add(count);
            Audit(db, count, actor, "started");
            await db.SaveChangesAsync(ct);
            return View(count, actor);
        });

    private static Task<IResult> SaveAsync(Guid id, SaveRequest body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        Write(user, db, ct, async (tenant, actor) =>
        {
            var count = await Load(db, tenant, id, ct);
            if (count is null) return Results.NotFound();
            if (DraftGuard(count, actor, body.Revision) is { } blocked) return blocked;
            if (count.LocationId is null && await ScopeGuard(db, tenant, count.WarehouseId, null, ct) is { } invalidScope)
                return invalidScope;
            if (Apply(count, body.Lines, submitting: false) is { } invalid) return invalid;
            count.Revision++;
            await db.SaveChangesAsync(ct);
            return View(count, actor);
        });

    private static Task<IResult> AddAsync(Guid id, AddRequest body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        Write(user, db, ct, async (tenant, actor) =>
        {
            var count = await Load(db, tenant, id, ct);
            if (count is null) return Results.NotFound();
            if (DraftGuard(count, actor, body.Revision) is { } blocked) return blocked;
            if (count.LocationId is null && await ScopeGuard(db, tenant, count.WarehouseId, null, ct) is { } invalidScope)
                return invalidScope;
            var search = body.Code?.Trim() ?? "";
            var tracking = body.TrackingCode?.Trim() ?? "";
            if (search.Length is < 1 or > 100 || tracking.Length > 80 || search.Any(char.IsControl) || tracking.Any(char.IsControl))
                return Error("Geçerli bir stok kodu, barkod veya lot/seri girin.", 400);
            var existing = count.Lines.Where(x => string.Equals(x.TrackingCode, search, StringComparison.OrdinalIgnoreCase)).Take(2).ToList();
            if (existing.Count == 1) return View(count, actor, focusLine: existing[0].Id);
            var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenant && x.IsActive && x.ItemKind == StockItemKind.Goods
                && (x.Code == search || x.Barcode == search)).Take(2).ToListAsync(ct);
            if (items.Count != 1) return Error(items.Count == 0 ? "Etkin bir stok kartı bulunamadı." : "Kod birden fazla stok kartıyla eşleşiyor.", 400);
            var stock = items[0];
            var matches = count.Lines.Where(x => x.StockItemId == stock.Id && (tracking.Length == 0 || string.Equals(x.TrackingCode, tracking, StringComparison.OrdinalIgnoreCase))).Take(2).ToArray();
            if (matches.Length == 1) return View(count, actor, focusLine: matches[0].Id);
            if (stock.TrackingMode != InventoryTrackingMode.None && tracking.Length == 0)
                return Error("Bu stok için lot veya seri kodu seçin.", 400);
            if (stock.TrackingMode == InventoryTrackingMode.None && tracking.Length != 0 || stock.TrackingMode != InventoryTrackingMode.Lot && body.ExpiryDate is not null)
                return Error("Girilen izleme bilgisi stok kartının türüyle uyuşmuyor.", 400);
            if (count.Lines.Count >= MaxLines) return Error("Bir sayımda en fazla 500 satır olabilir.");
            var snapshot = await ReadScope(db, tenant, count.WarehouseId, count.LocationId, count.CutoffAt, ct);
            if (snapshot.Error is not null) return Error(snapshot.Error);
            if (snapshot.Fingerprint != count.MovementFingerprint) return await MarkStale(db, count, actor, ct);
            var historical = stock.TrackingMode == InventoryTrackingMode.None ? [] : await db.InventoryTransactionTraces.AsNoTracking()
                .Where(x => x.TenantId == tenant && x.StockItemId == stock.Id && x.TrackingCode == tracking)
                .Select(x => new { x.TrackingCode, x.ExpiryDate }).Distinct().Take(2).ToListAsync(ct);
            if (historical.Count > 1 || historical.Count == 1 && body.ExpiryDate.HasValue && body.ExpiryDate != historical[0].ExpiryDate)
                return Error("Lotun daha önce kaydedilen son kullanma tarihi değiştirilemez.");
            if (stock.TrackingMode == InventoryTrackingMode.Lot && historical.Count == 0 && body.ExpiryDate is null)
                return Error("Yeni lotun son kullanma tarihini girin.", 400);
            var line = Line(stock, historical.Count == 1 ? historical[0].TrackingCode : tracking,
                historical.Count == 1 ? historical[0].ExpiryDate : body.ExpiryDate, 0);
            line.TenantId = tenant; line.CountId = count.Id;
            count.Lines.Add(line); db.InventoryStockCountLines.Add(line); count.Revision++;
            await db.SaveChangesAsync(ct);
            return View(count, actor, focusLine: line.Id);
        });

    private static Task<IResult> SubmitAsync(Guid id, SaveRequest body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        Write(user, db, ct, async (tenant, actor) =>
        {
            var count = await Load(db, tenant, id, ct);
            if (count is null) return Results.NotFound();
            if (DraftGuard(count, actor, body.Revision) is { } blocked) return blocked;
            if (count.LocationId is null && await ScopeGuard(db, tenant, count.WarehouseId, null, ct) is { } invalidScope)
                return invalidScope;
            var snapshot = await ReadScope(db, tenant, count.WarehouseId, count.LocationId, count.CutoffAt, ct);
            if (snapshot.Error is not null) return Error(snapshot.Error);
            if (snapshot.Fingerprint != count.MovementFingerprint) return await MarkStale(db, count, actor, ct);
            if (Apply(count, body.Lines, submitting: true) is { } invalid) return invalid;
            count.Status = InventoryStockCountStatus.PendingReview; count.SubmittedAt = DateTimeOffset.UtcNow; count.Revision++;
            Audit(db, count, actor, "submitted");
            await db.SaveChangesAsync(ct);
            return View(count, actor);
        });

    private static Task<IResult> CancelAsync(Guid id, VersionRequest body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        Write(user, db, ct, async (tenant, actor) =>
        {
            var count = await Load(db, tenant, id, ct);
            if (count is null) return Results.NotFound();
            if (count.CreatedBy != actor) return Results.Forbid();
            if (count.Status == InventoryStockCountStatus.Cancelled && count.Revision == body.Revision + 1) return View(count, actor);
            if (count.Revision != body.Revision || count.Status is not (InventoryStockCountStatus.Draft or InventoryStockCountStatus.PendingReview))
                return Error("Bu sayım artık iptal edilemez. Kaydı yeniden açın.");
            count.Status = InventoryStockCountStatus.Cancelled; count.Revision++;
            Audit(db, count, actor, "cancelled");
            await db.SaveChangesAsync(ct);
            return View(count, actor);
        });

    private static IResult? DraftGuard(InventoryStockCount count, Guid actor, int revision)
    {
        if (count.CreatedBy != actor) return Results.Forbid();
        return count.Status != InventoryStockCountStatus.Draft || count.Revision != revision ? Error("Taslak değişti. Kaydı yeniden açın.") : null;
    }

    private static IResult? Apply(InventoryStockCount count, IReadOnlyList<LineWrite>? submitted, bool submitting)
    {
        if (submitted is null || submitted.Count != count.Lines.Count || submitted.Count > MaxLines)
            return Error("Sayım satırları değişmiş. Kaydı yeniden açın.", 400);
        var byId = new Dictionary<Guid, LineWrite>();
        foreach (var change in submitted)
            if (!byId.TryAdd(change.Id, change)) return Error("Aynı satır iki kez gönderilemez.", 400);
        foreach (var line in count.Lines)
        {
            if (!byId.TryGetValue(line.Id, out var change)) return Error("Sayım satırı bulunamadı.", 400);
            if (change.CountedQuantity is { } quantity && (quantity < 0 || quantity > MaxQuantity || decimal.Round(quantity, 4) != quantity
                || line.TrackingMode == InventoryTrackingMode.Serial && quantity is not (0 or 1)))
                return Error($"{line.ItemCode}: sayılan miktar geçersiz. Seri için 0 veya 1 girin.", 400);
            if (change.Note?.Length > 240) return Error("Açıklama en fazla 240 karakter olabilir.", 400);
            if (!submitting) continue;
            if (change.CountedQuantity is null) return Error("Boş satırlar sayılmadı. Fiziksel olarak yoksa 0 girin.", 400);
            if (change.CountedQuantity != line.ExpectedQuantity && string.IsNullOrWhiteSpace(change.Note))
                return Error("Fark içeren her satıra açıklama girin.", 400);
        }
        foreach (var line in count.Lines)
        {
            line.CountedQuantity = byId[line.Id].CountedQuantity;
            line.Note = byId[line.Id].Note?.Trim();
        }
        return null;
    }

    private static Task<InventoryStockCount?> Load(TenantDbContext db, Guid tenant, Guid id, CancellationToken ct) =>
        db.InventoryStockCounts.Include(x => x.Lines).SingleOrDefaultAsync(x => x.TenantId == tenant && x.Id == id, ct);

    private static Task<bool> ActiveWarehouse(TenantDbContext db, Guid tenant, Guid warehouse, CancellationToken ct)
        => db.Warehouses.AsNoTracking().AnyAsync(x => x.TenantId == tenant && x.Id == warehouse && x.IsActive && !x.IsQualityQuarantine, ct);

    private static IQueryable<WarehouseLocation> WarehouseLocations(TenantDbContext db, Guid tenant, Guid warehouse)
        => db.WarehouseLocations.AsNoTracking().Where(x => x.TenantId == tenant && x.WarehouseId == warehouse);

    private static Task<bool> HasLocatedMovements(TenantDbContext db, Guid tenant, Guid warehouse, CancellationToken ct)
        => db.InventoryTransactions.AsNoTracking().AnyAsync(x =>
            x.TenantId == tenant && x.WarehouseId == warehouse && x.StorageLocationId != null, ct);

    // Call only from the serializable write transaction. A warehouse is rackless only when
    // it has no location definitions at all; an empty list of active racks is not enough.
    private static async Task<IResult?> ScopeGuard(TenantDbContext db, Guid tenant, Guid warehouse, Guid? location,
        CancellationToken ct, bool starting = false)
    {
        if (!await ActiveWarehouse(db, tenant, warehouse, ct))
            return Error("Sayım deposu bulunamadı veya etkin değil.", starting ? 404 : 409);
        var locations = WarehouseLocations(db, tenant, warehouse);
        if (location.HasValue)
            return await locations.AnyAsync(x => x.Id == location && x.IsActive, ct)
                ? null : Error("Seçili depoda etkin bir raf bulunamadı.", starting ? 404 : 409);
        if (await locations.AnyAsync(ct) || await HasLocatedMovements(db, tenant, warehouse, ct))
            return Error(RacklessScopeChanged);
        return null;
    }

    private static InventoryStockCountLine Line(StockItem item, string code, DateOnly? expiry, decimal quantity) =>
        new() { StockItemId = item.Id, ItemCode = item.Code, ItemName = item.Name, UnitCode = item.UnitCode, TrackingMode = item.TrackingMode,
            TrackingCode = code, ExpiryDate = expiry, ExpectedQuantity = quantity };

    private sealed record Snapshot(string? Fingerprint, IReadOnlyList<InventoryStockCountLine>? Lines, string? Error);

    // Reads the entire warehouse range for rackless scope, and the exact bin for a
    // rack count. Serializable range locks and stable movement IDs cover concurrent,
    // backdated and net-zero changes. Keep the existing bin fingerprint wire shape.
    private static async Task<Snapshot> ReadScope(TenantDbContext db, Guid tenant, Guid warehouse, Guid? location,
        DateTimeOffset cutoff, CancellationToken ct, bool buildLines = false)
    {
        var scope = location.HasValue ? "rafta" : "depoda";
        var query = db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenant && x.WarehouseId == warehouse);
        if (location.HasValue) query = query.Where(x => x.StorageLocationId == location);
        else if (await query.AnyAsync(x => x.StorageLocationId != null, ct)) return new(null, null, RacklessScopeChanged);
        var events = await query.OrderBy(x => x.Id).Take(MaxHistory + 1)
            .Select(x => new { x.Id, x.StockItemId, x.Direction, x.Quantity, x.EntryDate, x.ReversalOfId }).ToListAsync(ct);
        if (events.Count > MaxHistory) return new(null, null, $"Bu {scope} hareket geçmişi ilk sayım kapsamının üstünde.");
        var cutoffDay = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(cutoff);
        if (buildLines && events.Any(x => x.EntryDate > cutoffDay)) return new(null, null, $"Bu {scope} ileri tarihli stok hareketi var; fiziksel sayım başlatılamaz.");
        var traceQuery = from t in db.InventoryTransactionTraces.AsNoTracking()
                         join m in query on new { t.TenantId, Id = t.InventoryTransactionId } equals new { m.TenantId, m.Id }
                         where t.TenantId == tenant
                         orderby t.Id
                         select new { t.Id, t.InventoryTransactionId, t.StockItemId, t.TrackingMode, t.TrackingCode, t.ExpiryDate, t.Quantity, m.Direction };
        var traces = await traceQuery.Take(MaxHistory + 1).ToListAsync(ct);
        if (traces.Count > MaxHistory) return new(null, null, $"Bu {scope} lot/seri hareketleri ilk sayım kapsamının üstünde.");
        var key = Convert.ToHexString(SHA256.HashData(System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(new { events, traces })));
        if (!buildLines) return new(key, null, null);
        var stockIds = events.Select(x => x.StockItemId).Distinct().ToArray();
        if (stockIds.Length > MaxLines) return new(null, null, $"Bu {scope} ilk sayım kapsamından fazla stok kartı var.");
        var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenant && stockIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        var lines = new List<InventoryStockCountLine>();
        var traceByMovement = traces.ToLookup(t => t.InventoryTransactionId);
        foreach (var group in events.GroupBy(x => x.StockItemId))
        {
            if (!items.TryGetValue(group.Key, out var item)) return new(null, null, "Sayım kapsamındaki hareketlerde geçersiz stok kartı var.");
            var expected = group.Sum(x => Signed(x.Direction, x.Quantity));
            if (item.TrackingMode == InventoryTrackingMode.None)
            {
                if (expected < 0 || expected > MaxQuantity || expected != 0 && !item.IsActive)
                    return new(null, null, $"Geçersiz sayım bakiyesi: {item.Code}.");
                if (expected != 0) lines.Add(Line(item, "", null, expected));
            }
            else
            {
                if (group.Any(m => traceByMovement[m.Id].Any(t => t.StockItemId != item.Id || t.TrackingMode != item.TrackingMode || string.IsNullOrWhiteSpace(t.TrackingCode))
                    || traceByMovement[m.Id].Sum(t => t.Quantity) != m.Quantity))
                    return new(null, null, $"Lot/seri hareketi eksik: {item.Code}.");
                foreach (var tracked in group.SelectMany(m => traceByMovement[m.Id]).GroupBy(t => t.TrackingCode, StringComparer.OrdinalIgnoreCase))
                {
                    var qty = tracked.Sum(x => Signed(x.Direction, x.Quantity));
                    if (qty < 0 || qty > MaxQuantity || qty != 0 && !item.IsActive || item.TrackingMode == InventoryTrackingMode.Serial && qty is not (0 or 1)
                        || tracked.Select(t => t.ExpiryDate).Distinct().Count() != 1)
                        return new(null, null, $"Geçersiz lot/seri bakiyesi: {item.Code} · {tracked.Key}.");
                    if (qty != 0) lines.Add(Line(item, tracked.Key, tracked.First().ExpiryDate, qty));
                }
            }
        }
        if (lines.Count > MaxLines) return new(null, null, "Bir sayımda en fazla 500 satır olabilir.");
        return new(key, lines, null);
    }

    private static decimal Signed(InventoryDirection dir, decimal qty) => dir == InventoryDirection.Receipt ? qty : -qty;

    private static IResult View(InventoryStockCount count, Guid actor, Guid? focusLine = null) => Results.Ok(new
    {
        count.Id, count.WarehouseId, count.LocationId, count.Revision, Status = count.Status.ToString(),
        count.CutoffAt, count.SubmittedAt, count.PostedAt, count.ReversedAt, count.ReversalReason, count.JournalEntryId, count.ReversalJournalEntryId,
        IsOwn = count.CreatedBy == actor, FocusLine = focusLine,
        Lines = count.Lines.OrderBy(x => x.ItemCode).ThenBy(x => x.TrackingCode).Select(x => new
        {
            x.Id, x.StockItemId, x.ItemCode, x.ItemName, x.UnitCode, TrackingMode = x.TrackingMode.ToString(), x.TrackingCode,
            x.ExpiryDate, x.ExpectedQuantity, x.CountedQuantity, x.Note, x.MovementId
        })
    });
    private static IResult Error(string error, int status = 409) => Results.Json(new { error }, statusCode: status);
    private static async Task<IResult> MarkStale(TenantDbContext db, InventoryStockCount count, Guid actor, CancellationToken ct)
    {
        count.Status = InventoryStockCountStatus.Stale; count.Revision++;
        Audit(db, count, actor, "stale");
        await db.SaveChangesAsync(ct);
        return Error($"Bu {(count.LocationId.HasValue ? "rafta" : "depoda")} sayımdan sonra stok hareketi var. Yeniden sayım gerekli.");
    }
    private static void Audit(TenantDbContext db, InventoryStockCount count, Guid actor, string action) =>
        db.AuditEvents.Add(new AuditEvent { TenantId = count.TenantId, UserId = actor, Action = "inventory-stock-count." + action, Resource = count.Id.ToString("D") });

    private static async Task<IResult> Write(ClaimsPrincipal user, TenantDbContext db, CancellationToken ct,
        Func<Guid, Guid, Task<IResult>> apply)
    {
        if (!Identity(user, out var tenant, out var actor)) return Results.Forbid();
        // Count and posting rely on indexed serializable predicates; fail closed for other stores.
        if (!db.Database.IsSqlServer()) return Error("Stok sayımı için SQL Server gereklidir.", 503);
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var result = await apply(tenant, actor);
            await tx.CommitAsync(ct);
            return result;
        }
        catch (StockCountRollbackException e) { return Error(e.Message); }
        catch (DbUpdateConcurrencyException) { return Error("Sayım başka bir işlemde değişti. Kaydı yeniden açın."); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 1205 or 2601 or 2627 })
        { return Error("Eşzamanlı işlem algılandı. Kaydı yeniden açın."); }
        catch (Exception e) when (e is SqlException { Number: 1205 or 1222 }
            or DbUpdateException { InnerException: SqlException { Number: 1222 } }
            or InvalidOperationException { InnerException: SqlException { Number: 1205 or 1222 }
                or DbUpdateException { InnerException: SqlException { Number: 1205 or 1222 } } })
        { return Error("Sayım kapsamı başka bir işlemde kullanılıyor. Tekrar deneyin."); }
    }

    private sealed record StartRequest(Guid Id, Guid WarehouseId, Guid? LocationId);
    private sealed record AddRequest(int Revision, string Code, string? TrackingCode, DateOnly? ExpiryDate);
    private sealed record LineWrite(Guid Id, decimal? CountedQuantity, string? Note);
    private sealed record SaveRequest(int Revision, IReadOnlyList<LineWrite>? Lines);
    private sealed record VersionRequest(int Revision);


    private static Task<IResult> ApproveAsync(Guid id, VersionRequest body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        Write(user, db, ct, async (tenant, actor) =>
        {
            if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenant, ct)) return Results.NotFound();
            var count = await Load(db, tenant, id, ct);
            if (count is null) return Results.NotFound();
            if (count.CreatedBy == actor) return Error("Sayımı yapan kişi kendi sayımını onaylayamaz.", 403);
            if (count.Status == InventoryStockCountStatus.Posted && count.Revision == body.Revision + 1 && count.ReviewedBy == actor)
                return View(count, actor);
            if (count.Status != InventoryStockCountStatus.PendingReview || count.Revision != body.Revision)
                return Error("Bu sayım artık onay beklemiyor. Kaydı yeniden açın.");
            if (await ScopeGuard(db, tenant, count.WarehouseId, count.LocationId, ct) is { } invalidScope) return invalidScope;
            var now = DateTimeOffset.UtcNow;
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(now);
            if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenant, today, ct), "stok sayımı") is { } closed)
                return closed;
            var snapshot = await ReadScope(db, tenant, count.WarehouseId, count.LocationId, count.CutoffAt, ct);
            if (snapshot.Error is not null) return Error(snapshot.Error);
            if (snapshot.Fingerprint != count.MovementFingerprint) return await MarkStale(db, count, actor, ct);
            if (count.Lines.Any(x => x.CountedQuantity is null)) return Error("Boş sayım satırı onaylanamaz.");
            var changes = count.Lines.Where(x => x.CountedQuantity != x.ExpectedQuantity)
                .Select(x => (Line: x, Delta: x.CountedQuantity!.Value - x.ExpectedQuantity)).ToArray();
            if (await ValidateQuantities(db, count, changes, ct) is { } invalid) return invalid;
            var proposed = new List<(InventoryStockCountLine Line, InventoryTransaction Movement, decimal Amount)>();
            foreach (var (line, delta) in changes)
            {
                if (line.TrackingMode != InventoryTrackingMode.None && delta > 0)
                {
                    var history = db.InventoryTransactionTraces.AsNoTracking().Where(x => x.TenantId == tenant
                        && x.StockItemId == line.StockItemId && x.TrackingCode == line.TrackingCode);
                    if (line.TrackingMode == InventoryTrackingMode.Serial && await history.AnyAsync(ct))
                        return Error($"{line.TrackingCode}: önceden kullanılan seri sayımla yeniden giriş yapılamaz; bağlı belgeyi kullanın.");
                    if (line.TrackingMode == InventoryTrackingMode.Lot && await history.AnyAsync(x => x.ExpiryDate != line.ExpiryDate, ct))
                        return Error($"{line.TrackingCode}: lotun son kullanma tarihi değişmiş.");
                }
                var cost = await PurchaseReceiptCosting.WeightedAverageUnitCostBaseAsync(db, tenant, line.StockItemId, today, ct);
                if (cost is null or < 0m) return Error($"{line.ItemCode}: geçerli stok maliyeti bulunamadı; fark kaydedilmedi.");
                decimal amount;
                try { amount = decimal.Round(Math.Abs(delta) * cost.Value, 2, MidpointRounding.AwayFromZero); }
                catch (OverflowException) { return Error("Sayım tutarı muhasebe sınırını aşıyor."); }
                if (amount > 9999999999999999.99m) return Error("Sayım tutarı muhasebe sınırını aşıyor.");
                proposed.Add((line, Movement(count, line, delta, today, cost.Value), amount));
            }

            var valued = proposed.Where(x => x.Amount > 0).ToArray();
            JournalEntry? journal = null;
            if (valued.Length != 0)
            {
                var wanted = valued.Select(x => x.Movement.Direction == InventoryDirection.Receipt ? SurplusMapping : ShortageMapping)
                    .Append(LedgerMappingKeys.InventoryAsset).Distinct().ToArray();
                var accounts = await (from map in db.LedgerAccountMappings.AsNoTracking()
                                      join account in db.LedgerAccounts.AsNoTracking() on new { map.TenantId, Id = map.AccountId } equals new { account.TenantId, account.Id }
                                      where map.TenantId == tenant && account.TenantId == tenant && account.IsActive && wanted.Contains(map.MappingKey)
                                      select new { map.MappingKey, map.AccountId }).ToDictionaryAsync(x => x.MappingKey, x => x.AccountId, ct);
                if (accounts.Count != wanted.Length || accounts.Values.Distinct().Count() != accounts.Count)
                    return Error("Stok ve sayım farkı için ayrı, etkin muhasebe hesapları eşleştirilmelidir. Stok hareketi kaydedilmedi.");
                journal = Journal(count, actor, today, false);
                foreach (var (line, move, amount) in valued)
                {
                    var stock = accounts[LedgerMappingKeys.InventoryAsset];
                    var receipt = move.Direction == InventoryDirection.Receipt;
                    var offset = accounts[receipt ? SurplusMapping : ShortageMapping];
                    AddJournalLine(journal, line.ItemCode, receipt ? stock : offset, amount, 0);
                    AddJournalLine(journal, line.ItemCode, receipt ? offset : stock, 0, amount);
                }
            }
            foreach (var (line, move, _) in proposed) { db.InventoryTransactions.Add(move); line.MovementId = move.Id; }
            if (journal is not null) { db.JournalEntries.Add(journal); count.JournalEntryId = journal.Id; }
            count.Status = InventoryStockCountStatus.Posted; count.ReviewedBy = actor; count.PostedAt = now; count.Revision++;
            Audit(db, count, actor, "posted");
            await db.SaveChangesAsync(ct);
            var posted = await ReadScope(db, tenant, count.WarehouseId, count.LocationId, count.CutoffAt, ct);
            if (posted.Error is not null || posted.Fingerprint is null)
                throw new StockCountRollbackException(posted.Error ?? "Kaydedilen sayım bakiyesi doğrulanamadı.");
            count.PostedFingerprint = posted.Fingerprint;
            await db.SaveChangesAsync(ct);
            return View(count, actor);
        });

    private static Task<IResult> ReverseAsync(Guid id, ReverseRequest body, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        Write(user, db, ct, async (tenant, actor) =>
        {
            if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenant, ct)) return Results.NotFound();
            var count = await Load(db, tenant, id, ct);
            if (count is null) return Results.NotFound();
            if (count.CreatedBy == actor) return Error("Sayımı yapan kişi kendi sayımını geri alamaz.", 403);
            var reason = body.Reason?.Trim() ?? "";
            if (reason.Length is < 3 or > 240) return Error("Geri alma gerekçesi 3–240 karakter olmalıdır.", 400);
            if (count.Status == InventoryStockCountStatus.Reversed && count.Revision == body.Revision + 1)
                return count.ReversedBy == actor && count.ReversalReason == reason ? View(count, actor) : Error("Geri alma isteği önceki gerekçeyle uyuşmuyor.");
            if (count.Status != InventoryStockCountStatus.Posted || count.Revision != body.Revision) return Error("Bu sayım geri alınamaz. Kaydı yeniden açın.");
            if (await ScopeGuard(db, tenant, count.WarehouseId, count.LocationId, ct) is { } invalidScope) return invalidScope;
            var now = DateTimeOffset.UtcNow;
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(now);
            if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenant, today, ct), "stok sayımı ters kaydı") is { } closed)
                return closed;
            var snapshot = await ReadScope(db, tenant, count.WarehouseId, count.LocationId, count.CutoffAt, ct);
            if (snapshot.Error is not null) return Error(snapshot.Error);
            if (snapshot.Fingerprint != count.PostedFingerprint)
                return Error($"Bu {(count.LocationId.HasValue ? "rafta" : "depoda")} sayım onayından sonra hareket var. Sayım geri alınamaz; yeni sayım yapın.");
            var changes = count.Lines.Where(x => x.MovementId != null)
                .Select(x => (Line: x, Delta: x.ExpectedQuantity - x.CountedQuantity!.Value)).ToArray();
            if (await ValidateQuantities(db, count, changes, ct) is { } invalid) return invalid;
            var reversalMoves = new List<InventoryTransaction>();
            foreach (var (line, delta) in changes)
            {
                var original = await db.InventoryTransactions.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenant && x.Id == line.MovementId, ct);
                if (original is null || original.WarehouseId != count.WarehouseId || original.StorageLocationId != count.LocationId
                    || original.StockItemId != line.StockItemId || Signed(original.Direction, original.Quantity) != -delta || original.UnitCostBase is null
                    || await db.InventoryTransactions.AnyAsync(x => x.TenantId == tenant && x.ReversalOfId == original.Id, ct))
                    return Error("Sayımın stok hareketi geri alınamıyor.");
                if (delta > 0 && line.TrackingMode == InventoryTrackingMode.Serial &&
                    await (from tr in db.InventoryTransactionTraces.AsNoTracking()
                           join mv in db.InventoryTransactions.AsNoTracking() on new { tr.TenantId, Id = tr.InventoryTransactionId } equals new { mv.TenantId, mv.Id }
                           where tr.TenantId == tenant && tr.StockItemId == line.StockItemId && tr.TrackingCode == line.TrackingCode
                           select (decimal?)(mv.Direction == InventoryDirection.Receipt ? tr.Quantity : -tr.Quantity)).SumAsync(ct) > 0)
                    return Error($"{line.TrackingCode}: seri başka bir stok hareketinde kullanılmaktadır.");
                var reversal = Movement(count, line, delta, today, original.UnitCostBase.Value);
                reversal.ReversalOfId = original.Id;
                reversal.Description = $"Stok sayımı ters kayıt · {count.Id:N}";
                reversalMoves.Add(reversal);
            }
            JournalEntry? reversing = null;
            if (count.JournalEntryId is { } journalId)
            {
                var posted = await db.JournalEntries.AsNoTracking().Include(x => x.Lines).SingleOrDefaultAsync(x =>
                    x.TenantId == tenant && x.Id == journalId && x.SourceType == Source && x.SourceId == count.Id, ct);
                if (posted is null || posted.Lines.Count < 2) return Error("Sayımın muhasebe fişi bulunamadı.");
                var used = posted.Lines.Select(x => x.AccountId).Distinct().ToArray();
                if (await db.LedgerAccounts.CountAsync(x => x.TenantId == tenant && x.IsActive && used.Contains(x.Id), ct) != used.Length)
                    return Error("Ters fişin kullandığı muhasebe hesapları etkin değil.");
                reversing = Journal(count, actor, today, true);
                foreach (var line in posted.Lines.OrderBy(x => x.LineNumber))
                    AddJournalLine(reversing, line.Description, line.AccountId, line.Credit, line.Debit);
            }
            db.InventoryTransactions.AddRange(reversalMoves);
            if (reversing is not null) { db.JournalEntries.Add(reversing); count.ReversalJournalEntryId = reversing.Id; }
            count.Status = InventoryStockCountStatus.Reversed; count.ReversedAt = now; count.ReversedBy = actor; count.ReversalReason = reason; count.Revision++;
            Audit(db, count, actor, "reversed");
            await db.SaveChangesAsync(ct);
            return View(count, actor);
        });

    private static async Task<IResult?> ValidateQuantities(TenantDbContext db, InventoryStockCount count,
        IReadOnlyList<(InventoryStockCountLine Line, decimal Delta)> changes, CancellationToken ct)
    {
        foreach (var group in changes.GroupBy(x => x.Line.StockItemId))
        {
            var tenant = count.TenantId; var stockId = group.Key;
            var item = await db.StockItems.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenant && x.Id == stockId && x.IsActive, ct);
            if (item is null || group.Any(x => x.Line.TrackingMode != item.TrackingMode || x.Line.UnitCode != item.UnitCode))
                return Error("Sayım satırındaki stok kartı, birim veya izleme türü değişmiş.");
            if (!group.Any(x => x.Delta < 0)) continue;
            var current = await db.InventoryTransactions.AsNoTracking()
                .Where(x => x.TenantId == tenant && x.WarehouseId == count.WarehouseId && x.StockItemId == stockId)
                .SumAsync(x => (decimal?)(x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity), ct) ?? 0;
            var reserved = await db.SalesOrderReservations.AsNoTracking()
                .Where(x => x.TenantId == tenant && x.WarehouseId == count.WarehouseId && x.Status == SalesOrderReservationStatus.Active && x.OrderLine.StockItemId == stockId)
                .SumAsync(x => (decimal?)(x.Quantity - x.FulfilledQuantity), ct) ?? 0;
            if (current + group.Sum(x => x.Delta) < reserved)
                return Error($"{item.Code}: sayım farkı, satış siparişlerine ayrılmış miktarı düşüremez.");
        }
        return null;
    }

    private static InventoryTransaction Movement(InventoryStockCount count, InventoryStockCountLine line, decimal delta, DateOnly date, decimal cost)
    {
        var qty = Math.Abs(delta);
        return new InventoryTransaction
        {
            TenantId = count.TenantId, WarehouseId = count.WarehouseId, StorageLocationId = count.LocationId,
            StockItemId = line.StockItemId, EntryDate = date, Quantity = qty, EnteredQuantity = qty, EnteredUnitCode = line.UnitCode,
            Direction = delta > 0 ? InventoryDirection.Receipt : InventoryDirection.Issue, UnitCostBase = cost,
            Description = $"Stok sayımı · {count.Id:N}",
            Tracking = line.TrackingMode == InventoryTrackingMode.None ? [] :
                [new InventoryTransactionTrace { TenantId = count.TenantId, StockItemId = line.StockItemId,
                    TrackingMode = line.TrackingMode, TrackingCode = line.TrackingCode, ExpiryDate = line.ExpiryDate, Quantity = qty }]
        };
    }

    private static JournalEntry Journal(InventoryStockCount count, Guid actor, DateOnly date, bool reverse) => new()
    {
        TenantId = count.TenantId, Code = $"SS-{count.Id:N}" + (reverse ? "-T" : ""), SourceId = count.Id,
        SourceType = Source + (reverse ? "Reversal" : ""), EntryDate = date, CreatedByUserId = actor,
        Description = reverse ? "Stok sayımı ters fişi" : "Stok sayım farkı"
    };
    private static void AddJournalLine(JournalEntry journal, string label, Guid account, decimal debit, decimal credit) =>
        journal.Lines.Add(new JournalEntryLine { TenantId = journal.TenantId, JournalEntryId = journal.Id, LineNumber = journal.Lines.Count + 1,
            Description = label, AccountId = account, Debit = debit, Credit = credit });

    private sealed record ReverseRequest(int Revision, string? Reason);
    private sealed class StockCountRollbackException(string message) : Exception(message);
}
