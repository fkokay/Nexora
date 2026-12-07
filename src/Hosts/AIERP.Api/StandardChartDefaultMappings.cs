using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

internal static class StandardChartDefaultMappings
{
    /// <summary>Tek Düzen hesap planı için açık ve tartışmasız varsayılan eşleştirmeler. Var olan eşleştirmeler değiştirilmez.</summary>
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
    ];

    /// <summary>Plan uygulanırsa kurulacak eşleştirme sayısı (önizleme). Pasif hesaba eşleştirme kurulmaz.</summary>
    public static async Task<int> CountMissingAsync(TenantDbContext db, Guid tenantId)
    {
        var mapped = await db.LedgerAccountMappings.Where(x => x.TenantId == tenantId).Select(x => x.MappingKey).ToListAsync();
        var inactive = await db.LedgerAccounts.Where(x => x.TenantId == tenantId && !x.IsActive).Select(x => x.Code).ToListAsync();
        return Defaults.Count(x => !mapped.Contains(x.Key) && !inactive.Contains(x.Code));
    }

    /// <summary>Eşleştirmesi olmayan anahtarlar için hesap varsa ekler; eklenen sayıyı döndürür. SaveChanges çağıranındır.</summary>
    public static async Task<int> AddMissingAsync(TenantDbContext db, Guid tenantId)
    {
        var mapped = (await db.LedgerAccountMappings.Where(x => x.TenantId == tenantId).Select(x => x.MappingKey).ToListAsync())
            .ToHashSet(StringComparer.Ordinal);
        var codes = Defaults.Select(x => x.Code).Distinct().ToArray();
        // Aynı istekte henüz kaydedilmemiş (izlenen) hesaplar da sayılır.
        var accounts = (await db.LedgerAccounts.Where(x => x.TenantId == tenantId && x.IsActive && codes.Contains(x.Code))
                .Select(x => new { x.Id, x.Code }).ToListAsync())
            .Concat(db.LedgerAccounts.Local.Where(x => x.TenantId == tenantId && x.IsActive && codes.Contains(x.Code)).Select(x => new { x.Id, x.Code }))
            .DistinctBy(x => x.Id).ToList();
        var added = 0;
        foreach (var (key, code) in Defaults)
        {
            if (mapped.Contains(key)) continue;
            var account = accounts.FirstOrDefault(x => x.Code == code);
            if (account is null) continue;
            db.LedgerAccountMappings.Add(new LedgerAccountMapping { TenantId = tenantId, MappingKey = key, AccountId = account.Id });
            added++;
        }
        return added;
    }
}
