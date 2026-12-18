using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

internal static class PurchaseReceiptListEndpoints
{
    internal static void MapPurchaseReceiptListEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/", async (ClaimsPrincipal principal, TenantDbContext db, string? q, Guid? supplierId, Guid? warehouseId,
            PurchaseReceiptStatus? status, DateOnly? dateFrom, DateOnly? dateTo, CancellationToken ct, int page = 1, int pageSize = 50) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            var search = q?.Trim();
            if (search is { Length: > 120 }) return Results.ValidationProblem(new Dictionary<string, string[]> { ["q"] = ["Arama en fazla 120 karakter olabilir."] });
            if (dateFrom > dateTo) return Results.ValidationProblem(new Dictionary<string, string[]> { ["dateTo"] = ["Bitiş tarihi, başlangıç tarihinden önce olamaz."] });
            if (status is { } requestedStatus && !Enum.IsDefined(requestedStatus))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["status"] = ["Mal kabul durumu geçersiz."] });
            page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 100);
            var query = PurchaseReceiptListFilters.Apply(db.PurchaseReceipts.AsNoTracking(), tenantId, search, supplierId, warehouseId, status, dateFrom, dateTo);
            var total = await query.CountAsync(ct);
            var rows = await query.OrderByDescending(x => x.ReceiptDate).ThenByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
                .Skip((int)Math.Min((long)(page - 1) * pageSize, int.MaxValue)).Take(pageSize)
                .Select(x => new PurchaseReceiptSummary(x.Id, x.Code, x.PurchaseOrderId, x.PurchaseOrder.Code, x.WarehouseId, x.Warehouse.Name,
                    x.ReceiptDate, x.Status, x.Lines.Count, x.CreatedAt, null, null, null, x.CurrencyCode ?? x.PurchaseOrder.CurrencyCode,
                    null, null, null, null, null, null, x.ProjectId, x.Project == null ? null : x.Project.Code, x.Project == null ? null : x.Project.Name))
                .ToListAsync(ct);
            var receiptPricing = await DeliveryPricingViews.PurchaseReceiptsAsync(db, tenantId, rows.Select(x => x.Id).ToList(), ct);
            rows = rows.Select(x => receiptPricing[x.Id] is var p ? x with { PricedNetTotal = p.PricedNetTotal, PricedVatTotal = p.PricedVatTotal,
                PricedGrandTotal = p.PricedGrandTotal, FreeLineCount = p.FreeLineCount, UnpricedLineCount = p.UnpricedLineCount, PricingState = p.PricingState } : x).ToList();
            return Results.Ok(new PurchaseReceiptPage(rows, page, pageSize, total));
        });
        // Historical suppliers are looked up via receipt-read, not via the invoice or customer directory.
        group.MapGet("/suppliers", async (ClaimsPrincipal principal, TenantDbContext db, string? q, Guid? includeId, CancellationToken ct,
            int page = 1, int pageSize = 20) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            var search = q?.Trim();
            if (search is { Length: > 120 }) return Results.ValidationProblem(new Dictionary<string, string[]> { ["q"] = ["Arama en fazla 120 karakter olabilir."] });
            page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 100);
            var suppliers = db.PurchaseReceipts.AsNoTracking().Where(x => x.TenantId == tenantId && x.PurchaseOrder.Supplier.TenantId == tenantId)
                .Select(x => new { Id = x.PurchaseOrder.SupplierId, x.PurchaseOrder.Supplier.Code, x.PurchaseOrder.Supplier.Name }).Distinct();
            if (includeId is { } exact) suppliers = suppliers.Where(x => x.Id == exact);
            if (!string.IsNullOrEmpty(search)) suppliers = suppliers.Where(x => x.Code.Contains(search) || x.Name.Contains(search));
            var totalCount = await suppliers.CountAsync(ct);
            var items = await suppliers.OrderBy(x => x.Code).ThenBy(x => x.Id)
                .Skip((int)Math.Min((long)(page - 1) * pageSize, int.MaxValue)).Take(pageSize).ToListAsync(ct);
            return Results.Ok(new { items, page, pageSize, totalCount });
        });
    }
}
