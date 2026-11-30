using System.Security.Claims;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

public static class CustomerOpenInvoiceEndpoints
{
    public static RouteGroupBuilder MapCustomerOpenInvoiceEndpoint(this RouteGroupBuilder customers)
    {
        customers.MapGet("/{id:guid}/open-invoices", async (Guid id, DateOnly? asOfDate, bool? overdueOnly, ClaimsPrincipal principal,
            TenantDbContext db, CancellationToken cancellationToken) =>
        {
            if (!Guid.TryParse(principal.FindFirstValue("tenant_id"), out var tenantId)) return Results.Forbid();
            if (!await db.CustomerAccounts.AsNoTracking().AnyAsync(x => x.TenantId == tenantId && x.Id == id, cancellationToken))
                return Results.NotFound();

            var asOf = asOfDate ?? DateOnly.FromDateTime(DateTime.UtcNow);
            var invoices = await db.SalesInvoices.AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.CustomerId == id && x.Status == SalesInvoiceStatus.Posted)
                .Select(x => new SalesInvoiceReceivableCalculator.Source(x.Id, x.Code, x.Customer.Name, x.InvoiceDate,
                    x.CurrencyCode, x.GrandTotal, x.Customer.PaymentTermDays)).ToListAsync(cancellationToken);
            var ids = invoices.Select(x => x.Id).ToArray();
            var collected = await db.CustomerCollectionAllocations.AsNoTracking()
                .Where(x => x.TenantId == tenantId && ids.Contains(x.SalesInvoiceId) && x.CustomerCollection.Status == CustomerCollectionStatus.Posted)
                .GroupBy(x => x.SalesInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(x => x.Amount) })
                .ToDictionaryAsync(x => x.Id, x => x.Amount, cancellationToken);
            var returned = await db.SalesReturns.AsNoTracking()
                .Where(x => x.TenantId == tenantId && ids.Contains(x.SalesInvoiceId) && x.Status == SalesReturnStatus.Posted)
                .GroupBy(x => x.SalesInvoiceId).Select(g => new { Id = g.Key, Amount = g.Sum(x => x.GrandTotal) })
                .ToDictionaryAsync(x => x.Id, x => x.Amount, cancellationToken);
            var rows = invoices.Select(x => SalesInvoiceReceivableCalculator.Calculate(x, collected.GetValueOrDefault(x.Id),
                    returned.GetValueOrDefault(x.Id), asOf))
                .Where(x => x.Remaining > 0 && (overdueOnly != true || x.IsOverdue))
                .OrderByDescending(x => x.DaysOverdue).ThenBy(x => x.DueDate).ThenBy(x => x.DocumentCode).ToList();
            return Results.Ok(rows);
        });
        return customers;
    }
}
