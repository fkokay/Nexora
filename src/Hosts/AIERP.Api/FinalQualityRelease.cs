using System.Security.Claims;
using System.Security.Cryptography;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

internal static class FinalQualityRelease
{
    private const string Root = "/api/manufacturing/quality-inspections";
    private const string Route = Root + "/{id:guid}/quarantine";

    internal static void Map(RouteGroupBuilder group)
    {
        group.MapPost("/{id:guid}/quarantine/approve", ApproveAsync);
        group.MapPost("/{id:guid}/quarantine/release", ReleaseAsync);
    }

    internal static async Task<object?> DescribeAsync(TenantDbContext db, ManufacturingQualityInspection row,
        ClaimsPrincipal principal, IPlatformPermissionAuthorizer permissions, CancellationToken ct)
    {
        if (!IsHold(row) || !Identity(principal, out var actor, out var role)) return null;
        var approved = await db.ManufacturingQuarantineReleases.AsNoTracking().SingleOrDefaultAsync(
            x => x.TenantId == row.TenantId && x.InspectionId == row.Id, ct);
        var details = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == row.TenantId &&
                x.InventoryTransferId == row.QuarantineTransferId && x.Direction == InventoryDirection.Receipt)
            .SelectMany(x => x.Tracking).OrderBy(x => x.TrackingCode).Select(x =>
                new { x.TrackingCode, x.Quantity, x.ExpiryDate }).ToArrayAsync(ct);
        var releaseCode = approved?.ReleaseTransferId is Guid transferId
            ? await db.InventoryTransfers.AsNoTracking().Where(x => x.TenantId == row.TenantId && x.Id == transferId)
                .Select(x => x.Code).SingleOrDefaultAsync(ct) : null;
        var canApprove = approved is null && await Can(permissions, row.TenantId, actor, role, row.Id, "approve", ct);
        var canRelease = approved is { ReleaseTransferId: null } && approved.ReinspectedByUserId != actor &&
            await Can(permissions, row.TenantId, actor, role, row.Id, "release", ct) &&
            await Can(permissions, row.TenantId, actor, role, row.QuarantineTransferId!.Value, "transfer", ct);
        return new { canApprove, canRelease, tracking = details, reinspectedAt = approved?.ReinspectedAt, reinspectionReason = approved?.ReinspectionReason,
            releasedAt = approved?.ReleasedAt, releaseReason = approved?.ReleaseReason, releaseTransferId = approved?.ReleaseTransferId, releaseTransferCode = releaseCode,
            releaseRowVersion = approved?.RowVersion };
    }

    private static async Task<IResult> ApproveAsync(Guid id, QualityReinspectionRequest request, ClaimsPrincipal user,
        TenantDbContext db, CancellationToken ct)
    {
        if (!TryTenant(user, out var tenant) || !Identity(user, out var actor, out _)) return Results.Forbid();
        var reason = ValidReason(request.Reason);
        if (!request.AllPassed || reason is null)
            return Results.BadRequest(new { error = "Partinin tamamı uygun bulunduğunda yeniden muayene gerekçesini girin (1–500 karakter)." });
        if (!db.Database.IsSqlServer()) return Conflict("Karantina işlemi için işlem destekleyen stok veritabanı gerekir.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenant, ct)) return Results.NotFound();
        var row = await LockInspection(db, tenant, id, ct);
        if (row is null) return Results.NotFound();
        if (!IsHold(row) || !SameVersion(row.RowVersion, request.RowVersion)) return Conflict("Güncel kapalı karantina kaydı gerekli.");
        var prior = await db.ManufacturingQuarantineReleases.SingleOrDefaultAsync(x => x.TenantId == tenant && x.InspectionId == id, ct);
        if (prior is not null)
            return prior.ReinspectedByUserId == actor && prior.ReinspectionReason == reason
                ? Results.Ok(new { releaseRowVersion = prior.RowVersion, prior.ReinspectedAt })
                : Conflict("Bu parti için uygunluk onayı zaten kaydedilmiş.");
        // Reinspection covers the original, still-held batch only, never newly selected stock.
        var (origin, error) = await ValidOriginAsync(db, row, ct);
        if (origin is null) return Conflict(error!);
        var approval = new ManufacturingQuarantineRelease { TenantId = tenant, InspectionId = id, ReinspectedByUserId = actor,
            ReinspectedAt = DateTimeOffset.UtcNow, ReinspectionReason = reason, RowVersion = RandomNumberGenerator.GetBytes(8) };
        db.ManufacturingQuarantineReleases.Add(approval);
        Audit(db, tenant, actor, "quarantine-reinspection-approved", $"{row.Code}: {reason}");
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return Conflict("Yeniden muayene kaydedilemedi; kayıt değişmedi."); }
        await tx.CommitAsync(ct);
        return Results.Ok(new { releaseRowVersion = approval.RowVersion, approval.ReinspectedAt });
    }

    private static async Task<IResult> ReleaseAsync(Guid id, QualityReleaseRequest request, ClaimsPrincipal user,
        TenantDbContext db, IPlatformPermissionAuthorizer permissions, CancellationToken ct)
    {
        if (!TryTenant(user, out var tenant) || !Identity(user, out var actor, out var role)) return Results.Forbid();
        var reason = ValidReason(request.Reason);
        if (!request.Confirmed || request.RequestId == Guid.Empty || reason is null)
            return Results.BadRequest(new { error = "Serbest bırakmayı doğrulayın ve gerekçe girin (1–500 karakter)." });
        if (!db.Database.IsSqlServer()) return Conflict("Karantina işlemi için işlem destekleyen stok veritabanı gerekir.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenant, ct)) return Results.NotFound();
        var row = await LockInspection(db, tenant, id, ct);
        if (row is null) return Results.NotFound();
        if (!IsHold(row)) return Conflict("Güncel kapalı karantina kaydı gerekli.");
        if (!await Can(permissions, tenant, actor, role, row.QuarantineTransferId!.Value, "transfer", ct)) return Results.Forbid();
        var approved = await db.ManufacturingQuarantineReleases.FromSqlInterpolated(
            $"SELECT * FROM [dbo].[ManufacturingQuarantineReleases] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenant} AND [InspectionId] = {id}").SingleOrDefaultAsync(ct);
        if (approved is null) return Conflict("Tam parti için uygun yeniden muayene onayı gerekiyor.");
        if (approved.ReinspectedByUserId == actor) return Results.Forbid();
        if (approved.ReleaseTransferId is Guid previous)
        {
            if (approved.ReleaseRequestId != request.RequestId || approved.ReleaseReason != reason || approved.ReleasedByUserId != actor)
                return Conflict("Bu karantina partisi zaten serbest bırakıldı.");
            var previousCode = await db.InventoryTransfers.AsNoTracking().Where(x => x.TenantId == tenant && x.Id == previous)
                .Select(x => x.Code).SingleAsync(ct);
            return Results.Ok(new { releaseTransferId = previous, releaseTransferCode = previousCode });
        }
        if (!SameVersion(approved.RowVersion, request.RowVersion)) return Conflict("Yeniden muayene kaydı değişti; yenileyin.");
        var date = BusinessDate.Today;
        if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
            await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenant, date, ct), "karantinadan serbest bırakma") is { } closed)
            return closed;
        var (origin, error) = await ValidOriginAsync(db, row, ct);
        if (origin is null) return Conflict(error!);
        var normal = await InventoryTransferLocks.Warehouse(db, tenant, origin.Source.WarehouseId).SingleOrDefaultAsync(ct);
        if (normal is not { IsActive: true, IsQualityQuarantine: false }) return Conflict("Özgün üretim deposu artık aktif değil.");
        if (origin.Source.StorageLocationId is Guid locationId)
        {
            var location = await db.WarehouseLocations.FromSqlInterpolated(
                $"SELECT * FROM [dbo].[WarehouseLocations] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenant} AND [Id] = {locationId}").SingleOrDefaultAsync(ct);
            if (location is null || !location.IsActive || location.WarehouseId != normal.Id) return Conflict("Özgün üretim rafı artık aktif veya bu depoya ait değil.");
        }
        if (origin.Incoming.Tracking.Any(x => x.ExpiryDate < date)) return Conflict("Son kullanma tarihi geçmiş lot serbest bırakılamaz.");
        var stock = await db.StockItems.FromSqlInterpolated(
            $"SELECT * FROM [dbo].[StockItems] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenant} AND [Id] = {row.StockItemId}").SingleOrDefaultAsync(ct);
        if (stock is not { IsActive: true } || (stock.TrackingMode == InventoryTrackingMode.None) != (origin.Incoming.Tracking.Count == 0)
            || origin.Incoming.Tracking.Any(x => x.TrackingMode != stock.TrackingMode))
            return Conflict("Mamul stok kartı veya izleme türü artık uygun değil.");

        var code = await TenantDocumentNumbering.NextAsync(db, tenant, TenantDocumentNumbering.Internal.InventoryTransfer, null, date, ct);
        var transfer = new InventoryTransfer { TenantId = tenant, FromWarehouseId = origin.Incoming.WarehouseId,
            ToWarehouseId = normal.Id, Code = code, RequestId = request.RequestId, TransferDate = date, ProjectId = origin.Incoming.ProjectId };
        db.InventoryTransfers.Add(transfer);
        InventoryTransaction Movement(InventoryDirection direction, Guid warehouse, Guid? location) => new()
        {
            TenantId = tenant, WarehouseId = warehouse, StorageLocationId = location, StockItemId = row.StockItemId,
            ProjectId = origin.Incoming.ProjectId, InventoryTransfer = transfer, Direction = direction, EntryDate = date,
            Quantity = origin.Incoming.Quantity, UnitCostBase = origin.Incoming.UnitCostBase, CostPending = origin.Incoming.CostPending,
            Description = $"Karantinadan serbest bırakma {row.Code} ({code})",
            Tracking = origin.Incoming.Tracking.Select(x => new InventoryTransactionTrace { TenantId = tenant,
                StockItemId = x.StockItemId, TrackingMode = x.TrackingMode, TrackingCode = x.TrackingCode,
                ExpiryDate = x.ExpiryDate, Quantity = x.Quantity }).ToList(),
        };
        db.InventoryTransactions.AddRange(Movement(InventoryDirection.Issue, origin.Incoming.WarehouseId, null),
            Movement(InventoryDirection.Receipt, normal.Id, origin.Source.StorageLocationId));
        approved.ReleaseRequestId = request.RequestId;
        approved.ReleaseTransferId = transfer.Id;
        approved.ReleaseReason = reason;
        approved.ReleasedAt = DateTimeOffset.UtcNow;
        approved.ReleasedByUserId = actor;
        approved.RowVersion = RandomNumberGenerator.GetBytes(8);
        Audit(db, tenant, actor, "quarantine-released", $"{row.Code}: {origin.Transfer.Code} > {code}: {reason}");
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { return Conflict("Serbest bırakma kaydedilemedi; stok karantinada kaldı."); }
        await tx.CommitAsync(ct);
        return Results.Ok(new { releaseTransferId = transfer.Id, releaseTransferCode = code });
    }

    private static async Task<(HoldOrigin? Origin, string? Error)> ValidOriginAsync(TenantDbContext db,
        ManufacturingQualityInspection row, CancellationToken ct)
    {
        var tenant = row.TenantId;
        const string error = "Özgün üretim ve karantina hareketi doğrulanamadı; stok karantinada kaldı.";
        var source = await db.InventoryTransactions.AsNoTracking().Include(x => x.Tracking).SingleOrDefaultAsync(
            x => x.TenantId == tenant && x.Id == row.QuarantineSourceReceiptId, ct);
        var transfer = await db.InventoryTransfers.AsNoTracking().SingleOrDefaultAsync(
            x => x.TenantId == tenant && x.Id == row.QuarantineTransferId && x.Status == InventoryTransferStatus.Posted, ct);
        if (source is null || transfer is null || source.Direction != InventoryDirection.Receipt || source.ReversalOfId != null ||
            source.InventoryTransferId != null || source.StockItemId != row.StockItemId || source.ManufacturingOrderId != row.ManufacturingOrderId ||
            source.WarehouseId != transfer.FromWarehouseId || source.WarehouseId != row.WarehouseId || source.Quantity < row.RejectedQuantity ||
            source.EntryDate > transfer.TransferDate || source.ProjectId != transfer.ProjectId ||
            await db.InventoryTransactions.AnyAsync(x => x.TenantId == tenant && x.ReversalOfId == source.Id, ct))
            return (null, error);
        var hold = await InventoryTransferLocks.Warehouse(db, tenant, transfer.ToWarehouseId).SingleOrDefaultAsync(ct);
        if (hold is not { IsQualityQuarantine: true, IsActive: false }) return (null, error);

        var paired = await db.InventoryTransactions.AsNoTracking().Include(x => x.Tracking).Where(x =>
            x.TenantId == tenant && x.InventoryTransferId == transfer.Id).Take(3).ToListAsync(ct);
        if (paired.Count != 2 || paired.Any(x => x.StockItemId != row.StockItemId || x.Quantity != row.RejectedQuantity ||
            x.UnitCostBase != source.UnitCostBase || x.CostPending != source.CostPending || x.ProjectId != source.ProjectId ||
            x.EntryDate != transfer.TransferDate || x.ReversalOfId != null)) return (null, error);
        var intake = paired.Find(x => x.Direction == InventoryDirection.Receipt && x.WarehouseId == hold.Id && x.StorageLocationId == null);
        var issue = paired.Find(x => x.Direction == InventoryDirection.Issue && x.WarehouseId == source.WarehouseId &&
            x.StorageLocationId == source.StorageLocationId);
        if (intake is null || issue is null || await db.InventoryTransactions.AnyAsync(x =>
            x.TenantId == tenant && (x.ReversalOfId == intake.Id || x.ReversalOfId == issue.Id), ct)) return (null, error);

        static object Trace(InventoryTransactionTrace x) => new { x.StockItemId, x.TrackingCode, x.TrackingMode, x.ExpiryDate, x.Quantity };
        if (!intake.Tracking.Select(Trace).ToHashSet().SetEquals(issue.Tracking.Select(Trace)) ||
            intake.Tracking.Count != issue.Tracking.Count || (intake.Tracking.Count == 0) != (source.Tracking.Count == 0) ||
            (intake.Tracking.Count > 0 && intake.Tracking.Sum(x => x.Quantity) != row.RejectedQuantity))
            return (null, error);
        var heldMoves = db.InventoryTransactions.AsNoTracking().Where(x =>
            x.TenantId == tenant && x.StockItemId == row.StockItemId && x.WarehouseId == hold.Id);
        // Any reduction outside the controlled release ledger makes provenance unreliable.
        if (await heldMoves.Where(x => x.Direction == InventoryDirection.Issue).AnyAsync(x => x.InventoryTransferId == null ||
                !db.ManufacturingQuarantineReleases.Any(r => r.TenantId == tenant && r.ReleaseTransferId == x.InventoryTransferId), ct) ||
            (await heldMoves.SumAsync(x => (decimal?)(x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity), ct) ?? 0m) < intake.Quantity)
            return (null, error);
        foreach (var trace in intake.Tracking)
        {
            if (trace.Quantity <= 0 || !source.Tracking.Any(x => x.StockItemId == trace.StockItemId &&
                x.TrackingCode == trace.TrackingCode && x.TrackingMode == trace.TrackingMode && x.ExpiryDate == trace.ExpiryDate && x.Quantity >= trace.Quantity))
                return (null, error);
            var sameTrace = db.InventoryTransactionTraces.AsNoTracking().Where(x => x.TenantId == tenant && x.StockItemId == row.StockItemId &&
                x.TrackingMode == trace.TrackingMode && x.TrackingCode == trace.TrackingCode && x.ExpiryDate == trace.ExpiryDate);
            var heldTrace = await sameTrace.Where(x => x.InventoryTransaction.WarehouseId == hold.Id)
                .SumAsync(x => (decimal?)(x.InventoryTransaction.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity), ct) ?? 0m;
            if (heldTrace < trace.Quantity) return (null, error);
            if (trace.TrackingMode == InventoryTrackingMode.Serial && (trace.Quantity != 1m || heldTrace != 1m ||
                await db.InventoryTransactionTraces.AsNoTracking().Where(x => x.TenantId == tenant && x.StockItemId == row.StockItemId &&
                    x.TrackingMode == InventoryTrackingMode.Serial && x.TrackingCode == trace.TrackingCode &&
                    x.InventoryTransaction.WarehouseId != hold.Id).AnyActiveSerialAsync(ct)))
                return (null, error);
        }
        return (new HoldOrigin(source, transfer, intake), null);
    }

    private static Task<bool> AnyActiveSerialAsync(this IQueryable<InventoryTransactionTrace> traces, CancellationToken ct) =>
        traces.GroupBy(x => x.InventoryTransaction.WarehouseId)
            .AnyAsync(g => g.Sum(x => x.InventoryTransaction.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) != 0m, ct);

    private static Task<ManufacturingQualityInspection?> LockInspection(TenantDbContext db, Guid tenant, Guid id, CancellationToken ct) =>
        db.ManufacturingQualityInspections.FromSqlInterpolated(
            $"SELECT * FROM [dbo].[ManufacturingQualityInspections] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenant} AND [Id] = {id}").SingleOrDefaultAsync(ct);

    private static bool IsHold(ManufacturingQualityInspection row) => row.Stage == ManufacturingQualityStage.Final &&
        row.Status == ManufacturingQualityStatus.Closed && row.RejectedQuantity > 0 && row.QuarantineSourceReceiptId.HasValue && row.QuarantineTransferId.HasValue;
    private static bool TryTenant(ClaimsPrincipal user, out Guid tenant) => Guid.TryParse(user.FindFirstValue("tenant_id"), out tenant);
    private static bool Identity(ClaimsPrincipal user, out Guid actor, out string role)
    {
        role = user.FindFirstValue("role") ?? "";
        return Guid.TryParse(user.FindFirstValue("sub") ?? user.FindFirstValue(ClaimTypes.NameIdentifier), out actor) && role.Length > 0;
    }

    private static Task<bool> Can(IPlatformPermissionAuthorizer auth, Guid tenant, Guid actor, string role, Guid id,
        string action, CancellationToken ct)
    {
        var pattern = action == "transfer" ? "/api/warehouses/transfers/{id:guid}/void" : $"{Route}/{action}";
        var path = pattern.Replace("{id:guid}", id.ToString("D"));
        var ok = PlatformPermissionCatalog.TryResolve(path, "POST", pattern,
            new Dictionary<string, string?> { ["id"] = id.ToString("D") }, tenant, actor, role, out var permission);
        return ok && permission is not null ? auth.IsAllowedAsync(tenant, actor, role, permission, ct) : Task.FromResult(false);
    }

    private static bool SameVersion(byte[] version, byte[]? current) =>
        current is { Length: 8 } && CryptographicOperations.FixedTimeEquals(version, current);
    private static string? ValidReason(string? reason) => reason?.Trim() is { Length: > 0 and <= 500 } valid ? valid : null;
    private static IResult Conflict(string error) => Results.Conflict(new { error, code = "quality.quarantine_release_conflict" });
    private static void Audit(TenantDbContext db, Guid tenant, Guid actor, string action, string resource) =>
        db.AuditEvents.Add(new AuditEvent { TenantId = tenant, UserId = actor, Action = $"manufacturing.quality-inspection.{action}",
            Resource = AuditResourceSanitizer.Sanitize(resource) });

    private sealed record HoldOrigin(InventoryTransaction Source, InventoryTransfer Transfer, InventoryTransaction Incoming);
}

public sealed record QualityReinspectionRequest(bool AllPassed, string? Reason, byte[]? RowVersion);
public sealed record QualityReleaseRequest(bool Confirmed, string? Reason, Guid RequestId, byte[]? RowVersion);
