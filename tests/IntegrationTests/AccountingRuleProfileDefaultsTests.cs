using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AIERP.Api.IntegrationTests;

public sealed class AccountingRuleProfileDefaultsTests
{
    [Fact]
    public async Task EnsureTurkeyProfileCreatesEditableDefaultsAndAuditsWithoutChangingTenantCurrencyOrCreatingAccounts()
    {
        var tenantId = Guid.NewGuid();
        var actorId = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<TenantDbContext>()
            .UseInMemoryDatabase($"accounting-profile-default-{Guid.NewGuid():N}").Options;
        await using var db = new TenantDbContext(options);
        db.Tenants.Add(new Tenant { Id = tenantId, Name = "Mevcut firma", Slug = "mevcut-firma", BaseCurrencyCode = "USD" });
        await db.SaveChangesAsync();

        var inserted = await AccountingRuleProfileDefaults.EnsureTurkeyProfileAsync(db, tenantId, actorId);

        var profile = await db.AccountingRuleProfiles.SingleAsync(x => x.TenantId == tenantId);
        Assert.True(inserted);
        Assert.Equal("TR-LOCAL", profile.ProfileCode);
        Assert.Equal("Türkiye · VUK/TFRS", profile.Name);
        Assert.Equal("TR", profile.JurisdictionCode);
        Assert.Equal("VUK/TFRS", profile.ReportingStandard);
        Assert.Equal("TRY", profile.BaseCurrencyCode);
        Assert.Equal(new DateOnly(DateTime.UtcNow.Year, 1, 1), profile.EffectiveFrom);
        using var parameters = System.Text.Json.JsonDocument.Parse(profile.ParametersJson);
        Assert.True(parameters.RootElement.GetProperty("defaultForDocuments").GetBoolean());
        Assert.Equal(new[] { 1, 10, 20 }, parameters.RootElement.GetProperty("vatRates").EnumerateArray().Select(x => x.GetInt32()));
        Assert.Equal("USD", (await db.Tenants.SingleAsync(x => x.Id == tenantId)).BaseCurrencyCode);
        Assert.Empty(await db.LedgerAccounts.Where(x => x.TenantId == tenantId).ToListAsync());
        var audit = await db.AuditEvents.SingleAsync(x => x.TenantId == tenantId);
        Assert.Equal(actorId, audit.UserId);
        Assert.Equal("finance.accounting-rule-profile.seeded", audit.Action);
    }

    [Fact]
    public async Task EnsureTurkeyProfileLeavesAnyExistingProfileUntouchedAndWritesNoAdditionalAudit()
    {
        var tenantId = Guid.NewGuid();
        var options = new DbContextOptionsBuilder<TenantDbContext>()
            .UseInMemoryDatabase($"accounting-profile-existing-{Guid.NewGuid():N}").Options;
        await using var db = new TenantDbContext(options);
        var existing = new AccountingRuleProfile
        {
            TenantId = tenantId,
            ProfileCode = "CUSTOM",
            Name = "Firma profili",
            JurisdictionCode = "DE",
            ReportingStandard = "IFRS",
            BaseCurrencyCode = "EUR",
            ParametersJson = "{\"custom\":true}",
            IsActive = false
        };
        db.AccountingRuleProfiles.Add(existing);
        await db.SaveChangesAsync();

        var inserted = await AccountingRuleProfileDefaults.EnsureTurkeyProfileAsync(db, tenantId);

        Assert.False(inserted);
        var profile = await db.AccountingRuleProfiles.SingleAsync(x => x.TenantId == tenantId);
        Assert.Equal("CUSTOM", profile.ProfileCode);
        Assert.Equal("Firma profili", profile.Name);
        Assert.Equal("DE", profile.JurisdictionCode);
        Assert.Equal("IFRS", profile.ReportingStandard);
        Assert.Equal("EUR", profile.BaseCurrencyCode);
        Assert.Equal("{\"custom\":true}", profile.ParametersJson);
        Assert.False(profile.IsActive);
        Assert.DoesNotContain(await db.AuditEvents.ToListAsync(), x => x.Action == "finance.accounting-rule-profile.seeded");
    }
}
