using System.Data;
using System.Text.Json;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;

namespace AIERP.Api;

public static class WarehouseLocationEndpoints
{
    public static RouteGroupBuilder MapWarehouseLocationEndpoints(this RouteGroupBuilder warehouses)
    {
        warehouses.MapGet("/{warehouseId:guid}/locations", async (Guid warehouseId, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            if (!await db.Warehouses.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == warehouseId)) return Results.NotFound();
            var items = await db.WarehouseLocations.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId)
                .OrderBy(x => x.Code).Select(x => new WarehouseLocationView(x.Id, x.WarehouseId, x.Code, x.Name, x.ParentLocationId, x.IsActive, x.RowVersion)).ToListAsync();
            return Results.Ok(items);
        });

        warehouses.MapPost("/{warehouseId:guid}/locations", async (Guid warehouseId, WarehouseLocationWriteRequest request, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId) || principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var errors = InventoryValidation.Validate(request);
            if (errors is not null) return Results.ValidationProblem(errors);
            var warehouse = await db.Warehouses.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == warehouseId);
            if (warehouse is null) return Results.NotFound();
            if (!warehouse.IsActive) return Results.Conflict(new { error = "Pasif depoya konum eklenemez." });
            var code = request.Code!.Trim().ToUpperInvariant();
            if (await db.WarehouseLocations.AnyAsync(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.Code == code))
                return Results.Conflict(new { error = "Bu konum kodu bu depoda zaten kullanılıyor." });
            if (request.ParentLocationId is { } parentId && !await db.WarehouseLocations.AnyAsync(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.Id == parentId && x.IsActive))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["parentLocationId"] = ["Üst konum aynı etkin depoda bulunmalıdır."] });
            var location = new WarehouseLocation { TenantId = tenantId, WarehouseId = warehouseId, ParentLocationId = request.ParentLocationId,
                Code = code, Name = request.Name!.Trim() };
            db.WarehouseLocations.Add(location);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "warehouse-location.created", Resource = $"{warehouse.Code}/{code}" });
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Results.Conflict(new { error = "Bu konum kodu bu depoda zaten kullanılıyor." }); }
            return Results.Created($"/api/warehouses/{warehouseId}/locations/{location.Id}",
                new WarehouseLocationView(location.Id, location.WarehouseId, location.Code, location.Name, location.ParentLocationId, location.IsActive, location.RowVersion));
        });

        warehouses.MapPost("/{warehouseId:guid}/locations/bulk", CreateBulkAsync);

        warehouses.MapPut("/{warehouseId:guid}/locations/{locationId:guid}", async (Guid warehouseId, Guid locationId, WarehouseLocationUpdateRequest request, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId) || principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
            var errors = InventoryValidation.Validate(request);
            if (errors is not null) return Results.ValidationProblem(errors);
            await using var transaction = await db.Database.BeginTransactionAsync();
            var location = await db.WarehouseLocations.FromSqlInterpolated($"SELECT * FROM [dbo].[WarehouseLocations] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [WarehouseId] = {warehouseId} AND [Id] = {locationId}").SingleOrDefaultAsync();
            if (location is null) return Results.NotFound();
            if (!location.RowVersion.SequenceEqual(request.RowVersion!)) return Results.Conflict(new { error = "Konum başka bir işlemde değiştirildi. Güncel kaydı yükleyip yeniden deneyin." });
            if (request.ParentLocationId == location.Id) return Results.ValidationProblem(new Dictionary<string, string[]> { ["parentLocationId"] = ["Konum kendisinin üst konumu olamaz."] });
            if (request.ParentLocationId is { } parentId)
            {
                var parent = await db.WarehouseLocations.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.Id == parentId && x.IsActive);
                if (parent is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["parentLocationId"] = ["Üst konum aynı etkin depoda bulunmalıdır."] });
                var visited = new HashSet<Guid> { location.Id };
                var ancestorId = parent.ParentLocationId;
                while (ancestorId is { } currentId)
                {
                    if (!visited.Add(currentId)) return Results.Conflict(new { error = "Konum ağacında döngü bulundu." });
                    ancestorId = await db.WarehouseLocations.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.Id == currentId)
                        .Select(x => x.ParentLocationId).SingleOrDefaultAsync();
                }
            }
            var code = request.Code!.Trim().ToUpperInvariant();
            if (await db.WarehouseLocations.AnyAsync(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.Code == code && x.Id != locationId))
                return Results.Conflict(new { error = "Bu konum kodu bu depoda zaten kullanılıyor." });
            if (!request.IsActive && location.IsActive)
            {
                if (await db.WarehouseLocations.AnyAsync(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.ParentLocationId == locationId && x.IsActive))
                    return Results.Conflict(new { error = "Etkin alt konumları bulunan konum devre dışı bırakılamaz." });
                var balance = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.StorageLocationId == locationId)
                    .GroupBy(x => x.StockItemId).Select(g => g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity)).FirstOrDefaultAsync(x => x != 0m);
                if (balance != 0m) return Results.Conflict(new { error = "Stok bakiyesi sıfır olmadan konum devre dışı bırakılamaz.", currentBalance = balance });
            }
            location.Code = code; location.Name = request.Name!.Trim(); location.ParentLocationId = request.ParentLocationId; location.IsActive = request.IsActive;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = GetUserId(principal), Action = "warehouse-location.updated", Resource = $"{warehouseId:N}/{location.Code}" });
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateException ex) when (IsUniqueViolation(ex)) { return Results.Conflict(new { error = "Bu konum kodu bu depoda zaten kullanılıyor." }); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Konum eşzamanlı olarak değiştirildi. Güncel kaydı yükleyip yeniden deneyin." }); }
            await transaction.CommitAsync();
            return Results.Ok(new WarehouseLocationView(location.Id, location.WarehouseId, location.Code, location.Name, location.ParentLocationId, location.IsActive, location.RowVersion));
        });

        warehouses.MapGet("/{warehouseId:guid}/locations/{locationId:guid}/balances", async (Guid warehouseId, Guid locationId, DateOnly? asOfDate, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var location = await db.WarehouseLocations.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.Id == locationId)
                .Select(x => new { x.Id, x.WarehouseId, x.Code, x.Name }).SingleOrDefaultAsync();
            if (location is null) return Results.NotFound();
            var cutoff = asOfDate ?? BusinessDate.Today;
            // Sums first, then the stock cards: SQL Server cannot translate a GroupBy followed by a Join (500 on live).
            var sums = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId
                    && x.StorageLocationId == locationId && x.EntryDate <= cutoff)
                .GroupBy(x => x.StockItemId).Select(g => new { StockItemId = g.Key, Quantity = g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) })
                .Where(x => x.Quantity != 0m).ToListAsync();
            var ids = sums.Select(x => x.StockItemId).ToList();
            var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.Id))
                .Select(x => new { x.Id, x.Code, x.Name, x.UnitCode }).ToDictionaryAsync(x => x.Id);
            var balances = sums.Where(x => items.ContainsKey(x.StockItemId))
                .Select(x => { var item = items[x.StockItemId]; return new WarehouseLocationBalanceView(item.Id, item.Code, item.Name, item.UnitCode, x.Quantity); })
                .OrderBy(x => x.StockItemCode, StringComparer.Ordinal).ToList();
            return Results.Ok(new { location.Id, location.WarehouseId, location.Code, location.Name, asOfDate = cutoff, items = balances });
        });

        warehouses.MapGet("/{warehouseId:guid}/location-reconciliation", async (Guid warehouseId, DateOnly? asOfDate, ClaimsPrincipal principal, TenantDbContext db) =>
        {
            if (!TryGetTenantId(principal, out var tenantId)) return Results.Forbid();
            var warehouse = await db.Warehouses.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == warehouseId)
                .Select(x => new { x.Id, x.Code, x.Name }).SingleOrDefaultAsync();
            if (warehouse is null) return Results.NotFound();
            var cutoff = asOfDate ?? BusinessDate.Today;
            var balances = await db.InventoryTransactions.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.EntryDate <= cutoff)
                .GroupBy(x => x.StockItemId)
                .Select(group => new
                {
                    StockItemId = group.Key,
                    WarehouseQuantity = group.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity),
                    LocatedQuantity = group.Sum(x => x.StorageLocationId != null
                        ? (x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) : 0m),
                    UnlocatedQuantity = group.Sum(x => x.StorageLocationId == null
                        ? (x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) : 0m)
                })
                .Where(x => x.UnlocatedQuantity != 0m)
                .Join(db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId), balance => balance.StockItemId, item => item.Id,
                    (balance, item) => new { Balance = balance, Item = item })
                .OrderBy(x => x.Item.Code)
                .Select(x => new WarehouseLocationReconciliationItemView(x.Item.Id, x.Item.Code, x.Item.Name, x.Item.UnitCode,
                    x.Balance.WarehouseQuantity, x.Balance.LocatedQuantity, x.Balance.UnlocatedQuantity))
                .ToListAsync();
            return Results.Ok(new { warehouse.Id, warehouse.Code, warehouse.Name, asOfDate = cutoff, items = balances });
        });
        return warehouses;
    }

    private static async Task<IResult> CreateBulkAsync(
        Guid warehouseId, WarehouseLocationBulkRequest request, ClaimsPrincipal principal, TenantDbContext db, CancellationToken ct)
    {
        if (!TryGetTenantId(principal, out var tenantId) || principal.FindFirstValue("role") != "TenantAdmin") return Results.Forbid();
        if (request.Items is not { Length: >= 1 and <= 200 } items)
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["items"] = ["1 ile 200 arasında konum girilmelidir."] });

        var errors = new Dictionary<string, string[]>();
        var incomingByCode = new Dictionary<string, int>(StringComparer.Ordinal);
        var codes = new string[items.Length];
        var parents = new int?[items.Length];
        static string Key(int index, string field) => $"items[{index}].{field}";
        for (var i = 0; i < items.Length; i++)
        {
            if (items[i] is not { } item)
            {
                errors[$"items[{i}]"] = ["Konum bilgisi zorunludur."];
                continue;
            }
            var rowErrors = InventoryValidation.Validate(new WarehouseLocationWriteRequest(item.Code, item.Name, item.ParentLocationId));
            if (rowErrors is not null)
                foreach (var (field, messages) in rowErrors)
                    errors[Key(i, field)] = messages;
            if (item.ParentCode is not null && (string.IsNullOrWhiteSpace(item.ParentCode) || item.ParentCode.Trim().Length > 40))
                errors[Key(i, "parentCode")] = ["Üst konum kodu boş olamaz ve en fazla 40 karakter olabilir."];
            if (item.ParentCode is not null && item.ParentLocationId is not null)
                errors[Key(i, "parentCode")] = ["Üst konum için yalnızca bir seçim yapılabilir."];
            if (errors.ContainsKey(Key(i, "code"))) continue;
            codes[i] = item.Code!.Trim().ToUpperInvariant();
            if (!incomingByCode.TryAdd(codes[i], i))
            {
                errors[Key(i, "code")] = ["Bu konum kodu aynı listede birden fazla kez kullanılıyor."];
                errors[Key(incomingByCode[codes[i]], "code")] = errors[Key(i, "code")];
            }
        }
        if (errors.Count != 0) return Results.ValidationProblem(errors);

        for (var i = 0; i < items.Length; i++)
        {
            if (items[i]!.ParentCode is not { } parentCode) continue;
            if (!incomingByCode.TryGetValue(parentCode.Trim().ToUpperInvariant(), out var parent))
                errors[Key(i, "parentCode")] = ["Üst konum kodu bu listedeki yeni konumlardan biri olmalıdır."];
            else if (parent == i)
                errors[Key(i, "parentCode")] = ["Konum kendisinin üst konumu olamaz."];
            else
                parents[i] = parent;
        }
        if (errors.Count != 0) return Results.ValidationProblem(errors);

        var visit = new byte[items.Length];
        var order = new List<int>(items.Length);
        bool Sort(int index)
        {
            if (visit[index] == 2) return true;
            if (visit[index] == 1) return false;
            visit[index] = 1;
            if (parents[index] is { } parent && !Sort(parent)) return false;
            visit[index] = 2;
            order.Add(index);
            return true;
        }
        for (var i = 0; i < items.Length; i++)
            if (!Sort(i))
                errors[Key(i, "parentCode")] = ["Üst konum ilişkisi döngü oluşturamaz."];
        if (errors.Count != 0) return Results.ValidationProblem(errors);

        try
        {
            // Keep the active warehouse/parent rows stable through the write. Missing codes are
            // not range-locked: the unique index, plus rollback, handles concurrent inserts.
            await using var transaction = db.Database.IsRelational()
                ? await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct)
                : null;
            var warehouse = await db.Warehouses.AsNoTracking()
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == warehouseId, ct);
            if (warehouse is null) return Results.NotFound();
            if (!warehouse.IsActive) return Results.Conflict(new { error = "Pasif depoya konum eklenemez." });

            if (await CheckFirstBulkLocationAsync(db, tenantId, warehouseId, ct) is { } blocked) return blocked;

            var parentIds = items.Where(item => item!.ParentLocationId.HasValue).Select(item => item!.ParentLocationId!.Value).Distinct().ToArray();
            if (parentIds.Length != 0)
            {
                var activeParents = (await db.WarehouseLocations.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.IsActive && parentIds.Contains(x.Id))
                    .Select(x => x.Id).ToListAsync(ct)).ToHashSet();
                for (var i = 0; i < items.Length; i++)
                    if (items[i]!.ParentLocationId is { } parentId && !activeParents.Contains(parentId))
                        errors[Key(i, "parentLocationId")] = ["Üst konum aynı etkin depoda bulunmalıdır."];
                if (errors.Count != 0) return Results.ValidationProblem(errors);
            }

            if (db.Database.IsSqlServer())
            {
                // Check the submitted codes with the authoritative SQL collation in one round trip.
                // All request content, warehouse and tenant IDs are bound parameters.
                var checks = await db.Database.SqlQuery<BulkCodeCheck>($"""
                    SELECT CONVERT(int, input.[key]) AS [Index],
                        CAST(CASE WHEN EXISTS (
                            SELECT 1 FROM OPENJSON({JsonSerializer.Serialize(codes)}) AS other
                            WHERE other.[key] <> input.[key] AND other.[value] COLLATE DATABASE_DEFAULT = input.[value] COLLATE DATABASE_DEFAULT
                        ) THEN 1 ELSE 0 END AS bit) AS [Repeated],
                        CAST(CASE WHEN EXISTS (
                            SELECT 1 FROM [dbo].[WarehouseLocations] AS stored
                            WHERE stored.[TenantId] = {tenantId} AND stored.[WarehouseId] = {warehouseId}
                                AND stored.[Code] = CONVERT(nvarchar(40), input.[value]) COLLATE DATABASE_DEFAULT
                        ) THEN 1 ELSE 0 END AS bit) AS [InWarehouse]
                    FROM OPENJSON({JsonSerializer.Serialize(codes)}) AS input
                    """).ToListAsync(ct);
                foreach (var check in checks.Where(x => x.Repeated))
                    errors[Key(check.Index, "code")] = ["Bu konum kodu aynı listede birden fazla kez kullanılıyor."];
                if (errors.Count != 0) return Results.ValidationProblem(errors);
                foreach (var check in checks.Where(x => x.InWarehouse))
                    errors[Key(check.Index, "code")] = ["Bu konum kodu bu depoda zaten kullanılıyor."];
            }
            else
            {
                var existing = await db.WarehouseLocations.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && codes.Contains(x.Code))
                    .Select(x => x.Code).ToListAsync(ct);
                foreach (var code in existing)
                    errors[Key(incomingByCode[code], "code")] = ["Bu konum kodu bu depoda zaten kullanılıyor."];
            }
            if (errors.Count != 0) return Results.ValidationProblem(errors, statusCode: StatusCodes.Status409Conflict);

            var locations = items.Select((item, index) => new WarehouseLocation
            {
                TenantId = tenantId, WarehouseId = warehouseId, ParentLocationId = item!.ParentLocationId,
                Code = codes[index], Name = item.Name!.Trim()
            }).ToArray();
            // Explicit IDs are available for every row, including when a child preceded its parent.
            foreach (var index in order)
                if (parents[index] is { } parent)
                    locations[index].ParentLocationId = locations[parent].Id;
            db.WarehouseLocations.AddRange(order.Select(index => locations[index]));
            var userId = GetUserId(principal);
            db.AuditEvents.AddRange(locations.Select(location => new AuditEvent
            {
                TenantId = tenantId, UserId = userId, Action = "warehouse-location.created", Resource = $"{warehouse.Code}/{location.Code}"
            }));
            await db.SaveChangesAsync(ct);
            if (transaction is not null) await transaction.CommitAsync(ct);

            var created = locations.Select(x => new WarehouseLocationView(x.Id, x.WarehouseId, x.Code, x.Name, x.ParentLocationId, x.IsActive, x.RowVersion)).ToArray();
            return Results.Created($"/api/warehouses/{warehouseId}/locations", new { created });
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            return Results.Conflict(new { error = "Konum kodlarından en az biri bu depoda zaten kullanılıyor. Hiçbir konum eklenmedi." });
        }
        catch (Exception ex) when (ex is SqlException { Number: 1205 or 1222 }
            or DbUpdateException { InnerException: SqlException { Number: 1205 or 1222 } }
            or InvalidOperationException { InnerException: SqlException { Number: 1205 or 1222 }
                or DbUpdateException { InnerException: SqlException { Number: 1205 or 1222 } } })
        {
            return Results.Conflict(new { error = "Depo konumları eşzamanlı olarak değiştirildi. Listeyi yenileyip yeniden deneyin." });
        }
    }

    private static async Task<IResult?> CheckFirstBulkLocationAsync(
        TenantDbContext db, Guid tenantId, Guid warehouseId, CancellationToken ct)
    {
        var locations = db.WarehouseLocations.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId);
        if (await locations.AnyAsync(ct)) return null;

        // This path changes the warehouse's count scope. Use serializable key/range reads
        // (through the surrounding write transaction) without locking established rack
        // warehouses across all bulk operations. Stock-count creation already uses serializable.
        var counts = db.InventoryStockCounts.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.LocationId == null);
        var unlocated = db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == warehouseId && x.StorageLocationId == null);
        var traces = db.InventoryTransactionTraces.AsNoTracking().Where(x => x.TenantId == tenantId);
        if (db.Database.IsSqlServer())
        {
            if (await db.WarehouseLocations.FromSqlInterpolated(
                    $"SELECT * FROM [dbo].[WarehouseLocations] WITH (HOLDLOCK) WHERE [TenantId] = {tenantId} AND [WarehouseId] = {warehouseId}")
                    .AsNoTracking().AnyAsync(ct))
                return null;
            counts = db.InventoryStockCounts.FromSqlInterpolated(
                $"SELECT * FROM [dbo].[InventoryStockCounts] WITH (HOLDLOCK) WHERE [TenantId] = {tenantId} AND [WarehouseId] = {warehouseId} AND [LocationId] IS NULL")
                .AsNoTracking();
            unlocated = db.InventoryTransactions.FromSqlInterpolated(
                $"SELECT * FROM [dbo].[InventoryTransactions] WITH (HOLDLOCK) WHERE [TenantId] = {tenantId} AND [WarehouseId] = {warehouseId} AND [StorageLocationId] IS NULL")
                .AsNoTracking();
            traces = db.InventoryTransactionTraces.FromSqlInterpolated(
                $"SELECT * FROM [dbo].[InventoryTransactionTraces] WITH (HOLDLOCK) WHERE [TenantId] = {tenantId}")
                .AsNoTracking();
        }

        if (await counts.AnyAsync(x => x.Status == InventoryStockCountStatus.Draft || x.Status == InventoryStockCountStatus.PendingReview, ct))
            return Results.Conflict(new { error = "Bu depoda açık bir tüm depo sayımı var. İlk rafı eklemeden önce sayımı tamamlayın veya iptal edin." });

        var hasUnlocatedStock = await unlocated.GroupBy(x => x.StockItemId)
            .AnyAsync(g => g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) != 0m, ct);
        // A net-zero item can still have a nonzero balance in individual lots or serials.
        if (!hasUnlocatedStock)
        {
            var traceMoves = from movement in unlocated
                             join trace in traces on new { movement.TenantId, Id = movement.Id }
                                 equals new { trace.TenantId, Id = trace.InventoryTransactionId }
                             select new { trace.StockItemId, trace.TrackingMode, trace.TrackingCode, trace.Quantity, movement.Direction };
            hasUnlocatedStock = await traceMoves.GroupBy(x => new { x.StockItemId, x.TrackingMode, x.TrackingCode })
                .AnyAsync(g => g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) != 0m, ct);
        }
        return hasUnlocatedStock
            ? Results.Conflict(new { error = "Depoda konumu boş stok bakiyesi var. Mevcut stoklar için güvenli konumlandırma tamamlanmadan ilk raf eklenemez." })
            : null;
    }

    public sealed record WarehouseLocationBulkRequest(WarehouseLocationBulkItem?[]? Items);
    public sealed record WarehouseLocationBulkItem(string? Code, string? Name, Guid? ParentLocationId = null, string? ParentCode = null);
    private sealed record BulkCodeCheck(int Index, bool Repeated, bool InWarehouse);

    private static bool TryGetTenantId(ClaimsPrincipal principal, out Guid tenantId)
        => Guid.TryParse(principal.FindFirstValue("tenant_id"), out tenantId);
    private static Guid? GetUserId(ClaimsPrincipal principal)
        => Guid.TryParse(principal.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id) ? id : null;
    private static bool IsUniqueViolation(DbUpdateException exception)
        => exception.InnerException is SqlException { Number: 2601 or 2627 };
}
