using AIERP.Platform.Application;
using AIERP.Platform.Domain;
using Microsoft.EntityFrameworkCore;

namespace AIERP.Platform.Infrastructure;

public sealed class TenantDbContext(DbContextOptions<TenantDbContext> options, IAuditExecutionContext? auditExecutionContext = null)
    : PlatformDbContextBase<TenantDbContext>(options, auditExecutionContext)
{
    /// <summary>The signed-in tenant identity when this context serves an HTTP request.</summary>
    public Guid? ExecutionTenantId => auditExecutionContext?.TenantId;
    public DbSet<TenantStandardMenuLayout> TenantStandardMenuLayouts => Set<TenantStandardMenuLayout>();
    public DbSet<TenantUserPreference> TenantUserPreferences => Set<TenantUserPreference>();
    public DbSet<AgendaItem> AgendaItems => Set<AgendaItem>();
    public DbSet<TenantCustomizationPackageSnapshot> TenantCustomizationPackageSnapshots => Set<TenantCustomizationPackageSnapshot>();
    public DbSet<TenantCatalogRelease> TenantCatalogReleases => Set<TenantCatalogRelease>();
    public DbSet<TenantCatalogPreview> TenantCatalogPreviews => Set<TenantCatalogPreview>();
    public DbSet<TenantDocumentNumberTemplate> TenantDocumentNumberTemplates => Set<TenantDocumentNumberTemplate>();
    public DbSet<TenantDocumentNumberCounter> TenantDocumentNumberCounters => Set<TenantDocumentNumberCounter>();
    public DbSet<SalesQuotePdfTemplate> SalesQuotePdfTemplates => Set<SalesQuotePdfTemplate>();

    public DbSet<ManufacturingWorkCenterAnnualCapacityRule> ManufacturingWorkCenterAnnualCapacityRules => Set<ManufacturingWorkCenterAnnualCapacityRule>();
    public DbSet<ManufacturingWorkCenterShiftRotation> ManufacturingWorkCenterShiftRotations => Set<ManufacturingWorkCenterShiftRotation>();
    public DbSet<ManufacturingWorkCenterShiftRotationDay> ManufacturingWorkCenterShiftRotationDays => Set<ManufacturingWorkCenterShiftRotationDay>();
    public DbSet<OperationalProject> OperationalProjects => Set<OperationalProject>();
    public DbSet<OperationalProjectTask> OperationalProjectTasks => Set<OperationalProjectTask>();
    public DbSet<OperationalProjectResourceAllocation> OperationalProjectResourceAllocations => Set<OperationalProjectResourceAllocation>();
    public DbSet<OperationalProjectTimeEntry> OperationalProjectTimeEntries => Set<OperationalProjectTimeEntry>();
    public DbSet<PurchaseInvoiceDraft> PurchaseInvoiceDrafts => Set<PurchaseInvoiceDraft>();
    public DbSet<PurchaseInvoiceDraftLine> PurchaseInvoiceDraftLines => Set<PurchaseInvoiceDraftLine>();
    public DbSet<ForeignTradeCostLine> ForeignTradeCostLines => Set<ForeignTradeCostLine>();
    public DbSet<ForeignTradeCostDistribution> ForeignTradeCostDistributions => Set<ForeignTradeCostDistribution>();
    public DbSet<ForeignTradeCostDistributionItem> ForeignTradeCostDistributionItems => Set<ForeignTradeCostDistributionItem>();
    public DbSet<DirectCashBudgetPlan> DirectCashBudgetPlans => Set<DirectCashBudgetPlan>();
    public DbSet<DirectCashBudgetLine> DirectCashBudgetLines => Set<DirectCashBudgetLine>();
    public DbSet<AccountingRuleProfile> AccountingRuleProfiles => Set<AccountingRuleProfile>();
    public DbSet<PayrollEmployeeWorkplaceAssignment> PayrollEmployeeWorkplaceAssignments => Set<PayrollEmployeeWorkplaceAssignment>();
    public DbSet<PayrollWorkplaceCalendar> PayrollWorkplaceCalendars => Set<PayrollWorkplaceCalendar>();
    public DbSet<PayrollEmployeeWorkCalendarOverride> PayrollEmployeeWorkCalendarOverrides => Set<PayrollEmployeeWorkCalendarOverride>();
    public DbSet<PayrollPriorEmployerTaxBaseDeclaration> PayrollPriorEmployerTaxBaseDeclarations => Set<PayrollPriorEmployerTaxBaseDeclaration>();
    public DbSet<CreditSecurityAlertDismissal> CreditSecurityAlertDismissals => Set<CreditSecurityAlertDismissal>();
    public DbSet<ManufacturingQuarantineRelease> ManufacturingQuarantineReleases => Set<ManufacturingQuarantineRelease>();
    public DbSet<InventoryStockCount> InventoryStockCounts => Set<InventoryStockCount>();
    public DbSet<InventoryStockCountLine> InventoryStockCountLines => Set<InventoryStockCountLine>();
    public DbSet<RetailQuickSaleRegister> RetailQuickSaleRegisters => Set<RetailQuickSaleRegister>();
    public DbSet<RetailQuickSaleIntent> RetailQuickSaleIntents => Set<RetailQuickSaleIntent>();
    public DbSet<CustomerBankAccount> CustomerBankAccounts => Set<CustomerBankAccount>();
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        AccountClosureModel.Configure(modelBuilder);
        modelBuilder.Entity<ServiceUnitTariff>(e =>
        {
            e.ToTable("ServiceUnitTariffs", t =>
            {
                t.HasCheckConstraint("CK_ServiceUnitTariffs_UnitCode", "[UnitCode] IN ('SAAT', 'GUN')");
                t.HasCheckConstraint("CK_ServiceUnitTariffs_Prices", "([PurchaseListPrice] IS NOT NULL OR [SalesListPrice] IS NOT NULL) AND [PurchaseListPrice] >= 0 AND [SalesListPrice] >= 0");
            });
            e.HasKey(x => new { x.TenantId, x.StockItemId, x.UnitCode });
            e.Property(x => x.UnitCode).HasMaxLength(8).IsUnicode(false);
            e.Property(x => x.PriceCurrencyCode).HasMaxLength(3).IsUnicode(false);
            e.Property(x => x.PurchaseListPrice).HasPrecision(18, 4);
            e.Property(x => x.SalesListPrice).HasPrecision(18, 4);
            e.HasOne<StockItem>().WithMany().HasForeignKey(x => new { x.TenantId, x.StockItemId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<CustomerCollection>().Property<bool>("IsStandalone").HasDefaultValue(false);
        modelBuilder.Entity<SupplierPayment>().ToTable(t => t.HasCheckConstraint("CK_SupplierPayments_StandaloneAccount",
            "[PurchaseInvoiceId] IS NOT NULL OR [FinancialAccountId] IS NOT NULL"));
        modelBuilder.Entity<CustomerBankAccount>(e =>
        {
            e.HasKey(x => new { x.TenantId, x.CustomerId, x.Id });
            e.Property(x => x.BankName).HasMaxLength(120);
            e.Property(x => x.BankBranchCode).HasMaxLength(40);
            e.Property(x => x.Iban).HasMaxLength(34).IsUnicode(false);
            e.HasIndex(x => new { x.TenantId, x.CustomerId }).IsUnique().HasFilter("[IsPrimary] = 1");
            e.HasOne<CustomerAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.CustomerId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.ToTable("CustomerBankAccounts", t => t.HasCheckConstraint("CK_CustomerBankAccounts_ActivePrimary", "[IsPrimary] = 0 OR [IsActive] = 1"));
        });
        modelBuilder.Entity<RetailQuickSaleRegister>(e =>
        {
            e.HasKey(x => new { x.TenantId, x.OperatorId });
            e.Property(x => x.StoreName).HasMaxLength(100);
            e.HasOne<Warehouse>().WithMany().HasForeignKey(x => new { x.TenantId, x.WarehouseId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<CustomerAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.CustomerId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<FinancialAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.CashAccountId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<RetailQuickSaleIntent>(e =>
        {
            e.HasKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.OperatorId, x.CreatedAt });
            e.HasIndex(x => new { x.TenantId, x.CashRequestId }).IsUnique().HasFilter("[CashRequestId] IS NOT NULL");
            e.Property(x => x.RequestFingerprint).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.CashAmount).HasPrecision(18, 2);
            e.ToTable("RetailQuickSaleIntents", t => t.HasCheckConstraint("CK_RetailQuickSaleIntents_Cash",
                "([CashRequestId] IS NULL AND [CashAmount] IS NULL AND [CashDate] IS NULL) OR ([CashRequestId] IS NOT NULL AND [CashAmount] IS NOT NULL AND [CashAmount] > 0 AND [CashDate] IS NOT NULL)"));
        });


        modelBuilder.Entity<InventoryStockCount>(e =>
        {
            e.HasKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.WarehouseId, x.LocationId, x.Status });
            e.HasIndex(x => new { x.TenantId, x.CutoffAt });
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.Property(x => x.MovementFingerprint).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.PostedFingerprint).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.ReversalReason).HasMaxLength(240);
            e.HasOne<Warehouse>().WithMany().HasForeignKey(x => new { x.TenantId, x.WarehouseId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<WarehouseLocation>().WithMany().HasForeignKey(x => new { x.TenantId, x.WarehouseId, Id = x.LocationId })
                .HasPrincipalKey(x => new { x.TenantId, x.WarehouseId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<InventoryStockCountLine>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.TenantId, x.CountId, x.StockItemId, x.TrackingCode }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.MovementId }).IsUnique().HasFilter("[MovementId] IS NOT NULL");
            e.Property(x => x.ItemCode).HasMaxLength(100);
            e.Property(x => x.ItemName).HasMaxLength(240);
            e.Property(x => x.UnitCode).HasMaxLength(8);
            e.Property(x => x.TrackingCode).HasMaxLength(80);
            e.Property(x => x.TrackingMode).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.ExpectedQuantity).HasPrecision(18, 4);
            e.Property(x => x.CountedQuantity).HasPrecision(18, 4);
            e.Property(x => x.Note).HasMaxLength(240);
            e.HasOne<InventoryStockCount>().WithMany(x => x.Lines).HasForeignKey(x => new { x.TenantId, Id = x.CountId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<StockItem>().WithMany().HasForeignKey(x => new { x.TenantId, x.StockItemId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<InventoryTransaction>().WithMany().HasForeignKey(x => new { x.TenantId, x.MovementId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });


        modelBuilder.Entity<Warehouse>(e =>
        {
            e.HasIndex(x => x.TenantId, "IX_Warehouses_QualityQuarantine").IsUnique().HasFilter("[IsQualityQuarantine] = 1");
            e.ToTable("Warehouses", t => t.HasCheckConstraint("CK_Warehouses_QualityQuarantineInactive", "[IsQualityQuarantine] = 0 OR [IsActive] = 0"));
        });
        modelBuilder.Entity<ManufacturingQualityInspection>(e =>
        {
            e.HasIndex(x => new { x.TenantId, x.QuarantineTransferId }).IsUnique().HasFilter("[QuarantineTransferId] IS NOT NULL");
            e.HasOne<InventoryTransfer>().WithMany().HasForeignKey(x => new { x.TenantId, x.QuarantineTransferId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<InventoryTransaction>().WithMany().HasForeignKey(x => new { x.TenantId, x.QuarantineSourceReceiptId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
            e.ToTable("ManufacturingQualityInspections", t => t.HasCheckConstraint("CK_ManufacturingQualityInspections_QuarantinePair",
                "([QuarantineSourceReceiptId] IS NULL AND [QuarantineTransferId] IS NULL) OR ([QuarantineSourceReceiptId] IS NOT NULL AND [QuarantineTransferId] IS NOT NULL)"));
        });
        modelBuilder.Entity<ManufacturingQuarantineRelease>(e =>
        {
            e.HasKey(x => new { x.TenantId, x.InspectionId });
            e.HasOne<ManufacturingQualityInspection>().WithOne().HasForeignKey<ManufacturingQuarantineRelease>(x => new { x.TenantId, x.InspectionId })
                .HasPrincipalKey<ManufacturingQualityInspection>(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<InventoryTransfer>().WithMany().HasForeignKey(x => new { x.TenantId, x.ReleaseTransferId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(x => new { x.TenantId, x.ReleaseTransferId }).IsUnique().HasFilter("[ReleaseTransferId] IS NOT NULL");
            e.HasIndex(x => new { x.TenantId, x.ReleaseRequestId }).IsUnique().HasFilter("[ReleaseRequestId] IS NOT NULL");
            e.Property(x => x.ReinspectionReason).HasMaxLength(500);
            e.Property(x => x.ReleaseReason).HasMaxLength(500);
            e.Property(x => x.RowVersion).HasMaxLength(8).IsConcurrencyToken().ValueGeneratedNever();
            e.ToTable("ManufacturingQuarantineReleases", t => t.HasCheckConstraint("CK_ManufacturingQuarantineReleases_Posting",
                "([ReleaseTransferId] IS NULL AND [ReleaseRequestId] IS NULL AND [ReleasedAt] IS NULL AND [ReleasedByUserId] IS NULL AND [ReleaseReason] IS NULL) OR " +
                "([ReleaseTransferId] IS NOT NULL AND [ReleaseRequestId] IS NOT NULL AND [ReleasedAt] IS NOT NULL AND [ReleasedByUserId] IS NOT NULL AND [ReleasedByUserId] <> [ReinspectedByUserId] AND [ReleaseReason] IS NOT NULL)"));
        });
        modelBuilder.Entity<InventoryCostAdjustment>(e =>
        {
            e.HasIndex(x => new { x.TenantId, x.ForeignTradeCostDistributionId });
            e.HasOne<ForeignTradeCostDistribution>().WithMany().HasForeignKey(x => new { x.TenantId, x.ForeignTradeCostDistributionId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        foreach (var entity in modelBuilder.Model.GetEntityTypes().Where(x => x.ClrType.Name.Contains("CustomFieldDefinition", StringComparison.Ordinal)))
        {
            var sort = entity.FindProperty("SortOrder");
            if (sort is not null) sort.SetDefaultValue(0);
            var version = entity.FindProperty("Version");
            if (version is not null) version.IsConcurrencyToken = true;
            foreach (var propertyName in new[] { "DefaultValue", "HelpText" })
            {
                var property = entity.FindProperty(propertyName);
                if (property is not null) property.SetMaxLength(500);
            }
        }
        modelBuilder.Entity<TenantDocumentNumberTemplate>(e =>
        {
            e.ToTable("TenantDocumentNumberTemplates");
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.DocumentType, x.ScenarioCode }).IsUnique().HasFilter(null);
            e.Property(x => x.DocumentType).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.Property(x => x.ScenarioCode).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.Pattern).HasMaxLength(80).IsRequired();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantDocumentNumberCounter>(e =>
        {
            e.ToTable("TenantDocumentNumberCounters");
            e.HasKey(x => new { x.TenantId, x.DocumentType, x.ScenarioKey, x.PeriodKey });
            e.Property(x => x.DocumentType).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.ScenarioKey).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.PeriodKey).HasMaxLength(8).IsUnicode(false);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<SalesQuotePdfTemplate>(e =>
        {
            e.ToTable("SalesQuotePdfTemplates");
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.Name }).IsUnique();
            e.Property(x => x.Name).HasMaxLength(80).IsRequired();
            e.Property(x => x.Heading).HasMaxLength(100).IsRequired();
            e.Property(x => x.IntroText).HasMaxLength(500).IsRequired();
            e.Property(x => x.FooterText).HasMaxLength(500).IsRequired();
            e.Property(x => x.AccentColor).HasMaxLength(7).IsUnicode(false).IsRequired();
            e.Property(x => x.FontFamily).HasMaxLength(32).IsRequired();
            e.Property(x => x.Layout).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.LogoDataUrl).HasMaxLength(350_000).IsRequired();
            e.Property(x => x.LogoPosition).HasMaxLength(8).IsUnicode(false).IsRequired();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<AccountingRuleProfile>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ProfileCode }).IsUnique();
            e.Property(x => x.ProfileCode).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.Name).HasMaxLength(120);
            e.Property(x => x.JurisdictionCode).HasMaxLength(8).IsUnicode(false);
            e.Property(x => x.ReportingStandard).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.BaseCurrencyCode).HasMaxLength(3).IsUnicode(false);
            e.Property(x => x.ParametersJson).HasColumnType("nvarchar(max)");
            e.Property(x => x.OfficialSourceUrl).HasMaxLength(500);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantStandardMenuLayout>(e =>
        {
            e.HasKey(x => x.TenantId);
            e.Property(x => x.LayoutJson).IsRequired();
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantUserPreference>(e =>
        {
            e.ToTable("TenantUserPreferences");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.TenantId, x.UserId, x.PreferenceKey }).IsUnique();
            e.Property(x => x.PreferenceKey).HasMaxLength(80).IsUnicode(false).IsRequired();
            e.Property(x => x.ValueJson).HasColumnType("nvarchar(max)").IsRequired();
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<AgendaItem>(e =>
        {
            e.ToTable("AgendaItems");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.TenantId, x.UserId, x.StartsAt });
            e.Property(x => x.Title).HasMaxLength(160).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(1000);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantCustomizationPackageSnapshot>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.TenantId, x.Version }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.CreatedAt });
            e.Property(x => x.Name).HasMaxLength(120);
            e.Property(x => x.PackageJson).HasColumnType("nvarchar(max)");
            e.Property(x => x.Sha256).HasMaxLength(64).IsUnicode(false).IsFixedLength();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantCatalogRelease>(e =>
        {
            e.ToTable("TenantCatalogReleases", table => table.HasCheckConstraint("CK_TenantCatalogReleases_Status", "[Status] IN ('Draft','Active','Superseded')"));
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.TenantId, x.Version }).IsUnique();
            e.HasIndex(x => x.TenantId, "IX_TenantCatalogReleases_Active").IsUnique().HasFilter("[Status] = 'Active'");
            e.Property(x => x.Version).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.Property(x => x.Status).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.BundleJson).HasColumnType("nvarchar(max)").IsRequired();
            e.Property(x => x.BundleSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.SourceRepository).HasMaxLength(400);
            e.Property(x => x.SourceCommit).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.SourcePath).HasMaxLength(200);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantCatalogPreview>(e =>
        {
            e.ToTable("TenantCatalogPreviews");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.TenantId, x.CreatedByUserId, x.CreatedAt });
            e.Property(x => x.BundleJson).HasColumnType("nvarchar(max)").IsRequired();
            e.Property(x => x.BundleSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantCustomPage>(e =>
        {
            e.ToTable("TenantCustomPages", table =>
            {
                table.HasCheckConstraint("CK_TenantCustomPages_Revision", "[Revision] >= 1");
                // A system row is linked to its screen only through the code "@<screenKey>" and always has a base version.
                table.HasCheckConstraint("CK_TenantCustomPages_ScreenKey",
                    "[ScreenKey] IS NULL OR ([Code] = '@' + [ScreenKey] AND [StandardVersion] IS NOT NULL AND [StandardVersion] >= 1)");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.Code, x.IsPublished }, "IX_TenantCustomPages_Published").IsUnique().HasFilter("[IsPublished] = 1");
            e.HasIndex(x => new { x.TenantId, x.Code, x.IsPublished, x.IsArchived }, "IX_TenantCustomPages_Draft").IsUnique().HasFilter("[IsPublished] = 0 AND [IsArchived] = 0");
            e.HasIndex(x => new { x.TenantId, x.Code, x.UpdatedAt });
            e.HasIndex(x => new { x.TenantId, x.ScreenKey }, "IX_TenantCustomPages_ScreenKey").HasFilter("[ScreenKey] IS NOT NULL");
            e.Property(x => x.Code).HasMaxLength(40).IsUnicode(false).IsRequired();
            e.Property(x => x.ScreenKey).HasMaxLength(40).IsUnicode(false);
            e.Property(x => x.Name).HasMaxLength(120).IsRequired(); e.Property(x => x.Description).HasMaxLength(500);
            e.Property(x => x.DefinitionJson).HasColumnType("nvarchar(max)").IsRequired();
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantCustomPageRevision>(e =>
        {
            e.ToTable("TenantCustomPageRevisions", table => table.HasCheckConstraint("CK_TenantCustomPageRevisions_Revision", "[Revision] >= 1"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.CustomPageId, x.Revision }).IsUnique();
            e.Property(x => x.Code).HasMaxLength(40).IsUnicode(false).IsRequired();
            e.Property(x => x.Name).HasMaxLength(120).IsRequired(); e.Property(x => x.Description).HasMaxLength(500);
            e.Property(x => x.DefinitionJson).HasColumnType("nvarchar(max)").IsRequired();
            e.Property(x => x.ChangeKind).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.HasOne(x => x.CustomPage).WithMany(x => x.Revisions).HasForeignKey(x => new { x.TenantId, x.CustomPageId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<ManufacturingWorkCenterAnnualCapacityRule>(e =>
        {
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.WorkCenterId, x.Month, x.Day }).IsUnique();
            e.Property(x => x.Note).HasMaxLength(200);
            e.ToTable(t =>
            {
                t.HasCheckConstraint("CK_ManufacturingWorkCenterAnnualCapacityRules_MonthDay", "([Month] BETWEEN 1 AND 12) AND ([Day] BETWEEN 1 AND 31) AND NOT ([Month] IN (4, 6, 9, 11) AND [Day] = 31) AND NOT ([Month] = 2 AND [Day] > 29)");
                t.HasCheckConstraint("CK_ManufacturingWorkCenterAnnualCapacityRules_Capacity", "[CapacityMinutes] BETWEEN 0 AND 1440");
            });
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ManufacturingWorkCenter>().WithMany().HasForeignKey(x => new { x.TenantId, x.WorkCenterId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<StandaloneSalesDelivery>(e =>
        {
            e.ToTable("StandaloneSalesDeliveries", t =>
                t.HasCheckConstraint("CK_StandaloneSalesDeliveries_Status", "[Status] IN (0,1,2)"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.RequestId }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.CustomerId, x.DeliveryDate, x.CreatedAt });
            e.Property(x => x.Code).HasMaxLength(40).IsRequired(); e.Property(x => x.Status).HasConversion<int>();
            DeliveryLinePricingConfiguration.ConfigureHeaderCurrency(e);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => new { x.TenantId, x.CustomerId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Warehouse).WithMany().HasForeignKey(x => new { x.TenantId, x.WarehouseId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<StandaloneSalesDeliveryLine>(e =>
        {
            e.ToTable("StandaloneSalesDeliveryLines", t => t.HasCheckConstraint("CK_StandaloneSalesDeliveryLines_QuantityPositive", "[Quantity] > 0"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.DeliveryId, x.LineNumber }).IsUnique();
            e.Property(x => x.StockCode).HasMaxLength(64).IsRequired(); e.Property(x => x.StockName).HasMaxLength(200).IsRequired();
            e.Property(x => x.UnitCode).HasMaxLength(8).IsRequired(); e.Property(x => x.Quantity).HasPrecision(18, 4);
            e.Property(x => x.EnteredQuantity).HasPrecision(18, 4); e.Property(x => x.EnteredUnitCode).HasMaxLength(8);
            e.Property(x => x.TrackingCode).HasMaxLength(80);
            DeliveryLinePricingConfiguration.ConfigureLinePrice(e, "StandaloneSalesDeliveryLines");
            e.HasOne(x => x.Delivery).WithMany(x => x.Lines).HasForeignKey(x => new { x.TenantId, x.DeliveryId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<StockItem>().WithMany().HasForeignKey(x => new { x.TenantId, x.StockItemId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StorageLocation).WithMany().HasForeignKey(x => new { x.TenantId, x.StorageLocationId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<SalesInvoice>(e =>
        {
            e.Property(x => x.EDocumentScenario).HasMaxLength(32);
            e.Property(x => x.EDocumentTypeCode).HasMaxLength(32);
            e.Property(x => x.EDocumentRecipientAlias).HasMaxLength(255);
            e.Property(x => x.ECommercePurchaseUrl).HasMaxLength(255);
            e.Property(x => x.ECommercePaymentTaxId).HasMaxLength(11);
            e.Property(x => x.ECommercePaymentTitle).HasMaxLength(255);
            e.Property(x => x.ECommercePaymentAlias).HasMaxLength(255);
            e.Property(x => x.ECommercePaymentAgentName).HasMaxLength(127);
            e.Property(x => x.ECommercePaymentType).HasMaxLength(127);
            e.Property(x => x.ECommercePaymentMeans).HasMaxLength(32);
            e.Property(x => x.ECommercePaymentInstructionNote).HasMaxLength(255);
            e.Property(x => x.ECommerceIntermediaryCountry).HasMaxLength(127);
            e.Property(x => x.ECommerceIntermediaryCountryCode).HasMaxLength(3);
            e.Property(x => x.ECommerceIntermediaryCity).HasMaxLength(127);
            e.Property(x => x.ECommerceIntermediaryDistrict).HasMaxLength(127);
            e.Property(x => x.DeliveryCarrierTaxId).HasMaxLength(11);
            e.Property(x => x.DeliveryCarrierName).HasMaxLength(255);
            e.Property(x => x.DeliveryCarrierSurname).HasMaxLength(255);
            e.HasIndex(x => new { x.TenantId, x.StandaloneDeliveryId }).IsUnique().HasFilter("[StandaloneDeliveryId] IS NOT NULL");
            e.HasOne<StandaloneSalesDelivery>().WithOne().HasForeignKey<SalesInvoice>(x => new { x.TenantId, x.StandaloneDeliveryId })
                .HasPrincipalKey<StandaloneSalesDelivery>(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<PurchaseInvoice>(e =>
        {
            e.Property(x => x.ProviderScenario).HasMaxLength(32);
            e.Property(x => x.ProviderInvoiceTypeCode).HasMaxLength(32);
            e.Property(x => x.ProviderSenderAlias).HasMaxLength(255);
            e.HasIndex(x => new { x.TenantId, x.ProviderInvoiceUuid }).IsUnique()
                .HasFilter("[ProviderInvoiceUuid] IS NOT NULL");
        });
        modelBuilder.Entity<SalesInvoiceLine>(e =>
        {
            e.HasIndex(x => new { x.TenantId, x.StandaloneDeliveryLineId }).IsUnique().HasFilter("[StandaloneDeliveryLineId] IS NOT NULL");
            e.HasOne<StandaloneSalesDeliveryLine>().WithOne().HasForeignKey<SalesInvoiceLine>(x => new { x.TenantId, x.StandaloneDeliveryLineId })
                .HasPrincipalKey<StandaloneSalesDeliveryLine>(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<StandalonePurchaseReceipt>(e =>
        {
            e.ToTable("StandalonePurchaseReceipts", t =>
                t.HasCheckConstraint("CK_StandalonePurchaseReceipts_Status", "[Status] IN (0,1,2)"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.RequestId }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.SupplierId, x.ReceiptDate, x.CreatedAt });
            e.Property(x => x.Code).HasMaxLength(40).IsRequired(); e.Property(x => x.Status).HasConversion<int>();
            DeliveryLinePricingConfiguration.ConfigureHeaderCurrency(e);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Supplier).WithMany().HasForeignKey(x => new { x.TenantId, x.SupplierId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Warehouse).WithMany().HasForeignKey(x => new { x.TenantId, x.WarehouseId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<StandalonePurchaseReceiptLine>(e =>
        {
            e.ToTable("StandalonePurchaseReceiptLines", t =>
            {
                t.HasCheckConstraint("CK_StandalonePurchaseReceiptLines_QuantityPositive", "[Quantity] > 0");
                t.HasCheckConstraint("CK_StandalonePurchaseReceiptLines_UnitCostNonNegative", "[UnitCostBase] >= 0");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ReceiptId, x.LineNumber }).IsUnique();
            e.Property(x => x.StockCode).HasMaxLength(64).IsRequired(); e.Property(x => x.StockName).HasMaxLength(200).IsRequired();
            e.Property(x => x.UnitCode).HasMaxLength(8).IsRequired(); e.Property(x => x.Quantity).HasPrecision(18, 4);
            e.Property(x => x.UnitCostBase).HasPrecision(18, 8); e.Property(x => x.EnteredQuantity).HasPrecision(18, 4); e.Property(x => x.EnteredUnitCode).HasMaxLength(8);
            e.Property(x => x.TrackingCode).HasMaxLength(80);
            DeliveryLinePricingConfiguration.ConfigureLinePrice(e, "StandalonePurchaseReceiptLines");
            e.HasOne(x => x.Receipt).WithMany(x => x.Lines).HasForeignKey(x => new { x.TenantId, x.ReceiptId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<StockItem>().WithMany().HasForeignKey(x => new { x.TenantId, x.StockItemId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StorageLocation).WithMany().HasForeignKey(x => new { x.TenantId, x.StorageLocationId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<InventoryTransaction>(e =>
        {
            e.HasOne(x => x.StandaloneSalesDeliveryLine).WithMany(x => x.InventoryTransactions)
                .HasForeignKey(x => new { x.TenantId, x.StandaloneSalesDeliveryLineId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StandalonePurchaseReceiptLine).WithMany(x => x.InventoryTransactions)
                .HasForeignKey(x => new { x.TenantId, x.StandalonePurchaseReceiptLineId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<ManufacturingWorkCenterShiftRotation>(e =>
        {
            e.ToTable("ManufacturingWorkCenterShiftRotations", t =>
                t.HasCheckConstraint("CK_ManufacturingWorkCenterShiftRotations_DateRange", "[EffectiveToDate] IS NULL OR [EffectiveToDate] >= [EffectiveFromDate]"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.WorkCenterId, x.EffectiveFromDate }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.WorkCenterId, x.EffectiveToDate });
            e.Property(x => x.Note).HasMaxLength(200);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ManufacturingWorkCenter>().WithMany().HasForeignKey(x => new { x.TenantId, x.WorkCenterId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<ManufacturingWorkCenterShiftRotationDay>(e =>
        {
            e.ToTable("ManufacturingWorkCenterShiftRotationDays", t =>
            {
                t.HasCheckConstraint("CK_ManufacturingWorkCenterShiftRotationDays_Index", "[DayIndex] BETWEEN 0 AND 365");
                t.HasCheckConstraint("CK_ManufacturingWorkCenterShiftRotationDays_Capacity", "[CapacityMinutes] BETWEEN 0 AND 1440");
                t.HasCheckConstraint("CK_ManufacturingWorkCenterShiftRotationDays_ShiftWindow", "[ShiftStartMinuteOfDay] BETWEEN 0 AND 1439 AND [ShiftEndMinuteOfDay] BETWEEN 1 AND 1440 AND [ShiftEndMinuteOfDay] > [ShiftStartMinuteOfDay]");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ShiftRotationId, x.DayIndex }).IsUnique();
            e.HasOne<ManufacturingWorkCenterShiftRotation>().WithMany(x => x.Days)
                .HasForeignKey(x => new { x.TenantId, x.ShiftRotationId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        // License grants are platform-owned and enforced through the platform catalog;
        // a tenant database must never receive a shadow license copy.
        modelBuilder.Ignore<TenantLicense>();
        modelBuilder.Ignore<PlatformRefreshSession>();
        modelBuilder.Ignore<PlatformAdminRefreshSession>();
        modelBuilder.Ignore<TenantProvisioningJob>();
        // Sektör profili yalnız PlatformDB'deki firma kaydındadır.
        modelBuilder.Entity<Tenant>().Ignore(x => x.SectorProfile);
        modelBuilder.Entity<Tenant>().Ignore(x => x.IsTest);
        modelBuilder.Entity<Tenant>().Ignore(x => x.ArchivedAt);
        modelBuilder.Entity<Tenant>().Ignore(x => x.ArchiveRevision);
        modelBuilder.Entity<Tenant>().Ignore(x => x.ArchivedWasActive);
        modelBuilder.Entity<Tenant>().Ignore(x => x.ArchivedErpState);
        modelBuilder.Entity<Tenant>().Ignore(x => x.ArchivedStudioState);
        modelBuilder.Entity<TenantDocumentPrintTemplateSettings>(e =>
        {
            e.ToTable("TenantDocumentPrintTemplateSettings", t =>
            {
                t.HasCheckConstraint("CK_TenantDocumentPrintTemplateSettings_DocumentKind", TenantDocumentPrintTemplateSettings.DocumentKindCheck);
                t.HasCheckConstraint("CK_TenantDocumentPrintTemplateSettings_SettingsJson", "ISJSON([SettingsJson]) = 1");
            });
            e.HasKey(x => new { x.TenantId, x.DocumentKind });
            e.Property(x => x.DocumentKind).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.SettingsJson).IsRequired();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantRequestEntryPolicy>(e =>
        {
            e.ToTable("TenantRequestEntryPolicies");
            e.HasKey(x => x.TenantId);
            e.HasOne<Tenant>().WithOne().HasForeignKey<TenantRequestEntryPolicy>(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantOperationalSettings>(e =>
        {
            e.HasKey(x => x.TenantId);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<Tenant>().WithOne().HasForeignKey<TenantOperationalSettings>(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantScreenView>(e =>
        {
            e.ToTable("TenantScreenViews", table => table.HasCheckConstraint("CK_TenantScreenViews_Revision", "[Revision] >= 1"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ScreenKey, x.IsPublished }).IsUnique().HasFilter("[IsPublished] = 1");
            e.HasIndex(x => new { x.TenantId, x.ScreenKey, x.UpdatedAt });
            e.Property(x => x.ScreenKey).HasMaxLength(40).IsUnicode(false).IsRequired();
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.LayoutJson).HasColumnType("nvarchar(max)").IsRequired();
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantScreenViewRevision>(e =>
        {
            e.ToTable("TenantScreenViewRevisions", table => table.HasCheckConstraint("CK_TenantScreenViewRevisions_Revision", "[Revision] >= 1"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ScreenViewId, x.Revision }).IsUnique();
            e.Property(x => x.ScreenKey).HasMaxLength(40).IsUnicode(false).IsRequired();
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.LayoutJson).HasColumnType("nvarchar(max)").IsRequired();
            e.Property(x => x.ChangeKind).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.HasOne(x => x.ScreenView).WithMany(x => x.Revisions).HasForeignKey(x => new { x.TenantId, x.ScreenViewId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<TenantBudgetPlan>(e =>
        {
            e.ToTable("TenantBudgetPlans", table =>
                table.HasCheckConstraint("CK_TenantBudgetPlans_FiscalYear", "[FiscalYear] BETWEEN 2000 AND 2100"));
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.FiscalYear, x.CreatedAt });
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.CurrencyCode).HasMaxLength(3).IsRequired();
            e.Property(x => x.Status).HasConversion<int>();
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<TenantBudgetLine>(e =>
        {
            e.ToTable("TenantBudgetLines", table => table.HasCheckConstraint("CK_TenantBudgetLines_PlannedAmount", "[PlannedAmount] >= 0"));
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.BudgetPlanId, x.AccountId, x.PeriodStart }).IsUnique();
            e.Property(x => x.PlannedAmount).HasPrecision(18, 2);
            e.Property(x => x.Notes).HasMaxLength(240);
            e.HasOne(x => x.BudgetPlan).WithMany(x => x.Lines)
                .HasForeignKey(x => new { x.TenantId, x.BudgetPlanId }).HasPrincipalKey(x => new { x.TenantId, x.Id })
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Account).WithMany().HasForeignKey(x => new { x.TenantId, x.AccountId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<DirectCashBudgetPlan>(e =>
        {
            e.ToTable("DirectCashBudgetPlans", table =>
                table.HasCheckConstraint("CK_DirectCashBudgetPlans_FiscalYear", "[FiscalYear] BETWEEN 2000 AND 2100"));
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.FiscalYear, x.CurrencyCode }).IsUnique().HasFilter("[Status] = 2");
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.CurrencyCode).HasMaxLength(3).IsUnicode(false).IsRequired();
            e.Property(x => x.Status).HasConversion<int>();
            e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<DirectCashBudgetLine>(e =>
        {
            e.ToTable("DirectCashBudgetLines", table =>
            {
                table.HasCheckConstraint("CK_DirectCashBudgetLines_Direction", "[Direction] IN (1,2)");
                table.HasCheckConstraint("CK_DirectCashBudgetLines_Amount", "[Amount] >= 0");
            });
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.PlanId, x.PeriodStart });
            e.Property(x => x.Direction).HasConversion<int>();
            e.Property(x => x.Category).HasMaxLength(40).IsRequired();
            e.Property(x => x.Description).HasMaxLength(240).IsRequired();
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.HasOne(x => x.Plan).WithMany(x => x.Lines).HasForeignKey(x => new { x.TenantId, x.PlanId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<ForeignTradeCase>(e =>
        {
            e.ToTable("ForeignTradeCases", table =>
            {
                table.HasCheckConstraint("CK_ForeignTradeCases_Direction", "[Direction] IN (1,2)");
                table.HasCheckConstraint("CK_ForeignTradeCases_Status", "[Status] BETWEEN 1 AND 7");
                table.HasCheckConstraint("CK_ForeignTradeCases_OrderLink", "([Direction] = 1 AND [PurchaseOrderId] IS NOT NULL AND [SalesOrderId] IS NULL) OR ([Direction] = 2 AND [SalesOrderId] IS NOT NULL AND [PurchaseOrderId] IS NULL)");
                table.HasCheckConstraint("CK_ForeignTradeCases_Value", "[DeclaredValue] >= 0");
                table.HasCheckConstraint("CK_ForeignTradeCases_InventoryDocumentDirection", "([PurchaseReceiptId] IS NULL OR ([Direction] = 1 AND [SalesDeliveryId] IS NULL)) AND ([SalesDeliveryId] IS NULL OR ([Direction] = 2 AND [PurchaseReceiptId] IS NULL))");
                table.HasCheckConstraint("CK_ForeignTradeCases_InventoryAudit", "([PurchaseReceiptId] IS NULL AND [SalesDeliveryId] IS NULL AND [InventoryDocumentLinkedAt] IS NULL AND [InventoryDocumentLinkedByUserId] IS NULL) OR (([PurchaseReceiptId] IS NOT NULL OR [SalesDeliveryId] IS NOT NULL) AND [InventoryDocumentLinkedAt] IS NOT NULL)");
            });
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ReferenceCode }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.Status, x.UpdatedAt });
            e.HasIndex(x => new { x.TenantId, x.PurchaseReceiptId }).IsUnique().HasFilter("[PurchaseReceiptId] IS NOT NULL");
            e.HasIndex(x => new { x.TenantId, x.SalesDeliveryId }).IsUnique().HasFilter("[SalesDeliveryId] IS NOT NULL");
            e.Property(x => x.ReferenceCode).HasMaxLength(50).IsRequired();
            e.Property(x => x.OriginCountryCode).HasMaxLength(2).IsRequired();
            e.Property(x => x.DestinationCountryCode).HasMaxLength(2).IsRequired();
            e.Property(x => x.IncotermsCode).HasMaxLength(3);
            e.Property(x => x.HarmonizedSystemCode).HasMaxLength(10);
            e.Property(x => x.TransportMode).HasMaxLength(16).IsRequired();
            e.Property(x => x.CarrierReference).HasMaxLength(100);
            e.Property(x => x.CustomsReference).HasMaxLength(100);
            e.Property(x => x.DeclaredValue).HasPrecision(18, 2);
            e.Property(x => x.CurrencyCode).HasMaxLength(3).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(1000);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PurchaseOrder>().WithMany().HasForeignKey(x => new { x.TenantId, x.PurchaseOrderId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SalesOrder>().WithMany().HasForeignKey(x => new { x.TenantId, x.SalesOrderId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PurchaseReceipt>().WithMany().HasForeignKey(x => new { x.TenantId, x.PurchaseReceiptId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<SalesDelivery>().WithMany().HasForeignKey(x => new { x.TenantId, x.SalesDeliveryId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<ForeignTradeCostLine>(e =>
        {
            e.ToTable("ForeignTradeCostLines", t =>
            {
                t.HasCheckConstraint("CK_ForeignTradeCostLines_AmountBase", "[AmountBase] > 0");
                t.HasCheckConstraint("CK_ForeignTradeCostLines_CostType", "[CostType] IN (1,2,3,4,5,9)");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.PurchaseInvoiceDraftLineId }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.ForeignTradeCaseId });
            e.Property(x => x.CurrencyCode).HasMaxLength(3).IsFixedLength().IsRequired();
            e.Property(x => x.AmountTransaction).HasPrecision(18, 2); e.Property(x => x.ExchangeRate).HasPrecision(18, 6); e.Property(x => x.AmountBase).HasPrecision(18, 2);
            e.HasOne<ForeignTradeCase>().WithMany().HasForeignKey(x => new { x.TenantId, x.ForeignTradeCaseId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PurchaseInvoiceDraft>().WithMany().HasForeignKey(x => new { x.TenantId, x.PurchaseInvoiceDraftId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PurchaseInvoiceDraftLine>().WithMany().HasForeignKey(x => new { x.TenantId, x.PurchaseInvoiceDraftLineId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<CustomerAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.SupplierId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<LedgerAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.ExpenseAccountId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<ForeignTradeCostDistribution>(e =>
        {
            e.ToTable("ForeignTradeCostDistributions", t => t.HasCheckConstraint("CK_ForeignTradeCostDistributions_Total", "[TotalBase] = [CapitalizedBase] + [ConsumedBase]"));
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ForeignTradeCaseId, x.RequestId }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.ReversalOfId }).IsUnique().HasFilter("[ReversalOfId] IS NOT NULL");
            e.Property(x => x.Code).HasMaxLength(48).IsRequired(); e.Property(x => x.Description).HasMaxLength(240).IsRequired();
            e.Property(x => x.AllocationMethod).HasConversion<int>(); e.Property(x => x.TotalBase).HasPrecision(18, 2); e.Property(x => x.CapitalizedBase).HasPrecision(18, 2); e.Property(x => x.ConsumedBase).HasPrecision(18, 2);
            e.HasOne<ForeignTradeCase>().WithMany().HasForeignKey(x => new { x.TenantId, x.ForeignTradeCaseId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ForeignTradeCostDistribution>().WithMany().HasForeignKey(x => new { x.TenantId, x.ReversalOfId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<InventoryCostAdjustment>().WithMany().HasForeignKey(x => new { x.TenantId, x.InventoryCostAdjustmentId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<ForeignTradeCostDistributionItem>(e =>
        {
            e.ToTable("ForeignTradeCostDistributionItems"); e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.CostLineId }); e.Property(x => x.AmountBase).HasPrecision(18, 2);
            e.HasOne<ForeignTradeCostDistribution>().WithMany(x => x.Items).HasForeignKey(x => new { x.TenantId, x.DistributionId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<ForeignTradeCostLine>().WithMany().HasForeignKey(x => new { x.TenantId, x.CostLineId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<OperationalProject>(e =>
        {
            e.ToTable("OperationalProjects", table =>
            {
                table.HasCheckConstraint("CK_OperationalProjects_Status", "[Status] BETWEEN 1 AND 5");
                table.HasCheckConstraint("CK_OperationalProjects_BudgetAmount", "[BudgetAmount] >= 0");
                table.HasCheckConstraint("CK_OperationalProjects_DateRange", "[StartDate] IS NULL OR [EndDate] IS NULL OR [EndDate] >= [StartDate]");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.Code }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.Status, x.UpdatedAt });
            e.Property(x => x.Code).HasMaxLength(40).IsRequired(); e.Property(x => x.Name).HasMaxLength(160).IsRequired();
            e.Property(x => x.CurrencyCode).HasMaxLength(3).IsUnicode(false).IsRequired(); e.Property(x => x.BudgetAmount).HasPrecision(18, 2);
            e.Property(x => x.Status).HasConversion<int>(); e.Property(x => x.Notes).HasMaxLength(1000);
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<CustomerAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.CustomerAccountId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<OperationalProjectTask>(e =>
        {
            e.ToTable("OperationalProjectTasks", table =>
            {
                table.HasCheckConstraint("CK_OperationalProjectTasks_Status", "[Status] BETWEEN 1 AND 5");
                table.HasCheckConstraint("CK_OperationalProjectTasks_PlannedHours", "[PlannedHours] >= 0");
                table.HasCheckConstraint("CK_OperationalProjectTasks_DateRange", "[StartDate] IS NULL OR [EndDate] IS NULL OR [EndDate] >= [StartDate]");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ProjectId, x.Code }).IsUnique();
            e.Property(x => x.Code).HasMaxLength(40).IsRequired(); e.Property(x => x.Name).HasMaxLength(160).IsRequired();
            e.Property(x => x.PlannedHours).HasPrecision(12, 2); e.Property(x => x.Status).HasConversion<int>();
            e.HasOne<OperationalProject>().WithMany().HasForeignKey(x => new { x.TenantId, x.ProjectId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<OperationalProjectResourceAllocation>(e =>
        {
            e.ToTable("OperationalProjectResourceAllocations", table =>
            {
                table.HasCheckConstraint("CK_OperationalProjectResourceAllocations_PlannedHours", "[PlannedHours] > 0");
                table.HasCheckConstraint("CK_OperationalProjectResourceAllocations_PlannedHourlyCost", "[PlannedHourlyCost] IS NULL OR [PlannedHourlyCost] >= 0");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ProjectId, x.CreatedAt });
            e.Property(x => x.ResourceName).HasMaxLength(120).IsRequired(); e.Property(x => x.PlannedHours).HasPrecision(12, 2);
            e.Property(x => x.PlannedHourlyCost).HasPrecision(18, 2); e.Property(x => x.CurrencyCode).HasMaxLength(3).IsUnicode(false).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(500);
            e.HasOne<OperationalProject>().WithMany().HasForeignKey(x => new { x.TenantId, x.ProjectId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<OperationalProjectTask>().WithMany().HasForeignKey(x => new { x.TenantId, x.TaskId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<OperationalProjectTimeEntry>(e =>
        {
            e.ToTable("OperationalProjectTimeEntries", table =>
            {
                table.HasCheckConstraint("CK_OperationalProjectTimeEntries_Hours", "[Hours] > 0 AND [Hours] <= 24");
            });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.ProjectId, x.WorkDate, x.CreatedAt });
            e.HasIndex(x => new { x.TenantId, x.UserId, x.WorkDate });
            e.Property(x => x.Hours).HasPrecision(5, 2); e.Property(x => x.Description).HasMaxLength(500);
            e.HasOne<OperationalProject>().WithMany().HasForeignKey(x => new { x.TenantId, x.ProjectId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<OperationalProjectTask>().WithMany().HasForeignKey(x => new { x.TenantId, x.TaskId }).HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<PurchaseInvoiceDraft>(e =>
        {
            e.ToTable("PurchaseInvoiceDrafts", t =>
            {
                t.HasCheckConstraint("CK_PurchaseInvoiceDrafts_DueDate", "[DueDate] IS NULL OR [DueDate] >= [InvoiceDate]");
                t.HasCheckConstraint("CK_PurchaseInvoiceDrafts_Amounts", "[Subtotal] >= 0 AND [DiscountTotal] >= 0 AND [TaxTotal] >= 0 AND [GrandTotal] >= 0");
                t.HasCheckConstraint("CK_PurchaseInvoiceDrafts_Status", "[Status] IN (1, 2)");
                t.HasCheckConstraint("CK_PurchaseInvoiceDrafts_Posting", "([Status] = 1 AND [PostedAt] IS NULL AND [PostedByUserId] IS NULL) OR ([Status] = 2 AND [PostedAt] IS NOT NULL AND [PostedByUserId] IS NOT NULL)");
            });
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.RequestId }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.SupplierId, x.InvoiceDate, x.CreatedAt });
            e.HasIndex(x => new { x.TenantId, x.SupplierId, x.NormalizedInvoiceNumber }).IsUnique().HasFilter("[Status] = 2");
            e.Property(x => x.InvoiceNumber).HasMaxLength(100).IsRequired();
            e.Property(x => x.NormalizedInvoiceNumber).HasMaxLength(100).IsRequired();
            e.Property(x => x.CurrencyCode).HasMaxLength(3).IsFixedLength();
            e.Property(x => x.ExchangeRate).HasPrecision(18, 6);
            e.Property(x => x.Notes).HasMaxLength(1000);
            e.Property(x => x.Subtotal).HasPrecision(18, 2);
            e.Property(x => x.DiscountTotal).HasPrecision(18, 2);
            e.Property(x => x.TaxTotal).HasPrecision(18, 2);
            e.Property(x => x.GrandTotal).HasPrecision(18, 2);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<Tenant>().WithMany().HasForeignKey(x => x.TenantId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Supplier).WithMany().HasForeignKey(x => new { x.TenantId, x.SupplierId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Project).WithMany().HasForeignKey(x => new { x.TenantId, x.ProjectId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<PurchaseInvoiceDraftLine>(e =>
        {
            e.ToTable("PurchaseInvoiceDraftLines", t =>
                t.HasCheckConstraint("CK_PurchaseInvoiceDraftLines_Amounts", "[Subtotal] >= 0 AND [DiscountAmount] >= 0 AND [TaxAmount] >= 0 AND [Total] >= 0"));
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.PurchaseInvoiceDraftId, x.LineNumber }).IsUnique();
            e.HasIndex(x => new { x.TenantId, x.StandalonePurchaseReceiptLineId }).HasFilter("[StandalonePurchaseReceiptLineId] IS NOT NULL");
            e.Property(x => x.Description).HasMaxLength(240).IsRequired();
            e.Property(x => x.UnitCode).HasMaxLength(12);
            e.Property(x => x.Quantity).HasPrecision(18, 4);
            e.Property(x => x.UnitPrice).HasPrecision(18, 4);
            e.Property(x => x.Subtotal).HasPrecision(18, 2);
            e.Property(x => x.DiscountAmount).HasPrecision(18, 2);
            e.Property(x => x.TaxAmount).HasPrecision(18, 2);
            e.Property(x => x.Total).HasPrecision(18, 2);
            e.Property(x => x.VatRate).HasPrecision(5, 2);
            e.HasOne<LedgerAccount>().WithMany().HasForeignKey(x => new { x.TenantId, x.ExpenseAccountId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.PurchaseInvoiceDraft).WithMany(x => x.Lines)
                .HasForeignKey(x => new { x.TenantId, x.PurchaseInvoiceDraftId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.StandalonePurchaseReceiptLine).WithMany()
                .HasForeignKey(x => new { x.TenantId, x.StandalonePurchaseReceiptLineId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).IsRequired(false).OnDelete(DeleteBehavior.Restrict);
        });
        var studioEntities = new[]
        {
            typeof(AppUser), typeof(TenantMembership), typeof(PermissionDefinition), typeof(TenantPermissionRule),
            typeof(DevelopmentRequest), typeof(DevelopmentProject), typeof(DevelopmentProjectAccess),
            typeof(GitHubInstallationAuthorizationState), typeof(DevelopmentWorkspaceRequest), typeof(ArchitecturePlanRecord),
            typeof(AITestPlanRecord), typeof(ReleaseCandidateRecord), typeof(ReleaseCandidateReviewRecord),
            typeof(StudioReleaseVersionRecord), typeof(StudioReleasePackageRecord), typeof(StudioReleaseDeploymentRecord),
            typeof(StudioProductionPromotionApprovalRecord), typeof(StudioConversation), typeof(StudioConversationMessage), typeof(StudioKnowledgeDocument),
            typeof(StudioCodeReviewThread), typeof(StudioCodeReviewComment), typeof(TenantAIProviderSettings),
            typeof(TenantDatabaseCatalogEntry), typeof(DatabaseSeparationComponentState)
        };
        foreach (var type in studioEntities) modelBuilder.Ignore(type);
        modelBuilder.ApplyConfiguration(new CommercialContractEntityConfiguration());
        modelBuilder.ApplyConfiguration(new CommercialContractStatusTransitionConfiguration());
        modelBuilder.Entity<CreditSecurityAlertDismissal>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasAlternateKey(x => new { x.TenantId, x.Id });
            e.HasIndex(x => new { x.TenantId, x.UserId, x.CreditFacilitySecurityId, x.AlertStatus }).IsUnique();
            e.Property(x => x.AlertStatus).HasMaxLength(16).IsRequired();
            e.HasOne(x => x.CreditFacilitySecurity).WithMany()
                .HasForeignKey(x => new { x.TenantId, x.CreditFacilitySecurityId })
                .HasPrincipalKey(x => new { x.TenantId, x.Id }).OnDelete(DeleteBehavior.Cascade);
            e.ToTable(t => t.HasCheckConstraint("CK_CreditSecurityAlertDismissals_AlertStatus", "[AlertStatus] IN ('Expired','Expiring')"));
        });
    }
}
