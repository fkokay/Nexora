namespace AIERP.Platform.Application;

using AIERP.Platform.Domain;

public sealed record TenantSummary(Guid Id, string Name, string Slug, string Role);
public sealed record DashboardSummary(string TenantName, int OpenDevelopmentRequests, string PlatformStatus);
public sealed record AuditEventView(long Id, string Action, string Resource, Guid? UserId, string? UserDisplayName, DateTimeOffset OccurredAt);
public sealed record AuditEventPage(IReadOnlyList<AuditEventView> Items, int Page, int PageSize, int TotalCount);
public sealed record AuditRetentionPolicyView(int RetentionDays, int MinimumRetentionDays, int MaximumRetentionDays, DateTimeOffset? LastPurgeAt);
public sealed record AuditRetentionPolicyWriteRequest(int RetentionDays);
public sealed record CreateDevelopmentRequest(string Title, string Description);
public sealed record CustomerView(Guid Id, string Code, string Name, CounterpartyType Type, string? TaxNumber,
    bool IsActive, DateTimeOffset CreatedAt, byte[] RowVersion, Guid? GroupId = null, string? GroupName = null,
    string CurrencyCode = "TRY", decimal? RiskLimit = null, int PaymentTermDays = 0,
    string? IdentityNumber = null, string? TaxOffice = null, Guid? ParentCompanyId = null,
    string? ParentCompanyName = null, int SubsidiaryCount = 0, IReadOnlyDictionary<string, string>? CustomFields = null,
    bool IsEInvoiceRegistered = false, string? EInvoiceRecipientAlias = null,
    string? Phone = null, string? Email = null, string? Website = null, string? ContactName = null,
    string? ContactPhone = null, string? ContactEmail = null, string? PriceListCode = null,
    string? ReceivableAccountCode = null, string? PayableAccountCode = null, string? BankName = null,
    string? BankBranchCode = null, string? Iban = null)
{
    // The primary (active, default, General) address of the card; set only by the single-card read. These members are
    // deliberately not constructor parameters: the ERP operation catalog derives result columns from the constructor, so
    // the list keeps its columns and only cari.getir declares them.
    public string? LedgerBalanceText { get; init; }
    public string? LedgerDebitText { get; init; }
    public string? LedgerCreditText { get; init; }
    public Guid? DefaultAddressId { get; init; }
    public string? DefaultAddressLabel { get; init; }
    public string? DefaultAddressLine { get; init; }
    public string? DefaultAddressCity { get; init; }
    public string? DefaultAddressDistrict { get; init; }
    public string? DefaultAddressPostalCode { get; init; }
    public string? DefaultAddressCountryCode { get; init; }
    public decimal? DefaultAddressLatitude { get; init; }
    public decimal? DefaultAddressLongitude { get; init; }
}
/// <summary>Customer list counters (search applied, type and status not): one read instead of a count per filter.</summary>
public sealed record CustomerCounts(int TotalCount, int ActiveCount, int InactiveCount, int CustomerCount, int SupplierCount,
    int BothCount, int DealerCount, int EmployeeCount, int EInvoiceRegisteredCount, int RiskLimitDefinedCount);
public sealed record CustomerWriteRequest(string Code, string Name, CounterpartyType Type, string? TaxNumber,
    bool IsActive = true, byte[]? RowVersion = null, Guid? GroupId = null, string CurrencyCode = "TRY",
    decimal? RiskLimit = null, int PaymentTermDays = 0, IReadOnlyDictionary<string, string?>? CustomFields = null,
    string? IdentityNumber = null, string? TaxOffice = null, CustomerAddressWriteRequest? Address = null,
    Guid? ParentCompanyId = null, bool IsEInvoiceRegistered = false, string? EInvoiceRecipientAlias = null,
    string? Phone = null, string? Email = null, string? Website = null, string? ContactName = null,
    string? ContactPhone = null, string? ContactEmail = null, string? PriceListCode = null,
    string? ReceivableAccountCode = null, string? PayableAccountCode = null, string? BankName = null,
    string? BankBranchCode = null, string? Iban = null)
{
    public string? CodeSeries { get; init; }
}
public sealed record CustomerCompanyOption(Guid Id, string Code, string Name);
/// <summary>Cari kartın döviz seçeneği: firmanın ana para birimi ve kur tanımlanmış dövizler (cari.dovizler).</summary>
public sealed record CustomerCurrencyOption(string Code, string Label, bool IsBase);
/// <summary>Cari kartlarında kullanılan bir fiyat listesi kodu (cari.fiyatListeleri); ayrı bir fiyat listesi tanımı yoktur.</summary>
public sealed record CustomerPriceListOption(string Code);
/// <summary>TCMB'nin yayımladığı dövizlerin Türkçe adları (ERP Web FxSettingsPage ile aynı küme); bilinmeyen kod yalnız koddur.</summary>
public static class CustomerCurrencyNames
{
    private static readonly IReadOnlyDictionary<string, string> Names = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["TRY"] = "Türk lirası", ["USD"] = "ABD doları", ["EUR"] = "Euro", ["GBP"] = "İngiliz sterlini", ["CHF"] = "İsviçre frangı",
        ["JPY"] = "Japon yeni", ["CAD"] = "Kanada doları", ["AUD"] = "Avustralya doları", ["DKK"] = "Danimarka kronu",
        ["SEK"] = "İsveç kronu", ["NOK"] = "Norveç kronu", ["SAR"] = "Suudi Arabistan riyali", ["KWD"] = "Kuveyt dinarı",
        ["RON"] = "Rumen leyi", ["RUB"] = "Rus rublesi", ["CNY"] = "Çin yuanı", ["PKR"] = "Pakistan rupisi", ["QAR"] = "Katar riyali",
        ["KRW"] = "Güney Kore wonu", ["AZN"] = "Azerbaycan manatı", ["AED"] = "BAE dirhemi", ["BGN"] = "Bulgar levası", ["IRR"] = "İran riyali",
    };

    /// <summary>"USD · ABD doları"; adı bilinmeyen kod olduğu gibi döner.</summary>
    public static string Label(string code) => Names.TryGetValue(code, out var name) ? $"{code} · {name}" : code;
}
public sealed record CustomerPage(IReadOnlyList<CustomerView> Items, int Page, int PageSize, int TotalCount);
public sealed record CustomerGroupView(Guid Id, string Code, string Name, bool IsActive);
public sealed record CustomerGroupWriteRequest(string Code, string Name, bool? IsActive = null);
public sealed record CustomerGroupStatusRequest(bool? IsActive);
public sealed record CustomerAddressView(Guid Id, CustomerAddressKind Kind, string Label, string AddressLine, string City,
    string? District, string? PostalCode, string CountryCode, bool IsDefault, bool IsActive, decimal? Latitude = null, decimal? Longitude = null);
public sealed record CustomerAddressWriteRequest(CustomerAddressKind Kind, string Label, string AddressLine, string City,
    string? District, string? PostalCode, string CountryCode = "TR", bool IsDefault = false, bool IsActive = true,
    decimal? Latitude = null, decimal? Longitude = null);
public sealed record CustomerLocationProvinceView(int Id, string Name, bool IsActive);
public sealed record CustomerLocationDistrictView(int Id, int ProvinceId, string Name, bool IsActive);
public sealed record CustomerLocationDefinitionsView(IReadOnlyList<CustomerLocationProvinceView> Provinces,
    IReadOnlyList<CustomerLocationDistrictView> Districts);
public sealed record CustomerLocationDefinitionWriteRequest(string Name, int? ProvinceId = null, bool IsActive = true);
public sealed record CustomerLedgerView(Guid Id, DateOnly EntryDate, CustomerLedgerDirection Direction, decimal Amount,
    string CurrencyCode, string Description, Guid? ReversalOfId, bool IsReversal, bool HasReversal)
{
    public string? SourceType { get; init; }
    public string? SourceCode { get; init; }
    public Guid? SourceOpenId { get; init; }
}
public sealed record CustomerLedgerWriteRequest(DateOnly EntryDate, CustomerLedgerDirection Direction, decimal Amount,
    string CurrencyCode, string Description);
public sealed record CustomerLedgerReverseRequest(string Reason);
public sealed record CustomerLedgerBalance(string CurrencyCode, decimal Balance, string BalanceSide, decimal? RiskLimit)
{
    // Display members outside the constructor (see InventoryTransactionView): only cari.bakiye declares them as columns.

    /// <summary>The balance without its sign; <see cref="BalanceSideCode"/> tells the side.</summary>
    public decimal BalanceAmount => Math.Abs(Balance);

    /// <summary>"B" (borç, debit), "A" (alacak, credit) or "" when balanced. (<see cref="BalanceSide"/> is the wire word.)</summary>
    public string BalanceSideCode => CustomerLedgerSides.Code(Balance);

    /// <summary>
    /// Debit balance as a percentage of the risk limit (two decimals); 0 on a credit or zero balance, null without a
    /// positive limit. Balance and limit are both in the card currency; movements are not converted.
    /// </summary>
    public decimal? LimitUsagePercent => RiskLimit is > 0 and var limit
        ? Balance > 0 ? Math.Round(Balance / limit * 100m, 2, MidpointRounding.AwayFromZero) : 0m
        : null;
}
public sealed record CustomerLedgerPage(IReadOnlyList<CustomerLedgerView> Items, int Page, int PageSize, int TotalCount);
public sealed record CustomerStatementLine(Guid Id, DateOnly EntryDate, CustomerLedgerDirection Direction, decimal Amount,
    string CurrencyCode, string Description, Guid? ReversalOfId, bool HasReversal, decimal Balance)
{
    // Display members outside the constructor (see InventoryTransactionView): only cari.ekstre declares them as columns.

    /// <summary>The line currency when it differs from the account currency; set by the statement read, null otherwise.</summary>
    public string? ForeignCurrencyCode { get; init; }

    /// <summary>The source document kind (SalesInvoice, CustomerCollection, …); a reversal carries its original's, a manual movement none.</summary>
    public string? SourceType { get; init; }
    public Guid? SourceId { get; init; }
    /// <summary>The document number shown in the statement.</summary>
    public string? SourceCode { get; init; }
    /// <summary>The record its screen opens: the invoice of a collection or supplier payment, otherwise <see cref="SourceId"/>.</summary>
    public Guid? SourceOpenId { get; init; }

    public bool IsReversal => ReversalOfId is not null;
    public decimal? DebitAmount => Direction == CustomerLedgerDirection.Debit ? Amount : null;
    public decimal? CreditAmount => Direction == CustomerLedgerDirection.Credit ? Amount : null;
    /// <summary>The running balance without its sign; <see cref="BalanceSide"/> tells the side.</summary>
    public decimal BalanceAmount => Math.Abs(Balance);
    /// <summary>"B" (borç, debit), "A" (alacak, credit) or "" when balanced.</summary>
    public string BalanceSide => CustomerLedgerSides.Code(Balance);
}
public sealed record CustomerStatementView(Guid CustomerId, string CustomerCode, string CustomerName, string CurrencyCode,
    DateOnly From, DateOnly To, decimal OpeningBalance, decimal DebitTotal, decimal CreditTotal, decimal ClosingBalance,
    IReadOnlyList<CustomerStatementLine> Items)
{
    // Summary members outside the constructor, copied into the cari.ekstre query meta.
    public decimal OpeningAmount => Math.Abs(OpeningBalance);
    public string OpeningSide => CustomerLedgerSides.Code(OpeningBalance);
    public decimal ClosingAmount => Math.Abs(ClosingBalance);
    public string ClosingSide => CustomerLedgerSides.Code(ClosingBalance);
    /// <summary>Period debit minus credit (signed).</summary>
    public decimal NetMovement => DebitTotal - CreditTotal;
    /// <summary>The opening balance is the balance at the end of the day before <see cref="From"/>.</summary>
    public DateOnly OpeningAsOf => From.AddDays(-1);
    /// <summary>A line in another currency than the account: totals and balances add amounts without conversion.</summary>
    public bool HasForeignCurrency => Items.Any(x => !string.Equals(x.CurrencyCode, CurrencyCode, StringComparison.OrdinalIgnoreCase));
}
/// <summary>Balance side letters of the customer statement and balance displays.</summary>
public static class CustomerLedgerSides
{
    public static string Code(decimal balance) => balance > 0 ? "B" : balance < 0 ? "A" : "";
}
public sealed record CustomerCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record CustomerCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label, CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record CustomerCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record CustomerCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record CustomerCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record CustomerCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record CustomerCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record CustomerCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record CustomerCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record StockItemView(Guid Id, string Code, string Name, string? Barcode, string UnitCode, string? Category,
    decimal MinimumStock, bool IsActive, DateTimeOffset CreatedAt, byte[] RowVersion, InventoryTrackingMode TrackingMode = InventoryTrackingMode.None,
    int ProcurementLeadTimeDays = 0, int ManufacturingLeadTimeDays = 0, decimal? PurchaseListPrice = null,
    decimal? SalesListPrice = null, string PriceCurrencyCode = "TRY", decimal PurchaseVatPercent = 20m,
    decimal SalesVatPercent = 20m, decimal ExciseTaxPercent = 0m, decimal CommunicationTaxPercent = 0m,
    decimal PurchaseDiscountPercent = 0m, decimal SalesDiscountPercent = 0m, decimal? MaximumStock = null,
    decimal? ReorderPoint = null, decimal SafetyStock = 0m, decimal? NetWeight = null, decimal? GrossWeight = null,
    decimal? Length = null, decimal? Width = null, decimal? Height = null, string? ProductImageUrl = null,
    string? PurchaseAccountCode = null, string? SalesAccountCode = null, string? CostAccountCode = null, string? MarketplaceProductId = null,
    Guid? ParentStockItemId = null, bool IsVariantParent = false, decimal WithholdingTaxPercent = 0m, decimal StampTaxPercent = 0m,
    StockItemKind ItemKind = StockItemKind.Goods);
public sealed record StockItemVariantWriteRequest(string Code, string Name, string? Barcode, IReadOnlyDictionary<string, string> Attributes);
public sealed record StockItemVariantView(Guid Id, string Code, string Name, string? Barcode, IReadOnlyDictionary<string, string> Attributes, bool IsActive);
public sealed record InventoryTrackingAllocationRequest(string TrackingCode, decimal Quantity, DateOnly? ExpiryDate = null);
public sealed record InventoryTrackingAllocationView(string TrackingCode, decimal Quantity, DateOnly? ExpiryDate);
public sealed record StockItemUnitConversionView(Guid Id, string UnitCode, decimal FactorToBase, bool IsActive);
public sealed record StockItemUnitConversionWriteRequest(string UnitCode, decimal FactorToBase);
public sealed record StockItemCategoryView(Guid Id, string Name, bool IsActive, DateTimeOffset CreatedAt, Guid? ParentCategoryId = null, bool CanDelete = false);
public sealed record StockItemCategoryWriteRequest(string Name, Guid? ParentCategoryId = null);
public sealed record StockItemCategoryParentRequest(Guid? ParentCategoryId);
public sealed record StockCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record StockCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record StockCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record StockCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record StockCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record StockCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record StockCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record StockCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record StockCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record StockItemWriteRequest(string Code, string Name, string? Barcode, string UnitCode = "EA",
    string? Category = null, decimal MinimumStock = 0, bool IsActive = true, IReadOnlyDictionary<string, string?>? CustomFields = null,
    InventoryTrackingMode TrackingMode = InventoryTrackingMode.None, int ProcurementLeadTimeDays = 0, int ManufacturingLeadTimeDays = 0,
    decimal? PurchaseListPrice = null, decimal? SalesListPrice = null, string PriceCurrencyCode = "TRY",
    decimal PurchaseVatPercent = 20m, decimal SalesVatPercent = 20m, decimal ExciseTaxPercent = 0m,
    decimal CommunicationTaxPercent = 0m, decimal PurchaseDiscountPercent = 0m, decimal SalesDiscountPercent = 0m,
    decimal? MaximumStock = null, decimal? ReorderPoint = null, decimal SafetyStock = 0m, decimal? NetWeight = null,
    decimal? GrossWeight = null, decimal? Length = null, decimal? Width = null, decimal? Height = null,
    string? ProductImageUrl = null, string? PurchaseAccountCode = null, string? SalesAccountCode = null,
    string? CostAccountCode = null, string? MarketplaceProductId = null, IReadOnlyList<StockItemVariantWriteRequest>? Variants = null,
    decimal WithholdingTaxPercent = 0m, decimal StampTaxPercent = 0m, StockItemKind ItemKind = StockItemKind.Goods);
public sealed record StockItemUpdateRequest(string Code, string Name, string? Barcode, string UnitCode, string? Category, decimal MinimumStock, byte[]? RowVersion,
    InventoryTrackingMode? TrackingMode = null, int ProcurementLeadTimeDays = 0, int ManufacturingLeadTimeDays = 0,
    decimal? PurchaseListPrice = null, decimal? SalesListPrice = null, string PriceCurrencyCode = "TRY",
    decimal PurchaseVatPercent = 20m, decimal SalesVatPercent = 20m, decimal ExciseTaxPercent = 0m,
    decimal CommunicationTaxPercent = 0m, decimal PurchaseDiscountPercent = 0m, decimal SalesDiscountPercent = 0m,
    decimal? MaximumStock = null, decimal? ReorderPoint = null, decimal SafetyStock = 0m, decimal? NetWeight = null,
    decimal? GrossWeight = null, decimal? Length = null, decimal? Width = null, decimal? Height = null,
    string? ProductImageUrl = null, string? PurchaseAccountCode = null, string? SalesAccountCode = null,
    string? CostAccountCode = null, string? MarketplaceProductId = null, decimal WithholdingTaxPercent = 0m, decimal StampTaxPercent = 0m, StockItemKind? ItemKind = null);
public sealed record StockItemStateChangeRequest(byte[]? RowVersion, bool Confirmation);
public sealed record WarehouseView(Guid Id, string Code, string Name, bool IsActive, byte[] RowVersion);
public sealed record WarehouseLocationView(Guid Id, Guid WarehouseId, string Code, string Name, Guid? ParentLocationId, bool IsActive, byte[] RowVersion);
public sealed record WarehouseLocationWriteRequest(string? Code, string? Name, Guid? ParentLocationId = null);
public sealed record WarehouseLocationUpdateRequest(string? Code, string? Name, Guid? ParentLocationId, bool IsActive, byte[]? RowVersion);
public sealed record WarehouseLocationBalanceView(Guid StockItemId, string StockItemCode, string StockItemName, string UnitCode, decimal Quantity);
public sealed record WarehouseCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record WarehouseCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record WarehouseCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record WarehouseCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record WarehouseCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record WarehouseCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record WarehouseCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record WarehouseCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record WarehouseCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record WarehouseWriteRequest(string Code, string Name, IReadOnlyDictionary<string, string?>? CustomFields = null);
public sealed record WarehouseUpdateRequest(string Code, string Name, byte[]? RowVersion);
public sealed record WarehouseStateChangeRequest(bool IsActive, bool Confirmation);
public sealed record InventoryBalanceView(Guid StockItemId, string Code, string Name, string UnitCode,
    decimal MinimumStock, decimal QuantityOnHand, bool BelowMinimum, decimal ReservedQuantity, decimal AvailableQuantity,
    decimal ValuationAmountBase = 0, decimal UnvaluedQuantity = 0, string BaseCurrencyCode = "TRY");
public sealed record InventoryBalancePageItem(InventoryBalanceView Balance, StockItemView StockItem, string Status = "Yeterli");
public sealed record InventoryBalancePage(IReadOnlyList<InventoryBalancePageItem> Items, int Page, int PageSize,
    int TotalCount, int BelowMinimumCount, decimal PageValuationAmountBase = 0, decimal PageAvailableQuantity = 0, string? PageUnitCode = null,
    int PageAvailableCount = 0, int PageUnvaluedCount = 0, string BaseCurrencyCode = "TRY");
public sealed record StockItemWarehouseBalanceView(Guid WarehouseId, string WarehouseCode, string WarehouseName, decimal QuantityOnHand,
    decimal ReservedQuantity, decimal AvailableQuantity, decimal ValuationAmountBase, decimal UnvaluedQuantity, string BaseCurrencyCode);
public sealed record InventoryTransactionView(Guid Id, DateOnly EntryDate, InventoryDirection Direction,
    decimal Quantity, string Description, Guid? ReversalOfId, bool IsReversal, bool HasReversal, decimal? UnitCostBase = null,
    decimal? EnteredQuantity = null, string? EnteredUnitCode = null, IReadOnlyList<InventoryTrackingAllocationView>? Tracking = null,
    Guid? StorageLocationId = null, string? StorageLocationCode = null, string? StorageLocationName = null,
    Guid? WarehouseId = null, string? WarehouseCode = null, string? WarehouseName = null)
{
    // Display members are deliberately not constructor parameters: the ERP operation catalog derives result columns from the
    // constructor, so existing operations keep their frozen columns and only stok.hareket.gecmisi declares these.
    private static readonly System.Globalization.CultureInfo DisplayCulture = System.Globalization.CultureInfo.GetCultureInfo("tr-TR");

    /// <summary>Base unit of the stock card; set by the movement history reads, null elsewhere.</summary>
    public string? BaseUnitCode { get; init; }

    /// <summary>The quantity as entered (in the entered unit), else the base quantity.</summary>
    public decimal DisplayQuantity => EnteredQuantity ?? Quantity;

    /// <summary>The unit of <see cref="DisplayQuantity"/>: the entered unit, else the card's base unit.</summary>
    public string? DisplayUnitCode => string.IsNullOrEmpty(EnteredUnitCode) ? BaseUnitCode : EnteredUnitCode;

    /// <summary>Lot / serial allocations as one line, e.g. "LOT-1 (2,5), LOT-2 (1)"; null without allocations.</summary>
    public string? TrackingText => Tracking is { Count: > 0 } tracking
        ? string.Join(", ", tracking.Select(x => $"{x.TrackingCode} ({x.Quantity.ToString("#,##0.###", DisplayCulture)})"))
        : null;

    /// <summary>
    /// Source document of the movement (e.g. "SalesDelivery", "PurchaseReceipt", "InventoryTransfer"); set by the movement
    /// history reads, null for manual movements and elsewhere.
    /// </summary>
    public string? DocumentType { get; init; }

    /// <summary>Id of the source document (the header, not the line); null with <see cref="DocumentType"/>.</summary>
    public Guid? DocumentId { get; init; }

    /// <summary>Code (number) of the source document; null with <see cref="DocumentType"/>.</summary>
    public string? DocumentCode { get; init; }

    /// <summary>The source document as one line, e.g. "Satış irsaliyesi SI-0001"; null without a source document.</summary>
    public string? DocumentLabel => DocumentType is null ? null : $"{DocumentTypeLabel(DocumentType)} {DocumentCode}".Trim();

    /// <summary>
    /// The card's quantity in its base unit after this movement, over every movement of the read (all warehouses for the card
    /// route, the warehouse for the per-warehouse route) in the returned order; set by the movement history reads.
    /// </summary>
    public decimal? BalanceAfter { get; init; }

    private static string DocumentTypeLabel(string type) => type switch
    {
        "SalesDelivery" or "StandaloneSalesDelivery" => "Satış irsaliyesi",
        "PurchaseReceipt" or "StandalonePurchaseReceipt" => "Mal kabul",
        "SalesReturn" => "Satış iadesi",
        "SupplierReturn" => "Satınalma iadesi",
        "ManufacturingOrder" => "Üretim emri",
        "InventoryTransfer" => "Depo transferi",
        _ => type
    };
}
public sealed record InventoryTransactionWriteRequest(DateOnly EntryDate, InventoryDirection Direction,
    decimal Quantity, string Description, decimal? UnitCostBase = null, string? UnitCode = null,
    IReadOnlyList<InventoryTrackingAllocationRequest>? Tracking = null, Guid? StorageLocationId = null, Guid? ProjectId = null);
public sealed record InventoryCostRevaluationRequest(DateOnly EntryDate, decimal AmountBase, string Reason);
public sealed record InventoryCostAdjustmentLineView(Guid Id, Guid StockItemId, string StockCode, string StockName,
    Guid WarehouseId, string WarehouseCode, decimal QuantitySnapshot, decimal? UnitCostSnapshotBase, decimal AmountBase,
    Guid? PurchaseReceiptLineId);
public sealed record InventoryCostAdjustmentView(Guid Id, string Code, DateOnly EntryDate, InventoryCostAdjustmentKind Kind,
    Guid? PurchaseReceiptId, string Description, Guid? ReversalOfId, DateTimeOffset CreatedAt, decimal TotalAmountBase,
    IReadOnlyList<InventoryCostAdjustmentLineView> Lines, bool HasReversal = false);
public sealed record LandedCostWriteRequest(DateOnly EntryDate, decimal AmountBase, string AllocationMethod, string Description);
public sealed record InventoryReverseRequest(string Reason);
public sealed record InventoryTransferLineWriteRequest(Guid StockItemId, decimal Quantity, string? UnitCode = null,
    Guid? FromStorageLocationId = null, Guid? ToStorageLocationId = null);
public sealed record InventoryTransferWriteRequest(Guid RequestId, Guid FromWarehouseId, Guid ToWarehouseId, DateOnly TransferDate,
    IReadOnlyList<InventoryTransferLineWriteRequest> Lines, Guid? ProjectId = null);
public sealed record InventoryTransferVoidRequest(string Reason, bool Confirmation);
public sealed record InventoryTransferSummary(Guid Id, string Code, Guid FromWarehouseId, string FromWarehouseName,
    Guid ToWarehouseId, string ToWarehouseName, DateOnly TransferDate, InventoryTransferStatus Status,
    int LineCount, DateTimeOffset CreatedAt);
public sealed record InventoryTransferLineView(Guid StockItemId, string Code, string Name, string UnitCode, decimal Quantity,
    decimal? EnteredQuantity = null, string? EnteredUnitCode = null, Guid? FromStorageLocationId = null,
    string? FromStorageLocationCode = null, string? FromStorageLocationName = null, Guid? ToStorageLocationId = null,
    string? ToStorageLocationCode = null, string? ToStorageLocationName = null)
{
    // Display members are deliberately not constructor parameters (as on InventoryTransactionView): only depo.transfer.kalemleri
    // declares them as result columns.

    /// <summary>The quantity as entered (in the entered unit), else the base quantity.</summary>
    public decimal DisplayQuantity => EnteredQuantity ?? Quantity;

    /// <summary>The unit of <see cref="DisplayQuantity"/>: the entered unit, else the card's base unit.</summary>
    public string DisplayUnitCode => string.IsNullOrEmpty(EnteredUnitCode) ? UnitCode : EnteredUnitCode;
}
public sealed record InventoryTransferDetailView(InventoryTransferSummary Transfer, IReadOnlyList<InventoryTransferLineView> Lines);
public sealed record StockItemPage(IReadOnlyList<StockItemView> Items, int Page, int PageSize, int TotalCount);
public sealed record InventoryTransactionPage(IReadOnlyList<InventoryTransactionView> Items, int Page, int PageSize, int TotalCount);
public sealed record WarehouseLocationReconciliationItemView(Guid StockItemId, string StockItemCode, string StockItemName,
    string UnitCode, decimal WarehouseQuantity, decimal LocatedQuantity, decimal UnlocatedQuantity);
public sealed record SalesQuoteLineWriteRequest(Guid StockItemId, decimal Quantity, decimal UnitPrice, decimal DiscountPercent = 0, decimal VatPercent = 20, string? UnitCode = null, Guid? WarehouseId = null, string? CurrencyCode = null, decimal? ExchangeRateToQuoteCurrency = null, bool IsVatIncluded = false, int? SalesRequestLineNumber = null);
public sealed record SalesQuoteWriteRequest(string Code, Guid? CustomerId, DateOnly QuoteDate, DateOnly ValidUntil,
    string CurrencyCode, string? Notes, IReadOnlyList<SalesQuoteLineWriteRequest> Lines,
    IReadOnlyDictionary<string, string?>? CustomFields = null, Guid? RevisesQuoteId = null, string? ProspectCustomerName = null,
    string? DeliveryTerms = null, Guid? SalespersonEmployeeId = null, Guid? SalesRequestId = null, Guid? ProjectId = null);
public sealed record SalesQuoteCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record SalesQuoteCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record SalesQuoteCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record SalesQuoteCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record SalesQuoteCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record SalesQuoteCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record SalesQuoteCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record SalesQuoteCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record SalesQuoteCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record SalesQuoteLineAmounts(decimal LineSubtotal, decimal DiscountAmount, decimal TaxAmount, decimal LineTotal);
public sealed record SalesQuoteTotals(decimal Subtotal, decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal);
public sealed record SalesQuoteLineView(int LineNumber, Guid StockItemId, string StockCode, string StockName, string UnitCode,
    decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent, decimal LineSubtotal,
    decimal DiscountAmount, decimal TaxAmount, decimal LineTotal, string? EnteredCurrencyCode = null,
    decimal? EnteredUnitPrice = null, string? EnteredUnitCode = null, decimal ExchangeRateToQuoteCurrency = 1m, bool IsVatIncluded = false,
    int? SalesRequestLineNumber = null);
public sealed record SalesQuoteView(Guid Id, string Code, Guid? CustomerId, string CustomerName, DateOnly QuoteDate,
    DateOnly ValidUntil, string CurrencyCode, SalesQuoteStatus Status, string? Notes, decimal Subtotal,
    decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal, DateTimeOffset CreatedAt, IReadOnlyList<SalesQuoteLineView> Lines,
    bool HasSalesOrder = false, IReadOnlyList<SalesQuoteCustomFieldValueView>? CustomFields = null,
    Guid? RevisionGroupId = null, int RevisionNumber = 1, string? DeliveryTerms = null, Guid? SalespersonEmployeeId = null,
    string? CustomerCode = null, Guid? SalesRequestId = null, string? SalesRequestCode = null)
{
    /// <summary>Single-quote read only (not constructor members, so the older contract keeps its shape): "PER001 · Ad Soyad".</summary>
    public string? SalespersonName { get; init; }
    public Guid? SalesOrderId { get; init; }
    public string? SalesOrderCode { get; init; }
    /// <summary>Single-quote read only: the unregistered recipient's name (null when the quote has a customer), for the edit card.</summary>
    public string? ProspectCustomerName { get; init; }
    public Guid? ProjectId { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectName { get; init; }
}
public sealed record SalesQuoteSummary(Guid Id, string Code, Guid? CustomerId, string CustomerName, DateOnly QuoteDate,
    DateOnly ValidUntil, string CurrencyCode, SalesQuoteStatus Status, decimal GrandTotal, int LineCount, DateTimeOffset CreatedAt,
    bool HasSalesOrder = false, Guid? RevisionGroupId = null, int RevisionNumber = 1, string? CustomerCode = null,
    string? SalespersonName = null, Guid? SalesOrderId = null, string? SalesOrderCode = null, Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);
public sealed record SalesQuoteRevisionSummary(Guid Id, string Code, int RevisionNumber, SalesQuoteStatus Status,
    DateOnly QuoteDate, DateOnly ValidUntil, decimal GrandTotal, string CurrencyCode, DateTimeOffset CreatedAt,
    bool HasSalesOrder);
public sealed record SalesQuotePage(IReadOnlyList<SalesQuoteSummary> Items, int Page, int PageSize, int TotalCount)
{
    // "Bu sayfa" summary of the returned items (every status).
    public decimal? PageGrandTotal => SalesPageSummary.Total(Items, x => x.CurrencyCode, x => x.GrandTotal);
    public string? PageCurrencyCode => SalesPageSummary.Currency(Items, x => x.CurrencyCode);
    public bool PageMixedCurrencies => SalesPageSummary.Mixed(Items, x => x.CurrencyCode);
}
public sealed record SalesOrderSummary(Guid Id, string Code, Guid? QuoteId, string QuoteCode, Guid CustomerId,
    string CustomerName, DateOnly OrderDate, string CurrencyCode, SalesOrderStatus Status, decimal GrandTotal,
    int LineCount, DateTimeOffset CreatedAt, DateOnly? RequestedDeliveryDate = null, Guid? SalespersonEmployeeId = null,
    Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);
public sealed record SalesOrderCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record SalesOrderCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record SalesOrderCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record SalesOrderCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record SalesOrderCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record SalesOrderCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record SalesOrderCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record SalesOrderCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record SalesOrderCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record SalesOrderDeliveryDateWriteRequest(DateOnly? RequestedDeliveryDate);
public sealed record SalesOrderWriteRequest(string Code, Guid CustomerId, DateOnly OrderDate, DateOnly? RequestedDeliveryDate,
    string CurrencyCode, IReadOnlyList<SalesQuoteLineWriteRequest> Lines,
    IReadOnlyDictionary<string, string?>? CustomFields = null, Guid? SalespersonEmployeeId = null, Guid? ProjectId = null);
public sealed record SalesOrderView(Guid Id, string Code, Guid? QuoteId, string QuoteCode, Guid CustomerId,
    string CustomerName, DateOnly OrderDate, string CurrencyCode, SalesOrderStatus Status, decimal Subtotal,
    decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal, DateTimeOffset CreatedAt,
    IReadOnlyList<SalesOrderLineView> Lines, IReadOnlyList<SalesOrderCustomFieldValueView>? CustomFields = null,
    DateOnly? RequestedDeliveryDate = null, Guid? SalespersonEmployeeId = null, Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);
public sealed record SalesOrderLineView(int LineNumber, Guid StockItemId, string StockCode, string StockName, string UnitCode,
    decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent, decimal LineSubtotal,
    decimal DiscountAmount, decimal TaxAmount, decimal LineTotal, decimal DeliveredQuantity, decimal RemainingQuantity,
    Guid? ReservationId, Guid? ReservationWarehouseId, string? ReservationWarehouseName, decimal ReservedQuantity,
    string? EnteredCurrencyCode = null, decimal? EnteredUnitPrice = null, string? EnteredUnitCode = null,
    bool IsVatIncluded = false,
    decimal ExchangeRateToOrderCurrency = 1m);
public sealed record SalesOrderPage(IReadOnlyList<SalesOrderSummary> Items, int Page, int PageSize, int TotalCount)
{
    // "Bu sayfa" summary of the returned items: only committed orders (drafts, pending approval and cancelled excluded).
    private IEnumerable<SalesOrderSummary> Counted => Items.Where(x => SalesOrderLifecycle.IsCommitted(x.Status));
    public decimal? PageGrandTotal => SalesPageSummary.Total(Counted, x => x.CurrencyCode, x => x.GrandTotal);
    public string? PageCurrencyCode => SalesPageSummary.Currency(Counted, x => x.CurrencyCode);
    public bool PageMixedCurrencies => SalesPageSummary.Mixed(Counted, x => x.CurrencyCode);
}
public sealed record SalesOrderReservationWriteRequest(Guid RequestId, Guid WarehouseId);
public sealed record SalesOrderReservationReleaseRequest(string Reason, bool Confirmation);
public sealed record SalesOrderReservationSummary(Guid Id, Guid OrderId, int OrderLineNumber, Guid WarehouseId,
    string WarehouseName, Guid StockItemId, string StockCode, decimal ReservedQuantity, decimal FulfilledQuantity,
    decimal RemainingReservedQuantity, SalesOrderReservationStatus Status, DateTimeOffset CreatedAt, DateTimeOffset? ReleasedAt);
public sealed record SalesDeliveryLineWriteRequest(int OrderLineNumber, decimal Quantity, string? UnitCode = null, Guid? StorageLocationId = null,
    decimal? UnitPrice = null, decimal? DiscountPercent = null, decimal? VatPercent = null, bool? IsFreeOfCharge = null)
{
    public DeliveryLinePriceInput Price => new(UnitPrice, DiscountPercent, VatPercent, IsFreeOfCharge);
}
public sealed record SalesDeliveryWriteRequest(Guid RequestId, Guid WarehouseId, DateOnly DeliveryDate, IReadOnlyList<SalesDeliveryLineWriteRequest> Lines, Guid? ProjectId = null);
public sealed record SalesDeliveryLineView(int OrderLineNumber, Guid StockItemId, string StockCode, string StockName,
    string UnitCode, decimal Quantity, decimal? EnteredQuantity = null, string? EnteredUnitCode = null, Guid? StorageLocationId = null,
    Guid? WarehouseId = null, string? WarehouseName = null, decimal? UnitPrice = null, decimal? DiscountPercent = null,
    decimal? VatPercent = null, string? CurrencyCode = null, bool IsFreeOfCharge = false, decimal? LineNetAmount = null,
    decimal? LineVatAmount = null, decimal? LineTotal = null, decimal? OrderUnitPrice = null);
public sealed record SalesDeliverySummary(Guid Id, string Code, Guid? OrderId, string? OrderCode, Guid WarehouseId,
    string WarehouseName, DateOnly DeliveryDate, SalesDeliveryStatus Status, int LineCount, DateTimeOffset CreatedAt,
    bool HasSalesInvoice = false, SalesInvoiceStatus? InvoiceStatus = null, Guid? InvoiceId = null,
    string? CurrencyCode = null, decimal? PricedNetTotal = null, decimal? PricedVatTotal = null, decimal? PricedGrandTotal = null,
    int? FreeLineCount = null, int? UnpricedLineCount = null, string? PricingState = null, Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);
public sealed record SalesDeliveryView(Guid Id, string Code, Guid? OrderId, string? OrderCode, Guid WarehouseId,
    string WarehouseName, DateOnly DeliveryDate, SalesDeliveryStatus Status, DateTimeOffset CreatedAt,
    IReadOnlyList<SalesDeliveryLineView> Lines, bool HasSalesInvoice = false, SalesInvoiceStatus? InvoiceStatus = null, Guid? InvoiceId = null,
    string? CurrencyCode = null, decimal PricedNetTotal = 0, decimal PricedVatTotal = 0, decimal PricedGrandTotal = 0,
    int FreeLineCount = 0, int UnpricedLineCount = 0, string PricingState = DeliveryLinePricing.Priced,
    Guid? CustomerId = null, string? CustomerName = null, Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);
public sealed record SalesDeliveryPage(IReadOnlyList<SalesDeliverySummary> Items, int Page, int PageSize, int TotalCount);
/// <summary>
/// Invoice line price of a delivery line (per entered unit of the delivery line). Order-based deliveries take it as an optional override;
/// omitted fields fall back to the delivery line, then the order line. Free / unpriced lines need a unit price here (0 is allowed).
/// </summary>
public sealed record SalesDeliveryInvoiceLineWriteRequest(int OrderLineNumber, decimal? UnitPrice = null, decimal? DiscountPercent = null, decimal? VatPercent = null, bool IsVatIncluded = false)
{
    public DeliveryLinePriceInput Price => new(UnitPrice, DiscountPercent, VatPercent);
}
public sealed record SalesDeliveryInvoiceWriteRequest(Guid CustomerId, DateOnly InvoiceDate, IReadOnlyList<SalesDeliveryInvoiceLineWriteRequest>? Lines, IReadOnlyDictionary<string, string?>? CustomFields = null, SalesInvoiceEDocumentFields? EDocument = null, string? AccountingProfileCode = null, SalesInvoiceType InvoiceType = SalesInvoiceType.Wholesale, string? Notes = null, Guid? ProjectId = null);
public sealed record SalesInvoiceSummary(Guid Id, string Code, Guid? DeliveryId, string? DeliveryCode, Guid? OrderId,
    string? OrderCode, Guid CustomerId, string CustomerName, DateOnly InvoiceDate, string CurrencyCode,
    SalesInvoiceStatus Status, decimal GrandTotal, int LineCount, DateTimeOffset CreatedAt,
    string? CustomerTaxNumber = null, IReadOnlyDictionary<string, string>? ListCustomFields = null, SalesInvoiceType InvoiceType = SalesInvoiceType.Wholesale,
    Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null)
{
    public Guid? OrderDocumentId { get; init; }
    public Guid? DeliveryDocumentId { get; init; }
}
public sealed record SalesInvoiceCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record SalesInvoiceCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record SalesInvoiceCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record SalesInvoiceCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record SalesInvoiceCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record SalesInvoiceCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record SalesInvoiceCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record SalesInvoiceCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record SalesInvoiceCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record SalesInvoiceLineView(Guid Id, int OrderLineNumber, string StockCode, string StockName, string UnitCode,
    decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent, decimal LineSubtotal,
    decimal DiscountAmount, decimal TaxAmount, decimal LineTotal, Guid StockItemId, string TaxBreakdownJson = "[]");
public sealed record SalesInvoiceView(Guid Id, string Code, Guid? DeliveryId, string? DeliveryCode, Guid? OrderId,
    string? OrderCode, Guid CustomerId, string CustomerName, DateOnly InvoiceDate, string CurrencyCode,
    SalesInvoiceStatus Status, decimal Subtotal, decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal,
    Guid? LedgerEntryId, DateTimeOffset CreatedAt, IReadOnlyList<SalesInvoiceLineView> Lines,
    decimal PaidAmount = 0, decimal ReturnedAmount = 0, decimal OutstandingAmount = 0,
    IReadOnlyList<CustomerCollectionSummary>? Collections = null, IReadOnlyList<SalesReturnSummary>? Returns = null,
    IReadOnlyList<SalesInvoiceCustomFieldValueView>? CustomFields = null,
    string? EDocumentScenario = null, string? EDocumentTypeCode = null, string? EDocumentRecipientAlias = null,
    string? ECommercePurchaseUrl = null, string? ECommercePaymentTaxId = null, string? ECommercePaymentTitle = null,
    string? ECommercePaymentAlias = null, string? ECommercePaymentAgentName = null, string? ECommercePaymentType = null,
    DateTimeOffset? ECommercePaymentDate = null, DateTimeOffset? ECommercePaymentDueDate = null,
    string? ECommercePaymentMeans = null, string? ECommercePaymentInstructionNote = null,
    string? ECommerceIntermediaryCountry = null, string? ECommerceIntermediaryCountryCode = null,
    string? ECommerceIntermediaryCity = null, string? ECommerceIntermediaryDistrict = null,
    string? DeliveryCarrierTaxId = null, string? DeliveryCarrierName = null,
    string? DeliveryCarrierSurname = null, DateOnly? DeliverySentAt = null,
    string? AccountingProfileCode = null, string TaxBreakdownJson = "[]", SalesInvoiceType InvoiceType = SalesInvoiceType.Wholesale,
    string? Notes = null, Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);
public sealed record SalesInvoiceEDocumentFields(string? Scenario = null, string? TypeCode = null, string? RecipientAlias = null,
    string? PurchaseUrl = null, string? PaymentTaxId = null, string? PaymentTitle = null, string? PaymentAlias = null,
    string? PaymentAgentName = null, string? PaymentType = null, DateTimeOffset? PaymentDate = null,
    DateTimeOffset? PaymentDueDate = null, string? PaymentMeans = null, string? PaymentInstructionNote = null,
    string? IntermediaryCountry = null, string? IntermediaryCountryCode = null, string? IntermediaryCity = null,
    string? IntermediaryDistrict = null,
    string? CarrierTaxId = null, string? CarrierName = null, string? CarrierSurname = null, DateOnly? SentAt = null);
public static class SalesInvoiceEDocumentFieldsValidation
{
    public static SalesInvoiceEDocumentFields? Normalize(SalesInvoiceEDocumentFields? fields) => fields is null ? null : fields with
    {
        Scenario = NormalizeValue(fields.Scenario), TypeCode = NormalizeValue(fields.TypeCode),
        RecipientAlias = NormalizeValue(fields.RecipientAlias), PurchaseUrl = NormalizeValue(fields.PurchaseUrl),
        PaymentTaxId = NormalizeValue(fields.PaymentTaxId), PaymentTitle = NormalizeValue(fields.PaymentTitle),
        PaymentAlias = NormalizeValue(fields.PaymentAlias), PaymentAgentName = NormalizeValue(fields.PaymentAgentName),
        PaymentType = NormalizeValue(fields.PaymentType), PaymentMeans = NormalizeValue(fields.PaymentMeans),
        PaymentInstructionNote = NormalizeValue(fields.PaymentInstructionNote),
        IntermediaryCountry = NormalizeValue(fields.IntermediaryCountry),
        IntermediaryCountryCode = NormalizeValue(fields.IntermediaryCountryCode),
        IntermediaryCity = NormalizeValue(fields.IntermediaryCity), IntermediaryDistrict = NormalizeValue(fields.IntermediaryDistrict),
        CarrierTaxId = NormalizeValue(fields.CarrierTaxId),
        CarrierName = NormalizeValue(fields.CarrierName), CarrierSurname = NormalizeValue(fields.CarrierSurname)
    };

    public static Dictionary<string, string[]>? Validate(SalesInvoiceEDocumentFields? fields)
    {
        if (fields is null) return null;
        var errors = new Dictionary<string, string[]>();
        Check(fields.Scenario, 32, "scenario"); Check(fields.TypeCode, 32, "typeCode");
        Check(fields.RecipientAlias, 255, "recipientAlias"); Check(fields.PurchaseUrl, 255, "purchaseUrl");
        Check(fields.PaymentTaxId, 11, "paymentTaxId", taxId: true); Check(fields.PaymentTitle, 255, "paymentTitle");
        Check(fields.PaymentAlias, 255, "paymentAlias"); Check(fields.PaymentAgentName, 127, "paymentAgentName");
        Check(fields.PaymentType, 127, "paymentType"); Check(fields.PaymentMeans, 32, "paymentMeans");
        Check(fields.PaymentInstructionNote, 255, "paymentInstructionNote");
        Check(fields.IntermediaryCountry, 127, "intermediaryCountry"); Check(fields.IntermediaryCountryCode, 3, "intermediaryCountryCode");
        Check(fields.IntermediaryCity, 127, "intermediaryCity"); Check(fields.IntermediaryDistrict, 127, "intermediaryDistrict");
        if (!string.IsNullOrWhiteSpace(fields.PaymentMeans) &&
            !new[] { "CREDIT_CARD", "EFT", "ON_DELIVERY", "MEDIATOR", "OTHER" }.Contains(fields.PaymentMeans.Trim(), StringComparer.Ordinal))
            errors["paymentMeans"] = ["Ödeme yöntemi Trendyol'un desteklediği kodlardan biri olmalıdır."];
        Check(fields.CarrierTaxId, 11, "carrierTaxId", taxId: true);
        Check(fields.CarrierName, 255, "carrierName"); Check(fields.CarrierSurname, 255, "carrierSurname");
        return errors.Count == 0 ? null : errors;

        void Check(string? value, int maxLength, string name, bool taxId = false)
        {
            if (string.IsNullOrWhiteSpace(value)) return;
            var normalized = value.Trim();
            if (normalized.Length > maxLength || normalized.Any(char.IsControl))
                errors[name] = [$"{name} en fazla {maxLength} karakter olabilir."];
            else if (taxId && (normalized.Length is not (10 or 11) || normalized.Any(character => character is < '0' or > '9')))
                errors[name] = ["VKN/TCKN 10 veya 11 rakam olmalıdır."];
        }
    }

    private static string? NormalizeValue(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
public static class SalesInvoiceNotesValidation
{
    public const int MaxLength = 1000;

    public static string? Normalize(string? notes) => string.IsNullOrWhiteSpace(notes) ? null : notes.Trim();

    public static Dictionary<string, string[]>? Validate(string? notes) => Normalize(notes) is { Length: > MaxLength }
        ? new Dictionary<string, string[]> { ["notes"] = [$"Fatura notu en fazla {MaxLength} karakter olabilir."] }
        : null;
}
public sealed record SalesInvoicePage(IReadOnlyList<SalesInvoiceSummary> Items, int Page, int PageSize, int TotalCount)
{
    // "Bu sayfa" summary of the returned items, posted (Kesildi) invoices only.
    private IEnumerable<SalesInvoiceSummary> Counted => Items.Where(x => x.Status == SalesInvoiceStatus.Posted);
    public decimal? PageGrandTotal => SalesPageSummary.Total(Counted, x => x.CurrencyCode, x => x.GrandTotal);
    public string? PageCurrencyCode => SalesPageSummary.Currency(Counted, x => x.CurrencyCode);
    public bool PageMixedCurrencies => SalesPageSummary.Mixed(Counted, x => x.CurrencyCode);
    public int PagePostedCount => Counted.Count();
}
/// <summary>
/// Page summaries of the sales lists ("bu sayfa", as the legacy summary cards): a total is given only when every counted
/// row has the same currency; mixed currencies or no counted row give null.
/// </summary>
public static class SalesPageSummary
{
    public static decimal? Total<T>(IEnumerable<T> rows, Func<T, string> currency, Func<T, decimal> amount)
    {
        var list = rows.ToList();
        return Currency(list, currency) is null ? null : list.Sum(amount);
    }

    public static string? Currency<T>(IEnumerable<T> rows, Func<T, string> currency)
    {
        var codes = rows.Select(currency).Distinct(StringComparer.OrdinalIgnoreCase).Take(2).ToList();
        return codes.Count == 1 ? codes[0] : null;
    }

    public static bool Mixed<T>(IEnumerable<T> rows, Func<T, string> currency) =>
        rows.Select(currency).Distinct(StringComparer.OrdinalIgnoreCase).Skip(1).Any();
}
public sealed record StandaloneSalesInvoiceWriteRequest(Guid RequestId, Guid CustomerId, Guid WarehouseId, DateOnly InvoiceDate, IReadOnlyList<SalesQuoteLineWriteRequest> Lines, IReadOnlyDictionary<string, string?>? CustomFields = null, SalesInvoiceEDocumentFields? EDocument = null, string? AccountingProfileCode = null, SalesInvoiceType InvoiceType = SalesInvoiceType.Wholesale, string? Notes = null, Guid? ProjectId = null);
public sealed record CustomerCollectionWriteRequest(Guid RequestId, DateOnly CollectionDate, decimal Amount, string PaymentMethod, string? Reference = null, Guid? FinancialAccountId = null);
public sealed record CustomerCollectionSummary(Guid Id, string Code, Guid CustomerId, string CustomerName,
    Guid SalesInvoiceId, string InvoiceCode, DateOnly CollectionDate, decimal Amount, string CurrencyCode,
    string PaymentMethod, string? Reference, CustomerCollectionStatus Status, DateTimeOffset CreatedAt,
    Guid? FinancialAccountId = null, string? FinancialAccountName = null);
public sealed record SalesReturnLineWriteRequest(Guid SalesInvoiceLineId, decimal Quantity, string? UnitCode = null, Guid? StorageLocationId = null);
public sealed record SalesReturnWriteRequest(Guid RequestId, Guid WarehouseId, DateOnly ReturnDate, IReadOnlyList<SalesReturnLineWriteRequest> Lines);
public sealed record SalesReturnLineView(Guid SalesInvoiceLineId, int OrderLineNumber, string StockCode, string StockName,
    string UnitCode, decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent,
    decimal LineSubtotal, decimal DiscountAmount, decimal TaxAmount, decimal LineTotal,
    decimal? EnteredQuantity = null, string? EnteredUnitCode = null, Guid? StorageLocationId = null);
public sealed record SalesReturnSummary(Guid Id, string Code, Guid SalesInvoiceId, string InvoiceCode, Guid WarehouseId,
    string WarehouseName, DateOnly ReturnDate, SalesReturnStatus Status, decimal GrandTotal, int LineCount,
    DateTimeOffset CreatedAt, IReadOnlyList<SalesReturnLineView> Lines);
public sealed record PurchaseOrderWriteRequest(string? Code, Guid SupplierId, DateOnly OrderDate, string CurrencyCode,
    string? Notes, IReadOnlyList<SalesQuoteLineWriteRequest> Lines, IReadOnlyDictionary<string, string?>? CustomFields = null,
    DateOnly? ExpectedReceiptDate = null, Guid? TargetWarehouseId = null, Guid? ProjectId = null);
public sealed record PurchaseRequestLineWriteRequest(Guid StockItemId, decimal Quantity, string? UnitCode = null, decimal? EstimatedUnitPrice = null);
public sealed record PurchaseRequestWriteRequest(string Code, DateOnly RequestDate, DateOnly? NeededByDate,
    string Description, IReadOnlyList<PurchaseRequestLineWriteRequest> Lines, IReadOnlyDictionary<string, string?>? CustomFields = null, Guid? ProjectId = null, Guid? PreferredSupplierId = null)
{
    public string? ExpectedRevision { get; init; }
}
public sealed record PurchaseRequestCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record PurchaseRequestCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label, CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record PurchaseRequestCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record PurchaseRequestCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record PurchaseRequestCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record PurchaseRequestCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record PurchaseRequestCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record PurchaseRequestCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record PurchaseRequestCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record PurchaseRequestDecisionRequest(bool Approved, string? Note);
public sealed record PurchaseSupplierQuoteLineWriteRequest(int RequestLineNumber, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent = 20);
public sealed record PurchaseSupplierQuoteWriteRequest(string Code, Guid SupplierId, DateOnly QuoteDate, DateOnly? ValidUntil,
    string? Notes, IReadOnlyList<PurchaseSupplierQuoteLineWriteRequest> Lines, IReadOnlyDictionary<string, string?>? CustomFields = null);
/// <summary>Talep olmadan doğrudan girilen tedarikçi teklifinin satırı; miktar stok kartının temel birimindedir.</summary>
public sealed record PurchaseSupplierQuoteStandaloneLineWriteRequest(Guid StockItemId, decimal Quantity, decimal UnitPrice, decimal DiscountPercent = 0, decimal VatPercent = 20);
public sealed record PurchaseSupplierQuoteStandaloneWriteRequest(string Code, Guid SupplierId, DateOnly QuoteDate, DateOnly? ValidUntil,
    string? Notes, IReadOnlyList<PurchaseSupplierQuoteStandaloneLineWriteRequest> Lines, IReadOnlyDictionary<string, string?>? CustomFields = null);
public sealed record PurchaseSupplierQuoteCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record PurchaseSupplierQuoteCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record PurchaseSupplierQuoteCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record PurchaseSupplierQuoteCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record PurchaseSupplierQuoteCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record PurchaseSupplierQuoteCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record PurchaseSupplierQuoteCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record PurchaseSupplierQuoteCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record PurchaseSupplierQuoteCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record PurchaseSupplierQuoteLineView(int RequestLineNumber, string StockCode, string StockName, string UnitCode,
    decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent, decimal LineSubtotal,
    decimal DiscountAmount, decimal TaxAmount, decimal LineTotal);
public sealed record PurchaseSupplierQuoteSummary(Guid Id, Guid? PurchaseRequestId, string? RequestCode, string Code, Guid SupplierId,
    string SupplierName, DateOnly QuoteDate, DateOnly? ValidUntil, string CurrencyCode, PurchaseSupplierQuoteStatus Status,
    decimal GrandTotal, int LineCount, DateTimeOffset CreatedAt);
public sealed record PurchaseSupplierQuoteView(Guid Id, Guid? PurchaseRequestId, string? RequestCode, string Code, Guid SupplierId,
    string SupplierName, DateOnly QuoteDate, DateOnly? ValidUntil, string CurrencyCode, PurchaseSupplierQuoteStatus Status,
    decimal Subtotal, decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal, string? Notes, DateTimeOffset CreatedAt,
    IReadOnlyList<PurchaseSupplierQuoteLineView> Lines, string BaseCurrencyCode = "TRY", decimal? ComparableGrandTotal = null,
    decimal? AppliedExchangeRate = null, DateOnly? AppliedRateDate = null,
    IReadOnlyList<PurchaseSupplierQuoteCustomFieldValueView>? CustomFields = null);
public sealed record TenantCurrencySettingsView(string BaseCurrencyCode);
public sealed record TenantCurrencySettingsWriteRequest(string BaseCurrencyCode);
public sealed record TenantExchangeRateWriteRequest(string CurrencyCode, DateOnly RateDate, decimal Rate, string? Source = null);
public sealed record TenantExchangeRateView(Guid Id, string CurrencyCode, DateOnly RateDate, int Revision, decimal Rate,
    string? Source, DateTimeOffset CreatedAt);
public sealed record FxExposureLineView(string Direction, Guid InvoiceId, string InvoiceCode, string CounterpartyName,
    DateOnly InvoiceDate, string CurrencyCode, decimal OutstandingAmount, decimal? InvoiceDateRate, decimal? CurrentRate,
    decimal? HistoricalBaseAmount, decimal? CurrentBaseAmount, decimal? EstimatedChangeBase);
public sealed record FxExposureCurrencySummary(string Direction, string CurrencyCode, int InvoiceCount, decimal OutstandingAmount,
    decimal? HistoricalBaseAmount, decimal? CurrentBaseAmount, decimal? EstimatedChangeBase, int UnconvertedInvoiceCount);
public sealed record FxExposureReport(string BaseCurrencyCode, DateOnly AsOfDate, IReadOnlyList<FxExposureCurrencySummary> Summaries,
    IReadOnlyList<FxExposureLineView> Invoices);
public sealed record FxRevaluationCreateRequest(DateOnly AsOfDate);
public sealed record FxRevaluationVoucherLineView(Guid Id, FxRevaluationDirection Direction, Guid InvoiceId, string InvoiceCode,
    string CounterpartyName, string CurrencyCode, decimal OutstandingAmount, decimal InvoiceDateRate, decimal ClosingRate,
    decimal PreviousAdjustmentBase, decimal TargetAdjustmentBase, decimal AdjustmentBase, string DebitAccount,
    string CreditAccount, decimal DebitBaseAmount, decimal CreditBaseAmount);
public sealed record FxRevaluationVoucherView(Guid Id, string Code, DateOnly AsOfDate, string BaseCurrencyCode,
    DateTimeOffset CreatedAt, Guid? CreatedByUserId, decimal TotalDebit, decimal TotalCredit,
    IReadOnlyList<FxRevaluationVoucherLineView> Lines);
public sealed record LedgerAccountWriteRequest(string Code, string Name, bool IsActive = true, string? StatementSection = null,
    string? AccountType = null, string? NormalBalance = null, string? CurrencyCode = null,
    string? IfrsAccountCode = null, string? IfrsAccountName = null, string? IfrsStatementSection = null);
public sealed record LedgerAccountView(Guid Id, string Code, string Name, bool IsActive, string StatementSection, bool HasMovements = false,
    string AccountType = "Unclassified", string NormalBalance = "Both", string? CurrencyCode = null,
    string? IfrsAccountCode = null, string? IfrsAccountName = null, string IfrsStatementSection = "Unclassified")
{
    /// <summary>Tek Düzen hesap sınıfı (kodun ilk karakteri, 1–9) for the class filter; outside the constructor, so only the finans.* operations declare it.</summary>
    public string AccountClass => LedgerAccountRules.AccountClass(Code);
}
public sealed record AccountingRuleProfileWriteRequest(string ProfileCode, string Name, string JurisdictionCode,
    string ReportingStandard, string BaseCurrencyCode, int FiscalYearStartMonth, DateOnly EffectiveFrom,
    DateOnly? EffectiveTo, string ParametersJson, string? OfficialSourceUrl = null, bool IsActive = true);
public sealed record AccountingRuleProfileView(Guid Id, string ProfileCode, string Name, string JurisdictionCode,
    string ReportingStandard, string BaseCurrencyCode, int FiscalYearStartMonth, DateOnly EffectiveFrom,
    DateOnly? EffectiveTo, string ParametersJson, string OfficialSourceUrl, bool IsActive, DateTimeOffset UpdatedAt)
{
    // Display members outside the constructor: only satinalma.faturaGirisi.mevzuatProfilleri declares them.
    public bool HasTaxRules => PurchasingDisplay.HasTaxRules(ParametersJson);
    public bool IsDefaultForDocuments => PurchasingDisplay.IsDefaultForDocuments(ParametersJson);
}
public sealed record AccountingTaxPreviewRequest(decimal TaxableAmount, DateOnly DocumentDate, string OperationType = "Sales");
public sealed record AccountingTaxPreviewLine(string Code, string Name, decimal Rate, string Treatment,
    string CalculationBase, decimal TaxableAmount, decimal Amount);
public sealed record AccountingTaxPreviewView(string ProfileCode, string JurisdictionCode, string CurrencyCode,
    decimal TaxableAmount, decimal AdditiveTaxTotal, decimal WithholdingTotal, decimal PayableAmount,
    IReadOnlyList<AccountingTaxPreviewLine> Taxes);
public sealed record TenantBudgetLineWriteRequest(Guid AccountId, DateOnly PeriodStart, decimal PlannedAmount, string? Notes = null);
public sealed record TenantBudgetPlanWriteRequest(string Name, int FiscalYear, IReadOnlyList<TenantBudgetLineWriteRequest> Lines,
    string CurrencyCode = "TRY", int Revision = 0);
public sealed record TenantBudgetPlanLineView(Guid Id, Guid AccountId, string AccountCode, string AccountName, string StatementSection,
    DateOnly PeriodStart, decimal PlannedAmount, decimal ActualAmount, decimal? Variance, string? Notes);
public sealed record TenantBudgetPlanSummary(Guid Id, string Name, int FiscalYear, string CurrencyCode, string BaseCurrencyCode, TenantBudgetPlanStatus Status,
    int LineCount, decimal PlannedTotal, decimal ActualTotal, DateTimeOffset CreatedAt, Guid CreatedByUserId,
    Guid? ApprovedByUserId, DateTimeOffset? ApprovedAt, int Revision);
public sealed record TenantBudgetPlanView(TenantBudgetPlanSummary Plan, IReadOnlyList<TenantBudgetPlanLineView> Lines);
public sealed record LedgerMappingWriteRequest(string MappingKey, Guid AccountId);
public sealed record LedgerMappingView(string MappingKey, string Label, Guid? AccountId, string? AccountCode, string? AccountName);
public sealed record JournalEntryLineView(int LineNumber, Guid AccountId, string AccountCode, string AccountName,
    string Description, decimal Debit, decimal Credit);
public sealed record JournalEntryView(Guid Id, string Code, DateOnly EntryDate, string Description, string SourceType,
    Guid SourceId, DateTimeOffset CreatedAt, decimal TotalDebit, decimal TotalCredit, IReadOnlyList<JournalEntryLineView> Lines, bool IsReversed = false, string AccountingBasis = "TDHP")
{
    // Members outside the constructor: the reversal rule stays in JournalReversalRules (shared with the reverse handler).
    public bool IsSourced => JournalReversalRules.IsSourced(SourceType);
    public bool IsReversal => JournalReversalRules.IsReversal(SourceType);
    public bool CanReverse => JournalReversalRules.CanReverse(SourceType, IsReversed);
    public string SourceLabel => JournalReversalRules.SourceLabel(SourceType);
    /// <summary>The entry that reversed this one (fiş zinciri), set by the single-entry read.</summary>
    public Guid? ReversedByEntryId { get; init; }
    public string? ReversedByEntryCode { get; init; }
    /// <summary>For a reversal entry: the code of the entry it reverses, set by the single-entry read.</summary>
    public string? ReversalOfEntryCode { get; init; }
}
/// <summary>A journal entry list row: the former anonymous projection's wire names plus the reversal flags.</summary>
public sealed record JournalEntryListItem(Guid Id, string Code, DateOnly EntryDate, string Description, string SourceType, Guid SourceId,
    DateTimeOffset CreatedAt, string AccountingBasis, decimal TotalDebit, decimal TotalCredit, bool IsReversed = false)
{
    public bool IsSourced => JournalReversalRules.IsSourced(SourceType);
    public bool IsReversal => JournalReversalRules.IsReversal(SourceType);
    public bool CanReverse => JournalReversalRules.CanReverse(SourceType, IsReversed);
    public string SourceLabel => JournalReversalRules.SourceLabel(SourceType);
}
public sealed record JournalEntryPage(IReadOnlyList<JournalEntryListItem> Items, int Page, int PageSize, int Total)
{
    /// <summary>Same as <see cref="Total"/>: the page runtime reads the top-level <c>totalCount</c> (G-F9).</summary>
    public int TotalCount => Total;
}
public sealed record JournalTransferRequest(string SourceType, Guid SourceId);
public sealed record ManualJournalEntryWriteRequest(DateOnly EntryDate, string Description, IReadOnlyList<ManualJournalLineWriteRequest> Lines, string AccountingBasis = "TDHP", Guid? ProjectId = null);
/// <summary>An empty line description takes the entry description (G-F5); an omitted side is 0.</summary>
public sealed record ManualJournalLineWriteRequest(Guid AccountId, string? Description = null, decimal Debit = 0m, decimal Credit = 0m);
public sealed record ManualJournalEntryReverseRequest(DateOnly EntryDate, string Reason);
public sealed record PurchaseRequestOrderLineRequest(int LineNumber, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent = 20);
public sealed record PurchaseRequestOrderWriteRequest(string Code, Guid SupplierId, DateOnly OrderDate, string? Notes,
    IReadOnlyList<PurchaseRequestOrderLineRequest> Lines, Guid? SupplierQuoteId = null, IReadOnlyDictionary<string, string?>? CustomFields = null,
    DateOnly? ExpectedReceiptDate = null, Guid? TargetWarehouseId = null, Guid? ProjectId = null);
public sealed record PurchaseRequestLineView(int LineNumber, Guid StockItemId, string StockCode, string StockName,
    string UnitCode, decimal Quantity, decimal? EstimatedUnitPrice = null, string? EstimatedPriceUnitCode = null);
public sealed record PurchaseRequestSummary(Guid Id, string Code, DateOnly RequestDate, DateOnly? NeededByDate,
    string Description, Guid RequestedByUserId, string RequestedByName, PurchaseRequestStatus Status,
    Guid? ReviewedByUserId, string? ReviewedByName, string? ReviewNote, DateTimeOffset CreatedAt,
    DateTimeOffset? ReviewedAt, int LineCount, Guid? PurchaseOrderId, string? PurchaseOrderCode, Guid? PreferredSupplierId = null, string? PreferredSupplierName = null)
{
    // Display members outside the constructor (see InventoryTransactionView): only the satinalma.talep.* operations declare them.

    /// <summary>Supplier quotes of the request; set by the request list only, null elsewhere.</summary>
    public int? QuoteCount { get; init; }
    public Guid? ProjectId { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectName { get; init; }

    /// <summary>Days until the need date (negative once past) while the request is open; null otherwise.</summary>
    public int? NeededByDays => PurchasingDisplay.NeededByDays(Status, NeededByDate, PurchasingDisplay.Today);
}
public sealed record PurchaseRequestView(Guid Id, string Code, DateOnly RequestDate, DateOnly? NeededByDate,
    string Description, Guid RequestedByUserId, string RequestedByName, PurchaseRequestStatus Status,
    Guid? ReviewedByUserId, string? ReviewedByName, string? ReviewNote, DateTimeOffset CreatedAt,
    DateTimeOffset? ReviewedAt, IReadOnlyList<PurchaseRequestLineView> Lines, Guid? PurchaseOrderId, string? PurchaseOrderCode,
    IReadOnlyList<PurchaseRequestCustomFieldValueView>? CustomFields = null, Guid? PreferredSupplierId = null, string? PreferredSupplierName = null)
{
    public bool CanEdit { get; init; }
    public string? EditRevision { get; init; }
    public Guid? ProjectId { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectName { get; init; }
    /// <summary>Days until the need date (negative once past) while the request is open; null otherwise.</summary>
    public int? NeededByDays => PurchasingDisplay.NeededByDays(Status, NeededByDate, PurchasingDisplay.Today);
}
public sealed record PurchaseRequestPage(IReadOnlyList<PurchaseRequestSummary> Items, int Page, int PageSize, int TotalCount);
public sealed record PurchaseOrderLineView(int LineNumber, Guid StockItemId, string StockCode, string StockName, string UnitCode,
    decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent, decimal LineSubtotal,
    decimal DiscountAmount, decimal TaxAmount, decimal LineTotal, decimal ReceivedQuantity, decimal RemainingQuantity)
{
    // Members outside the constructor: declared by satinalma.siparis.satirlari (also the receipt line grid's fill source).

    /// <summary>The line number under the receipt line's own field name (<c>lines[].orderLineNumber</c>).</summary>
    public int OrderLineNumber => LineNumber;

    /// <summary>The stock card's lot/serial tracking; set by the single order read only, null elsewhere.</summary>
    public InventoryTrackingMode? TrackingMode { get; init; }
}
/// <summary>
/// A purchase invoice line with the quantity still returnable: invoiced minus the lines of posted supplier returns, the
/// same rule as <c>POST /api/purchasing/invoices/{id}/returns</c> (base unit quantities).
/// </summary>
public sealed record PurchaseInvoiceReturnableLineView(Guid PurchaseInvoiceLineId, int OrderLineNumber, Guid StockItemId,
    string StockCode, string StockName, string UnitCode, decimal InvoicedQuantity, decimal ReturnedQuantity,
    decimal RemainingQuantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent);
public sealed record PurchaseOrderSummary(Guid Id, string Code, Guid SupplierId, string SupplierName, DateOnly OrderDate,
    string CurrencyCode, PurchaseOrderStatus Status, decimal GrandTotal, int LineCount, DateTimeOffset CreatedAt,
    DateOnly? ExpectedReceiptDate = null, Guid? TargetWarehouseId = null)
{
    // Display members outside the constructor (see InventoryTransactionView): only the satinalma.siparis.* operations declare them.

    /// <summary>Ordered quantity summed over the lines; set by the order list only, null elsewhere.</summary>
    public decimal? OrderedQuantity { get; init; }

    /// <summary>Quantity received by posted receipts, summed over the lines; set by the order list only, null elsewhere.</summary>
    public decimal? ReceivedQuantity { get; init; }
    public Guid? ProjectId { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectName { get; init; }

    public decimal? ReceivedPercent => PurchasingDisplay.ReceivedPercent(OrderedQuantity, ReceivedQuantity);
    public bool IsOverdue => PurchasingDisplay.IsOrderOverdue(Status, ExpectedReceiptDate, PurchasingDisplay.Today);
    public int DelayDays => PurchasingDisplay.OrderDelayDays(Status, ExpectedReceiptDate, PurchasingDisplay.Today);
}
public sealed record PurchaseOrderCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record PurchaseOrderCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record PurchaseOrderCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record PurchaseOrderCustomFieldValueRevisionView(Guid Id, Guid DefinitionId, string Code, string Label, string? PreviousValue, string? NewValue, int DefinitionVersion, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record PurchaseOrderCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record PurchaseOrderCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
public sealed record PurchaseOrderCustomFieldRestoreRequest(int Version, bool Confirmation);
public sealed record PurchaseOrderCustomFieldValuesWriteRequest(IReadOnlyDictionary<string, string?>? Values);
public sealed record PurchaseOrderCustomFieldValueRestoreRequest(bool Confirmation);
public sealed record PurchaseOrderView(Guid Id, string Code, Guid SupplierId, string SupplierName, DateOnly OrderDate,
    string CurrencyCode, PurchaseOrderStatus Status, decimal Subtotal, decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal,
    string? Notes, DateTimeOffset CreatedAt, IReadOnlyList<PurchaseOrderLineView> Lines,
    IReadOnlyList<PurchaseReceiptSummary> Receipts, IReadOnlyList<PurchaseOrderCustomFieldValueView>? CustomFields = null,
    DateOnly? ExpectedReceiptDate = null, Guid? TargetWarehouseId = null)
{
    public Guid? ProjectId { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectName { get; init; }
    // Display members outside the constructor, computed from the lines and receipts of this view (satinalma.siparis.getir).
    public decimal OrderedQuantity => Lines.Sum(x => x.Quantity);
    public decimal ReceivedQuantity => Lines.Sum(x => x.ReceivedQuantity);
    public decimal? ReceivedPercent => PurchasingDisplay.ReceivedPercent(OrderedQuantity, ReceivedQuantity);
    public bool IsOverdue => PurchasingDisplay.IsOrderOverdue(Status, ExpectedReceiptDate, PurchasingDisplay.Today);
    public int DelayDays => PurchasingDisplay.OrderDelayDays(Status, ExpectedReceiptDate, PurchasingDisplay.Today);
    public int PostedReceiptCount => Receipts.Count(x => x.Status == PurchaseReceiptStatus.Posted);

    /// <summary>Posted receipts with an active (posted) invoice.</summary>
    public int InvoicedReceiptCount => Receipts.Count(x => x.Status == PurchaseReceiptStatus.Posted && x.Invoice is { Status: PurchaseInvoiceStatus.Posted });
}
public sealed record PurchaseOrderPage(IReadOnlyList<PurchaseOrderSummary> Items, int Page, int PageSize, int TotalCount);
public sealed record PurchaseReceiptLineWriteRequest(int OrderLineNumber, decimal Quantity, string? UnitCode = null,
    IReadOnlyList<InventoryTrackingAllocationRequest>? Tracking = null, Guid? StorageLocationId = null,
    decimal? UnitPrice = null, decimal? DiscountPercent = null, decimal? VatPercent = null, bool? IsFreeOfCharge = null)
{
    public DeliveryLinePriceInput Price => new(UnitPrice, DiscountPercent, VatPercent, IsFreeOfCharge);
}
public sealed record PurchaseReceiptWriteRequest(Guid RequestId, Guid WarehouseId, DateOnly ReceiptDate,
    IReadOnlyList<PurchaseReceiptLineWriteRequest> Lines, IReadOnlyDictionary<string, string?>? CustomFields = null,
    IReadOnlyList<PurchaseReceiptTrackingAllocationWriteRequest>? TrackingAllocations = null, Guid? ProjectId = null);
public sealed record PurchaseReceiptTrackingAllocationWriteRequest(int OrderLineNumber, string TrackingCode, decimal Quantity, DateOnly? ExpiryDate = null);
public sealed record PurchaseReceiptCustomFieldDefinitionView(Guid Id, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int Version, bool IsRequired, bool IsActive);
public sealed record PurchaseReceiptCustomFieldDefinitionRevisionView(Guid Id, Guid DefinitionId, int Version, string Code, string Label,
    CustomFieldDataType DataType, int MaxLength, bool IsRequired, bool IsActive, string ChangeKind, Guid? ChangedByUserId, DateTimeOffset CreatedAt);
public sealed record PurchaseReceiptCustomFieldValueView(Guid DefinitionId, string Code, string Label, CustomFieldDataType DataType, int MaxLength, int DefinitionVersion, bool IsRequired, string Value, string? OptionsJson = null)
{
    public bool Unmatched => DataType == AIERP.Platform.Domain.CustomFieldDataType.Choice && !string.IsNullOrEmpty(Value) && !IsChoice(Value, OptionsJson);
    private static bool IsChoice(string value, string? options)
    {
        try { return (System.Text.Json.JsonSerializer.Deserialize<string[]>(options ?? "[]") ?? []).Contains(value, StringComparer.Ordinal); }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
public sealed record PurchaseReceiptCustomFieldCreateRequest(string? Code, string? Label, CustomFieldDataType DataType, int MaxLength = 200, bool IsRequired = false);
public sealed record PurchaseReceiptCustomFieldUpdateRequest(string? Label, int MaxLength, bool? IsRequired = null);
/// <summary>
/// Receipt line. Prices are per entered unit in the PO currency; <c>CostPending</c> marks a free / unpriced line whose stock movement
/// carries a provisional weighted-average cost until the purchase invoice is posted (the movement itself is never revalued).
/// </summary>
public sealed record PurchaseReceiptLineView(int OrderLineNumber, Guid StockItemId, string StockCode, string StockName,
    string UnitCode, decimal Quantity, IReadOnlyList<InventoryTrackingAllocationView>? Tracking = null,
    decimal? EnteredQuantity = null, string? EnteredUnitCode = null, Guid? StorageLocationId = null,
    decimal? UnitPrice = null, decimal? DiscountPercent = null, decimal? VatPercent = null, bool IsFreeOfCharge = false,
    decimal? LineNetAmount = null, decimal? LineVatAmount = null, decimal? LineTotal = null, decimal? OrderUnitPrice = null,
    bool CostPending = false);
public sealed record PurchaseReceiptSummary(Guid Id, string Code, Guid PurchaseOrderId, string PurchaseOrderCode,
    Guid WarehouseId, string WarehouseName, DateOnly ReceiptDate, PurchaseReceiptStatus Status, int LineCount,
    DateTimeOffset CreatedAt, IReadOnlyList<PurchaseReceiptLineView>? Lines = null, PurchaseInvoiceSummary? Invoice = null,
    IReadOnlyList<PurchaseReceiptCustomFieldValueView>? CustomFields = null,
    string? CurrencyCode = null, decimal? PricedNetTotal = null, decimal? PricedVatTotal = null, decimal? PricedGrandTotal = null,
    int? FreeLineCount = null, int? UnpricedLineCount = null, string? PricingState = null, Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);
public sealed record PurchaseReceiptPage(IReadOnlyList<PurchaseReceiptSummary> Items, int Page, int PageSize, int TotalCount);
public sealed record PurchaseInvoiceCreateRequest(string Code, DateOnly InvoiceDate, Guid? ProviderInvoiceUuid = null,
    string? ProviderScenario = null, string? ProviderInvoiceTypeCode = null, string? ProviderSenderAlias = null,
    string? AccountingProfileCode = null, IReadOnlyList<PurchaseInvoiceLinePriceRequest>? Lines = null, Guid? ProjectId = null);
/// <summary>
/// Optional invoice price of a receipt line (per entered unit of the receipt line, PO currency). Omitted fields fall back to the
/// receipt line, then the PO line. Free / unpriced receipt lines need a unit price here (0 is allowed).
/// </summary>
public sealed record PurchaseInvoiceLinePriceRequest(int OrderLineNumber, decimal? UnitPrice = null, decimal? DiscountPercent = null, decimal? VatPercent = null)
{
    public DeliveryLinePriceInput Price => new(UnitPrice, DiscountPercent, VatPercent);
}
public sealed record PurchaseInvoiceLineView(Guid Id, Guid? PurchaseReceiptLineId, int OrderLineNumber, string StockCode,
    string StockName, string UnitCode, decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent,
    decimal LineSubtotal, decimal DiscountAmount, decimal TaxAmount, decimal LineTotal, Guid StockItemId, string TaxBreakdownJson = "[]");
public sealed record SupplierPaymentSummary(Guid Id, string Code, Guid PurchaseInvoiceId, string InvoiceCode,
    DateOnly PaymentDate, decimal Amount, string CurrencyCode, string PaymentMethod, string? Reference,
    SupplierPaymentStatus Status, DateTimeOffset CreatedAt, Guid? FinancialAccountId = null, string? FinancialAccountName = null);
public sealed record SupplierReturnLineWriteRequest(Guid PurchaseInvoiceLineId, decimal Quantity, string? UnitCode = null, Guid? StorageLocationId = null);
public sealed record SupplierReturnWriteRequest(Guid RequestId, Guid WarehouseId, DateOnly ReturnDate,
    IReadOnlyList<SupplierReturnLineWriteRequest> Lines);
public sealed record SupplierReturnLineView(Guid PurchaseInvoiceLineId, int OrderLineNumber, string StockCode, string StockName,
    string UnitCode, decimal Quantity, decimal UnitPrice, decimal DiscountPercent, decimal VatPercent,
    decimal LineSubtotal, decimal DiscountAmount, decimal TaxAmount, decimal LineTotal,
    decimal? EnteredQuantity = null, string? EnteredUnitCode = null, Guid? StorageLocationId = null);
public sealed record SupplierReturnSummary(Guid Id, string Code, Guid PurchaseInvoiceId, string InvoiceCode,
    Guid WarehouseId, string WarehouseName, DateOnly ReturnDate, SupplierReturnStatus Status, decimal GrandTotal,
    int LineCount, DateTimeOffset CreatedAt, IReadOnlyList<SupplierReturnLineView> Lines);
public sealed record PurchaseInvoiceSummary(Guid Id, string Code, Guid? PurchaseReceiptId, string? ReceiptCode,
    Guid PurchaseOrderId, string PurchaseOrderCode, Guid SupplierId, string SupplierName, DateOnly InvoiceDate,
    DateOnly DueDate, string CurrencyCode, PurchaseInvoiceStatus Status, decimal GrandTotal, decimal PaidAmount, decimal OutstandingAmount,
    int LineCount, DateTimeOffset CreatedAt, Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null)
{
    // Display members outside the constructor (see InventoryTransactionView): only the satinalma.* operations declare them.
    public string PaymentState => PurchasingDisplay.PaymentState(Status, DueDate, PaidAmount, OutstandingAmount, PurchasingDisplay.Today);
    public int OverdueDays => PurchasingDisplay.OverdueDays(Status, DueDate, OutstandingAmount, PurchasingDisplay.Today);
    public decimal? DisplayOutstanding => PurchasingDisplay.DisplayOutstanding(Status, OutstandingAmount);
}
public sealed record PurchaseInvoiceView(Guid Id, string Code, Guid? PurchaseReceiptId, string? ReceiptCode,
    Guid PurchaseOrderId, string PurchaseOrderCode, Guid SupplierId, string SupplierName, DateOnly InvoiceDate,
    DateOnly DueDate, string CurrencyCode, PurchaseInvoiceStatus Status, decimal Subtotal, decimal DiscountTotal, decimal TaxTotal,
    decimal GrandTotal, decimal PaidAmount, decimal OutstandingAmount, DateTimeOffset CreatedAt,
    IReadOnlyList<PurchaseInvoiceLineView> Lines, IReadOnlyList<SupplierPaymentSummary> Payments,
    IReadOnlyList<SupplierReturnSummary>? Returns = null, Guid? ProviderInvoiceUuid = null,
    string? ProviderScenario = null, string? ProviderInvoiceTypeCode = null, string? ProviderSenderAlias = null,
    string? AccountingProfileCode = null, string TaxBreakdownJson = "[]")
{
    public Guid? ProjectId { get; init; }
    public string? ProjectCode { get; init; }
    public string? ProjectName { get; init; }
    // Display members outside the constructor: only satinalma.fatura.getir declares them.
    public string PaymentState => PurchasingDisplay.PaymentState(Status, DueDate, PaidAmount, OutstandingAmount, PurchasingDisplay.Today);
    public int OverdueDays => PurchasingDisplay.OverdueDays(Status, DueDate, OutstandingAmount, PurchasingDisplay.Today);
    public decimal? DisplayOutstanding => PurchasingDisplay.DisplayOutstanding(Status, OutstandingAmount);
}
public sealed record PurchaseInvoicePage(IReadOnlyList<PurchaseInvoiceSummary> Items, int Page, int PageSize, int TotalCount);
public sealed record SupplierPaymentWriteRequest(Guid RequestId, DateOnly PaymentDate, decimal Amount,
    string PaymentMethod, string? Reference = null, Guid? FinancialAccountId = null);
public sealed record FinancialAccountWriteRequest(string Code, string Name, FinancialAccountType Type, string CurrencyCode, decimal OpeningBalance = 0m);
public sealed record FinancialAccountMovementWriteRequest(Guid RequestId, DateOnly TransactionDate, FinancialDirection Direction,
    decimal Amount, string Description, string? Reference = null, CashFlowCategory CashFlowCategory = CashFlowCategory.Unclassified, Guid? ProjectId = null);
public sealed record CashFlowCategoryUpdateRequest(CashFlowCategory CashFlowCategory);
public sealed record FinancialAccountTransferWriteRequest(Guid RequestId, Guid FromAccountId, Guid ToAccountId,
    DateOnly TransferDate, decimal Amount, string? Reference = null, string Description = "Hesaplar arası transfer", decimal ExchangeRate = 1m, Guid? ProjectId = null);
public sealed record FinancialAccountSummary(Guid Id, string Code, string Name, FinancialAccountType Type, string CurrencyCode,
    bool IsActive, decimal Balance, int TransactionCount, DateTimeOffset CreatedAt);
/// <summary>Summary cards of the cash/bank list. TotalBalance is set only when every account has the same currency (CurrencyCode).</summary>
public sealed record FinancialAccountListSummary(int AccountCount, int ActiveCount, int InactiveCount, int NegativeBalanceCount,
    int CurrencyCount, decimal? TotalBalance, string? CurrencyCode);
public sealed record FinancialAccountTransferSummary(Guid Id, string Code, Guid FromAccountId, string FromAccountName,
    Guid ToAccountId, string ToAccountName, string CurrencyCode, DateOnly TransferDate, decimal Amount,
    string? Reference, string Description, FinancialTransferStatus Status, DateTimeOffset CreatedAt,
    string? ToCurrencyCode = null, decimal? DestinationAmount = null, decimal? ExchangeRate = null);
public sealed record BankStatementLineImportRequest(DateOnly TransactionDate, decimal SignedAmount, string Description,
    string? Reference = null, string? ExternalId = null);
public sealed record BankStatementImportRequest(Guid RequestId, DateOnly StartDate, DateOnly EndDate,
    decimal OpeningBalance, decimal ClosingBalance, IReadOnlyList<BankStatementLineImportRequest> Lines);
public sealed record BankStatementMatchRequest(Guid FinancialAccountTransactionId);
public sealed record BankStatementSummary(Guid Id, string Code, Guid AccountId, string AccountName, string CurrencyCode,
    DateOnly StartDate, DateOnly EndDate, decimal OpeningBalance, decimal ClosingBalance, int LineCount,
    int MatchedLineCount, BankStatementStatus Status, DateTimeOffset CreatedAt);
public sealed record BankStatementLineView(Guid Id, int LineNumber, string? ExternalId, DateOnly TransactionDate,
    FinancialDirection Direction, decimal Amount, string Description, string? Reference, Guid? FinancialAccountTransactionId,
    bool IsBookEntryCreated, DateTimeOffset? MatchedAt);
public sealed record BankStatementUnmatchedMovementView(Guid Id, DateOnly TransactionDate, FinancialDirection Direction,
    decimal Amount, string CurrencyCode, string Description, string? Reference, string? SourceType, string? SourceCode);
public sealed record BankStatementDetail(Guid Id, string Code, Guid AccountId, string AccountName, string CurrencyCode,
    DateOnly StartDate, DateOnly EndDate, decimal OpeningBalance, decimal ClosingBalance, BankStatementStatus Status,
    DateTimeOffset CreatedAt, IReadOnlyList<BankStatementLineView> Lines);
public sealed record FinancialAccountTransactionView(Guid Id, DateOnly TransactionDate, FinancialDirection Direction,
    decimal Amount, string CurrencyCode, string Description, string? Reference, string? SourceType, string? SourceCode,
    Guid? ReversalOfId, DateTimeOffset CreatedAt, Guid? TransferId = null, CashFlowCategory CashFlowCategory = CashFlowCategory.Unclassified)
{
    // Members outside the constructor (only the finans.* operations declare them): the void and classification rules of the
    // handlers, so a page binds to flags instead of the Turkish SourceType text.

    /// <summary>Machine code of the source (<see cref="FinancialTransactionSourceKinds"/>), set by the handler.</summary>
    public string SourceKind { get; init; } = FinancialTransactionSourceKinds.Other;
    /// <summary>A linked reversal of this movement exists, set by the handler.</summary>
    public bool IsReversed { get; init; }
    public bool IsReversal => ReversalOfId is not null;
    public decimal? Inflow => Direction == FinancialDirection.Inflow ? Amount : null;
    public decimal? Outflow => Direction == FinancialDirection.Outflow ? Amount : null;
    /// <summary>The movement void accepts it: a manual movement (never a reversal) not reversed yet.</summary>
    public bool CanVoid => SourceKind == FinancialTransactionSourceKinds.Manual && !IsReversed;
    /// <summary>A transfer movement not reversed yet (the transfer void reverses both movements).</summary>
    public bool CanVoidTransfer => SourceKind == FinancialTransactionSourceKinds.Transfer && TransferId is not null && !IsReversed;
    /// <summary>The cash-flow category handler accepts it (it also requires TenantAdmin, which the operation's allowed reflects).</summary>
    public bool CanChangeCashFlow => !IsReversal && TransferId is null && CashFlowCategory is not (CashFlowCategory.InternalTransfer or CashFlowCategory.OpeningBalance);
}
/// <summary>Machine codes of <see cref="FinancialAccountTransactionView.SourceKind"/>, in the account read's precedence order.</summary>
public static class FinancialTransactionSourceKinds
{
    public const string Reversal = "Reversal";
    public const string CustomerCollection = "CustomerCollection";
    public const string SupplierPayment = "SupplierPayment";
    public const string Transfer = "Transfer";
    public const string CreditFacility = "CreditFacility";
    public const string Manual = "Manual";
    public const string Opening = "Opening";
    public const string Other = "Other";
}
public sealed record FinancialAccountDetail(Guid Id, string Code, string Name, FinancialAccountType Type, string CurrencyCode,
    bool IsActive, decimal Balance, DateTimeOffset CreatedAt, IReadOnlyList<FinancialAccountTransactionView> Transactions,
    int TransactionPage = 1, int TransactionPageSize = 50, int TransactionTotalCount = 0)
{
    /// <summary>Same as <see cref="TransactionTotalCount"/>: the page runtime reads the top-level <c>totalCount</c> (G-F9).</summary>
    public int TotalCount => TransactionTotalCount;
    /// <summary>Inflows and outflows of the returned page only (the legacy "Giriş / Çıkış · bu sayfa" boxes).</summary>
    public decimal PageInflow => Transactions.Where(x => x.Direction == FinancialDirection.Inflow).Sum(x => x.Amount);
    public decimal PageOutflow => Transactions.Where(x => x.Direction == FinancialDirection.Outflow).Sum(x => x.Amount);
}

public static class FinancialMovementValidation
{
    public static Dictionary<string, string[]>? Validate(FinancialAccountMovementWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar gönderim anahtarı zorunludur."];
        if (!Enum.IsDefined(request.Direction)) errors["direction"] = ["Hareket yönü Inflow veya Outflow olmalıdır."];
        if (!Enum.IsDefined(request.CashFlowCategory) || request.CashFlowCategory is CashFlowCategory.InternalTransfer or CashFlowCategory.OpeningBalance)
            errors["cashFlowCategory"] = ["Manuel hareket için İşletme, Yatırım, Finansman veya Sınıflandırılmamış seçin."];
        if (request.Amount <= 0 || request.Amount > 9999999999999999.99m || request.Amount != decimal.Round(request.Amount, 2))
            errors["amount"] = ["Tutar pozitif olmalı, decimal(18,2) sınırını aşmamalı ve en fazla iki ondalık basamak içermelidir."];
        if (string.IsNullOrWhiteSpace(request.Description) || request.Description.Trim().Length > 240) errors["description"] = ["Açıklama zorunludur ve en fazla 240 karakter olabilir."];
        if (request.Reference?.Trim().Length > 100) errors["reference"] = ["Referans en fazla 100 karakter olabilir."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(FinancialAccountTransferWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar gönderim anahtarı zorunludur."];
        if (request.FromAccountId == Guid.Empty) errors["fromAccountId"] = ["Kaynak hesap seçilmelidir."];
        if (request.ToAccountId == Guid.Empty || request.ToAccountId == request.FromAccountId) errors["toAccountId"] = ["Hedef hesap kaynak hesaptan farklı olmalıdır."];
        if (request.Amount <= 0 || request.Amount > 9999999999999999.99m || request.Amount != decimal.Round(request.Amount, 2))
            errors["amount"] = ["Tutar pozitif olmalı, decimal(18,2) sınırını aşmamalı ve en fazla iki ondalık basamak içermelidir."];
        if (request.ExchangeRate <= 0 || request.ExchangeRate > 9999999999.99999999m || request.ExchangeRate != decimal.Round(request.ExchangeRate, 8))
            errors["exchangeRate"] = ["Kur pozitif olmalı, decimal(18,8) sınırını aşmamalı ve en fazla sekiz ondalık basamak içermelidir."];
        if (string.IsNullOrWhiteSpace(request.Description) || request.Description.Trim().Length > 240) errors["description"] = ["Açıklama zorunludur ve en fazla 240 karakter olabilir."];
        if (request.Reference?.Trim().Length > 100) errors["reference"] = ["Referans en fazla 100 karakter olabilir."];
        return errors.Count == 0 ? null : errors;
    }
}

public static class BankStatementValidation
{
    public static Dictionary<string, string[]>? Validate(BankStatementImportRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar gönderim anahtarı zorunludur."];
        if (request.StartDate > request.EndDate) errors["endDate"] = ["Ekstre bitiş tarihi başlangıç tarihinden önce olamaz."];
        if (request.OpeningBalance > 9999999999999999.99m || request.OpeningBalance < -9999999999999999.99m || request.OpeningBalance != decimal.Round(request.OpeningBalance, 2))
            errors["openingBalance"] = ["Açılış bakiyesi decimal(18,2) sınırında ve en fazla iki ondalık basamaklı olmalıdır."];
        if (request.ClosingBalance > 9999999999999999.99m || request.ClosingBalance < -9999999999999999.99m || request.ClosingBalance != decimal.Round(request.ClosingBalance, 2))
            errors["closingBalance"] = ["Kapanış bakiyesi decimal(18,2) sınırında ve en fazla iki ondalık basamaklı olmalıdır."];
        if (request.Lines is null || request.Lines.Count > 5000) errors["lines"] = ["Ekstre en fazla 5000 hareket içerebilir."];
        if (request.Lines is not null)
        {
            var externalIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            decimal total = 0m;
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                var prefix = $"lines[{i}]";
                if (line.TransactionDate < request.StartDate || line.TransactionDate > request.EndDate) errors[$"{prefix}.transactionDate"] = ["Hareket tarihi ekstre döneminin içinde olmalıdır."];
                if (line.SignedAmount == 0 || line.SignedAmount > 9999999999999999.99m || line.SignedAmount < -9999999999999999.99m || line.SignedAmount != decimal.Round(line.SignedAmount, 2))
                    errors[$"{prefix}.signedAmount"] = ["Ekstre tutarı sıfır olamaz; decimal(18,2) sınırında ve en fazla iki basamaklı olmalıdır."];
                if (string.IsNullOrWhiteSpace(line.Description) || line.Description.Trim().Length > 240) errors[$"{prefix}.description"] = ["Açıklama zorunludur ve en fazla 240 karakter olabilir."];
                if (line.Reference?.Trim().Length > 100) errors[$"{prefix}.reference"] = ["Referans en fazla 100 karakter olabilir."];
                if (line.ExternalId?.Trim().Length > 100) errors[$"{prefix}.externalId"] = ["Banka hareket kimliği en fazla 100 karakter olabilir."];
                if (!string.IsNullOrWhiteSpace(line.ExternalId) && !externalIds.Add(line.ExternalId.Trim())) errors[$"{prefix}.externalId"] = ["Ekstrede banka hareket kimliği tekrarlanamaz."];
                total += line.SignedAmount;
            }
            if (request.OpeningBalance + total != request.ClosingBalance) errors["closingBalance"] = ["Kapanış bakiyesi açılış bakiyesi ile ekstre hareketlerinin toplamına eşit olmalıdır."];
        }
        return errors.Count == 0 ? null : errors;
    }
}

public static class FinancialAccountValidation
{
    public static Dictionary<string, string[]>? Validate(FinancialAccountWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 40) errors["code"] = ["Hesap kodu zorunludur ve en fazla 40 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length > 120) errors["name"] = ["Hesap adı zorunludur ve en fazla 120 karakter olabilir."];
        if (!Enum.IsDefined(request.Type)) errors["type"] = ["Hesap türü Cash veya Bank olmalıdır."];
        if (request.CurrencyCode?.Trim().Length != 3 || request.CurrencyCode.Any(c => !char.IsAsciiLetter(c))) errors["currencyCode"] = ["Döviz kodu 3 harfli ISO kodu olmalıdır."];
        if (request.OpeningBalance > 9999999999999999.99m || request.OpeningBalance < -9999999999999999.99m || request.OpeningBalance != decimal.Round(request.OpeningBalance, 2))
            errors["openingBalance"] = ["Açılış bakiyesi decimal(18,2) sınırında ve en fazla iki ondalık basamaklı olmalıdır."];
        if (request.Type == FinancialAccountType.Cash && request.OpeningBalance < 0) errors["openingBalance"] = ["Kasa hesabının açılış bakiyesi negatif olamaz."];
        return errors.Count == 0 ? null : errors;
    }
}

/// <summary>Identifier values already stored on a customer card; used so legacy values can be kept unchanged on update.</summary>
public sealed record CustomerStoredIdentifiers(string? TaxNumber, string? IdentityNumber, string? Iban);

public static class CustomerValidation
{
    public const string InvalidVknMessage = "Vergi numarası 10 haneli olmalı ve geçerli bir VKN olmalıdır.";
    public const string InvalidTcknMessage = "T.C. kimlik numarası geçersiz.";
    public const string InvalidIbanMessage = "IBAN geçersiz; ülke kodu, uzunluk ve kontrol basamaklarını kontrol edin.";

    /// <summary>
    /// Validates a customer write. Create and bulk import pass no <paramref name="previous"/> and get every rule.
    /// Update passes the stored identifiers: the VKN/TCKN/IBAN checksum rules then apply only to a field whose
    /// value changes, so cards holding legacy values can still be edited for other fields.
    /// </summary>
    public static Dictionary<string, string[]>? Validate(CustomerWriteRequest request, CustomerStoredIdentifiers? previous = null)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 64)
            errors["code"] = ["Cari kodu zorunludur ve en fazla 64 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length > 200)
            errors["name"] = ["Unvan zorunludur ve en fazla 200 karakter olabilir."];
        if (!Enum.IsDefined(request.Type))
            errors["type"] = ["Cari türü Customer, Supplier, Both, Dealer veya Employee olmalıdır."];
        var taxNumber = TrimToNull(request.TaxNumber);
        if (taxNumber?.Length > 32)
            errors["taxNumber"] = ["Vergi numarası en fazla 32 karakter olabilir."];
        else if (taxNumber is not null && IsTurkishCustomer(request) && Changed(taxNumber, previous?.TaxNumber, previous)
            && !TurkishIdentifierValidation.IsValidVkn(taxNumber))
            errors["taxNumber"] = [InvalidVknMessage];
        if (request.IdentityNumber?.Trim().Length > 11 || (request.IdentityNumber is not null && request.IdentityNumber.Trim().Length > 0 &&
            (request.IdentityNumber.Trim().Length != 11 || request.IdentityNumber.Trim().Any(c => !char.IsAsciiDigit(c)))))
            errors["identityNumber"] = ["T.C. kimlik numarası 11 rakam olmalıdır."];
        else if (TrimToNull(request.IdentityNumber) is { } identityNumber && Changed(identityNumber, previous?.IdentityNumber, previous)
            && !TurkishIdentifierValidation.IsValidTckn(identityNumber))
            errors["identityNumber"] = [InvalidTcknMessage];
        var iban = TurkishIdentifierValidation.NormalizeIban(request.Iban);
        if (iban is not null && Changed(iban, TurkishIdentifierValidation.NormalizeIban(previous?.Iban), previous)
            && !TurkishIdentifierValidation.IsValidIban(iban))
            errors["iban"] = [InvalidIbanMessage];
        if (request.TaxOffice?.Trim().Length > 120)
            errors["taxOffice"] = ["Vergi dairesi en fazla 120 karakter olabilir."];
        if (request.EInvoiceRecipientAlias?.Trim().Length > 255)
            errors["eInvoiceRecipientAlias"] = ["E-Fatura alıcı etiketi en fazla 255 karakter olabilir."];
        if (request.Phone?.Trim().Length > 40 || request.ContactPhone?.Trim().Length > 40) errors["phone"] = ["Telefon numaraları en fazla 40 karakter olabilir."];
        if (request.Email?.Trim().Length > 254 || request.ContactEmail?.Trim().Length > 254) errors["email"] = ["E-posta adresleri en fazla 254 karakter olabilir."];
        if (request.Website?.Trim().Length > 255 || request.ContactName?.Trim().Length > 160) errors["contact"] = ["Web adresi en fazla 255, yetkili kişi adı en fazla 160 karakter olabilir."];
        if (request.PriceListCode?.Trim().Length > 40 || request.ReceivableAccountCode?.Trim().Length > 40 || request.PayableAccountCode?.Trim().Length > 40) errors["accounting"] = ["Fiyat listesi ve muhasebe kodları en fazla 40 karakter olabilir."];
        if (request.BankName?.Trim().Length > 120 || request.BankBranchCode?.Trim().Length > 40 || iban?.Length > 34) errors["bank"] = ["Banka adı 120, şube kodu 40, IBAN en fazla 34 karakter olabilir."];
        if (request.Address is not null)
        {
            var addressErrors = CustomerAddressValidation.Validate(request.Address);
            if (addressErrors is not null)
                foreach (var (key, messages) in addressErrors) errors[$"address.{key}"] = messages;
        }
        if (request.CurrencyCode?.Trim().Length != 3 || request.CurrencyCode.Any(c => !char.IsAsciiLetter(c)))
            errors["currencyCode"] = ["Döviz kodu 3 harfli ISO kodu olmalıdır."];
        if (request.RiskLimit < 0)
            errors["riskLimit"] = ["Risk limiti negatif olamaz."];
        if (request.PaymentTermDays is < 0 or > 3650)
            errors["paymentTermDays"] = ["Vade günü 0 ile 3650 arasında olmalıdır."];
        return errors.Count == 0 ? null : errors;
    }

    /// <summary>A card is Turkish when its address country is TR or no address/country is given.</summary>
    private static bool IsTurkishCustomer(CustomerWriteRequest request) =>
        string.IsNullOrWhiteSpace(request.Address?.CountryCode)
        || string.Equals(request.Address.CountryCode.Trim(), "TR", StringComparison.OrdinalIgnoreCase);

    private static bool Changed(string value, string? stored, CustomerStoredIdentifiers? previous) =>
        previous is null || !string.Equals(value, TrimToNull(stored), StringComparison.Ordinal);

    private static string? TrimToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}

public static class CustomerAddressValidation
{
    public static Dictionary<string, string[]>? Validate(CustomerAddressWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (!Enum.IsDefined(request.Kind)) errors["kind"] = ["Adres türü General, Billing veya Delivery olmalıdır."];
        if (string.IsNullOrWhiteSpace(request.Label) || request.Label.Trim().Length > 80) errors["label"] = ["Adres etiketi zorunludur ve en fazla 80 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.AddressLine) || request.AddressLine.Trim().Length > 400) errors["addressLine"] = ["Adres satırı zorunludur ve en fazla 400 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.City) || request.City.Trim().Length > 100) errors["city"] = ["Şehir zorunludur ve en fazla 100 karakter olabilir."];
        if (request.District?.Trim().Length > 100) errors["district"] = ["İlçe en fazla 100 karakter olabilir."];
        if (request.PostalCode?.Trim().Length > 20) errors["postalCode"] = ["Posta kodu en fazla 20 karakter olabilir."];
        if (request.CountryCode?.Trim().Length != 2 || request.CountryCode.Any(c => !char.IsAsciiLetter(c))) errors["countryCode"] = ["Ülke kodu 2 harfli ISO kodu olmalıdır."];
        if ((request.Latitude is null) != (request.Longitude is null)) errors["coordinates"] = ["Harita konumu için enlem ve boylam birlikte girilmelidir."];
        if (request.Latitude is < -90 or > 90) errors["latitude"] = ["Enlem -90 ile 90 arasında olmalıdır."];
        if (request.Longitude is < -180 or > 180) errors["longitude"] = ["Boylam -180 ile 180 arasında olmalıdır."];
        return errors.Count == 0 ? null : errors;
    }
}

public static class CustomerAddressDefaultPolicy
{
    public static void Apply(CustomerAddress address, IEnumerable<CustomerAddress> sameKindAddresses, bool requestedDefault, bool isActive)
    {
        var makeDefault = requestedDefault && isActive;
        if (makeDefault)
        {
            foreach (var previous in sameKindAddresses)
                if (previous.Id != address.Id && previous.IsDefault)
                    previous.IsDefault = false;
        }

        address.IsDefault = makeDefault;
        address.IsActive = isActive;
    }
}

public static class CustomerLedgerValidation
{
    public static Dictionary<string, string[]>? Validate(CustomerLedgerWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (!Enum.IsDefined(request.Direction)) errors["direction"] = ["Hareket yönü Debit veya Credit olmalıdır."];
        if (request.Amount <= 0 || request.Amount > 9999999999999999.99m) errors["amount"] = ["Tutar 0'dan büyük ve decimal(18,2) sınırlarında olmalıdır."];
        if (request.Amount != decimal.Round(request.Amount, 2)) errors["amount"] = ["Tutar en fazla iki ondalık basamak içerebilir."];
        if (string.IsNullOrWhiteSpace(request.CurrencyCode) || request.CurrencyCode.Trim().Length != 3 || request.CurrencyCode.Any(c => !char.IsAsciiLetter(c))) errors["currencyCode"] = ["Döviz kodu 3 harfli ISO kodu olmalıdır."];
        if (string.IsNullOrWhiteSpace(request.Description) || request.Description.Trim().Length > 240) errors["description"] = ["Açıklama zorunludur ve en fazla 240 karakter olabilir."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? ValidateReversal(CustomerLedgerReverseRequest request)
    {
        if (!string.IsNullOrWhiteSpace(request.Reason) && request.Reason.Trim().Length <= 160) return null;
        return new Dictionary<string, string[]> { ["reason"] = ["Ters kayıt nedeni zorunludur ve en fazla 160 karakter olabilir."] };
    }
}

public static class CustomerLedgerBalanceCalculator
{
    public static CustomerLedgerBalance Calculate(string currencyCode, decimal debitTotal, decimal creditTotal, decimal? riskLimit)
    {
        var balance = debitTotal - creditTotal;
        return new CustomerLedgerBalance(currencyCode, balance, balance > 0 ? "Debit" : balance < 0 ? "Credit" : "Balanced", riskLimit);
    }
}

public static class InventoryValidation
{
    public const string ServiceNotAllowedMessage = "Hizmet kartları stok hareketi oluşturamaz; yalnızca fatura satırlarında kullanılabilir.";

    public static Dictionary<string, string[]>? Validate(StockItemWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 64) errors["code"] = ["Stok kodu zorunludur ve en fazla 64 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length > 200) errors["name"] = ["Stok adı zorunludur ve en fazla 200 karakter olabilir."];
        if (request.Barcode?.Trim().Length > 64) errors["barcode"] = ["Barkod en fazla 64 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.UnitCode) || request.UnitCode.Trim().Length > 8) errors["unitCode"] = ["Birim kodu zorunludur ve en fazla 8 karakter olabilir."];
        if (request.Category?.Trim().Length > 120) errors["category"] = ["Kategori en fazla 120 karakter olabilir."];
        if (!Enum.IsDefined(request.TrackingMode)) errors["trackingMode"] = ["Takip modu None, Lot veya Serial olmalıdır."];
        if (request.MinimumStock < 0 || request.MinimumStock > 99999999999999.9999m || request.MinimumStock != decimal.Round(request.MinimumStock, 4)) errors["minimumStock"] = ["Minimum stok negatif olamaz; en fazla 4 ondalık basamak kullanılabilir."];
        if (request.ProcurementLeadTimeDays is < 0 or > 3650) errors["procurementLeadTimeDays"] = ["Tedarik süresi 0–3650 gün aralığında olmalıdır."];
        if (request.ManufacturingLeadTimeDays is < 0 or > 3650) errors["manufacturingLeadTimeDays"] = ["Üretim süresi 0–3650 gün aralığında olmalıdır."];
        if (request.PurchaseListPrice is < 0 or > 9999999999999999.9999m || request.PurchaseListPrice is { } purchasePrice && purchasePrice != decimal.Round(purchasePrice, 4)) errors["purchaseListPrice"] = ["Alış listesi fiyatı negatif olamaz ve en fazla 4 ondalık basamak içerebilir."];
        if (request.SalesListPrice is < 0 or > 9999999999999999.9999m || request.SalesListPrice is { } salesPrice && salesPrice != decimal.Round(salesPrice, 4)) errors["salesListPrice"] = ["Satış listesi fiyatı negatif olamaz ve en fazla 4 ondalık basamak içerebilir."];
        if (string.IsNullOrWhiteSpace(request.PriceCurrencyCode) || request.PriceCurrencyCode.Trim().Length != 3 || request.PriceCurrencyCode.Any(c => !char.IsAsciiLetter(c))) errors["priceCurrencyCode"] = ["Fiyat dövizi üç harfli ISO kodu olmalıdır."];
        foreach (var (key, value) in new[] { ("purchaseVatPercent", request.PurchaseVatPercent), ("salesVatPercent", request.SalesVatPercent), ("exciseTaxPercent", request.ExciseTaxPercent), ("communicationTaxPercent", request.CommunicationTaxPercent), ("withholdingTaxPercent", request.WithholdingTaxPercent), ("stampTaxPercent", request.StampTaxPercent), ("purchaseDiscountPercent", request.PurchaseDiscountPercent), ("salesDiscountPercent", request.SalesDiscountPercent) })
            if (value is < 0 or > 100 || value != decimal.Round(value, 2)) errors[key] = ["Oran 0–100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
        foreach (var (key, value) in new[] { ("maximumStock", request.MaximumStock), ("reorderPoint", request.ReorderPoint), ("safetyStock", (decimal?)request.SafetyStock), ("netWeight", request.NetWeight), ("grossWeight", request.GrossWeight), ("length", request.Length), ("width", request.Width), ("height", request.Height) })
            if (value is < 0 or > 99999999999999.9999m || value is { } amount && amount != decimal.Round(amount, 4)) errors[key] = ["Değer negatif olamaz ve en fazla 4 ondalık basamak içerebilir."];
        if (request.MaximumStock is { } maxStock && maxStock < request.MinimumStock) errors["maximumStock"] = ["Azami stok minimum stoktan düşük olamaz."];
        if (request.ProductImageUrl?.Trim().Length > 1000) errors["productImageUrl"] = ["Görsel bağlantısı en fazla 1000 karakter olabilir."];
        if (request.PurchaseAccountCode?.Trim().Length > 40 || request.SalesAccountCode?.Trim().Length > 40 || request.CostAccountCode?.Trim().Length > 40) errors["accountCodes"] = ["Muhasebe hesap kodları en fazla 40 karakter olabilir."];
        if (request.MarketplaceProductId?.Trim().Length > 120) errors["marketplaceProductId"] = ["Pazaryeri ürün kimliği en fazla 120 karakter olabilir."];
        if (!Enum.IsDefined(request.ItemKind)) errors["itemKind"] = ["Kart türü Goods (Mal) veya Service (Hizmet) olmalıdır."];
        else if (request.ItemKind == StockItemKind.Service)
        {
            if (request.TrackingMode != InventoryTrackingMode.None) errors["trackingMode"] = ["Hizmet kartında lot/seri takibi kullanılamaz."];
            if (request.Variants is { Count: > 0 }) errors["variants"] = ["Hizmet kartında varyant tanımlanamaz."];
            if (request.MinimumStock != 0 || request.MaximumStock is { } mx && mx != 0 || request.ReorderPoint is { } rp && rp != 0 || request.SafetyStock != 0)
                errors["minimumStock"] = ["Hizmet kartında minimum/azami stok, yeniden sipariş noktası ve emniyet stoğu kullanılamaz."];
            if (request.NetWeight is { } nw && nw != 0 || request.GrossWeight is { } gw && gw != 0 || request.Length is { } ln && ln != 0 || request.Width is { } wd && wd != 0 || request.Height is { } ht && ht != 0)
                errors["netWeight"] = ["Hizmet kartında ağırlık ve boyut bilgisi kullanılamaz."];
        }
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(WarehouseWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 40) errors["code"] = ["Depo kodu zorunludur ve en fazla 40 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length > 120) errors["name"] = ["Depo adı zorunludur ve en fazla 120 karakter olabilir."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(WarehouseUpdateRequest request)
    {
        var errors = Validate(new WarehouseWriteRequest(request.Code, request.Name)) ?? new Dictionary<string, string[]>();
        if (request.RowVersion is null || request.RowVersion.Length != 8) errors["rowVersion"] = ["Depo güncellemesi için geçerli sürüm bilgisi zorunludur."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(WarehouseLocationWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 40) errors["code"] = ["Konum kodu zorunludur ve en fazla 40 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.Name) || request.Name.Trim().Length > 120) errors["name"] = ["Konum adı zorunludur ve en fazla 120 karakter olabilir."];
        if (request.ParentLocationId == Guid.Empty) errors["parentLocationId"] = ["Üst konum boş GUID olamaz."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(WarehouseLocationUpdateRequest request)
    {
        var errors = Validate(new WarehouseLocationWriteRequest(request.Code, request.Name, request.ParentLocationId)) ?? new Dictionary<string, string[]>();
        if (request.RowVersion is null || request.RowVersion.Length != 8) errors["rowVersion"] = ["Konum güncellemesi için geçerli sürüm bilgisi zorunludur."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(WarehouseStateChangeRequest request)
    {
        if (request.Confirmation) return null;
        return new Dictionary<string, string[]> { ["confirmation"] = ["Depo durumu değişikliği için açık onay gerekir."] };
    }

    public static Dictionary<string, string[]>? Validate(InventoryTransactionWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (!Enum.IsDefined(request.Direction)) errors["direction"] = ["Hareket yönü Receipt veya Issue olmalıdır."];
        if (request.Quantity <= 0 || request.Quantity > 99999999999999.9999m || request.Quantity != decimal.Round(request.Quantity, 4)) errors["quantity"] = ["Miktar 0'dan büyük olmalı ve en fazla 4 ondalık basamak içermelidir."];
        if (request.UnitCode is { } unitCode && (string.IsNullOrWhiteSpace(unitCode) || unitCode.Trim().Length > 8)) errors["unitCode"] = ["Birim kodu en fazla 8 karakter olabilir."];
        if (string.IsNullOrWhiteSpace(request.Description) || request.Description.Trim().Length > 240) errors["description"] = ["Açıklama zorunludur ve en fazla 240 karakter olabilir."];
        if (request.UnitCostBase is < 0 or > 9999999999.99999999m || request.UnitCostBase is { } cost && cost != decimal.Round(cost, 8)) errors["unitCostBase"] = ["Birim maliyet negatif olamaz ve decimal(18,8) sınırında en fazla sekiz ondalık basamak içermelidir."];
        if (request.Direction == InventoryDirection.Issue && request.UnitCostBase is not null) errors["unitCostBase"] = ["Çıkış maliyeti sistem tarafından mevcut ağırlıklı ortalama maliyetten belirlenir."];
        if (request.StorageLocationId == Guid.Empty) errors["storageLocationId"] = ["Konum boş GUID olamaz."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(InventoryTransferWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar deneme güvenliği için requestId zorunludur."];
        if (request.FromWarehouseId == Guid.Empty) errors["fromWarehouseId"] = ["Kaynak depo seçilmelidir."];
        if (request.ToWarehouseId == Guid.Empty) errors["toWarehouseId"] = ["Hedef depo seçilmelidir."];
        if (request.FromWarehouseId != Guid.Empty && request.FromWarehouseId == request.ToWarehouseId) errors["toWarehouseId"] = ["Kaynak ve hedef depo farklı olmalıdır."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100) errors["lines"] = ["Transfer 1 ile 100 arasında stok kalemi içermelidir."];
        else
        {
            if (request.Lines.Any(x => x.StockItemId == Guid.Empty)) errors["lines"] = ["Her transfer satırında bir stok kartı seçilmelidir."];
            if (request.Lines.Select(x => x.StockItemId).Distinct().Count() != request.Lines.Count) errors["lines"] = ["Aynı stok kartı transferde birden fazla satırda bulunamaz."];
            if (request.Lines.Any(x => x.Quantity <= 0 || x.Quantity > 99999999999999.9999m || x.Quantity != decimal.Round(x.Quantity, 4)))
                errors["lines"] = ["Transfer miktarları 0'dan büyük olmalı ve en fazla 4 ondalık basamak içermelidir."];
            if (request.Lines.Any(x => x.FromStorageLocationId == Guid.Empty || x.ToStorageLocationId == Guid.Empty))
                errors["lines"] = ["Kaynak ve hedef konumlar boş GUID olamaz."];
        }
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(InventoryTransferVoidRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (!request.Confirmation) errors["confirmation"] = ["Transfer iptali için açık onay gerekir."];
        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length > 160) errors["reason"] = ["İptal nedeni zorunludur ve en fazla 160 karakter olabilir."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(InventoryReverseRequest request)
    {
        if (!string.IsNullOrWhiteSpace(request.Reason) && request.Reason.Trim().Length <= 160) return null;
        return new Dictionary<string, string[]> { ["reason"] = ["Ters kayıt nedeni zorunludur ve en fazla 160 karakter olabilir."] };
    }
}

public static class SalesQuoteValidation
{
    private const decimal MaxAmount = 9999999999999999.99m;
    private const decimal MaxQuantityOrPrice = 99999999999999.9999m;

    public static Dictionary<string, string[]>? Validate(SalesQuoteWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.Code?.Trim().Length > 40) errors["code"] = ["Teklif numarası en fazla 40 karakter olabilir."];
        if (request.CustomerId == Guid.Empty) errors["customerId"] = ["Geçerli bir müşteri seçilmelidir."];
        if (request.CustomerId is null && string.IsNullOrWhiteSpace(request.ProspectCustomerName)) errors["prospectCustomerName"] = ["Kayıtlı cari seçin veya teklif alıcısının adını girin."];
        if (request.ProspectCustomerName?.Trim().Length > 200) errors["prospectCustomerName"] = ["Teklif alıcısı adı en fazla 200 karakter olabilir."];
        if (request.ValidUntil < request.QuoteDate) errors["validUntil"] = ["Geçerlilik tarihi teklif tarihinden önce olamaz."];
        if (string.IsNullOrWhiteSpace(request.CurrencyCode) || request.CurrencyCode.Trim().Length != 3 || request.CurrencyCode.Any(c => !char.IsAsciiLetter(c))) errors["currencyCode"] = ["Döviz kodu 3 harfli ISO kodu olmalıdır."];
        if (request.Notes?.Trim().Length > 1000) errors["notes"] = ["Notlar en fazla 1000 karakter olabilir."];
        if (request.DeliveryTerms?.Trim().Length > 1000) errors["deliveryTerms"] = ["Teslimat koşulları en fazla 1000 karakter olabilir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100) errors["lines"] = ["Teklif 1 ile 100 arasında satır içermelidir."];
        if (request.Lines is not null)
        {
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                var prefix = $"lines[{i}]";
                if (line.StockItemId == Guid.Empty) errors[$"{prefix}.stockItemId"] = ["Stok kartı seçilmelidir."];
                if (line.Quantity <= 0 || line.Quantity > MaxQuantityOrPrice || line.Quantity != decimal.Round(line.Quantity, 4)) errors[$"{prefix}.quantity"] = ["Miktar pozitif olmalı ve en fazla 4 ondalık basamak içermelidir."];
                if (line.UnitPrice < 0 || line.UnitPrice > MaxQuantityOrPrice || line.UnitPrice != decimal.Round(line.UnitPrice, 4)) errors[$"{prefix}.unitPrice"] = ["Birim fiyat negatif olamaz ve en fazla 4 ondalık basamak içerebilir."];
                if (line.DiscountPercent < 0 || line.DiscountPercent > 100 || line.DiscountPercent != decimal.Round(line.DiscountPercent, 2)) errors[$"{prefix}.discountPercent"] = ["İskonto oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
                if (line.VatPercent < 0 || line.VatPercent > 100 || line.VatPercent != decimal.Round(line.VatPercent, 2)) errors[$"{prefix}.vatPercent"] = ["KDV oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
                if (line.ExchangeRateToQuoteCurrency is { } rate && (rate <= 0m || rate > 9999999999.99999999m || rate != decimal.Round(rate, 8))) errors[$"{prefix}.exchangeRateToQuoteCurrency"] = ["Döviz kuru sıfırdan büyük olmalı ve en fazla 8 ondalık basamak içermelidir."];
                if (line.Quantity > 0 && line.UnitPrice >= 0 && line.Quantity <= MaxQuantityOrPrice && line.UnitPrice <= MaxQuantityOrPrice)
                {
                    try { if (Calculate(line).LineTotal > MaxAmount) errors[$"{prefix}.unitPrice"] = ["Satır toplamı decimal(18,2) sınırını aşıyor."]; }
                    catch (OverflowException) { errors[$"{prefix}.quantity"] = ["Satır toplamı desteklenen decimal sınırını aşıyor."]; }
                }
            }
        }
        return errors.Count == 0 ? null : errors;
    }

    public static SalesQuoteLineAmounts Calculate(SalesQuoteLineWriteRequest line)
    {
        var enteredSubtotal = decimal.Round(line.Quantity * line.UnitPrice, 2, MidpointRounding.AwayFromZero);
        var subtotal = line.IsVatIncluded && line.VatPercent > 0
            ? decimal.Round(enteredSubtotal / (1m + line.VatPercent / 100m), 2, MidpointRounding.AwayFromZero)
            : enteredSubtotal;
        var discount = decimal.Round(subtotal * line.DiscountPercent / 100m, 2, MidpointRounding.AwayFromZero);
        var taxable = subtotal - discount;
        var tax = decimal.Round(taxable * line.VatPercent / 100m, 2, MidpointRounding.AwayFromZero);
        return new SalesQuoteLineAmounts(subtotal, discount, tax, taxable + tax);
    }

    public static SalesQuoteTotals Sum(IEnumerable<SalesQuoteLineAmounts> lines)
    {
        var rows = lines.ToArray();
        var subtotal = rows.Sum(x => x.LineSubtotal);
        var discount = rows.Sum(x => x.DiscountAmount);
        var tax = rows.Sum(x => x.TaxAmount);
        var total = rows.Sum(x => x.LineTotal);
        if (subtotal > MaxAmount || discount > MaxAmount || tax > MaxAmount || total > MaxAmount) throw new OverflowException("Teklif toplamı decimal(18,2) sınırını aşıyor.");
        return new SalesQuoteTotals(subtotal, discount, tax, total);
    }

    public static SalesQuoteLineAmounts CalculateIncrementalFromSource(decimal sourceQuantity,
        SalesQuoteLineAmounts sourceAmounts, decimal alreadyReturnedQuantity,
        SalesQuoteLineAmounts alreadyReturnedAmounts, decimal returnQuantity)
    {
        if (sourceQuantity <= 0 || alreadyReturnedQuantity < 0 || returnQuantity <= 0 || alreadyReturnedQuantity + returnQuantity > sourceQuantity)
            throw new ArgumentOutOfRangeException(nameof(returnQuantity), "İade miktarı kaynak belge satırındaki kalan miktarı aşamaz.");
        var cumulativeQuantity = alreadyReturnedQuantity + returnQuantity;
        var cumulative = cumulativeQuantity == sourceQuantity ? sourceAmounts : new SalesQuoteLineAmounts(
            decimal.Round(sourceAmounts.LineSubtotal * cumulativeQuantity / sourceQuantity, 2, MidpointRounding.AwayFromZero),
            decimal.Round(sourceAmounts.DiscountAmount * cumulativeQuantity / sourceQuantity, 2, MidpointRounding.AwayFromZero),
            decimal.Round(sourceAmounts.TaxAmount * cumulativeQuantity / sourceQuantity, 2, MidpointRounding.AwayFromZero),
            decimal.Round(sourceAmounts.LineTotal * cumulativeQuantity / sourceQuantity, 2, MidpointRounding.AwayFromZero));
        return new SalesQuoteLineAmounts(cumulative.LineSubtotal - alreadyReturnedAmounts.LineSubtotal,
            cumulative.DiscountAmount - alreadyReturnedAmounts.DiscountAmount,
            cumulative.TaxAmount - alreadyReturnedAmounts.TaxAmount,
            cumulative.LineTotal - alreadyReturnedAmounts.LineTotal);
    }
}

public static class SalesQuoteWorkflow
{
    public static bool CanTransition(SalesQuoteStatus current, SalesQuoteStatus target) =>
        (current, target) is (SalesQuoteStatus.Draft, SalesQuoteStatus.Sent)
            or (SalesQuoteStatus.Sent, SalesQuoteStatus.Accepted)
            or (SalesQuoteStatus.Sent, SalesQuoteStatus.Rejected)
            or (SalesQuoteStatus.Rejected, SalesQuoteStatus.Accepted);

    public static bool CanConvertToOrder(SalesQuoteStatus status, bool alreadyConverted) =>
        status == SalesQuoteStatus.Accepted && !alreadyConverted;
}

public static class SalesReturnValidation
{
    public static SalesQuoteLineAmounts CalculateIncrementalAmounts(Guid stockItemId, decimal unitPrice,
        decimal discountPercent, decimal vatPercent, decimal previouslyReturnedQuantity,
        SalesQuoteLineAmounts previouslyReturnedAmounts, decimal quantity)
    {
        var cumulative = SalesQuoteValidation.Calculate(new SalesQuoteLineWriteRequest(stockItemId,
            previouslyReturnedQuantity + quantity, unitPrice, discountPercent, vatPercent));
        return new SalesQuoteLineAmounts(cumulative.LineSubtotal - previouslyReturnedAmounts.LineSubtotal,
            cumulative.DiscountAmount - previouslyReturnedAmounts.DiscountAmount,
            cumulative.TaxAmount - previouslyReturnedAmounts.TaxAmount,
            cumulative.LineTotal - previouslyReturnedAmounts.LineTotal);
    }
}

public static class SalesDeliveryValidation
{
    private const decimal MaxQuantity = 99999999999999.9999m;

    public static Dictionary<string, string[]>? Validate(SalesDeliveryWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Sevkiyat istek anahtarı zorunludur."];
        if (request.WarehouseId == Guid.Empty) errors["warehouseId"] = ["Depo seçilmelidir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100) errors["lines"] = ["İrsaliye 1 ile 100 arasında satır içermelidir."];
        if (request.Lines is not null)
        {
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                if (line.OrderLineNumber <= 0) errors[$"lines[{i}].orderLineNumber"] = ["Sipariş satırı seçilmelidir."];
                if (line.Quantity <= 0 || line.Quantity > MaxQuantity || line.Quantity != decimal.Round(line.Quantity, 4)) errors[$"lines[{i}].quantity"] = ["Teslim miktarı pozitif olmalı ve en fazla 4 ondalık basamak içermelidir."];
                DeliveryLinePricing.Validate(line.Price, $"lines[{i}]", errors);
            }
            if (request.Lines.Select(x => x.OrderLineNumber).Distinct().Count() != request.Lines.Count)
                errors["lines"] = ["Her sipariş satırı irsaliyede yalnızca bir kez bulunabilir."];
        }
        return errors.Count == 0 ? null : errors;
    }
}

public static class SalesOrderReservationValidation
{
    public static Dictionary<string, string[]>? Validate(SalesOrderReservationWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Rezervasyon istek anahtarı zorunludur."];
        if (request.WarehouseId == Guid.Empty) errors["warehouseId"] = ["Depo seçilmelidir."];
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(SalesOrderReservationReleaseRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length > 180)
            errors["reason"] = ["Rezervasyon bırakma gerekçesi zorunludur ve en fazla 180 karakter olabilir."];
        if (!request.Confirmation) errors["confirmation"] = ["Rezervasyon bırakma onayı zorunludur."];
        return errors.Count == 0 ? null : errors;
    }
}

public static class PurchaseOrderWorkflow
{
    public static bool CanReceive(PurchaseOrderStatus status) => status is PurchaseOrderStatus.Open or PurchaseOrderStatus.PartiallyReceived;
    public static bool CanEdit(PurchaseOrderStatus status) => status is PurchaseOrderStatus.Open or PurchaseOrderStatus.PartiallyReceived;
    public static bool HasOutstandingOrder(PurchaseOrderStatus status) => status is PurchaseOrderStatus.Open or PurchaseOrderStatus.PartiallyReceived or PurchaseOrderStatus.PendingApproval;

    public static PurchaseOrderStatus GetStatus(IEnumerable<(decimal Ordered, decimal Received)> lineQuantities)
    {
        var lines = lineQuantities.ToArray();
        if (lines.Length > 0 && lines.All(x => x.Received >= x.Ordered) && lines.Any(x => x.Received > 0)) return PurchaseOrderStatus.Received;
        return lines.Any(x => x.Received > 0) ? PurchaseOrderStatus.PartiallyReceived : PurchaseOrderStatus.Open;
    }
}

public static class PurchaseOrderValidation
{
    public static Dictionary<string, string[]>? Validate(PurchaseOrderWriteRequest request)
    {
        var errors = SalesQuoteValidation.Validate(new SalesQuoteWriteRequest(request.Code ?? string.Empty, request.SupplierId,
            request.OrderDate, request.OrderDate, request.CurrencyCode, request.Notes, request.Lines));
        errors ??= [];
        if (errors.Remove("customerId")) errors["supplierId"] = ["Tedarikçi seçilmelidir."];
        if (errors.ContainsKey("code")) errors["code"] = ["Satınalma sipariş numarası en fazla 40 karakter olabilir."];
        if (request.OrderDate == default) errors["orderDate"] = ["Sipariş tarihi zorunludur."];
        return errors.Count == 0 ? null : errors;
    }
}

public static class PurchaseRequestValidation
{
    private const decimal MaxQuantity = 99999999999999.9999m;

    public static Dictionary<string, string[]>? Validate(PurchaseRequestWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.Code?.Trim().Length > 40)
            errors["code"] = ["Talep numarası en fazla 40 karakter olabilir."];
        if (request.RequestDate == default) errors["requestDate"] = ["Talep tarihi zorunludur."];
        if (request.NeededByDate is not null && request.NeededByDate < request.RequestDate)
            errors["neededByDate"] = ["İhtiyaç tarihi talep tarihinden önce olamaz."];
        if (string.IsNullOrWhiteSpace(request.Description) || request.Description.Trim().Length > 1000)
            errors["description"] = ["Talep açıklaması zorunludur ve en fazla 1000 karakter olabilir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100)
            errors["lines"] = ["Talep 1 ile 100 arasında stok kalemi içermelidir."];
        if (request.Lines is not null)
        {
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                if (line.StockItemId == Guid.Empty) errors[$"lines[{i}].stockItemId"] = ["Stok kartı seçilmelidir."];
                if (line.Quantity <= 0 || line.Quantity > MaxQuantity || line.Quantity != decimal.Round(line.Quantity, 4))
                    errors[$"lines[{i}].quantity"] = ["Talep miktarı pozitif olmalı ve en fazla 4 ondalık basamak içermelidir."];
            }
            if (request.Lines.Select(x => x.StockItemId).Distinct().Count() != request.Lines.Count)
                errors["lines"] = ["Her stok kartı talepte yalnızca bir kez bulunabilir."];
        }
        return errors.Count == 0 ? null : errors;
    }

    public static Dictionary<string, string[]>? Validate(PurchaseRequestDecisionRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.Note?.Trim().Length > 1000) errors["note"] = ["Karar notu en fazla 1000 karakter olabilir."];
        if (!request.Approved && string.IsNullOrWhiteSpace(request.Note)) errors["note"] = ["Ret kararı için açıklama zorunludur."];
        return errors.Count == 0 ? null : errors;
    }
}

public static class PurchaseRequestOrderValidation
{
    public static Dictionary<string, string[]>? Validate(PurchaseRequestOrderWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 40)
            errors["code"] = ["Satın alma sipariş numarası zorunludur ve en fazla 40 karakter olabilir."];
        if (request.SupplierId == Guid.Empty) errors["supplierId"] = ["Tedarikçi seçilmelidir."];
        if (request.OrderDate == default) errors["orderDate"] = ["Sipariş tarihi zorunludur."];
        if (request.Notes?.Trim().Length > 1000) errors["notes"] = ["Not en fazla 1000 karakter olabilir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100)
            errors["lines"] = ["Sipariş 1 ile 100 arasında satır içermelidir."];
        if (request.Lines is not null)
        {
            if (request.Lines.Select(x => x.LineNumber).Distinct().Count() != request.Lines.Count)
                errors["lines"] = ["Her talep satırı yalnızca bir kez fiyatlandırılabilir."];
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                if (line.LineNumber < 1) errors[$"lines[{i}].lineNumber"] = ["Satır numarası pozitif olmalıdır."];
                if (line.UnitPrice < 0 || line.UnitPrice > 99999999999999.9999m || line.UnitPrice != decimal.Round(line.UnitPrice, 4))
                    errors[$"lines[{i}].unitPrice"] = ["Birim fiyat 0 ile 99999999999999.9999 arasında ve en fazla 4 ondalık basamaklı olmalıdır."];
                if (line.DiscountPercent is < 0 or > 100 || line.DiscountPercent != decimal.Round(line.DiscountPercent, 2))
                    errors[$"lines[{i}].discountPercent"] = ["İskonto oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
                if (line.VatPercent is < 0 or > 100 || line.VatPercent != decimal.Round(line.VatPercent, 2))
                    errors[$"lines[{i}].vatPercent"] = ["KDV oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
            }
        }
        return errors.Count == 0 ? null : errors;
    }
}

public static class PurchaseSupplierQuoteValidation
{
    public static Dictionary<string, string[]>? Validate(PurchaseSupplierQuoteWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 64)
            errors["code"] = ["Tedarikçi teklif numarası zorunludur ve en fazla 64 karakter olabilir."];
        if (request.SupplierId == Guid.Empty) errors["supplierId"] = ["Tedarikçi seçilmelidir."];
        if (request.QuoteDate == default) errors["quoteDate"] = ["Teklif tarihi zorunludur."];
        if (request.ValidUntil is not null && request.ValidUntil < request.QuoteDate)
            errors["validUntil"] = ["Geçerlilik tarihi teklif tarihinden önce olamaz."];
        if (request.Notes?.Trim().Length > 1000) errors["notes"] = ["Not en fazla 1000 karakter olabilir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100)
            errors["lines"] = ["Teklif 1 ile 100 arasında satır içermelidir."];
        if (request.Lines is not null)
        {
            if (request.Lines.Select(x => x.RequestLineNumber).Distinct().Count() != request.Lines.Count)
                errors["lines"] = ["Talep satırı teklif içinde yalnızca bir kez bulunabilir."];
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                if (line.RequestLineNumber < 1) errors[$"lines[{i}].requestLineNumber"] = ["Talep satır numarası pozitif olmalıdır."];
                if (line.UnitPrice < 0 || line.UnitPrice > 99999999999999.9999m || line.UnitPrice != decimal.Round(line.UnitPrice, 4))
                    errors[$"lines[{i}].unitPrice"] = ["Birim fiyat 0 ile 99999999999999.9999 arasında ve en fazla 4 ondalık basamaklı olmalıdır."];
                if (line.DiscountPercent is < 0 or > 100 || line.DiscountPercent != decimal.Round(line.DiscountPercent, 2))
                    errors[$"lines[{i}].discountPercent"] = ["İskonto oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
                if (line.VatPercent is < 0 or > 100 || line.VatPercent != decimal.Round(line.VatPercent, 2))
                    errors[$"lines[{i}].vatPercent"] = ["KDV oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
            }
        }
        return errors.Count == 0 ? null : errors;
    }

    /// <summary>Talepsiz teklif: başlık kuralları talepli teklifle aynıdır; satırlar stok kartı, miktar ve fiyat taşır.</summary>
    public static Dictionary<string, string[]>? Validate(PurchaseSupplierQuoteStandaloneWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 64)
            errors["code"] = ["Tedarikçi teklif numarası zorunludur ve en fazla 64 karakter olabilir."];
        if (request.SupplierId == Guid.Empty) errors["supplierId"] = ["Tedarikçi seçilmelidir."];
        if (request.QuoteDate == default) errors["quoteDate"] = ["Teklif tarihi zorunludur."];
        if (request.ValidUntil is not null && request.ValidUntil < request.QuoteDate)
            errors["validUntil"] = ["Geçerlilik tarihi teklif tarihinden önce olamaz."];
        if (request.Notes?.Trim().Length > 1000) errors["notes"] = ["Not en fazla 1000 karakter olabilir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100)
            errors["lines"] = ["Teklif 1 ile 100 arasında satır içermelidir."];
        if (request.Lines is not null)
        {
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                if (line is null) { errors[$"lines[{i}]"] = ["Satır boş olamaz."]; continue; }
                if (line.StockItemId == Guid.Empty) errors[$"lines[{i}].stockItemId"] = ["Stok kartı seçilmelidir."];
                if (line.Quantity <= 0 || line.Quantity > 99999999999999.9999m || line.Quantity != decimal.Round(line.Quantity, 4))
                    errors[$"lines[{i}].quantity"] = ["Miktar sıfırdan büyük ve en fazla 4 ondalık basamaklı olmalıdır."];
                if (line.UnitPrice < 0 || line.UnitPrice > 99999999999999.9999m || line.UnitPrice != decimal.Round(line.UnitPrice, 4))
                    errors[$"lines[{i}].unitPrice"] = ["Birim fiyat 0 ile 99999999999999.9999 arasında ve en fazla 4 ondalık basamaklı olmalıdır."];
                if (line.DiscountPercent is < 0 or > 100 || line.DiscountPercent != decimal.Round(line.DiscountPercent, 2))
                    errors[$"lines[{i}].discountPercent"] = ["İskonto oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
                if (line.VatPercent is < 0 or > 100 || line.VatPercent != decimal.Round(line.VatPercent, 2))
                    errors[$"lines[{i}].vatPercent"] = ["KDV oranı 0 ile 100 arasında ve en fazla 2 ondalık basamaklı olmalıdır."];
            }
        }
        return errors.Count == 0 ? null : errors;
    }
}

public static class PurchaseReceiptValidation
{
    private const decimal MaxQuantity = 99999999999999.9999m;

    public static Dictionary<string, string[]>? Validate(PurchaseReceiptWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Mal kabul istek anahtarı zorunludur."];
        if (request.WarehouseId == Guid.Empty) errors["warehouseId"] = ["Depo seçilmelidir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100) errors["lines"] = ["Mal kabul 1 ile 100 arasında satır içermelidir."];
        if (request.Lines is not null)
        {
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                if (line.OrderLineNumber <= 0) errors[$"lines[{i}].orderLineNumber"] = ["Sipariş satırı seçilmelidir."];
                if (line.Quantity <= 0 || line.Quantity > MaxQuantity || line.Quantity != decimal.Round(line.Quantity, 4))
                    errors[$"lines[{i}].quantity"] = ["Kabul miktarı pozitif olmalı ve en fazla 4 ondalık basamak içermelidir."];
                DeliveryLinePricing.Validate(line.Price, $"lines[{i}]", errors);
            }
            if (request.Lines.Select(x => x.OrderLineNumber).Distinct().Count() != request.Lines.Count)
                errors["lines"] = ["Her sipariş satırı mal kabulde yalnızca bir kez bulunabilir."];
        }
        return errors.Count == 0 ? null : errors;
    }
}

public static class PurchaseInvoiceValidation
{
    public static PurchaseInvoiceCreateRequest Normalize(PurchaseInvoiceCreateRequest request) => request with
    {
        ProviderScenario = NormalizeValue(request.ProviderScenario),
        ProviderInvoiceTypeCode = NormalizeValue(request.ProviderInvoiceTypeCode),
        ProviderSenderAlias = NormalizeValue(request.ProviderSenderAlias),
        AccountingProfileCode = NormalizeValue(request.AccountingProfileCode)?.ToUpperInvariant()
    };

    public static Dictionary<string, string[]>? Validate(PurchaseInvoiceCreateRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (string.IsNullOrWhiteSpace(request.Code) || request.Code.Trim().Length > 64)
            errors["code"] = ["Alış fatura numarası zorunludur ve en fazla 64 karakter olabilir."];
        if (request.ProviderInvoiceUuid == Guid.Empty)
            errors["providerInvoiceUuid"] = ["Sağlayıcı fatura UUID'si boş GUID olamaz."];
        if (request.ProviderScenario?.Trim() is { Length: > 32 } || request.ProviderScenario?.Any(char.IsControl) == true)
            errors["providerScenario"] = ["Belge senaryosu en fazla 32 karakter olabilir."];
        if (request.ProviderInvoiceTypeCode?.Trim() is { Length: > 32 } || request.ProviderInvoiceTypeCode?.Any(char.IsControl) == true)
            errors["providerInvoiceTypeCode"] = ["Belge tür kodu en fazla 32 karakter olabilir."];
        if (request.ProviderSenderAlias?.Trim() is { Length: > 255 } || request.ProviderSenderAlias?.Any(char.IsControl) == true)
            errors["providerSenderAlias"] = ["Gönderen etiketi en fazla 255 karakter olabilir."];
        if (request.AccountingProfileCode?.Trim().Length > 32 || request.AccountingProfileCode?.Any(char.IsControl) == true)
            errors["accountingProfileCode"] = ["Mevzuat profili kodu en fazla 32 karakter olabilir."];
        if (request.Lines is { } lines)
        {
            if (lines.Count > 100 || lines.Select(x => x.OrderLineNumber).Distinct().Count() != lines.Count)
                errors["lines"] = ["Fatura satırları mal kabul satırlarıyla eşleşmeli ve her satır en fazla bir kez gönderilmelidir."];
            for (var i = 0; i < lines.Count; i++) DeliveryLinePricing.Validate(lines[i].Price, $"lines[{i}]", errors);
        }
        return errors.Count == 0 ? null : errors;
    }

    private static string? NormalizeValue(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}

public static class SupplierReturnValidation
{
    private const decimal MaxQuantity = 99999999999999.9999m;

    public static Dictionary<string, string[]>? Validate(SupplierReturnWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar deneme güvenliği için requestId zorunludur."];
        if (request.WarehouseId == Guid.Empty) errors["warehouseId"] = ["İade ürünlerinin çıkacağı depo seçilmelidir."];
        if (request.Lines is null || request.Lines.Count is < 1 or > 100) errors["lines"] = ["İade 1 ile 100 arasında fatura satırı içermelidir."];
        if (request.Lines is not null)
        {
            for (var i = 0; i < request.Lines.Count; i++)
            {
                var line = request.Lines[i];
                if (line.PurchaseInvoiceLineId == Guid.Empty) errors[$"lines[{i}].purchaseInvoiceLineId"] = ["Fatura satırı seçilmelidir."];
                if (line.Quantity <= 0 || line.Quantity > MaxQuantity || line.Quantity != decimal.Round(line.Quantity, 4))
                    errors[$"lines[{i}].quantity"] = ["İade miktarı pozitif olmalı ve en fazla 4 ondalık basamak içermelidir."];
            }
            if (request.Lines.Select(x => x.PurchaseInvoiceLineId).Distinct().Count() != request.Lines.Count)
                errors["lines"] = ["Aynı fatura satırı iade talebinde yalnızca bir kez bulunabilir."];
        }
        return errors.Count == 0 ? null : errors;
    }
}

public static class SupplierPaymentValidation
{
    public static Dictionary<string, string[]>? Validate(SupplierPaymentWriteRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        if (request.RequestId == Guid.Empty) errors["requestId"] = ["Tekrar deneme güvenliği için requestId zorunludur."];
        if (request.Amount <= 0 || request.Amount > 9999999999999999.99m || request.Amount != decimal.Round(request.Amount, 2))
            errors["amount"] = ["Ödeme tutarı pozitif olmalı ve en fazla iki ondalık basamak içermelidir."];
        var method = request.PaymentMethod?.Trim();
        if (method is not ("Cash" or "Bank transfer" or "Card" or "Check"))
            errors["paymentMethod"] = ["Ödeme yöntemi Cash, Bank transfer, Card veya Check olmalıdır."];
        if ((method is "Cash" or "Bank transfer") && request.FinancialAccountId is null)
            errors["financialAccountId"] = ["Nakit veya havale ödemesi için finans hesabı seçilmelidir."];
        if (method is not ("Cash" or "Bank transfer") && request.FinancialAccountId is not null)
            errors["financialAccountId"] = ["Finans hesabı yalnızca nakit veya havale ödemesinde kullanılabilir."];
        if (request.Reference?.Trim().Length > 100) errors["reference"] = ["Referans en fazla 100 karakter olabilir."];
        return errors.Count == 0 ? null : errors;
    }
}

public static class PurchaseInvoiceWorkflow
{
    public static decimal Outstanding(decimal grandTotal, decimal paidAmount, decimal returnedAmount = 0m) => Math.Max(0m, grandTotal - paidAmount - returnedAmount);

    public static SalesQuoteLineAmounts CalculateIncrementalAmounts(Guid stockItemId, decimal unitPrice,
        decimal discountPercent, decimal vatPercent, decimal previouslyInvoicedQuantity,
        SalesQuoteLineAmounts previouslyInvoicedAmounts, decimal quantity)
    {
        var cumulative = SalesQuoteValidation.Calculate(new SalesQuoteLineWriteRequest(stockItemId,
            previouslyInvoicedQuantity + quantity, unitPrice, discountPercent, vatPercent));
        return new SalesQuoteLineAmounts(cumulative.LineSubtotal - previouslyInvoicedAmounts.LineSubtotal,
            cumulative.DiscountAmount - previouslyInvoicedAmounts.DiscountAmount,
            cumulative.TaxAmount - previouslyInvoicedAmounts.TaxAmount,
            cumulative.LineTotal - previouslyInvoicedAmounts.LineTotal);
    }
}

// Belge ekranları: satış iadesi ve alış iadesi listeleri; tedarikçi teklifi ve mal kabul detayı.
public sealed record SalesReturnListItem(Guid Id, string Code, Guid SalesInvoiceId, string InvoiceCode, Guid CustomerId, string CustomerName,
    Guid WarehouseId, string WarehouseName, DateOnly ReturnDate, SalesReturnStatus Status, string CurrencyCode, decimal GrandTotal,
    int LineCount, DateTimeOffset CreatedAt);
public sealed record SalesReturnListPage(IReadOnlyList<SalesReturnListItem> Items, int Page, int PageSize, int TotalCount)
{
    // "Bu sayfa" summary of the returned items: voided returns excluded.
    private IEnumerable<SalesReturnListItem> Counted => Items.Where(x => x.Status == SalesReturnStatus.Posted);
    public decimal? PageGrandTotal => SalesPageSummary.Total(Counted, x => x.CurrencyCode, x => x.GrandTotal);
    public string? PageCurrencyCode => SalesPageSummary.Currency(Counted, x => x.CurrencyCode);
    public bool PageMixedCurrencies => SalesPageSummary.Mixed(Counted, x => x.CurrencyCode);
}
public sealed record SalesReturnDetail(Guid Id, string Code, Guid SalesInvoiceId, string InvoiceCode, SalesInvoiceStatus InvoiceStatus,
    Guid CustomerId, string CustomerName, Guid WarehouseId, string WarehouseName, DateOnly ReturnDate, SalesReturnStatus Status,
    string CurrencyCode, decimal Subtotal, decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal, DateTimeOffset CreatedAt,
    IReadOnlyList<SalesReturnLineView> Lines);
public sealed record SupplierReturnListItem(Guid Id, string Code, Guid PurchaseInvoiceId, string InvoiceCode, Guid SupplierId, string SupplierName,
    Guid WarehouseId, string WarehouseName, DateOnly ReturnDate, SupplierReturnStatus Status, string CurrencyCode, decimal GrandTotal,
    int LineCount, DateTimeOffset CreatedAt);
public sealed record SupplierReturnListPage(IReadOnlyList<SupplierReturnListItem> Items, int Page, int PageSize, int TotalCount);
public sealed record SupplierReturnDetail(Guid Id, string Code, Guid PurchaseInvoiceId, string InvoiceCode, PurchaseInvoiceStatus InvoiceStatus,
    Guid PurchaseOrderId, Guid SupplierId, string SupplierName, Guid WarehouseId, string WarehouseName, DateOnly ReturnDate, SupplierReturnStatus Status,
    string CurrencyCode, decimal Subtotal, decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal, DateTimeOffset CreatedAt,
    IReadOnlyList<SupplierReturnLineView> Lines);
public sealed record PurchaseSupplierQuoteDetail(Guid Id, Guid? PurchaseRequestId, string? RequestCode, PurchaseRequestStatus? RequestStatus, string Code,
    Guid SupplierId, string SupplierName, DateOnly QuoteDate, DateOnly? ValidUntil, string CurrencyCode, PurchaseSupplierQuoteStatus Status,
    decimal Subtotal, decimal DiscountTotal, decimal TaxTotal, decimal GrandTotal, string? Notes, DateTimeOffset CreatedAt,
    IReadOnlyList<PurchaseSupplierQuoteLineView> Lines, string BaseCurrencyCode, decimal? ComparableGrandTotal, decimal? AppliedExchangeRate,
    DateOnly? AppliedRateDate, IReadOnlyList<PurchaseSupplierQuoteCustomFieldValueView> CustomFields, Guid? PurchaseOrderId, string? PurchaseOrderCode);
public sealed record PurchaseReceiptDetail(Guid Id, string Code, Guid PurchaseOrderId, string PurchaseOrderCode, Guid SupplierId, string SupplierName,
    Guid WarehouseId, string WarehouseName, DateOnly ReceiptDate, PurchaseReceiptStatus Status, DateTimeOffset CreatedAt,
    IReadOnlyList<PurchaseReceiptLineView> Lines, PurchaseInvoiceSummary? Invoice, IReadOnlyList<PurchaseReceiptCustomFieldValueView> CustomFields,
    string? CurrencyCode = null, decimal PricedNetTotal = 0, decimal PricedVatTotal = 0, decimal PricedGrandTotal = 0,
    int FreeLineCount = 0, int UnpricedLineCount = 0, string PricingState = DeliveryLinePricing.Priced,
    Guid? ProjectId = null, string? ProjectCode = null, string? ProjectName = null);

// Satış talebi: tekliften önceki adım.
public sealed record SalesRequestLineWriteRequest(Guid StockItemId, decimal Quantity, string? UnitCode = null, decimal? EstimatedUnitPrice = null);
public sealed record SalesRequestWriteRequest(string? Code, Guid? CustomerId, DateOnly RequestDate, DateOnly? NeededByDate, string? Description,
    IReadOnlyList<SalesRequestLineWriteRequest>? Lines);
public sealed record SalesRequestCancelRequest(string? Reason);
public sealed record SalesRequestLineView(int LineNumber, Guid StockItemId, string StockCode, string StockName, string UnitCode, decimal Quantity,
    decimal? EnteredQuantity = null, string? EnteredUnitCode = null, IReadOnlyList<string>? QuoteCodes = null, decimal? EstimatedUnitPrice = null)
{
    public string StockText => StockCode + " · " + StockName;
    /// <summary>Quantity and unit as the user typed them; the edit form sends this pair back unchanged.</summary>
    public decimal InputQuantity => EnteredQuantity ?? Quantity;
    public string InputUnitCode => EnteredUnitCode ?? UnitCode;
    /// <summary>Quotes that already cover the line, or "Açık".</summary>
    public string QuoteText => QuoteCodes is { Count: > 0 } codes ? string.Join(", ", codes) : "Açık";
}
public sealed record SalesRequestQuoteLink(Guid Id, string Code, SalesQuoteStatus Status, decimal GrandTotal, string CurrencyCode, DateOnly QuoteDate);
public sealed record SalesRequestSummary(Guid Id, string Code, Guid? CustomerId, string CustomerName, DateOnly RequestDate, DateOnly? NeededByDate,
    string? Description, SalesRequestStatus Status, int LineCount, int QuoteCount, DateTimeOffset CreatedAt);
public sealed record SalesRequestPage(IReadOnlyList<SalesRequestSummary> Items, int Page, int PageSize, int TotalCount);
public sealed record SalesRequestView(Guid Id, string Code, Guid? CustomerId, string CustomerName, string CurrencyCode, DateOnly RequestDate,
    DateOnly? NeededByDate, string? Description, SalesRequestStatus Status, string? CancelReason, DateTimeOffset CreatedAt,
    IReadOnlyList<SalesRequestLineView> Lines, IReadOnlyList<SalesRequestQuoteLink> Quotes,
    string? CustomerCode = null, string? CustomerPhone = null, string? CustomerEmail = null)
{
    public string? CreatedByDisplayName { get; init; }
    public int LineCount => Lines.Count;
    public int QuoteCount => Quotes.Count;
    public string StatusText => Status switch
    {
        SalesRequestStatus.Open => "Açık",
        SalesRequestStatus.PartiallyQuoted => "Kısmen teklif verildi",
        SalesRequestStatus.Quoted => "Teklif verildi",
        _ => "İptal"
    };
}
public sealed record SalesRequestBulkDeleteRequest(IReadOnlyList<Guid>? Ids);
public sealed record SalesRequestBulkDeleteResult(int Deleted, IReadOnlyList<string> SkippedCodes);

/// <summary>One row of a document's işlem günlüğü (belge kuralları).</summary>
public sealed record DocumentActivityView(string Transition, string Step, string Source, string Outcome, string? Message,
    Guid? ActorUserId, DateTimeOffset CreatedAt);

/// <summary>Body of the sales order transitions (approve, unapprove, cancel). A repeated <c>RequestId</c> returns the current order.</summary>
public sealed record SalesOrderTransitionRequest(Guid? RequestId = null, string? Reason = null, bool AcknowledgeWarnings = false);
public sealed record SalesOrderTransitionResult(Guid Id, string Code, SalesOrderStatus Status, IReadOnlyList<string> Warnings);
