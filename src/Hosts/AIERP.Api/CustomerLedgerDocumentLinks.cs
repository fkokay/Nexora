using System.Security.Claims;
using AIERP.Platform.Application;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Api;

/// <summary>Authorizes the same document read reached by the statement's Belgeye git action.</summary>
internal static class CustomerLedgerDocumentLinks
{
    internal static async Task<HashSet<(string Type, Guid Id)>> AllowedAsync(
        IEnumerable<CustomerStatementSources.Source> sources, TenantDbContext db, IPlatformPermissionAuthorizer authorizer,
        ClaimsPrincipal principal, Guid tenantId, CancellationToken ct)
    {
        if (!Guid.TryParse(principal.FindFirstValue("sub"), out var userId)
            || principal.FindFirstValue("role") is not { Length: > 0 } role) return [];

        // Allocated collections/payments open their invoices; standalone supplier payments open their own document.
        var candidates = sources.Where(x => x.OpenId.HasValue)
            .Select(x => (Type: x.Type, Id: x.OpenId!.Value)).Distinct().ToList();
        var checks = new List<((string Type, Guid Id) Key, ResolvedPlatformPermission Permission)>();
        var admin = string.Equals(role, "TenantAdmin", StringComparison.Ordinal);
        void Check((string Type, Guid Id) key, string prefix, string? status = null, Guid? customerId = null, Guid? supplierId = null)
        {
            var id = key.Id.ToString("D");
            if (!PlatformPermissionCatalog.TryResolve(prefix + "/" + id, "GET", prefix + "/{id:guid}",
                new Dictionary<string, string?> { ["id"] = id }, tenantId, userId, role, out var permission) || permission is null)
                return;
            var attributes = new Dictionary<string, string>(permission.Attributes, StringComparer.OrdinalIgnoreCase);
            if (!admin)
            {
                if (status is not null) attributes["resource.status"] = status;
                if (customerId.HasValue) attributes["resource.customerId"] = customerId.Value.ToString("D");
                if (supplierId.HasValue) attributes["resource.supplierId"] = supplierId.Value.ToString("D");
            }
            checks.Add((key, permission with { Attributes = attributes }));
        }

        var sales = candidates.Where(x => x.Type is "SalesInvoice" or "CustomerCollection").ToArray();
        if (sales.Length > 0)
        {
            var ids = sales.Select(x => x.Id).Distinct().ToArray();
            var invoices = await db.SalesInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.Id))
                .Select(x => new { x.Id, x.Status, x.CustomerId }).ToDictionaryAsync(x => x.Id, ct);
            foreach (var key in sales)
                if (invoices.TryGetValue(key.Id, out var entry))
                    Check(key, "/api/sales/invoices", entry.Status.ToString(), customerId: entry.CustomerId);
        }
        var purchase = candidates.Where(x => x.Type is "PurchaseInvoice" or "SupplierPayment").ToArray();
        if (purchase.Length > 0)
        {
            var ids = purchase.Select(x => x.Id).Distinct().ToArray();
            var invoices = await db.PurchaseInvoices.AsNoTracking().Where(x => x.TenantId == tenantId && ids.Contains(x.Id))
                .Select(x => new { x.Id, x.Status, x.SupplierId }).ToDictionaryAsync(x => x.Id, ct);
            foreach (var key in purchase)
                if (invoices.TryGetValue(key.Id, out var entry))
                    Check(key, "/api/purchasing/invoices", entry.Status.ToString(), supplierId: entry.SupplierId);
        }
        var standalone = candidates.Where(x => x.Type == "StandaloneSupplierPayment").Select(x => x.Id).ToArray();
        if (standalone.Length > 0)
        {
            var payments = await db.SupplierPayments.AsNoTracking().Where(x => x.TenantId == tenantId && standalone.Contains(x.Id)
                && x.PurchaseInvoiceId == null && !x.IsCounterpartyRefund)
                .Select(x => new { x.Id, x.Status, x.SupplierId }).ToListAsync(ct);
            foreach (var entry in payments)
                Check(("StandaloneSupplierPayment", entry.Id), "/api/purchasing/payments", entry.Status.ToString(), supplierId: entry.SupplierId);
        }
        var drafts = candidates.Where(x => x.Type == "PurchaseInvoiceDraft").Select(x => x.Id).ToArray();
        if (drafts.Length > 0)
        {
            var records = await db.PurchaseInvoiceDrafts.AsNoTracking().Where(x => x.TenantId == tenantId && drafts.Contains(x.Id))
                .Select(x => new { x.Id, x.Status, x.SupplierId }).ToListAsync(ct);
            foreach (var entry in records)
                Check(("PurchaseInvoiceDraft", entry.Id), "/api/purchasing/standalone-invoices", entry.Status.ToString(), supplierId: entry.SupplierId);
        }
        foreach (var key in candidates)
            if (key.Type == "SalesReturn") Check(key, "/api/sales/returns");
            else if (key.Type == "SupplierReturn") Check(key, "/api/purchasing/returns");

        if (checks.Count == 0) return [];
        var allowed = await authorizer.IsAllowedManyAsync(tenantId, userId, role, checks.Select(x => x.Permission).ToList(), ct);
        return checks.Where((_, i) => allowed[i]).Select(x => x.Key).ToHashSet();
    }
}
