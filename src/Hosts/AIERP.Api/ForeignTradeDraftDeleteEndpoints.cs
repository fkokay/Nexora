using System.Data;
using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

internal static partial class ForeignTradeEndpoints
{
    private const string DraftDeletePermission = "erp.foreign-trade.delete";
    private const string CasesPath = "/api/foreign-trade/cases";
    private const string CaseDeletePattern = CasesPath + "/{id:guid}";
    private const string BulkDeletePath = CasesPath + "/bulk-delete";

    private static void MapForeignTradeDraftDeleteEndpoints(this RouteGroupBuilder group)
    {
        group.MapDelete("/cases/{id:guid}", (Guid id, ClaimsPrincipal user, TenantDbContext db,
            IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
            DeleteDraftCases([id], false, user, db, authorizer, ct));

        group.MapPost("/cases/bulk-delete", (ForeignTradeDraftDeleteRequest request, ClaimsPrincipal user, TenantDbContext db,
            IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
            DeleteDraftCases(request.Files?.Select(file => file?.Id ?? Guid.Empty).ToArray() ?? [], true, user, db, authorizer, ct));
    }

    private static async Task<IResult> DeleteDraftCases(Guid[] ids, bool bulk, ClaimsPrincipal user, TenantDbContext db,
        IPlatformPermissionAuthorizer authorizer, CancellationToken ct)
    {
        if (!TryTenant(user, out var tenantId) || UserId(user) is not { } userId || user.FindFirstValue("role") is not { } role)
            return Results.Forbid();

        var permissions = new List<ResolvedPlatformPermission>();
        // The bulk mutation needs the collection permission and must not bypass a policy denying deletion of a particular case.
        if (bulk)
        {
            if (!PlatformPermissionCatalog.TryResolve(BulkDeletePath, "POST", BulkDeletePath,
                    new Dictionary<string, string?>(), tenantId, userId, role, out var permission)
                || permission?.Permission.Code != DraftDeletePermission)
                return Results.Forbid();
            permissions.Add(permission);
        }
        if (ids.Length is < 1 or > 100 || ids.Contains(Guid.Empty) || ids.Distinct().Count() != ids.Length)
            return Results.BadRequest(new { error = "Silmek için 1 ile 100 arasında farklı dosya seçin." });
        foreach (var id in ids)
        {
            if (!PlatformPermissionCatalog.TryResolve($"{CasesPath}/{id:D}", "DELETE", CaseDeletePattern,
                    new Dictionary<string, string?> { ["id"] = id.ToString("D") }, tenantId, userId, role, out var permission)
                || permission?.Permission.Code != DraftDeletePermission)
                return Results.Forbid();
            permissions.Add(permission);
        }
        if ((await authorizer.IsAllowedManyAsync(tenantId, userId, role, permissions, ct)).Any(allowed => !allowed))
            return Results.Forbid();

        try
        {
            // Hold the case rows and dependency ranges until the delete and audit commit. A concurrent transition,
            // link or cost insertion must win first (and block deletion) or fail against the deleted case.
            await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
            var targets = db.Set<ForeignTradeCase>().Where(file => file.TenantId == tenantId && ids.Contains(file.Id));
            var cases = await targets.OrderBy(file => file.Id).ToListAsync(ct);
            if (cases.Count != ids.Length)
                return Results.NotFound(new { error = "Seçilen dosyalardan en az biri bu firmada bulunamadı. Hiçbir dosya silinmedi." });

            var costs = await db.ForeignTradeCostLines.Where(line => line.TenantId == tenantId && ids.Contains(line.ForeignTradeCaseId))
                .Select(line => line.ForeignTradeCaseId).Distinct().ToListAsync(ct);
            var distributions = await db.ForeignTradeCostDistributions.Where(item => item.TenantId == tenantId && ids.Contains(item.ForeignTradeCaseId))
                .Select(item => item.ForeignTradeCaseId).Distinct().ToListAsync(ct);
            var withCosts = costs.Concat(distributions).ToHashSet();
            var blocked = cases.Where(file => file.Status != ForeignTradeStatus.Draft || file.PurchaseReceiptId != null
                || file.SalesDeliveryId != null || file.InventoryDocumentLinkedAt != null
                || file.ActualShipDate != null || file.ActualArrivalDate != null || withCosts.Contains(file.Id))
                .Select(file => file.ReferenceCode).ToArray();
            if (blocked.Length > 0)
                return Results.Conflict(new { error = $"Hiçbir dosya silinmedi. Yalnızca stok, sevkiyat veya masraf bağlantısı olmayan taslak dosyalar silinebilir: {string.Join(", ", blocked)}." });

            // The purchase/sales order is an upstream reference, not a dependent of the dossier. Delete only the dossier.
            if (transaction is null)
            {
                // The test provider has no relational transactions or ExecuteDelete.
                db.Set<ForeignTradeCase>().RemoveRange(cases);
            }
            else
            {
                // Encode eligibility in the SQL mutation as well as keeping the checks in a serializable transaction.
                var deleted = await targets.Where(file => file.Status == ForeignTradeStatus.Draft
                    && file.PurchaseReceiptId == null && file.SalesDeliveryId == null && file.InventoryDocumentLinkedAt == null
                    && file.ActualShipDate == null && file.ActualArrivalDate == null
                    && !db.ForeignTradeCostLines.Any(line => line.TenantId == tenantId && line.ForeignTradeCaseId == file.Id)
                    && !db.ForeignTradeCostDistributions.Any(item => item.TenantId == tenantId && item.ForeignTradeCaseId == file.Id))
                    .ExecuteDeleteAsync(ct);
                if (deleted != ids.Length) return DeleteConflict(); // The transaction disposes without committing any partial delete.
            }
            db.AuditEvents.AddRange(cases.Select(file => new AuditEvent
            {
                TenantId = tenantId, UserId = userId, Action = "foreign-trade.case.deleted",
                Resource = $"{file.Direction}:{file.ReferenceCode}:{file.Id:D}"
            }));
            await db.SaveChangesAsync(ct);
            if (transaction is not null) await transaction.CommitAsync(ct);
            return Results.Ok(new { affectedRows = cases.Count });
        }
        catch (DbUpdateConcurrencyException)
        {
            return DeleteConflict();
        }
        catch (DbUpdateException error) when (error.InnerException is SqlException { Number: 547 or 1205 or 1222 or 3960 })
        {
            return DeleteConflict();
        }
        catch (SqlException error) when (error.Number is 547 or 1205 or 1222 or 3960)
        {
            return DeleteConflict();
        }

        static IResult DeleteConflict() =>
            Results.Conflict(new { error = "Dosya bilgileri veya bağlantıları değişti. Hiçbir dosya silinmedi. Listeyi yenileyip tekrar deneyin." });
    }
}

public sealed record ForeignTradeDraftDeleteRequest(IReadOnlyList<ForeignTradeDraftDeleteItem?>? Files);
public sealed record ForeignTradeDraftDeleteItem(Guid Id);
