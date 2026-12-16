using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Platform.Infrastructure;

internal static class AccountClosureModel
{
    internal static void Configure(ModelBuilder model)
    {
        model.Entity<AccountClosure>(e =>
        {
            e.HasKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.RequestId }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.SourceKind, x.SourceId });
            e.Property(x => x.CurrencyCode).HasMaxLength(3).IsUnicode(false);
            e.Property(x => x.SourceKind).HasMaxLength(24).IsUnicode(false);
            e.Property(x => x.Fingerprint).HasMaxLength(64).IsUnicode(false);
            e.HasOne<CustomerAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.CustomerId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.ToTable("AccountClosures", t => t.HasCheckConstraint("CK_AccountClosures_SourceKind",
                "[SourceKind] IN ('CustomerCollection', 'SupplierPayment', 'SupplierRefund', 'CustomerRefund')"));
        });
        model.Entity<AccountClosureLine>(e =>
        {
            e.HasKey(x => new { x.TenantId, x.ClosureId, x.DocumentId });
            e.HasIndex(x => new { x.TenantId, x.DocumentKind, x.DocumentId });
            e.Property(x => x.DocumentKind).HasMaxLength(24).IsUnicode(false);
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.HasOne(x => x.Closure).WithMany(x => x.Lines).HasForeignKey(x => new { x.TenantId, x.ClosureId }).OnDelete(DeleteBehavior.Restrict);
            e.ToTable("AccountClosureLines", t =>
            {
                t.HasCheckConstraint("CK_AccountClosureLines_DocumentKind", "[DocumentKind] IN ('SalesInvoice', 'PurchaseInvoice', 'SupplierReturn', 'SalesReturn')");
                t.HasCheckConstraint("CK_AccountClosureLines_Amount", "[Amount] > 0");
            });
        });
    }
}
