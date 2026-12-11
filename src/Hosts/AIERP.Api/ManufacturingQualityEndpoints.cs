using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

internal static class ManufacturingQualityEndpoints
{
    public static void MapManufacturingQualityEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/manufacturing/quality-inspections").WithTags("Üretim").RequireAuthorization();
        group.MapGet("", async (string? q, string? stage, string? status, string? result, DateOnly? from, DateOnly? to,
            Guid? orderId, int? page, int? pageSize, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out _)) return Results.Forbid();
            var query = db.ManufacturingQualityInspections.AsNoTracking().Where(x => x.TenantId == tenantId);
            if (Enum.TryParse<ManufacturingQualityStage>(stage, true, out var st)) query = query.Where(x => x.Stage == st);
            if (Enum.TryParse<ManufacturingQualityStatus>(status, true, out var ss)) query = query.Where(x => x.Status == ss);
            if (Enum.TryParse<ManufacturingQualityResult>(result, true, out var rs)) query = query.Where(x => x.Result == rs);
            if (orderId.HasValue) query = query.Where(x => x.ManufacturingOrderId == orderId);
            if (from.HasValue) query = query.Where(x => x.CreatedAt >= new DateTimeOffset(from.Value.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(3)).ToUniversalTime());
            if (to.HasValue) query = query.Where(x => x.CreatedAt < new DateTimeOffset(to.Value.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(3)).ToUniversalTime());
            var search = q?.Trim();
            if (!string.IsNullOrEmpty(search)) query = query.Where(x => x.Code.Contains(search) || db.StockItems.Any(i => i.TenantId == tenantId && i.Id == x.StockItemId && (i.Code.Contains(search) || i.Name.Contains(search))) || (x.ManufacturingOrderId != null && db.ManufacturingOrders.Any(o => o.TenantId == tenantId && o.Id == x.ManufacturingOrderId && o.Code.Contains(search))));
            var totalCount = await query.CountAsync(ct);
            var p = Math.Max(1, page ?? 1); var size = Math.Clamp(pageSize ?? 50, 1, 200);
            var items = await query.OrderByDescending(x => x.CreatedAt).Skip((p - 1) * size).Take(size).Select(x => new
            {
                x.Id, x.Code, x.Stage, x.StockItemId, stockCode = db.StockItems.Where(i => i.TenantId == tenantId && i.Id == x.StockItemId).Select(i => i.Code).FirstOrDefault(),
                stockName = db.StockItems.Where(i => i.TenantId == tenantId && i.Id == x.StockItemId).Select(i => i.Name).FirstOrDefault(),
                x.ManufacturingOrderId, x.ManufacturingOrderOperationId, orderCode = db.ManufacturingOrders.Where(o => o.TenantId == tenantId && o.Id == x.ManufacturingOrderId).Select(o => o.Code).FirstOrDefault(),
                x.SupplierId, supplierName = db.CustomerAccounts.Where(a => a.TenantId == tenantId && a.Id == x.SupplierId).Select(a => a.Name).FirstOrDefault(),
                x.WarehouseId, x.InspectedQuantity, x.AcceptedQuantity, x.RejectedQuantity, x.Result, x.Status, x.CreatedAt, x.RowVersion,
                x.InspectedByEmployeeId, inspectorName = db.EmployeeRecords.Where(e => e.TenantId == tenantId && e.Id == x.InspectedByEmployeeId).Select(e => e.FullName).FirstOrDefault()
            }).ToListAsync(ct);
            var all = db.ManufacturingQualityInspections.AsNoTracking().Where(x => x.TenantId == tenantId);
            var openCount = await all.CountAsync(x => x.Status == ManufacturingQualityStatus.Open, ct);
            var closedCount = await all.CountAsync(x => x.Status == ManufacturingQualityStatus.Closed, ct);
            var inspected = await all.Where(x => x.Status == ManufacturingQualityStatus.Closed).SumAsync(x => (decimal?)x.InspectedQuantity, ct) ?? 0;
            var accepted = await all.Where(x => x.Status == ManufacturingQualityStatus.Closed).SumAsync(x => (decimal?)x.AcceptedQuantity, ct) ?? 0;
            var rejected = await all.Where(x => x.Status == ManufacturingQualityStatus.Closed).SumAsync(x => (decimal?)x.RejectedQuantity, ct) ?? 0;
            return Results.Ok(new { items, page = p, pageSize = size, totalCount, openCount, closedCount, totalInspectedQuantity = inspected, totalAcceptedQuantity = accepted, totalRejectedQuantity = rejected, rejectionRatePercent = inspected == 0 ? 0 : decimal.Round(rejected * 100m / inspected, 2) });
        });
        group.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer permissions, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out _)) return Results.Forbid();
            var item = await db.ManufacturingQualityInspections.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == id).Select(x => new { inspection = x,
                stockCode = db.StockItems.Where(i => i.TenantId == tenantId && i.Id == x.StockItemId).Select(i => i.Code).FirstOrDefault(), stockName = db.StockItems.Where(i => i.TenantId == tenantId && i.Id == x.StockItemId).Select(i => i.Name).FirstOrDefault(),
                orderCode = db.ManufacturingOrders.Where(o => o.TenantId == tenantId && o.Id == x.ManufacturingOrderId).Select(o => o.Code).FirstOrDefault(), supplierName = db.CustomerAccounts.Where(a => a.TenantId == tenantId && a.Id == x.SupplierId).Select(a => a.Name).FirstOrDefault(),
                inspectorName = db.EmployeeRecords.Where(e => e.TenantId == tenantId && e.Id == x.InspectedByEmployeeId).Select(e => e.FullName).FirstOrDefault() }).SingleOrDefaultAsync(ct);
            // İptal gerekçesi kayıtta tutulmaz; iptal denetim kaydının "KOD: gerekçe" kaynağından okunur.
            string? cancelReason = null;
            if (item?.inspection.Status == ManufacturingQualityStatus.Cancelled)
            {
                var prefix = item.inspection.Code + ": ";
                var resource = await db.AuditEvents.AsNoTracking().Where(x => x.TenantId == tenantId && x.Action == "manufacturing.quality-inspection.cancelled" && x.Resource.StartsWith(prefix)).Select(x => x.Resource).FirstOrDefaultAsync(ct);
                cancelReason = resource?[prefix.Length..];
            }
            if (item is null) return Results.NotFound();
            QualityQuarantineTraceOption[] quarantineTracking = [];
            var quarantineTrackingRequired = false;
            string? quarantineSourceError = null;
            if (item.inspection.Stage == ManufacturingQualityStage.Final && item.inspection.Status == ManufacturingQualityStatus.Open)
            {
                var trackingMode = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == item.inspection.StockItemId)
                    .Select(x => x.TrackingMode).SingleOrDefaultAsync(ct);
                quarantineTrackingRequired = trackingMode != InventoryTrackingMode.None;
                var (receipt, sourceError) = await FinalQualityQuarantine.FindSourceAsync(db, item.inspection, ct);
                quarantineSourceError = sourceError;
                if (receipt is not null)
                    quarantineTracking = receipt.Tracking.OrderBy(x => x.TrackingCode)
                        .Select(x => new QualityQuarantineTraceOption(x.TrackingCode, x.Quantity, x.ExpiryDate, x.TrackingMode == InventoryTrackingMode.Serial)).ToArray();
            }
            string? quarantineTransferCode = null;
            if (item.inspection.QuarantineTransferId is { } transferId)
                quarantineTransferCode = await db.InventoryTransfers.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == transferId)
                    .Select(x => x.Code).SingleOrDefaultAsync(ct);
            var quarantineRelease = await FinalQualityRelease.DescribeAsync(db, item.inspection, user, permissions, ct);
            return Results.Ok(new { cancelReason, quarantineTracking, quarantineTrackingRequired, quarantineSourceError, quarantineRelease,
                quarantineTransferCode, item.inspection.QuarantineTransferId, item.inspection.QuarantineSourceReceiptId, item.inspection.Id, item.inspection.TenantId, item.inspection.Code, item.inspection.Stage, item.inspection.StockItemId, item.stockCode, item.stockName, item.inspection.ManufacturingOrderId, item.orderCode, item.inspection.ManufacturingOrderOperationId, item.inspection.SupplierId, item.supplierName, item.inspection.WarehouseId, item.inspection.InspectedQuantity, item.inspection.AcceptedQuantity, item.inspection.RejectedQuantity, item.inspection.Result, item.inspection.DefectReason, item.inspection.Notes, item.inspection.InspectedByEmployeeId, item.inspectorName, item.inspection.Status, item.inspection.CreatedAt, item.inspection.CreatedByUserId, item.inspection.ClosedAt, item.inspection.ClosedByUserId, item.inspection.RowVersion });
        });
        group.MapPost("", async (QualityInspectionCreateRequest r, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out var userId)) return Results.Forbid();
            var error = await Validate(db, tenantId, r.Stage, r.StockItemId, r.ManufacturingOrderId, r.ManufacturingOrderOperationId, r.SupplierId, r.WarehouseId, r.InspectedQuantity, r.Notes, ct);
            if (error is not null) return Results.BadRequest(new { error });
            var year = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(3)).Year; var prefix = $"KK-{year}-";
            var codes = await db.ManufacturingQualityInspections.Where(x => x.TenantId == tenantId && x.Code.StartsWith(prefix)).Select(x => x.Code).ToListAsync(ct);
            var next = codes.Select(x => int.TryParse(x.AsSpan(prefix.Length), out var n) ? n : 0).DefaultIfEmpty().Max() + 1;
            var row = new ManufacturingQualityInspection { TenantId = tenantId, Code = prefix + next.ToString("D5"), Stage = r.Stage, StockItemId = r.StockItemId, ManufacturingOrderId = r.ManufacturingOrderId, ManufacturingOrderOperationId = r.ManufacturingOrderOperationId, SupplierId = r.SupplierId, WarehouseId = r.WarehouseId, InspectedQuantity = r.InspectedQuantity, Notes = r.Notes?.Trim(), CreatedByUserId = userId, RowVersion = System.Security.Cryptography.RandomNumberGenerator.GetBytes(8) };
            db.ManufacturingQualityInspections.Add(row); Audit(db, tenantId, userId, "created", row.Code);
            try { await db.SaveChangesAsync(ct); } catch (DbUpdateException) { return Results.Conflict(new { error = "Kalite kontrol kodu oluşturulamadı; yeniden deneyin." }); }
            return Results.Created($"/api/manufacturing/quality-inspections/{row.Id}", row);
        });
        group.MapPut("/{id:guid}", async (Guid id, QualityInspectionWriteRequest r, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out var userId)) return Results.Forbid();
            var row = await db.ManufacturingQualityInspections.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct); if (row is null) return Results.NotFound();
            if (row.Status != ManufacturingQualityStatus.Open) return Results.Conflict(new { error = "Kapalı veya iptal edilmiş kalite kontrol değiştirilemez." });
            if (r.RowVersion is not { Length: > 0 } || !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(row.RowVersion, r.RowVersion)) return Results.Conflict(new { error = "Kalite kontrol başka bir kullanıcı tarafından değiştirildi. Yenileyip tekrar deneyin." });
            var error = await Validate(db, tenantId, row.Stage, r.StockItemId, r.ManufacturingOrderId, r.ManufacturingOrderOperationId, r.SupplierId, r.WarehouseId, r.InspectedQuantity, r.Notes, ct); if (error is not null) return Results.BadRequest(new { error });
            row.StockItemId = r.StockItemId; row.ManufacturingOrderId = r.ManufacturingOrderId; row.ManufacturingOrderOperationId = r.ManufacturingOrderOperationId; row.SupplierId = r.SupplierId; row.WarehouseId = r.WarehouseId; row.InspectedQuantity = r.InspectedQuantity; row.Notes = r.Notes?.Trim();
            row.RowVersion = System.Security.Cryptography.RandomNumberGenerator.GetBytes(8);
            db.Entry(row).Property(x => x.RowVersion).OriginalValue = r.RowVersion; Audit(db, tenantId, userId, "updated", row.Code);
            try { await db.SaveChangesAsync(ct); } catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Kalite kontrol başka bir kullanıcı tarafından değiştirildi. Yenileyip tekrar deneyin." }); }
            return Results.Ok(row);
        });
        group.MapPost("/{id:guid}/close", async (Guid id, QualityInspectionCloseRequest r, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out var userId)) return Results.Forbid();
            var isFinalRejection = r.Rejected > 0 && await db.ManufacturingQualityInspections.AsNoTracking()
                .AnyAsync(x => x.TenantId == tenantId && x.Id == id && x.Stage == ManufacturingQualityStage.Final, ct);
            if (isFinalRejection && !db.Database.IsSqlServer())
                return Results.Conflict(new { error = "Karantina için işlem destekleyen stok veritabanı gerekir. Kalite kontrol açık kaldı." });
            await using var transaction = isFinalRejection ? await db.Database.BeginTransactionAsync(ct) : null;
            // Use the same tenant posting mutex as production completion and inventory issues.
            if (isFinalRejection && !await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId, ct)) return Results.NotFound();
            var row = isFinalRejection && db.Database.IsSqlServer()
                ? await db.ManufacturingQualityInspections.FromSqlInterpolated($"SELECT * FROM [dbo].[ManufacturingQualityInspections] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(ct)
                : await db.ManufacturingQualityInspections.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (row is null) return Results.NotFound();
            if (row.Status != ManufacturingQualityStatus.Open) return Results.Conflict(new { error = "Kapalı veya iptal edilmiş kalite kontrol değiştirilemez." });
            if (r.RowVersion is not { Length: > 0 } || !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(row.RowVersion, r.RowVersion)) return Results.Conflict(new { error = "Kalite kontrol başka bir kullanıcı tarafından değiştirildi. Yenileyip tekrar deneyin." });
            if (r.Accepted < 0 || r.Rejected < 0 || r.Accepted > row.InspectedQuantity || r.Rejected > row.InspectedQuantity || decimal.Round(r.Accepted, 4) != r.Accepted || decimal.Round(r.Rejected, 4) != r.Rejected || decimal.Round(r.Accepted + r.Rejected, 4) != decimal.Round(row.InspectedQuantity, 4)) return Results.BadRequest(new { error = "Kabul ve red miktarlarının toplamı kontrol miktarına eşit olmalıdır." });
            if (r.Rejected > 0 && string.IsNullOrWhiteSpace(r.DefectReason)) return Results.BadRequest(new { error = "Red miktarı için red nedeni zorunludur." });
            if ((r.DefectReason?.Length ?? 0) > 500) return Results.BadRequest(new { error = "Red nedeni en fazla 500 karakter olabilir." });
            if (r.InspectedByEmployeeId.HasValue && !await ActiveEmployee(db, tenantId, r.InspectedByEmployeeId.Value, ct)) return Results.BadRequest(new { error = "Kontrol eden personel aktif değil veya bulunamadı." });
            if (isFinalRejection && await FinalQualityQuarantine.MoveAsync(db, row, r, userId, ct) is { } moveError)
                return moveError;
            row.AcceptedQuantity = r.Accepted; row.RejectedQuantity = r.Rejected; row.DefectReason = r.DefectReason?.Trim(); row.InspectedByEmployeeId = r.InspectedByEmployeeId; row.Result = r.Rejected == 0 ? ManufacturingQualityResult.Accepted : r.Accepted == 0 ? ManufacturingQualityResult.Rejected : ManufacturingQualityResult.PartiallyAccepted; row.Status = ManufacturingQualityStatus.Closed; row.ClosedAt = DateTimeOffset.UtcNow; row.ClosedByUserId = userId;
            row.RowVersion = System.Security.Cryptography.RandomNumberGenerator.GetBytes(8);
            db.Entry(row).Property(x => x.RowVersion).OriginalValue = r.RowVersion; Audit(db, tenantId, userId, "closed", row.Code);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Kalite kontrol başka bir kullanıcı tarafından değiştirildi. Yenileyip tekrar deneyin." }); }
            catch (DbUpdateException) when (isFinalRejection) { return Results.Conflict(new { error = "Karantina hareketi kaydedilemedi. Kalite kontrol açık kaldı; yenileyip tekrar deneyin." }); }
            if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(row);
        });
        FinalQualityRelease.Map(group);
        group.MapPost("/{id:guid}/cancel", async (Guid id, QualityInspectionCancelRequest r, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!Identity(user, out var tenantId, out var userId)) return Results.Forbid(); var row = await db.ManufacturingQualityInspections.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct); if (row is null) return Results.NotFound();
            if (row.Status != ManufacturingQualityStatus.Open) return Results.Conflict(new { error = "Yalnız açık kalite kontrol iptal edilebilir." });
            if (string.IsNullOrWhiteSpace(r.Reason) || r.Reason.Length > 500) return Results.BadRequest(new { error = "İptal gerekçesi 1–500 karakter olmalıdır." });
            row.Status = ManufacturingQualityStatus.Cancelled; Audit(db, tenantId, userId, "cancelled", $"{row.Code}: {r.Reason.Trim()}"); await db.SaveChangesAsync(ct); return Results.Ok(row);
        });
    }

    private static async Task<string?> Validate(TenantDbContext db, Guid tenantId, ManufacturingQualityStage stage, Guid stockId, Guid? orderId, Guid? operationId, Guid? supplierId, Guid? warehouseId, decimal quantity, string? notes, CancellationToken ct)
    {
        if (!Enum.IsDefined(stage)) return "Kontrol aşaması geçersiz.";
        if (quantity <= 0 || decimal.Round(quantity, 4) != quantity) return "Kontrol miktarı 4 ondalıkla pozitif olmalıdır.";
        if ((notes?.Length ?? 0) > 1000) return "Not en fazla 1000 karakter olabilir.";
        if (!await db.StockItems.AnyAsync(x => x.TenantId == tenantId && x.Id == stockId, ct)) return "Stok kartı bulunamadı.";
        if (warehouseId.HasValue && !await db.Warehouses.AnyAsync(x => x.TenantId == tenantId && x.Id == warehouseId, ct)) return "Depo bulunamadı.";
        if (stage is ManufacturingQualityStage.InProcess or ManufacturingQualityStage.Final && orderId is null) return "Ara ve son kontrolde üretim emri zorunludur.";
        if (stage == ManufacturingQualityStage.Incoming && (orderId is not null || operationId is not null)) return "Giriş kontrolünde üretim emri ve operasyon seçilemez.";
        if (stage != ManufacturingQualityStage.Incoming && supplierId is not null) return "Tedarikçi yalnız giriş kontrolünde seçilebilir.";
        if (stage != ManufacturingQualityStage.InProcess && operationId is not null) return "Operasyon yalnız ara kontrolde seçilebilir.";
        if (stage == ManufacturingQualityStage.Incoming && supplierId.HasValue && !await db.CustomerAccounts.AnyAsync(x => x.TenantId == tenantId && x.Id == supplierId && (x.Type == CounterpartyType.Supplier || x.Type == CounterpartyType.Both), ct)) return "Tedarikçi bulunamadı.";
        if (orderId.HasValue)
        {
            var order = await db.ManufacturingOrders.Where(x => x.TenantId == tenantId && x.Id == orderId).Select(x => new { x.BillOfMaterialId }).SingleOrDefaultAsync(ct); if (order is null) return "Üretim emri bulunamadı.";
            if (stage == ManufacturingQualityStage.Final && !await db.BillOfMaterials.AnyAsync(x => x.TenantId == tenantId && x.Id == order.BillOfMaterialId && x.ProductStockItemId == stockId, ct)) return "Son kontrolde stok kartı emrin mamulü olmalıdır.";
            if (operationId.HasValue && !await db.ManufacturingOrderOperations.AnyAsync(x => x.TenantId == tenantId && x.ManufacturingOrderId == orderId && x.Id == operationId, ct)) return "Operasyon bu üretim emrine ait değil.";
        }
        return null;
    }
    private static Task<bool> ActiveEmployee(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct)
    {
        var today = TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
        return db.EmployeeRecords.AnyAsync(x => x.TenantId == tenantId && x.Id == id && x.Status == EmployeeEmploymentStatus.Active && (x.TerminationDate == null || x.TerminationDate >= today), ct);
    }
    private static bool Identity(ClaimsPrincipal user, out Guid tenant, out Guid userId)
    {
        tenant = Guid.Empty; userId = Guid.Empty;
        return Guid.TryParse(user.FindFirst("tenant_id")?.Value, out tenant) && Guid.TryParse(user.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? user.FindFirst("sub")?.Value, out userId);
    }
    private static void Audit(TenantDbContext db, Guid tenant, Guid user, string action, string code) => db.AuditEvents.Add(new AuditEvent { TenantId = tenant, UserId = user, Action = $"manufacturing.quality-inspection.{action}", Resource = AuditResourceSanitizer.Sanitize(code) });
}

public sealed record QualityInspectionCreateRequest(ManufacturingQualityStage Stage, Guid StockItemId, Guid? ManufacturingOrderId, Guid? ManufacturingOrderOperationId, Guid? SupplierId, Guid? WarehouseId, decimal InspectedQuantity, string? Notes);
public sealed record QualityInspectionWriteRequest(ManufacturingQualityStage Stage, Guid StockItemId, Guid? ManufacturingOrderId, Guid? ManufacturingOrderOperationId, Guid? SupplierId, Guid? WarehouseId, decimal InspectedQuantity, string? Notes, byte[] RowVersion);
public sealed record QualityInspectionCloseRequest(decimal Accepted, decimal Rejected, string? DefectReason, Guid? InspectedByEmployeeId, byte[] RowVersion,
    IReadOnlyList<QualityRejectedTrace>? RejectedTracking = null);
public sealed record QualityRejectedTrace(string TrackingCode, decimal Quantity);
internal sealed record QualityQuarantineTraceOption(string TrackingCode, decimal Quantity, DateOnly? ExpiryDate, bool IsSerial);
public sealed record QualityInspectionCancelRequest(string? Reason);
