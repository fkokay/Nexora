using AIERP.Api;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class StandardChartDefaultMappings
{
    /// <summary>
    /// Tek Düzen hesap planı için varsayılan eşleştirmeler. Var olan eşleştirmeler değiştirilmez.
    /// Firmanın tercihine bağlı anahtarlar (tevkifat alacağı, mal kabul tahakkuku, stok karşı hesapları, çek/senet portföyü,
    /// vergi amortismanı vb.) bilerek listede yoktur.
    /// </summary>
    public static readonly (string Key, string Code)[] Defaults =
    [
        (LedgerMappingKeys.SalesReceivable, "120"),
        (LedgerMappingKeys.SalesRevenue, "600"),
        (LedgerMappingKeys.SalesCost, "621"),
        (LedgerMappingKeys.SalesTaxPayable, "391"),
        (LedgerMappingKeys.PurchasePayable, "320"),
        (LedgerMappingKeys.PurchaseCost, "770"),
        (LedgerMappingKeys.PurchaseTaxRecoverable, "191"),
        (LedgerMappingKeys.PurchaseWithholdingPayable, "360"),
        (LedgerMappingKeys.InventoryAsset, "153"),
        (LedgerMappingKeys.PayrollNetPayPayable, "335"),
        (LedgerMappingKeys.CustomerCardClearing, "108"),
        (LedgerMappingKeys.CustomerCheckClearing, "101"),
        (LedgerMappingKeys.SupplierCheckClearing, "103"),
        (LedgerMappingKeys.SupplierCardClearing, "309"),
        (LedgerMappingKeys.InstrumentReceivableOffset, "120"),
        (LedgerMappingKeys.InstrumentPayableOffset, "320"),
        (LedgerMappingKeys.FxReceivable, "120"),
        (LedgerMappingKeys.FxPayable, "320"),
        (LedgerMappingKeys.FxGain, "646"),
        (LedgerMappingKeys.FxLoss, "656"),
        (LedgerMappingKeys.CreditFacilityPrincipal, "300"),
        (LedgerMappingKeys.CreditFacilityInterestExpense, "780"),
        (LedgerMappingKeys.CreditFacilityFeeExpense, "780"),
        (LedgerMappingKeys.CreditFacilityAccruedInterest, "381"),
        (LedgerMappingKeys.FixedAssetCost, "255"),
        (LedgerMappingKeys.FixedAssetAccumulatedDepreciation, "257"),
        (LedgerMappingKeys.FixedAssetDepreciationExpense, "770"),
        (LedgerMappingKeys.FixedAssetDisposalGain, "679"),
        (LedgerMappingKeys.FixedAssetDisposalLoss, "689"),
    ];

    public static string CashOrBankCode(FinancialAccountType type) => type == FinancialAccountType.Cash ? "100" : "102";

    private static string FinancialAccountKey(Guid id) => LedgerMappingKeys.FinancialAccountPrefix + id.ToString("D");

    /// <summary>Sabit anahtarlar ile mevcut kasa/banka hesaplarının (Kasa → 100, Banka → 102) tüm adayları.</summary>
    private static async Task<List<(string Key, string Code)>> CandidatesAsync(TenantDbContext db, Guid tenantId)
    {
        var financialAccounts = await db.FinancialAccounts.Where(x => x.TenantId == tenantId && x.IsActive)
            .Select(x => new { x.Id, x.Type }).ToListAsync();
        return [.. Defaults, .. financialAccounts.Select(x => (FinancialAccountKey(x.Id), CashOrBankCode(x.Type))),
            .. await VatRuleCandidatesAsync(db, tenantId)];
    }

    /// <summary>Türkiye mevzuat profillerinin KDV kuralı: satış → 391, alış → 191.</summary>
    private static async Task<IEnumerable<(string Key, string Code)>> VatRuleCandidatesAsync(TenantDbContext db, Guid tenantId)
    {
        var profiles = await db.AccountingRuleProfiles.AsNoTracking().Where(x => x.TenantId == tenantId)
            .Select(x => new { x.ProfileCode, x.JurisdictionCode, x.IsActive }).ToListAsync();
        // Profili henüz oluşmamış firmaya sonradan varsayılan TR-LOCAL profili kurulur; anahtarı yalnız koda bağlıdır.
        string[] codes = profiles.Count == 0 ? ["TR-LOCAL"]
            : [.. profiles.Where(x => x.IsActive && x.JurisdictionCode == "TR").Select(x => x.ProfileCode)];
        return codes.SelectMany(code => new[]
        {
            (AccountingRuleProfileEndpoints.TaxRuleMappingKey(code, "Sales", "VAT"), "391"),
            (AccountingRuleProfileEndpoints.TaxRuleMappingKey(code, "Purchase", "VAT"), "191"),
        });
    }

    /// <summary>Plan uygulanırsa kurulacak eşleştirme sayısı (önizleme). Pasif hesaba eşleştirme kurulmaz.</summary>
    public static async Task<int> CountMissingAsync(TenantDbContext db, Guid tenantId)
    {
        var mapped = (await db.LedgerAccountMappings.Where(x => x.TenantId == tenantId).Select(x => x.MappingKey).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var inactive = await db.LedgerAccounts.Where(x => x.TenantId == tenantId && !x.IsActive).Select(x => x.Code).ToListAsync();
        return (await CandidatesAsync(db, tenantId)).Count(x => !mapped.Contains(x.Key) && !inactive.Contains(x.Code));
    }

    /// <summary>Eşleştirmesi olmayan anahtarlar için hesap varsa ekler; eklenen sayıyı döndürür. SaveChanges çağıranındır.</summary>
    public static async Task<int> AddMissingAsync(TenantDbContext db, Guid tenantId)
    {
        var mapped = (await db.LedgerAccountMappings.Where(x => x.TenantId == tenantId).Select(x => x.MappingKey).ToListAsync())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        var candidates = await CandidatesAsync(db, tenantId);
        var codes = candidates.Select(x => x.Code).Distinct().ToArray();
        // Aynı istekte henüz kaydedilmemiş (izlenen) hesaplar da sayılır.
        var accounts = (await db.LedgerAccounts.Where(x => x.TenantId == tenantId && x.IsActive && codes.Contains(x.Code))
                .Select(x => new { x.Id, x.Code }).ToListAsync())
            .Concat(db.LedgerAccounts.Local.Where(x => x.TenantId == tenantId && x.IsActive && codes.Contains(x.Code)).Select(x => new { x.Id, x.Code }))
            .DistinctBy(x => x.Id).ToList();
        var added = 0;
        foreach (var (key, code) in candidates)
        {
            if (mapped.Contains(key)) continue;
            var account = accounts.FirstOrDefault(x => x.Code == code);
            if (account is null) continue;
            db.LedgerAccountMappings.Add(new LedgerAccountMapping { TenantId = tenantId, MappingKey = key, AccountId = account.Id });
            added++;
        }
        return added;
    }

    /// <summary>Yeni kasa/banka hesabını, plan yüklüyse 100/102'ye eşler. SaveChanges çağıranındır.</summary>
    public static async Task AddForFinancialAccountAsync(TenantDbContext db, FinancialAccount financialAccount)
    {
        var code = CashOrBankCode(financialAccount.Type);
        var accountId = await db.LedgerAccounts.Where(x => x.TenantId == financialAccount.TenantId && x.IsActive && x.Code == code)
            .Select(x => (Guid?)x.Id).FirstOrDefaultAsync();
        if (accountId is null) return;
        db.LedgerAccountMappings.Add(new LedgerAccountMapping { TenantId = financialAccount.TenantId,
            MappingKey = FinancialAccountKey(financialAccount.Id), AccountId = accountId.Value });
    }
}
