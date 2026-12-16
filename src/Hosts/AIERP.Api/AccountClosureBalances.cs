using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class AccountClosureBalances
{
    internal const string Receipt = "CustomerCollection";
    internal const string Payment = "SupplierPayment";
    internal const string Sale = "SalesInvoice";
    internal const string Purchase = "PurchaseInvoice";
    internal const string SupplierRefund = "SupplierRefund";
    internal const string CustomerRefund = "CustomerRefund";
    internal const string SupplierReturn = "SupplierReturn";
    internal const string SalesReturn = "SalesReturn";

    internal sealed class PurchaseSettlement
    {
        public Guid PurchaseInvoiceId { get; init; }
        public Guid SupplierId { get; init; }
        public decimal Amount { get; init; }
        public DateOnly SettlementDate { get; init; }
    }

    internal sealed class SalesSettlement
    {
        public Guid SalesInvoiceId { get; init; }
        public Guid CustomerId { get; init; }
        public Guid CollectionId { get; init; }
        public decimal Amount { get; init; }
        public DateOnly SettlementDate { get; init; }
    }

    /// <summary>A payment is counted once; standalone rows contribute only allocated amounts as of the closing date.</summary>
    internal static IQueryable<PurchaseSettlement> PurchaseSettlements(TenantDbContext db, Guid tenantId, DateOnly? asOf = null)
    {
        var sources = db.SupplierPayments.AsNoTracking().Where(p => p.TenantId == tenantId);
        var direct = sources.Where(p => p.Status == SupplierPaymentStatus.Posted && p.PurchaseInvoiceId != null)
            .Select(p => new { Invoice = p.PurchaseInvoiceId!.Value, p.SupplierId, p.Amount, Date = p.PaymentDate });
        var applied = from line in db.Set<AccountClosureLine>().AsNoTracking()
                join payment in sources on new { line.TenantId, Id = line.Closure.SourceId } equals new { payment.TenantId, payment.Id }
                where line.TenantId == tenantId && (line.Closure.VoidedDate == null || asOf != null && line.Closure.VoidedDate > asOf) && line.DocumentKind == Purchase && line.Closure.SourceKind == Payment
                    && (payment.Status == SupplierPaymentStatus.Posted || asOf != null && line.Closure.VoidedDate > asOf)
                    && payment.PurchaseInvoiceId == null && !payment.IsCounterpartyRefund && payment.SupplierId == line.Closure.CustomerId && payment.CurrencyCode == line.Closure.CurrencyCode
                select new { Invoice = line.DocumentId, payment.SupplierId, line.Amount, Date = line.Closure.ClosingDate };
        return direct.Concat(applied).Select(x => new PurchaseSettlement
            { PurchaseInvoiceId = x.Invoice, SupplierId = x.SupplierId, Amount = x.Amount, SettlementDate = x.Date });
    }

    internal static IQueryable<SalesSettlement> SalesSettlements(TenantDbContext db, Guid tenantId, DateOnly? asOf = null)
    {
        var sources = db.CustomerCollections.AsNoTracking().Where(p => p.TenantId == tenantId);
        var direct = db.CustomerCollectionAllocations.AsNoTracking().Where(a => a.TenantId == tenantId
                && a.CustomerCollection.TenantId == tenantId && a.CustomerCollection.Status == CustomerCollectionStatus.Posted)
            .Select(a => new { Invoice = a.SalesInvoiceId, a.CustomerCollection.CustomerId, a.CustomerCollectionId, a.Amount, Date = a.CustomerCollection.CollectionDate });
        var applied = from line in db.Set<AccountClosureLine>().AsNoTracking()
                join collection in sources on new { line.TenantId, Id = line.Closure.SourceId } equals new { collection.TenantId, collection.Id }
                where line.TenantId == tenantId && (line.Closure.VoidedDate == null || asOf != null && line.Closure.VoidedDate > asOf) && line.DocumentKind == Sale && line.Closure.SourceKind == Receipt
                    && (collection.Status == CustomerCollectionStatus.Posted || asOf != null && line.Closure.VoidedDate > asOf)
                    && !collection.IsCounterpartyRefund && EF.Property<bool>(collection, "IsStandalone") && collection.CustomerId == line.Closure.CustomerId && collection.CurrencyCode == line.Closure.CurrencyCode
                select new { Invoice = line.DocumentId, collection.CustomerId, CustomerCollectionId = collection.Id, line.Amount, Date = line.Closure.ClosingDate };
        return direct.Concat(applied).Select(x => new SalesSettlement
            { SalesInvoiceId = x.Invoice, CustomerId = x.CustomerId, CollectionId = x.CustomerCollectionId, Amount = x.Amount, SettlementDate = x.Date });
    }
    internal static Task<bool> HasActiveSalesClosureAsync(TenantDbContext db, Guid tenantId, Guid invoiceId, CancellationToken ct)
        => db.Set<AccountClosureLine>().AnyAsync(line => line.TenantId == tenantId && line.Closure.VoidedDate == null && line.DocumentKind == Sale && line.DocumentId == invoiceId
            && line.Closure.SourceKind == Receipt && db.CustomerCollections.Any(source => source.TenantId == tenantId && source.Id == line.Closure.SourceId
                && source.Status == CustomerCollectionStatus.Posted), ct);

    internal static Task<bool> HasActivePurchaseClosureAsync(TenantDbContext db, Guid tenantId, Guid invoiceId, CancellationToken ct)
        => db.Set<AccountClosureLine>().AnyAsync(line => line.TenantId == tenantId && line.Closure.VoidedDate == null && line.DocumentKind == Purchase && line.DocumentId == invoiceId
            && line.Closure.SourceKind == Payment && db.SupplierPayments.Any(source => source.TenantId == tenantId && source.Id == line.Closure.SourceId
                && source.Status == SupplierPaymentStatus.Posted), ct);

    internal static Task<bool> HasClosureForDocumentAsync(TenantDbContext db, Guid tenantId, string kind, Guid documentId, CancellationToken ct = default)
        => db.Set<AccountClosureLine>().AnyAsync(x => x.TenantId == tenantId && x.Closure.VoidedDate == null
            && x.DocumentKind == kind && x.DocumentId == documentId, ct);

    internal static Task<bool> HasActiveRefundForInvoiceAsync(TenantDbContext db, Guid tenantId, bool sale, Guid invoiceId, CancellationToken ct)
    {
        var lines = db.Set<AccountClosureLine>().Where(x => x.TenantId == tenantId && x.Closure.VoidedDate == null);
        return sale
            ? lines.AnyAsync(x => x.DocumentKind == SalesReturn && db.SalesReturns.Any(r =>
                r.TenantId == tenantId && r.Id == x.DocumentId && r.SalesInvoiceId == invoiceId), ct)
            : lines.AnyAsync(x => x.DocumentKind == SupplierReturn && db.SupplierReturns.Any(r =>
                r.TenantId == tenantId && r.Id == x.DocumentId && r.PurchaseInvoiceId == invoiceId), ct);
    }
    internal static Task<bool> HasClosureForSourceAsync(TenantDbContext db, Guid tenantId, string kind, Guid sourceId, CancellationToken ct)
        => db.Set<AccountClosure>().AnyAsync(x => x.TenantId == tenantId && x.VoidedDate == null && x.SourceKind == kind && x.SourceId == sourceId, ct);
}
