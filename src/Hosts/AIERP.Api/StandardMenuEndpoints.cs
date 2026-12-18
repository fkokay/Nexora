using System.Security.Claims;
using System.Text.Json;
using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.EntityFrameworkCore;

public static class StandardMenuEndpoints
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly StandardMenuDefinition[] Catalog =
    [
        new("inventory-stock-balance-report", "Depo Bazlı Stok Bakiyesi", "Stok & Depo"), new("inventory-stock-movement-report", "Stok Hareket Özeti", "Stok & Depo"),
        new("warehouse-location-report", "Raf ve Konum Bazında Stok", "Stok & Depo"), new("warehouse-transfer-report", "Depolar Arası Transfer Raporu", "Stok & Depo"),
        new("dashboard", "Genel Bakış", "Platform"),
        new("customers", "Cari Hesaplar", "Satış & cari"), new("customer-create", "Yeni Cari Kart", "Satış & cari"), new("customer-ledger", "Cari Hesap Hareketleri", "Satış & cari"), new("customer-balance-report", "Cari Bakiye Listesi", "Satış & cari"), new("customer-aging-report", "Vade Yaşlandırma", "Satış & cari"), new("customer-groups", "Cari Grupları", "Tanımlar"), new("customer-payment-terms", "Ödeme vadeleri", "Tanımlar"),
        new("finance-account-create", "Yeni Kasa Tanımla", "Satış & cari"),
        new("crm-opportunities", "CRM Fırsatları", "Satış & cari"), new("crm-opportunity-create", "Yeni fırsat", "Satış & cari"),
        new("inventory-stock", "Stok Kartları", "Stok & Depo"), new("inventory-services", "Hizmet Kartları", "Stok & Depo"), new("inventory-stock-create", "Yeni stok kartı", "Stok & Depo"), new("inventory-categories", "Kategoriler", "Stok & Depo"), new("inventory-units", "Ölçü birimleri", "Tanımlar"), new("inventory-vat-rates", "KDV oranları", "Tanımlar"), new("inventory-stock-movements", "Stok Hareketleri", "Stok & Depo"), new("inventory-cost", "Stok Değerleme", "Stok & Depo"), new("inventory-warehouses", "Depo Yönetimi", "Stok & Depo"), new("inventory-stock-count", "Stok Sayımı", "Stok & Depo"), new("inventory-transfers", "Depolar arası transferler", "Stok & Depo"), new("inventory-locations", "Raf ve Konumlar", "Stok & Depo"), new("inventory-tracking", "Lot / Seri İzleme", "Stok & Depo"),
        new("sales-quick-sale", "Hızlı Satış", "Satış"), new("sales-customer-requests", "Satış Talepleri", "Satış"), new("sales-quotes", "Satış Teklifleri", "Satış"), new("sales-orders", "Satış Siparişleri", "Satış"), new("sales-deliveries", "Satış İrsaliyeleri", "Satış"), new("sales-invoices", "Satış Faturaları", "Satış"), new("sales-returns", "Satış İadeleri", "Satış"), new("sales-distribution", "Dağıtım planı", "Satış"), new("sales-promotions", "Kampanyalar", "Satış"),
        new("sales-requests", "Satınalma Talepleri", "Satın Alma"), new("sales-purchase-quotes", "Satınalma Teklifleri", "Satın Alma"), new("sales-purchasing", "Satınalma Siparişleri", "Satın Alma"), new("sales-purchase-delivery-notes", "Satınalma İrsaliyeleri", "Satın Alma"), new("sales-purchase-receipts", "Mal kabulleri", "Satın Alma"), new("sales-purchase-invoices", "Satınalma Faturaları", "Satın Alma"), new("sales-purchase-returns", "Satınalma İadeleri", "Satın Alma"), new("sales-purchase-invoice-drafts", "Satınalma faturası taslakları", "Satın Alma"), new("commercial-contracts", "Ticari sözleşmeler", "Satın Alma"),
        new("finance-accounts", "Kasalar", "Finans"), new("finance-banks", "Bankalar", "Finans"), new("finance-statements", "Banka Ekstreleri", "Finans"), new("finance-cash-flow", "Nakit Akışı", "Finans"), new("finance-fx", "Kur & Değerleme", "Finans"), new("finance-ledger", "Genel Muhasebe", "Genel Muhasebe"), new("finance-ledger-chart", "Hesap Planı", "Genel Muhasebe"), new("finance-ledger-mappings", "Hesap Eşleştirmeleri", "Genel Muhasebe"), new("finance-trial-balance", "Mizan", "Finans"), new("finance-balance-sheet", "Bilanço", "Genel Muhasebe"), new("finance-journal-ledger", "Yevmiye Defterleri", "Genel Muhasebe"), new("finance-budget", "Bütçe Planlama", "Finans"), new("finance-cash-budget", "Doğrudan nakit bütçesi", "Finans"), new("finance-exposure", "Döviz Pozisyonu", "Finans"), new("finance-maturities", "Vade Takibi", "Finans"), new("finance-instruments", "Çek ve Senet", "Finans"), new("finance-credit-facilities", "Krediler & Finansman", "Finans"), new("finance-credit-facility-create", "Yeni kredi / limit", "Finans"), new("finance-credit-schedule-create", "Taksit planla", "Finans"), new("finance-credit-movement-create", "Kredi kullandırımı", "Finans"), new("finance-credit-repayment-create", "Kredi geri ödemesi", "Finans"), new("finance-credit-security-create", "Teminat kaydı", "Finans"),
        new("fixed-assets", "Duran Varlıklar", "Duran Varlık"), new("fixed-asset-create", "Yeni edinim", "Duran Varlık"), new("fixed-asset-card", "Kıymet kartı", "Duran Varlık"), new("fixed-asset-depreciation-run", "Dönem amortismanı", "Duran Varlık"),
        new("fixed-asset-assignments", "Zimmet listesi", "Duran Varlık"), new("fixed-asset-depreciation-report", "Amortisman raporu", "Duran Varlık"), new("fixed-asset-categories", "Kategoriler", "Duran Varlık"),
        new("manufacturing-recipes", "Tanımlı reçeteler", "Üretim"), new("manufacturing-recipe-create", "Reçete oluştur", "Üretim"), new("manufacturing-work-centers", "İş merkezleri", "Üretim"), new("manufacturing-setup-families", "Kurulum aileleri", "Üretim"), new("manufacturing-work-center-create", "İş merkezi tanımla", "Üretim"), new("manufacturing-orders", "Üretim emirleri", "Üretim"), new("manufacturing-operations", "Operasyon kuyruğu", "Üretim"), new("manufacturing-order-create", "Yeni üretim emri", "Üretim"), new("manufacturing-mrp", "Malzeme planlama", "Üretim"), new("manufacturing-capacity", "Kapasite yükleme", "Üretim"), new("manufacturing-quality", "Kalite kontrol", "Üretim"), new("manufacturing-completions", "Üretim bildirimleri", "Üretim"), new("manufacturing-oee", "Verimlilik (OEE)", "Üretim"), new("manufacturing-cost-variance", "Maliyet analizi", "Üretim"),
        new("hr-employees", "Personel", "İnsan Kaynakları"), new("hr-employee-create", "Personel kartı", "İnsan Kaynakları"), new("hr-leave-requests", "İzin talepleri", "İnsan Kaynakları"), new("hr-attendance", "Puantaj", "İnsan Kaynakları"), new("hr-workplace-calendar", "İşyeri ve takvim", "İnsan Kaynakları"), new("hr-period-summary", "Dönem özeti", "İnsan Kaynakları"), new("human-resources", "Bordro ve ücret", "İnsan Kaynakları"), new("hr-payroll-rule-sets", "Bordro Kural Setleri", "İnsan Kaynakları"),
        new("foreign-trade", "Dış Ticaret Dosyaları", "Dış Ticaret"), new("foreign-trade-case", "Yeni dış ticaret dosyası", "Dış Ticaret"),
        new("reports", "Rapor oluşturucu", "Platform Uyarlama"), new("ready-reports", "Hazır raporlar", "Platform Uyarlama"), new("foreign-trade-reports", "Dış ticaret raporları", "Dış Ticaret"), new("ai-settings", "AI sağlayıcı ayarları", "Platform Uyarlama"), new("address-definitions", "Adres tanımları", "Tanımlar"), new("projects", "Projeler", "Projeler"), new("audit", "İşlem kayıtları", "Yönetim"), new("access", "İzin politikaları", "Yönetim"), new("settings", "Ayarlar", "Yönetim"), new("settings-series", "Numara Serileri", "Yönetim")
    ];
    /// <summary>Page keys of the standard menu; declared after <see cref="Catalog"/> so static initialization sees it.</summary>
    internal static IReadOnlySet<string> PageKeys { get; } = Catalog.Select(x => x.Page).ToHashSet(StringComparer.Ordinal);
    /// <summary>
    /// ERP screens a page may open (erpPage action): the standard menu pages plus workspace screens reached only by
    /// navigation (the sales document entry screens a customer card starts).
    /// </summary>
    internal static IReadOnlySet<string> NavigablePageKeys { get; } =
        PageKeys.Concat(["sales-quote-create", "sales-order-create", "sales-order-document", "sales-quote-document", "purchase-order-document", "purchase-invoice-document", "sales-purchase-invoice-entry", "sales-invoice-document", "sales-delivery-document", "inventory-transfer-document", "sales-campaign-performance", "inventory-stock-card", "customer-card", "sales-delivery-create", "finance-journal-voucher-document", "manufacturing-recipe-document", "hr-employee-view"]).ToHashSet(StringComparer.Ordinal);
    public static void MapStandardMenuEndpoints(this WebApplication app)
    {
        var menus = app.MapGroup("/api/custom-menus/standard").RequireAuthorization();
        menus.MapGet("/", async (ClaimsPrincipal user, TenantDbContext db, PlatformDbContext platform, IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!TryTenant(user, out var tenant, out var userId, out var role)
                || !await IsAllowedAsync(authorizer, tenant, userId, role, "read", ct)) return Results.Forbid();
            var saved = await db.TenantStandardMenuLayouts.AsNoTracking().SingleOrDefaultAsync(x => x.TenantId == tenant, ct);
            var stored = saved is null ? [] : JsonSerializer.Deserialize<StandardMenuItem[]>(saved.LayoutJson, JsonOptions) ?? [];
            var byPage = stored.ToDictionary(x => x.Page, StringComparer.Ordinal);
            // Firma menüyü hiç kaydetmediyse görünürlük sektör profilinden gelir; ilk kayıttan sonra yalnız kayıtlı düzen geçerlidir.
            var hidden = saved is null
                ? SectorProfiles.HiddenPages(await platform.Tenants.AsNoTracking().Where(x => x.Id == tenant).Select(x => x.SectorProfile).SingleOrDefaultAsync(ct))
                : null;
            var groups = Catalog.Select(x => x.Group).Distinct(StringComparer.Ordinal).ToArray();
            var ordered = Catalog.Select((item, index) => new { item, index })
                .OrderBy(x => Array.IndexOf(groups, x.item.Group))
                .ThenBy(x => Array.FindIndex(stored, y => y.Page == x.item.Page) is var rank && rank >= 0 ? rank : stored.Length + x.index)
                .Select(x => new StandardMenuView(x.item.Page, x.item.Label, x.item.Group, byPage.GetValueOrDefault(x.item.Page)?.Label, byPage.GetValueOrDefault(x.item.Page)?.Hidden ?? hidden?.Contains(x.item.Page) ?? false, x.index)).ToArray();
            return Results.Ok(new StandardMenuLayoutView(saved?.Revision ?? 0, ordered));
        });
        menus.MapPut("/", async (StandardMenuUpdate request, ClaimsPrincipal user, TenantDbContext db, IPlatformPermissionAuthorizer authorizer, CancellationToken ct) =>
        {
            if (!TryTenant(user, out var tenant, out var userId, out var role)
                || !await IsAllowedAsync(authorizer, tenant, userId, role, "update", ct)) return Results.Forbid();
            var allowed = Catalog.Select(x => x.Page).ToHashSet(StringComparer.Ordinal);
            if (request.Items is null || request.Items.Count != allowed.Count || request.Items.Any(x => x is null || !allowed.Contains(x.Page ?? "") || x.Label?.Length > 80 || x.Label?.Any(char.IsControl) == true) || request.Items.Select(x => x.Page).Distinct(StringComparer.Ordinal).Count() != allowed.Count)
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["items"] = ["Menü öğeleri geçerli, benzersiz ve eksiksiz olmalı; adlar en fazla 80 karakter içermelidir."] });
            var saved = await db.TenantStandardMenuLayouts.SingleOrDefaultAsync(x => x.TenantId == tenant, ct);
            if ((saved?.Revision ?? 0) != request.ExpectedRevision) return Results.Conflict(new { error = "Menü başka bir kullanıcı tarafından değiştirildi. Yenileyip tekrar deneyin." });
            if (saved is null) { saved = new TenantStandardMenuLayout { TenantId = tenant }; db.TenantStandardMenuLayouts.Add(saved); }
            saved.LayoutJson = JsonSerializer.Serialize(request.Items.Select(x => new StandardMenuItem(x.Page, string.IsNullOrWhiteSpace(x.Label) ? null : x.Label.Trim(), x.Hidden)), JsonOptions);
            saved.Revision++; saved.UpdatedByUserId = userId; saved.UpdatedAt = DateTimeOffset.UtcNow;
            db.AuditEvents.Add(new AuditEvent { TenantId = tenant, UserId = userId, Action = "erp.standard-menu.updated", Resource = $"revision={saved.Revision}" });
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Menü eşzamanlı değiştirildi. Yenileyip tekrar deneyin." }); }
            catch (DbUpdateException) when (request.ExpectedRevision == 0) { return Results.Conflict(new { error = "Menü eşzamanlı oluşturuldu. Yenileyip tekrar deneyin." }); }
            return Results.Ok(new { revision = saved.Revision });
        });
    }
    private static bool TryTenant(ClaimsPrincipal user, out Guid tenant, out Guid userId, out string role)
    {
        role = user.FindFirstValue("role") ?? ""; userId = Guid.Empty;
        return Guid.TryParse(user.FindFirstValue("tenant_id"), out tenant) && Guid.TryParse(user.FindFirstValue("sub"), out userId);
    }
    private static async Task<bool> IsAllowedAsync(IPlatformPermissionAuthorizer authorizer, Guid tenantId, Guid userId,
        string role, string action, CancellationToken ct)
    {
        var definition = PlatformPermissionCatalog.Definitions.Single(x => x.ResourceType == "erp.custom-menus" && x.Action == action);
        var permission = new ResolvedPlatformPermission(definition, new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["subject.userId"] = userId.ToString("D"), ["subject.role"] = role,
            ["resource.type"] = definition.ResourceType, ["resource.tenantId"] = tenantId.ToString("D"),
            ["request.action"] = action
        });
        return await authorizer.IsAllowedAsync(tenantId, userId, role, permission, ct);
    }
    private sealed record StandardMenuDefinition(string Page, string Label, string Group);
    // Hidden is stored inside LayoutJson (no schema change); old rows without it read as visible. Presentation only: it never affects page permissions.
    private sealed record StandardMenuItem(string Page, string? Label, bool Hidden = false);
    private sealed record StandardMenuView(string Page, string DefaultLabel, string Group, string? Label, bool Hidden, int DefaultPosition);
    private sealed record StandardMenuLayoutView(int Revision, IReadOnlyList<StandardMenuView> Items);
    private sealed record StandardMenuUpdate(int ExpectedRevision, IReadOnlyList<StandardMenuItem>? Items);
}
