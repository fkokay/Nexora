using System.Data;
using System.Linq.Expressions;
using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using AIERP.Api;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

public static class ManufacturingEndpoints
{
    internal static int EffectiveDailyCapacity(ManufacturingWorkCenter center, DateOnly day, int? dateOverride, int? annualRule,
        ManufacturingWorkCenterShiftRotation? rotation, ManufacturingWorkCenterShiftRotationDay? rotationDay)
    {
        var capacity = dateOverride ?? annualRule ?? rotationDay?.CapacityMinutes ??
            ((center.WorkingDaysMask & (1 << (int)day.DayOfWeek)) != 0 ? center.CapacityMinutesPerDay : 0);
        var shiftStart = rotationDay?.ShiftStartMinuteOfDay ?? center.ShiftStartMinuteOfDay;
        var shiftEnd = rotationDay?.ShiftEndMinuteOfDay ?? center.ShiftEndMinuteOfDay;
        return Math.Min(capacity, Math.Max(0, shiftEnd - shiftStart));
    }
    internal static DateOnly SchedulingStartDate(DateTimeOffset now, DateOnly plannedDate)
    {
        var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(now);
        return plannedDate > today ? plannedDate : today;
    }

    private static decimal? Percent(decimal numerator, decimal denominator) => denominator == 0m ? null : decimal.Round(numerator * 100m / denominator, 2);
    private static decimal? Oee(decimal operating, decimal available, decimal planned, decimal good, decimal scrap)
    {
        if (available == 0m || operating == 0m || good + scrap == 0m) return null;
        var availability = operating * 100m / available;
        var performance = Math.Min(planned * 100m / operating, 100m);
        var quality = good * 100m / (good + scrap);
        return decimal.Round(availability * performance * quality / 10000m, 2);
    }
    private static OeeTotalsView AggregateOee(IReadOnlyList<OeeWorkCenterView> rows)
    {
        var available = rows.Sum(x => x.AvailableMinutes); var operating = rows.Sum(x => x.OperatingMinutes); var planned = rows.Sum(x => x.PlannedMinutes);
        var good = rows.Sum(x => x.GoodQuantity); var scrap = rows.Sum(x => x.ScrapQuantity);
        return new OeeTotalsView(available, operating, planned, good, scrap, Percent(operating, available), Percent(planned, operating),
            Percent(good, good + scrap), Oee(operating, available, planned, good, scrap), rows.Sum(x => x.CompletedOperationCount), rows.Sum(x => x.OrderCount));
    }

    private static bool HasOverlappingRotations(IReadOnlyList<WorkCenterShiftRotationWriteRequest> rotations)
    {
        var ordered = rotations.OrderBy(x => x.EffectiveFromDate).ToArray();
        for (var i = 1; i < ordered.Length; i++)
            if (ordered[i - 1].EffectiveToDate is null || ordered[i].EffectiveFromDate <= ordered[i - 1].EffectiveToDate)
                return true;
        return false;
    }

    public static void MapManufacturingEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/manufacturing").WithTags("Üretim").RequireAuthorization();
        var boms = group.MapGroup("/boms");
        var orders = group.MapGroup("/orders");
        var workCenters = group.MapGroup("/work-centers");

        group.MapGet("/setup-families", async (string? q, bool? isActive, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var query = db.ManufacturingSetupFamilies.AsNoTracking().Where(x => x.TenantId == tenantId);
            if (isActive is not null) query = query.Where(x => x.IsActive == isActive);
            var search = q?.Trim();
            if (!string.IsNullOrEmpty(search)) query = query.Where(x => x.Code.Contains(search) || x.Name.Contains(search));
            var rows = await query.OrderBy(x => x.Code).Select(x => new { x.Id, x.Code, x.Name, x.IsActive, x.CreatedAt, x.RowVersion,
                recipeOperationCount = db.BillOfMaterialOperations.Count(o => o.TenantId == tenantId && o.SetupFamilyCode == x.Code),
                ruleCount = db.ManufacturingSetupTransitionRules.Count(r => r.TenantId == tenantId && (r.FromSetupFamilyCode == x.Code || r.ToSetupFamilyCode == x.Code)),
                openOrderSnapshotCount = (from operation in db.ManufacturingOrderOperations
                    join order in db.ManufacturingOrders on new { operation.TenantId, Id = operation.ManufacturingOrderId } equals new { order.TenantId, Id = order.Id }
                    where operation.TenantId == tenantId && operation.SetupFamilyCodeSnapshot == x.Code &&
                        order.Status != ManufacturingOrderStatus.Completed && order.Status != ManufacturingOrderStatus.Cancelled
                    select operation).Count() }).ToListAsync(ct);
            return Results.Ok(rows);
        });
        group.MapPost("/setup-families", async (SetupFamilyCreateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var code = NormalizeSetupFamily(request.Code);
            var name = request.Name?.Trim();
            if (code is null || code.Length == 0 || string.IsNullOrWhiteSpace(name) || name.Length > 160)
                return Results.BadRequest(new { error = "Kod geçerli olmalı; ad 1–160 karakter olmalıdır." });
            if (await db.ManufacturingSetupFamilies.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = $"Kurulum ailesi '{code}' zaten tanımlı." });
            var family = new ManufacturingSetupFamily { TenantId = tenantId, Code = code, Name = name, RowVersion = System.Security.Cryptography.RandomNumberGenerator.GetBytes(8) };
            db.ManufacturingSetupFamilies.Add(family);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.setup-family.created", Resource = AuditResourceSanitizer.Sanitize(code) });
            try { await db.SaveChangesAsync(ct); } catch (DbUpdateException) { return Results.Conflict(new { error = $"Kurulum ailesi '{code}' zaten tanımlı." }); }
            return Results.Created($"/api/manufacturing/setup-families/{family.Id}", family);
        });
        group.MapPut("/setup-families/{id:guid}", async (Guid id, SetupFamilyUpdateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var family = await db.ManufacturingSetupFamilies.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (family is null) return Results.NotFound();
            if (request.RowVersion is not { Length: > 0 } || !System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(family.RowVersion, request.RowVersion))
                return Results.Conflict(new { error = "Kurulum ailesi başka bir kullanıcı tarafından değiştirildi. Yenileyip tekrar deneyin." });
            var name = request.Name?.Trim();
            if (string.IsNullOrWhiteSpace(name) || name.Length > 160) return Results.BadRequest(new { error = "Ad 1–160 karakter olmalıdır." });
            family.Name = name;
            family.RowVersion = System.Security.Cryptography.RandomNumberGenerator.GetBytes(8);
            db.Entry(family).Property(x => x.RowVersion).OriginalValue = request.RowVersion;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.setup-family.updated", Resource = AuditResourceSanitizer.Sanitize(family.Code) });
            try { await db.SaveChangesAsync(ct); } catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Kurulum ailesi başka bir kullanıcı tarafından değiştirildi. Yenileyip tekrar deneyin." }); }
            return Results.Ok(family);
        });
        group.MapPost("/setup-families/{id:guid}/deactivate", (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) => SetSetupFamilyActive(id, false, user, db, ct));
        group.MapPost("/setup-families/{id:guid}/activate", (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) => SetSetupFamilyActive(id, true, user, db, ct));
        group.MapDelete("/setup-families/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var family = await db.ManufacturingSetupFamilies.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (family is null) return Results.NotFound();
            var used = await db.BillOfMaterialOperations.AnyAsync(x => x.TenantId == tenantId && x.SetupFamilyCode == family.Code, ct) ||
                await db.ManufacturingSetupTransitionRules.AnyAsync(x => x.TenantId == tenantId && (x.FromSetupFamilyCode == family.Code || x.ToSetupFamilyCode == family.Code), ct) ||
                await (from operation in db.ManufacturingOrderOperations
                       join order in db.ManufacturingOrders on new { operation.TenantId, Id = operation.ManufacturingOrderId } equals new { order.TenantId, Id = order.Id }
                       where operation.TenantId == tenantId && operation.SetupFamilyCodeSnapshot == family.Code &&
                           order.Status != ManufacturingOrderStatus.Completed && order.Status != ManufacturingOrderStatus.Cancelled
                       select operation).AnyAsync(ct);
            if (used) return Results.Conflict(new { error = "Kurulum ailesi kullanılıyor. Pasife alın." });
            db.ManufacturingSetupFamilies.Remove(family);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.setup-family.deleted", Resource = AuditResourceSanitizer.Sanitize(family.Code) });
            await db.SaveChangesAsync(ct); return Results.NoContent();
        });

        group.MapGet("/capacity-load", async (DateOnly? from, DateOnly? to, Guid? workCenterId, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            var start = from ?? today;
            var end = to ?? start.AddDays(13);
            if (end < start || end.DayNumber - start.DayNumber >= 62)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["to"] = ["Tarih aralığı en fazla 62 gün olmalıdır."] });
            var centers = await db.ManufacturingWorkCenters.AsNoTracking().Where(x => x.TenantId == tenantId &&
                    (workCenterId == null || x.Id == workCenterId)).OrderBy(x => x.Code).ToListAsync(ct);
            var ids = centers.Select(x => x.Id).ToArray();
            var allocations = await (from a in db.ManufacturingCapacityAllocations.AsNoTracking()
                join o in db.ManufacturingOrderOperations.AsNoTracking() on new { a.TenantId, Id = a.ManufacturingOrderOperationId } equals new { o.TenantId, Id = o.Id }
                join order in db.ManufacturingOrders.AsNoTracking() on new { o.TenantId, o.ManufacturingOrderId } equals new { order.TenantId, ManufacturingOrderId = order.Id }
                join bom in db.BillOfMaterials.AsNoTracking() on new { order.TenantId, Id = order.BillOfMaterialId } equals new { bom.TenantId, Id = bom.Id }
                join item in db.StockItems.AsNoTracking() on new { bom.TenantId, Id = bom.ProductStockItemId } equals new { item.TenantId, Id = item.Id } into itemJoin
                from item in itemJoin.DefaultIfEmpty()
                where a.TenantId == tenantId && ids.Contains(a.WorkCenterId) && a.ScheduledDate >= start && a.ScheduledDate <= end &&
                    order.Status != ManufacturingOrderStatus.Cancelled
                orderby a.ScheduledDate, a.WorkCenterId, a.StartMinuteOfDay
                select new CapacityLoadAllocationView(a.ScheduledDate, a.WorkCenterId, a.AllocatedMinutes, a.StartMinuteOfDay, a.EndMinuteOfDay,
                    order.Id, order.Code, item == null ? "" : item.Name, o.Sequence, o.Status.ToString())).ToListAsync(ct);
            var overrides = await db.ManufacturingWorkCenterCapacityOverrides.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.WorkCenterId) && x.WorkDate >= start && x.WorkDate <= end)
                .ToDictionaryAsync(x => (x.WorkCenterId, x.WorkDate), x => x.CapacityMinutes, ct);
            var annual = await db.ManufacturingWorkCenterAnnualCapacityRules.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.WorkCenterId))
                .ToDictionaryAsync(x => (x.WorkCenterId, x.Month, x.Day), x => x.CapacityMinutes, ct);
            var rotations = await db.ManufacturingWorkCenterShiftRotations.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.WorkCenterId) && x.EffectiveFromDate <= end && (x.EffectiveToDate == null || x.EffectiveToDate >= start)).Include(x => x.Days).ToListAsync(ct);
            var days = Enumerable.Range(0, end.DayNumber - start.DayNumber + 1).Select(i => start.AddDays(i)).ToArray();
            var centerViews = centers.Select(center => new CapacityLoadWorkCenterView(center.Id, center.Code, center.Name, center.IsActive,
                days.Select(day =>
                {
                    var rotation = rotations.Where(x => x.WorkCenterId == center.Id && x.EffectiveFromDate <= day && (x.EffectiveToDate == null || x.EffectiveToDate >= day)).OrderByDescending(x => x.EffectiveFromDate).FirstOrDefault();
                    var rotationDay = rotation is null || rotation.Days.Count == 0 ? null : rotation.Days.SingleOrDefault(x => x.DayIndex == (day.DayNumber - rotation.EffectiveFromDate.DayNumber) % rotation.Days.Count);
                    int? dateOverride = overrides.TryGetValue((center.Id, day), out var overrideMinutes) ? overrideMinutes : null;
                    int? annualRule = annual.TryGetValue((center.Id, day.Month, day.Day), out var annualMinutes) ? annualMinutes : null;
                    var capacity = EffectiveDailyCapacity(center, day, dateOverride, annualRule, rotation, rotationDay);
                    var allocated = allocations.Where(x => x.WorkCenterId == center.Id && x.Date == day).Sum(x => x.Minutes);
                    return new CapacityLoadDayView(day, capacity, allocated, capacity == 0 ? null : decimal.Round(allocated * 100m / capacity, 2));
                }).ToArray())).ToArray();
            return Results.Ok(new CapacityLoadView(start, end, centerViews, allocations));
        });

        group.MapGet("/oee", async (DateOnly? from, DateOnly? to, Guid? workCenterId, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            var end = to ?? today;
            var start = from ?? end.AddDays(-29);
            if (end < start || end.DayNumber - start.DayNumber >= 366)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["to"] = ["Tarih aralığı en fazla 366 gün olmalıdır."] });

            var centers = await db.ManufacturingWorkCenters.AsNoTracking()
                .Where(x => x.TenantId == tenantId && (workCenterId == null || x.Id == workCenterId))
                .OrderBy(x => x.Code).ToListAsync(ct);
            var centerIds = centers.Select(x => x.Id).ToArray();
            var overrides = await db.ManufacturingWorkCenterCapacityOverrides.AsNoTracking()
                .Where(x => x.TenantId == tenantId && centerIds.Contains(x.WorkCenterId) && x.WorkDate >= start && x.WorkDate <= end)
                .ToDictionaryAsync(x => (x.WorkCenterId, x.WorkDate), x => x.CapacityMinutes, ct);
            var annual = await db.ManufacturingWorkCenterAnnualCapacityRules.AsNoTracking().Where(x => x.TenantId == tenantId && centerIds.Contains(x.WorkCenterId))
                .ToDictionaryAsync(x => (x.WorkCenterId, x.Month, x.Day), x => x.CapacityMinutes, ct);
            var rotations = await db.ManufacturingWorkCenterShiftRotations.AsNoTracking()
                .Where(x => x.TenantId == tenantId && centerIds.Contains(x.WorkCenterId) && x.EffectiveFromDate <= end && (x.EffectiveToDate == null || x.EffectiveToDate >= start))
                .Include(x => x.Days).ToListAsync(ct);
            var days = Enumerable.Range(0, end.DayNumber - start.DayNumber + 1).Select(i => start.AddDays(i)).ToArray();
            var availableByCenterDay = new Dictionary<(Guid CenterId, DateOnly Day), int>();
            foreach (var center in centers)
            foreach (var day in days)
            {
                var rotation = rotations.Where(x => x.WorkCenterId == center.Id && x.EffectiveFromDate <= day && (x.EffectiveToDate == null || x.EffectiveToDate >= day))
                    .OrderByDescending(x => x.EffectiveFromDate).FirstOrDefault();
                var rotationDay = rotation is null || rotation.Days.Count == 0 ? null : rotation.Days.SingleOrDefault(x => x.DayIndex == (day.DayNumber - rotation.EffectiveFromDate.DayNumber) % rotation.Days.Count);
                int? dateOverride = overrides.TryGetValue((center.Id, day), out var overrideMinutes) ? overrideMinutes : null;
                int? annualRule = annual.TryGetValue((center.Id, day.Month, day.Day), out var annualMinutes) ? annualMinutes : null;
                availableByCenterDay[(center.Id, day)] = EffectiveDailyCapacity(center, day, dateOverride, annualRule, rotation, rotationDay);
            }

            var rawOperations = await (from op in db.ManufacturingOrderOperations.AsNoTracking()
                join order in db.ManufacturingOrders.AsNoTracking() on new { op.TenantId, Id = op.ManufacturingOrderId } equals new { order.TenantId, Id = order.Id }
                where op.TenantId == tenantId && centerIds.Contains(op.WorkCenterId) && op.Status == ManufacturingOperationStatus.Completed && op.CompletedAt != null
                select new { op.WorkCenterId, op.ManufacturingOrderId, op.CompletedAt, op.ActualSetupMinutes, op.ActualRunMinutes, op.SetupMinutes, op.RunMinutes, op.SequenceSetupMinutes,
                    OrderCompleted = order.Status == ManufacturingOrderStatus.Completed, order.ActualGoodQuantity, order.ScrapQuantity }).ToListAsync(ct);
            var operations = rawOperations.Select(x => new { x.WorkCenterId, x.ManufacturingOrderId, Day = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(x.CompletedAt!.Value),
                Operating = (x.ActualSetupMinutes ?? 0m) + (x.ActualRunMinutes ?? 0m), Planned = x.SetupMinutes + x.RunMinutes + x.SequenceSetupMinutes,
                x.OrderCompleted, x.ActualGoodQuantity, x.ScrapQuantity }).Where(x => x.Day >= start && x.Day <= end).ToArray();
            var rows = centers.Select(center =>
            {
                var ops = operations.Where(x => x.WorkCenterId == center.Id).ToArray();
                var completedOrders = ops.Where(x => x.OrderCompleted).GroupBy(x => x.ManufacturingOrderId).Select(x => x.First()).ToArray();
                var operating = ops.Sum(x => x.Operating); var planned = ops.Sum(x => x.Planned);
                var good = completedOrders.Sum(x => x.ActualGoodQuantity ?? 0m); var scrap = completedOrders.Sum(x => x.ScrapQuantity ?? 0m);
                var available = days.Sum(day => availableByCenterDay[(center.Id, day)]);
                return new OeeWorkCenterView(center.Id, center.Code, center.Name, center.IsActive, available, operating, planned, good, scrap,
                    Percent(operating, available), Percent(planned, operating), Percent(good, good + scrap), Oee(operating, available, planned, good, scrap), ops.Length, completedOrders.Length);
            }).ToArray();
            var total = AggregateOee(rows);
            var daily = days.Select(day =>
            {
                var dayOps = operations.Where(x => x.Day == day && (workCenterId == null || x.WorkCenterId == workCenterId)).ToArray();
                var available = centers.Where(c => workCenterId == null || c.Id == workCenterId).Sum(c => availableByCenterDay[(c.Id, day)]);
                var operating = dayOps.Sum(x => x.Operating); var planned = dayOps.Sum(x => x.Planned);
                var good = dayOps.Where(x => x.OrderCompleted).GroupBy(x => (x.WorkCenterId, x.ManufacturingOrderId)).Select(x => x.First()).Sum(x => x.ActualGoodQuantity ?? 0m);
                var scrap = dayOps.Where(x => x.OrderCompleted).GroupBy(x => (x.WorkCenterId, x.ManufacturingOrderId)).Select(x => x.First()).Sum(x => x.ScrapQuantity ?? 0m);
                return new OeeDailyView(day, available, operating, planned, Oee(operating, available, planned, good, scrap), dayOps.Length);
            }).ToArray();
            return Results.Ok(new ManufacturingOeeView(start, end, rows, total, daily));
        });

        group.MapGet("/operations", async (Guid? workCenterId, string? status, DateOnly? from, DateOnly? to,
            ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            var rangeStart = from ?? (to is { } onlyTo ? onlyTo.AddDays(-61) : null);
            var rangeEnd = to ?? (from is { } onlyFrom ? onlyFrom.AddDays(61) : null);
            if (rangeStart is { } queueFrom && rangeEnd is { } queueTo && (queueTo < queueFrom || queueTo.DayNumber - queueFrom.DayNumber >= 62))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["to"] = ["Tarih aralığı en fazla 62 gün olmalıdır."] });
            if (status is not null && status is not ("Planned" or "InProgress" or "Completed"))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["Durum Planned, InProgress veya Completed olmalıdır."] });
            var query = from op in db.ManufacturingOrderOperations.AsNoTracking()
                join order in db.ManufacturingOrders.AsNoTracking() on new { op.TenantId, Id = op.ManufacturingOrderId } equals new { order.TenantId, Id = order.Id }
                join bom in db.BillOfMaterials.AsNoTracking() on new { order.TenantId, Id = order.BillOfMaterialId } equals new { bom.TenantId, Id = bom.Id }
                join product in db.StockItems.AsNoTracking() on new { bom.TenantId, Id = bom.ProductStockItemId } equals new { product.TenantId, Id = product.Id }
                where op.TenantId == tenantId && order.Status == ManufacturingOrderStatus.Released &&
                    (status == null ? op.Status == ManufacturingOperationStatus.Planned || op.Status == ManufacturingOperationStatus.InProgress : op.Status.ToString() == status) &&
                    (workCenterId == null || op.WorkCenterId == workCenterId) && op.ScheduledStartDate != null &&
                    (rangeStart == null || op.ScheduledStartDate >= rangeStart) && (rangeEnd == null || op.ScheduledStartDate <= rangeEnd)
                select new { op, order, product };
            var rows = await query.OrderBy(x => x.op.ScheduledStartDate).ThenBy(x => x.op.WorkCenterCodeSnapshot)
                .ThenBy(x => x.order.Code).ThenBy(x => x.op.Sequence).Take(500).ToListAsync(ct);
            var result = new List<ManufacturingOperationQueueRow>(rows.Count);
            foreach (var row in rows)
            {
                var predecessor = await db.ManufacturingOrderOperations.AsNoTracking().Where(x => x.TenantId == tenantId &&
                    x.ManufacturingOrderId == row.order.Id && x.Sequence < row.op.Sequence).OrderByDescending(x => x.Sequence)
                    .Select(x => new { x.Status, x.CompletedAt }).FirstOrDefaultAsync(ct);
                var predecessorsComplete = !await db.ManufacturingOrderOperations.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.ManufacturingOrderId == row.order.Id &&
                    x.Sequence < row.op.Sequence && x.Status != ManufacturingOperationStatus.Completed, ct);
                var reason = OperationStartBlockedReason(row.order.Status, row.op, predecessorsComplete, predecessor?.Status ?? ManufacturingOperationStatus.Completed,
                    predecessor?.CompletedAt, today);
                var employee = row.op.PerformedByEmployeeId is { } employeeId
                    ? await db.EmployeeRecords.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == employeeId).Select(x => x.FullName).FirstOrDefaultAsync(ct)
                    : null;
                result.Add(new(row.op.Id, row.order.Id, row.order.Code, row.order.Status.ToString(), row.product.Code, row.product.Name,
                    row.order.PlannedQuantity, row.op.Sequence, row.op.WorkCenterId, row.op.WorkCenterCodeSnapshot, row.op.WorkCenterNameSnapshot,
                    row.op.Status.ToString(), row.op.ScheduledStartDate, row.op.ScheduledStartMinuteOfDay, row.op.ScheduledEndDate,
                    row.op.ScheduledEndMinuteOfDay, row.op.SetupMinutes, row.op.RunMinutes, row.op.ActualSetupMinutes, row.op.ActualRunMinutes,
                    row.op.StartedAt, row.op.CompletedAt, employee, reason is null, row.op.Status == ManufacturingOperationStatus.InProgress, reason));
            }
            return Results.Ok(result);
        });

        group.MapGet("/completions", async (DateOnly? from, DateOnly? to, string? q, bool? onlyScrap, int? page, int? pageSize,
            ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            var start = from ?? today.AddDays(-29); var end = to ?? today;
            var pageNo = page is null or 0 ? 1 : page.Value;
            var size = pageSize is null or 0 ? 25 : pageSize.Value;
            if (end < start || end.DayNumber - start.DayNumber >= 366)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["to"] = ["Tarih aralığı en fazla 366 gün olmalıdır."] });
            if (pageNo < 1 || size is < 1 or > 200)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["pageSize"] = ["Sayfa 1'den başlamalı, sayfa boyutu 1–200 olmalıdır."] });
            var query = from order in db.ManufacturingOrders.AsNoTracking()
                join bom in db.BillOfMaterials.AsNoTracking() on new { order.TenantId, Id = order.BillOfMaterialId } equals new { bom.TenantId, Id = bom.Id }
                join product in db.StockItems.AsNoTracking() on new { bom.TenantId, Id = bom.ProductStockItemId } equals new { product.TenantId, Id = product.Id }
                join warehouse in db.Warehouses.AsNoTracking() on new { order.TenantId, Id = order.WarehouseId } equals new { warehouse.TenantId, Id = warehouse.Id }
                where order.TenantId == tenantId && order.Status == ManufacturingOrderStatus.Completed && order.CompletedAt != null
                select new { order, product, warehouse };
            var search = q?.Trim();
            if (!string.IsNullOrEmpty(search)) query = query.Where(x => x.order.Code.Contains(search) || x.product.Code.Contains(search) || x.product.Name.Contains(search));
            var candidates = await query.OrderByDescending(x => x.order.CompletedAt).ToListAsync(ct);
            var rows = new List<ManufacturingCompletionRow>();
            foreach (var x in candidates)
            {
                if (AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(x.order.CompletedAt!.Value) < start || AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(x.order.CompletedAt.Value) > end) continue;
                if (onlyScrap == true && (x.order.ScrapQuantity ?? 0m) <= 0m) continue;
                var movements = await db.InventoryTransactions.AsNoTracking().Where(m => m.TenantId == tenantId && m.ManufacturingOrderId == x.order.Id && m.Direction == InventoryDirection.Receipt).ToListAsync(ct);
                var totalCost = movements.Count > 0 && movements.All(m => m.UnitCostBase != null)
                    ? movements.Sum(m => m.Quantity * m.UnitCostBase!.Value) : (decimal?)null;
                var good = x.order.ActualGoodQuantity ?? 0m; var scrap = x.order.ScrapQuantity ?? 0m;
                rows.Add(new(x.order.Id, x.order.Code, x.order.CompletedAt.Value, x.product.Code, x.product.Name, x.warehouse.Name,
                    x.order.PlannedQuantity, good, scrap, x.order.PlannedQuantity == 0 ? 0m : decimal.Round(scrap * 100m / x.order.PlannedQuantity, 2),
                    x.order.ScrapReason, totalCost, totalCost is null || good == 0 ? null : decimal.Round(totalCost.Value / good, 8)));
            }
            var reasons = rows.Where(x => x.ScrapQuantity > 0).GroupBy(x => x.ScrapReason ?? "Belirtilmedi")
                .Select(g => new { reason = g.Key, orderCount = g.Count(), scrapQuantity = g.Sum(x => x.ScrapQuantity) })
                .OrderByDescending(x => x.scrapQuantity).ThenBy(x => x.reason).Take(10).ToArray();
            var totalCount = rows.Count; var totalGood = rows.Sum(x => x.ActualGoodQuantity); var totalScrap = rows.Sum(x => x.ScrapQuantity);
            return Results.Ok(new { items = rows.Skip((pageNo - 1) * size).Take(size), page = pageNo, pageSize = size, totalCount,
                orderCount = totalCount, totalGoodQuantity = totalGood, totalScrapQuantity = totalScrap,
                scrapRatePercent = rows.Sum(x => x.PlannedQuantity) == 0 ? 0m : decimal.Round(totalScrap * 100m / rows.Sum(x => x.PlannedQuantity), 2), scrapReasons = reasons });
        });

        workCenters.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            return Results.Ok(await db.ManufacturingWorkCenters.AsNoTracking().Where(x => x.TenantId == tenantId)
                .OrderBy(x => x.Code).Take(200).Select(x => new WorkCenterView(x.Id, x.Code, x.Name, x.CapacityMinutesPerDay,
                    x.LaborCostPerHourBase, x.OverheadCostPerHourBase, x.IsActive, x.WorkingDaysMask,
                    x.ShiftStartMinuteOfDay, x.ShiftEndMinuteOfDay)).ToListAsync(ct));
        });

        workCenters.MapGet("/search", async (string? q, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var term = q?.Trim().ToUpperInvariant();
            if (term is null || term.Length is < 2 or > 100)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["q"] = ["İş merkezi araması 2–100 karakter olmalıdır."] });

            var query = db.ManufacturingWorkCenters.AsNoTracking().Where(x => x.TenantId == tenantId &&
                (x.Code.ToUpper().Contains(term) || x.Name.ToUpper().Contains(term)));
            var totalCount = await query.CountAsync(ct);
            var items = await query.OrderBy(x => x.Code).Take(10)
                .Select(x => new WorkCenterAssistantSearchItem(x.Code, x.Name, x.CapacityMinutesPerDay, x.IsActive,
                    x.WorkingDaysMask, x.ShiftStartMinuteOfDay, x.ShiftEndMinuteOfDay))
                .ToListAsync(ct);
            return Results.Ok(new { totalCount, items });
        });

        workCenters.MapGet("/{id:guid}/calendar", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var center = await db.ManufacturingWorkCenters.AsNoTracking()
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (center is null) return Results.NotFound();
            var overrides = await db.ManufacturingWorkCenterCapacityOverrides.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).OrderBy(x => x.WorkDate)
                .Select(x => new WorkCenterCapacityOverrideView(x.WorkDate, x.CapacityMinutes, x.Note)).ToListAsync(ct);
            var annualRules = await db.ManufacturingWorkCenterAnnualCapacityRules.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).OrderBy(x => x.Month).ThenBy(x => x.Day)
                .Select(x => new WorkCenterAnnualCapacityRuleView(x.Month, x.Day, x.CapacityMinutes, x.Note)).ToListAsync(ct);
            var rotations = await db.ManufacturingWorkCenterShiftRotations.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).OrderBy(x => x.EffectiveFromDate)
                .Select(x => new WorkCenterShiftRotationView(x.EffectiveFromDate, x.EffectiveToDate, x.Note,
                    x.Days.OrderBy(d => d.DayIndex).Select(d => new WorkCenterShiftRotationDayView(d.DayIndex, d.CapacityMinutes,
                        d.ShiftStartMinuteOfDay, d.ShiftEndMinuteOfDay)).ToArray())).ToListAsync(ct);
            return Results.Ok(new WorkCenterCalendarView(center.Id, center.WorkingDaysMask, center.ShiftStartMinuteOfDay,
                center.ShiftEndMinuteOfDay, overrides, annualRules, rotations));
        });

        workCenters.MapGet("/{id:guid}/setup-rules", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            if (!await db.ManufacturingWorkCenters.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == id, ct)) return Results.NotFound();
            var rules = await db.ManufacturingSetupTransitionRules.AsNoTracking().Where(x => x.TenantId == tenantId && x.WorkCenterId == id)
                .OrderBy(x => x.FromSetupFamilyCode).ThenBy(x => x.ToSetupFamilyCode)
                .Select(x => new SetupTransitionRuleView(x.FromSetupFamilyCode, x.ToSetupFamilyCode, x.SetupMinutes, x.IsTransitionAllowed)).ToListAsync(ct);
            return Results.Ok(rules);
        });

        workCenters.MapPut("/{id:guid}/setup-rules", async (Guid id, SetupTransitionRulesWriteRequest request,
            ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var rules = request.Rules ?? [];
            static string? NormalizeFamily(string? value)
            {
                var normalized = value?.Trim().ToUpperInvariant() ?? "";
                return normalized.Length <= 48 && (normalized.Length == 0 || Regex.IsMatch(normalized, "^[A-Z0-9][A-Z0-9._-]*$")) ? normalized : null;
            }
            var normalizedRules = rules.Select(x => (From: NormalizeFamily(x.FromSetupFamilyCode), To: NormalizeFamily(x.ToSetupFamilyCode), x.SetupMinutes, x.IsTransitionAllowed)).ToArray();
            if (rules.Count > 500 || normalizedRules.Any(x => x.From is null || x.To is null || (x.From == "" && x.To == "") ||
                    x.SetupMinutes is < 0m or > 9999999999.99m || (!x.IsTransitionAllowed && x.SetupMinutes != 0m)) ||
                normalizedRules.GroupBy(x => (x.From, x.To)).Any(x => x.Count() > 1))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["rules"] = ["En fazla 500 benzersiz aile geçişi tanımlayın. Aile kodları 48 karakteri aşamaz; yasak geçişte setup süresi 0 olmalıdır."] });
            var center = await db.ManufacturingWorkCenters.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (center is null) return Results.NotFound();
            var invalidFamily = await FindInvalidSetupFamilyAsync(db, tenantId, normalizedRules.SelectMany(x => new[] { x.From, x.To }), ct);
            if (invalidFamily is not null) return Results.BadRequest(new { error = $"Kurulum ailesi '{invalidFamily}' tanımlı değil veya pasif." });
            var current = await db.ManufacturingSetupTransitionRules.Where(x => x.TenantId == tenantId && x.WorkCenterId == id).ToListAsync(ct);
            db.ManufacturingSetupTransitionRules.RemoveRange(current);
            var replacements = normalizedRules.Select(x => new ManufacturingSetupTransitionRule { TenantId = tenantId, WorkCenterId = id,
                FromSetupFamilyCode = x.From!, ToSetupFamilyCode = x.To!, SetupMinutes = decimal.Round(x.SetupMinutes, 2, MidpointRounding.AwayFromZero),
                IsTransitionAllowed = x.IsTransitionAllowed }).ToArray();
            db.ManufacturingSetupTransitionRules.AddRange(replacements);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.work-center.setup-rules-updated", Resource = $"{center.Code}:{replacements.Length}" });
            await db.SaveChangesAsync(ct);
            return Results.Ok(replacements.OrderBy(x => x.FromSetupFamilyCode).ThenBy(x => x.ToSetupFamilyCode)
                .Select(x => new SetupTransitionRuleView(x.FromSetupFamilyCode, x.ToSetupFamilyCode, x.SetupMinutes, x.IsTransitionAllowed)).ToArray());
        });

        workCenters.MapPut("/{id:guid}/calendar", async (Guid id, WorkCenterCalendarWriteRequest request,
            ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var overrides = request.CapacityOverrides ?? [];
            var annualRules = request.AnnualCapacityRules;
            var rotations = request.ShiftRotations;
            static bool ValidMonthDay(int month, int day) => month is >= 1 and <= 12 && day >= 1 && day <= DateTime.DaysInMonth(2000, month);
            if (request.WorkingDaysMask is < 0 or > 127 || overrides.Count > 366 || (annualRules?.Count ?? 0) > 366 || (rotations?.Count ?? 0) > 100 ||
                request.ShiftStartMinuteOfDay is < 0 or > 1439 || request.ShiftEndMinuteOfDay is < 1 or > 1440 ||
                (request.ShiftStartMinuteOfDay ?? 480) >= (request.ShiftEndMinuteOfDay ?? 1440) ||
                overrides.Any(x => x.CapacityMinutes is < 0 or > 1440 || x.Note?.Length > 200) ||
                overrides.GroupBy(x => x.WorkDate).Any(x => x.Count() > 1) ||
                (annualRules?.Any(x => !ValidMonthDay(x.Month, x.Day) || x.CapacityMinutes is < 0 or > 1440 || x.Note?.Length > 200) ?? false) ||
                (annualRules?.GroupBy(x => (x.Month, x.Day)).Any(x => x.Count() > 1) ?? false) ||
                (rotations?.Any(r => r.EffectiveToDate is { } to && to < r.EffectiveFromDate || r.Note?.Length > 200 || r.Days is null ||
                    r.Days.Count is < 1 or > 366 || r.Days.Select(d => d.DayIndex).Distinct().Count() != r.Days.Count ||
                    !r.Days.Select(d => d.DayIndex).Order().SequenceEqual(Enumerable.Range(0, r.Days.Count)) ||
                    r.Days.Any(d => d.CapacityMinutes is < 0 or > 1440 || d.ShiftStartMinuteOfDay is < 0 or > 1439 ||
                        d.ShiftEndMinuteOfDay is < 1 or > 1440 || d.ShiftEndMinuteOfDay <= d.ShiftStartMinuteOfDay)) ?? false) ||
                (rotations is not null && HasOverlappingRotations(rotations)))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["calendar"] = ["Çalışma günü maskesi 0–127; kapasite 0–1440 dakika olmalıdır. Döngü 1–366 günlük, ardışık indeksli vardiya günlerinden oluşmalı; vardiya saatleri geçerli ve etkin tarih aralıkları çakışmasız olmalıdır."] });

            await using var transaction = await BeginMutationAsync(db, ct);
            var center = db.Database.IsSqlServer()
                ? await db.ManufacturingWorkCenters.FromSqlInterpolated($"SELECT * FROM [dbo].[ManufacturingWorkCenters] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(ct)
                : await db.ManufacturingWorkCenters.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (center is null) return Results.NotFound();
            center.WorkingDaysMask = request.WorkingDaysMask;
            if (request.ShiftStartMinuteOfDay is { } shiftStart) center.ShiftStartMinuteOfDay = shiftStart;
            if (request.ShiftEndMinuteOfDay is { } shiftEnd) center.ShiftEndMinuteOfDay = shiftEnd;
            if (center.ShiftEndMinuteOfDay <= center.ShiftStartMinuteOfDay)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["calendar"] = ["Vardiya bitiş dakikası başlangıç dakikasından sonra ve 1440 veya önce olmalıdır."] });
            var current = await db.ManufacturingWorkCenterCapacityOverrides
                .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).ToListAsync(ct);
            db.ManufacturingWorkCenterCapacityOverrides.RemoveRange(current);
            var replacements = overrides.Select(x => new ManufacturingWorkCenterCapacityOverride
            {
                TenantId = tenantId, WorkCenterId = id, WorkDate = x.WorkDate, CapacityMinutes = x.CapacityMinutes,
                Note = string.IsNullOrWhiteSpace(x.Note) ? null : x.Note.Trim()
            }).ToArray();
            db.ManufacturingWorkCenterCapacityOverrides.AddRange(replacements);
            ManufacturingWorkCenterAnnualCapacityRule[] annualResponseRows;
            if (annualRules is not null)
            {
                var currentAnnualRules = await db.ManufacturingWorkCenterAnnualCapacityRules
                    .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).ToListAsync(ct);
                db.ManufacturingWorkCenterAnnualCapacityRules.RemoveRange(currentAnnualRules);
                annualResponseRows = annualRules.Select(x => new ManufacturingWorkCenterAnnualCapacityRule
                {
                    TenantId = tenantId, WorkCenterId = id, Month = x.Month, Day = x.Day, CapacityMinutes = x.CapacityMinutes,
                    Note = string.IsNullOrWhiteSpace(x.Note) ? null : x.Note.Trim()
                }).ToArray();
                db.ManufacturingWorkCenterAnnualCapacityRules.AddRange(annualResponseRows);
            }
            else
            {
                // Preserve compatibility with older calendar clients that do not know
                // about annual rules, while still returning the complete calendar state.
                annualResponseRows = await db.ManufacturingWorkCenterAnnualCapacityRules
                    .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).OrderBy(x => x.Month).ThenBy(x => x.Day).ToArrayAsync(ct);
            }
            WorkCenterShiftRotationView[] rotationResponseRows;
            if (rotations is not null)
            {
                var currentRotations = await db.ManufacturingWorkCenterShiftRotations
                    .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).ToListAsync(ct);
                db.ManufacturingWorkCenterShiftRotations.RemoveRange(currentRotations);
                var replacementRotations = rotations.Select(r => new ManufacturingWorkCenterShiftRotation
                {
                    TenantId = tenantId, WorkCenterId = id, EffectiveFromDate = r.EffectiveFromDate,
                    EffectiveToDate = r.EffectiveToDate, Note = string.IsNullOrWhiteSpace(r.Note) ? null : r.Note.Trim(),
                    Days = r.Days.OrderBy(d => d.DayIndex).Select(d => new ManufacturingWorkCenterShiftRotationDay
                    {
                        TenantId = tenantId, DayIndex = d.DayIndex, CapacityMinutes = d.CapacityMinutes,
                        ShiftStartMinuteOfDay = d.ShiftStartMinuteOfDay, ShiftEndMinuteOfDay = d.ShiftEndMinuteOfDay
                    }).ToArray()
                }).ToArray();
                db.ManufacturingWorkCenterShiftRotations.AddRange(replacementRotations);
                rotationResponseRows = replacementRotations.OrderBy(x => x.EffectiveFromDate).Select(x => new WorkCenterShiftRotationView(x.EffectiveFromDate,
                    x.EffectiveToDate, x.Note, x.Days.OrderBy(d => d.DayIndex).Select(d => new WorkCenterShiftRotationDayView(d.DayIndex,
                        d.CapacityMinutes, d.ShiftStartMinuteOfDay, d.ShiftEndMinuteOfDay)).ToArray())).ToArray();
            }
            else
            {
                rotationResponseRows = await db.ManufacturingWorkCenterShiftRotations.AsNoTracking()
                    .Where(x => x.TenantId == tenantId && x.WorkCenterId == id).OrderBy(x => x.EffectiveFromDate)
                    .Select(x => new WorkCenterShiftRotationView(x.EffectiveFromDate, x.EffectiveToDate, x.Note,
                        x.Days.OrderBy(d => d.DayIndex).Select(d => new WorkCenterShiftRotationDayView(d.DayIndex, d.CapacityMinutes,
                            d.ShiftStartMinuteOfDay, d.ShiftEndMinuteOfDay)).ToArray())).ToArrayAsync(ct);
            }
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.work-center.calendar-updated",
                Resource = $"{center.Code}:{request.WorkingDaysMask}:{replacements.Length}:annual:{annualResponseRows.Length}" });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
            { return Results.Conflict(new { error = "Takvimde aynı iş merkezi için yinelenen tarih veya yıllık kural var." }); }
            if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(new WorkCenterCalendarView(center.Id, center.WorkingDaysMask, center.ShiftStartMinuteOfDay, center.ShiftEndMinuteOfDay,
                replacements.OrderBy(x => x.WorkDate).Select(x => new WorkCenterCapacityOverrideView(x.WorkDate, x.CapacityMinutes, x.Note)).ToArray(),
                annualResponseRows.OrderBy(x => x.Month).ThenBy(x => x.Day)
                    .Select(x => new WorkCenterAnnualCapacityRuleView(x.Month, x.Day, x.CapacityMinutes, x.Note)).ToArray(), rotationResponseRows));
        });

        workCenters.MapPost("/", async (WorkCenterWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var code = request.Code?.Trim().ToUpperInvariant(); var name = request.Name?.Trim();
            if (!ValidCode(code) || string.IsNullOrWhiteSpace(name) || name.Length > 160 || request.CapacityMinutesPerDay is < 1 or > 1440 ||
                request.WorkingDaysMask is < 0 or > 127 ||
                request.ShiftStartMinuteOfDay is < 0 or > 1439 || request.ShiftEndMinuteOfDay is < 1 or > 1440 ||
                (request.ShiftStartMinuteOfDay ?? 480) >= (request.ShiftEndMinuteOfDay ?? Math.Min(1440, (request.ShiftStartMinuteOfDay ?? 480) + request.CapacityMinutesPerDay)) ||
                request.LaborCostPerHourBase is < 0m or > 99999999999999.9999m || request.OverheadCostPerHourBase is < 0m or > 99999999999999.9999m)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["workCenter"] = ["Kod, ad, günlük kapasite (1–1440 dakika) ve geçerli saatlik maliyetler zorunludur."] });
            if (await db.ManufacturingWorkCenters.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu tenant için iş merkezi kodu zaten kullanımda." });
            var center = new ManufacturingWorkCenter { TenantId = tenantId, Code = code!, Name = name!, CapacityMinutesPerDay = request.CapacityMinutesPerDay,
                WorkingDaysMask = request.WorkingDaysMask ?? 127,
                ShiftStartMinuteOfDay = request.ShiftStartMinuteOfDay ?? 480,
                ShiftEndMinuteOfDay = request.ShiftEndMinuteOfDay ?? Math.Min(1440, (request.ShiftStartMinuteOfDay ?? 480) + request.CapacityMinutesPerDay),
                LaborCostPerHourBase = decimal.Round(request.LaborCostPerHourBase, 4, MidpointRounding.AwayFromZero),
                OverheadCostPerHourBase = decimal.Round(request.OverheadCostPerHourBase, 4, MidpointRounding.AwayFromZero) };
            db.ManufacturingWorkCenters.Add(center);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.work-center.created", Resource = code! });
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/manufacturing/work-centers/{center.Id}", new WorkCenterView(center.Id, center.Code, center.Name,
                center.CapacityMinutesPerDay, center.LaborCostPerHourBase, center.OverheadCostPerHourBase, center.IsActive, center.WorkingDaysMask,
                center.ShiftStartMinuteOfDay, center.ShiftEndMinuteOfDay));
        });

        workCenters.MapPut("/{id:guid}", async (Guid id, WorkCenterUpdateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var center = await db.ManufacturingWorkCenters.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (center is null) return Results.NotFound();
            var name = request.Name?.Trim();
            if (request.Code is not null && !string.Equals(request.Code.Trim(), center.Code, StringComparison.OrdinalIgnoreCase))
                return Results.BadRequest(new { error = "İş merkezi kodu değiştirilemez." });
            if (string.IsNullOrWhiteSpace(name) || name.Length > 160 || request.CapacityMinutesPerDay is < 1 or > 1440 ||
                request.LaborCostPerHourBase is < 0m or > 99999999999999.9999m || request.OverheadCostPerHourBase is < 0m or > 99999999999999.9999m)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["workCenter"] = ["Kod, ad, günlük kapasite (1–1440 dakika) ve geçerli saatlik maliyetler zorunludur."] });
            center.Name = name!; center.CapacityMinutesPerDay = request.CapacityMinutesPerDay;
            center.LaborCostPerHourBase = decimal.Round(request.LaborCostPerHourBase, 4, MidpointRounding.AwayFromZero);
            center.OverheadCostPerHourBase = decimal.Round(request.OverheadCostPerHourBase, 4, MidpointRounding.AwayFromZero);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.work-center.updated", Resource = center.Code });
            await db.SaveChangesAsync(ct);
            return Results.Ok(new WorkCenterView(center.Id, center.Code, center.Name, center.CapacityMinutesPerDay, center.LaborCostPerHourBase,
                center.OverheadCostPerHourBase, center.IsActive, center.WorkingDaysMask, center.ShiftStartMinuteOfDay, center.ShiftEndMinuteOfDay));
        });

        workCenters.MapPost("/{id:guid}/deactivate", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var center = await db.ManufacturingWorkCenters.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (center is null) return Results.NotFound();
            if (!center.IsActive) return Results.Conflict(new { error = "İş merkezi zaten pasif." });
            var openCount = await (from operation in db.ManufacturingOrderOperations.AsNoTracking()
                join order in db.ManufacturingOrders.AsNoTracking() on new { operation.TenantId, operation.ManufacturingOrderId } equals new { order.TenantId, ManufacturingOrderId = order.Id }
                where operation.TenantId == tenantId && operation.WorkCenterId == id && (order.Status == ManufacturingOrderStatus.Planned || order.Status == ManufacturingOrderStatus.Released)
                select operation.Id).CountAsync(ct);
            if (openCount > 0) return Results.Conflict(new { error = $"{openCount} açık üretim emri operasyonu bu iş merkezini kullanıyor." });
            center.IsActive = false;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.work-center.deactivated", Resource = center.Code });
            await db.SaveChangesAsync(ct); return Results.Ok();
        });
        workCenters.MapPost("/{id:guid}/activate", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var center = await db.ManufacturingWorkCenters.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (center is null) return Results.NotFound();
            if (center.IsActive) return Results.Conflict(new { error = "İş merkezi zaten etkin." });
            center.IsActive = true;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.work-center.activated", Resource = center.Code });
            await db.SaveChangesAsync(ct); return Results.Ok();
        });

        group.MapPost("/mrp/plan", async (MrpPlanRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var requestedDemand = request.Demand ?? [];
            if (request.WarehouseId == Guid.Empty || requestedDemand.Count > 100 || (requestedDemand.Count == 0 && !request.IncludeOpenSalesOrders) ||
                requestedDemand.Any(x => x.StockItemId == Guid.Empty || x.Quantity is <= 0m or > 99999999999999.9999m) ||
                requestedDemand.GroupBy(x => (x.StockItemId, x.RequiredByDate ?? request.PlanDate)).Any(x => x.Count() > 1))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["demand"] = ["Plan için depo ve 1–100 benzersiz tarih/stok kombinasyonlu, pozitif talep satırı gereklidir."] });
            var planningDate = request.PlanDate ?? AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            if (planningDate < today.AddYears(-10) || planningDate > today.AddYears(10))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["planDate"] = ["Planlama tarihi bugünün en fazla 10 yıl öncesi/sonrası olabilir."] });
            if (requestedDemand.Any(x => x.RequiredByDate is { } due && (due < planningDate.AddYears(-10) || due > planningDate.AddYears(10))))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["demand"] = ["İhtiyaç tarihleri planlama tarihinin en fazla 10 yıl öncesi/sonrası olabilir."] });
            if (!await db.Warehouses.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == request.WarehouseId && x.IsActive, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["warehouseId"] = ["Aktif depo bulunamadı."] });
            var itemIds = requestedDemand.Select(x => x.StockItemId).Distinct().ToArray();
            if (await db.StockItems.AsNoTracking().CountAsync(x => x.TenantId == tenantId && x.IsActive && itemIds.Contains(x.Id), ct) != itemIds.Length)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["demand"] = ["Talep satırlarından biri bu tenantta bulunamadı veya pasif."] });
            try
            {
                var result = await CalculateMrpAsync(db, tenantId, request, ct);
                if (result.Error is not null) return Results.Conflict(new { error = result.Error });
                if (result.Plan!.Lines.Count > 500 || result.Plan.Lines.Sum(x => x.Sources.Count) > 5000)
                    return Results.Conflict(new { error = "Plan saklama sınırı aşıldı; talebi daraltıp yeniden hesaplayın." });
                var snapshot = new MrpPlanSnapshot
                {
                    TenantId = tenantId,
                    WarehouseId = result.Plan.WarehouseId,
                    PlanDate = planningDate,
                    IncludesOpenSalesOrders = result.Plan.IncludesOpenSalesOrders,
                    SupplyCaveat = result.Plan.SupplyCaveat,
                    ResultJson = JsonSerializer.Serialize(result.Plan),
                    CreatedByUserId = userId
                };
                db.MrpPlanSnapshots.Add(snapshot);
                db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.mrp-plan.created", Resource = snapshot.Id.ToString() });
                await db.SaveChangesAsync(ct);
                return Results.Ok(result.Plan with { PlanId = snapshot.Id });
            }
            catch (OverflowException)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["demand"] = ["Reçete patlatma miktarı desteklenen decimal sınırını aşıyor."] });
            }
        }).WithName("PlanMaterialRequirements");

        group.MapGet("/mrp/plans", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var rows = await db.MrpPlanSnapshots.AsNoTracking().Where(x => x.TenantId == tenantId)
                .OrderByDescending(x => x.CreatedAt).Take(100)
                .Select(x => new MrpPlanHistoryView(x.Id, x.WarehouseId, x.PlanDate, x.IncludesOpenSalesOrders, x.CreatedAt, x.CreatedByUserId))
                .ToListAsync(ct);
            return Results.Ok(rows);
        }).WithName("ListMrpPlans");

        group.MapGet("/mrp/plans/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var snapshot = await db.MrpPlanSnapshots.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (snapshot is null) return Results.NotFound();
            var plan = JsonSerializer.Deserialize<MrpPlanView>(snapshot.ResultJson);
            var converted = ReadMrpConversionState(snapshot.ConversionStateJson);
            return plan is null ? Results.Problem("MRP plan snapshot could not be read.", statusCode: 500) : Results.Ok(plan with { PlanId = snapshot.Id, ConvertedLineIndexes = converted.Select(x => x.LineIndex).ToArray() });
        }).WithName("GetMrpPlan");

        group.MapPost("/mrp/plans/{id:guid}/convert", async (Guid id, MrpPlanConvertRequest request, ClaimsPrincipal user,
            TenantDbContext db, PlatformDbContext platformDb, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            if (!request.Confirm || request.Lines is null || request.Lines.Count is < 1 or > 100 ||
                request.Lines.Select(x => x.LineIndex).Distinct().Count() != request.Lines.Count || request.Lines.Any(x => x.LineIndex < 0))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["confirmation"] = ["En az bir benzersiz öneri satırı seçin ve dönüşümü açıkça onaylayın."] });

            var snapshot = await db.MrpPlanSnapshots.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (snapshot is null) return Results.NotFound();
            var plan = JsonSerializer.Deserialize<MrpPlanView>(snapshot.ResultJson);
            if (plan is null) return Results.Problem("MRP plan snapshot could not be read.", statusCode: 500);
            var selected = new List<(int Index, MrpLineView Line, MrpPlanConvertLineRequest Choice)>();
            foreach (var choice in request.Lines)
            {
                if (choice.LineIndex >= plan.Lines.Count) return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Seçilen öneri satırı bu planda bulunamadı."] });
                var line = plan.Lines[choice.LineIndex];
                if (line.Recommendation is not ("Üret" or "Satın al") || line.NetRequirement <= 0m || line.Issue is not null)
                    return Results.Conflict(new { error = $"{line.StockCode} satırı uygulanabilir bir üretim/satın alma önerisi değil." });
                selected.Add((choice.LineIndex, line, choice));
            }
            var previous = ReadMrpConversionState(snapshot.ConversionStateJson);
            var previousIndexes = previous.Select(x => x.LineIndex).ToHashSet();
            if (selected.Any(x => previousIndexes.Contains(x.Index))) return Results.Conflict(new { error = "Bu plan satırlarından en az biri daha önce emre dönüştürüldü." });

            var purchaseLines = selected.Where(x => x.Line.Recommendation == "Satın al").ToArray();
            if (purchaseLines.Length > 0 && request.PurchaseRequestProjectId is { } projectId
                && !await db.OperationalProjects.AnyAsync(x => x.TenantId == tenantId && x.Id == projectId, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["purchaseRequestProjectId"] = ["Proje bu tenant içinde bulunamadı."] });
            TenantMembership? userMembership = null;
            if (purchaseLines.Length > 0)
            {
                userMembership = await platformDb.TenantMemberships.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.UserId == userId, ct);
                if (userMembership is null) return Results.Forbid();
            }
            if (!await db.Warehouses.AnyAsync(x => x.TenantId == tenantId && x.Id == snapshot.WarehouseId && x.IsActive, ct))
                return Results.Conflict(new { error = "Planın deposu artık etkin değil; yeni plan hesaplayın." });

            var fieldDefinitions = await db.PurchaseRequestCustomFieldDefinitions.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.IsActive).ToListAsync(ct);
            var normalizedFields = new Dictionary<Guid, (PurchaseRequestCustomFieldDefinition Definition, string Value)>();
            var fieldErrors = new Dictionary<string, string[]>();
            if (purchaseLines.Length > 0)
            {
                if (request.PurchaseRequestCustomFields is { Count: > 40 })
                    fieldErrors["purchaseRequestCustomFields"] = ["En fazla 40 özel alan gönderilebilir."];
                var byCode = fieldDefinitions.ToDictionary(x => x.Code, StringComparer.Ordinal);
                if (request.PurchaseRequestCustomFields is not null)
                foreach (var (code, rawValue) in request.PurchaseRequestCustomFields)
                {
                    if (!byCode.TryGetValue(code, out var definition)) { fieldErrors[$"purchaseRequestCustomFields.{code}"] = ["Alan kodu bu tenant içinde etkin değil."]; continue; }
                    if (!StockCustomFieldValidation.TryNormalize(definition.DataType, definition.MaxLength, rawValue, out var value, definition.OptionsJson))
                    { fieldErrors[$"purchaseRequestCustomFields.{code}"] = [$"'{definition.Label}' alanı geçersiz."]; continue; }
                    if (value.Length > 0) normalizedFields[definition.Id] = (definition, value);
                }
                foreach (var definition in fieldDefinitions.Where(x => x.IsRequired && !normalizedFields.ContainsKey(x.Id)))
                    fieldErrors[$"purchaseRequestCustomFields.{definition.Code}"] = [$"'{definition.Label}' alanı zorunludur."];
            }
            if (fieldErrors.Count > 0) return Results.ValidationProblem(fieldErrors);

            foreach (var suggestion in selected.Where(x => x.Line.Recommendation == "Üret"))
            {
                var candidates = await db.BillOfMaterials.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && x.ProductStockItemId == suggestion.Line.StockItemId)
                    .Select(x => x.Id).ToListAsync(ct);
                var bomId = suggestion.Choice.BillOfMaterialId ?? (candidates.Count == 1 ? candidates[0] : Guid.Empty);
                if (bomId == Guid.Empty || !candidates.Contains(bomId))
                    return Results.ValidationProblem(new Dictionary<string, string[]> { [$"lines[{suggestion.Index}].billOfMaterialId"] = ["Bu üretim önerisi için geçerli aktif ürün reçetesini seçin."] });
            }

            Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction? transaction = null;
            try
            {
                if (db.Database.IsRelational()) transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
                snapshot = await LockMrpPlanSnapshotAsync(db, tenantId, id, ct);
                if (snapshot is null) return Results.NotFound();
                await db.Entry(snapshot).ReloadAsync(ct);
                previous = ReadMrpConversionState(snapshot.ConversionStateJson);
                previousIndexes = previous.Select(x => x.LineIndex).ToHashSet();
                if (selected.Any(x => previousIndexes.Contains(x.Index)))
                    return Results.Conflict(new { error = "Bu plan satırlarından en az biri eşzamanlı başka bir işlemde emre dönüştürüldü; planı yenileyin." });
                if (!await db.Warehouses.AnyAsync(x => x.TenantId == tenantId && x.Id == snapshot.WarehouseId && x.IsActive, ct))
                    return Results.Conflict(new { error = "Planın deposu artık etkin değil; yeni plan hesaplayın." });
                var requestDate = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
                var created = new List<MrpConversionResult>();
                foreach (var suggestion in selected)
                {
                    var code = $"MRP-{id.ToString("N")[..8]}-{suggestion.Index + 1}";
                    if (suggestion.Line.Recommendation == "Satın al")
                    {
                        var item = await db.StockItems.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == suggestion.Line.StockItemId && x.IsActive, ct);
                        if (item is null) return Results.Conflict(new { error = $"{suggestion.Line.StockCode} stok kartı artık etkin değil." });
                        if (item.TrackingMode == InventoryTrackingMode.Serial && suggestion.Line.NetRequirement != decimal.Truncate(suggestion.Line.NetRequirement))
                            return Results.Conflict(new { error = $"{item.Code} seri izlemeli olduğu için önerilen miktar tam sayı olmalıdır." });
                        if (await db.PurchaseRequests.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                            return Results.Conflict(new { error = $"Oluşturma kodu {code} zaten kullanılıyor." });
                        var purchaseRequest = new PurchaseRequest { TenantId = tenantId, ProjectId = request.PurchaseRequestProjectId, RequestedByUserId = userId,
                            RequestedBy = userMembership!, Code = code, RequestDate = requestDate,
                            NeededByDate = suggestion.Line.RequiredByDate < requestDate ? requestDate : suggestion.Line.RequiredByDate,
                            Description = $"MRP planı {id:N} · {item.Code} için önerilen sipariş tarihi {suggestion.Line.RecommendedOrderDate}, ihtiyaç tarihi {suggestion.Line.RequiredByDate}" };
                        purchaseRequest.Lines.Add(new PurchaseRequestLine { TenantId = tenantId, PurchaseRequest = purchaseRequest,
                            LineNumber = 1, StockItemId = item.Id, StockCode = item.Code, StockName = item.Name,
                            UnitCode = item.UnitCode, Quantity = suggestion.Line.NetRequirement });
                        foreach (var (definitionId, value) in normalizedFields)
                        {
                            purchaseRequest.CustomFieldValues.Add(new PurchaseRequestCustomFieldValue { TenantId = tenantId, PurchaseRequestId = purchaseRequest.Id,
                                DefinitionId = definitionId, Value = value.Value, DefinitionVersion = value.Definition.Version });
                            db.PurchaseRequestCustomFieldValueRevisions.Add(new PurchaseRequestCustomFieldValueRevision { TenantId = tenantId,
                                PurchaseRequestId = purchaseRequest.Id, DefinitionId = definitionId, NewValue = value.Value,
                                DefinitionVersion = value.Definition.Version, ChangedByUserId = userId });
                        }
                        db.PurchaseRequests.Add(purchaseRequest);
                        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "purchase-request.submitted-from-mrp", Resource = code });
                        var requestRuleOutcome = await BusinessRuleEndpoints.ApplyPurchaseRequestRulesAsync(db, purchaseRequest, ct);
                        if (requestRuleOutcome.Blocks.Count > 0)
                            return Results.Conflict(new { error = requestRuleOutcome.Blocks[0].Message, code = "blocked" });
                        created.Add(new MrpConversionResult(suggestion.Index, "PurchaseRequest", purchaseRequest.Id, code));
                    }
                    else
                    {
                        var bom = await db.BillOfMaterials.Include(x => x.Lines).Include(x => x.Operations).ThenInclude(x => x.EligibleWorkCenters)
                            .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == suggestion.Choice.BillOfMaterialId ||
                                x.TenantId == tenantId && suggestion.Choice.BillOfMaterialId == null && x.IsActive && x.ProductStockItemId == suggestion.Line.StockItemId, ct);
                        if (bom is null || !bom.IsActive || bom.ProductStockItemId != suggestion.Line.StockItemId)
                            return Results.Conflict(new { error = $"{suggestion.Line.StockCode} için reçete değişti; planı yeniden hesaplayın." });
                        if (await db.ManufacturingOrders.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                            return Results.Conflict(new { error = $"Oluşturma kodu {code} zaten kullanılıyor." });
                        var candidateCenterIds = bom.Operations.SelectMany(o => o.EligibleWorkCenters.Select(c => c.WorkCenterId).Append(o.WorkCenterId)).Distinct().ToArray();
                        var centers = await db.ManufacturingWorkCenters.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && candidateCenterIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
                        if (centers.Count != candidateCenterIds.Length)
                            return Results.Conflict(new { error = $"{bom.Code} reçetesindeki bir iş merkezi etkin değil." });
                        var transitionSnapshots = await SnapshotSetupTransitionsAsync(db, tenantId, bom.Operations, ct);
                        var componentIds = bom.Lines.Select(x => x.ComponentStockItemId).Distinct().ToArray();
                        var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && componentIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
                        if (items.Count != componentIds.Length) return Results.Conflict(new { error = $"{bom.Code} reçetesinde etkin olmayan bir bileşen var." });
                        (BillOfMaterialLine line, decimal quantity)[] components;
                        try { components = bom.Lines.Select(x => (x, decimal.Round(x.Quantity * (1m + x.ScrapPercent / 100m) / bom.OutputQuantity * suggestion.Line.NetRequirement, 4, MidpointRounding.AwayFromZero))).ToArray(); }
                        catch (OverflowException) { return Results.Conflict(new { error = "Üretim önerisi bileşen miktarı sınırını aşıyor." }); }
                        if (components.Any(x => x.quantity <= 0m || x.quantity > 99999999999999.9999m || items[x.line.ComponentStockItemId].TrackingMode == InventoryTrackingMode.Serial && x.quantity != decimal.Truncate(x.quantity)))
                            return Results.Conflict(new { error = "Üretim önerisi reçete bileşen miktarlarıyla uyumlu değil." });
                        var product = await db.StockItems.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == bom.ProductStockItemId && x.IsActive, ct);
                        if (product is null || product.TrackingMode == InventoryTrackingMode.Serial && suggestion.Line.NetRequirement != decimal.Truncate(suggestion.Line.NetRequirement))
                            return Results.Conflict(new { error = "Üretim önerisi mamulün izleme gereksinimleriyle uyumlu değil." });
                        var sourceSalesOrder = suggestion.Line.SourceSalesOrder;
                        if (sourceSalesOrder is not null && !await db.SalesOrderLines.AnyAsync(x =>
                                x.TenantId == tenantId && x.OrderId == sourceSalesOrder.SalesOrderId &&
                                x.LineNumber == sourceSalesOrder.SalesOrderLineNumber && x.StockItemId == bom.ProductStockItemId &&
                                x.Order.Status == SalesOrderStatus.Open, ct))
                            return Results.Conflict(new { error = "MRP önerisinin kaynak satış siparişi satırı artık açık veya geçerli değil; planı yeniden hesaplayın." });
                        var order = new ManufacturingOrder { TenantId = tenantId, Code = code, BillOfMaterialId = bom.Id, WarehouseId = snapshot.WarehouseId,
                            PlannedQuantity = suggestion.Line.NetRequirement, PlannedDate = suggestion.Line.RecommendedOrderDate, Status = ManufacturingOrderStatus.Planned,
                            SourceSalesOrderId = sourceSalesOrder?.SalesOrderId, SourceSalesOrderLineNumber = sourceSalesOrder?.SalesOrderLineNumber };
                        try
                        {
                            order.Lines = components.Select(x =>
                            {
                                var plannedCost = decimal.Round(x.quantity * x.line.StandardUnitCostBase, 4, MidpointRounding.AwayFromZero);
                                if (plannedCost > 99999999999999.9999m) throw new OverflowException();
                                return new ManufacturingOrderLine { TenantId = tenantId, ComponentStockItemId = x.line.ComponentStockItemId,
                                    ComponentCodeSnapshot = items[x.line.ComponentStockItemId].Code, ComponentNameSnapshot = items[x.line.ComponentStockItemId].Name,
                                    RequiredQuantity = x.quantity, StandardUnitCostBaseSnapshot = x.line.StandardUnitCostBase, PlannedCostBase = plannedCost };
                            }).ToList();
                        }
                        catch (OverflowException) { return Results.Conflict(new { error = "MRP üretim önerisinin planlanan malzeme maliyeti sınırı aşılıyor." }); }
                        try
                        {
                            order.Operations = bom.Operations.OrderBy(x => x.Sequence).Select(operation =>
                            {
                                var center = centers[operation.WorkCenterId];
                                var runMinutes = decimal.Round(operation.RunMinutesPerOutputUnit * order.PlannedQuantity / bom.OutputQuantity, 2, MidpointRounding.AwayFromZero);
                                var plannedEnergyQuantity = decimal.Round(operation.PlannedEnergyKwhPerOutput * order.PlannedQuantity / bom.OutputQuantity, 3, MidpointRounding.AwayFromZero);
                                var plannedEnergyCost = decimal.Round(plannedEnergyQuantity * operation.PlannedEnergyCostPerKwhBase, 4, MidpointRounding.AwayFromZero);
                                var cost = decimal.Round((operation.SetupMinutes + runMinutes) / 60m * (center.LaborCostPerHourBase + center.OverheadCostPerHourBase) + plannedEnergyCost, 4, MidpointRounding.AwayFromZero);
                                if (runMinutes > 9999999999.99m || plannedEnergyQuantity > 99999999999.999m || plannedEnergyCost > 99999999999999.9999m || cost > 99999999999999.9999m) throw new OverflowException();
                                return new ManufacturingOrderOperation { TenantId = tenantId, Sequence = operation.Sequence, WorkCenterId = center.Id,
                                    WorkCenterCodeSnapshot = center.Code, WorkCenterNameSnapshot = center.Name, SetupMinutes = operation.SetupMinutes,
                                    PlannedEnergyQuantityKwh = plannedEnergyQuantity, PlannedEnergyCostPerKwhBase = operation.PlannedEnergyCostPerKwhBase,
                                    PlannedEnergyCostBase = plannedEnergyCost,
                                    RunMinutes = runMinutes, MinimumWaitDaysAfterPrevious = operation.MinimumWaitDaysAfterPrevious,
                                    SetupFamilyCodeSnapshot = NormalizeSetupFamily(operation.SetupFamilyCode)!,
                                    SetupTransitionRulesSnapshotJson = transitionSnapshots[operation.Id],
                                    EligibleWorkCenters = GetEligibleWorkCenterIds(operation).Select(id => new ManufacturingOrderOperationWorkCenterOption
                                    { TenantId = tenantId, WorkCenterId = id, IsPreferred = id == operation.WorkCenterId }).ToList(),
                                    LaborCostPerHourBase = center.LaborCostPerHourBase, OverheadCostPerHourBase = center.OverheadCostPerHourBase, PlannedCostBase = cost };
                            }).ToList();
                        }
                        catch (OverflowException) { return Results.Conflict(new { error = "Üretim önerisinin operasyon süresi veya maliyeti desteklenen aralığı aşıyor." }); }
                        db.ManufacturingOrders.Add(order);
                        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.order.created-from-mrp", Resource = code });
                        created.Add(new MrpConversionResult(suggestion.Index, "ManufacturingOrder", order.Id, code));
                    }
                }
                snapshot.ConversionStateJson = JsonSerializer.Serialize(previous.Concat(created));
                await db.SaveChangesAsync(ct);
                if (transaction is not null) await transaction.CommitAsync(ct);
                return Results.Ok(new { planId = id, created, convertedLineCount = previousIndexes.Count + created.Count });
            }
            catch (DbUpdateConcurrencyException)
            {
                if (transaction is not null) await transaction.RollbackAsync(ct);
                return Results.Conflict(new { error = "MRP planı eşzamanlı olarak değiştirildi; plan geçmişini yenileyip tekrar deneyin." });
            }
            catch (DbUpdateException ex) when (ex.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
            {
                if (transaction is not null) await transaction.RollbackAsync(ct);
                return Results.Conflict(new { error = "Öneri siparişi daha önce oluşturuldu; planı yenileyin." });
            }
            finally { if (transaction is not null) await transaction.DisposeAsync(); }
        }).WithName("ConvertMrpPlanRecommendations");

        boms.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct, Guid? productStockItemId = null, bool? isActive = null) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var rows = await db.BillOfMaterials.AsNoTracking().Where(x => x.TenantId == tenantId)
                .Where(x => productStockItemId == null || x.ProductStockItemId == productStockItemId)
                .Where(x => isActive == null || x.IsActive == isActive)
                .OrderBy(x => x.Code).Select(x => new BomView(x.Id, x.Code, x.Name, x.ProductStockItemId,
                    db.StockItems.Where(s => s.TenantId == tenantId && s.Id == x.ProductStockItemId).Select(s => s.Code + " · " + s.Name).FirstOrDefault() ?? "",
                    db.StockItems.Where(s => s.TenantId == tenantId && s.Id == x.ProductStockItemId).Select(s => s.TrackingMode.ToString()).FirstOrDefault() ?? "None",
                    x.OutputQuantity, x.IsActive,
                    db.ManufacturingOrders.Count(o => o.TenantId == tenantId && o.BillOfMaterialId == x.Id),
                    x.Lines.OrderBy(l => l.ComponentStockItemId).Select(l => new BomLineView(l.ComponentStockItemId,
                        db.StockItems.Where(s => s.TenantId == tenantId && s.Id == l.ComponentStockItemId).Select(s => s.Code + " · " + s.Name).FirstOrDefault() ?? "",
                        l.Quantity, l.ScrapPercent, l.StandardUnitCostBase)).ToList(), Convert.ToBase64String(x.RowVersion),
                    x.Operations.OrderBy(o => o.Sequence).Select(o => new BomOperationView(o.Sequence, o.WorkCenterId,
                        db.ManufacturingWorkCenters.Where(w => w.TenantId == tenantId && w.Id == o.WorkCenterId).Select(w => w.Code + " · " + w.Name).FirstOrDefault() ?? "",
                        o.SetupMinutes, o.RunMinutesPerOutputUnit, o.MinimumWaitDaysAfterPrevious, o.SetupFamilyCode,
                        o.PlannedEnergyKwhPerOutput, o.PlannedEnergyCostPerKwhBase,
                        o.EligibleWorkCenters.Select(c => c.WorkCenterId).ToList())).ToList()))
                .ToListAsync(ct);
            return Results.Ok(rows);
        });

        // One recipe (the system pages' recipe reads); same projection as the list.
        boms.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            return await ReadBomAsync(db, tenantId, id, ct) is { } bom ? Results.Ok(bom) : Results.NotFound();
        });

        boms.MapPost("/", async (BomWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            if (!ValidateBom(request, out var code, out var name, out var error)) return Results.ValidationProblem(error!);
            var operations = request.Operations ?? [];
            if (operations.Count > 50 || operations.Any(x => x.Sequence <= 0 || x.WorkCenterId == Guid.Empty || x.SetupMinutes is < 0m or > 9999999999.99m ||
                    x.RunMinutesPerOutputUnit is < 0m or > 99999999.9999m || x.MinimumWaitDaysAfterPrevious is < 0 or > 365 || NormalizeSetupFamily(x.SetupFamilyCode) is null ||
                    x.PlannedEnergyKwhPerOutput is < 0m or > 99999999999.999m || x.PlannedEnergyCostPerKwhBase is < 0m or > 999999999999.999999m ||
                    (x.EligibleWorkCenterIds is { Count: > 20 } || x.EligibleWorkCenterIds is not null &&
                        (x.EligibleWorkCenterIds.Distinct().Count() != x.EligibleWorkCenterIds.Count || !x.EligibleWorkCenterIds.Contains(x.WorkCenterId))) ||
                    x.SetupMinutes + x.RunMinutesPerOutputUnit <= 0m) ||
                operations.Select(x => x.Sequence).Distinct().Count() != operations.Count)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["operations"] = ["Operasyon sırası benzersiz olmalı; makine listesi tercih edilen merkezi içermeli (en fazla 20 makine); bekleme 0–365 gün olmalı; süreler negatif olamaz ve en az bir süre pozitif olmalıdır (en fazla 50 operasyon)."] });
            var invalidSetupFamily = await FindInvalidSetupFamilyAsync(db, tenantId, operations.Select(x => x.SetupFamilyCode), ct);
            if (invalidSetupFamily is not null) return Results.BadRequest(new { error = $"Kurulum ailesi '{invalidSetupFamily}' tanımlı değil veya pasif." });
            var workCenterIds = operations.SelectMany(x => GetEligibleWorkCenterIds(x)).Distinct().ToArray();
            var activeCenters = await db.ManufacturingWorkCenters.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && workCenterIds.Contains(x.Id)).ToListAsync(ct);
            if (activeCenters.Count != workCenterIds.Length)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["operations"] = ["Operasyonlardan biri için aktif iş merkezi bulunamadı."] });
            if (await db.BillOfMaterials.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu tenant için reçete kodu zaten kullanımda." });
            var product = await db.StockItems.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.ProductStockItemId && x.IsActive, ct);
            if (product is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["productStockItemId"] = ["Aktif mamul stok kartı bulunamadı."] });
            var componentIds = request.Lines.Select(x => x.ComponentStockItemId).Distinct().ToArray();
            if (componentIds.Length != request.Lines.Count || componentIds.Contains(product.Id))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Bileşenler tekrarsız olmalı ve mamulün kendisini içermemelidir."] });
            var components = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && componentIds.Contains(x.Id) && x.IsActive).ToListAsync(ct);
            if (components.Count != componentIds.Length)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Bileşenlerden biri bu tenantta bulunamadı veya pasif."] });
            if (product.ItemKind == StockItemKind.Service || components.Any(x => x.ItemKind == StockItemKind.Service))
                return StockItemKindGuard.Reject((product.ItemKind == StockItemKind.Service ? product : components.First(x => x.ItemKind == StockItemKind.Service)).Code);
            var bom = new BillOfMaterial { TenantId = tenantId, Code = code!, Name = name!, ProductStockItemId = product.Id,
                OutputQuantity = request.OutputQuantity, IsActive = true };
            bom.Lines = request.Lines.Select(x => new BillOfMaterialLine { TenantId = tenantId, ComponentStockItemId = x.ComponentStockItemId,
                Quantity = x.Quantity, ScrapPercent = x.ScrapPercent, StandardUnitCostBase = decimal.Round(x.StandardUnitCostBase, 4, MidpointRounding.AwayFromZero) }).ToList();
            bom.Operations = operations.OrderBy(x => x.Sequence).Select(x => new BillOfMaterialOperation { TenantId = tenantId, Sequence = x.Sequence,
                WorkCenterId = x.WorkCenterId, SetupMinutes = decimal.Round(x.SetupMinutes, 2, MidpointRounding.AwayFromZero),
                RunMinutesPerOutputUnit = decimal.Round(x.RunMinutesPerOutputUnit, 4, MidpointRounding.AwayFromZero),
                PlannedEnergyKwhPerOutput = decimal.Round(x.PlannedEnergyKwhPerOutput, 3, MidpointRounding.AwayFromZero),
                PlannedEnergyCostPerKwhBase = decimal.Round(x.PlannedEnergyCostPerKwhBase, 6, MidpointRounding.AwayFromZero),
                MinimumWaitDaysAfterPrevious = x.MinimumWaitDaysAfterPrevious,
                SetupFamilyCode = NormalizeSetupFamily(x.SetupFamilyCode)!,
                EligibleWorkCenters = GetEligibleWorkCenterIds(x).Select(id => new BillOfMaterialOperationWorkCenterOption
                { TenantId = tenantId, WorkCenterId = id, IsPreferred = id == x.WorkCenterId }).ToList() }).ToList();
            db.BillOfMaterials.Add(bom);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.bom.created", Resource = code! });
            AIERP.Api.DocumentActivityLog.Add(db, tenantId, AIERP.Api.DocumentActivityLog.ManufacturingRecipe, bom.Id, "kaydet", "Oluşturuldu", "core", "done", null, userId);
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/manufacturing/boms/{bom.Id}", await ReadBomAsync(db, tenantId, bom.Id, ct));
        });

        boms.MapPut("/{id:guid}", async (Guid id, BomUpdateRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            if (!ValidateBom(new BomWriteRequest(request.Code, request.Name, request.ProductStockItemId, request.OutputQuantity, request.Lines, request.Operations), out var code, out var name, out var error))
                return Results.ValidationProblem(error!);
            if (string.IsNullOrWhiteSpace(request.RowVersion))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["rowVersion"] = ["Reçete sürüm bilgisi eksik; listeyi yenileyin."] });
            byte[] expectedVersion;
            try { expectedVersion = Convert.FromBase64String(request.RowVersion); }
            catch (FormatException) { return Results.ValidationProblem(new Dictionary<string, string[]> { ["rowVersion"] = ["Reçete sürüm bilgisi geçersiz; listeyi yenileyin."] }); }
            if (expectedVersion.Length != 8) return Results.ValidationProblem(new Dictionary<string, string[]> { ["rowVersion"] = ["Reçete sürüm bilgisi geçersiz; listeyi yenileyin."] });

            var bom = await db.BillOfMaterials.Include(x => x.Lines).Include(x => x.Operations).ThenInclude(x => x.EligibleWorkCenters)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (bom is null) return Results.NotFound();
            db.Entry(bom).Property(x => x.RowVersion).OriginalValue = expectedVersion;
            var operations = request.Operations ?? [];
            if (operations.Count > 50 || operations.Any(x => x.Sequence <= 0 || x.WorkCenterId == Guid.Empty || x.SetupMinutes is < 0m or > 9999999999.99m ||
                    x.RunMinutesPerOutputUnit is < 0m or > 99999999.9999m || x.MinimumWaitDaysAfterPrevious is < 0 or > 365 || NormalizeSetupFamily(x.SetupFamilyCode) is null ||
                    x.PlannedEnergyKwhPerOutput is < 0m or > 99999999999.999m || x.PlannedEnergyCostPerKwhBase is < 0m or > 999999999999.999999m ||
                    (x.EligibleWorkCenterIds is { Count: > 20 } || x.EligibleWorkCenterIds is not null &&
                        (x.EligibleWorkCenterIds.Distinct().Count() != x.EligibleWorkCenterIds.Count || !x.EligibleWorkCenterIds.Contains(x.WorkCenterId))) ||
                    x.SetupMinutes + x.RunMinutesPerOutputUnit <= 0m) || operations.Select(x => x.Sequence).Distinct().Count() != operations.Count)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["operations"] = ["Operasyon sırası benzersiz olmalı; makine listesi tercih edilen merkezi içermeli (en fazla 20 makine); bekleme 0–365 gün olmalı; süreler negatif olamaz ve en az bir süre pozitif olmalıdır (en fazla 50 operasyon)."] });
            var invalidSetupFamily = await FindInvalidSetupFamilyAsync(db, tenantId, operations.Select(x => x.SetupFamilyCode), ct);
            if (invalidSetupFamily is not null) return Results.BadRequest(new { error = $"Kurulum ailesi '{invalidSetupFamily}' tanımlı değil veya pasif." });
            var workCenterIds = operations.SelectMany(x => GetEligibleWorkCenterIds(x)).Distinct().ToArray();
            var activeCenters = await db.ManufacturingWorkCenters.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && workCenterIds.Contains(x.Id)).ToListAsync(ct);
            if (activeCenters.Count != workCenterIds.Length) return Results.ValidationProblem(new Dictionary<string, string[]> { ["operations"] = ["Operasyonlardan biri için aktif iş merkezi bulunamadı."] });
            if (await db.BillOfMaterials.AnyAsync(x => x.TenantId == tenantId && x.Id != id && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu tenant için reçete kodu zaten kullanımda." });
            var product = await db.StockItems.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.ProductStockItemId && x.IsActive, ct);
            if (product is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["productStockItemId"] = ["Aktif mamul stok kartı bulunamadı."] });
            var componentIds = request.Lines.Select(x => x.ComponentStockItemId).Distinct().ToArray();
            if (componentIds.Length != request.Lines.Count || componentIds.Contains(product.Id))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Bileşenler tekrarsız olmalı ve mamulün kendisini içermemelidir."] });
            var components = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && componentIds.Contains(x.Id) && x.IsActive).ToListAsync(ct);
            if (components.Count != componentIds.Length) return Results.ValidationProblem(new Dictionary<string, string[]> { ["lines"] = ["Bileşenlerden biri bu tenantta bulunamadı veya pasif."] });
            if (components.FirstOrDefault(x => x.ItemKind == StockItemKind.Service) is { } serviceComponent) return StockItemKindGuard.Reject(serviceComponent.Code);

            db.BillOfMaterialLines.RemoveRange(bom.Lines);
            db.BillOfMaterialOperations.RemoveRange(bom.Operations);
            bom.Code = code!; bom.Name = name!; bom.ProductStockItemId = product.Id; bom.OutputQuantity = request.OutputQuantity;
            bom.Lines = request.Lines.Select(x => new BillOfMaterialLine { TenantId = tenantId, ComponentStockItemId = x.ComponentStockItemId,
                Quantity = x.Quantity, ScrapPercent = x.ScrapPercent, StandardUnitCostBase = decimal.Round(x.StandardUnitCostBase, 4, MidpointRounding.AwayFromZero) }).ToList();
            bom.Operations = operations.OrderBy(x => x.Sequence).Select(x => new BillOfMaterialOperation { TenantId = tenantId, Sequence = x.Sequence,
                WorkCenterId = x.WorkCenterId, SetupMinutes = decimal.Round(x.SetupMinutes, 2, MidpointRounding.AwayFromZero),
                RunMinutesPerOutputUnit = decimal.Round(x.RunMinutesPerOutputUnit, 4, MidpointRounding.AwayFromZero),
                PlannedEnergyKwhPerOutput = decimal.Round(x.PlannedEnergyKwhPerOutput, 3, MidpointRounding.AwayFromZero),
                PlannedEnergyCostPerKwhBase = decimal.Round(x.PlannedEnergyCostPerKwhBase, 6, MidpointRounding.AwayFromZero),
                MinimumWaitDaysAfterPrevious = x.MinimumWaitDaysAfterPrevious, SetupFamilyCode = NormalizeSetupFamily(x.SetupFamilyCode)!,
                EligibleWorkCenters = GetEligibleWorkCenterIds(x).Select(workCenterId => new BillOfMaterialOperationWorkCenterOption
                { TenantId = tenantId, WorkCenterId = workCenterId, IsPreferred = workCenterId == x.WorkCenterId }).ToList() }).ToList();
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.bom.updated", Resource = code! });
            AIERP.Api.DocumentActivityLog.Add(db, tenantId, AIERP.Api.DocumentActivityLog.ManufacturingRecipe, bom.Id, "kaydet", "Güncellendi", "core", "done", null, userId);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Reçete başka bir kullanıcı tarafından değiştirildi; listeyi yenileyip tekrar düzenleyin." }); }
            return Results.Ok(await ReadBomAsync(db, tenantId, bom.Id, ct));
        });

        boms.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var bom = await db.BillOfMaterials.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (bom is null) return Results.NotFound();
            if (await db.ManufacturingOrders.AnyAsync(x => x.TenantId == tenantId && x.BillOfMaterialId == id, ct))
                return Results.Conflict(new { error = "Üretim emirlerinde kullanılmış reçete silinemez. Geçmiş kayıtlar korunur; reçeteyi pasife alın." });
            db.BillOfMaterials.Remove(bom);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.bom.deleted", Resource = bom.Code });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 547 })
            {
                return Results.Conflict(new { error = "Reçete başka bir işlem tarafından kullanıldığı için silinemedi. Geçmiş kayıtları korumak için reçeteyi pasife alın." });
            }
            return Results.NoContent();
        });

        boms.MapPost("/{id:guid}/activate", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var bom = await db.BillOfMaterials.Include(x => x.Lines).Include(x => x.Operations).ThenInclude(x => x.EligibleWorkCenters)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (bom is null) return Results.NotFound();
            var itemIds = bom.Lines.Select(x => x.ComponentStockItemId).Append(bom.ProductStockItemId).Distinct().ToArray();
            if (await db.StockItems.CountAsync(x => x.TenantId == tenantId && x.IsActive && itemIds.Contains(x.Id), ct) != itemIds.Length)
                return Results.Conflict(new { error = "Mamul veya bileşen stok kartlarından biri pasif; reçeteyi etkinleştirmeden önce stok kartlarını etkinleştirin." });
            if (bom.Operations.Count > 0)
            {
                var centerIds = bom.Operations.SelectMany(x => x.EligibleWorkCenters.Select(c => c.WorkCenterId).Append(x.WorkCenterId)).Distinct().ToArray();
                if (await db.ManufacturingWorkCenters.Where(x => x.TenantId == tenantId && x.IsActive && centerIds.Contains(x.Id)).CountAsync(ct) != centerIds.Length)
                    return Results.Conflict(new { error = "Operasyon iş merkezlerinden biri pasif; reçeteyi etkinleştirmeden önce iş merkezini etkinleştirin." });
            }
            if (bom.IsActive) return Results.NoContent();
            bom.IsActive = true;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.bom.activated", Resource = bom.Code });
            AIERP.Api.DocumentActivityLog.Add(db, tenantId, AIERP.Api.DocumentActivityLog.ManufacturingRecipe, id, "etkinlestir", "Etkinleştirildi", "core", "done", null, userId);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        boms.MapPost("/{id:guid}/deactivate", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var bom = await db.BillOfMaterials.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
            if (bom is null) return Results.NotFound();
            if (await db.ManufacturingOrders.AnyAsync(x => x.TenantId == tenantId && x.BillOfMaterialId == id &&
                    (x.Status == ManufacturingOrderStatus.Planned || x.Status == ManufacturingOrderStatus.Released), ct))
                return Results.Conflict(new { error = "Açık üretim emri olan reçete pasife alınamaz." });
            if (!bom.IsActive) return Results.NoContent();
            bom.IsActive = false;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.bom.deactivated", Resource = bom.Code });
            AIERP.Api.DocumentActivityLog.Add(db, tenantId, AIERP.Api.DocumentActivityLog.ManufacturingRecipe, id, "pasifeAl", "Pasife alındı", "core", "done", null, userId);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });

        orders.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, string? status, string? q, bool? completed, int? page, int? pageSize, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var query = db.ManufacturingOrders.AsNoTracking().Where(x => x.TenantId == tenantId);
            if (completed.HasValue)
                query = completed.Value
                    ? query.Where(x => x.Status == ManufacturingOrderStatus.Completed)
                    : query.Where(x => x.Status != ManufacturingOrderStatus.Completed);
            if (!string.IsNullOrWhiteSpace(status))
            {
                if (!Enum.TryParse<ManufacturingOrderStatus>(status, true, out var parsed) || !Enum.IsDefined(parsed))
                    return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["Üretim emri durumu geçersiz."] });
                query = query.Where(x => x.Status == parsed);
            }
            var search = q?.Trim();
            if (!string.IsNullOrWhiteSpace(search))
            {
                query = query.Where(x => x.Code.Contains(search) ||
                    db.BillOfMaterials.Any(b => b.TenantId == tenantId && b.Id == x.BillOfMaterialId && (b.Code.Contains(search) || b.Name.Contains(search))) ||
                    db.Warehouses.Any(w => w.TenantId == tenantId && w.Id == x.WarehouseId && (w.Code.Contains(search) || w.Name.Contains(search))) ||
                    (x.SourceSalesOrderId != null && db.SalesOrders.Any(s => s.TenantId == tenantId && s.Id == x.SourceSalesOrderId && s.Code.Contains(search))));
            }
            var totalCount = page.HasValue ? await query.CountAsync(ct) : 0;
            // Company-wide counters (the whole tenant, whatever the filters) for the list's summary cards.
            var openOrders = db.ManufacturingOrders.AsNoTracking().Where(x => x.TenantId == tenantId &&
                (x.Status == ManufacturingOrderStatus.Planned || x.Status == ManufacturingOrderStatus.Released));
            var openOrderCount = page.HasValue ? await openOrders.CountAsync(ct) : 0;
            var unscheduledOrderCount = page.HasValue
                ? await db.ManufacturingOrders.AsNoTracking().CountAsync(x => x.TenantId == tenantId && x.Status == ManufacturingOrderStatus.Planned &&
                    db.ManufacturingOrderOperations.Any(o => o.TenantId == tenantId && o.ManufacturingOrderId == x.Id && o.ScheduledStartDate == null), ct)
                : 0;
            var completedOrderCount = page.HasValue
                ? await db.ManufacturingOrders.AsNoTracking().CountAsync(x => x.TenantId == tenantId && x.Status == ManufacturingOrderStatus.Completed, ct)
                : 0;
            // Planned cost of the open (Planned + Released) orders: component lines plus route operations, summed directly.
            var openPlannedCostBase = page.HasValue
                ? (await db.ManufacturingOrderLines.AsNoTracking().Where(l => l.TenantId == tenantId && openOrders.Any(o => o.Id == l.ManufacturingOrderId))
                        .SumAsync(l => (decimal?)l.PlannedCostBase, ct) ?? 0m)
                  + (await db.ManufacturingOrderOperations.AsNoTracking().Where(o => o.TenantId == tenantId && openOrders.Any(x => x.Id == o.ManufacturingOrderId))
                        .SumAsync(o => (decimal?)o.PlannedCostBase, ct) ?? 0m)
                : 0m;
            IQueryable<ManufacturingOrder> rowsQuery = query.OrderByDescending(x => x.PlannedDate).ThenBy(x => x.Code);
            var safePageSize = Math.Clamp(pageSize ?? 25, 1, 100);
            var safePage = page.HasValue ? Math.Clamp(page.Value, 1, Math.Max(1, (totalCount + safePageSize - 1) / safePageSize)) : 1;
            if (page.HasValue)
            {
                rowsQuery = rowsQuery.Skip((safePage - 1) * safePageSize).Take(safePageSize);
            }
            else
            {
                rowsQuery = rowsQuery.Take(100);
            }
            var rows = await rowsQuery.Select(OrderProjection(db, tenantId)).ToListAsync(ct);
            return page.HasValue
                ? Results.Ok(new { page = safePage, pageSize = safePageSize, totalCount, openOrderCount, unscheduledOrderCount, completedOrderCount,
                    openPlannedCostBase, items = rows })
                : Results.Ok(rows);
        });

        // One order (the system pages' detail, route and component reads); same projection as the list.
        orders.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            return await ReadOrderAsync(db, tenantId, id, ct) is { } order ? Results.Ok(order) : Results.NotFound();
        });

        orders.MapGet("/search", async (ClaimsPrincipal user, TenantDbContext db, string? q, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var term = q?.Trim().ToUpperInvariant();
            if (term is null || term.Length is < 2 or > 100)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["q"] = ["Üretim emri araması 2–100 karakter olmalıdır."] });

            var query = db.ManufacturingOrders.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.Code.Contains(term));
            var totalCount = await query.CountAsync(ct);
            var items = await query.OrderByDescending(x => x.PlannedDate).ThenBy(x => x.Code).Take(10)
                .Select(x => new
                {
                    code = x.Code,
                    plannedDate = x.PlannedDate,
                    status = x.Status.ToString(),
                    plannedQuantity = x.PlannedQuantity,
                    completedAt = x.CompletedAt
                }).ToListAsync(ct);
            return Results.Ok(new { totalCount, returned = items.Count, hasMore = totalCount > items.Count, items });
        });

        // Operators for the operation actuals: the active employees the operation completion accepts (same rule), under the
        // manufacturing read permission so production users need no HR read.
        group.MapGet("/operators", async (ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            var rows = await db.EmployeeRecords.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.Status == EmployeeEmploymentStatus.Active && (x.TerminationDate == null || x.TerminationDate >= today))
                .OrderBy(x => x.FullName).ThenBy(x => x.PersonnelCode)
                .Select(x => new ManufacturingOperatorView(x.Id, x.PersonnelCode == "" ? null : x.PersonnelCode, x.FullName)).ToListAsync(ct);
            return Results.Ok(rows);
        });

        orders.MapPost("/", async (ManufacturingOrderWriteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            if (!ValidCode(request.Code) || request.PlannedQuantity is <= 0 or > 99999999999999.9999m || request.PlannedDate == default)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["order"] = ["Emir kodu, pozitif üretim miktarı veya plan tarihi geçersiz."] });
            var code = request.Code!.Trim().ToUpperInvariant();
            if (await db.ManufacturingOrders.AnyAsync(x => x.TenantId == tenantId && x.Code == code, ct))
                return Results.Conflict(new { error = "Bu tenant için üretim emri kodu zaten kullanımda." });
            var bom = await db.BillOfMaterials.AsNoTracking().Include(x => x.Lines).Include(x => x.Operations).ThenInclude(x => x.EligibleWorkCenters)
                .SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == request.BillOfMaterialId && x.IsActive, ct);
            if (bom is null) return Results.ValidationProblem(new Dictionary<string, string[]> { ["billOfMaterialId"] = ["Aktif reçete bulunamadı."] });
            if (!await db.Warehouses.AnyAsync(x => x.TenantId == tenantId && x.Id == request.WarehouseId && x.IsActive, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["warehouseId"] = ["Aktif depo bulunamadı."] });
            var centerIds = bom.Operations.Select(x => x.WorkCenterId).Distinct().ToArray();
            var centers = await db.ManufacturingWorkCenters.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && centerIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
            if (centers.Count != centerIds.Length) return Results.Conflict(new { error = "Reçetedeki operasyon iş merkezlerinden biri pasif veya bulunamıyor." });
            var transitionSnapshotsForOrder = await SnapshotSetupTransitionsAsync(db, tenantId, bom.Operations, ct);
            var items = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive &&
                (x.Id == bom.ProductStockItemId || bom.Lines.Select(l => l.ComponentStockItemId).Contains(x.Id))).ToListAsync(ct);
            if (items.Select(x => x.Id).Distinct().Count() != bom.Lines.Select(x => x.ComponentStockItemId).Append(bom.ProductStockItemId).Distinct().Count())
                return Results.Conflict(new { error = "Reçetedeki mamul veya bileşen stok kartlarından biri pasif." });
            var product = items.Single(x => x.Id == bom.ProductStockItemId);
            if (request.SourceSalesOrderId.HasValue != request.SourceSalesOrderLineNumber.HasValue)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["sourceSalesOrderId"] = ["Siparişe bağlı üretimde satış siparişi ve sipariş satırı birlikte seçilmelidir."] });
            if (request.SourceSalesOrderId is { } sourceOrderId && request.SourceSalesOrderLineNumber is { } sourceLineNumber &&
                !await db.SalesOrderLines.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.OrderId == sourceOrderId &&
                    x.LineNumber == sourceLineNumber && x.StockItemId == product.Id && x.Order.Status == SalesOrderStatus.Open, ct))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["sourceSalesOrderLineNumber"] = ["Açık satış siparişinde seçilen mamulle eşleşen satır bulunamadı."] });
            (Guid componentStockItemId, decimal required, decimal standardUnitCostBase, decimal plannedCostBase)[] lines;
            try
            {
                lines = bom.Lines.Select(line => (Line: line, Required: decimal.Round(line.Quantity * (1m + line.ScrapPercent / 100m) /
                        bom.OutputQuantity * request.PlannedQuantity, 4, MidpointRounding.AwayFromZero)))
                    .GroupBy(x => x.Line.ComponentStockItemId)
                    .Select(group =>
                    {
                        var required = group.Sum(x => x.Required);
                        var plannedCost = decimal.Round(group.Sum(x => decimal.Round(x.Required * x.Line.StandardUnitCostBase, 4, MidpointRounding.AwayFromZero)), 4, MidpointRounding.AwayFromZero);
                        var unitCost = required > 0m ? decimal.Round(plannedCost / required, 4, MidpointRounding.AwayFromZero) : 0m;
                        return (componentStockItemId: group.Key, required, standardUnitCostBase: unitCost, plannedCostBase: plannedCost);
                    }).ToArray();
            }
            catch (OverflowException)
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["plannedQuantity"] = ["Plan miktarı reçete hesap sınırlarını aşıyor."] });
            }
            if (lines.Any(x => x.required <= 0m || x.required > 99999999999999.9999m))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["plannedQuantity"] = ["Plan miktarı reçete bileşen sınırlarını aşıyor."] });
            if (product.TrackingMode == InventoryTrackingMode.Serial && request.PlannedQuantity != decimal.Truncate(request.PlannedQuantity))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["plannedQuantity"] = ["Seri izlemeli mamulün plan miktarı tam sayı olmalıdır."] });
            if (lines.Any(x => items.Single(i => i.Id == x.componentStockItemId).TrackingMode == InventoryTrackingMode.Serial && x.required != decimal.Truncate(x.required)))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["plannedQuantity"] = ["Seri izlemeli bileşenlerin planlanan tüketim miktarı tam sayı olmalıdır."] });
            if (await ProjectLinks.CheckAsync(db, tenantId, request.ProjectId, ct) is { } unknownProject) return unknownProject;
            var order = new ManufacturingOrder { TenantId = tenantId, ProjectId = request.ProjectId, Code = code, BillOfMaterialId = bom.Id, WarehouseId = request.WarehouseId,
                SourceSalesOrderId = request.SourceSalesOrderId, SourceSalesOrderLineNumber = request.SourceSalesOrderLineNumber,
                PlannedQuantity = request.PlannedQuantity, PlannedDate = request.PlannedDate, Status = ManufacturingOrderStatus.Planned };
            try
            {
                order.Lines = lines.Select(x =>
                {
                    var item = items.Single(i => i.Id == x.componentStockItemId);
                    if (x.required > 99999999999999.9999m || x.plannedCostBase > 99999999999999.9999m) throw new OverflowException();
                    return new ManufacturingOrderLine { TenantId = tenantId, ComponentStockItemId = item.Id,
                        ComponentCodeSnapshot = item.Code, ComponentNameSnapshot = item.Name, RequiredQuantity = x.required,
                        StandardUnitCostBaseSnapshot = x.standardUnitCostBase, PlannedCostBase = x.plannedCostBase };
                }).ToList();
            }
            catch (OverflowException) { return Results.ValidationProblem(new Dictionary<string, string[]> { ["plannedQuantity"] = ["Planlanan malzeme maliyeti desteklenen aralığı aşıyor."] }); }
            try
            {
                order.Operations = bom.Operations.OrderBy(x => x.Sequence).Select(operation =>
                {
                    var center = centers[operation.WorkCenterId];
                    var runMinutes = decimal.Round(operation.RunMinutesPerOutputUnit * request.PlannedQuantity / bom.OutputQuantity, 2, MidpointRounding.AwayFromZero);
                    var plannedEnergyQuantity = decimal.Round(operation.PlannedEnergyKwhPerOutput * request.PlannedQuantity / bom.OutputQuantity, 3, MidpointRounding.AwayFromZero);
                    var plannedEnergyCost = decimal.Round(plannedEnergyQuantity * operation.PlannedEnergyCostPerKwhBase, 4, MidpointRounding.AwayFromZero);
                    var cost = decimal.Round((operation.SetupMinutes + runMinutes) / 60m * (center.LaborCostPerHourBase + center.OverheadCostPerHourBase) + plannedEnergyCost, 4, MidpointRounding.AwayFromZero);
                    if (runMinutes > 9999999999.99m || plannedEnergyQuantity > 99999999999.999m || plannedEnergyCost > 99999999999999.9999m || cost > 99999999999999.9999m) throw new OverflowException();
                    return new ManufacturingOrderOperation { TenantId = tenantId, Sequence = operation.Sequence, WorkCenterId = center.Id,
                        WorkCenterCodeSnapshot = center.Code, WorkCenterNameSnapshot = center.Name, SetupMinutes = operation.SetupMinutes,
                    PlannedEnergyQuantityKwh = plannedEnergyQuantity, PlannedEnergyCostPerKwhBase = operation.PlannedEnergyCostPerKwhBase,
                    PlannedEnergyCostBase = plannedEnergyCost,
                    RunMinutes = runMinutes, MinimumWaitDaysAfterPrevious = operation.MinimumWaitDaysAfterPrevious,
                    SetupFamilyCodeSnapshot = NormalizeSetupFamily(operation.SetupFamilyCode)!,
                    SetupTransitionRulesSnapshotJson = transitionSnapshotsForOrder[operation.Id],
                    EligibleWorkCenters = GetEligibleWorkCenterIds(operation).Select(id => new ManufacturingOrderOperationWorkCenterOption
                    { TenantId = tenantId, WorkCenterId = id, IsPreferred = id == operation.WorkCenterId }).ToList(),
                    LaborCostPerHourBase = center.LaborCostPerHourBase,
                        OverheadCostPerHourBase = center.OverheadCostPerHourBase, PlannedCostBase = cost };
                }).ToList();
            }
            catch (OverflowException) { return Results.ValidationProblem(new Dictionary<string, string[]> { ["plannedQuantity"] = ["Operasyon süresi veya maliyeti desteklenen aralığı aşıyor."] }); }
            db.ManufacturingOrders.Add(order);
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.order.created", Resource = code });
            await db.SaveChangesAsync(ct);
            return Results.Created($"/api/manufacturing/orders/{order.Id}", await ReadOrderAsync(db, tenantId, order.Id, ct));
        });

        orders.MapPost("/{id:guid}/schedule", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out _)) return Results.Forbid();
            await using var transaction = await BeginMutationAsync(db, ct);
            var order = await LockOrderAsync(db, tenantId, id, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != ManufacturingOrderStatus.Planned) return Results.Conflict(new { error = "Yalnız planlı üretim emirleri kapasiteye çizelgelenebilir." });
            var operations = await db.ManufacturingOrderOperations.Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == id).OrderBy(x => x.Sequence).ToListAsync(ct);
            if (operations.Count == 0) return Results.Conflict(new { error = "Emrin reçetesinde çizelgelenecek operasyon bulunmuyor." });
            var eligibility = await db.ManufacturingOrderOperationWorkCenterOptions.AsNoTracking()
                .Where(x => x.TenantId == tenantId && operations.Select(o => o.Id).Contains(x.ManufacturingOrderOperationId)).ToListAsync(ct);
            var eligibleByOperation = eligibility.GroupBy(x => x.ManufacturingOrderOperationId)
                .ToDictionary(x => x.Key, x => x.OrderByDescending(option => option.IsPreferred).ThenBy(option => option.WorkCenterId).ToArray());
            var workCenterIds = operations.SelectMany(x => eligibleByOperation.TryGetValue(x.Id, out var options)
                    ? options.Select(option => option.WorkCenterId).Append(x.WorkCenterId)
                    : [x.WorkCenterId])
                .Distinct().Order().ToArray();
            var centers = new Dictionary<Guid, ManufacturingWorkCenter>();
            foreach (var workCenterId in workCenterIds)
            {
                var center = db.Database.IsSqlServer()
                    ? await db.ManufacturingWorkCenters.FromSqlInterpolated($"SELECT * FROM [dbo].[ManufacturingWorkCenters] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {workCenterId}").SingleOrDefaultAsync(ct)
                    : await db.ManufacturingWorkCenters.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == workCenterId, ct);
                // Inactive or removed alternatives are ignored; the scheduler can still use
                // another currently active machine from the snapshotted eligibility matrix.
                if (center is not null) centers[center.Id] = center;
            }
            var operationIds = operations.Select(x => x.Id).ToArray();
            var previous = await db.ManufacturingCapacityAllocations.Where(x => x.TenantId == tenantId && operationIds.Contains(x.ManufacturingOrderOperationId)).ToListAsync(ct);
            var startDate = SchedulingStartDate(DateTimeOffset.UtcNow, order.PlannedDate);
            var horizonEnd = startDate.AddDays(365);
            var existingAllocations = await db.ManufacturingCapacityAllocations.AsNoTracking().Where(x => x.TenantId == tenantId && workCenterIds.Contains(x.WorkCenterId) &&
                    !operationIds.Contains(x.ManufacturingOrderOperationId) && x.ScheduledDate >= startDate && x.ScheduledDate <= horizonEnd)
                .Select(x => new { x.WorkCenterId, x.ScheduledDate, StartSecond = x.StartSecondOfDay ?? x.StartMinuteOfDay * 60, EndSecond = x.EndSecondOfDay ?? x.EndMinuteOfDay * 60 })
                .ToListAsync(ct);
            var loads = existingAllocations.GroupBy(x => (x.WorkCenterId, x.ScheduledDate))
                .ToDictionary(x => x.Key, x => x.Sum(a => (decimal)(a.EndSecond - a.StartSecond)));
            // New allocations append to a deterministic machine queue. Existing intervals are
            // authoritative, so a later scheduled order cannot overlap an earlier one.
            var queueEnds = existingAllocations.GroupBy(x => (x.WorkCenterId, x.ScheduledDate))
                .ToDictionary(x => x.Key, x => x.Max(a => a.EndSecond));
            var scheduledOperations = await db.ManufacturingOrderOperations.AsNoTracking().Where(x => x.TenantId == tenantId &&
                    workCenterIds.Contains(x.WorkCenterId) && x.ManufacturingOrderId != id && x.ScheduledEndDate != null)
                .Select(x => new { x.Id, x.WorkCenterId, x.SetupFamilyCodeSnapshot, EndDate = x.ScheduledEndDate!.Value,
                    EndMinute = x.ScheduledEndSecondOfDay ?? (x.ScheduledEndMinuteOfDay ?? 1440) * 60 }).ToListAsync(ct);
            var capacityOverrides = await db.ManufacturingWorkCenterCapacityOverrides.AsNoTracking()
                .Where(x => x.TenantId == tenantId && workCenterIds.Contains(x.WorkCenterId) && x.WorkDate >= startDate && x.WorkDate <= horizonEnd)
                .ToDictionaryAsync(x => (x.WorkCenterId, x.WorkDate), x => x.CapacityMinutes, ct);
            var annualCapacityRules = await db.ManufacturingWorkCenterAnnualCapacityRules.AsNoTracking()
                .Where(x => x.TenantId == tenantId && workCenterIds.Contains(x.WorkCenterId))
                .ToDictionaryAsync(x => (x.WorkCenterId, x.Month, x.Day), x => x.CapacityMinutes, ct);
            var shiftRotations = await db.ManufacturingWorkCenterShiftRotations.AsNoTracking()
                .Where(x => x.TenantId == tenantId && workCenterIds.Contains(x.WorkCenterId) &&
                    x.EffectiveFromDate <= horizonEnd && (x.EffectiveToDate == null || x.EffectiveToDate >= startDate))
                .Include(x => x.Days).ToListAsync(ct);
            var proposedAllocations = new List<ManufacturingCapacityAllocation>();
            var proposedDates = new Dictionary<Guid, (DateOnly? First, DateOnly? Last, int? StartMinute, int? EndMinute)>();
            var earliestDate = startDate;
            DateOnly? predecessorEndDate = null;
            int? predecessorEndMinute = null;
            foreach (var operation in operations)
            {
                if (predecessorEndDate is { } handoffDate)
                    earliestDate = handoffDate.AddDays(operation.MinimumWaitDaysAfterPrevious == 0
                        ? 0
                        : operation.MinimumWaitDaysAfterPrevious + 1);
                var earliestMinute = predecessorEndDate == earliestDate ? predecessorEndMinute ?? 0 : 0;
                var candidateIds = eligibleByOperation.TryGetValue(operation.Id, out var options)
                    ? options.Select(option => option.WorkCenterId).Append(operation.WorkCenterId).Distinct().ToArray()
                    : [operation.WorkCenterId];
                var candidatePlans = new List<(ManufacturingWorkCenter Center, List<ManufacturingCapacityAllocation> Allocations, DateOnly First, DateOnly Last,
                    int FirstMinute, int LastMinute, decimal PlannedCostBase, bool Preferred, decimal SequenceSetup)>();
                foreach (var candidateId in candidateIds)
                {
                    if (!centers.TryGetValue(candidateId, out var candidateCenter) || !candidateCenter.IsActive) continue;
                    var sequenceSetup = 0m;
                    var candidateLoads = new Dictionary<(Guid WorkCenterId, DateOnly ScheduledDate), decimal>(loads);
                    var candidateAllocations = new List<ManufacturingCapacityAllocation>();
                    var remaining = (operation.SetupMinutes + operation.RunMinutes) * 60m;
                    var setupResolved = false;
                    var transitionBlocked = false;
                    DateOnly? first = null; DateOnly? last = null;
                    int? firstMinute = null; int? lastMinute = null;
                    for (var day = earliestDate; remaining > 0m && day.DayNumber <= horizonEnd.DayNumber; day = day.AddDays(1))
                    {
                        var key = (candidateCenter.Id, day);
                        // Calendar precedence is deliberate: an explicit date always wins,
                        // then an annual month/day rule, then the legacy weekly default.
                        // A February 29 annual rule naturally matches leap years only.
                        int? capacityOverride = capacityOverrides.TryGetValue(key, out var overrideCapacity) ? overrideCapacity : null;
                        int? annualCapacity = annualCapacityRules.TryGetValue((candidateCenter.Id, day.Month, day.Day), out var annualRule) ? annualRule : null;
                        var rotation = shiftRotations.Where(x => x.WorkCenterId == candidateCenter.Id && x.EffectiveFromDate <= day &&
                                (x.EffectiveToDate == null || x.EffectiveToDate >= day))
                            .OrderByDescending(x => x.EffectiveFromDate).FirstOrDefault();
                        var rotationDay = rotation is null || rotation.Days.Count == 0 ? null : rotation.Days
                            .SingleOrDefault(x => x.DayIndex == (day.DayNumber - rotation.EffectiveFromDate.DayNumber) % rotation.Days.Count);
                        var shiftStartMinute = (rotationDay?.ShiftStartMinuteOfDay ?? candidateCenter.ShiftStartMinuteOfDay) * 60;
                        var shiftEndMinute = (rotationDay?.ShiftEndMinuteOfDay ?? candidateCenter.ShiftEndMinuteOfDay) * 60;
                        var shiftCapacity = Math.Max(0, shiftEndMinute - shiftStartMinute);
                        var effectiveCapacity = EffectiveDailyCapacity(candidateCenter, day, capacityOverride, annualCapacity, rotation, rotationDay) * 60;
                        var dayStartMinute = Math.Max(shiftStartMinute, day == earliestDate ? earliestMinute : 0);
                        var queueMinute = Math.Max(dayStartMinute, queueEnds.GetValueOrDefault(key, shiftStartMinute));
                        var availableEndMinute = Math.Min(shiftEndMinute, shiftStartMinute + effectiveCapacity);
                        var free = Math.Max(0m, Math.Min(availableEndMinute - queueMinute,
                            effectiveCapacity - candidateLoads.GetValueOrDefault(key)));
                        if (free <= 0m) continue;
                        if (!setupResolved)
                        {
                            var predecessorCandidates = scheduledOperations.Where(x => x.WorkCenterId == candidateId &&
                                    (x.EndDate < day || (x.EndDate == day && x.EndMinute <= queueMinute)))
                                .Select(x => (Date: x.EndDate, Minute: x.EndMinute, x.Id, x.SetupFamilyCodeSnapshot))
                                .Concat(operations.Where(x => x.WorkCenterId == candidateId && proposedDates.TryGetValue(x.Id, out var dates) && dates.Last is { } end &&
                                        (end < day || (end == day && (dates.EndMinute ?? 0) <= queueMinute)))
                                    .Select(x => (Date: proposedDates[x.Id].Last!.Value, Minute: proposedDates[x.Id].EndMinute ?? 0, x.Id, x.SetupFamilyCodeSnapshot)))
                                .OrderByDescending(x => x.Date).ThenByDescending(x => x.Minute).ThenByDescending(x => x.Id).ToArray();
                            var previousFamily = predecessorCandidates.FirstOrDefault().SetupFamilyCodeSnapshot;
                            if (!string.IsNullOrEmpty(previousFamily) && !string.IsNullOrEmpty(operation.SetupFamilyCodeSnapshot))
                            {
                                var snapshotRules = JsonSerializer.Deserialize<SetupTransitionRuleSnapshot[]>(operation.SetupTransitionRulesSnapshotJson) ?? [];
                                var transition = snapshotRules.SingleOrDefault(x => x.WorkCenterId == candidateId && x.FromSetupFamilyCode == previousFamily &&
                                    x.ToSetupFamilyCode == operation.SetupFamilyCodeSnapshot);
                                if (transition is { IsTransitionAllowed: false }) { transitionBlocked = true; break; }
                                sequenceSetup = transition?.SetupMinutes ?? 0m;
                                remaining += sequenceSetup * 60m;
                            }
                            remaining = decimal.Ceiling(remaining);
                            setupResolved = true;
                        }
                        var allocationStartMinute = queueMinute;
                        var take = Math.Min(remaining, free);
                        var allocationEndMinute = allocationStartMinute + decimal.ToInt32(take);
                        if (take <= 0m) continue;
                        candidateAllocations.Add(new ManufacturingCapacityAllocation { TenantId = tenantId,
                            ManufacturingOrderOperationId = operation.Id, WorkCenterId = candidateCenter.Id, ScheduledDate = day, AllocatedMinutes = decimal.Round(take / 60m, 2, MidpointRounding.AwayFromZero),
                            StartMinuteOfDay = allocationStartMinute / 60, EndMinuteOfDay = (allocationEndMinute + 59) / 60,
                            StartSecondOfDay = allocationStartMinute, EndSecondOfDay = allocationEndMinute });
                        candidateLoads[key] = candidateLoads.GetValueOrDefault(key) + take; remaining -= take;
                        first ??= day; firstMinute ??= allocationStartMinute; last = day; lastMinute = allocationEndMinute;
                        queueEnds[key] = allocationEndMinute;
                    }
                    // Candidate exploration must not reserve machine time until selected.
                    foreach (var allocation in candidateAllocations) queueEnds.Remove((allocation.WorkCenterId, allocation.ScheduledDate));
                    foreach (var allocation in existingAllocations.Where(x => x.WorkCenterId == candidateCenter.Id))
                        queueEnds[(allocation.WorkCenterId, allocation.ScheduledDate)] = Math.Max(queueEnds.GetValueOrDefault((allocation.WorkCenterId, allocation.ScheduledDate)), allocation.EndSecond);
                    foreach (var allocation in proposedAllocations.Where(x => x.WorkCenterId == candidateCenter.Id))
                        queueEnds[(allocation.WorkCenterId, allocation.ScheduledDate)] = Math.Max(queueEnds.GetValueOrDefault((allocation.WorkCenterId, allocation.ScheduledDate)), allocation.EndSecondOfDay!.Value);
                    if (!transitionBlocked && setupResolved && remaining == 0m && first is { } firstDate && last is { } lastDate && firstMinute is { } firstStartMinute && lastMinute is { } lastEndMinute)
                    {
                        var candidateCost = decimal.Round((operation.SetupMinutes + operation.RunMinutes + sequenceSetup) / 60m *
                            (candidateCenter.LaborCostPerHourBase + candidateCenter.OverheadCostPerHourBase) + operation.PlannedEnergyCostBase, 4, MidpointRounding.AwayFromZero);
                        if (candidateCost <= 99999999999999.9999m)
                            candidatePlans.Add((candidateCenter, candidateAllocations, firstDate, lastDate, firstStartMinute, lastEndMinute, candidateCost,
                                eligibleByOperation.TryGetValue(operation.Id, out var preference) && preference.Any(x => x.WorkCenterId == candidateCenter.Id && x.IsPreferred), sequenceSetup));
                    }
                }
                var selected = candidatePlans.OrderBy(x => x.Last).ThenBy(x => x.LastMinute).ThenBy(x => x.First).ThenBy(x => x.FirstMinute).ThenByDescending(x => x.Preferred)
                    .ThenBy(x => x.Center.Code, StringComparer.Ordinal).FirstOrDefault();
                if (selected.Center is null) return Results.Conflict(new { error = $"{operation.WorkCenterCodeSnapshot} veya alternatif makineleri 365 gün içinde kapasite bulamadı ya da sıralı kurulum kuralı geçişi engelledi; çizelge kaydedilmedi." });
                proposedAllocations.AddRange(selected.Allocations);
                foreach (var allocation in selected.Allocations)
                {
                    var key = (allocation.WorkCenterId, allocation.ScheduledDate);
                    loads[key] = loads.GetValueOrDefault(key) + (allocation.EndSecondOfDay!.Value - allocation.StartSecondOfDay!.Value);
                    queueEnds[key] = Math.Max(queueEnds.GetValueOrDefault(key, centers[allocation.WorkCenterId].ShiftStartMinuteOfDay * 60), allocation.EndSecondOfDay!.Value);
                }
                operation.WorkCenterId = selected.Center.Id;
                operation.WorkCenterCodeSnapshot = selected.Center.Code;
                operation.WorkCenterNameSnapshot = selected.Center.Name;
                operation.LaborCostPerHourBase = selected.Center.LaborCostPerHourBase;
                operation.OverheadCostPerHourBase = selected.Center.OverheadCostPerHourBase;
                operation.PlannedCostBase = selected.PlannedCostBase;
                operation.SequenceSetupMinutes = selected.SequenceSetup;
                proposedDates[operation.Id] = (selected.First, selected.Last, selected.FirstMinute, selected.LastMinute);
                predecessorEndDate = selected.Last;
                predecessorEndMinute = selected.LastMinute;
            }
            db.ManufacturingCapacityAllocations.RemoveRange(previous);
            db.ManufacturingCapacityAllocations.AddRange(proposedAllocations);
            foreach (var operation in operations)
            {
                var dates = proposedDates[operation.Id];
                operation.ScheduledStartDate = dates.First; operation.ScheduledEndDate = dates.Last;
                operation.ScheduledStartSecondOfDay = dates.StartMinute; operation.ScheduledEndSecondOfDay = dates.EndMinute;
                operation.ScheduledStartMinuteOfDay = dates.StartMinute / 60; operation.ScheduledEndMinuteOfDay = (dates.EndMinute + 59) / 60;
            }
            await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(await ReadOrderAsync(db, tenantId, id, ct));
        });

        orders.MapPost("/{id:guid}/release", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            await using var transaction = await BeginMutationAsync(db, ct);
            var order = await LockOrderAsync(db, tenantId, id, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != ManufacturingOrderStatus.Planned) return Results.Conflict(new { error = "Yalnız planlı üretim emirleri serbest bırakılabilir." });
            var operations = await db.ManufacturingOrderOperations.AsNoTracking().Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == id).ToListAsync(ct);
            if (operations.Any(x => x.ScheduledStartDate is null || x.ScheduledEndDate is null))
                return Results.Conflict(new { error = "Rota operasyonlarının tamamı serbest bırakılmadan önce kapasiteye çizelgelenmelidir." });
            order.Status = ManufacturingOrderStatus.Released;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.order.released", Resource = order.Code });
            await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(await ReadOrderAsync(db, tenantId, id, ct));
        });

        orders.MapPost("/{id:guid}/operations/{operationId:guid}/start", async (Guid id, Guid operationId, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            await using var transaction = await BeginMutationAsync(db, ct);
            var order = await LockOrderAsync(db, tenantId, id, ct);
            if (order is null) return Results.NotFound();
            var operation = await db.ManufacturingOrderOperations.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ManufacturingOrderId == id && x.Id == operationId, ct);
            if (operation is null) return Results.NotFound();
            var previous = await db.ManufacturingOrderOperations.AsNoTracking().Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == id && x.Sequence < operation.Sequence)
                .OrderByDescending(x => x.Sequence).Select(x => new { x.Status, x.CompletedAt }).FirstOrDefaultAsync(ct);
            var predecessorsComplete = !await db.ManufacturingOrderOperations.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.ManufacturingOrderId == id &&
                x.Sequence < operation.Sequence && x.Status != ManufacturingOperationStatus.Completed, ct);
            var blocked = OperationStartBlockedReason(order.Status, operation, predecessorsComplete, previous?.Status ?? ManufacturingOperationStatus.Completed, previous?.CompletedAt,
                AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow));
            if (blocked is not null) return Results.Conflict(new { error = blocked });
            operation.Status = ManufacturingOperationStatus.InProgress; operation.StartedAt = DateTimeOffset.UtcNow;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.operation.started", Resource = $"{order.Code}/{operation.Sequence}" });
            await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(await ReadOrderAsync(db, tenantId, id, ct));
        });

        orders.MapPost("/{id:guid}/operations/{operationId:guid}/complete", async (Guid id, Guid operationId, ManufacturingOperationCompleteRequest request,
            ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            var today = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            var employeeActive = request.PerformedByEmployeeId != Guid.Empty && await db.EmployeeRecords.AsNoTracking()
                .AnyAsync(x => x.TenantId == tenantId && x.Id == request.PerformedByEmployeeId && x.Status == EmployeeEmploymentStatus.Active &&
                    (x.TerminationDate == null || x.TerminationDate >= today), ct);
            if (!employeeActive)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["performedByEmployeeId"] = ["Aktif bir tenant personeli seçilmelidir."] });
            if (request.ActualSetupMinutes is < 0m or > 9999999999.99m || request.ActualRunMinutes is < 0m or > 9999999999.99m ||
                request.ActualEnergyQuantityKwh is < 0m or > 99999999999.999m || request.ActualEnergyCostPerKwhBase is < 0m or > 999999999999.999999m ||
                request.ActualEnergyQuantityKwh == 0m && request.ActualEnergyCostPerKwhBase != 0m ||
                decimal.Round(request.ActualEnergyQuantityKwh, 3) != request.ActualEnergyQuantityKwh ||
                decimal.Round(request.ActualEnergyCostPerKwhBase, 6) != request.ActualEnergyCostPerKwhBase ||
                request.ActualSetupMinutes + request.ActualRunMinutes <= 0m)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["actuals"] = ["Gerçek süreler pozitif toplam oluşturmalı; enerji tüketimi ve baz para birimindeki kWh bedeli sıfır veya desteklenen aralıkta olmalıdır."] });
            await using var transaction = await BeginMutationAsync(db, ct);
            var order = await LockOrderAsync(db, tenantId, id, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != ManufacturingOrderStatus.Released) return Results.Conflict(new { error = "Operasyon yalnız serbest bırakılmış üretim emrinde tamamlanabilir." });
            var operation = await db.ManufacturingOrderOperations.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.ManufacturingOrderId == id && x.Id == operationId, ct);
            if (operation is null) return Results.NotFound();
            if (operation.Status != ManufacturingOperationStatus.InProgress) return Results.Conflict(new { error = "Yalnız başlatılmış operasyonlar tamamlanabilir." });
            decimal actualCost, actualEnergyCost;
            try
            {
                actualEnergyCost = decimal.Round(request.ActualEnergyQuantityKwh * request.ActualEnergyCostPerKwhBase, 4, MidpointRounding.AwayFromZero);
                actualCost = decimal.Round((request.ActualSetupMinutes + request.ActualRunMinutes) / 60m *
                    (operation.LaborCostPerHourBase + operation.OverheadCostPerHourBase) + actualEnergyCost, 4, MidpointRounding.AwayFromZero);
            }
            catch (OverflowException) { return Results.ValidationProblem(new Dictionary<string, string[]> { ["actualMinutes"] = ["Gerçek operasyon maliyeti desteklenen aralığı aşıyor."] }); }
            if (actualEnergyCost > 99999999999999.9999m || actualCost > 99999999999999.9999m)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["actuals"] = ["Gerçek operasyon veya enerji maliyeti desteklenen aralığı aşıyor."] });
            operation.ActualSetupMinutes = decimal.Round(request.ActualSetupMinutes, 2, MidpointRounding.AwayFromZero);
            operation.ActualRunMinutes = decimal.Round(request.ActualRunMinutes, 2, MidpointRounding.AwayFromZero);
            operation.ActualEnergyQuantityKwh = request.ActualEnergyQuantityKwh;
            operation.ActualEnergyCostPerKwhBase = request.ActualEnergyCostPerKwhBase;
            operation.ActualEnergyCostBase = actualEnergyCost;
            operation.ActualCostBase = actualCost; operation.PerformedByEmployeeId = request.PerformedByEmployeeId;
            operation.Status = ManufacturingOperationStatus.Completed; operation.CompletedAt = DateTimeOffset.UtcNow;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.operation.completed", Resource = $"{order.Code}/{operation.Sequence}" });
            await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(await ReadOrderAsync(db, tenantId, id, ct));
        });

        orders.MapPost("/{id:guid}/complete", async (Guid id, ManufacturingCompleteRequest request, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            await using var transaction = await BeginMutationAsync(db, ct);
            if (!await FiscalYearCloseEndpoints.LockTenantForPostingAsync(db, tenantId, ct)) return Results.NotFound();
            var movementDate = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
            if (FiscalYearCloseEndpoints.CreateClosedPeriodConflict(
                    await FiscalYearCloseEndpoints.FindClosedPeriodAsync(db, tenantId, movementDate, ct), "üretim stok hareketi") is { } closedCompletionConflict)
                return closedCompletionConflict;
            var order = await LockOrderAsync(db, tenantId, id, ct);
            if (order is null) return Results.NotFound();
            if (order.Status != ManufacturingOrderStatus.Released) return Results.Conflict(new { error = "Yalnız serbest bırakılmış üretim emirleri tamamlanabilir." });
            var actualGoodQuantity = request.ActualGoodQuantity ?? order.PlannedQuantity;
            var scrapQuantity = request.ScrapQuantity;
            var scrapReason = request.ScrapReason?.Trim();
            if (actualGoodQuantity <= 0m || scrapQuantity < 0m || actualGoodQuantity > order.PlannedQuantity || scrapQuantity > order.PlannedQuantity ||
                actualGoodQuantity != order.PlannedQuantity - scrapQuantity || decimal.Round(actualGoodQuantity, 4) != actualGoodQuantity || decimal.Round(scrapQuantity, 4) != scrapQuantity)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["actualGoodQuantity"] = ["İyi ürün ve fire miktarlarının toplamı planlanan miktara eşit olmalı, miktarlar dört ondalık basamakla sınırlı olmalı ve iyi ürün miktarı sıfırdan büyük olmalıdır."] });
            if (scrapQuantity > 0 && string.IsNullOrWhiteSpace(scrapReason))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["scrapReason"] = ["Fire miktarı varsa fire nedeni zorunludur."] });
            if (scrapReason?.Length > 500)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["scrapReason"] = ["Fire nedeni en fazla 500 karakter olabilir."] });
            var orderOperations = await db.ManufacturingOrderOperations.Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == id).ToListAsync(ct);
            if (orderOperations.Any(x => x.Status != ManufacturingOperationStatus.Completed || x.ActualCostBase is null))
                return Results.Conflict(new { error = "Üretim emri tamamlanmadan önce tüm rota operasyonlarında gerçek süre ve maliyet kaydı tamamlanmalıdır." });
            var lines = await db.ManufacturingOrderLines.Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == id).OrderBy(x => x.ComponentStockItemId).ToListAsync(ct);
            var warehouse = db.Database.IsSqlServer()
                ? await db.Warehouses.FromSqlInterpolated($"SELECT * FROM [dbo].[Warehouses] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {order.WarehouseId}").SingleOrDefaultAsync(ct)
                : await db.Warehouses.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == order.WarehouseId, ct);
            if (warehouse is null || !warehouse.IsActive) return Results.Conflict(new { error = "Üretim deposu bulunamadı veya pasif." });
            WarehouseLocation? componentLocation = null;
            if (request.ComponentStorageLocationId is { } componentLocationId)
            {
                componentLocation = await db.WarehouseLocations.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId
                    && x.WarehouseId == warehouse.Id && x.Id == componentLocationId && x.IsActive, ct);
                if (componentLocation is null)
                    return Results.ValidationProblem(new Dictionary<string, string[]> { ["componentStorageLocationId"] = ["Aktif üretim deposu konumu bulunamadı."] });
            }
            WarehouseLocation? finishedGoodsLocation = null;
            if (request.FinishedGoodsStorageLocationId is { } finishedGoodsLocationId)
            {
                finishedGoodsLocation = await db.WarehouseLocations.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenantId
                    && x.WarehouseId == warehouse.Id && x.Id == finishedGoodsLocationId && x.IsActive, ct);
                if (finishedGoodsLocation is null)
                    return Results.ValidationProblem(new Dictionary<string, string[]> { ["finishedGoodsStorageLocationId"] = ["Aktif üretim deposu konumu bulunamadı."] });
            }
            var bom = await db.BillOfMaterials.AsNoTracking().SingleAsync(x => x.TenantId == tenantId && x.Id == order.BillOfMaterialId, ct);
            var itemIds = lines.Select(x => x.ComponentStockItemId).Append(bom.ProductStockItemId).Distinct().Order().ToArray();
            var stockItems = new List<StockItem>();
            foreach (var itemId in itemIds)
            {
                var item = db.Database.IsSqlServer()
                    ? await db.StockItems.FromSqlInterpolated($"SELECT * FROM [dbo].[StockItems] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {itemId}").SingleOrDefaultAsync(ct)
                    : await db.StockItems.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == itemId, ct);
                if (item is null || !item.IsActive) return Results.Conflict(new { error = "Reçetedeki stok kartlarından biri bulunamadı veya pasif." });
                stockItems.Add(item);
            }
            var product = stockItems.Single(x => x.Id == bom.ProductStockItemId);
            var finishedTracking = request.FinishedGoodsTracking ?? [];
            var outputTrackingError = ValidateTrackingAllocations(product.TrackingMode, finishedTracking, actualGoodQuantity);
            if (outputTrackingError is not null)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["finishedGoodsTracking"] = [outputTrackingError] });
            if (product.TrackingMode == InventoryTrackingMode.Lot)
            {
                if (finishedTracking.Any(x => x.ExpiryDate < movementDate))
                    return Results.ValidationProblem(new Dictionary<string, string[]> { ["finishedGoodsTracking"] = ["Üretilen lotun son kullanma tarihi bugünden önce olamaz."] });
                foreach (var allocation in finishedTracking)
                {
                    var priorExpiryDates = await db.InventoryTransactionTraces.AsNoTracking()
                        .Where(x => x.TenantId == tenantId && x.StockItemId == product.Id && x.TrackingCode == allocation.TrackingCode.Trim())
                        .Select(x => (DateOnly?)x.ExpiryDate).ToListAsync(ct);
                    if (priorExpiryDates.Any(x => x != allocation.ExpiryDate))
                        return Results.Conflict(new { error = $"Lot {allocation.TrackingCode} için son kullanma tarihi değiştirilmiş." });
                }
            }
            if (product.TrackingMode == InventoryTrackingMode.Serial)
            {
                foreach (var allocation in finishedTracking)
                    if (await db.InventoryTransactionTraces.AnyAsync(x => x.TenantId == tenantId && x.StockItemId == product.Id && x.TrackingCode == allocation.TrackingCode.Trim(), ct))
                        return Results.Conflict(new { error = $"Seri numarası {allocation.TrackingCode} daha önce kullanılmış." });
            }
            var componentRequirements = lines.GroupBy(x => x.ComponentStockItemId)
                .Select(group => new { StockItemId = group.Key, Line = group.First(), Quantity = group.Sum(x => x.RequiredQuantity) })
                .OrderBy(x => x.StockItemId).ToArray();
            var componentIds = componentRequirements.Select(x => x.StockItemId).ToArray();
            var balances = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == order.WarehouseId
                    && (componentLocation == null || x.StorageLocationId == componentLocation.Id) && componentIds.Contains(x.StockItemId))
                .GroupBy(x => x.StockItemId).Select(g => new { Id = g.Key, Quantity = g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) })
                .ToDictionaryAsync(x => x.Id, x => x.Quantity, ct);
            var reserved = await db.SalesOrderReservations.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == order.WarehouseId &&
                    x.Status == SalesOrderReservationStatus.Active && componentIds.Contains(x.OrderLine.StockItemId))
                .GroupBy(x => x.OrderLine.StockItemId).Select(g => new { Id = g.Key, Quantity = g.Sum(x => x.Quantity - x.FulfilledQuantity) })
                .ToDictionaryAsync(x => x.Id, x => x.Quantity, ct);
            var allowNegativeStock = await TenantOperationalSettingsEndpoints.AllowsNegativeStockAsync(db, tenantId, ct);
            var trackingItems = stockItems.ToDictionary(x => x.Id);
            var shortLines = componentRequirements.Where(x => balances.GetValueOrDefault(x.StockItemId) - reserved.GetValueOrDefault(x.StockItemId) < x.Quantity &&
                !TenantOperationalSettingsEndpoints.CanPostNegativeBalance(allowNegativeStock, reserved.GetValueOrDefault(x.StockItemId),
                    trackingItems[x.StockItemId].TrackingMode, componentLocation is not null)).ToArray();
            if (shortLines.Length > 0) return Results.Conflict(new { error = "Bileşen stokları açık satış rezervasyonları düşüldükten sonra yetersiz.", shortages = shortLines.Select(x => new {
                x.StockItemId, componentCode = x.Line.ComponentCodeSnapshot, requiredQuantity = x.Quantity,
                availableQuantity = balances.GetValueOrDefault(x.StockItemId) - reserved.GetValueOrDefault(x.StockItemId) }) });

            var allocationsByStockItem = new Dictionary<Guid, List<InventoryTrackingAllocationRequest>>();
            foreach (var requirement in componentRequirements)
            {
                var component = trackingItems[requirement.StockItemId];
                if (component.TrackingMode == InventoryTrackingMode.None) continue;
                var allocations = await AllocateAvailableTrackingAsync(db, tenantId, order.WarehouseId, component, requirement.Quantity,
                    movementDate: movementDate, ct: ct, storageLocationId: componentLocation?.Id);
                if (allocations is null)
                    return Results.Conflict(new { error = $"{requirement.Line.ComponentCodeSnapshot} için son kullanma tarihi geçmemiş, izlenen miktar yetersiz.", requiredQuantity = requirement.Quantity });
                allocationsByStockItem[requirement.StockItemId] = allocations;
            }

            decimal? totalCost = 0m;
            try
            {
                foreach (var requirement in componentRequirements)
                {
                    var unitCost = await WeightedCostAsync(db, tenantId, requirement.StockItemId, movementDate, ct);
                    if (unitCost is null) totalCost = null;
                    else if (totalCost.HasValue) totalCost += decimal.Round(requirement.Quantity * unitCost.Value, 8, MidpointRounding.AwayFromZero);
                    db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenantId, WarehouseId = warehouse.Id, StorageLocationId = componentLocation?.Id, StockItemId = requirement.StockItemId,
                        ManufacturingOrderId = order.Id,
                        EntryDate = movementDate, Direction = InventoryDirection.Issue, Quantity = requirement.Quantity, UnitCostBase = unitCost,
                        Description = $"Üretim {order.Code} bileşen tüketimi",
                        Tracking = allocationsByStockItem.GetValueOrDefault(requirement.StockItemId, []).Select(x => new InventoryTransactionTrace { TenantId = tenantId,
                            StockItemId = requirement.StockItemId, TrackingMode = trackingItems[requirement.StockItemId].TrackingMode,
                            TrackingCode = x.TrackingCode, Quantity = x.Quantity, ExpiryDate = x.ExpiryDate }).ToList() });
                }
                var operationCost = orderOperations.Sum(x => x.ActualCostBase ?? 0m);
                if (totalCost.HasValue) totalCost += operationCost;
            }
            catch (OverflowException)
            {
                return Results.Conflict(new { error = "Bileşen toplam maliyeti desteklenen decimal aralığını aşıyor; stok hareketi kaydedilmedi." });
            }
            decimal? outputUnitCost;
            try { outputUnitCost = totalCost is null ? null : decimal.Round(totalCost.Value / actualGoodQuantity, 8, MidpointRounding.AwayFromZero); }
            catch (OverflowException) { return Results.Conflict(new { error = "Mamul birim maliyeti desteklenen decimal aralığını aşıyor; stok hareketi kaydedilmedi." }); }
            db.InventoryTransactions.Add(new InventoryTransaction { TenantId = tenantId, WarehouseId = warehouse.Id, StorageLocationId = finishedGoodsLocation?.Id, StockItemId = product.Id,
                ManufacturingOrderId = order.Id,
                EntryDate = movementDate, Direction = InventoryDirection.Receipt, Quantity = actualGoodQuantity, UnitCostBase = outputUnitCost,
                Description = $"Üretim {order.Code} mamul girişi",
                Tracking = finishedTracking.Select(x => new InventoryTransactionTrace { TenantId = tenantId, StockItemId = product.Id,
                    TrackingMode = product.TrackingMode, TrackingCode = x.TrackingCode.Trim(), Quantity = x.Quantity, ExpiryDate = x.ExpiryDate }).ToList() });
            order.ActualGoodQuantity = actualGoodQuantity; order.ScrapQuantity = scrapQuantity;
            order.ScrapReason = scrapQuantity > 0 ? scrapReason : null;
            order.Status = ManufacturingOrderStatus.Completed; order.CompletedAt = DateTimeOffset.UtcNow;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.order.completed", Resource = order.Code });
            await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct);
            var baseCurrencyCode = await db.Tenants.AsNoTracking().Where(x => x.Id == tenantId).Select(x => x.BaseCurrencyCode).SingleAsync(ct);
            return Results.Ok(new { order = await ReadOrderAsync(db, tenantId, id, ct), baseCurrencyCode, totalCostBase = totalCost, unitCostBase = outputUnitCost,
                operationCostBase = orderOperations.Sum(x => x.ActualCostBase ?? 0m),
                costStatus = totalCost is null ? "IncompleteComponentCost" : "Valued" });
        });

        orders.MapPost("/{id:guid}/cancel", async (Guid id, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct) =>
        {
            if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
            await using var transaction = await BeginMutationAsync(db, ct);
            var order = await LockOrderAsync(db, tenantId, id, ct);
            if (order is null) return Results.NotFound();
            if (order.Status is not (ManufacturingOrderStatus.Planned or ManufacturingOrderStatus.Released))
                return Results.Conflict(new { error = "Tamamlanmış veya iptal edilmiş üretim emri iptal edilemez." });
            var operationIds = await db.ManufacturingOrderOperations.AsNoTracking().Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == id)
                .Select(x => x.Id).ToArrayAsync(ct);
            var capacityAllocations = await db.ManufacturingCapacityAllocations.Where(x => x.TenantId == tenantId && operationIds.Contains(x.ManufacturingOrderOperationId)).ToListAsync(ct);
            db.ManufacturingCapacityAllocations.RemoveRange(capacityAllocations);
            var operations = await db.ManufacturingOrderOperations.Where(x => x.TenantId == tenantId && x.ManufacturingOrderId == id).ToListAsync(ct);
            foreach (var operation in operations)
            {
                operation.ScheduledStartDate = null;
                operation.ScheduledEndDate = null;
            }
            order.Status = ManufacturingOrderStatus.Cancelled;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId, Action = "manufacturing.order.cancelled", Resource = order.Code });
            await db.SaveChangesAsync(ct); if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.NoContent();
        });
    }

    private static bool TryIdentity(ClaimsPrincipal user, out Guid tenantId, out Guid userId)
    {
        var hasTenant = Guid.TryParse(user.FindFirstValue("tenant_id"), out tenantId);
        var hasUser = Guid.TryParse(user.FindFirstValue("sub"), out userId);
        return hasTenant && hasUser;
    }

    internal static string? OperationStartBlockedReason(ManufacturingOrderStatus orderStatus, ManufacturingOrderOperation operation, bool predecessorsComplete,
        ManufacturingOperationStatus previousStatus, DateTimeOffset? previousCompletedAt, DateOnly today)
    {
        if (orderStatus != ManufacturingOrderStatus.Released) return "Operasyon yalnız serbest bırakılmış üretim emrinde başlatılabilir.";
        if (operation.Status != ManufacturingOperationStatus.Planned || operation.ScheduledStartDate is null)
            return "Operasyon çizelgelenmemiş veya daha önce başlatılmış.";
        if (today < operation.ScheduledStartDate.Value) return "Operasyon planlanan başlangıç tarihinden önce başlatılamaz.";
        if (!predecessorsComplete) return "Önceki rota operasyonları tamamlanmadan bu operasyon başlatılamaz.";
        if (operation.MinimumWaitDaysAfterPrevious > 0 && previousCompletedAt is { } completed)
        {
            var earliestStartDate = AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(completed).AddDays(operation.MinimumWaitDaysAfterPrevious + 1);
            if (today < earliestStartDate)
                return $"Önceki operasyon sonrası en az {operation.MinimumWaitDaysAfterPrevious} takvim günü beklenmeli; bu operasyon {earliestStartDate:yyyy-MM-dd} tarihinde başlatılabilir.";
        }
        return null;
    }
    private static List<MrpConversionResult> ReadMrpConversionState(string json) =>
        string.IsNullOrWhiteSpace(json) ? [] : JsonSerializer.Deserialize<List<MrpConversionResult>>(json) ?? [];
    private static bool ValidCode(string? value) => !string.IsNullOrWhiteSpace(value) && value.Length <= 48 &&
        Regex.IsMatch(value, "^[A-Za-z][A-Za-z0-9_-]*$", RegexOptions.CultureInvariant);
    private static bool ValidateBom(BomWriteRequest request, out string? code, out string? name, out Dictionary<string,string[]>? errors)
    {
        code = request.Code?.Trim().ToUpperInvariant(); name = request.Name?.Trim(); errors = [];
        if (!ValidCode(code)) errors["code"] = ["Reçete kodu harfle başlamalı; en fazla 48 harf, rakam, tire veya alt çizgi içermelidir."];
        if (string.IsNullOrWhiteSpace(name) || name.Length > 160) errors["name"] = ["Reçete adı zorunludur ve en fazla 160 karakter olabilir."];
        if (request.OutputQuantity is <= 0 or > 99999999999999.9999m) errors["outputQuantity"] = ["Çıktı miktarı pozitif ve desteklenen aralıkta olmalıdır."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100) errors["lines"] = ["Reçete 1–100 bileşen içermelidir."];
            else if (request.Lines.Any(x => x.Quantity is <= 0 or > 99999999999999.9999m || x.ScrapPercent is < 0 or > 100 || x.StandardUnitCostBase is < 0m or > 99999999999999.9999m)) errors["lines"] = ["Bileşen miktarı pozitif, fire oranı 0–100, baz para birimindeki standart maliyet ise desteklenen aralıkta olmalıdır."];
        if (request.ProductStockItemId != Guid.Empty && request.Lines?.Any(x => x.ComponentStockItemId == request.ProductStockItemId) == true)
            errors["lines"] = ["Üretilecek mamul, kendi reçetesinde bileşen olarak kullanılamaz."];
        if (errors.Count == 0) { errors = null; return true; } return false;
    }
    private static async Task<(MrpPlanView? Plan, string? Error)> CalculateMrpAsync(TenantDbContext db, Guid tenantId, MrpPlanRequest request, CancellationToken ct)
    {
        var planDate = request.PlanDate ?? AIERP.Api.TcmbExchangeRateImporter.IstanbulLocalDate(DateTimeOffset.UtcNow);
        var stockItems = await db.StockItems.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive).OrderBy(x => x.Code).ToListAsync(ct);
        var stockById = stockItems.ToDictionary(x => x.Id);
        var boms = await db.BillOfMaterials.AsNoTracking().Include(x => x.Lines)
            .Where(x => x.TenantId == tenantId && x.IsActive).ToListAsync(ct);
        var bomsByProduct = boms.GroupBy(x => x.ProductStockItemId).ToDictionary(x => x.Key, x => x.OrderBy(b => b.Code).ToArray());

        var balances = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == request.WarehouseId && x.EntryDate <= planDate)
            .GroupBy(x => x.StockItemId).Select(g => new { Id = g.Key, Quantity = g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) })
            .ToDictionaryAsync(x => x.Id, x => x.Quantity, ct);
        var reserved = await db.SalesOrderReservations.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == request.WarehouseId && x.Status == SalesOrderReservationStatus.Active)
            .GroupBy(x => x.OrderLine.StockItemId).Select(g => new { Id = g.Key, Quantity = g.Sum(x => x.Quantity - x.FulfilledQuantity) })
            .ToDictionaryAsync(x => x.Id, x => x.Quantity, ct);
        var reservedByOrderLine = await db.SalesOrderReservations.AsNoTracking().Where(x => x.TenantId == tenantId && x.WarehouseId == request.WarehouseId && x.Status == SalesOrderReservationStatus.Active)
            .GroupBy(x => new { x.OrderId, x.OrderLineNumber }).Select(g => new { g.Key.OrderId, g.Key.OrderLineNumber, Quantity = g.Sum(x => x.Quantity - x.FulfilledQuantity) })
            .ToDictionaryAsync(x => (x.OrderId, x.OrderLineNumber), x => x.Quantity, ct);
        var inventoryDeficits = stockItems.Select(item => new
            {
                item.Id,
                Quantity = Math.Max(0m, reserved.GetValueOrDefault(item.Id) - balances.GetValueOrDefault(item.Id))
            })
            .Where(x => x.Quantity > 0m).ToArray();

        var openPurchaseLines = await db.PurchaseOrderLines.AsNoTracking().Where(x => x.TenantId == tenantId &&
                (x.PurchaseOrder.Status == PurchaseOrderStatus.Open || x.PurchaseOrder.Status == PurchaseOrderStatus.PartiallyReceived))
            .Select(x => new { x.PurchaseOrderId, x.LineNumber, x.StockItemId, x.Quantity, x.PurchaseOrder.ExpectedReceiptDate, x.PurchaseOrder.TargetWarehouseId }).ToListAsync(ct);
        var receivedPurchaseLines = await db.PurchaseReceiptLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.Receipt.Status == PurchaseReceiptStatus.Posted)
            .GroupBy(x => new { x.PurchaseOrderId, x.OrderLineNumber }).Select(g => new { g.Key.PurchaseOrderId, g.Key.OrderLineNumber, Quantity = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => (x.PurchaseOrderId, x.OrderLineNumber), x => x.Quantity, ct);
        var supply = new Dictionary<Guid, List<MrpSupplyBucket>>();
        void AddSupply(Guid stockItemId, DateOnly availableDate, decimal quantity, MrpSupplyKind kind)
        {
            if (quantity <= 0m) return;
            if (!supply.TryGetValue(stockItemId, out var buckets)) supply[stockItemId] = buckets = [];
            buckets.Add(new MrpSupplyBucket(availableDate, quantity, kind));
        }
        foreach (var item in stockItems)
            AddSupply(item.Id, planDate, Math.Max(0m, balances.GetValueOrDefault(item.Id) - reserved.GetValueOrDefault(item.Id)), MrpSupplyKind.Stock);
        foreach (var line in openPurchaseLines)
        {
            var remaining = Math.Max(0m, line.Quantity - receivedPurchaseLines.GetValueOrDefault((line.PurchaseOrderId, line.LineNumber)));
            if (line.TargetWarehouseId == request.WarehouseId && line.ExpectedReceiptDate is { } due)
                AddSupply(line.StockItemId, due, remaining, MrpSupplyKind.Purchase);
        }

        var openOrders = await db.ManufacturingOrders.AsNoTracking().Include(x => x.Lines)
            .Where(x => x.TenantId == tenantId && x.WarehouseId == request.WarehouseId &&
                (x.Status == ManufacturingOrderStatus.Planned || x.Status == ManufacturingOrderStatus.Released)).ToListAsync(ct);
        // New recommendations use active BOMs, but an already-created open order
        // remains supply even if its BOM is later deactivated.
        var openOrderBomIds = openOrders.Select(x => x.BillOfMaterialId).Distinct().ToArray();
        var bomProduct = await db.BillOfMaterials.AsNoTracking()
            .Where(x => x.TenantId == tenantId && openOrderBomIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.ProductStockItemId, ct);
        var nodes = new List<MrpDemandNode>();
        foreach (var deficit in inventoryDeficits)
            nodes.Add(new MrpDemandNode(deficit.Id, deficit.Quantity, planDate, 0, [deficit.Id], "Negatif stok / karşılanmamış rezervasyon açığı"));
        foreach (var demand in request.Demand ?? [])
            nodes.Add(new MrpDemandNode(demand.StockItemId, demand.Quantity, demand.RequiredByDate ?? planDate, 0, [demand.StockItemId], "Ek talep"));
        if (request.IncludeOpenSalesOrders)
        {
            var delivered = await db.SalesDeliveryLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.OrderId != null && x.Delivery.Status == SalesDeliveryStatus.Posted)
                .GroupBy(x => new { x.OrderId, x.OrderLineNumber }).Select(g => new { g.Key.OrderId, g.Key.OrderLineNumber, Quantity = g.Sum(x => x.Quantity) })
                .ToDictionaryAsync(x => (x.OrderId, x.OrderLineNumber), x => x.Quantity, ct);
            var salesLines = await db.SalesOrderLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.Order.Status == SalesOrderStatus.Open)
                .Select(x => new { x.OrderId, x.LineNumber, x.StockItemId, x.StockCode, x.Quantity, x.Order.Code, x.Order.RequestedDeliveryDate }).ToListAsync(ct);
            foreach (var line in salesLines)
            {
                var remaining = Math.Max(0m, line.Quantity - delivered.GetValueOrDefault((line.OrderId, line.LineNumber)) - reservedByOrderLine.GetValueOrDefault((line.OrderId, line.LineNumber)));
                if (remaining > 0m) nodes.Add(new MrpDemandNode(line.StockItemId, remaining, line.RequestedDeliveryDate ?? planDate, 0, [line.StockItemId],
                    $"Satış {line.Code} · {line.StockCode}", line.OrderId, line.LineNumber, line.Code));
            }
        }
        foreach (var order in openOrders)
        {
            if (bomProduct.TryGetValue(order.BillOfMaterialId, out var productId))
            {
                var availableDate = order.Operations.Where(x => x.ScheduledEndDate is not null).Select(x => x.ScheduledEndDate!.Value).DefaultIfEmpty(order.PlannedDate).Max();
                AddSupply(productId, availableDate, order.PlannedQuantity, MrpSupplyKind.Production);
            }
            var componentNeedDate = order.Operations.Where(x => x.ScheduledStartDate is not null).Select(x => x.ScheduledStartDate!.Value).DefaultIfEmpty(order.PlannedDate).Min();
            foreach (var line in order.Lines)
                nodes.Add(new MrpDemandNode(line.ComponentStockItemId, line.RequiredQuantity, componentNeedDate, 0, [line.ComponentStockItemId], $"Açık üretim {order.Code}"));
        }

        var output = new List<MrpLineView>();
        for (var depth = 0; nodes.Count > 0; depth++)
        {
            if (depth > 20 || nodes.Count > 2000 || output.Count > 1000)
                return (null, "Reçete patlatma derinlik veya satır sınırını aştı; plan kısaltılmadı.");
            var current = nodes; nodes = [];
            foreach (var cycle in current.Where(x => x.Path.Take(x.Path.Count - 1).Contains(x.StockItemId)))
                return (null, $"Reçete döngüsü algılandı: {string.Join(" → ", cycle.Path.Select(id => stockById.GetValueOrDefault(id)?.Code ?? id.ToString()))}.");
            foreach (var group in current.GroupBy(x => (x.StockItemId, x.RequiredByDate)).OrderBy(x => stockById[x.Key.StockItemId].Code).ThenBy(x => x.Key.RequiredByDate))
            {
                var item = stockById[group.Key.StockItemId];
                var requiredBy = group.Key.RequiredByDate;
                var gross = group.Sum(x => x.Quantity);
                var onHand = balances.GetValueOrDefault(item.Id);
                var reservedQty = Math.Max(0m, reserved.GetValueOrDefault(item.Id));
                var supplyThroughDate = requiredBy < planDate ? planDate : requiredBy;
                var eligibleSupply = supply.GetValueOrDefault(item.Id, []).Where(x => x.Remaining > 0m && x.AvailableDate <= supplyThroughDate).OrderBy(x => x.AvailableDate).ToList();
                var remainingNeed = gross;
                decimal fromStock = 0m, fromPo = 0m, fromProduction = 0m;
                foreach (var bucket in eligibleSupply)
                {
                    var take = Math.Min(remainingNeed, bucket.Remaining);
                    bucket.Remaining -= take; remainingNeed -= take;
                    if (bucket.Kind == MrpSupplyKind.Stock) fromStock += take;
                    else if (bucket.Kind == MrpSupplyKind.Purchase) fromPo += take;
                    else fromProduction += take;
                    if (remainingNeed == 0m) break;
                }
                var net = remainingNeed;
                var recommendedAction = "Karşılandı";
                var issue = (string?)null;
                var recommendedOrderDate = requiredBy;
                var productBoms = bomsByProduct.GetValueOrDefault(item.Id, []);
                if (net > 0m)
                {
                    if (item.TrackingMode == InventoryTrackingMode.Serial && net != decimal.Truncate(net))
                        { issue = "Seri izlemeli talep tam sayı değil; otomatik öneri oluşturulmadı."; recommendedAction = "İncele"; }
                    else if (productBoms.Length > 1)
                        { issue = "Birden fazla aktif reçete var; tekil üretim önerisi için reçetelerden biri pasife alınmalı."; recommendedAction = "İncele"; }
                    else if (productBoms.Length == 1)
                    {
                        var bom = productBoms[0]; recommendedAction = "Üret";
                        recommendedOrderDate = requiredBy.AddDays(-item.ManufacturingLeadTimeDays);
                        foreach (var line in bom.Lines)
                        {
                            if (group.Any(x => x.Path.Contains(line.ComponentStockItemId)))
                                return (null, $"Reçete döngüsü algılandı: {string.Join(" → ", group.First().Path.Select(id => stockById.GetValueOrDefault(id)?.Code ?? id.ToString()).Append(stockById.GetValueOrDefault(line.ComponentStockItemId)?.Code ?? line.ComponentStockItemId.ToString()))}.");
                            var required = decimal.Round(line.Quantity * (1m + line.ScrapPercent / 100m) / bom.OutputQuantity * net, 4, MidpointRounding.AwayFromZero);
                            var path = group.First().Path.Append(line.ComponentStockItemId).ToArray();
                            nodes.Add(new MrpDemandNode(line.ComponentStockItemId, required, recommendedOrderDate, depth + 1, path, $"{bom.Code} / {item.Code}"));
                        }
                    }
                    else { recommendedAction = "Satın al"; recommendedOrderDate = requiredBy.AddDays(-item.ProcurementLeadTimeDays); }
                }
                var sourceSalesOrder = group.Count() == 1 && group.First().SourceSalesOrderId is { } sourceOrderId &&
                    group.First().SourceSalesOrderLineNumber is { } sourceLineNumber
                    ? new MrpSalesOrderSource(sourceOrderId, sourceLineNumber, group.First().SourceSalesOrderCode ?? string.Empty)
                    : null;
                output.Add(new MrpLineView(item.Id, item.Code, item.Name, item.UnitCode, depth, gross, onHand, reservedQty, fromStock, fromPo, fromProduction,
                    net, recommendedAction, issue, group.Select(x => x.Source).Distinct().Take(8).ToArray(), requiredBy, recommendedOrderDate, sourceSalesOrder));
            }
        }
        var supplyCaveat = request.IncludeOpenSalesOrders
            ? "Açık satın alma miktarları yalnız hedef deposu seçili depo olan ve beklenen teslim tarihi ihtiyaç tarihinden geç olmayan siparişlerden alınır. Teslim tarihi/hedef deposu olmayan eski siparişler zamanlanmış arz sayılmaz. İstenen teslim tarihi girilmemiş açık satış siparişleri planlama tarihinde gerekli kabul edilir."
            : "Açık satış siparişleri talep olarak dahil edilmedi. Açık satın alma miktarları yalnız hedef deposu seçili depo olan ve beklenen teslim tarihi ihtiyaç tarihinden geç olmayan siparişlerden alınır. Teslim tarihi/hedef deposu olmayan eski siparişler zamanlanmış arz sayılmaz.";
        var view = new MrpPlanView(request.WarehouseId, DateTimeOffset.UtcNow, request.IncludeOpenSalesOrders, supplyCaveat, output);
        return (view, null);
    }

    private sealed record MrpDemandNode(Guid StockItemId, decimal Quantity, DateOnly RequiredByDate, int Depth, IReadOnlyList<Guid> Path, string Source,
        Guid? SourceSalesOrderId = null, int? SourceSalesOrderLineNumber = null, string? SourceSalesOrderCode = null);
    private enum MrpSupplyKind { Stock, Purchase, Production }
    private sealed class MrpSupplyBucket(DateOnly availableDate, decimal remaining, MrpSupplyKind kind)
    {
        public DateOnly AvailableDate { get; } = availableDate;
        public decimal Remaining { get; set; } = remaining;
        public MrpSupplyKind Kind { get; } = kind;
    }

    private static string? ValidateTrackingAllocations(InventoryTrackingMode mode, IReadOnlyList<InventoryTrackingAllocationRequest> allocations, decimal quantity)
    {
        if (allocations.Count == 0) return mode == InventoryTrackingMode.None ? null : "İzleme modu açık mamul için lot veya seri kodları zorunludur.";
        if (mode == InventoryTrackingMode.None) return "Takip modu kapalı mamul için lot/seri kodu gönderilemez.";
        if (allocations.Any(x => string.IsNullOrWhiteSpace(x.TrackingCode) || x.TrackingCode.Trim().Length > 80 || x.Quantity <= 0m))
            return "Takip kodu ve miktar geçerli olmalıdır.";
        if (allocations.GroupBy(x => x.TrackingCode.Trim(), StringComparer.OrdinalIgnoreCase).Any(x => x.Count() > 1))
            return "Mamul girişinde aynı takip kodu tekrarlanamaz.";
        if (mode == InventoryTrackingMode.Serial && allocations.Any(x => x.Quantity != 1m || x.ExpiryDate is not null))
            return "Her mamul seri numarası 1 adet olmalı ve son kullanma tarihi taşımamalıdır.";
        if (mode == InventoryTrackingMode.Lot && allocations.Any(x => x.ExpiryDate is null))
            return "Mamul lot girişinde son kullanma tarihi zorunludur.";
        if (allocations.Sum(x => x.Quantity) != quantity) return "Mamul takip satırlarının toplamı üretim miktarına eşit olmalıdır.";
        return null;
    }
    private static IReadOnlyList<Guid> GetEligibleWorkCenterIds(BomOperationWriteRequest operation) =>
        operation.EligibleWorkCenterIds is { Count: > 0 } ids ? ids : [operation.WorkCenterId];

    private static IReadOnlyList<Guid> GetEligibleWorkCenterIds(BillOfMaterialOperation operation) =>
        operation.EligibleWorkCenters.Count > 0 ? operation.EligibleWorkCenters.Select(x => x.WorkCenterId).ToArray() : [operation.WorkCenterId];

    private static string? NormalizeSetupFamily(string? value)
    {
        var normalized = value?.Trim().ToUpperInvariant() ?? "";
        return normalized.Length <= 48 && (normalized.Length == 0 || Regex.IsMatch(normalized, "^[A-Z0-9][A-Z0-9._-]*$")) ? normalized : null;
    }

    private static async Task<IResult> SetSetupFamilyActive(Guid id, bool active, ClaimsPrincipal user, TenantDbContext db, CancellationToken ct)
    {
        if (!TryIdentity(user, out var tenantId, out var userId)) return Results.Forbid();
        var family = await db.ManufacturingSetupFamilies.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
        if (family is null) return Results.NotFound();
        family.IsActive = active;
        db.AuditEvents.Add(new AuditEvent { TenantId = tenantId, UserId = userId,
            Action = active ? "manufacturing.setup-family.activated" : "manufacturing.setup-family.deactivated",
            Resource = AuditResourceSanitizer.Sanitize(family.Code) });
        await db.SaveChangesAsync(ct);
        return Results.Ok(family);
    }

    private static async Task<string?> FindInvalidSetupFamilyAsync(TenantDbContext db, Guid tenantId, IEnumerable<string?> values, CancellationToken ct)
    {
        var codes = values.Select(NormalizeSetupFamily).Where(x => !string.IsNullOrEmpty(x)).Distinct(StringComparer.Ordinal).ToArray();
        if (codes.Length == 0) return null;
        var active = await db.ManufacturingSetupFamilies.AsNoTracking().Where(x => x.TenantId == tenantId && x.IsActive && codes.Contains(x.Code))
            .Select(x => x.Code).ToListAsync(ct);
        return codes.FirstOrDefault(x => !active.Contains(x, StringComparer.Ordinal));
    }

    private static async Task<Dictionary<Guid, string>> SnapshotSetupTransitionsAsync(TenantDbContext db, Guid tenantId,
        IEnumerable<BillOfMaterialOperation> operations, CancellationToken ct)
    {
        var operationRows = operations.ToArray();
        var workCenterIds = operationRows.SelectMany(GetEligibleWorkCenterIds).Distinct().ToArray();
        var rules = await db.ManufacturingSetupTransitionRules.AsNoTracking().Where(x => x.TenantId == tenantId && workCenterIds.Contains(x.WorkCenterId))
            .Select(x => new SetupTransitionRuleSnapshot(x.WorkCenterId, x.FromSetupFamilyCode, x.ToSetupFamilyCode, x.SetupMinutes, x.IsTransitionAllowed))
            .ToListAsync(ct);
        return operationRows.ToDictionary(operation => operation.Id, operation =>
        {
            var eligibleIds = GetEligibleWorkCenterIds(operation).ToHashSet();
            var family = NormalizeSetupFamily(operation.SetupFamilyCode) ?? "";
            return JsonSerializer.Serialize(rules.Where(rule => eligibleIds.Contains(rule.WorkCenterId) && rule.ToSetupFamilyCode == family).ToArray());
        });
    }

    private sealed record SetupTransitionRuleSnapshot(Guid WorkCenterId, string FromSetupFamilyCode, string ToSetupFamilyCode,
        decimal SetupMinutes, bool IsTransitionAllowed);

    internal static Task<BomView?> ReadBomForDocumentAsync(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct) => ReadBomAsync(db, tenantId, id, ct);

    private static async Task<BomView?> ReadBomAsync(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct) =>
        await db.BillOfMaterials.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == id)
            .Select(x => new BomView(x.Id, x.Code, x.Name, x.ProductStockItemId,
                db.StockItems.Where(s => s.TenantId == tenantId && s.Id == x.ProductStockItemId).Select(s => s.Code + " · " + s.Name).FirstOrDefault() ?? "",
                db.StockItems.Where(s => s.TenantId == tenantId && s.Id == x.ProductStockItemId).Select(s => s.TrackingMode.ToString()).FirstOrDefault() ?? "None",
                x.OutputQuantity, x.IsActive, db.ManufacturingOrders.Count(o => o.TenantId == tenantId && o.BillOfMaterialId == x.Id),
                x.Lines.OrderBy(l => l.ComponentStockItemId).Select(l => new BomLineView(l.ComponentStockItemId,
                    db.StockItems.Where(s => s.TenantId == tenantId && s.Id == l.ComponentStockItemId).Select(s => s.Code + " · " + s.Name).FirstOrDefault() ?? "",
                    l.Quantity, l.ScrapPercent, l.StandardUnitCostBase)).ToList(), Convert.ToBase64String(x.RowVersion),
                x.Operations.OrderBy(o => o.Sequence).Select(o => new BomOperationView(o.Sequence, o.WorkCenterId,
                    db.ManufacturingWorkCenters.Where(w => w.TenantId == tenantId && w.Id == o.WorkCenterId).Select(w => w.Code + " · " + w.Name).FirstOrDefault() ?? "",
                    o.SetupMinutes, o.RunMinutesPerOutputUnit, o.MinimumWaitDaysAfterPrevious, o.SetupFamilyCode,
                    o.PlannedEnergyKwhPerOutput, o.PlannedEnergyCostPerKwhBase,
                    o.EligibleWorkCenters.Select(c => c.WorkCenterId).ToList())).ToList())).SingleOrDefaultAsync(ct);
    private static async Task<OrderView?> ReadOrderAsync(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct) =>
        await db.ManufacturingOrders.AsNoTracking().Where(x => x.TenantId == tenantId && x.Id == id).Select(OrderProjection(db, tenantId)).SingleOrDefaultAsync(ct);

    /// <summary>The one order projection of the list, the single read and the write responses (tenant-scoped lookups).</summary>
    private static Expression<Func<ManufacturingOrder, OrderView>> OrderProjection(TenantDbContext db, Guid tenantId) => x => new OrderView(x.Id, x.Code,
        x.BillOfMaterialId, db.BillOfMaterials.Where(b => b.TenantId == tenantId && b.Id == x.BillOfMaterialId).Select(b => b.Code + " · " + b.Name).FirstOrDefault() ?? "",
        x.WarehouseId, db.Warehouses.Where(w => w.TenantId == tenantId && w.Id == x.WarehouseId).Select(w => w.Code + " · " + w.Name).FirstOrDefault() ?? "",
        x.SourceSalesOrderId, x.SourceSalesOrderLineNumber,
        x.SourceSalesOrderId == null ? null : db.SalesOrders.Where(s => s.TenantId == tenantId && s.Id == x.SourceSalesOrderId).Select(s => s.Code).FirstOrDefault(),
        x.PlannedQuantity, x.ActualGoodQuantity, x.ScrapQuantity, x.ScrapReason, x.Status.ToString(), x.PlannedDate, x.CompletedAt, x.Lines.OrderBy(l => l.ComponentCodeSnapshot)
            .Select(l => new OrderLineView(l.ComponentStockItemId, l.ComponentCodeSnapshot, l.ComponentNameSnapshot,
                l.RequiredQuantity, l.StandardUnitCostBaseSnapshot, l.PlannedCostBase)).ToList(),
        x.Operations.OrderBy(o => o.Sequence).Select(o => new ManufacturingOrderOperationView(o.Id, o.Sequence, o.WorkCenterId,
            o.WorkCenterCodeSnapshot, o.WorkCenterNameSnapshot, o.SetupMinutes, o.RunMinutes, o.MinimumWaitDaysAfterPrevious,
            o.SetupFamilyCodeSnapshot, o.SequenceSetupMinutes, o.PlannedCostBase,
            o.ScheduledStartDate, o.ScheduledEndDate, o.ScheduledStartMinuteOfDay, o.ScheduledEndMinuteOfDay,
            o.LaborCostPerHourBase, o.OverheadCostPerHourBase, o.PlannedEnergyQuantityKwh,
            o.PlannedEnergyCostPerKwhBase, o.PlannedEnergyCostBase, o.Status.ToString(),
            o.ActualSetupMinutes, o.ActualRunMinutes, o.ActualEnergyQuantityKwh, o.ActualEnergyCostPerKwhBase, o.ActualEnergyCostBase, o.ActualCostBase,
            o.PerformedByEmployeeId, o.PerformedByEmployeeId == null ? null : db.EmployeeRecords.Where(e => e.TenantId == tenantId && e.Id == o.PerformedByEmployeeId).Select(e => e.FullName).FirstOrDefault(), o.StartedAt, o.CompletedAt,
            db.ManufacturingCapacityAllocations.Where(a => a.TenantId == tenantId && a.ManufacturingOrderOperationId == o.Id)
                .OrderBy(a => a.ScheduledDate).Select(a => new CapacityDayView(a.ScheduledDate, a.AllocatedMinutes, a.StartMinuteOfDay, a.EndMinuteOfDay, a.StartSecondOfDay ?? a.StartMinuteOfDay * 60, a.EndSecondOfDay ?? a.EndMinuteOfDay * 60)).ToList(), o.ScheduledStartSecondOfDay ?? o.ScheduledStartMinuteOfDay * 60, o.ScheduledEndSecondOfDay ?? o.ScheduledEndMinuteOfDay * 60)).ToList(),
        Convert.ToBase64String(x.RowVersion),
        // The product of the order's recipe (current card), so a page needs no recipe lookup.
        db.BillOfMaterials.Where(b => b.TenantId == tenantId && b.Id == x.BillOfMaterialId).Select(b => (Guid?)b.ProductStockItemId).FirstOrDefault(),
        db.StockItems.Where(si => si.TenantId == tenantId && db.BillOfMaterials.Any(b => b.TenantId == tenantId && b.Id == x.BillOfMaterialId && b.ProductStockItemId == si.Id))
            .Select(si => si.Code).FirstOrDefault(),
        db.StockItems.Where(si => si.TenantId == tenantId && db.BillOfMaterials.Any(b => b.TenantId == tenantId && b.Id == x.BillOfMaterialId && b.ProductStockItemId == si.Id))
            .Select(si => si.Name).FirstOrDefault(),
        db.StockItems.Where(si => si.TenantId == tenantId && db.BillOfMaterials.Any(b => b.TenantId == tenantId && b.Id == x.BillOfMaterialId && b.ProductStockItemId == si.Id))
            .Select(si => si.TrackingMode.ToString()).FirstOrDefault());
    private static async Task<IDbContextTransaction?> BeginMutationAsync(TenantDbContext db, CancellationToken ct) => db.Database.IsRelational()
        ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
    private static Task<ManufacturingOrder?> LockOrderAsync(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct) => db.Database.IsSqlServer()
        ? db.ManufacturingOrders.FromSqlInterpolated($"SELECT * FROM [dbo].[ManufacturingOrders] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(ct)
        : db.ManufacturingOrders.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
    private static Task<MrpPlanSnapshot?> LockMrpPlanSnapshotAsync(TenantDbContext db, Guid tenantId, Guid id, CancellationToken ct) => db.Database.IsSqlServer()
        ? db.MrpPlanSnapshots.FromSqlInterpolated($"SELECT * FROM [dbo].[MrpPlanSnapshots] WITH (UPDLOCK, HOLDLOCK) WHERE [TenantId] = {tenantId} AND [Id] = {id}").SingleOrDefaultAsync(ct)
        : db.MrpPlanSnapshots.SingleOrDefaultAsync(x => x.TenantId == tenantId && x.Id == id, ct);
    private static async Task<decimal?> WeightedCostAsync(TenantDbContext db, Guid tenantId, Guid stockItemId, DateOnly asOfDate, CancellationToken ct)
    {
        var totals = await db.InventoryTransactions.AsNoTracking().Where(x => x.TenantId == tenantId && x.StockItemId == stockItemId && x.EntryDate <= asOfDate)
            .GroupBy(_ => 1).Select(g => new { Quantity = g.Sum(x => x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity),
                Unvalued = g.Sum(x => (decimal?)(x.UnitCostBase == null ? (x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) : 0m)) ?? 0m,
                Value = g.Sum(x => (decimal?)(x.UnitCostBase == null ? 0m : (x.Direction == InventoryDirection.Receipt ? x.Quantity : -x.Quantity) * x.UnitCostBase.Value)) ?? 0m }).SingleOrDefaultAsync(ct);
        if (totals is null || totals.Quantity <= 0m || totals.Unvalued > 0m) return null;
        var adjustments = await db.InventoryCostAdjustmentLines.AsNoTracking().Where(x => x.TenantId == tenantId && x.StockItemId == stockItemId && x.Adjustment.EntryDate <= asOfDate)
            .SumAsync(x => (decimal?)x.AmountBase, ct) ?? 0m;
        return decimal.Round((totals.Value + adjustments) / totals.Quantity, 8, MidpointRounding.AwayFromZero);
    }
    private static async Task<List<InventoryTrackingAllocationRequest>?> AllocateAvailableTrackingAsync(TenantDbContext db, Guid tenantId,
        Guid warehouseId, StockItem item, decimal quantity, DateOnly movementDate, CancellationToken ct, Guid? storageLocationId = null)
    {
        if (item.TrackingMode == InventoryTrackingMode.None) return [];
        var available = await (from trace in db.InventoryTransactionTraces.AsNoTracking()
            join movement in db.InventoryTransactions.AsNoTracking()
                on new { trace.TenantId, trace.InventoryTransactionId } equals new { movement.TenantId, InventoryTransactionId = movement.Id }
            where trace.TenantId == tenantId && movement.WarehouseId == warehouseId && (storageLocationId == null || movement.StorageLocationId == storageLocationId)
                && trace.StockItemId == item.Id
                && (trace.ExpiryDate == null || trace.ExpiryDate >= movementDate)
            group new { trace, movement } by new { trace.TrackingCode, trace.ExpiryDate } into grouped
            select new { grouped.Key.TrackingCode, grouped.Key.ExpiryDate,
                Quantity = grouped.Sum(x => x.movement.Direction == InventoryDirection.Receipt ? x.trace.Quantity : -x.trace.Quantity) })
            .Where(x => x.Quantity > 0m).OrderBy(x => x.ExpiryDate).ThenBy(x => x.TrackingCode).ToListAsync(ct);
        var result = new List<InventoryTrackingAllocationRequest>();
        var remaining = quantity;
        foreach (var row in available)
        {
            var take = item.TrackingMode == InventoryTrackingMode.Serial ? 1m : Math.Min(remaining, row.Quantity);
            if (take <= 0m) continue;
            if (item.TrackingMode == InventoryTrackingMode.Serial && (row.Quantity < 1m || row.ExpiryDate is not null)) return null;
            result.Add(new InventoryTrackingAllocationRequest(row.TrackingCode, take, row.ExpiryDate));
            remaining -= take;
            if (remaining <= 0m) break;
        }
        return remaining == 0m ? result : null;
    }
}

public sealed record WorkCenterWriteRequest(string? Code, string? Name, int CapacityMinutesPerDay, decimal LaborCostPerHourBase,
    decimal OverheadCostPerHourBase, int? WorkingDaysMask = null, int? ShiftStartMinuteOfDay = null, int? ShiftEndMinuteOfDay = null);
public sealed record WorkCenterUpdateRequest(string? Code, string? Name, int CapacityMinutesPerDay, decimal LaborCostPerHourBase, decimal OverheadCostPerHourBase);
public sealed record CapacityLoadView(DateOnly From, DateOnly To, IReadOnlyList<CapacityLoadWorkCenterView> WorkCenters, IReadOnlyList<CapacityLoadAllocationView> Allocations);
public sealed record ManufacturingOeeView(DateOnly From, DateOnly To, IReadOnlyList<OeeWorkCenterView> WorkCenters, OeeTotalsView Total, IReadOnlyList<OeeDailyView> Daily);
public sealed record OeeWorkCenterView(Guid Id, string Code, string Name, bool IsActive, int AvailableMinutes, decimal OperatingMinutes, decimal PlannedMinutes,
    decimal GoodQuantity, decimal ScrapQuantity, decimal? AvailabilityPercent, decimal? PerformancePercent, decimal? QualityPercent, decimal? OeePercent,
    int CompletedOperationCount, int OrderCount);
public sealed record OeeTotalsView(int AvailableMinutes, decimal OperatingMinutes, decimal PlannedMinutes, decimal GoodQuantity, decimal ScrapQuantity,
    decimal? AvailabilityPercent, decimal? PerformancePercent, decimal? QualityPercent, decimal? OeePercent, int CompletedOperationCount, int OrderCount);
public sealed record OeeDailyView(DateOnly Date, int AvailableMinutes, decimal OperatingMinutes, decimal PlannedMinutes, decimal? OeePercent, int CompletedOperationCount);
public sealed record CapacityLoadWorkCenterView(Guid Id, string Code, string Name, bool IsActive, IReadOnlyList<CapacityLoadDayView> Days);
public sealed record CapacityLoadDayView(DateOnly Date, int AvailableMinutes, decimal AllocatedMinutes, decimal? UtilizationPercent);
public sealed record CapacityLoadAllocationView(DateOnly Date, Guid WorkCenterId, decimal Minutes, int StartMinuteOfDay, int EndMinuteOfDay,
    Guid OrderId, string OrderCode, string ProductName, int OperationSequence, string OperationStatus);
public sealed record WorkCenterView(Guid Id, string Code, string Name, int CapacityMinutesPerDay, decimal LaborCostPerHourBase,
    decimal OverheadCostPerHourBase, bool IsActive, int WorkingDaysMask, int ShiftStartMinuteOfDay = 480, int ShiftEndMinuteOfDay = 960);
public sealed record WorkCenterAssistantSearchItem(string Code, string Name, int CapacityMinutesPerDay, bool IsActive,
    int WorkingDaysMask, int ShiftStartMinuteOfDay, int ShiftEndMinuteOfDay);
public sealed record WorkCenterCapacityOverrideWriteRequest(DateOnly WorkDate, int CapacityMinutes, string? Note = null);
public sealed record WorkCenterCapacityOverrideView(DateOnly WorkDate, int CapacityMinutes, string? Note);
public sealed record WorkCenterAnnualCapacityRuleWriteRequest(int Month, int Day, int CapacityMinutes, string? Note = null);
public sealed record WorkCenterAnnualCapacityRuleView(int Month, int Day, int CapacityMinutes, string? Note);
public sealed record WorkCenterShiftRotationDayWriteRequest(int DayIndex, int CapacityMinutes, int ShiftStartMinuteOfDay, int ShiftEndMinuteOfDay);
public sealed record WorkCenterShiftRotationDayView(int DayIndex, int CapacityMinutes, int ShiftStartMinuteOfDay, int ShiftEndMinuteOfDay);
public sealed record WorkCenterShiftRotationWriteRequest(DateOnly EffectiveFromDate, DateOnly? EffectiveToDate,
    IReadOnlyList<WorkCenterShiftRotationDayWriteRequest> Days, string? Note = null);
public sealed record WorkCenterShiftRotationView(DateOnly EffectiveFromDate, DateOnly? EffectiveToDate,
    string? Note, IReadOnlyList<WorkCenterShiftRotationDayView> Days);
public sealed record WorkCenterCalendarWriteRequest(int WorkingDaysMask, IReadOnlyList<WorkCenterCapacityOverrideWriteRequest>? CapacityOverrides = null,
    int? ShiftStartMinuteOfDay = null, int? ShiftEndMinuteOfDay = null,
    IReadOnlyList<WorkCenterAnnualCapacityRuleWriteRequest>? AnnualCapacityRules = null,
    IReadOnlyList<WorkCenterShiftRotationWriteRequest>? ShiftRotations = null);
public sealed record WorkCenterCalendarView(Guid WorkCenterId, int WorkingDaysMask, int ShiftStartMinuteOfDay, int ShiftEndMinuteOfDay,
    IReadOnlyList<WorkCenterCapacityOverrideView> CapacityOverrides,
    IReadOnlyList<WorkCenterAnnualCapacityRuleView> AnnualCapacityRules,
    IReadOnlyList<WorkCenterShiftRotationView> ShiftRotations);
public sealed record SetupTransitionRuleWriteRequest(string FromSetupFamilyCode, string ToSetupFamilyCode, decimal SetupMinutes = 0m, bool IsTransitionAllowed = true);
public sealed record SetupTransitionRulesWriteRequest(IReadOnlyList<SetupTransitionRuleWriteRequest>? Rules);
public sealed record SetupTransitionRuleView(string FromSetupFamilyCode, string ToSetupFamilyCode, decimal SetupMinutes, bool IsTransitionAllowed);
public sealed record SetupFamilyCreateRequest(string? Code, string? Name);
public sealed record SetupFamilyUpdateRequest(string? Name, byte[]? RowVersion);
public sealed record BomWriteRequest(string? Code, string? Name, Guid ProductStockItemId, decimal OutputQuantity, IReadOnlyList<BomLineWriteRequest> Lines,
    IReadOnlyList<BomOperationWriteRequest>? Operations = null);
public sealed record BomLineWriteRequest(Guid ComponentStockItemId, decimal Quantity, decimal ScrapPercent = 0m, decimal StandardUnitCostBase = 0m);
public sealed record BomOperationWriteRequest(int Sequence, Guid WorkCenterId, decimal SetupMinutes, decimal RunMinutesPerOutputUnit,
    int MinimumWaitDaysAfterPrevious = 0, IReadOnlyList<Guid>? EligibleWorkCenterIds = null, string? SetupFamilyCode = null,
    decimal PlannedEnergyKwhPerOutput = 0m, decimal PlannedEnergyCostPerKwhBase = 0m);
public sealed record BomView(Guid Id, string Code, string Name, Guid ProductStockItemId, string ProductName, string ProductTrackingMode, decimal OutputQuantity,
    bool IsActive, int OrderCount, IReadOnlyList<BomLineView> Lines, string RowVersion, IReadOnlyList<BomOperationView> Operations)
{
    // Computed outside the constructor, so only the operations that declare them (uretim.recete.*) list them as columns.
    public int LineCount => Lines.Count;
    public int OperationCount => Operations.Count;
}
public sealed record BomUpdateRequest(string? Code, string? Name, Guid ProductStockItemId, decimal OutputQuantity, IReadOnlyList<BomLineWriteRequest> Lines,
    string RowVersion, IReadOnlyList<BomOperationWriteRequest>? Operations = null);
public sealed record BomLineView(Guid ComponentStockItemId, string ComponentName, decimal Quantity, decimal ScrapPercent, decimal StandardUnitCostBase);
public sealed record BomOperationView(int Sequence, Guid WorkCenterId, string WorkCenterName, decimal SetupMinutes, decimal RunMinutesPerOutputUnit,
    int MinimumWaitDaysAfterPrevious, string SetupFamilyCode, decimal PlannedEnergyKwhPerOutput,
    decimal PlannedEnergyCostPerKwhBase, IReadOnlyList<Guid> EligibleWorkCenterIds);
public sealed record ManufacturingOrderWriteRequest(string? Code, Guid BillOfMaterialId, Guid WarehouseId, decimal PlannedQuantity, DateOnly PlannedDate,
    Guid? SourceSalesOrderId = null, int? SourceSalesOrderLineNumber = null, Guid? ProjectId = null);
public sealed record OrderView(Guid Id, string Code, Guid BillOfMaterialId, string BillOfMaterialName, Guid WarehouseId, string WarehouseName,
    Guid? SourceSalesOrderId, int? SourceSalesOrderLineNumber, string? SourceSalesOrderCode,
    decimal PlannedQuantity, decimal? ActualGoodQuantity, decimal? ScrapQuantity, string? ScrapReason,
    string Status, DateOnly PlannedDate, DateTimeOffset? CompletedAt, IReadOnlyList<OrderLineView> Lines,
    IReadOnlyList<ManufacturingOrderOperationView> Operations, string RowVersion,
    Guid? ProductStockItemId = null, string? ProductCode = null, string? ProductName = null, string? ProductTrackingMode = null)
{
    // Route counters and workflow flags, computed outside the constructor (the rules the legacy order list applies).
    public int OperationCount => Operations.Count;
    public int ScheduledOperationCount => Operations.Count(x => x.ScheduledStartDate != null);
    public int StartedOperationCount => Operations.Count(x => x.Status is "InProgress" or "Completed");
    public int CompletedOperationCount => Operations.Count(x => x.Status == "Completed");
    /// <summary>Kapasiteye çizelgele: planned, with an operation that has no capacity slot.</summary>
    public bool CanSchedule => Status == "Planned" && Operations.Any(x => x.ScheduledStartDate == null);
    /// <summary>Serbest bırak: planned and every operation (if any) scheduled.</summary>
    public bool CanRelease => Status == "Planned" && Operations.All(x => x.ScheduledStartDate != null);
    /// <summary>Üretimi tamamla: released and every operation completed.</summary>
    public bool CanComplete => Status == "Released" && Operations.All(x => x.Status == "Completed");
    public bool CanCancel => Status is "Planned" or "Released";
    public string ComponentCodes => string.Join(", ", Lines.Select(x => x.ComponentCode));
    public decimal PlannedMaterialCostBase => Lines.Sum(x => x.PlannedCostBase);
    public decimal PlannedOperationCostBase => Operations.Sum(x => x.PlannedCostBase);
    public decimal PlannedCostBase => PlannedMaterialCostBase + PlannedOperationCostBase;
    /// <summary>Actual cost of the operations that have one; null while none has.</summary>
    public decimal? ActualOperationCostBase => Operations.Any(x => x.ActualCostBase != null) ? Operations.Sum(x => x.ActualCostBase ?? 0m) : null;
    /// <summary>The legacy grid's route text: "rota yok", "n op · çizelgelenmedi/çizelgelendi", "n op" (cancelled), "x / n tamamlandı".</summary>
    public string RouteSummary => Operations.Count == 0 ? "rota yok"
        : Status == "Planned" ? $"{Operations.Count} op · {(CanSchedule ? "çizelgelenmedi" : "çizelgelendi")}"
        : Status == "Cancelled" ? $"{Operations.Count} op"
        : $"{CompletedOperationCount} / {Operations.Count} tamamlandı";
    /// <summary>Üretim türü / sipariş: "SO-1 · satır 2", or "Stoka üretim" without a source sales order.</summary>
    public string SourceText => SourceSalesOrderCode is null ? "Stoka üretim" : $"{SourceSalesOrderCode} · satır {SourceSalesOrderLineNumber}";
}
public sealed record ManufacturingOperatorView(Guid Id, string? Code, string FullName);
public sealed record OrderLineView(Guid ComponentStockItemId, string ComponentCode, string ComponentName, decimal RequiredQuantity, decimal StandardUnitCostBaseSnapshot, decimal PlannedCostBase);
public sealed record CapacityDayView(DateOnly Date, decimal Minutes, int StartMinuteOfDay, int EndMinuteOfDay, int StartSecondOfDay, int EndSecondOfDay);
public sealed record ManufacturingOrderOperationView(Guid Id, int Sequence, Guid WorkCenterId, string WorkCenterCode, string WorkCenterName,
    decimal SetupMinutes, decimal RunMinutes, int MinimumWaitDaysAfterPrevious, string SetupFamilyCode, decimal SequenceSetupMinutes,
    decimal PlannedCostBase, DateOnly? ScheduledStartDate, DateOnly? ScheduledEndDate, int? ScheduledStartMinuteOfDay, int? ScheduledEndMinuteOfDay,
    decimal LaborCostPerHourBase, decimal OverheadCostPerHourBase, decimal PlannedEnergyQuantityKwh,
    decimal PlannedEnergyCostPerKwhBase, decimal PlannedEnergyCostBase, string Status, decimal? ActualSetupMinutes, decimal? ActualRunMinutes,
    decimal? ActualEnergyQuantityKwh, decimal? ActualEnergyCostPerKwhBase, decimal? ActualEnergyCostBase,
    decimal? ActualCostBase, Guid? PerformedByEmployeeId, string? PerformedByEmployeeName,
    DateTimeOffset? StartedAt, DateTimeOffset? CompletedAt, IReadOnlyList<CapacityDayView> CapacityDays, int? ScheduledStartSecondOfDay, int? ScheduledEndSecondOfDay);
public sealed record ManufacturingCompleteRequest(IReadOnlyList<InventoryTrackingAllocationRequest>? FinishedGoodsTracking = null,
    Guid? ComponentStorageLocationId = null, Guid? FinishedGoodsStorageLocationId = null,
    decimal? ActualGoodQuantity = null, decimal ScrapQuantity = 0m, string? ScrapReason = null);
public sealed record ManufacturingOperationCompleteRequest(decimal ActualSetupMinutes, decimal ActualRunMinutes, Guid PerformedByEmployeeId,
    decimal ActualEnergyQuantityKwh = 0m, decimal ActualEnergyCostPerKwhBase = 0m);
public sealed record ManufacturingOperationQueueRow(Guid Id, Guid OrderId, string OrderCode, string OrderStatus, string ProductCode, string ProductName,
    decimal PlannedQuantity, int Sequence, Guid WorkCenterId, string WorkCenterCode, string WorkCenterName, string Status,
    DateOnly? ScheduledStartDate, int? ScheduledStartMinuteOfDay, DateOnly? ScheduledEndDate, int? ScheduledEndMinuteOfDay,
    decimal SetupMinutes, decimal RunMinutes, decimal? ActualSetupMinutes, decimal? ActualRunMinutes, DateTimeOffset? StartedAt,
    DateTimeOffset? CompletedAt, string? OperatorName, bool CanStart, bool CanComplete, string? StartBlockedReason);
public sealed record ManufacturingCompletionRow(Guid Id, string OrderCode, DateTimeOffset CompletedAt, string ProductCode, string ProductName,
    string WarehouseName, decimal PlannedQuantity, decimal ActualGoodQuantity, decimal ScrapQuantity, decimal ScrapRatePercent,
    string? ScrapReason, decimal? ActualTotalCostBase, decimal? UnitCostBase);
public sealed record MrpDemandRequest(Guid StockItemId, decimal Quantity, DateOnly? RequiredByDate = null);
public sealed record MrpPlanRequest(Guid WarehouseId, IReadOnlyList<MrpDemandRequest>? Demand = null, bool IncludeOpenSalesOrders = true, DateOnly? PlanDate = null);
public sealed record MrpPlanConvertLineRequest(int LineIndex, Guid? BillOfMaterialId = null);
public sealed record MrpPlanConvertRequest(bool Confirm, IReadOnlyList<MrpPlanConvertLineRequest>? Lines,
    IReadOnlyDictionary<string, string?>? PurchaseRequestCustomFields = null, Guid? PurchaseRequestProjectId = null);
public sealed record MrpConversionResult(int LineIndex, string ResourceType, Guid ResourceId, string Code);
public sealed record MrpPlanView(Guid WarehouseId, DateTimeOffset PlannedAt, bool IncludesOpenSalesOrders, string SupplyCaveat,
    IReadOnlyList<MrpLineView> Lines, Guid? PlanId = null, IReadOnlyList<int>? ConvertedLineIndexes = null);
public sealed record MrpPlanHistoryView(Guid Id, Guid WarehouseId, DateOnly PlanDate, bool IncludesOpenSalesOrders, DateTimeOffset CreatedAt, Guid CreatedByUserId);
public sealed record MrpSalesOrderSource(Guid SalesOrderId, int SalesOrderLineNumber, string SalesOrderCode);
public sealed record MrpLineView(Guid StockItemId, string StockCode, string StockName, string UnitCode, int Level, decimal GrossRequirement,
    decimal OnHand, decimal Reserved, decimal FromOnHand, decimal FromOpenPurchaseOrders, decimal FromOpenManufacturingOrders,
    decimal NetRequirement, string Recommendation, string? Issue, IReadOnlyList<string> Sources, DateOnly RequiredByDate, DateOnly RecommendedOrderDate,
    MrpSalesOrderSource? SourceSalesOrder = null);
