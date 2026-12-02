using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Platform.Infrastructure;

/// <summary>Installs the editable Turkey accounting profile for tenants that have not configured a profile yet.</summary>
public static class AccountingRuleProfileDefaults
{
    private const string DefaultParametersJson = "{\"defaultForDocuments\":true,\"vatRates\":[1,10,20]}";

    /// <summary>
    /// Creates one default profile only when the tenant has none. Existing profiles are left intact.
    /// The caller must provide a tenant id obtained from trusted tenant context.
    /// </summary>
    public static async Task<bool> EnsureTurkeyProfileAsync(TenantDbContext db, Guid tenantId,
        Guid? actorUserId = null, CancellationToken cancellationToken = default)
    {
        if (tenantId == Guid.Empty) throw new ArgumentException("Tenant id is required.", nameof(tenantId));
        if (db.ChangeTracker.HasChanges())
            throw new InvalidOperationException("The accounting profile default is saved on its own; save or discard other pending changes first.");

        if (await db.AccountingRuleProfiles.AsNoTracking().AnyAsync(x => x.TenantId == tenantId, cancellationToken))
            return false;

        var profile = new AccountingRuleProfile
        {
            TenantId = tenantId,
            ProfileCode = "TR-LOCAL",
            Name = "Türkiye · VUK/TFRS",
            JurisdictionCode = "TR",
            ReportingStandard = "VUK/TFRS",
            BaseCurrencyCode = "TRY",
            FiscalYearStartMonth = 1,
            EffectiveFrom = new DateOnly(DateTime.UtcNow.Year, 1, 1),
            ParametersJson = DefaultParametersJson,
            OfficialSourceUrl = "",
            IsActive = true,
            UpdatedAt = DateTimeOffset.UtcNow
        };
        var audit = new AuditEvent
        {
            TenantId = tenantId,
            UserId = actorUserId,
            Action = "finance.accounting-rule-profile.seeded",
            Resource = "TR-LOCAL:TR:VUK/TFRS"
        };
        db.AccountingRuleProfiles.Add(profile);
        db.AuditEvents.Add(audit);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException)
        {
            // Provisioning or a profile GET can race. Accept the losing insert only if a
            // profile now exists; otherwise preserve the original persistence failure.
            db.Entry(profile).State = EntityState.Detached;
            db.Entry(audit).State = EntityState.Detached;
            if (await db.AccountingRuleProfiles.AsNoTracking().AnyAsync(x => x.TenantId == tenantId, cancellationToken))
                return false;
            throw;
        }
    }
}
