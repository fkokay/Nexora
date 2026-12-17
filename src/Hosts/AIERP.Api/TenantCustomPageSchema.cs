using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using AIERP.Api;

/// <summary>
/// Validates declarative page data. Optional CSS/JavaScript is accepted only by the isolated code component and stays
/// sandboxed at runtime. schemaVersion 1 is the original static format; schemaVersion 2 adds named read queries,
/// component names, label/input components and <c>{{PATH}}</c> bindings in a fixed set of text properties.
/// </summary>
internal static partial class TenantCustomPageSchema
{
    private const int MaxBytesV1 = 64 * 1024;
    private const int MaxBytesV2 = 128 * 1024;
    private const int MaxComponentsV1 = 80;
    /// <summary>Faz B: tabs and dialogs own top-level components by id, so v2 pages need more of them.</summary>
    private const int MaxComponentsV2 = 120;
    private const int MaxQueries = 40;
    private const int MaxQueryParameters = 20;
    private static readonly HashSet<string> ComponentTypes = new(StringComparer.Ordinal)
    { "heading", "text", "metric", "card", "section", "divider", "spacer", "button", "dataTable", "form", "code", "alert", "badge", "list", "progress" };
    private static readonly HashSet<string> ComponentTypesV2 = new(ComponentTypes, StringComparer.Ordinal) { "label", "input", "formCard", "contextPanel", "filterChips", "facetPanel", "actionBar", "tabs", "editableGrid", "customFieldsBlock", "dialog", "image", "filterBar", "steps", "recordHeader", "weeklySchedule", "dateOverrides", "stockImages" };
    private static readonly HashSet<string> RootKeys = new(StringComparer.Ordinal) { "schemaVersion", "components" };
    private static readonly HashSet<string> RootKeysV2 = new(StringComparer.Ordinal) { "schemaVersion", "components", "queries", "template" };
    private static readonly HashSet<string> ComponentKeys = new(StringComparer.Ordinal) { "id", "type", "props", "children" };
    private static readonly HashSet<string> ComponentKeysV2 = new(ComponentKeys, StringComparer.Ordinal) { "name" };
    private static readonly HashSet<string> SafeProps = new(StringComparer.Ordinal)
    { "title", "text", "label", "value", "description", "variant", "size", "icon", "source", "columns", "items", "format", "target", "required", "placeholder", "formCode", "width", "margin", "padding", "backgroundColor", "textColor", "borderRadius", "workflowId", "rowActionsEnabled", "rowActionWorkflowId", "rowActionLabel", "actionType", "css", "javascript" };
    private static readonly HashSet<string> SafePropsV2 = new(SafeProps, StringComparer.Ordinal)
    { "query", "inputType", "defaultValue", "optionsQuery", "optionLabelColumn", "optionValueColumn",
      "queryId", "confirmEnabled", "confirmText", "refreshQueries", "successMessage", "errorMessage",
      "trendQuery", "filterInput", "filterValue", "toneMap", "density", "columnFormats", "totals",
      "inputs", "table", "fields", "relatedQuery", "relatedTitle", "facetCounts",
      "newInputs", "saveQuery", "deleteQuery", "focusInput", "printEnabled", "exportTable", "moreButtons", "hidden",
      "hiddenCommands", "commandWhen", "barLook", "subtitleFields", "actionIds",
      // Alt proje 5a: bileşen panelleri.
      "textAlign", "dismissible", "compareValue", "progressTotal",
      // Proje 2 Faz A: conditions, tabs, lookup, server paging and input validation.
      "visibleWhen", "disabledWhen", "disabledReason", "tabs", "defaultTab",
      "optionDescriptionColumn", "minChars", "staticOptions", "allowClear",
      "paging", "pageParam", "pageSizeParam", "pageSize", "searchInput", "footerMeta",
      "upperCase", "min", "max", "step", "maxLength", "pattern", "patternMessage",
      // Proje 2 Faz B: save sequences, row actions, editable grids, custom fields, dialogs, images and change tracking.
      "saveSequence", "stopOnError", "sequenceWhen", "selectableRows", "selectionFields", "selectionValueInput", "selectionValueField", "tabVisibleWhen", "rowActions", "emptyText", "idleText", "limit", "promptLabel", "promptRequired", "dialogId", "assignOnSave", "cellLinks",
      "gridMode", "sourceQuery", "rowKey", "gridColumns", "maxRows", "addLabel", "fixedRowLabel", "matrixCode", "matrixName",
      "definitionsQuery", "valuesQuery", "contains", "presentation", "saveLabel", "closeOnSave", "resetOnOpen", "backdropClose", "height", "fit",
      "recordKey", "trackChanges",
      // Proje 4: the actionBar's record dialog (Yeni / Aç).
      "formDialog",
      // Yazılımcı bileşeni: a code component that references a catalog component and its setting values (no css/javascript).
      "catalogComponent", "componentSettings",
      // Proje 4: conditional required input (e.g. only while an existing record is edited).
      "requiredWhen",
      // Proje 4: compact one-row formCard (e.g. the filter row above a list), conditional width and per-value cell labels.
      "layout", "widthWhen", "valueLabels", "columnLabels", "columnUnits", "columnSubtexts",
      // Gelişmiş tablo araçları (yoksa açık): arama, sütun süzgeçleri, sütun seçici, dışa aktarma, pivot.
      "showGridSearch", "showColumnFilters", "showColumnChooser", "showExport", "showPivot",
      // Legacy list export (yoksa açık): grid CSV button, "Excel (seçilenler)" bulk action; actionBar İşlemler › CSV.
      "showCsv", "showSelectedExport", "exportCsv", "controlInput", "weeklyInput", "mode",
      // dataTable: `columns` içinde olup varsayılan gizli sütunlar (kullanıcı Sütunlar seçicisinden açar).
      "optionalColumns", "optionalColumnsRollout",
      // Legacy list header: record count next to the page title (actionBar), e.g. "{{liste.meta.totalCount}}".
      "titleCount",
      // Conditional row count on a query metric (legacy summary cards, e.g. "Süresi geçmiş"): "<sorgu>.satir.expiryDate < bugun".
      "countWhen",
      // Searchable select (type-to-filter) and first-option default for select/lookup inputs.
      "searchable", "defaultFirst",
      // Legacy detail panel: checkbox default by condition (e.g. "sayfa.genis == true") and the panel card's × (input to clear).
      "defaultWhen", "closeInput",
      // Navigation actions (link, erpPage, page): they never write data.
      "href", "pageKey", "pageCode", "params", "queryText",
      // actionBar Yeni / Aç / after-save run a page button (e.g. open the record screen) instead of a record dialog.
      "newButton", "openButton", "afterSaveButton",
      // actionBar Yeni / Aç / kaydettikten sonra as flat values (action, page, target, list, values to send).
      "newAction", "newPageCode", "newTarget", "openAction", "openPageCode", "openTarget", "openTable", "openParams",
      "afterSaveAction", "afterSavePageCode", "afterSaveTarget", "afterSaveRefresh",
      // A heading that replaces the page header title while it is visible (e.g. "Stok kartı {{kart.rows[0].code}}").
      "pageTitle",
      // Süzgeç alanı (filterBar): tabloya bağlı arama kutusu ve sütun süzgeçleri (`table` bağlam paneliyle ortaktır).
      "search", "searchPlaceholder", "searchColumns", "searchParam", "filters",
      // Adım adım sayfalar: değer atayan düğme (setInput), satır açma eylemi, adımlar (steps) ve kayıt özeti (recordHeader).
      "assignments", "rowOpenAction", "steps", "activeWhen", "subtitle", "fieldFormats", "fieldUnits", "buttons",
      // Satırlı kayıt pencereleri: kendiliğinden istek kimliği (autoId), seçenek koşulu (optionsWhen), bağımlı temizleme
      // (clearsOnChange), ızgarada en az satır ve seçim sütunlarının koşul/sabit seçenekleri, istemde açıklama ve uzunluk sınırı.
      "autoId", "optionsWhen", "clearsOnChange", "defaultOptionWhen", "fillsInput", "minRows", "columnOptionsWhen", "columnStaticOptions", "promptText", "promptMaxLength",
      // actionBar İşlemler › "Kaydet ve yeni": kaydı çalıştırır, başarıda kaydettikten sonra eylemi yerine Yeni komutunu çalıştırır.
      "saveAndNew",
      // Sayfa parametresiyle kayıt açma (dataTable openParam: sayfa.parametre.<ad> doluysa o kimliği seçip satır açma eylemini
      // çalıştırır) ve ERP ekranının eski (yerleşik) sürümünü açan erpPage düğmesi (legacyScreen).
      "openParam", "legacyScreen",
      // Veri listesinin toplu silmesi: işaretli satırlar için "Seçilenleri sil" (satır başına bir silme sorgusu).
      "bulkDeleteQuery",
      // Listeli ızgaranın motor ekleri (TenantCustomPageSchema.GridEngine.cs): sorgudan doldurma, seçimle doldurma ve formüller.
      "fillQuery", "fillColumns", "skipWhenZero", "lookupFills", "formulas", "rowNumberColumn", "lockColumnsWhen",
      // Boş çözülen varsayılanın sabit yedeği (emptyDefault: yeni kartta "TRY"), parçalı metin (parts: boş bağlamalı parça düşer)
      // ve İşlem Çubuğu Sil onayının bağlanabilir metni (deleteConfirmText). Göstergenin açıklamasındaki sayıların biçimi
      // (descriptionFormat: number/money; ör. "matrah {{onizleme.meta.taxableTotal}}" → "matrah 2.000,00").
      "emptyDefault", "parts", "deleteConfirmText", "descriptionFormat",
      // Veri listesi araç çubuğunun "Detay paneli" düğmesi: bağlı onay kutusu girişini açıp kapatır (giriş ayrıca çizilmez).
      "detailToggleInput",
      // Sayfa kalıbı (alt proje 3): bileşenin kalıptaki yeri (slot), dar kutuda gizleme ve çizgili satırlar. Kalıpsız sayfada slot yok sayılır.
      "slot", "hideOnMobile", "striped",
      // Çok satırlı metin girişi (multiline), girişin altındaki hazır değer düğmeleri (presets: "değer=Etiket"), aranabilir
      // açılır listede listede olmayan değeri kabul etme (allowCustom) ve açılış sekmesini sayfa parametresinden seçme (tabParam).
      "multiline", "presets", "allowCustom", "tabParam",
      // Kayıt kartı (alt proje 4): düzenlenemez giriş (her v2 sayfada, yalnız input).
      "readOnly",
      // Metin girişi maskesi (mask: "iban"): değer boşluksuz büyük harf saklanır, ekranda dörtlü gruplarla gösterilir.
      "mask",
      // Serbest gövde (alt proje 5c): bölümün üye bileşen kimlikleri.
      "members", "badgeText", "badgeVisibleWhen", "sumValueQuery", "sumField", "positiveToneColumns",
      // Stok kartı özetinde (recordHeader) ana resim.
      "stockImageHeader",
      // Yeni kayıtta özet başlığı: "Başlık=koşul"; koşulu tutan ilk başlık "Yeni <sayfa adı>" yerine yazılır.
      "newTitleWhen",
      // İşlem Çubuğu Aç komutunun adı (openLabel; yoksa "Düzenle").
      "openLabel" };
    /// <summary>Metin girişi maskeleri (ERP Web inputValidation INPUT_MASKS ile aynı küme).</summary>
    private static readonly string[] InputMasks = ["iban"];
    private const int MaxPropsV1 = 30;
    private const int MaxPropsV2 = 40;
    private static readonly string[] GridToolFlags = ["showGridSearch", "showColumnFilters", "showColumnChooser", "showExport", "showPivot", "showCsv", "showSelectedExport"];
    private static readonly HashSet<string> ActionBarProps = new(StringComparer.Ordinal) { "newInputs", "saveQuery", "deleteQuery", "focusInput", "printEnabled", "exportTable", "exportCsv", "moreButtons", "formDialog", "titleCount", "newButton", "openButton", "afterSaveButton",
      "newAction", "newPageCode", "newTarget", "openAction", "openPageCode", "openTarget", "openTable", "openParams",
      "afterSaveAction", "afterSavePageCode", "afterSaveTarget", "afterSaveRefresh", "hiddenCommands", "commandWhen", "barLook", "saveAndNew", "deleteConfirmText", "openLabel" };
    /// <summary>
    /// The bar commands; <c>view</c> (Görüntüle) opens the record of the page-opening <c>open</c> (Düzenle) read-only and is
    /// hidden together with it.
    /// </summary>
    private static readonly string[] BarCommandIds = ["new", "open", "view", "save", "delete", "refresh", "filter", "print", "export", "more"];
    /// <summary><c>commandWhen</c> keys: the bar commands plus İşlemler › "Kaydet ve yeni" (<c>saveNew</c>, with <c>saveAndNew</c>).</summary>
    private static readonly string[] ConditionalBarCommandIds = [.. BarCommandIds, "saveNew"];
    /// <summary>actionBar <c>barLook</c> "anahtar=değer" öğeleri: anahtar başına izin verilen değerler (renkler #RRGGBB).</summary>
    private static readonly Dictionary<string, string[]?> BarLookValues = new(StringComparer.Ordinal)
    {
        ["align"] = ["start", "center", "end"], ["density"] = ["compact", "normal", "wide"], ["sticky"] = ["true", "false"],
        ["separators"] = ["true", "false"], ["size"] = ["sm", "md", "lg"], ["style"] = ["outline", "solid", "plain"],
        ["content"] = ["both", "text", "icon"], ["unbound"] = ["dim", "hide"], ["hints"] = ["true", "false"],
        ["border"] = ["none", "bottom", "box"], ["radius"] = ["sharp", "soft", "round"], ["title"] = ["true", "false"],
        ["accent"] = null, ["background"] = null,
    };
    private const string FormDialogTypeText = "'formDialog' yalnız İşlem Çubuğu'nda kullanılabilir.";
    private const string FormDialogTargetText = "'formDialog' sayfadaki bir pencere kimliği olmalıdır: ";
    private const int MaxMoreButtons = 10;
    private const int MaxTitleCountLength = 200;
    // Gösterge simgeleri; Studio (page-designer/metricIcons.ts) ve ERP (custom-page/metricIcons.ts) aynı anahtarları çizer,
    // erp-web metricIcons.test.ts üçünü karşılaştırır. İlk sekiz anahtar kayıtlı sayfalar için korunur.
    private static readonly HashSet<string> MetricIcons = new(StringComparer.Ordinal)
    {
        "box", "users", "receipt", "wallet", "chart", "clock", "check", "alert",
        "package", "boxes", "warehouse", "truck", "factory", "layers", "barcode", "scan", "tag", "shopping-cart", "shopping-bag",
        "store", "building", "building-2", "landmark", "banknote", "credit-card", "coins", "piggy-bank", "calculator", "percent",
        "trending-up", "trending-down", "line-chart", "pie-chart", "activity", "target", "calendar", "calendar-clock", "hourglass",
        "timer", "file-text", "files", "clipboard-list", "inbox", "archive", "mail", "phone", "user", "user-check", "briefcase",
        "handshake", "globe", "map-pin", "settings", "wrench", "shield", "lock", "bell", "star", "flag", "info", "x-circle", "ban",
        "refresh-cw", "calendar-x",
    };
    private const int MaxToneMapItems = 20;
    private const int MaxColumnFormats = 20;
    private const int MaxTotals = 12;
    private const int MaxFilterValueLength = 200;
    private const int MaxLayoutInputs = 12;
    private const int MaxContextFields = 12;
    private const int MaxFacetCounts = 12;
    private const int MaxRelatedTitleLength = 60;
    private static readonly TimeSpan RegexTimeout = TimeSpan.FromMilliseconds(100);
    private static readonly Regex ToneMapItem = new(@"^[^=]{1,60}=(info|success|warning|danger)\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex ColumnFormatItem = new(@"^[^=]{1,128}=(text|code|number|money|date|datetime|status)\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex ContextFieldItem = new(@"^[^=]{1,128}=[^=]{1,60}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex FacetCountItem = new(@"^[^=]{1,64}=[^=]{1,128}\z", RegexOptions.CultureInvariant, RegexTimeout);
    /// <summary>v2 properties whose string value may contain <c>{{PATH}}</c> expressions.</summary>
    private static readonly HashSet<string> BindableProps = new(StringComparer.Ordinal)
    { "text", "title", "description", "label", "value", "compareValue", "progressTotal", "placeholder", "defaultValue", "confirmText", "successMessage", "errorMessage", "disabledReason",
      "promptLabel", "fixedRowLabel", "matrixCode", "matrixName", "recordKey", "href", "queryText", "titleCount", "subtitle", "promptText", "deleteConfirmText", "badgeText" };
    /// <summary>Button query-action messages have tighter limits than other bindable text.</summary>
    private static readonly Dictionary<string, int> MessageLimits = new(StringComparer.Ordinal) { ["confirmText"] = 300, ["successMessage"] = 200, ["errorMessage"] = 200, ["disabledReason"] = 200,
        ["promptLabel"] = 60, ["fixedRowLabel"] = 200, ["matrixCode"] = 200, ["matrixName"] = 200, ["recordKey"] = 200,
        ["href"] = 1000, ["queryText"] = 200, ["titleCount"] = MaxTitleCountLength, ["subtitle"] = MaxHeaderTextLength, ["promptText"] = 300, ["deleteConfirmText"] = 300, ["badgeText"] = MaxHeaderTextLength };
    /// <summary>Props of a button's query action; meaningful only on buttons.</summary>
    private static readonly HashSet<string> ButtonQueryProps = new(StringComparer.Ordinal) { "queryId", "confirmEnabled", "confirmText", "refreshQueries", "successMessage", "errorMessage" };
    private const int MaxRefreshQueries = 10;
    private static readonly HashSet<string> InputTypes = new(StringComparer.Ordinal) { "text", "number", "date", "datetime", "checkbox", "select", "lookup" };
    private static readonly HashSet<string> QueryKeys = new(StringComparer.Ordinal) { "id", "name", "kind", "sql", "parameters", "runOn", "runDebounceMs" };
    /// <summary>Keys of a query bound to a named ERP operation: <see cref="QueryKeys"/> with operation instead of sql.</summary>
    private static readonly HashSet<string> OperationQueryKeys = new(StringComparer.Ordinal) { "id", "name", "kind", "operation", "parameters", "runOn", "runDebounceMs" };
    /// <summary>Keys of a query that references a catalog data source: <see cref="QueryKeys"/> with dataSource instead of sql.</summary>
    private static readonly HashSet<string> CatalogQueryKeys = new(StringComparer.Ordinal) { "id", "name", "kind", "dataSource", "parameters", "runOn", "runDebounceMs" };
    /// <summary>Keys of a query that references a catalog action: <see cref="CatalogQueryKeys"/> with action instead of dataSource.</summary>
    private static readonly HashSet<string> CatalogActionQueryKeys = new(StringComparer.Ordinal) { "id", "name", "kind", "action", "parameters", "runOn", "runDebounceMs" };
    /// <summary>The keys that say what a query runs; a query has at most one of them.</summary>
    private static readonly string[] QuerySourceKeys = ["sql", "operation", "dataSource", "action"];
    internal const string NoActiveCatalogError = "Sayfa katalog öğesine başvuruyor ama etkin katalog sürümü yok.";
    /// <summary>Optional query keys; every other key of <see cref="QueryKeys"/> / <see cref="OperationQueryKeys"/> is required.</summary>
    private static readonly HashSet<string> OptionalQueryKeys = new(StringComparer.Ordinal) { "runDebounceMs" };
    /// <summary><c>runOn</c> as a list of component names: the query re-runs (debounced) when one of them changes.</summary>
    private const int MaxRunOnComponents = 10;
    private const int MinRunDebounceMs = 150;
    private const int MaxRunDebounceMs = 3000;
    /// <summary>ERP operations map request records with many scalar fields (stock card update has ~33); SQL queries keep 20.</summary>
    private const int MaxOperationQueryParameters = 60;

    internal static string UnknownOperationError(string name) => $"ERP işlemi bulunamadı: {name}";
    internal static string DeprecatedOperationError(string name) => $"ERP işlemi artık kullanılamıyor: {name}";
    private static readonly HashSet<string> ParameterKeys = new(StringComparer.Ordinal) { "name", "binding", "type" };
    private static readonly HashSet<string> ParameterTypes = new(StringComparer.Ordinal) { "text", "int", "decimal", "date", "bool", "guid" };
    /// <summary>
    /// Scalar types only ERP operation queries accept: <c>datetime</c> is an ISO 8601 date and time with offset (a body
    /// parameter the catalog declares so, e.g. <c>nextActivityAt</c>); SQL queries have no such parameter type.
    /// </summary>
    private static readonly HashSet<string> OperationScalarParameterTypes = new(StringComparer.Ordinal) { "datetime" };
    /// <summary>Collection types: only ERP operation queries accept them (bound to a grid's rows or a custom-fields block's values).</summary>
    private static readonly HashSet<string> CollectionParameterTypes = new(StringComparer.Ordinal) { "list", "map" };
    /// <summary>
    /// Names reserved for the page runtime beyond <see cref="TenantCustomPageQueries.ReservedNames"/>: <c>onceki</c> is the
    /// previous save-sequence step's result. Not added to ReservedNames, which also overwrites SQL parameter values.
    /// </summary>
    private static readonly HashSet<string> RuntimeReservedNames = new(StringComparer.OrdinalIgnoreCase) { "onceki", PageRoot };
    /// <summary><c>{{sayfa.parametre.x}}</c>: the parameters a "page" (Sayfa aç) action opened this page with.</summary>
    private const string PageRoot = "sayfa";
    /// <summary>
    /// <c>{{tarih.ayBasi}}</c>, <c>tarih.yilBasi</c>, <c>tarih.ucAyOnce</c>: ISO dates next to <c>bugun</c> (page runtime). Not a
    /// reserved name: saved pages already have inputs named "tarih", and a page name shadows the root.
    /// </summary>
    private const string DateRoot = "tarih";

    private sealed class Context(int version)
    {
        public bool V2 { get; } = version == 2;
        /// <summary>
        /// The v2 root <c>template</c> name ("list", "record" or "free"; extra keys are rejected later by PageTemplateRules), else null. The list template's
        /// slot:list table and the record template's slot:lines tables may set <c>pageSize</c> without server paging; a record
        /// template's slot:section formCard may have empty <c>inputs</c>.
        /// </summary>
        public string? Template { get; init; }
        public ErpOperationLookup Lookup { get; init; } = ErpOperationCatalog.TryGet;
        /// <summary>Operation names the page already used before this save; deprecated ones stay accepted.</summary>
        public IReadOnlySet<string> ExistingOperations { get; init; } = new HashSet<string>();
        /// <summary>The tenant's active catalog; null when there is no (valid) active release.</summary>
        public CatalogBundle? Catalog { get; init; }
        public HashSet<string> Ids { get; } = new(StringComparer.Ordinal);
        public HashSet<string> Names { get; } = new(StringComparer.OrdinalIgnoreCase);
        /// <summary>Query id to kind (read, insert, update or delete).</summary>
        public Dictionary<string, string> QueryKinds { get; } = new(StringComparer.Ordinal);
        /// <summary>Ids of v2 <c>input</c> components anywhere on the page (an input may be declared after the metric that filters by it).</summary>
        public HashSet<string> InputIds { get; } = new(StringComparer.Ordinal);
        /// <summary>filterInput values seen on metrics; resolved against <see cref="InputIds"/> once every component was visited.</summary>
        public List<string> PendingFilterInputs { get; } = [];
        /// <summary>Component id to type, for every component at any depth.</summary>
        public Dictionary<string, string> ComponentTypesById { get; } = new(StringComparer.Ordinal);
        /// <summary>Ids of named dataTable components bound to a query (valid contextPanel tables).</summary>
        public HashSet<string> NamedQueryTables { get; } = new(StringComparer.Ordinal);
        /// <summary>Ids of select inputs that have an optionsQuery (valid facetPanel inputs).</summary>
        public HashSet<string> SelectInputsWithOptions { get; } = new(StringComparer.Ordinal);
        /// <summary>Layout components' input id lists; resolved once every component was visited.</summary>
        public List<(string OwnerId, string OwnerType, List<string> InputIds)> PendingInputLists { get; } = [];
        /// <summary>contextPanel table references.</summary>
        public List<(string OwnerId, string TableId)> PendingTables { get; } = [];
        /// <summary>Ids of dataTable components bound to a query, named or not (valid actionBar export tables).</summary>
        public HashSet<string> QueryTables { get; } = new(StringComparer.Ordinal);
        public int ActionBarCount { get; set; }
        /// <summary>actionBar references (property, component id) resolved after every component was visited.</summary>
        public List<(string Property, string ComponentId, string ExpectedType)> PendingActionRefs { get; } = [];
        /// <summary>Ids of components in the root <c>components</c> array (the only ones a tab may own).</summary>
        public HashSet<string> TopLevelIds { get; } = new(StringComparer.Ordinal);
        /// <summary>Component and query names exactly as written (condition roots are matched ordinally).</summary>
        public HashSet<string> ExactNames { get; } = new(StringComparer.Ordinal);
        /// <summary>v2 input id to its inputType ("text" when omitted).</summary>
        public Dictionary<string, string> InputTypesById { get; } = new(StringComparer.Ordinal);
        /// <summary>tabs components' owned component ids; resolved after the loop.</summary>
        public List<(string TabsId, List<string> Ids)> PendingTabRefs { get; } = [];
        /// <summary>Condition props and their path roots; resolved after the loop against the page names.</summary>
        public List<(string Property, IReadOnlyList<string> Roots)> PendingConditionRoots { get; } = [];
        /// <summary>Server-paged dataTables; resolved after the loop against their query and operation.</summary>
        public List<PagedTable> PendingPagedTables { get; } = [];
        /// <summary>Page queries by id, from <see cref="ValidateQueries"/>' result list.</summary>
        public Dictionary<string, PageQuery> QueryById { get; } = new(StringComparer.Ordinal);
        /// <summary>
        /// ERP operation of each operation-backed catalog reference, by query id. The reference is recorded without an
        /// operation (it is not a page operation and satisfies no source read); the component rules read it from here.
        /// </summary>
        public Dictionary<string, string> ReferenceOperations { get; } = new(StringComparer.Ordinal);
        /// <summary>The ERP operation the component rules apply to a query: its own, or that of the catalog item it references.</summary>
        public string? ComponentOperation(PageQuery query) =>
            query.Operation ?? ReferenceOperations.GetValueOrDefault(query.Id);
        /// <summary>
        /// list/map operation parameters and their binding (<c>{{root.satirlar}}</c> / <c>{{root.degerler}}</c>); Path is the
        /// binding path without braces. The roots are resolved against the page components after the component loop.
        /// </summary>
        public List<(string Query, string Parameter, string Kind /* list|map */, string Root, string Path)> PendingCollectionBindings { get; } = [];
        // ---- Proje 2 Faz B ----
        /// <summary>Component name (exact) to id; binding roots are matched ordinally.</summary>
        public Dictionary<string, string> ComponentIdsByName { get; } = new(StringComparer.Ordinal);
        /// <summary>Button id to its actionType ("" when omitted).</summary>
        public Dictionary<string, string> ButtonActionTypes { get; } = new(StringComparer.Ordinal);
        /// <summary>dialogId values of openDialog buttons.</summary>
        public List<string> PendingDialogRefs { get; } = [];
        /// <summary>dialog <c>contains</c> lists; resolved after the tabs.</summary>
        public List<(string DialogId, List<string> Ids)> PendingDialogContains { get; } = [];
        /// <summary>dialog assignOnSave targets, resolved against input ids after the component loop.</summary>
        public List<(string DialogId, List<string> InputIds)> PendingDialogAssignments { get; } = [];
        /// <summary>dataTable <c>rowActions</c> lists; resolved after the dialogs.</summary>
        public List<(string TableId, List<string> Ids)> PendingRowActions { get; } = [];
        /// <summary>saveSequence lists by owner component id.</summary>
        public List<(string OwnerId, List<string> Steps)> PendingSequences { get; } = [];
        /// <summary>editableGrid components by name.</summary>
        public Dictionary<string, GridInfo> GridModesByName { get; } = new(StringComparer.Ordinal);
        /// <summary>Selectable dataTables by name: the row fields (selectionFields + selectionValueField) a <c>{{table.seciliSatirler}}</c> list sends.</summary>
        public Dictionary<string, HashSet<string>> SelectableTablesByName { get; } = new(StringComparer.Ordinal);
        /// <summary>Names of customFieldsBlock components.</summary>
        /// <summary>Custom fields block name → its <c>valuesQuery</c> id (null when the block has none).</summary>
        public Dictionary<string, string?> CustomFieldBlocks { get; } = new(StringComparer.Ordinal);
        /// <summary>Query ids run on their own (actionBar/dialog saveQuery, deleteQuery, button queryId): never grid-iterating.</summary>
        public HashSet<string> DirectWriteQueries { get; } = new(StringComparer.Ordinal);
        /// <summary>dataTable id → its query id (tables bound to a query).</summary>
        public Dictionary<string, string> TableQueries { get; } = new(StringComparer.Ordinal);
        /// <summary>filterBar components; their table and parameters resolve after the component loop.</summary>
        public List<FilterBarInfo> PendingFilterBars { get; } = [];
        /// <summary>filterBar ids with a search box (valid actionBar <c>focusInput</c> targets besides inputs).</summary>
        public HashSet<string> SearchFilterBarIds { get; } = new(StringComparer.Ordinal);
        /// <summary>filterBar id → its filter keys (a metric's <c>filterInput</c> may target <c>&lt;filterBar&gt;.&lt;key&gt;</c>).</summary>
        public Dictionary<string, HashSet<string>> FilterBarKeys { get; } = new(StringComparer.Ordinal);
        /// <summary>setInput buttons' assignment targets (button id, input id); resolved against <see cref="InputIds"/>.</summary>
        public List<(string ButtonId, string InputId)> PendingAssignments { get; } = [];
        /// <summary>dataTable <c>rowOpenAction</c> buttons; resolved after the row actions (the same table may own both).</summary>
        public List<(string TableId, string ButtonId)> PendingRowOpenActions { get; } = [];
        /// <summary>dataTable <c>detailToggleInput</c> checkboxes (table id, input id); owned by the table's toolbar button.</summary>
        public List<(string TableId, string InputId)> PendingDetailToggles { get; } = [];
        /// <summary>recordHeader <c>buttons</c> lists; owned by the header like row actions.</summary>
        public List<(string HeaderId, List<string> Ids)> PendingHeaderButtons { get; } = [];
        /// <summary>input <c>clearsOnChange</c> targets (input id, target); resolved after the component loop.</summary>
        public List<(string InputId, string Target)> PendingClears { get; } = [];
        /// <summary>input <c>fillsInput</c> targets (input id, target); resolved after the component loop.</summary>
        public List<(string InputId, string Target)> PendingFills { get; } = [];
        /// <summary>Queries whose <c>runOn</c> is a list of component names; resolved after the component loop.</summary>
        public List<(string Query, List<string> Names)> PendingRunOn { get; } = [];
        /// <summary>Computed (calc) grid columns (grid name, column code, source); resolved after the collection bindings.</summary>
        public List<(string Grid, string Column, GridColumnSpec.Calc Calc)> PendingCalcColumns { get; } = [];
        public bool IsReadQuery(string? id) => id is not null && QueryKinds.TryGetValue(id, out var kind) && kind == "read";
    }

    private sealed record GridInfo(string Id, string Name, string Mode, IReadOnlyList<string> Columns, string? SourceQuery)
    {
        /// <summary>Computed (calc) column codes: shown from a preview query, never sent.</summary>
        public IReadOnlySet<string> CalcColumns { get; init; } = new HashSet<string>(StringComparer.Ordinal);
        /// <summary>Picker (lookup) columns by code.</summary>
        public IReadOnlyDictionary<string, GridColumnSpec.Lookup> Lookups { get; init; } = new Dictionary<string, GridColumnSpec.Lookup>();
        /// <summary>Formula (<c>formulas</c>) column codes: computed, sent only when the list item has the code.</summary>
        public IReadOnlySet<string> Formulas { get; init; } = new HashSet<string>(StringComparer.Ordinal);
        /// <summary>Read-only (<c>readOnly</c> rule) column codes: display-only when the list item lacks the code.</summary>
        public IReadOnlySet<string> ReadOnly { get; init; } = new HashSet<string>(StringComparer.Ordinal);
    }

    private sealed record FilterBarInfo(string Id, string Name, string TableId, List<string> Parameters);

    private sealed record PagedTable(string Id, string? Name, string? QueryId, string PageParam, string PageSizeParam, string? SearchInput, List<string> FooterMetaKeys);

    public static bool Validate(string json, out string? error) => Validate(json, out error, null, ErpOperationCatalog.TryGet);

    /// <summary>
    /// <paramref name="existingOperations"/> are the ERP operation names the page's current saved or published definition
    /// already uses: a deprecated operation is rejected only for new use, so a page that already has it stays editable.
    /// </summary>
    internal static bool Validate(string json, out string? error, IReadOnlySet<string>? existingOperations) =>
        Validate(json, out error, existingOperations, ErpOperationCatalog.TryGet);

    /// <summary>Test seam: <paramref name="lookup"/> replaces the production catalog.</summary>
    internal static bool Validate(string json, out string? error, IReadOnlySet<string>? existingOperations, ErpOperationLookup lookup) =>
        Validate(json, out error, existingOperations, lookup, catalog: null);

    /// <summary>
    /// <paramref name="catalog"/> is the tenant's active catalog that <c>dataSource</c> / <c>action</c> queries reference;
    /// with null a definition carrying such a reference is rejected.
    /// </summary>
    internal static bool Validate(string json, out string? error, IReadOnlySet<string>? existingOperations, ErpOperationLookup lookup, CatalogBundle? catalog)
    {
        error = null;
        var bytes = System.Text.Encoding.UTF8.GetByteCount(json);
        if (bytes > MaxBytesV2) { error = "Sayfa tanımı izin verilen boyutu aşıyor (sürüm 1: 64 KiB, sürüm 2: 128 KiB)."; return false; }
        try
        {
            using var doc = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 8 });
            var root = doc.RootElement;
            var version = root.ValueKind == JsonValueKind.Object && root.TryGetProperty("schemaVersion", out var versionElement)
                && versionElement.ValueKind == JsonValueKind.Number && versionElement.TryGetInt32(out var number) ? number : 0;
            if (version == 1 && bytes > MaxBytesV1) { error = "Sayfa tanımı 64 KiB sınırını aşıyor."; return false; }
            if (version is not (1 or 2) || !OnlyKeys(root, version == 2 ? RootKeysV2 : RootKeys)
                || !root.TryGetProperty("components", out var components) || components.ValueKind != JsonValueKind.Array
                || components.GetArrayLength() > (version == 2 ? MaxComponentsV2 : MaxComponentsV1))
            { error = "Tanım schemaVersion 1 veya 2 ve en fazla 80 bileşenli (sürüm 2: 120) components dizisi içermelidir."; return false; }
            var context = new Context(version) { Template = version == 2 ? PageTemplateRules.DeclaredName(root) : null, Lookup = lookup, ExistingOperations = existingOperations ?? new HashSet<string>(), Catalog = catalog };
            var queries = new List<PageQuery>();
            if (context.V2 && root.TryGetProperty("queries", out var queryArray) && !ValidateQueries(queryArray, context, queries, out error)) return false;
            foreach (var pageQuery in queries) { context.QueryById[pageQuery.Id] = pageQuery; context.ExactNames.Add(pageQuery.Name); }
            foreach (var component in components.EnumerateArray())
                if (!ValidateComponent(component, context, 0, out error)) return false;
            // Göstergenin süzeceği hedef: bir giriş ya da süzgeç alanının bir süzgeci ("<süzgeçAlanı>.<anahtar>").
            if (context.PendingFilterInputs.FirstOrDefault(x => !context.InputIds.Contains(x) && !IsFilterBarTarget(context, x)) is { } missingInput)
            { error = $"Göstergenin süzeceği giriş bileşeni sayfada yok: {missingInput}."; return false; }
            if (!ResolveLayoutReferences(context, out error)) return false;
            if (context.V2 && root.TryGetProperty("template", out _))
            {
                root.TryGetProperty("queries", out var templateQueries);
                if (PageTemplateRules.ValidateTemplate(root, components, templateQueries) is { } templateError) { error = templateError; return false; }
                if (PageTemplateRules.ValidateBarButtons(components, PageTemplateRules.TemplateName(root)) is { } barButtonError) { error = barButtonError; return false; }
            }
            if (TenantCustomPageQueries.FindCycle(queries) is { } cycle)
            { error = $"Sorgular arasında döngüsel bağımlılık var: {cycle}."; return false; }
            return true;
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException or FormatException)
        { error = "Sayfa tanımı geçerli JSON/schema değil."; return false; }
    }

    private static bool ValidateQueries(JsonElement queries, Context context, List<PageQuery> result, out string? error)
    {
        error = null;
        if (queries.ValueKind != JsonValueKind.Array || queries.GetArrayLength() > MaxQueries)
        { error = $"Sayfada en fazla {MaxQueries} sorgu tanımlanabilir."; return false; }
        // Ids are compared ordinally at runtime but must not differ only by casing.
        var queryIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var pendingSources = new List<(string Name, string Operation, string Source, IReadOnlyList<string>? BodyMapRoute)>();
        foreach (var query in queries.EnumerateArray())
        {
            if (query.ValueKind != JsonValueKind.Object)
            { error = "Her sorgu yalnız id, name, kind, sql, parameters ve runOn alanlarını içermelidir."; return false; }
            var isOperation = query.TryGetProperty("operation", out _);
            if (isOperation && query.TryGetProperty("sql", out _))
            { error = "Bir sorgu ya sql ya da operation alanını içerebilir; ikisi birlikte kullanılamaz."; return false; }
            if (QuerySourceKeys.Count(key => query.TryGetProperty(key, out _)) > 1)
            { error = "Bir sorgu sql, operation, dataSource ve action alanlarından yalnız birini içerebilir."; return false; }
            var referenceKey = query.TryGetProperty("dataSource", out _) ? "dataSource" : query.TryGetProperty("action", out _) ? "action" : null;
            var keys = isOperation ? OperationQueryKeys : referenceKey == "dataSource" ? CatalogQueryKeys : referenceKey == "action" ? CatalogActionQueryKeys : QueryKeys;
            if (!OnlyKeys(query, keys) || keys.Any(key => !OptionalQueryKeys.Contains(key) && !query.TryGetProperty(key, out _)))
            {
                error = isOperation ? "ERP işlemi sorgusu yalnız id, name, kind, operation, parameters ve runOn alanlarını içermelidir."
                    : referenceKey is not null ? $"Katalog sorgusu yalnız id, name, kind, {referenceKey}, parameters ve runOn alanlarını içermelidir."
                    : "Her sorgu yalnız id, name, kind, sql, parameters ve runOn alanlarını içermelidir.";
                return false;
            }
            var id = StringOf(query, "id");
            if (id is not { Length: >= 1 and <= 64 } || !id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') || !queryIds.Add(id))
            { error = "Sorgu kimlikleri benzersiz, 1–64 karakter ve yalnız harf/rakam/-/_ olmalıdır."; return false; }
            var name = StringOf(query, "name");
            if (!ValidName(name, context, out error)) return false;
            var kind = StringOf(query, "kind");
            if (kind is not ("read" or "insert" or "update" or "delete"))
            { error = $"'{name}' sorgusu: tür read, insert, update veya delete olmalıdır."; return false; }
            var runOnElement = query.GetProperty("runOn");
            string? runOn;
            if (runOnElement.ValueKind == JsonValueKind.Array)
            {
                // Değişince yeniden çalışan okuma (önizleme): sayfa açılınca "load" gibi, sonra listelenen bileşenler değişince.
                if (kind != "read")
                { error = $"'{name}' sorgusu veri değiştirdiği için yalnız elle (manual) çalıştırılabilir."; return false; }
                if (!TryReadIds(runOnElement, MaxRunOnComponents, out var runOnNames) || runOnNames.Any(x => !TenantCustomPageQueries.IsValidName(x)))
                { error = $"'{name}' sorgusu: runOn dizisi 1–{MaxRunOnComponents} farklı bileşen adı içermelidir."; return false; }
                context.PendingRunOn.Add((name!, runOnNames));
                runOn = RunOnChange;
            }
            else
            {
                runOn = StringOf(query, "runOn");
                if (runOn is not ("load" or "manual")) { error = $"'{name}' sorgusu: runOn load, manual ya da bileşen adları dizisi olmalıdır."; return false; }
                if (kind != "read" && runOn != "manual")
                { error = $"'{name}' sorgusu veri değiştirdiği için yalnız elle (manual) çalıştırılabilir."; return false; }
            }
            if (query.TryGetProperty("runDebounceMs", out var debounce)
                && (runOn != RunOnChange || !IsIntIn(debounce, MinRunDebounceMs, MaxRunDebounceMs)))
            { error = $"'{name}' sorgusu: runDebounceMs yalnız runOn dizisiyle ve {MinRunDebounceMs}–{MaxRunDebounceMs} arasında bir tam sayı olabilir."; return false; }
            if (isOperation)
            {
                if (!ValidateOperationQuery(query, id, name!, kind, StringOf(query, "operation"), context, result, pendingSources, out error)) return false;
                continue;
            }
            if (referenceKey is not null)
            {
                if (!ValidateCatalogReference(query, id, name!, kind, referenceKey, context, result, pendingSources, out error)) return false;
                continue;
            }
            var sql = StringOf(query, "sql");
            if (sql is null) { error = $"'{name}' sorgusu: SQL metni gerekli."; return false; }
            if (sql.Contains("{{", StringComparison.Ordinal) || sql.Contains("}}", StringComparison.Ordinal))
            { error = $"'{name}' sorgusu: SQL içinde {{{{ }}}} ifadesi kullanılamaz; değerleri parametreyle bağlayın."; return false; }
            string? sqlError;
            if (kind == "read" ? !ReportEndpoints.TryValidateReadOnlySql(sql, out sqlError) : !ReportEndpoints.TryValidateWriteSql(sql, kind, out sqlError))
            { error = $"'{name}' sorgusu: {sqlError}"; return false; }

            if (!ReadParameters(query, name!, MaxQueryParameters, allowCollections: false, out var parameters, out var declared, out error)) return false;
            var used = TenantCustomPageQueries.SqlParameterNames(sql);
            if (used.FirstOrDefault(x => !declared.Contains(x)) is { } undeclared)
            { error = $"'{name}' sorgusu tanımlanmamış bir parametre kullanıyor: @{undeclared}."; return false; }
            if (declared.FirstOrDefault(x => !used.Contains(x)) is { } unused)
            { error = $"'{name}' sorgusundaki '{unused}' parametresi SQL içinde kullanılmıyor."; return false; }
            context.QueryKinds.Add(id, kind);
            result.Add(new PageQuery(id, name!, kind, sql, parameters, runOn));
        }
        // An update that starts from a source record (or a body map built from a source read) needs that read on the same page.
        foreach (var (name, operation, source, bodyMapRoute) in pendingSources)
        {
            if (!result.Any(x => string.Equals(x.Operation, source, StringComparison.Ordinal)))
            { error = $"'{name}' sorgusu: '{operation}' işlemi için sayfada '{source}' okuma sorgusu olmalıdır."; return false; }
            if (bodyMapRoute is not null && BodyMapBindingError(name, source, bodyMapRoute, result) is { } bindingError)
            { error = bindingError; return false; }
        }
        return true;
    }

    /// <summary>Reads and checks a query's parameter list (names unique case-insensitively, known types, single-path bindings).</summary>
    private static bool ReadParameters(JsonElement query, string name, int maxParameters, bool allowCollections, out List<PageQueryParameter> parameters,
        out HashSet<string> declared, out string? error)
    {
        error = null;
        parameters = [];
        // SQL Server parameter names are matched case-insensitively.
        declared = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var parametersElement = query.GetProperty("parameters");
        if (parametersElement.ValueKind != JsonValueKind.Array || parametersElement.GetArrayLength() > maxParameters)
        { error = $"'{name}' sorgusu en fazla {maxParameters} parametre içerebilir."; return false; }
        foreach (var parameter in parametersElement.EnumerateArray())
        {
            if (parameter.ValueKind != JsonValueKind.Object || !OnlyKeys(parameter, ParameterKeys) || ParameterKeys.Any(key => !parameter.TryGetProperty(key, out _)))
            { error = $"'{name}' sorgusu: parametreler yalnız name, binding ve type alanlarını içermelidir."; return false; }
            var parameterName = StringOf(parameter, "name");
            if (parameterName is not null && TenantCustomPageQueries.ObjectKeyNames.Contains(parameterName))
            { error = $"'{name}' sorgusu: '{parameterName}' ayrılmış bir addır; başka bir parametre adı seçin."; return false; }
            // ERP operation queries may also bind dotted body parameters (address.city); the operation must declare them.
            var validName = TenantCustomPageQueries.IsValidName(parameterName) || allowCollections && IsDottedParameterName(parameterName);
            if (!validName || !declared.Add(parameterName!))
            { error = $"'{name}' sorgusu: parametre adları benzersiz olmalı, harf veya _ ile başlamalı ve harf/rakam/_ içermelidir."; return false; }
            var type = StringOf(parameter, "type");
            if (type is null || !(ParameterTypes.Contains(type)
                    || (allowCollections && (CollectionParameterTypes.Contains(type) || OperationScalarParameterTypes.Contains(type)))))
            { error = $"'{name}' sorgusundaki '{parameterName}' parametresinin türü text, int, decimal, date, bool veya guid olmalıdır."; return false; }
            var binding = StringOf(parameter, "binding");
            if (binding is null || !TenantCustomPageQueries.TryParseBindingPath(binding, out _))
            { error = $"'{name}' sorgusundaki '{parameterName}' parametresinin bağlaması tek bir {{{{yol}}}} ifadesi olmalıdır."; return false; }
            parameters.Add(new PageQueryParameter(parameterName, binding, type));
        }
        return true;
    }

    /// <summary>A one-level dotted body parameter name (<c>address.city</c>): two valid names joined by one dot.</summary>
    internal static bool IsDottedParameterName(string? name) =>
        name is not null && name.Split('.') is [var parent, var child]
        && TenantCustomPageQueries.IsValidName(parent) && TenantCustomPageQueries.IsValidName(child);

    /// <summary>
    /// A query bound to a named ERP operation: the operation must exist and not be deprecated, the kind must equal its
    /// page kind, every parameter must be one of the operation's with the same type, and every required route/body
    /// parameter must be bound (route parameters of an operation with a source read come from that read's record).
    /// </summary>
    private static bool ValidateOperationQuery(JsonElement query, string id, string name, string kind, string? operationName, Context context,
        List<PageQuery> result, List<(string Name, string Operation, string Source, IReadOnlyList<string>? BodyMapRoute)> pendingSources, out string? error,
        bool allowDeprecated = false)
    {
        if (operationName is null || !context.Lookup(operationName, out var operation))
        { error = UnknownOperationError(operationName ?? ""); return false; }
        if (operation.Deprecated && !allowDeprecated && !context.ExistingOperations.Contains(operationName))
        { error = DeprecatedOperationError(operationName); return false; }
        if (kind != operation.PageKind)
        { error = $"'{name}' sorgusu: '{operationName}' işlemi için tür {operation.PageKind} olmalıdır."; return false; }
        if (!ReadParameters(query, name, MaxOperationQueryParameters, allowCollections: true, out var parameters, out _, out error)) return false;
        foreach (var parameter in parameters)
        {
            var declared = operation.Parameters.FirstOrDefault(x => string.Equals(x.Name, parameter.Name, StringComparison.Ordinal));
            if (declared is null)
            {
                // A body-map operation also takes map values by custom field code; anything else stays undeclared.
                if (!IsBodyMapParameter(operation, parameter.Name))
                { error = $"'{name}' sorgusu: '{parameter.Name}' parametresi '{operationName}' işleminde tanımlı değil."; return false; }
                if (parameter.Type != "text")
                { error = $"'{name}' sorgusundaki '{parameter.Name}' parametresinin türü text olmalıdır."; return false; }
                continue;
            }
            if (declared.Type != parameter.Type)
            { error = $"'{name}' sorgusundaki '{parameter.Name}' parametresinin türü {declared.Type} olmalıdır."; return false; }
            if (CollectionParameterTypes.Contains(declared.Type) && !RecordCollectionBinding(name, parameter, context, out error)) return false;
        }
        var missing = operation.Parameters.FirstOrDefault(x => x.Required
            && (x.In == "body" || (x.In == "route" && operation.SourceOperation is null))
            && !parameters.Any(p => string.Equals(p.Name, x.Name, StringComparison.Ordinal)));
        if (missing is not null)
        { error = $"'{name}' sorgusu: '{operationName}' işleminin '{missing.Name}' parametresi bağlanmalıdır."; return false; }
        if (operation.SourceOperation is { } source) pendingSources.Add((name, operationName, source, null));
        // The map starts from the source read's rows, so that read must be on the page and read the same record.
        if (operation.BodyMap is { } bodyMap)
        {
            var sourceRoute = context.Lookup(bodyMap.SourceOperation, out var sourceOperation)
                ? sourceOperation.Parameters.Where(x => x.In == "route").Select(x => x.Name).ToHashSet(StringComparer.Ordinal) : [];
            pendingSources.Add((name, operationName, bodyMap.SourceOperation,
                operation.Parameters.Where(x => x.In == "route" && sourceRoute.Contains(x.Name)).Select(x => x.Name).ToArray()));
        }
        context.QueryKinds.Add(id, kind);
        result.Add(new PageQuery(id, name, kind, "", parameters, query.GetProperty("runOn").ValueKind == JsonValueKind.Array ? RunOnChange : StringOf(query, "runOn")!, operationName));
        error = null;
        return true;
    }

    /// <summary>
    /// A query that references a code of the tenant's active catalog. The code must name an item of the referenced kind
    /// (data source or action) whose query kind equals the page query's. A SQL-backed item needs the same parameter names
    /// and types (bindings follow the SQL query rules); an operation-backed item is checked by the ERP operation rules with
    /// the item's operation. The recorded query carries the code, never the item's SQL or operation.
    /// </summary>
    private static bool ValidateCatalogReference(JsonElement query, string id, string name, string kind, string referenceKey, Context context,
        List<PageQuery> result, List<(string Name, string Operation, string Source, IReadOnlyList<string>? BodyMapRoute)> pendingSources, out string? error)
    {
        if (context.Catalog is null) { error = NoActiveCatalogError; return false; }
        var code = StringOf(query, referenceKey);
        var item = code is null ? null : context.Catalog.Find(code);
        if (item is null) { error = $"'{name}' sorgusu: katalogda '{code}' öğesi bulunamadı."; return false; }
        if (item.ItemKind != referenceKey)
        {
            error = referenceKey == "dataSource" ? $"'{name}' sorgusu: '{code}' bir veri kaynağı değil, eylemdir."
                : $"'{name}' sorgusu: '{code}' bir eylem değil, veri kaynağıdır.";
            return false;
        }
        if (kind != item.QueryKind) { error = $"'{name}' sorgusu: '{code}' katalog öğesi için tür {item.QueryKind} olmalıdır."; return false; }
        var dataSource = referenceKey == "dataSource" ? code : null;
        var action = referenceKey == "action" ? code : null;
        if (item.ErpOperation is { } operation)
        {
            // The catalog item was accepted when its release was installed; an operation deprecated since then stays
            // usable through it (grandfathered, like the lenient catalog read). Activation never installs a new one.
            if (!ValidateOperationQuery(query, id, name, kind, operation, context, result, pendingSources, out error, allowDeprecated: true)) return false;
            // Recorded as a reference: it must not satisfy another query's source read or count as a page operation.
            // The component rules (paging, result columns, body maps, calc, sequences) still see the item's operation.
            result[^1] = result[^1] with { Operation = null, DataSource = dataSource, Action = action };
            context.ReferenceOperations[id] = operation;
            return true;
        }
        if (!ReadParameters(query, name, MaxQueryParameters, allowCollections: false, out var parameters, out _, out error)) return false;
        if (parameters.Count != item.Parameters.Count
            || item.Parameters.Any(x => !parameters.Any(p => string.Equals(p.Name, x.Name, StringComparison.Ordinal) && p.Type == x.Type)))
        {
            error = $"'{name}' sorgusu: parametreler '{code}' katalog öğesininkilerle aynı ad ve türde olmalıdır ({string.Join(", ", item.Parameters.Select(x => $"{x.Name}: {x.Type}"))}).";
            return false;
        }
        context.QueryKinds.Add(id, kind);
        result.Add(new PageQuery(id, name, kind, "", parameters,
            query.GetProperty("runOn").ValueKind == JsonValueKind.Array ? RunOnChange : StringOf(query, "runOn")!, DataSource: dataSource, Action: action));
        error = null;
        return true;
    }

    private static readonly Regex CollectionBindingPath = new(@"^([A-Za-z_][A-Za-z0-9_]{0,63})\.(satirlar|seciliSatirler|degerler)$", RegexOptions.CultureInvariant);

    /// <summary>
    /// A list parameter binds exactly <c>{{grid.satirlar}}</c> and a map parameter exactly <c>{{blok.degerler}}</c>;
    /// the pair is kept for the component rules, which check the root's component type.
    /// </summary>
    private static bool RecordCollectionBinding(string name, PageQueryParameter parameter, Context context, out string? error)
    {
        var match = TenantCustomPageQueries.TryParseBinding(parameter.Binding, out var path) ? CollectionBindingPath.Match(path) : Match.Empty;
        var segmentOk = parameter.Type == "list" ? match.Groups[2].Value is "satirlar" or "seciliSatirler" : match.Groups[2].Value == "degerler";
        if (!match.Success || !segmentOk || !TenantCustomPageQueries.IsValidName(match.Groups[1].Value))
        {
            error = parameter.Type == "list"
                ? $"'{name}' sorgusundaki '{parameter.Name}' parametresi {{{{<ızgara>.satirlar}}}} biçiminde bağlanmalıdır."
                : $"'{name}' sorgusundaki '{parameter.Name}' parametresi {{{{<blok>.degerler}}}} biçiminde bağlanmalıdır.";
            return false;
        }
        context.PendingCollectionBindings.Add((name, parameter.Name, parameter.Type, match.Groups[1].Value, path));
        error = null;
        return true;
    }

    private static readonly Regex BodyMapParameterName = new("^[A-Z][A-Z0-9_]{0,39}$", RegexOptions.CultureInvariant);

    /// <summary>
    /// An undeclared parameter of a body-map operation: a custom field code (<c>^[A-Z][A-Z0-9_]{0,39}$</c>) that does not
    /// collide case-insensitively with a declared parameter.
    /// </summary>
    private static bool IsBodyMapParameter(ErpOperation operation, string parameterName) =>
        operation.BodyMap is not null && BodyMapParameterName.IsMatch(parameterName)
        && !operation.Parameters.Any(x => string.Equals(x.Name, parameterName, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// Every read query of <paramref name="source"/> must bind each shared route parameter exactly as the write does:
    /// otherwise the map could be built from another record's values (fails closed when several reads exist).
    /// </summary>
    private static string? BodyMapBindingError(string name, string source, IReadOnlyList<string> sharedRouteParameters, List<PageQuery> queries)
    {
        var write = queries.First(x => x.Name == name);
        foreach (var read in queries.Where(x => string.Equals(x.Operation, source, StringComparison.Ordinal)))
            foreach (var parameter in sharedRouteParameters)
            {
                var writeBinding = write.Parameters.FirstOrDefault(x => x.Name == parameter)?.Binding;
                var readBinding = read.Parameters.FirstOrDefault(x => x.Name == parameter)?.Binding;
                if (writeBinding is null || !string.Equals(writeBinding, readBinding, StringComparison.Ordinal))
                    return $"'{name}' sorgusu: '{parameter}' bağlaması '{source}' sorgusununkiyle aynı olmalıdır.";
            }
        return null;
    }

    private static bool ValidName(string? name, Context context, out string? error)
    {
        error = null;
        if (name is not null && TenantCustomPageQueries.ObjectKeyNames.Contains(name)) { error = $"'{name}' ayrılmış bir addır; başka bir ad seçin."; return false; }
        if (!TenantCustomPageQueries.IsValidName(name))
        { error = "Sorgu ve bileşen adları harf veya _ ile başlamalı, en fazla 64 harf/rakam/_ içermelidir."; return false; }
        if (TenantCustomPageQueries.ReservedNames.Contains(name!) || RuntimeReservedNames.Contains(name!)) { error = $"'{name}' ayrılmış bir addır; başka bir ad seçin."; return false; }
        if (!context.Names.Add(name!)) { error = $"'{name}' adı sayfada birden fazla kez kullanılıyor (büyük/küçük harf fark etmez)."; return false; }
        return true;
    }

    private static bool ValidateComponent(JsonElement component, Context context, int depth, out string? error)
    {
        error = null;
        if (depth > 4 || component.ValueKind != JsonValueKind.Object || !OnlyKeys(component, context.V2 ? ComponentKeysV2 : ComponentKeys)
            || !component.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.String
            || !component.TryGetProperty("type", out var type) || type.ValueKind != JsonValueKind.String)
        { error = "Bileşen biçimi geçersiz veya iç içe geçme sınırı aşıldı."; return false; }
        var idText = id.GetString()!; var typeText = type.GetString()!;
        if (idText.Length is < 1 or > 64 || !idText.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') || !context.Ids.Add(idText))
        { error = "Bileşen kimlikleri benzersiz, kısa ve yalnızca harf/rakam/-/_ içermelidir."; return false; }
        if (context.Template == "belge" && typeText == "editableGrid")
        { error = "Belge sayfasında 'editableGrid' kullanılamaz; satırlar ve hesap modelden gelir."; return false; }
        if (context.V2 && PageTemplateRules.BelgeParts.ContainsKey(typeText))
        {
            // Belge parçaları yalnız belge sayfasının üst düzeyinde durur; seçtikleri kodları PageTemplateRules.ValidateBelge denetler.
            if (context.Template != "belge" || depth != 0 || component.TryGetProperty("children", out _) || component.TryGetProperty("name", out _))
            { error = $"'{typeText}' yalnız belge kalıbında, üst düzeyde kullanılabilir."; return false; }
            context.ComponentTypesById[idText] = typeText;
            context.TopLevelIds.Add(idText);
            if (!component.TryGetProperty("props", out var partProps) || partProps.ValueKind != JsonValueKind.Object)
            { error = $"'{typeText}' bileşeninin özellikleri olmalı."; return false; }
            error = PageTemplateRules.ValidateBelgePartProps(typeText, partProps);
            return error is null;
        }
        if (!(context.V2 ? ComponentTypesV2 : ComponentTypes).Contains(typeText)) { error = $"İzin verilmeyen bileşen türü: {typeText}."; return false; }
        context.ComponentTypesById[idText] = typeText;
        if (depth == 0) context.TopLevelIds.Add(idText);
        // Belge: komutlar belge modelinden gelir. Liste, Kayıt kartı, Serbest: tek çubuk, üst düzeyde 'commands' yerinde (PageTemplateRules).
        if (typeText == "actionBar" && context.Template == "belge") { error = PageTemplateRules.BelgeKomut; return false; }
        if (typeText == "actionBar" && ++context.ActionBarCount > 1)
        { error = context.Template is null ? "Sayfada en fazla bir İşlem Çubuğu (actionBar) bulunabilir." : PageTemplateRules.KomutYeri; return false; }
        if (typeText == "input") context.InputIds.Add(idText);
        if (component.TryGetProperty("name", out var nameElement)
            && (nameElement.ValueKind != JsonValueKind.String || !ValidName(nameElement.GetString(), context, out error)))
        { error ??= "Bileşen adı metin olmalıdır."; return false; }
        var componentName = component.TryGetProperty("name", out var validName) ? validName.GetString() : null;
        if (componentName is not null) { context.ExactNames.Add(componentName); context.ComponentIdsByName[componentName] = idText; }
        if (component.TryGetProperty("props", out var props))
        {
            if (context.V2 && props.ValueKind == JsonValueKind.Object && props.EnumerateObject().Count() > MaxPropsV2)
            { error = $"Bileşen en fazla {MaxPropsV2} özellik içerebilir."; return false; }
            if (props.ValueKind != JsonValueKind.Object || props.EnumerateObject().Count() > MaxPropsV1 && !context.V2 || !OnlyKeys(props, context.V2 ? SafePropsV2 : SafeProps))
            { error = "Bileşen özellikleri izin verilen statik alanlarla sınırlıdır."; return false; }
            if ((props.TryGetProperty("catalogComponent", out _) || props.TryGetProperty("componentSettings", out _))
                && !ValidateCatalogComponentProps(props, typeText, out error)) return false;
            foreach (var prop in props.EnumerateObject())
            {
                if (prop.Name is "catalogComponent" or "componentSettings") continue;
                if (prop.Name is "params" or "openParams")
                {
                    if (!context.V2 || !ValidatePageParams(prop.Value, typeText, prop.Name, out error)) { error ??= $"'{prop.Name}' geçersiz."; return false; }
                    continue;
                }
                if (prop.Name is "css" or "javascript")
                {
                    var maxCodeLength = prop.Name == "javascript" && context.V2 ? 20000 : 4000;
                    if (typeText != "code" || prop.Value.ValueKind != JsonValueKind.String || (prop.Value.GetString()?.Length ?? 0) > maxCodeLength
                        || prop.Name == "css" && HasExternalCss(prop.Value.GetString() ?? ""))
                    { error = $"'{prop.Name}' yalnızca yalıtılmış kod bileşeninde, {(maxCodeLength == 20000 ? "20000" : "4000")} karakter sınırında kullanılabilir."; return false; }
                    continue;
                }
                if (prop.Name == "hidden")
                {
                    // Gizli giriş (v2): çizilmez, değerini tutar (ör. adım adım sayfanın seçili kaydı).
                    if (!(typeText == "code" || context.V2 && typeText == "input") || prop.Value.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
                    { error = "'hidden' yalnızca kod ve giriş bileşeninde, doğru/yanlış değeriyle kullanılabilir."; return false; }
                    continue;
                }
                // Izgaranın nesne değerli motor özellikleri ValidateGridEngineProps içinde tümüyle denetlenir.
                if (context.V2 && typeText == "editableGrid" && GridEngineObjectProps.Contains(prop.Name))
                    continue;
                // Öğeleri {{yol}} şablonu taşıyan listeler; kendi doğrulayıcıları her şablonu SafeBindableText ile denetler.
                if (context.V2 && (prop.Name is "assignments" or "fieldUnits" || prop.Name == "fields" && typeText == "recordHeader"))
                    continue;
                // Ortak detay paneli (card, variant panel): alt başlık alanları ve alt eylem bileşen kimlikleri; yalnız kısa düz metin dizileri.
                if (context.V2 && prop.Name is "subtitleFields" or "actionIds" && typeText == "card" && prop.Value.ValueKind == JsonValueKind.Array
                    && prop.Value.GetArrayLength() is >= 1 and <= 12
                    && prop.Value.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && x.GetString() is { Length: >= 1 and <= 64 } v && v.All(char.IsLetterOrDigit)))
                    continue;
                // Dialog assignOnSave templates are validated as a bounded list below, then targets resolve after all inputs are visited.
                if (context.V2 && typeText == "dialog" && prop.Name == "assignOnSave")
                    continue;
                // Sekme etiketleri {{yol}} taşıyabilir (ör. "Birimler {{birimler.rowCount}}": sondaki bağlama sekme sayacıdır);
                // biçimi ValidateTabsProps denetler.
                if (context.V2 && prop.Name == "tabs" && typeText == "tabs" && prop.Value.ValueKind == JsonValueKind.Array
                    && prop.Value.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && SafeBindableText(x.GetString()!)))
                    continue;
                // Tarih girişinin boş varsayılanı tek bir tarih bağlaması olabilir ({{bugun}}); biçimi ValidateTextFallbackProps denetler.
                if (context.V2 && prop.Name == "emptyDefault" && typeText == "input" && StringOf(props, "inputType") == "date"
                    && prop.Value.ValueKind == JsonValueKind.String && EmptyDefaultDate.IsMatch(prop.Value.GetString()!))
                    continue;
                // Parçalı metin: her parça {{yol}} taşıyabilir; biçimi ValidateTextFallbackProps denetler.
                if (context.V2 && prop.Name == "parts" && typeText == "text" && prop.Value.ValueKind == JsonValueKind.Array
                    && prop.Value.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && SafeBindableText(x.GetString()!)))
                    continue;
                if (MessageLimits.TryGetValue(prop.Name, out var messageLimit)
                    && (prop.Value.ValueKind != JsonValueKind.String || prop.Value.GetString()!.Length > messageLimit))
                { error = $"'{prop.Name}' en fazla {messageLimit} karakterlik metin olmalıdır."; return false; }
                if (ConditionTextProps.Contains(prop.Name))
                {
                    // Conditions are parsed by PageConditionExpression later; only their ordering operators may use < and >.
                    if (!SafeConditionValue(prop.Value))
                    { error = $"'{prop.Name}' özelliği yalnızca sınırlı statik metin/sayı/bool/dizi/değer içerebilir."; return false; }
                    continue;
                }
                var bindable = context.V2 && BindableProps.Contains(prop.Name) && prop.Value.ValueKind == JsonValueKind.String;
                if (bindable ? !SafeBindableText(prop.Value.GetString()!) : !SafeValue(prop.Value, 0))
                {
                    error = bindable
                        ? $"'{prop.Name}' özelliği yalnızca sınırlı metin ve geçerli {{{{yol}}}} ifadeleri içerebilir."
                        : $"'{prop.Name}' özelliği yalnızca sınırlı statik metin/sayı/bool/dizi/değer içerebilir.";
                    return false;
                }
            }
            foreach (var key in new[] { "width", "margin", "padding", "borderRadius" })
                if (props.TryGetProperty(key, out var dimension) && (!dimension.TryGetInt32(out var number) || key == "width" && number is < 1 or > 12 || key != "width" && number is < 0 or > 64 || key == "borderRadius" && number > 32))
                { error = $"'{key}' ölçüsü izin verilen aralığın dışında."; return false; }
            foreach (var key in new[] { "backgroundColor", "textColor" })
                if (props.TryGetProperty(key, out var color) && (color.ValueKind != JsonValueKind.String || !IsHexColor(color.GetString())))
                { error = $"'{key}' yalnızca #RRGGBB renk kodu olabilir."; return false; }
            if (props.TryGetProperty("items", out var items) && (typeText is not ("list" or "alert" or "card") || items.ValueKind != JsonValueKind.Array
                || items.GetArrayLength() > 40 || items.EnumerateArray().Any(item => item.ValueKind != JsonValueKind.String)))
            { error = "Liste, bilgi ve bildirim bileşeni en fazla 40 metin öğesi içerebilir."; return false; }
            if (props.TryGetProperty("textAlign", out var textAlign) && (typeText is not ("heading" or "text" or "label" or "section")
                || textAlign.ValueKind != JsonValueKind.String || textAlign.GetString() is not ("start" or "center")))
            { error = "'textAlign' yalnız metin bileşenlerinde start veya center olabilir."; return false; }
            if (props.TryGetProperty("dismissible", out var dismissible) && (typeText is not ("alert" or "card") || !IsBool(dismissible)))
            { error = "'dismissible' yalnız bildirim ve bilgi kartında true veya false olabilir."; return false; }
            if (props.TryGetProperty("compareValue", out var compareValue) && (typeText != "metric"
                || compareValue.ValueKind != JsonValueKind.String || compareValue.GetString()!.Length > 200))
            { error = "'compareValue' yalnız göstergede en fazla 200 karakterlik metin olabilir."; return false; }
            if (typeText == "metric" && props.TryGetProperty("size", out var metricSize)
                && (metricSize.ValueKind != JsonValueKind.String || metricSize.GetString() is not ("sm" or "lg")))
            { error = "Göstergede 'size' sm veya lg olmalıdır."; return false; }
            if (props.TryGetProperty("progressTotal", out var progressTotal) && (typeText != "progress"
                || progressTotal.ValueKind != JsonValueKind.String || progressTotal.GetString()!.Length > 200))
            { error = "'progressTotal' yalnız ilerleme göstergesinde en fazla 200 karakterlik metin olabilir."; return false; }
            if (props.TryGetProperty("variant", out var variant) && (typeText is "alert" or "badge" || context.V2 && typeText == "metric")
                && (variant.ValueKind != JsonValueKind.String || variant.GetString() is not ("info" or "success" or "warning" or "danger")))
            { error = "Bileşen görünüm türü info, success, warning veya danger olmalıdır."; return false; }
            if (props.TryGetProperty("actionType", out var actionType) && (typeText != "button" || actionType.ValueKind != JsonValueKind.String
                || actionType.GetString() is not ("workflow" or "query" or "sequence" or "openDialog" or "link" or "erpPage" or "page" or "setInput") || actionType.GetString() != "workflow" && !context.V2))
            {
                error = context.V2 ? "Düğme eylem türü iş akışı (workflow), sorgu (query), kayıt dizisi (sequence), pencere (openDialog), bağlantı (link), ERP ekranı (erpPage), sayfa (page) veya değer ata (setInput) olabilir." : "Düğme eylem türü yalnızca yayımlanmış iş akışı olabilir.";
                return false;
            }
            if (props.TryGetProperty("workflowId", out var workflowId) && (typeText != "button" || workflowId.ValueKind != JsonValueKind.String || !string.IsNullOrEmpty(workflowId.GetString()) && !Guid.TryParse(workflowId.GetString(), out _)))
            { error = "Düğme iş akışı kimliği geçersiz."; return false; }
            if (props.TryGetProperty("rowActionWorkflowId", out var rowActionWorkflowId) && (typeText != "dataTable" || rowActionWorkflowId.ValueKind != JsonValueKind.String || !string.IsNullOrEmpty(rowActionWorkflowId.GetString()) && !Guid.TryParse(rowActionWorkflowId.GetString(), out _)))
            { error = "Satır işlemi iş akışı kimliği geçersiz."; return false; }
            if (props.TryGetProperty("stockImageHeader", out var stockImageHeader) && !IsBool(stockImageHeader)) { error = "'stockImageHeader' doğru/yanlış olmalıdır."; return false; }
            if (props.TryGetProperty("rowActionsEnabled", out var rowActionsEnabled) && (typeText != "dataTable" || rowActionsEnabled.ValueKind is not (JsonValueKind.True or JsonValueKind.False)))
            { error = "Satır işlemleri yalnızca veri listelerinde açılıp kapatılabilir."; return false; }
            if (props.TryGetProperty("rowActionLabel", out var rowActionLabel) && (typeText != "dataTable" || rowActionLabel.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(rowActionLabel.GetString()) || rowActionLabel.GetString()!.Length > 60))
            { error = "Satır işlemi düğme metni 1–60 karakter olmalıdır."; return false; }
            if (context.V2 && !ValidateTextFallbackProps(props, typeText, out error)) return false;
            if (context.V2 && !ValidateFazAProps(props, idText, componentName, typeText, context, out error)) return false;
            if (context.V2 && !ValidateV2Props(props, typeText, context, out error)) return false;
            if (context.V2 && !ValidateLayoutProps(props, idText, typeText, context, out error)) return false;
            if (typeText == "input" && props.TryGetProperty("inputType", out var selectType) && selectType.ValueKind == JsonValueKind.String && selectType.GetString() == "select"
                && props.TryGetProperty("optionsQuery", out var selectOptions) && selectOptions.ValueKind == JsonValueKind.String)
                context.SelectInputsWithOptions.Add(idText);
            if (context.V2 && !ValidateActionBarProps(props, typeText, context, out error)) return false;
            if (context.V2 && !ValidateFazBProps(props, idText, componentName, typeText, context, out error)) return false;
            if (typeText == "dataTable" && props.TryGetProperty("query", out var anyTableQuery) && anyTableQuery.ValueKind == JsonValueKind.String)
            {
                context.QueryTables.Add(idText);
                context.TableQueries[idText] = anyTableQuery.GetString()!;
            }
            if (typeText == "dataTable" && component.TryGetProperty("name", out _) && props.TryGetProperty("query", out var tableQuery) && tableQuery.ValueKind == JsonValueKind.String)
                context.NamedQueryTables.Add(idText);
        }
        else if (context.V2 && typeText is "formCard" or "contextPanel" or "filterChips" or "facetPanel" or "tabs" or "editableGrid" or "customFieldsBlock" or "dialog" or "filterBar" or "steps")
        { error = $"'{typeText}' bileşeni için props gerekli."; return false; }
        if (component.TryGetProperty("children", out var children))
        {
            if (typeText is not ("section" or "card") || children.ValueKind != JsonValueKind.Array
                || children.GetArrayLength() > (context.V2 ? MaxComponentsV2 : MaxComponentsV1))
            { error = "Yalnızca section/card bileşenleri alt bileşen alabilir."; return false; }
            foreach (var child in children.EnumerateArray()) if (!ValidateComponent(child, context, depth + 1, out error)) return false;
        }
        return true;
    }

    private static bool ValidateV2Props(JsonElement props, string typeText, Context context, out string? error)
    {
        error = null;
        if (props.TryGetProperty("query", out var query)
            && (typeText is not ("dataTable" or "metric") || query.ValueKind != JsonValueKind.String || !context.IsReadQuery(query.GetString())))
        {
            error = typeText is "dataTable" or "metric"
                ? $"Bileşenin sorgusu sayfada tanımlı bir okuma sorgusu değil: {(query.ValueKind == JsonValueKind.String ? query.GetString() : "?")}."
                : "'query' özelliği yalnızca veri listesi ve gösterge bileşenlerinde kullanılabilir.";
            return false;
        }
        if (props.TryGetProperty("inputType", out var inputType)
            && (typeText != "input" || inputType.ValueKind != JsonValueKind.String || !InputTypes.Contains(inputType.GetString()!)))
        { error = "Giriş türü yalnızca giriş bileşeninde text, number, date, checkbox, select veya lookup olabilir."; return false; }
        if (props.TryGetProperty("optionsQuery", out var optionsQuery)
            && (typeText != "input" || optionsQuery.ValueKind != JsonValueKind.String || !context.IsReadQuery(optionsQuery.GetString())))
        { error = $"Seçenek sorgusu yalnızca giriş bileşeninde ve sayfada tanımlı bir okuma sorgusu olabilir: {(optionsQuery.ValueKind == JsonValueKind.String ? optionsQuery.GetString() : "?")}."; return false; }
        foreach (var key in new[] { "optionLabelColumn", "optionValueColumn" })
            if (props.TryGetProperty(key, out var column)
                && (typeText != "input" || column.ValueKind != JsonValueKind.String || column.GetString()!.Length is < 1 or > 128))
            { error = $"'{key}' yalnızca giriş bileşeninde 1–128 karakterlik sütun adı olabilir."; return false; }
        if (props.TryGetProperty("badgeText", out var badgeText)
            && (typeText != "recordHeader" || badgeText.ValueKind != JsonValueKind.String || badgeText.GetString()!.Length > MaxHeaderTextLength))
        { error = $"'badgeText' yalnÄ±zca kayÄ±t Ã¶zetinde en fazla {MaxHeaderTextLength} karakterlik metin olabilir."; return false; }
        if (props.TryGetProperty("badgeVisibleWhen", out var badgeVisibleWhen))
        {
            if (typeText != "recordHeader") { error = "'badgeVisibleWhen' yalnÄ±zca kayÄ±t Ã¶zetinde kullanÄ±labilir."; return false; }
            if (badgeVisibleWhen.ValueKind != JsonValueKind.String)
            { error = "'badgeVisibleWhen' koÅŸulu metin olmalÄ±dÄ±r."; return false; }
            if (!PageConditionExpression.TryParse(badgeVisibleWhen.GetString()!, out var roots, out var reason))
            { error = $"'badgeVisibleWhen' koÅŸulu geÃ§ersiz: {reason}"; return false; }
            context.PendingConditionRoots.Add(("badgeVisibleWhen", roots));
        }
        if (props.TryGetProperty("sumValueQuery", out var sumValueQuery)
            && (typeText != "metric" || sumValueQuery.ValueKind != JsonValueKind.String || !context.IsReadQuery(sumValueQuery.GetString())))
        { error = $"'sumValueQuery' yalnÄ±zca gÃ¶stergede ve sayfada tanÄ±mlÄ± bir okuma sorgusu olabilir: {(sumValueQuery.ValueKind == JsonValueKind.String ? sumValueQuery.GetString() : "?")}."; return false; }
        if (props.TryGetProperty("sumField", out var sumField)
            && (typeText != "metric" || sumField.ValueKind != JsonValueKind.String || !IsComponentFieldPath(sumField.GetString()!)))
        { error = "'sumField' yalnÄ±zca gÃ¶stergede kullanÄ±labilir ve kÄ±sa bir alan adÄ±/yolu olmalÄ±dÄ±r."; return false; }
        if (props.TryGetProperty("positiveToneColumns", out var positiveToneColumns)
            && (typeText != "dataTable" || positiveToneColumns.ValueKind != JsonValueKind.Array || positiveToneColumns.GetArrayLength() > 20
                || positiveToneColumns.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || !IsComponentFieldPath(x.GetString()!))))
        { error = "'positiveToneColumns' yalnÄ±zca veri listesinde kullanÄ±labilir ve en fazla 20 kÄ±sa sÃ¼tun adÄ±/yolu iÃ§ermelidir."; return false; }
        return ValidateDesignLanguageProps(props, typeText, context, out error) && ValidateButtonQueryAction(props, typeText, context, out error)
            && ValidateNavigationAction(props, typeText, out error);
    }

    /// <summary>
    /// A query metric's <c>countWhen</c>: the metric shows how many loaded rows of its query hold the condition. Each row
    /// is exposed as <c>&lt;sorgu&gt;.satir</c> (like a table's <c>seciliSatir</c>), so the condition must use the metric's
    /// own query name; other roots (bugun, inputs…) resolve against the page as usual.
    /// </summary>
    private static bool ValidateCountWhen(JsonElement props, JsonElement countWhen, string typeText, Context context, out string? error)
    {
        error = null;
        if (typeText != "metric" || !props.TryGetProperty("query", out var query) || query.ValueKind != JsonValueKind.String
            || !context.QueryById.TryGetValue(query.GetString()!, out var pageQuery))
        { error = "'countWhen' yalnızca sorgusu olan gösterge bileşeninde kullanılabilir."; return false; }
        if (countWhen.ValueKind != JsonValueKind.String)
        { error = "'countWhen' koşulu geçersiz: ifade metin olmalı"; return false; }
        if (!PageConditionExpression.TryParse(countWhen.GetString()!, out var roots, out var reason))
        { error = $"'countWhen' koşulu geçersiz: {reason}"; return false; }
        if (!roots.Contains(pageQuery.Name, StringComparer.Ordinal))
        { error = $"'countWhen' koşulu satır alanlarına '{pageQuery.Name}.satir.<alan>' ile başvurmalıdır."; return false; }
        context.PendingConditionRoots.Add(("countWhen", roots));
        return true;
    }

    /// <summary>Metric, badge and dataTable presentation props (design language step 2a).</summary>
    private static bool ValidateDesignLanguageProps(JsonElement props, string typeText, Context context, out string? error)
    {
        error = null;
        if (props.TryGetProperty("icon", out var icon) && typeText is "metric" or "recordHeader"
            && (icon.ValueKind != JsonValueKind.String || !MetricIcons.Contains(icon.GetString()!)))
        { error = "Gösterge 'icon' değeri tanımlı simgelerden biri olmalıdır (ör. box, users, wallet, warehouse, truck)."; return false; }
        // An alert's `icon`/`value` were never constrained, so saved pages keep validating: the ERP draws a status strip
        // only for the known strip icons (shield, shieldAlert, check, alert, info) and Studio offers only those.
        if (props.TryGetProperty("trendQuery", out var trendQuery)
            && (typeText != "metric" || trendQuery.ValueKind != JsonValueKind.String || !context.IsReadQuery(trendQuery.GetString())))
        {
            error = typeText == "metric"
                ? $"Göstergenin 'trendQuery' değeri sayfada tanımlı bir okuma sorgusu olmalıdır: {(trendQuery.ValueKind == JsonValueKind.String ? trendQuery.GetString() : "?")}."
                : "'trendQuery' özelliği yalnızca gösterge bileşeninde kullanılabilir.";
            return false;
        }
        var hasFilterInput = false;
        if (props.TryGetProperty("filterInput", out var filterInput))
        {
            if (typeText != "metric" || filterInput.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(filterInput.GetString()))
            { error = "'filterInput' özelliği yalnızca gösterge bileşeninde ve bir giriş bileşeni kimliğiyle (ya da süzgeç alanı.süzgeç anahtarı) kullanılabilir."; return false; }
            context.PendingFilterInputs.Add(filterInput.GetString()!);
            hasFilterInput = true;
        }
        if (props.TryGetProperty("filterValue", out var filterValue))
        {
            if (typeText != "metric" || filterValue.ValueKind != JsonValueKind.String || filterValue.GetString()!.Length > MaxFilterValueLength)
            { error = $"'filterValue' yalnızca gösterge bileşeninde ve en fazla {MaxFilterValueLength} karakterlik metin olabilir."; return false; }
            if (!hasFilterInput) { error = "'filterValue' için göstergede 'filterInput' (giriş bileşeni) da tanımlı olmalıdır."; return false; }
        }
        if (props.TryGetProperty("countWhen", out var countWhen) && !ValidateCountWhen(props, countWhen, typeText, context, out error)) return false;
        if (props.TryGetProperty("toneMap", out var toneMap)
            && !ValidateMapItems("toneMap", toneMap, typeText is "badge" or "dataTable", MaxToneMapItems, ToneMapItem,
                "Ad=info|success|warning|danger", out error)) return false;
        if (props.TryGetProperty("columnFormats", out var columnFormats)
            && !ValidateMapItems("columnFormats", columnFormats, typeText == "dataTable", MaxColumnFormats, ColumnFormatItem,
                "Sütun=text|code|number|money|date|datetime|status", out error)) return false;
        if (props.TryGetProperty("density", out var density)
            && (typeText != "dataTable" || density.ValueKind != JsonValueKind.String || density.GetString() is not ("dense" or "comfort")))
        { error = "'density' yalnızca veri listesinde dense veya comfort olabilir."; return false; }
        // An editable grid's totals name its own number columns; ValidateGridProps checks them.
        if (typeText != "editableGrid" && props.TryGetProperty("totals", out var totals))
        {
            if (typeText != "dataTable" || totals.ValueKind != JsonValueKind.Array || totals.GetArrayLength() > MaxTotals
                || totals.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || x.GetString()!.Length is < 1 or > 128))
            { error = $"'totals' yalnızca veri listesinde en fazla {MaxTotals} adet 1–128 karakterlik sütun adı içerebilir."; return false; }
            if (!props.TryGetProperty("query", out var tableQuery) || tableQuery.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(tableQuery.GetString()))
            { error = "'totals' yalnızca sorguya bağlı (query) veri listesinde kullanılabilir."; return false; }
        }
        return true;
    }

    private static bool AllowedOn(string prop, string typeText) => prop switch
    {
        "inputs" => typeText is "formCard" or "filterChips" or "facetPanel",
        "columns" => true,
        "table" => typeText is "contextPanel" or "filterBar",
        "fields" => typeText is "contextPanel" or "recordHeader",
        "relatedQuery" or "relatedTitle" => typeText == "contextPanel",
        "facetCounts" => typeText == "facetPanel",
        _ => true
    };

    /// <summary>formCard, contextPanel, filterChips and facetPanel props (design language step 2b); references resolve after the loop.</summary>
    private static bool ValidateLayoutProps(JsonElement props, string id, string typeText, Context context, out string? error)
    {
        error = null;
        foreach (var key in new[] { "inputs", "table", "fields", "relatedQuery", "relatedTitle", "facetCounts" })
            if (props.TryGetProperty(key, out _) && !AllowedOn(key, typeText))
            { error = $"'{key}' özelliği bu bileşen türünde kullanılamaz."; return false; }
        // Serbest gövdenin bölümü (üst düzey section, slot: block): üyeleri ve kolon sayısı.
        var freeBlock = context.Template == "free" && typeText == "section" && context.TopLevelIds.Contains(id) && StringOf(props, "slot") == "block";
        if (props.TryGetProperty("members", out var members))
        {
            if (!freeBlock) { error = "'members' yalnız serbest gövdenin bölümünde kullanılabilir."; return false; }
            if (members.ValueKind != JsonValueKind.Array
                || members.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(x.GetString()))
                || members.EnumerateArray().Select(x => x.GetString()).Distinct().Count() != members.GetArrayLength())
            { error = "'members' farklı bileşen kimliklerinden oluşan bir dizi olmalıdır."; return false; }
            if (members.GetArrayLength() > 12) { error = "Serbest gövdede bir bölüm en fazla 12 bileşen içerebilir."; return false; }
        }
        if (props.TryGetProperty("columns", out var columns) && (typeText is "formCard" or "customFieldsBlock" || freeBlock)
            && (columns.ValueKind != JsonValueKind.Number || !columns.TryGetInt32(out var columnCount) || columnCount is < 1 or > 3))
        { error = freeBlock ? "Bölümün 'columns' değeri 1, 2 veya 3 olmalıdır." : "Form kartının 'columns' değeri 1, 2 veya 3 olmalıdır."; return false; }
        List<string>? inputIds = null;
        if (typeText is "formCard" or "filterChips" or "facetPanel")
        {
            // Kayıt kartında bölüm (üst düzey slot:section formCard) boş kalabilir: son alanı taşınan bölüm silinmez, yer tutucu gösterir.
            var minInputs = context.Template == "record" && typeText == "formCard" && context.TopLevelIds.Contains(id)
                && StringOf(props, "slot") == "section" ? 0 : 1;
            if (!props.TryGetProperty("inputs", out var inputs) || inputs.ValueKind != JsonValueKind.Array
                || inputs.GetArrayLength() < minInputs || inputs.GetArrayLength() > MaxLayoutInputs
                || inputs.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(x.GetString())))
            { error = $"'inputs' 1–{MaxLayoutInputs} adet giriş bileşeni kimliği içeren bir dizi olmalıdır."; return false; }
            inputIds = inputs.EnumerateArray().Select(x => x.GetString()!).ToList();
            context.PendingInputLists.Add((id, typeText, inputIds));
        }
        if (typeText == "facetPanel" && props.TryGetProperty("facetCounts", out var facetCounts))
        {
            if (!ValidateMapItems("facetCounts", facetCounts, true, MaxFacetCounts, FacetCountItem, "girişKimliği=sayıSütunu", out error)) return false;
            if (facetCounts.EnumerateArray().Any(x => !inputIds!.Contains(x.GetString()!.Split('=')[0])))
            { error = "'facetCounts' öğelerindeki giriş kimliği panelin 'inputs' listesinde olmalıdır."; return false; }
        }
        if (typeText == "contextPanel")
        {
            if (!props.TryGetProperty("table", out var table) || table.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(table.GetString()))
            { error = "Bağlam panelinin 'table' değeri sayfadaki bir veri listesi kimliği olmalıdır."; return false; }
            context.PendingTables.Add((id, table.GetString()!));
            if (!props.TryGetProperty("fields", out var fields) || fields.ValueKind != JsonValueKind.Array || fields.GetArrayLength() < 1)
            { error = $"'fields' 1–{MaxContextFields} adet sütun=Etiket öğesi içermelidir."; return false; }
            if (!ValidateMapItems("fields", fields, true, MaxContextFields, ContextFieldItem, "sütun=Etiket", out error)) return false;
            if (props.TryGetProperty("relatedQuery", out var relatedQuery)
                && (relatedQuery.ValueKind != JsonValueKind.String || !context.IsReadQuery(relatedQuery.GetString())))
            { error = $"'relatedQuery' sayfada tanımlı bir okuma sorgusu olmalıdır: {(relatedQuery.ValueKind == JsonValueKind.String ? relatedQuery.GetString() : "?")}."; return false; }
            if (props.TryGetProperty("relatedTitle", out var relatedTitle)
                && (relatedTitle.ValueKind != JsonValueKind.String || relatedTitle.GetString()!.Length > MaxRelatedTitleLength))
            { error = $"'relatedTitle' en fazla {MaxRelatedTitleLength} karakterlik metin olmalıdır."; return false; }
        }
        return true;
    }

    /// <summary>actionBar props (design language step 2c); id references resolve after the loop.</summary>
    private const int MaxTextParts = 12;
    private const int MaxTextPartLength = 200;
    private const int MaxEmptyDefaultLength = 200;
    private static readonly Regex EmptyDefaultDate = new(
        @"^(?:\d{4}-\d{2}-\d{2}|\{\{\s*(?:bugun|tarih\.(?:ayBasi|yilBasi|ucAyOnce))\s*\}\})$", RegexOptions.CultureInvariant);

    /// <summary>
    /// <c>emptyDefault</c>: a text/number input's static value used while <c>defaultValue</c> resolves empty (a new card's
    /// "TRY" / "0"); a number input's value must parse. A date input's value is a YYYY-MM-DD date or exactly one date-scope
    /// binding (<c>{{bugun}}</c>, <c>{{tarih.ayBasi}}</c>, <c>{{tarih.yilBasi}}</c>, <c>{{tarih.ucAyOnce}}</c>): a card that
    /// edits a record's date and starts a new one on today. <c>parts</c>: a text component's 1–12 bindable parts, joined with " · "
    /// at runtime, a part whose bindings all resolve empty being dropped.
    /// </summary>
    private static bool ValidateTextFallbackProps(JsonElement props, string typeText, out string? error)
    {
        error = null;
        if (props.TryGetProperty("emptyDefault", out var emptyDefault))
        {
            var inputType = StringOf(props, "inputType") ?? "text";
            var text = emptyDefault.ValueKind == JsonValueKind.String ? emptyDefault.GetString()! : null;
            if (typeText != "input" || inputType is not ("text" or "number" or "date"))
            { error = "'emptyDefault' yalnız metin, sayı ve tarih girişinde kullanılabilir."; return false; }
            if (inputType == "date")
            {
                if (text is null || text.Length > 0 && !EmptyDefaultDate.IsMatch(text))
                { error = "'emptyDefault' tarih girişinde YYYY-AA-GG tarihi ya da tek bir tarih bağlaması ({{bugun}}, {{tarih.ayBasi}}, {{tarih.yilBasi}}, {{tarih.ucAyOnce}}) olmalıdır."; return false; }
            }
            else if (text is null || text.Length > MaxEmptyDefaultLength || text.Contains("{{", StringComparison.Ordinal))
            { error = $"'emptyDefault' en fazla {MaxEmptyDefaultLength} karakterlik sabit metin olmalıdır (bağlama içeremez)."; return false; }
            if (inputType == "number" && text.Trim().Length > 0
                && !decimal.TryParse(text, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out _))
            { error = "'emptyDefault' sayı girişinde geçerli bir sayı olmalıdır (ör. 0)."; return false; }
        }
        if (props.TryGetProperty("descriptionFormat", out var descriptionFormat)
            && (typeText != "metric" || descriptionFormat.ValueKind != JsonValueKind.String || descriptionFormat.GetString() is not ("" or "number" or "money")))
        { error = "'descriptionFormat' yalnız göstergede, 'number' ya da 'money' değeriyle (boş: biçimsiz) kullanılabilir."; return false; }
        if (props.TryGetProperty("parts", out var parts))
        {
            if (typeText != "text")
            { error = "'parts' yalnız metin bileşeninde kullanılabilir."; return false; }
            if (parts.ValueKind != JsonValueKind.Array || parts.GetArrayLength() is < 1 or > MaxTextParts
                || parts.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(x.GetString()) || x.GetString()!.Length > MaxTextPartLength))
            { error = $"'parts' 1–{MaxTextParts} adet, her biri en fazla {MaxTextPartLength} karakterlik metin parçası içermelidir."; return false; }
        }
        return true;
    }

    private static bool ValidateActionBarProps(JsonElement props, string typeText, Context context, out string? error)
    {
        error = null;
        if (typeText != "actionBar")
        {
            // Faz B: a dialog has its own save query.
            foreach (var key in ActionBarProps)
                if (props.TryGetProperty(key, out _) && !(key is "saveQuery" or "saveAndNew" && typeText == "dialog"))
                {
                    error = key == "formDialog" ? FormDialogTypeText : $"'{key}' özelliği yalnızca İşlem Çubuğu (actionBar) bileşeninde kullanılabilir.";
                    return false;
                }
            return typeText != "dialog" || ValidateSaveQueries(props, context, out error);
        }
        // Kalıplı sayfanın komutları: yalnız kalıpta karşılığı olan ayarlar; Yeni/Aç penceresi (dialog) henüz yok.
        if (context.Template is not null)
        {
            foreach (var prop in props.EnumerateObject())
                if (!PageTemplateRules.TemplateBarProps.Contains(prop.Name)) { error = PageTemplateRules.KomutAyari(prop.Name); return false; }
            foreach (var key in new[] { "newAction", "openAction" })
                if (StringOf(props, key) == "dialog") { error = PageTemplateRules.KomutAyari(key); return false; }
        }
        foreach (var (key, expected) in new[] { ("newInputs", "input"), ("moreButtons", "button") })
        {
            if (!props.TryGetProperty(key, out var list)) continue;
            var max = key == "newInputs" ? MaxLayoutInputs : MaxMoreButtons;
            if (list.ValueKind != JsonValueKind.Array || list.GetArrayLength() is < 1 || list.GetArrayLength() > max
                || list.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(x.GetString())))
            { error = $"'{key}' 1–{max} adet bileşen kimliği içeren bir dizi olmalıdır."; return false; }
            var ids = list.EnumerateArray().Select(x => x.GetString()!).ToList();
            if (ids.Distinct(StringComparer.Ordinal).Count() != ids.Count)
            { error = $"'{key}' listesinde aynı kimlik birden fazla kez bulunamaz."; return false; }
            foreach (var id in ids) context.PendingActionRefs.Add((key, id, expected));
        }
        if (props.TryGetProperty("focusInput", out var focus))
        {
            if (focus.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(focus.GetString()))
            { error = "'focusInput' bir giriş bileşeni ya da arama kutulu süzgeç alanı kimliği olmalıdır."; return false; }
            context.PendingActionRefs.Add(("focusInput", focus.GetString()!, "focusTarget"));
        }
        if (props.TryGetProperty("exportTable", out var export))
        {
            if (export.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(export.GetString()))
            { error = "'exportTable' sorguya bağlı bir veri listesi kimliği olmalıdır."; return false; }
            context.PendingActionRefs.Add(("exportTable", export.GetString()!, "queryTable"));
        }
        // Proje 4: the record dialog that Yeni and Aç open. It does not own the dialog (buttons may open it too).
        if (props.TryGetProperty("formDialog", out var formDialog))
        {
            if (formDialog.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(formDialog.GetString()))
            { error = FormDialogTargetText + "?"; return false; }
            context.PendingActionRefs.Add(("formDialog", formDialog.GetString()!, "dialog"));
        }
        if (props.TryGetProperty("titleCount", out var titleCount) && !(titleCount.ValueKind == JsonValueKind.String && titleCount.GetString()!.Length is >= 1 and <= MaxTitleCountLength))
        { error = $"'titleCount' 1–{MaxTitleCountLength} karakterlik bir metin (ör. bir sorgunun toplam kayıt sayısı bağlaması) olmalıdır."; return false; }
        // Yeni / Aç / kayıttan sonra: sayfadaki bir düğmenin eylemini çalıştırır (ör. kayıt ekranını aç). Aç ve Yeni, kayıt penceresiyle birlikte kullanılamaz.
        foreach (var key in new[] { "newButton", "openButton", "afterSaveButton" })
        {
            if (!props.TryGetProperty(key, out var button)) continue;
            if (button.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(button.GetString()))
            { error = $"'{key}' bir düğme bileşeni kimliği olmalıdır."; return false; }
            if (key != "afterSaveButton" && props.TryGetProperty("formDialog", out _))
            { error = $"'{key}' ve 'formDialog' birlikte kullanılamaz."; return false; }
            context.PendingActionRefs.Add((key, button.GetString()!, "actionButton"));
        }
        if (props.TryGetProperty("printEnabled", out var print) && print.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        { error = "'printEnabled' true veya false olmalıdır."; return false; }
        if (!ValidateBarAppearance(props, context, out error)) return false;
        // İşlemler › "CSV olarak dışa aktar": exportTable listesinin CSV'si (yoksa açık; false kapatır).
        if (props.TryGetProperty("exportCsv", out var csv) && csv.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        { error = "'exportCsv' true veya false olmalıdır."; return false; }
        if (props.TryGetProperty("openLabel", out var openLabel) && !IsStaticTextUpTo(openLabel, 40))
        { error = "'openLabel' en fazla 40 karakterlik metin olmalıdır."; return false; }
        // "Kaydet ve yeni" runs the bar's save, then its Yeni command: both must exist.
        if (props.TryGetProperty("saveAndNew", out var saveAndNew))
        {
            if (!IsBool(saveAndNew)) { error = "'saveAndNew' true veya false olmalıdır."; return false; }
            if (saveAndNew.ValueKind == JsonValueKind.True
                && !(props.TryGetProperty("saveQuery", out _) || props.TryGetProperty("saveSequence", out _)))
            { error = "'saveAndNew' (Kaydet ve yeni) için İşlem Çubuğu'nda bir kayıt sorgusu ('saveQuery') ya da kayıt dizisi ('saveSequence') gerekli."; return false; }
            if (saveAndNew.ValueKind == JsonValueKind.True
                && !(StringOf(props, "newAction") is "clear" or "dialog" or "page" || props.TryGetProperty("newButton", out _)))
            { error = "'saveAndNew' (Kaydet ve yeni) için İşlem Çubuğu'nda bir Yeni komutu ('newAction' ya da 'newButton') gerekli."; return false; }
        }
        return ValidateBarCommands(props, context, out error) && ValidateSaveQueries(props, context, out error);
    }

    /// <summary>
    /// actionBar görünümü: <c>hiddenCommands</c> (çubukta gizlenen komutlar), <c>commandWhen</c> ("komut=koşul": koşul
    /// yanlışsa komut ERP'de gizlenir; kökler visibleWhen gibi denetlenir) ve <c>barLook</c> ("anahtar=değer").
    /// </summary>
    private static bool ValidateBarAppearance(JsonElement props, Context context, out string? error)
    {
        error = null;
        if (props.TryGetProperty("hiddenCommands", out var hidden))
        {
            var ids = StringItems(hidden);
            if (ids is null || ids.Count < 1 || ids.Count > BarCommandIds.Length || ids.Any(id => !BarCommandIds.Contains(id)) || ids.Distinct(StringComparer.Ordinal).Count() != ids.Count)
            { error = $"'hiddenCommands' 1–{BarCommandIds.Length} farklı komut içermelidir: {string.Join(", ", BarCommandIds)}."; return false; }
        }
        if (props.TryGetProperty("commandWhen", out var when))
        {
            var items = StringItems(when);
            if (items is null || items.Count is < 1 or > 9)
            { error = "'commandWhen' 1–9 adet komut=koşul öğesi içermelidir."; return false; }
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var item in items)
            {
                var at = item.IndexOf('=');
                var id = at > 0 ? item[..at] : "";
                if (!ConditionalBarCommandIds.Contains(id) || !seen.Add(id) || item.Length > 320)
                { error = $"'commandWhen' öğesi komut=koşul biçiminde olmalı ve her komut bir kez geçmelidir: {item}"; return false; }
                if (!PageConditionExpression.TryParse(item[(at + 1)..], out var roots, out var reason))
                { error = $"'commandWhen' koşulu geçersiz ({id}): {reason}"; return false; }
                context.PendingConditionRoots.Add(("commandWhen", roots));
            }
        }
        if (props.TryGetProperty("barLook", out var look))
        {
            var items = StringItems(look);
            if (items is null || items.Count is < 1 or > 14)
            { error = "'barLook' 1–14 adet anahtar=değer öğesi içermelidir."; return false; }
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var item in items)
            {
                var at = item.IndexOf('=');
                var key = at > 0 ? item[..at] : "";
                var value = at > 0 ? item[(at + 1)..] : "";
                if (!BarLookValues.TryGetValue(key, out var allowed) || !seen.Add(key) || (allowed is null ? !IsHexColor(value) : !allowed.Contains(value)))
                { error = $"'barLook' öğesi geçersiz: {item}"; return false; }
            }
        }
        return true;
    }

    private static List<string>? StringItems(JsonElement list) =>
        list.ValueKind == JsonValueKind.Array && list.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && !string.IsNullOrEmpty(x.GetString()))
            ? list.EnumerateArray().Select(x => x.GetString()!).ToList() : null;

    /// <summary>saveQuery (actionBar, dialog) and deleteQuery (actionBar): kinds; the ids are kept for the Faz B grid-iteration rule.</summary>
    private static bool ValidateSaveQueries(JsonElement props, Context context, out string? error)
    {
        error = null;
        foreach (var (key, kinds) in new[] { ("saveQuery", "insert veya update"), ("deleteQuery", "delete") })
        {
            if (!props.TryGetProperty(key, out var q)) continue;
            var queryId = q.ValueKind == JsonValueKind.String ? q.GetString() : null;
            if (string.IsNullOrEmpty(queryId) || !context.QueryKinds.TryGetValue(queryId, out var kind))
            { error = $"'{key}' sorgusu sayfada yok: {queryId ?? "?"}."; return false; }
            if (key == "saveQuery" ? kind is not ("insert" or "update") : kind != "delete")
            { error = $"'{key}' {kinds} türünde bir sorgu olmalıdır: {queryId}."; return false; }
            context.DirectWriteQueries.Add(queryId);
        }
        return true;
    }

    private static bool ResolveActionBarReferences(Context context, out string? error)
    {
        error = null;
        foreach (var (property, id, expected) in context.PendingActionRefs)
        {
            if (expected == "dialog")
            {
                if (!context.ComponentTypesById.TryGetValue(id, out var dialogType) || dialogType != "dialog")
                { error = FormDialogTargetText + id; return false; }
                continue;
            }
            if (!context.ComponentTypesById.TryGetValue(id, out var type))
            { error = $"İşlem Çubuğu '{property}' özelliğindeki bileşen sayfada yok: {id}."; return false; }
            if (expected == "input" && type != "input")
            { error = $"İşlem Çubuğu '{property}' özelliğindeki '{id}' bir giriş bileşeni değil."; return false; }
            // Filtre komutu (Ctrl+F) bir girişe ya da süzgeç alanının arama kutusuna odaklanır.
            if (expected == "focusTarget" && type != "input" && !(type == "filterBar" && context.SearchFilterBarIds.Contains(id)))
            { error = $"İşlem Çubuğu '{property}' özelliğindeki '{id}' bir giriş bileşeni ya da arama kutulu süzgeç alanı değil."; return false; }
            if (expected is "button" or "actionButton" && type != "button")
            { error = $"İşlem Çubuğu '{property}' özelliğindeki '{id}' bir düğme bileşeni değil."; return false; }
            if (expected == "actionButton" && !(context.ButtonActionTypes.TryGetValue(id, out var buttonAction)
                && buttonAction is "query" or "sequence" or "openDialog" or "workflow" or "link" or "erpPage" or "page" or "setInput"))
            { error = $"İşlem Çubuğu '{property}' özelliğindeki '{id}' düğmesinin bir eylemi olmalıdır."; return false; }
            if (expected == "namedQueryTable" && !context.NamedQueryTables.Contains(id))
            { error = $"İşlem Çubuğu '{property}' özelliği sayfadaki adlı ve sorguya bağlı bir veri listesi olmalıdır: {id}."; return false; }
            if (expected == "queryTable" && !context.QueryTables.Contains(id))
            { error = $"İşlem Çubuğu 'exportTable' özelliği sorguya bağlı bir veri listesi olmalıdır: {id}."; return false; }
        }
        return true;
    }

    private static bool ResolveLayoutReferences(Context context, out string? error)
    {
        error = null;
        if (!ResolveActionBarReferences(context, out error)) return false;
        var owners = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (ownerId, ownerType, inputIds) in context.PendingInputLists)
            foreach (var inputId in inputIds)
            {
                if (!context.ComponentTypesById.TryGetValue(inputId, out var type))
                { error = $"'{ownerId}' bileşeninin 'inputs' listesindeki giriş sayfada yok: {inputId}."; return false; }
                if (type != "input")
                { error = $"'{ownerId}' bileşeninin 'inputs' listesindeki '{inputId}' bir giriş bileşeni değil."; return false; }
                if (ownerType == "facetPanel" && !context.SelectInputsWithOptions.Contains(inputId))
                { error = $"Yan filtre panelinin 'inputs' listesi yalnızca seçenek sorgulu seçim girişleri içerebilir: {inputId}."; return false; }
                if (ownerType is "formCard" or "facetPanel" && !owners.TryAdd(inputId, ownerId))
                { error = $"'{inputId}' girişi birden fazla form kartı veya yan filtre panelinde kullanılamaz."; return false; }
            }
        foreach (var (ownerId, tableId) in context.PendingTables)
            if (!context.NamedQueryTables.Contains(tableId))
            { error = $"'{ownerId}' bağlam panelinin 'table' değeri sayfadaki adlı ve sorguya bağlı bir veri listesi olmalıdır: {tableId}."; return false; }
        return ResolveFazAReferences(context, owners, out error) && ResolveFazBReferences(context, owners, out error) && ResolveFilterBars(context, out error);
    }

    private static bool ValidateMapItems(string property, JsonElement value, bool allowedOnType, int maxItems, Regex pattern, string format, out string? error)
    {
        error = null;
        if (!allowedOnType) { error = $"'{property}' özelliği bu bileşen türünde kullanılamaz."; return false; }
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > maxItems)
        { error = $"'{property}' en fazla {maxItems} öğeli bir dizi olmalıdır."; return false; }
        foreach (var item in value.EnumerateArray())
        {
            try
            {
                if (item.ValueKind == JsonValueKind.String && pattern.IsMatch(item.GetString()!)) continue;
            }
            catch (RegexMatchTimeoutException) { }
            error = $"'{property}' öğeleri {format} biçiminde olmalıdır.";
            return false;
        }
        return true;
    }

    /// <summary>
    /// A button with actionType "query" runs one page query (queryId) and may re-run read queries afterwards. The
    /// action props are button-only; queryId is required for a query action and must name a query on the page.
    /// </summary>
    private static bool ValidateButtonQueryAction(JsonElement props, string typeText, Context context, out string? error)
    {
        error = null;
        if (typeText != "button")
        {
            // Faz B: a dialog re-runs read queries after its save, like a button.
            var misplaced = props.EnumerateObject().Select(p => p.Name)
                .FirstOrDefault(x => ButtonQueryProps.Contains(x) && !(x == "refreshQueries" && typeText == "dialog"));
            if (misplaced is not null) { error = $"'{misplaced}' özelliği yalnızca düğme bileşeninde kullanılabilir."; return false; }
            return typeText != "dialog" || ValidateRefreshQueries(props, context, out error);
        }
        var isQueryAction = props.TryGetProperty("actionType", out var actionType) && actionType.ValueKind == JsonValueKind.String && actionType.GetString() == "query";
        string? queryId = null;
        if (props.TryGetProperty("queryId", out var queryIdElement))
        {
            if (queryIdElement.ValueKind != JsonValueKind.String) { error = "Düğmenin queryId değeri metin olmalıdır."; return false; }
            queryId = queryIdElement.GetString();
        }
        if (isQueryAction && string.IsNullOrEmpty(queryId)) { error = "Sorgu eylemli düğme için queryId gerekli."; return false; }
        if (!string.IsNullOrEmpty(queryId) && !context.QueryKinds.ContainsKey(queryId))
        { error = $"Düğmenin sorgusu sayfada tanımlı değil: {queryId}."; return false; }
        if (!string.IsNullOrEmpty(queryId)) context.DirectWriteQueries.Add(queryId);
        if (props.TryGetProperty("confirmEnabled", out var confirmEnabled) && confirmEnabled.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
        { error = "Düğmenin confirmEnabled değeri true veya false olmalıdır."; return false; }
        return ValidateRefreshQueries(props, context, out error);
    }

    private static bool ValidateRefreshQueries(JsonElement props, Context context, out string? error)
    {
        error = null;
        if (props.TryGetProperty("refreshQueries", out var refresh))
        {
            if (refresh.ValueKind != JsonValueKind.Array || refresh.GetArrayLength() > MaxRefreshQueries || refresh.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String))
            { error = $"refreshQueries en fazla {MaxRefreshQueries} sorgu kimliği içeren bir dizi olmalıdır."; return false; }
            var invalid = refresh.EnumerateArray().Select(x => x.GetString()).FirstOrDefault(x => !context.IsReadQuery(x));
            if (invalid is not null) { error = $"Yenilenecek sorgu sayfada tanımlı bir okuma sorgusu olmalıdır: {invalid}."; return false; }
        }
        return true;
    }

    // ---- Navigation actions: link (Bağlantıya git), erpPage (ERP ekranı aç), page (Sayfa aç) ----

    private const int MaxPageParams = 6;
    private static readonly string[] NavigationProps = ["href", "pageKey", "queryText", "pageCode", "params"];
    private static readonly Regex PageParamItem = new(@"^([a-z][a-zA-Z0-9]{0,31})=(.{0,200})\z", RegexOptions.CultureInvariant, RegexTimeout);
    /// <summary>
    /// The literal start of a link: http(s), a host of DNS labels and an optional port, then the end of the text or one of
    /// <c>/ ? #</c>. No user info, backslash or bound host is possible, so interpolated values can never change the target host.
    /// </summary>
    private static readonly Regex LinkPrefix = new(
        @"^https?://[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*(?::[0-9]{1,5})?(?<end>[/?#]|\z)",
        RegexOptions.CultureInvariant | RegexOptions.IgnoreCase, RegexTimeout);

    private static string? NavigationTypeOf(string prop) => prop switch
    {
        "href" => "link",
        "pageKey" or "queryText" => "erpPage",
        "pageCode" or "params" => "page",
        _ => null
    };

    /// <summary>
    /// Whether a navigation prop is valid on the action type: each belongs to one type, except <c>params</c>, which an ERP
    /// screen (erpPage) also takes as its page parameters (e.g. <c>customerId</c>; a screen that does not read one ignores it).
    /// </summary>
    private static bool NavigationPropAllowed(string prop, string? actionType) =>
        NavigationTypeOf(prop) == actionType || prop == "params" && actionType == "erpPage";

    private static string NavigationLabel(string? actionType) => actionType switch
    {
        "link" => "bağlantı (link)",
        "erpPage" => "ERP ekranı (erpPage)",
        _ => "sayfa açan (page)"
    };

    /// <summary>
    /// A link template is safe when its literal prefix (up to the first <c>{{</c>) is an absolute http/https address with a
    /// complete host, and its literal text has no whitespace, control character or backslash. The runtime re-checks the
    /// interpolated address and encodes every bound value.
    /// </summary>
    internal static bool SafeLinkTemplate(string href)
    {
        var first = href.IndexOf("{{", StringComparison.Ordinal);
        var prefix = first < 0 ? href : href[..first];
        Match match;
        try { match = LinkPrefix.Match(prefix); }
        catch (RegexMatchTimeoutException) { return false; }
        if (!match.Success || first >= 0 && match.Groups["end"].Length == 0) return false;
        var literal = TenantCustomPageQueries.EmbeddedBinding().Replace(href, "");
        return !literal.Any(c => char.IsWhiteSpace(c) || char.IsControl(c) || c == '\\');
    }

    /// <summary>
    /// <c>params</c> of a page action (button) or <c>openParams</c> of the actionBar's Aç: up to 6 unique <c>ad=değer</c>
    /// items whose value may contain bindings.
    /// </summary>
    private static bool ValidatePageParams(JsonElement value, string typeText, string property, out string? error)
    {
        error = null;
        var format = $"'{property}' en fazla 6 adet ad=değer öğesi içermelidir; ad küçük harfle başlar, en fazla 32 harf/rakamdır ve benzersizdir.";
        if (property == "params" && typeText != "button") return Fail("'params' yalnız sayfa açan (page) ya da ERP ekranı (erpPage) eylemli düğmede kullanılabilir.", out error);
        if (property == "openParams" && typeText != "actionBar") return Fail("'openParams' özelliği yalnızca İşlem Çubuğu (actionBar) bileşeninde kullanılabilir.", out error);
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > MaxPageParams) return Fail(format, out error);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in value.EnumerateArray())
        {
            Match match;
            try { match = item.ValueKind == JsonValueKind.String ? PageParamItem.Match(item.GetString()!) : Match.Empty; }
            catch (RegexMatchTimeoutException) { match = Match.Empty; }
            if (!match.Success || !seen.Add(match.Groups[1].Value) || !SafeBindableText(match.Groups[2].Value)) return Fail(format, out error);
        }
        return true;
    }

    /// <summary>
    /// Navigation buttons open an address, an ERP screen or a page; they never write data, so the write-only props are refused.
    /// Each navigation prop belongs to exactly one action type.
    /// </summary>
    private static bool ValidateNavigationAction(JsonElement props, string typeText, out string? error)
    {
        error = null;
        var actionType = typeText == "button" ? StringOf(props, "actionType") : null;
        foreach (var key in NavigationProps)
            if (props.TryGetProperty(key, out _) && !NavigationPropAllowed(key, actionType))
                return Fail(key == "params" ? "'params' yalnız sayfa açan (page) ya da ERP ekranı (erpPage) eylemli düğmede kullanılabilir."
                    : $"'{key}' yalnız {NavigationLabel(NavigationTypeOf(key))} eylemli düğmede kullanılabilir.", out error);
        if (props.TryGetProperty("legacyScreen", out var legacyScreen)
            && (actionType != "erpPage" || legacyScreen.ValueKind is not (JsonValueKind.True or JsonValueKind.False)))
            return Fail("'legacyScreen' yalnız ERP ekranı (erpPage) eylemli düğmede doğru/yanlış (true/false) değeri olabilir.", out error);
        if (actionType is not ("link" or "erpPage" or "page")) return true;
        foreach (var key in new[] { "queryId", "refreshQueries" })
            if (props.TryGetProperty(key, out _)) return Fail($"'{key}' gezinme eylemli düğmede kullanılamaz; bu eylemler veri yazmaz.", out error);
        if (props.TryGetProperty("target", out _) && StringOf(props, "target") is not ("newTab" or "sameTab"))
            return Fail("'target' newTab veya sameTab olmalıdır.", out error);
        switch (actionType)
        {
            case "link":
                var href = StringOf(props, "href");
                if (string.IsNullOrEmpty(href)) return Fail("Bağlantı düğmesi için 'href' gerekli.", out error);
                if (!SafeLinkTemplate(href))
                    return Fail("'href' http:// veya https:// ile başlayan, sunucu adı sabit yazılmış bir adres olmalıdır; {{…}} ifadeleri yalnız sunucu adından sonra (/, ? veya # ardından) kullanılabilir.", out error);
                break;
            case "erpPage":
                var pageKey = StringOf(props, "pageKey");
                if (string.IsNullOrEmpty(pageKey)) return Fail("ERP ekranı düğmesi için 'pageKey' gerekli.", out error);
                if (!StandardMenuEndpoints.NavigablePageKeys.Contains(pageKey)) return Fail($"ERP ekranı bulunamadı: {pageKey}", out error);
                break;
            default:
                var pageCode = StringOf(props, "pageCode");
                if (string.IsNullOrEmpty(pageCode)) return Fail("Sayfa düğmesi için 'pageCode' gerekli.", out error);
                if (!KnownPageCode(pageCode)) return Fail($"'pageCode' bir özel sayfa kodu ya da @ekran-anahtarı olmalıdır: {pageCode}", out error);
                break;
        }
        return true;
    }

    /// <summary>
    /// A page a "Sayfa aç" action may open: a custom page code or <c>@ekran-anahtarı</c> of a system screen (a menu page or a
    /// screen reached by navigation, e.g. the sales order card).
    /// </summary>
    private static bool KnownPageCode(string pageCode) => TenantCustomPageEndpoints.ValidCode(pageCode)
        || SystemPageCodes.ScreenKeyOf(pageCode) is { } screenKey && StandardMenuEndpoints.NavigablePageKeys.Contains(screenKey);

    /// <summary>One actionBar command (Yeni, Aç, kaydettikten sonra) chosen by flat props; see <see cref="ValidateBarCommands"/>.</summary>
    private sealed record BarCommand(string Label, string Action, string LegacyButton, string[] Choices, string PageCode, string Target, string[] PageOnly);

    private static readonly BarCommand[] BarCommands =
    [
        new("Yeni", "newAction", "newButton", ["off", "clear", "dialog", "page"], "newPageCode", "newTarget", ["newPageCode", "newTarget"]),
        new("Aç", "openAction", "openButton", ["off", "dialog", "page"], "openPageCode", "openTarget", ["openPageCode", "openTarget", "openTable", "openParams"]),
        new("Kaydettikten sonra", "afterSaveAction", "afterSaveButton", ["off", "page"], "afterSavePageCode", "afterSaveTarget", ["afterSavePageCode", "afterSaveTarget", "afterSaveRefresh"]),
    ];

    /// <summary>
    /// Yeni / Aç / kaydettikten sonra as flat actionBar props (the hidden-button props stay supported). <c>clear</c> uses
    /// <c>newInputs</c>, <c>dialog</c> uses <c>formDialog</c>, <c>page</c> opens a page like a "Sayfa aç" button (same pageCode
    /// rule); Aç's page reads the current row of <c>openTable</c>. A command set both ways is refused.
    /// </summary>
    private static bool ValidateBarCommands(JsonElement props, Context context, out string? error)
    {
        error = null;
        foreach (var command in BarCommands)
        {
            var hasAction = props.TryGetProperty(command.Action, out var actionElement);
            var action = hasAction && actionElement.ValueKind == JsonValueKind.String ? actionElement.GetString() : null;
            if (hasAction && (action is null || !command.Choices.Contains(action)))
                return Fail($"İşlem Çubuğu '{command.Action}' değeri {string.Join(", ", command.Choices)} olmalıdır.", out error);
            if (hasAction && props.TryGetProperty(command.LegacyButton, out _))
                return Fail($"İşlem Çubuğu {command.Label} komutu hem '{command.Action}' hem '{command.LegacyButton}' ile ayarlanamaz; Studio'da 'İşlem Çubuğu'na taşı' ile eski düğmeyi kaldırın.", out error);
            var page = action == "page";
            var misplaced = command.PageOnly.FirstOrDefault(x => props.TryGetProperty(x, out _));
            if (!page && misplaced is not null)
                return Fail($"'{misplaced}' yalnız İşlem Çubuğu '{command.Action}' değeri page (Sayfa aç) iken kullanılabilir.", out error);
            if (action == "clear" && !props.TryGetProperty("newInputs", out _))
                return Fail("İşlem Çubuğu Yeni 'clear' (Formu temizle) için temizlenecek girişler ('newInputs') gerekli.", out error);
            if (action == "dialog" && !props.TryGetProperty("formDialog", out _))
                return Fail($"İşlem Çubuğu {command.Label} 'dialog' (Pencere aç) için kayıt penceresi ('formDialog') gerekli.", out error);
            if (!page) continue;
            if (command.Action != "afterSaveAction" && props.TryGetProperty("formDialog", out _))
                return Fail($"İşlem Çubuğu {command.Label} sayfa açarken kayıt penceresi ('formDialog') kullanılamaz; pencere için 'dialog' seçin.", out error);
            var pageCode = StringOf(props, command.PageCode);
            if (string.IsNullOrEmpty(pageCode)) return Fail($"İşlem Çubuğu {command.Label} sayfa açıyor; açılacak sayfa ('{command.PageCode}') gerekli.", out error);
            if (!KnownPageCode(pageCode)) return Fail($"'{command.PageCode}' bir özel sayfa kodu ya da @ekran-anahtarı olmalıdır: {pageCode}", out error);
            if (props.TryGetProperty(command.Target, out _) && StringOf(props, command.Target) is not ("newTab" or "sameTab"))
                return Fail($"'{command.Target}' newTab veya sameTab olmalıdır.", out error);
        }
        if (props.TryGetProperty("afterSaveRefresh", out var refresh) && !IsBool(refresh))
            return Fail("'afterSaveRefresh' true veya false olmalıdır.", out error);
        if (StringOf(props, "openAction") == "page")
        {
            var table = StringOf(props, "openTable");
            if (string.IsNullOrEmpty(table)) return Fail("İşlem Çubuğu Aç sayfa açıyor; satırı kullanılacak liste ('openTable') gerekli.", out error);
            context.PendingActionRefs.Add(("openTable", table, "namedQueryTable"));
        }
        return true;
    }

    // ---- Proje 2 Faz A: conditions, tabs, lookup, server paging and input validation ----

    private const int MaxTabs = 8;
    private const int MaxStaticOptions = 20;
    private const int MaxFooterMeta = 6;
    private const int MaxPatternLength = 200;
    private const int MaxPatternMessageLength = 120;
    private static readonly Regex TabItem = new(@"^[^=,]{1,40}=([A-Za-z0-9_-]{1,64}(,[A-Za-z0-9_-]{1,64}){0,19})?\z", RegexOptions.CultureInvariant, RegexTimeout);
    private const int MaxPresets = 10;
    private static readonly Regex PresetItem = new(@"^[^=]{1,40}=[^=]{1,20}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex ParamName = new(@"^[A-Za-z_][A-Za-z0-9_]{0,63}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex StaticOptionItem = new(@"^[^=]{0,128}=[^=]{1,60}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex FooterMetaItem = new(@"^[A-Za-z_][A-Za-z0-9_]{0,63}=[^=]{1,60}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex IsoDate = new(@"^[0-9]{4}-[0-9]{2}-[0-9]{2}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly string[] LookupProps = ["optionDescriptionColumn", "minChars", "staticOptions", "allowClear"];
    private static readonly string[] PagingProps = ["pageParam", "pageSizeParam", "pageSize", "searchInput", "footerMeta"];
    private static readonly HashSet<string> ConditionRoots = new(TenantCustomPageQueries.ReservedNames, StringComparer.Ordinal) { PageRoot, DateRoot };

    private static bool IsBool(JsonElement value) => value.ValueKind is JsonValueKind.True or JsonValueKind.False;
    private static bool IsIntIn(JsonElement value, int min, int max) =>
        value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) && number >= min && number <= max;

    /// <summary>
    /// v2 props added in Proje 2 Faz A. References (condition roots, tab-owned ids, paged-table queries and search inputs)
    /// are collected here and resolved after every component was visited.
    /// </summary>
    private static bool ValidateFazAProps(JsonElement props, string id, string? name, string typeText, Context context, out string? error)
    {
        error = null;
        var inputType = typeText == "input" ? StringOf(props, "inputType") ?? "text" : null;
        if (inputType is not null) context.InputTypesById[id] = inputType;
        return ValidateConditionProps(props, typeText, context, out error)
            && ValidateTabsProps(props, id, typeText, context, out error)
            && ValidateLookupProps(props, typeText, inputType, out error)
            && ValidatePagingProps(props, id, name, typeText, context, out error)
            && ValidateInputRules(props, typeText, inputType, out error)
            && ValidateInputBehaviour(props, id, typeText, inputType, context, out error);
    }

    private const int MaxClearsOnChange = 10;
    /// <summary>The option-row overlay of <c>optionsWhen</c> / <c>columnOptionsWhen</c>; not a page name.</summary>
    private const string OptionRowRoot = "satir";

    /// <summary>
    /// Input behaviour: <c>autoId</c> (the runtime keeps a new GUID in the input: on load, when its dialog opens with
    /// resetOnOpen, and after a write that binds it succeeds), <c>optionsWhen</c> (an option-row condition of a select or
    /// lookup; <c>satir</c> is the option row) and <c>clearsOnChange</c> (inputs or <c>grid.column</c> cells cleared when the
    /// user changes this input; resolved after the component loop).
    /// </summary>
    private static bool ValidateInputBehaviour(JsonElement props, string id, string typeText, string? inputType, Context context, out string? error)
    {
        error = null;
        if (typeText != "input") return true;
        if (props.TryGetProperty("autoId", out var autoId) && !IsBool(autoId))
            return Fail("'autoId' true veya false olmalıdır.", out error);
        if (props.TryGetProperty("optionsWhen", out var optionsWhen))
        {
            if (inputType is not ("select" or "lookup"))
                return Fail("'optionsWhen' yalnız açılır liste veya arama kutusu (inputType: select, lookup) girişinde kullanılabilir.", out error);
            if (!QueueOptionCondition("optionsWhen", optionsWhen.ValueKind == JsonValueKind.String ? optionsWhen.GetString() : null, context, out error)) return false;
        }
        if (props.TryGetProperty("defaultOptionWhen", out var defaultOption))
        {
            if (inputType is not ("select" or "lookup") || !(props.TryGetProperty("defaultFirst", out var first) && first.ValueKind == JsonValueKind.True))
                return Fail("'defaultOptionWhen' yalnız 'defaultFirst' açık olan açılır liste veya arama kutusu girişinde kullanılabilir.", out error);
            if (!QueueOptionCondition("defaultOptionWhen", defaultOption.ValueKind == JsonValueKind.String ? defaultOption.GetString() : null, context, out error)) return false;
        }
        if (props.TryGetProperty("fillsInput", out var fills))
        {
            if (inputType != "select" || fills.ValueKind != JsonValueKind.String || fills.GetString() is not { Length: > 0 } filled || filled == id)
                return Fail("'fillsInput' yalnız açılır liste (inputType: select) girişinde, başka bir girişin kimliği olabilir.", out error);
            context.PendingFills.Add((id, filled));
        }
        if (props.TryGetProperty("clearsOnChange", out var clears))
        {
            if (!TryReadIds(clears, MaxClearsOnChange, out var targets))
                return Fail($"'clearsOnChange' 1–{MaxClearsOnChange} adet farklı giriş kimliği veya ızgaraAdı.sütunKodu öğesi içermelidir.", out error);
            foreach (var target in targets) context.PendingClears.Add((id, target));
        }
        return true;
    }

    /// <summary>Parses an option-row condition; its roots except <c>satir</c> are resolved against the page names.</summary>
    private static bool QueueOptionCondition(string property, string? condition, Context context, out string? error)
    {
        error = null;
        if (condition is null) return Fail($"'{property}' koşulu geçersiz: ifade metin olmalı", out error);
        if (!PageConditionExpression.TryParse(condition, out var roots, out var reason))
            return Fail($"'{property}' koşulu geçersiz: {reason}", out error);
        context.PendingConditionRoots.Add((property, roots.Where(root => root != OptionRowRoot).ToArray()));
        return true;
    }

    private static bool ValidateConditionProps(JsonElement props, string typeText, Context context, out string? error)
    {
        error = null;
        foreach (var key in new[] { "visibleWhen", "disabledWhen", "requiredWhen", "defaultWhen" })
        {
            if (!props.TryGetProperty(key, out var condition)) continue;
            if (key == "disabledWhen" && typeText is not ("button" or "input" or "editableGrid" or "customFieldsBlock"))
            { error = "'disabledWhen' yalnız düğme ve giriş bileşenlerinde kullanılabilir."; return false; }
            if (key == "requiredWhen" && typeText != "input")
            { error = "'requiredWhen' yalnız giriş bileşeninde kullanılabilir."; return false; }
            if (key == "defaultWhen" && !(typeText == "input" && props.TryGetProperty("inputType", out var defaultType) && defaultType.ValueKind == JsonValueKind.String && defaultType.GetString() == "checkbox"))
            { error = "'defaultWhen' yalnız onay kutusu girişinde kullanılabilir."; return false; }
            if (condition.ValueKind != JsonValueKind.String)
            { error = $"'{key}' koşulu geçersiz: ifade metin olmalı"; return false; }
            if (!PageConditionExpression.TryParse(condition.GetString()!, out var roots, out var reason))
            { error = $"'{key}' koşulu geçersiz: {reason}"; return false; }
            context.PendingConditionRoots.Add((key, roots));
        }
        if (props.TryGetProperty("widthWhen", out var widthWhen))
        {
            if (!MatchesSafely(WidthWhenItem, widthWhen))
            { error = "'widthWhen' genişlik=koşul biçiminde olmalıdır (genişlik 1–12)."; return false; }
            if (!PageConditionExpression.TryParse(widthWhen.GetString()!.Split('=', 2)[1], out var widthRoots, out var widthReason))
            { error = $"'widthWhen' koşulu geçersiz: {widthReason}"; return false; }
            context.PendingConditionRoots.Add(("widthWhen", widthRoots));
        }
        if (props.TryGetProperty("disabledReason", out _))
        {
            if (typeText is not ("button" or "input" or "editableGrid" or "customFieldsBlock"))
            { error = "'disabledReason' yalnız düğme ve giriş bileşenlerinde kullanılabilir."; return false; }
            if (!props.TryGetProperty("disabledWhen", out _))
            { error = "'disabledReason' için 'disabledWhen' de tanımlı olmalıdır."; return false; }
        }
        return true;
    }

    private static bool ValidateTabsProps(JsonElement props, string id, string typeText, Context context, out string? error)
    {
        error = null;
        foreach (var key in new[] { "tabs", "defaultTab", "tabParam" })
            if (typeText != "tabs" && props.TryGetProperty(key, out _))
            { error = $"'{key}' özelliği yalnız sekme (tabs) bileşeninde kullanılabilir."; return false; }
        if (typeText != "tabs") return true;
        const string tabsError = "'tabs' 1–8 adet Etiket=kimlik,kimlik öğesi içermelidir.";
        if (!props.TryGetProperty("tabs", out var tabs) || tabs.ValueKind != JsonValueKind.Array || tabs.GetArrayLength() is < 1 or > MaxTabs)
        { error = tabsError; return false; }
        var owned = new List<string>();
        foreach (var item in tabs.EnumerateArray())
        {
            if (!MatchesSafely(TabItem, item)) { error = tabsError; return false; }
            var ids = item.GetString()!.Split('=', 2)[1];
            if (ids.Length > 0) owned.AddRange(ids.Split(','));
        }
        if (props.TryGetProperty("defaultTab", out var defaultTab) && !IsIntIn(defaultTab, 0, tabs.GetArrayLength() - 1))
        { error = "'defaultTab' sekme sırası (0'dan başlar) olmalıdır."; return false; }
        if (props.TryGetProperty("tabParam", out var tabParam) && !MatchesSafely(ParamName, tabParam))
        { error = "'tabParam' sayfa parametresi adı olmalıdır (harf, rakam, alt çizgi; en çok 64 karakter)."; return false; }
        context.PendingTabRefs.Add((id, owned));
        return true;
    }

    private static bool ValidStaticOptions(JsonElement value) => value.ValueKind == JsonValueKind.Array && value.GetArrayLength() <= MaxStaticOptions
        && value.EnumerateArray().All(x => MatchesSafely(StaticOptionItem, x));

    private static bool ValidateLookupProps(JsonElement props, string typeText, string? inputType, out string? error)
    {
        error = null;
        var isLookup = inputType == "lookup";
        // Sabit seçenekler ve açıklama sütunu açılır listede (select) de kullanılabilir; diğer arama kutusu özellikleri yalnız lookup'ta.
        foreach (var key in LookupProps)
            if (!isLookup && !(key is "staticOptions" or "optionDescriptionColumn" && inputType == "select") && props.TryGetProperty(key, out _))
            { error = $"'{key}' yalnız arama kutusu (inputType: lookup) girişinde kullanılabilir."; return false; }
        if (inputType == "select" && props.TryGetProperty("staticOptions", out var selectStatic) && !ValidStaticOptions(selectStatic))
        { error = "'staticOptions' öğeleri değer=Etiket biçiminde olmalıdır."; return false; }
        // Aranabilir açılır liste yalnız select'te (arama kutusu zaten aranır); ilk seçenek varsayılanı select ve lookup'ta.
        if (props.TryGetProperty("searchable", out var searchable) && (inputType != "select" || !IsBool(searchable)))
        { error = "'searchable' yalnız açılır liste (inputType: select) girişinde true veya false olabilir."; return false; }
        if (props.TryGetProperty("allowCustom", out var allowCustom) && (inputType != "select" || !IsBool(allowCustom)
            || !(props.TryGetProperty("searchable", out var customSearchable) && customSearchable.ValueKind == JsonValueKind.True)))
        { error = "'allowCustom' yalnız aranabilir açılır listede (inputType: select, searchable: true) true veya false olabilir."; return false; }
        if (props.TryGetProperty("defaultFirst", out var defaultFirst) && (inputType is not ("select" or "lookup") || !IsBool(defaultFirst)))
        { error = "'defaultFirst' yalnız açılır liste veya arama kutusu (inputType: select, lookup) girişinde true veya false olabilir."; return false; }
        if (!isLookup && inputType != "select") return true;
        if (props.TryGetProperty("optionDescriptionColumn", out var description)
            && (description.ValueKind != JsonValueKind.String || description.GetString()!.Length is < 1 or > 128))
        { error = "'optionDescriptionColumn' 1–128 karakterlik sütun adı olmalıdır."; return false; }
        if (!isLookup) return true;
        if (props.TryGetProperty("minChars", out var minChars) && !IsIntIn(minChars, 0, 5))
        { error = "'minChars' 0 ile 5 arasında bir tam sayı olmalıdır."; return false; }
        if (props.TryGetProperty("allowClear", out var allowClear) && !IsBool(allowClear))
        { error = "'allowClear' true veya false olmalıdır."; return false; }
        var hasStatic = props.TryGetProperty("staticOptions", out var staticOptions);
        if (hasStatic && !ValidStaticOptions(staticOptions))
        { error = "'staticOptions' öğeleri değer=Etiket biçiminde olmalıdır."; return false; }
        if (!hasStatic && !props.TryGetProperty("optionsQuery", out _))
        { error = "Arama kutusu için seçenek sorgusu veya sabit seçenek gerekli."; return false; }
        return true;
    }

    private static bool ValidatePagingProps(JsonElement props, string id, string? name, string typeText, Context context, out string? error)
    {
        error = null;
        var paged = false;
        if (props.TryGetProperty("paging", out var paging))
        {
            if (typeText != "dataTable" || paging.ValueKind != JsonValueKind.String || paging.GetString() != "server")
            { error = "'paging' yalnız veri listesinde \"server\" olabilir."; return false; }
            paged = true;
        }
        // Kalıplı sayfa istemci sayfalar: yalnız üst düzey liste kalıbı slot:list ve kayıt kartı slot:lines tablosu sunucu
        // sayfalaması olmadan 'pageSize' alabilir.
        var templateSlot = StringOf(props, "slot");
        var templateListTable = !paged && typeText == "dataTable" && context.TopLevelIds.Contains(id)
            && (context.Template == "list" && templateSlot == "list" || context.Template == "record" && templateSlot == "lines"
                || context.Template == "free" && templateSlot == "item");
        if (templateListTable && props.TryGetProperty("pageSize", out var choice)
            && (choice.ValueKind != JsonValueKind.Number || !choice.TryGetInt32(out var rows) || rows is not (10 or 25 or 50 or 100)))
        { error = "Sayfa başına kayıt 10, 25, 50 ya da 100 olmalı."; return false; }
        foreach (var key in PagingProps)
            if (!paged && !(templateListTable && key == "pageSize") && props.TryGetProperty(key, out _))
            { error = $"'{key}' yalnız sunucu sayfalı (paging: server) veri listesinde kullanılabilir."; return false; }
        if (!paged) return true;
        var parameterNames = new string[2];
        foreach (var (index, key, fallback) in new[] { (0, "pageParam", "page"), (1, "pageSizeParam", "pageSize") })
        {
            parameterNames[index] = fallback;
            if (!props.TryGetProperty(key, out var parameter)) continue;
            if (parameter.ValueKind != JsonValueKind.String || !TenantCustomPageQueries.IsValidName(parameter.GetString()))
            { error = $"'{key}' geçerli bir parametre adı olmalıdır."; return false; }
            parameterNames[index] = parameter.GetString()!;
        }
        if (props.TryGetProperty("pageSize", out var pageSize) && !IsIntIn(pageSize, 5, 100))
        { error = "'pageSize' 5 ile 100 arasında bir tam sayı olmalıdır."; return false; }
        string? searchInput = null;
        if (props.TryGetProperty("searchInput", out var search))
        {
            if (search.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(search.GetString()))
            { error = "'searchInput' sayfadaki bir metin girişinin kimliği olmalıdır."; return false; }
            searchInput = search.GetString();
        }
        var footerKeys = new List<string>();
        if (props.TryGetProperty("footerMeta", out var footerMeta))
        {
            if (!ValidateMapItems("footerMeta", footerMeta, true, MaxFooterMeta, FooterMetaItem, "anahtar=Etiket", out error)) return false;
            footerKeys.AddRange(footerMeta.EnumerateArray().Select(x => x.GetString()!.Split('=')[0]));
        }
        var queryId = StringOf(props, "query");
        context.PendingPagedTables.Add(new PagedTable(id, name, queryId, parameterNames[0], parameterNames[1], searchInput, footerKeys));
        return true;
    }

    private static bool ValidateInputRules(JsonElement props, string typeText, string? inputType, out string? error)
    {
        error = null;
        if (props.TryGetProperty("upperCase", out var upperCase) && (typeText != "input" || inputType != "text" || !IsBool(upperCase)))
        { error = "'upperCase' yalnız metin girişinde true veya false olabilir."; return false; }
        if (props.TryGetProperty("multiline", out var multiline) && (typeText != "input" || inputType != "text" || !IsBool(multiline)))
        { error = "'multiline' yalnız metin girişinde true veya false olabilir."; return false; }
        if (props.TryGetProperty("mask", out var mask) && (typeText != "input" || inputType != "text" || mask.ValueKind != JsonValueKind.String
            || !InputMasks.Contains(mask.GetString()!) || (props.TryGetProperty("multiline", out var maskedMultiline) && maskedMultiline.ValueKind == JsonValueKind.True)))
        { error = $"'mask' yalnız tek satırlı metin girişinde {string.Join(", ", InputMasks)} olabilir."; return false; }
        if (props.TryGetProperty("presets", out var presets) && (typeText != "input" || inputType is not ("text" or "number")
            || presets.ValueKind != JsonValueKind.Array || presets.GetArrayLength() is < 1 or > MaxPresets
            || !presets.EnumerateArray().All(x => MatchesSafely(PresetItem, x))))
        { error = $"'presets' yalnız metin veya sayı girişinde 1–{MaxPresets} adet değer=Etiket öğesi olabilir."; return false; }
        if (typeText != "input")
        {
            // 'required' predates Faz A on other component types and stays unchecked there (v1 behaviour).
            var misplaced = new[] { "min", "max", "step", "maxLength", "pattern", "patternMessage" }.FirstOrDefault(key => props.TryGetProperty(key, out _));
            if (misplaced is not null) { error = $"'{misplaced}' özelliği yalnız giriş bileşeninde kullanılabilir."; return false; }
            return true;
        }
        if (props.TryGetProperty("required", out var required) && !IsBool(required))
        { error = "'required' true veya false olmalıdır."; return false; }
        JsonElement? min = null, max = null;
        foreach (var key in new[] { "min", "max" })
        {
            if (!props.TryGetProperty(key, out var bound)) continue;
            var valid = inputType switch
            {
                "number" => bound.ValueKind == JsonValueKind.Number && bound.TryGetDouble(out var number) && double.IsFinite(number),
                "date" => bound.ValueKind == JsonValueKind.String && MatchesSafely(IsoDate, bound)
                    && DateOnly.TryParseExact(bound.GetString(), "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out _),
                _ => false
            };
            if (!valid) { error = $"'{key}' yalnız sayı veya tarih girişinde kullanılabilir."; return false; }
            if (key == "min") min = bound; else max = bound;
        }
        if (min is { } low && max is { } high && (inputType == "number"
            ? low.GetDouble() > high.GetDouble()
            : string.CompareOrdinal(low.GetString(), high.GetString()) > 0))
        { error = "'min' değeri 'max' değerinden büyük olamaz."; return false; }
        if (props.TryGetProperty("step", out var step)
            && (inputType != "number" || step.ValueKind != JsonValueKind.Number || !step.TryGetDouble(out var stepValue) || stepValue is <= 0 or > 1_000_000))
        { error = "'step' yalnız sayı girişinde 0'dan büyük ve en fazla 1000000 olabilir."; return false; }
        if (props.TryGetProperty("maxLength", out var maxLength) && (inputType != "text" || !IsIntIn(maxLength, 1, 4000)))
        { error = "'maxLength' yalnız metin girişinde 1–4000 arasında bir tam sayı olabilir."; return false; }
        var hasPattern = props.TryGetProperty("pattern", out var pattern);
        if (hasPattern)
        {
            if (inputType != "text" || pattern.ValueKind != JsonValueKind.String || pattern.GetString()!.Length > MaxPatternLength || !CompilesAsRegex(pattern.GetString()!))
            { error = "'pattern' geçerli bir düzenli ifade değil."; return false; }
            if (EcmaUnsupportedPattern.IsMatch(pattern.GetString()!))
            { error = "Desen tarayıcıda desteklenmeyen bir yapı içeriyor."; return false; }
        }
        if (props.TryGetProperty("patternMessage", out var patternMessage)
            && (!hasPattern || patternMessage.ValueKind != JsonValueKind.String || patternMessage.GetString()!.Length > MaxPatternMessageLength))
        { error = $"'patternMessage' yalnız 'pattern' tanımlı girişte en fazla {MaxPatternMessageLength} karakterlik metin olabilir."; return false; }
        return true;
    }

    /// <summary>
    /// .NET'in kabul edip ECMAScript'in ("u" bayraksız) farklı yorumladığı ya da reddettiği yapılar: satır içi seçenekler
    /// <c>(?i)</c>, <c>(?m:...)</c> ve <c>\A</c>, <c>\Z</c>, <c>\z</c> çapaları (önünde çift sayıda ters bölü varken). Adlı grup
    /// <c>(?&lt;ad&gt;</c> zaten <c>&lt;</c> kuralıyla engellidir.
    /// </summary>
    private static readonly Regex EcmaUnsupportedPattern = new(@"\(\?[imnsx-]+[):]|(?:^|[^\\])(?:\\\\)*\\[AZz]", RegexOptions.CultureInvariant, RegexTimeout);

    private static bool CompilesAsRegex(string pattern)
    {
        try
        {
            _ = new Regex(pattern, RegexOptions.None, RegexTimeout);
            return true;
        }
        catch (ArgumentException) { return false; }
    }

    private static bool MatchesText(Regex pattern, string value)
    {
        try { return pattern.IsMatch(value); }
        catch (RegexMatchTimeoutException) { return false; }
    }

    private static bool MatchesSafely(Regex pattern, JsonElement value)
    {
        try { return value.ValueKind == JsonValueKind.String && pattern.IsMatch(value.GetString()!); }
        catch (RegexMatchTimeoutException) { return false; }
    }

    /// <summary>
    /// Post-loop checks of Faz A references. <paramref name="owners"/> already holds the formCard/facetPanel inputs; a
    /// paged table's searchInput and every tab-owned id are added to it, so one component has at most one owner.
    /// </summary>
    private static bool ResolveFazAReferences(Context context, Dictionary<string, string> owners, out string? error)
    {
        error = null;
        foreach (var (property, roots) in context.PendingConditionRoots)
            if (roots.FirstOrDefault(root => !context.ExactNames.Contains(root) && !ConditionRoots.Contains(root)) is { } unknown)
            { error = $"'{property}' koşulu sayfada olmayan bir ada başvuruyor: {unknown}"; return false; }
        foreach (var table in context.PendingPagedTables)
            if (!ResolvePagedTable(table, context, owners, out error)) return false;
        foreach (var (tabsId, ids) in context.PendingTabRefs)
            foreach (var ownedId in ids)
            {
                if (!context.ComponentTypesById.TryGetValue(ownedId, out var type))
                { error = $"Sekmenin bileşeni sayfada yok: {ownedId}"; return false; }
                if (!context.TopLevelIds.Contains(ownedId))
                { error = $"Sekmeler yalnız üst düzey bileşenleri içerebilir: {ownedId}"; return false; }
                if (type is "tabs" or "actionBar")
                { error = $"Sekmeler sekme veya İşlem Çubuğu bileşeni içeremez: {ownedId}"; return false; }
                if (type == "dialog")
                { error = $"Sekmeler pencere bileşeni içeremez: {ownedId}"; return false; }
                if (!owners.TryAdd(ownedId, tabsId))
                { error = $"'{ownedId}' birden fazla sekmede veya yerleşimde kullanılamaz."; return false; }
            }
        return true;
    }

    private static bool ResolvePagedTable(PagedTable table, Context context, Dictionary<string, string> owners, out string? error)
    {
        error = null;
        ErpOperation? operation = null;
        if (table.Name is null || table.QueryId is null || !context.QueryById.TryGetValue(table.QueryId, out var query)
            || context.ComponentOperation(query) is not { } tableOperation || !context.Lookup(tableOperation, out var found))
        { error = $"Sunucu sayfalı liste adlı ve ERP işlemine bağlı olmalıdır: {table.Id}"; return false; }
        operation = found;
        // Sayfa/boyut değişince yalnız sayfa açılınca çalışan sorgu yeniden çalışır; elle çalışan sorgu hiç sayfalanmaz.
        if (query.RunOn != "load")
        { error = "Sayfalı listenin sorgusu sayfa açılınca çalışmalı (runOn: load)."; return false; }
        foreach (var (parameterName, suffix) in new[] { (table.PageParam, "sayfa"), (table.PageSizeParam, "sayfaBoyutu") })
        {
            if (!operation.Parameters.Any(x => x.In == "query" && x.Type == "int" && string.Equals(x.Name, parameterName, StringComparison.Ordinal)))
            { error = $"'{table.Name}' listesinin işlemi '{parameterName}' adlı tam sayı sorgu parametresini tanımlamıyor."; return false; }
            var expected = $"{table.Name}.{suffix}";
            var bound = query.Parameters.FirstOrDefault(x => string.Equals(x.Name, parameterName, StringComparison.Ordinal));
            if (bound is null || !TenantCustomPageQueries.TryParseBinding(bound.Binding, out var path) || !string.Equals(path, expected, StringComparison.Ordinal))
            { error = $"'{table.Name}' listesinin '{parameterName}' parametresi {{{{{expected}}}}} ile bağlanmalıdır."; return false; }
        }
        if (table.FooterMetaKeys.FirstOrDefault(key => !operation.Result.MetaPaths.Contains(key, StringComparer.Ordinal)) is { } missingMeta)
        { error = $"'footerMeta' anahtarı işlemin üst bilgileri arasında yok: {missingMeta}"; return false; }
        if (table.SearchInput is { } searchInput)
        {
            if (!context.InputTypesById.TryGetValue(searchInput, out var inputType) || inputType != "text")
            { error = $"'searchInput' sayfadaki bir metin girişi olmalıdır: {searchInput}"; return false; }
            if (!owners.TryAdd(searchInput, table.Id))
            { error = $"'{searchInput}' birden fazla sekmede veya yerleşimde kullanılamaz."; return false; }
        }
        return true;
    }

    // ---- Proje 2 Faz B: save sequences, row actions, editable grids, custom fields, dialogs, images and change tracking ----

    private const int MaxSequenceSteps = 8;
    private const int MaxSequenceWhen = 8;
    private const int MaxRowActions = 6;
    private const int MaxGridColumns = 16;
    /// <summary>Grid rows per document (sales documents carry up to 200 lines).</summary>
    private const int MaxGridRows = 500;
    /// <summary>PageQuery.RunOn of a query whose <c>runOn</c> is a list of component names.</summary>
    internal const string RunOnChange = "change";
    private const int MaxDialogContains = 20;
    private static readonly Regex SequenceWhenItem = new(@"^([A-Za-z0-9_-]{1,64})=(.+)\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex IterationBindingPath = new(@"^([A-Za-z_][A-Za-z0-9_]*)\.(eklenenSatir|silinenSatir)\.(.+)\z", RegexOptions.CultureInvariant, RegexTimeout);

    /// <summary>The component types each Faz B prop is allowed on.</summary>
    private static readonly Dictionary<string, string[]> FazBPropTypes = new(StringComparer.Ordinal)
    {
        ["saveSequence"] = ["actionBar", "dialog", "button"], ["stopOnError"] = ["actionBar", "dialog", "button"],
        ["sequenceWhen"] = ["actionBar", "dialog", "button"],
        ["rowActions"] = ["dataTable"], ["emptyText"] = ["dataTable"], ["idleText"] = ["dataTable"], ["limit"] = ["dataTable"],
        ["promptLabel"] = ["button"], ["promptRequired"] = ["button"], ["dialogId"] = ["button"],
        ["gridMode"] = ["editableGrid"], ["sourceQuery"] = ["editableGrid"], ["rowKey"] = ["editableGrid"], ["gridColumns"] = ["editableGrid"],
        ["maxRows"] = ["editableGrid"], ["addLabel"] = ["editableGrid"], ["fixedRowLabel"] = ["editableGrid"],
        ["matrixCode"] = ["editableGrid"], ["matrixName"] = ["editableGrid"],
        ["definitionsQuery"] = ["customFieldsBlock"], ["valuesQuery"] = ["customFieldsBlock"],
        ["stockImageHeader"] = ["recordHeader"],
        ["newTitleWhen"] = ["recordHeader"],
        ["contains"] = ["dialog"], ["presentation"] = ["dialog"], ["saveLabel"] = ["dialog"], ["closeOnSave"] = ["dialog"], ["resetOnOpen"] = ["dialog"], ["backdropClose"] = ["dialog"], ["assignOnSave"] = ["dialog"],
        ["height"] = ["image"], ["fit"] = ["image"],
        ["recordKey"] = ["formCard"], ["trackChanges"] = ["formCard"], ["layout"] = ["formCard"], ["valueLabels"] = ["dataTable"],
        ["closeInput"] = ["card"], ["striped"] = ["dataTable"],
        ["columnLabels"] = ["dataTable"], ["columnUnits"] = ["dataTable"], ["columnSubtexts"] = ["dataTable"], ["optionalColumns"] = ["dataTable"], ["optionalColumnsRollout"] = ["dataTable"], ["cellLinks"] = ["dataTable"], ["pageTitle"] = ["heading"],
        ["showGridSearch"] = ["dataTable"], ["showColumnFilters"] = ["dataTable"], ["showColumnChooser"] = ["dataTable"], ["showExport"] = ["dataTable"], ["showPivot"] = ["dataTable"],
        ["showCsv"] = ["dataTable"], ["showSelectedExport"] = ["dataTable"],
        ["search"] = ["filterBar"], ["searchPlaceholder"] = ["filterBar"], ["searchColumns"] = ["filterBar"], ["searchParam"] = ["filterBar"], ["filters"] = ["filterBar"],
        ["assignments"] = ["button"], ["rowOpenAction"] = ["dataTable"], ["steps"] = ["steps"], ["activeWhen"] = ["steps"],
        ["subtitle"] = ["recordHeader"], ["fieldFormats"] = ["recordHeader"], ["fieldUnits"] = ["recordHeader"], ["buttons"] = ["recordHeader"],
        ["promptText"] = ["button"], ["promptMaxLength"] = ["button"], ["minRows"] = ["editableGrid"],
        ["columnOptionsWhen"] = ["editableGrid"], ["columnStaticOptions"] = ["editableGrid"],
        ["autoId"] = ["input"], ["optionsWhen"] = ["input"], ["clearsOnChange"] = ["input"], ["defaultOptionWhen"] = ["input"], ["fillsInput"] = ["input"],
        ["openParam"] = ["dataTable"], ["legacyScreen"] = ["button"], ["bulkDeleteQuery"] = ["dataTable"], ["detailToggleInput"] = ["dataTable"],
        ["selectableRows"] = ["dataTable"], ["tabVisibleWhen"] = ["tabs"], ["selectionFields"] = ["dataTable"], ["selectionValueInput"] = ["dataTable"], ["selectionValueField"] = ["dataTable"],
        ["fillQuery"] = ["editableGrid"], ["fillColumns"] = ["editableGrid"], ["skipWhenZero"] = ["editableGrid"],
        ["lookupFills"] = ["editableGrid"], ["formulas"] = ["editableGrid"], ["rowNumberColumn"] = ["editableGrid"],
        ["lockColumnsWhen"] = ["editableGrid"], ["readOnly"] = ["input"], ["mask"] = ["input"]
    };
    private const int MaxColumnMaps = 20;
    private static readonly Regex ColumnLabelItem = new(@"^[^=]{1,128}=[^=]{1,60}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex ColumnUnitItem = new(@"^[^=]{1,128}=[^=]{1,128}\z", RegexOptions.CultureInvariant, RegexTimeout);
    /// <summary>dataTable <c>optionalColumns</c>: a unique subset of <c>columns</c> that leaves at least one column visible by default.</summary>
    private static bool ValidOptionalColumns(JsonElement props)
    {
        if (!props.TryGetProperty("optionalColumns", out var optional)) return !props.TryGetProperty("optionalColumnsRollout", out _);
        if (optional.ValueKind != JsonValueKind.Array || optional.GetArrayLength() is < 1 or > 20
            || !props.TryGetProperty("columns", out var columns) || columns.ValueKind != JsonValueKind.Array) return false;
        var all = columns.EnumerateArray().Select(x => x.ValueKind == JsonValueKind.String ? x.GetString() : null).ToList();
        var chosen = optional.EnumerateArray().Select(x => x.ValueKind == JsonValueKind.String ? x.GetString() : null).ToList();
        return chosen.All(x => !string.IsNullOrEmpty(x) && all.Contains(x)) && chosen.Distinct(StringComparer.Ordinal).Count() == chosen.Count
            && all.Any(x => x is not null && !chosen.Contains(x))
            && (!props.TryGetProperty("optionalColumnsRollout", out var rollout)
                || TryReadIds(rollout, 20, out var newColumns) && newColumns.All(chosen.Contains));
    }

    private static bool ValidItems(JsonElement props, string key, Regex item, int max) => !props.TryGetProperty(key, out var value)
        || value.ValueKind == JsonValueKind.Array && value.GetArrayLength() is >= 1 && value.GetArrayLength() <= max && value.EnumerateArray().All(x => MatchesSafely(item, x));
    private const int MaxValueLabels = 40;
    /// <summary>"kolon:değer=Etiket" (değer boş olabilir); hücrede ve bağlam panelinde ham değer yerine etiket yazılır.</summary>
    private static readonly Regex ValueLabelItem = new(@"^[^=:]{1,128}:[^=]{0,60}=[^=]{1,60}\z", RegexOptions.CultureInvariant, RegexTimeout);
    /// <summary>"genişlik=koşul": koşul tutunca bileşenin sütun genişliği (1–12) bu değer olur.</summary>
    private static readonly Regex WidthWhenItem = new(@"^([1-9]|1[0-2])=(.+)\z", RegexOptions.CultureInvariant | RegexOptions.Singleline, RegexTimeout);

    private static bool IsStaticTextUpTo(JsonElement value, int max) => value.ValueKind == JsonValueKind.String && value.GetString()!.Length <= max;
    private static bool IsComponentFieldPath(string value) => value.Length <= 128 && MatchesText(ComponentFieldPath, value);

    /// <summary>A non-empty array of 1–<paramref name="max"/> distinct non-empty strings.</summary>
    private static bool TryReadIds(JsonElement value, int max, out List<string> ids)
    {
        ids = [];
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() is < 1 || value.GetArrayLength() > max) return false;
        foreach (var item in value.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(item.GetString())) return false;
            ids.Add(item.GetString()!);
        }
        return ids.Distinct(StringComparer.Ordinal).Count() == ids.Count;
    }

    /// <summary>Result column codes of an operation query; null for SQL queries (not checked).</summary>
    private static IReadOnlyList<string>? OperationColumns(string queryId, Context context) =>
        context.QueryById.TryGetValue(queryId, out var query) && context.ComponentOperation(query) is { } operation && context.Lookup(operation, out var found)
            ? found.Result.Columns.Select(x => x.Code).ToArray() : null;

    /// <summary>v2 props added in Proje 2 Faz B; id references are collected here and resolved after the component loop.</summary>
    private static bool ValidateFazBProps(JsonElement props, string id, string? name, string typeText, Context context, out string? error)
    {
        error = null;
        foreach (var prop in props.EnumerateObject())
        {
            if (FazBPropTypes.TryGetValue(prop.Name, out var types) && !types.Contains(typeText, StringComparer.Ordinal))
            { error = $"'{prop.Name}' özelliği bu bileşen türünde kullanılamaz."; return false; }
            if (prop.Name is "hideOnMobile" or "striped" or "readOnly" && prop.Value.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
            { error = $"'{prop.Name}' doğru ya da yanlış olmalıdır."; return false; }
            if (prop.Name == "slot" && prop.Value.ValueKind != JsonValueKind.String)
            { error = "'slot' bir metin olmalıdır."; return false; }
        }
        if (props.TryGetProperty("selectableRows", out var selectableRows) && !IsBool(selectableRows))
            return Fail("'selectableRows' true veya false olmalıdır.", out error);
        if (props.TryGetProperty("tabVisibleWhen", out var tabVisibleWhen))
        {
            if (tabVisibleWhen.ValueKind != JsonValueKind.Array || tabVisibleWhen.GetArrayLength() is < 1 or > 8)
                return Fail("'tabVisibleWhen' 1–8 adet sekmeAdı=koşul öğesi içermelidir.", out error);
            foreach (var item in tabVisibleWhen.EnumerateArray())
            {
                var text = item.ValueKind == JsonValueKind.String ? item.GetString()! : "";
                var separator = text.IndexOf('=');
                if (separator <= 0 || separator > 64 || string.IsNullOrWhiteSpace(text[..separator]))
                    return Fail("'tabVisibleWhen' öğeleri sekmeAdı=koşul biçiminde olmalıdır.", out error);
                if (!PageConditionExpression.TryParse(text[(separator + 1)..].Trim(), out var roots, out var reason))
                    return Fail($"'tabVisibleWhen' koşulu geçersiz: {reason}", out error);
                context.PendingConditionRoots.Add(("tabVisibleWhen", roots));
            }
        }
        if (props.TryGetProperty("newTitleWhen", out var newTitleWhen))
        {
            if (newTitleWhen.ValueKind != JsonValueKind.Array || newTitleWhen.GetArrayLength() is < 1 or > 4)
                return Fail("'newTitleWhen' 1–4 adet başlık=koşul öğesi içermelidir.", out error);
            foreach (var item in newTitleWhen.EnumerateArray())
            {
                var text = item.ValueKind == JsonValueKind.String ? item.GetString()! : "";
                var separator = text.IndexOf('=');
                if (separator <= 0 || separator > 64 || string.IsNullOrWhiteSpace(text[..separator]))
                    return Fail("'newTitleWhen' öğeleri başlık=koşul biçiminde olmalıdır.", out error);
                if (!PageConditionExpression.TryParse(text[(separator + 1)..].Trim(), out var roots, out var reason))
                    return Fail($"'newTitleWhen' koşulu geçersiz: {reason}", out error);
                context.PendingConditionRoots.Add(("newTitleWhen", roots));
            }
        }
        if (typeText == "dataTable")
        {
            if (props.TryGetProperty("selectionFields", out var selectionFields)
                && (selectionFields.ValueKind != JsonValueKind.Array || selectionFields.GetArrayLength() is < 1 or > 20
                    || selectionFields.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(x.GetString()) || x.GetString()!.Length > 128)
                    || selectionFields.EnumerateArray().Select(x => x.GetString()).Distinct(StringComparer.Ordinal).Count() != selectionFields.GetArrayLength()))
                return Fail("'selectionFields' boş olmayan, benzersiz sütun kodlarından oluşmalıdır.", out error);
            var hasSelectionValueInput = props.TryGetProperty("selectionValueInput", out var selectionValueInput);
            var hasSelectionValueField = props.TryGetProperty("selectionValueField", out var selectionValueField);
            if (hasSelectionValueInput != hasSelectionValueField
                || hasSelectionValueInput && (selectionValueInput.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(selectionValueInput.GetString()) || selectionValueInput.GetString()!.Length > 64
                    || selectionValueField.ValueKind != JsonValueKind.String || string.IsNullOrWhiteSpace(selectionValueField.GetString()) || selectionValueField.GetString()!.Length > 128))
                return Fail("'selectionValueInput' ve 'selectionValueField' birlikte geçerli metin olmalıdır.", out error);
            if (name is not null && props.TryGetProperty("selectableRows", out var selectable) && selectable.ValueKind == JsonValueKind.True && props.TryGetProperty("selectionFields", out var sentFields))
                context.SelectableTablesByName[name] = [.. sentFields.EnumerateArray().Select(x => x.GetString()!), .. hasSelectionValueField ? new[] { selectionValueField.GetString()! } : []];
        }
        return typeText switch
        {
            "actionBar" or "dialog" or "button" when !ValidateSequenceProps(props, id, typeText, context, out error) => false,
            "button" => ValidateButtonFazBProps(props, id, name, context, out error),
            "dataTable" when props.TryGetProperty("valueLabels", out var valueLabels) && !(valueLabels.ValueKind == JsonValueKind.Array
                && valueLabels.GetArrayLength() is >= 1 and <= MaxValueLabels && valueLabels.EnumerateArray().All(x => MatchesSafely(ValueLabelItem, x))) =>
                Fail($"'valueLabels' 1–{MaxValueLabels} adet kolon:değer=Etiket öğesi içermelidir.", out error),
            "dataTable" when GridToolFlags.FirstOrDefault(flag => props.TryGetProperty(flag, out var value) && !IsBool(value)) is { } badFlag =>
                Fail($"'{badFlag}' true veya false olmalıdır.", out error),
            "dataTable" when !ValidItems(props, "columnLabels", ColumnLabelItem, MaxColumnMaps) =>
                Fail($"'columnLabels' 1–{MaxColumnMaps} adet kolon=Başlık öğesi içermelidir.", out error),
            "dataTable" when !ValidItems(props, "columnUnits", ColumnUnitItem, MaxColumnMaps) =>
                Fail($"'columnUnits' 1–{MaxColumnMaps} adet kolon=birimKolonu öğesi içermelidir.", out error),
            "dataTable" when !ValidItems(props, "columnSubtexts", ColumnUnitItem, MaxColumnMaps) =>
                Fail($"'columnSubtexts' 1–{MaxColumnMaps} adet kolon=altSatırKolonu öğesi içermelidir.", out error),
            "dataTable" when !ValidItems(props, "cellLinks", ColumnLabelItem, MaxColumnMaps) =>
                Fail($"'cellLinks' 1–{MaxColumnMaps} adet kolon=alan öğesi içermelidir.", out error),
            "dataTable" when !ValidOptionalColumns(props) =>
                Fail("'optionalColumns' 'columns' içinden seçilmiş farklı sütunlar içermelidir ve en az bir sütun varsayılan görünür kalmalıdır.", out error),
            "dataTable" => ValidateTableFazBProps(props, id, name, context, out error),
            "editableGrid" => ValidateGridProps(props, id, name, context, out error),
            "customFieldsBlock" => ValidateCustomFieldsBlock(props, id, name, context, out error),
            "dialog" => ValidateDialogProps(props, id, context, out error),
            "image" => ValidateImageProps(props, out error),
            "filterBar" => ValidateFilterBar(props, id, name, context, out error),
            "steps" => ValidateStepsProps(props, context, out error),
            "recordHeader" => ValidateRecordHeader(props, id, context, out error),
            "card" when props.TryGetProperty("closeInput", out var closeInput) && !(closeInput.ValueKind == JsonValueKind.String && closeInput.GetString()!.Length is >= 1 and <= 64) =>
                Fail("'closeInput' paneli kapatan onay kutusu girişinin kimliği olmalıdır.", out error),
            "heading" when props.TryGetProperty("pageTitle", out var pageTitle) && !IsBool(pageTitle) =>
                Fail("'pageTitle' true veya false olmalıdır.", out error),
            "formCard" when props.TryGetProperty("trackChanges", out var track) && !IsBool(track) =>
                Fail("'trackChanges' true veya false olmalıdır.", out error),
            "formCard" when props.TryGetProperty("layout", out var layout) && !(layout.ValueKind == JsonValueKind.String && layout.GetString() is "grid" or "inline") =>
                Fail("Form kartının 'layout' değeri \"grid\" veya \"inline\" olmalıdır.", out error),
            _ => true
        };
    }

    private static bool Fail(string message, out string? error) { error = message; return false; }

    private static bool ValidateSequenceProps(JsonElement props, string id, string typeText, Context context, out string? error)
    {
        error = null;
        var hasSequence = props.TryGetProperty("saveSequence", out var sequence);
        if (typeText == "button")
        {
            var isSequenceButton = StringOf(props, "actionType") == "sequence";
            if (!isSequenceButton)
            {
                if (hasSequence) return Fail("'saveSequence' yalnız İşlem Çubuğu, pencere ve kayıt dizisi (sequence) düğmesinde kullanılabilir.", out error);
            }
            else
            {
                if (props.TryGetProperty("queryId", out _)) return Fail("Kayıt dizisi düğmesinde 'queryId' kullanılamaz.", out error);
                if (!hasSequence) return Fail("Kayıt dizisi düğmesi için 'saveSequence' gerekli.", out error);
            }
        }
        foreach (var key in new[] { "stopOnError", "sequenceWhen" })
            if (!hasSequence && props.TryGetProperty(key, out _))
            { error = $"'{key}' yalnız 'saveSequence' ile kullanılabilir."; return false; }
        if (!hasSequence) return true;
        if (props.TryGetProperty("saveQuery", out _)) return Fail("'saveSequence' ve 'saveQuery' birlikte kullanılamaz.", out error);
        if (!TryReadIds(sequence, MaxSequenceSteps, out var steps)
            || steps.Any(step => !context.QueryKinds.TryGetValue(step, out var kind) || kind == "read"))
            return Fail("'saveSequence' 1–8 adet farklı yazma sorgusu kimliği içermelidir.", out error);
        if (props.TryGetProperty("stopOnError", out var stopOnError) && !IsBool(stopOnError))
            return Fail("'stopOnError' true veya false olmalıdır.", out error);
        if (props.TryGetProperty("sequenceWhen", out var when))
        {
            if (when.ValueKind != JsonValueKind.Array || when.GetArrayLength() > MaxSequenceWhen)
                return Fail($"'sequenceWhen' en fazla {MaxSequenceWhen} adet sorguKimliği=koşul öğesi içermelidir.", out error);
            foreach (var item in when.EnumerateArray())
            {
                Match match;
                try { match = item.ValueKind == JsonValueKind.String ? SequenceWhenItem.Match(item.GetString()!) : Match.Empty; }
                catch (RegexMatchTimeoutException) { match = Match.Empty; }
                if (!match.Success) return Fail("'sequenceWhen' öğeleri sorguKimliği=koşul biçiminde olmalıdır.", out error);
                var step = match.Groups[1].Value;
                if (!steps.Contains(step, StringComparer.Ordinal)) return Fail($"'sequenceWhen' adımı dizide yok: {step}", out error);
                if (!PageConditionExpression.TryParse(match.Groups[2].Value, out var roots, out var reason))
                    return Fail($"'sequenceWhen' koşulu geçersiz: {reason}", out error);
                // Conditions are evaluated once, before the first step: there is no previous step result yet.
                if (roots.Any(root => string.Equals(root, "onceki", StringComparison.OrdinalIgnoreCase)))
                    return Fail("'sequenceWhen' koşulu 'onceki' kullanamaz; adımlar başlamadan değerlendirilir.", out error);
                context.PendingConditionRoots.Add(("sequenceWhen", roots));
            }
        }
        context.PendingSequences.Add((id, steps));
        return true;
    }

    private static bool ValidateButtonFazBProps(JsonElement props, string id, string? name, Context context, out string? error)
    {
        error = null;
        var actionType = StringOf(props, "actionType") ?? "";
        context.ButtonActionTypes[id] = actionType;
        var hasPrompt = props.TryGetProperty("promptLabel", out _);
        if (hasPrompt)
        {
            if (actionType is not ("query" or "sequence"))
                return Fail("'promptLabel' yalnız sorgu (query) veya kayıt dizisi (sequence) düğmesinde kullanılabilir.", out error);
            if (name is null) return Fail($"Gerekçe soran düğmenin adı olmalıdır: {id}", out error);
        }
        if (props.TryGetProperty("promptRequired", out var promptRequired))
        {
            if (!hasPrompt) return Fail("'promptRequired' için 'promptLabel' de tanımlı olmalıdır.", out error);
            if (!IsBool(promptRequired)) return Fail("'promptRequired' true veya false olmalıdır.", out error);
        }
        // İstem penceresinde etiketin altındaki açıklama (bağlanabilir metin, MessageLimits 300) ve gerekçe alanının uzunluk sınırı.
        foreach (var key in new[] { "promptText", "promptMaxLength" })
            if (props.TryGetProperty(key, out _) && !hasPrompt) return Fail($"'{key}' için 'promptLabel' de tanımlı olmalıdır.", out error);
        if (props.TryGetProperty("promptMaxLength", out var promptMaxLength) && !IsIntIn(promptMaxLength, 1, 4000))
            return Fail("'promptMaxLength' 1 ile 4000 arasında bir tam sayı olmalıdır.", out error);
        var hasDialog = props.TryGetProperty("dialogId", out var dialogId);
        if (actionType == "openDialog")
        {
            if (!hasDialog || dialogId.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(dialogId.GetString()))
                return Fail("Pencere açan düğme için 'dialogId' gerekli.", out error);
            context.PendingDialogRefs.Add(dialogId.GetString()!);
        }
        else if (hasDialog) return Fail("'dialogId' yalnız pencere açan (openDialog) düğmede kullanılabilir.", out error);
        var hasAssignments = props.TryGetProperty("assignments", out var assignments);
        if (actionType == "setInput")
        {
            foreach (var key in new[] { "queryId", "refreshQueries" })
                if (props.TryGetProperty(key, out _)) return Fail($"'{key}' değer atayan (setInput) düğmede kullanılamaz; bu eylem veri yazmaz.", out error);
            if (!hasAssignments || !TryReadAssignments(assignments, out var targets)) return Fail(AssignmentsFormat, out error);
            foreach (var target in targets) context.PendingAssignments.Add((id, target));
        }
        else if (hasAssignments) return Fail("'assignments' yalnız değer atayan (setInput) düğmede kullanılabilir.", out error);
        return true;
    }

    // ---- Adım adım sayfalar: setInput, rowOpenAction, steps, recordHeader ----

    private const int MaxAssignments = 8;
    private const int MaxAssignmentTemplateLength = 500;
    private const int MaxSteps = 6;
    private const int MaxStepLabelLength = 40;
    private const int MaxHeaderFields = 6;
    private const int MaxHeaderButtons = 3;
    private const int MaxHeaderTextLength = 300;
    private const int MaxHeaderLabelLength = 60;
    private static readonly Regex AssignmentTarget = new(@"^[A-Za-z0-9_-]{1,64}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex OpenParamName = new(@"^[a-z][a-zA-Z0-9]{0,31}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex ComponentFieldPath = new(@"^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*){0,7}\z", RegexOptions.CultureInvariant, RegexTimeout);
    private static readonly Regex HeaderFormatItem = new(@"^([^=]{1,60})=(number|money|date|datetime|text)\z", RegexOptions.CultureInvariant, RegexTimeout);
    private const string AssignmentsFormat = "'assignments' 1–8 adet girişKimliği=şablon öğesi içermelidir; şablon en fazla 500 karakterdir ve {{yol}} ifadeleri içerebilir (boş şablon girişi temizler).";

    /// <summary>
    /// setInput <c>assignments</c>: "girişKimliği=şablon" items. The template (may be empty: it clears the input) is interpolated
    /// at runtime with the page scope, plus the row overlay for row actions; the input ids resolve after the component loop.
    /// </summary>
    private static bool TryReadAssignments(JsonElement value, out List<string> targets)
    {
        targets = [];
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() is < 1 or > MaxAssignments) return false;
        foreach (var item in value.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String) return false;
            var text = item.GetString()!;
            var at = text.IndexOf('=');
            if (at <= 0 || !MatchesText(AssignmentTarget, text[..at])) return false;
            var template = text[(at + 1)..];
            if (template.Length > MaxAssignmentTemplateLength || !SafeBindableText(template)) return false;
            targets.Add(text[..at]);
        }
        return true;
    }

    /// <summary>
    /// Adımlar (steps): 2–6 step labels and one <c>activeWhen</c> condition per step (visibleWhen grammar). The active step is
    /// the last one whose condition holds; the component keeps no state of its own.
    /// </summary>
    private static bool ValidateStepsProps(JsonElement props, Context context, out string? error)
    {
        error = null;
        if (!props.TryGetProperty("steps", out var steps) || steps.ValueKind != JsonValueKind.Array || steps.GetArrayLength() is < 2 or > MaxSteps
            || steps.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String || x.GetString()!.Trim().Length == 0 || x.GetString()!.Length > MaxStepLabelLength))
            return Fail($"'steps' 2–{MaxSteps} adet 1–{MaxStepLabelLength} karakterlik adım adı içermelidir.", out error);
        if (!props.TryGetProperty("activeWhen", out var when) || when.ValueKind != JsonValueKind.Array || when.GetArrayLength() != steps.GetArrayLength()
            || when.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String))
            return Fail("'activeWhen' her adım için bir koşul içermelidir (adım sayısı kadar).", out error);
        foreach (var condition in when.EnumerateArray())
        {
            if (!PageConditionExpression.TryParse(condition.GetString()!, out var roots, out var reason))
                return Fail($"'activeWhen' koşulu geçersiz: {reason}", out error);
            context.PendingConditionRoots.Add(("activeWhen", roots));
        }
        return true;
    }

    /// <summary>
    /// Kayıt özeti (recordHeader): icon, bound title/subtitle, 0–6 "Etiket=şablon" fields with optional formats and units
    /// (by field label) and 0–3 page buttons. The buttons are owned by the header like row actions (not drawn at top level).
    /// </summary>
    private static bool ValidateRecordHeader(JsonElement props, string id, Context context, out string? error)
    {
        error = null;
        if (props.TryGetProperty("title", out var title) && !IsStaticTextUpTo(title, MaxHeaderTextLength))
            return Fail($"Kayıt özetinin 'title' değeri en fazla {MaxHeaderTextLength} karakterlik metin olmalıdır.", out error);
        var labels = new HashSet<string>(StringComparer.Ordinal);
        if (props.TryGetProperty("fields", out var fields) && !ReadHeaderTemplates(fields, null, labels))
            return Fail($"'fields' en fazla {MaxHeaderFields} adet Etiket=şablon öğesi içermelidir; etiketler benzersiz ve 1–{MaxHeaderLabelLength} karakter, şablonlar en fazla {MaxAssignmentTemplateLength} karakterdir.", out error);
        if (props.TryGetProperty("fieldUnits", out var units) && !ReadHeaderTemplates(units, labels, new HashSet<string>(StringComparer.Ordinal)))
            return Fail("'fieldUnits' öğeleri Etiket=şablon biçiminde olmalı ve her etiket 'fields' içinde bir kez geçmelidir.", out error);
        if (props.TryGetProperty("fieldFormats", out var formats))
        {
            var seen = new HashSet<string>(StringComparer.Ordinal);
            if (formats.ValueKind != JsonValueKind.Array || formats.GetArrayLength() > MaxHeaderFields
                || formats.EnumerateArray().Any(x => !MatchesSafely(HeaderFormatItem, x) || !labels.Contains(x.GetString()!.Split('=')[0]) || !seen.Add(x.GetString()!.Split('=')[0])))
                return Fail("'fieldFormats' öğeleri Etiket=number|money|date|datetime|text biçiminde olmalı ve her etiket 'fields' içinde bir kez geçmelidir.", out error);
        }
        if (props.TryGetProperty("buttons", out var buttons))
        {
            const string buttonsError = "Kayıt özetinin 'buttons' listesi 0–3 adet farklı düğme kimliği içermelidir.";
            if (buttons.ValueKind != JsonValueKind.Array) return Fail(buttonsError, out error);
            if (buttons.GetArrayLength() > 0)
            {
                if (!TryReadIds(buttons, MaxHeaderButtons, out var ids)) return Fail(buttonsError, out error);
                context.PendingHeaderButtons.Add((id, ids));
            }
        }
        return true;
    }

    /// <summary>
    /// "Etiket=şablon" items (recordHeader fields / fieldUnits). Labels are unique and, when <paramref name="allowed"/> is set,
    /// must be one of those labels; templates are bindable text.
    /// </summary>
    private static bool ReadHeaderTemplates(JsonElement value, HashSet<string>? allowed, HashSet<string> labels)
    {
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() > MaxHeaderFields) return false;
        foreach (var item in value.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String) return false;
            var text = item.GetString()!;
            var at = text.IndexOf('=');
            if (at <= 0 || at > MaxHeaderLabelLength || text[..at].Trim().Length == 0) return false;
            var (label, template) = (text[..at], text[(at + 1)..]);
            if (template.Length > MaxAssignmentTemplateLength || !SafeBindableText(text)) return false;
            if (allowed is not null && !allowed.Contains(label) || !labels.Add(label)) return false;
        }
        return true;
    }

    private static bool ValidateTableFazBProps(JsonElement props, string id, string? name, Context context, out string? error)
    {
        error = null;
        var hasQuery = props.TryGetProperty("query", out var query) && query.ValueKind == JsonValueKind.String;
        if (props.TryGetProperty("rowActions", out var rowActions))
        {
            if (!TryReadIds(rowActions, MaxRowActions, out var ids))
                return Fail("'rowActions' 1–6 adet sorgu, kayıt dizisi, pencere, bağlantı, ERP ekranı veya sayfa düğmesi içermelidir.", out error);
            if (name is null) return Fail($"Satır işlemleri için veri listesinin adı olmalıdır: {id}", out error);
            if (!hasQuery) return Fail($"Satır işlemleri yalnız sorguya bağlı veri listesinde kullanılabilir: {id}", out error);
            context.PendingRowActions.Add((id, ids));
        }
        // Enter / çift tıklama: satırla birlikte bir sayfa düğmesini çalıştırır (İşlem Çubuğu Aç davranışının önüne geçer).
        if (props.TryGetProperty("rowOpenAction", out var rowOpen))
        {
            if (rowOpen.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(rowOpen.GetString()))
                return Fail("'rowOpenAction' sayfadaki bir düğme kimliği olmalıdır.", out error);
            if (name is null) return Fail($"Satır açma eylemi için veri listesinin adı olmalıdır: {id}", out error);
            if (!hasQuery) return Fail($"Satır açma eylemi yalnız sorguya bağlı veri listesinde kullanılabilir: {id}", out error);
            context.PendingRowOpenActions.Add((id, rowOpen.GetString()!));
        }
        // Araç çubuğundaki "Detay paneli" düğmesi: sayfadaki bir onay kutusu girişini açıp kapatır; giriş listeye aittir.
        if (props.TryGetProperty("detailToggleInput", out var detailToggle))
        {
            if (detailToggle.ValueKind != JsonValueKind.String || detailToggle.GetString() is not { Length: >= 1 and <= 64 })
                return Fail("'detailToggleInput' sayfadaki bir onay kutusu girişinin kimliği olmalıdır.", out error);
            // Düğme gelişmiş ızgaranın araç çubuğundadır: dar panel görünümlerinde (bars/list) ve rapor kaynaklı listede çubuk yoktur.
            if (!hasQuery || StringOf(props, "variant") is "bars" or "list")
                return Fail($"Detay paneli düğmesi yalnız sorguya bağlı, tam (gelişmiş ızgaralı) veri listesinde kullanılabilir: {id}", out error);
            context.PendingDetailToggles.Add((id, detailToggle.GetString()!));
        }
        // Sayfa parametresiyle açma: sayfa (ya da açık sekme) bu parametreyle açılınca tablo o kimliği seçer ve satır açma
        // eylemini çalıştırır; değer bir parametre adıdır, bağlama değildir.
        if (props.TryGetProperty("openParam", out var openParam))
        {
            if (openParam.ValueKind != JsonValueKind.String || !MatchesText(OpenParamName, openParam.GetString()!))
                return Fail("'openParam' küçük harfle başlayan en fazla 32 harf/rakamlık bir sayfa parametresi adı olmalıdır (ör. orderId).", out error);
            if (!props.TryGetProperty("rowOpenAction", out _))
                return Fail($"'openParam' için veri listesinde satır açma eylemi (rowOpenAction) da tanımlı olmalıdır: {id}", out error);
        }
        // Toplu silme: ızgaranın işaretli satırları için silme sorgusu satır başına bir kez, satır `<tablo>.seciliSatir` olarak
        // bağlanıp çalışır. Sorgu bu listenin seçili satırına bağlı olmalıdır (yoksa her adım aynı kaydı siler) ve kaynak kayıttan
        // başlayamaz (kaynak kayıt tek bir okumadır, satırlarla değişmez).
        if (props.TryGetProperty("bulkDeleteQuery", out var bulkDelete))
        {
            var bulkQueryId = bulkDelete.ValueKind == JsonValueKind.String ? bulkDelete.GetString() : null;
            if (string.IsNullOrEmpty(bulkQueryId) || !context.QueryById.TryGetValue(bulkQueryId, out var bulkQuery))
                return Fail($"'bulkDeleteQuery' sorgusu sayfada yok: {bulkQueryId ?? "?"}.", out error);
            if (bulkQuery.Kind != "delete" || bulkQuery.RunOn != "manual")
                return Fail($"'bulkDeleteQuery' elle çalışan delete türünde bir sorgu olmalıdır: {bulkQueryId}.", out error);
            if (name is null) return Fail($"Toplu silme için veri listesinin adı olmalıdır: {id}", out error);
            if (!hasQuery) return Fail($"Toplu silme yalnız sorguya bağlı veri listesinde kullanılabilir: {id}", out error);
            var rowPrefix = name + ".seciliSatir.";
            if (!bulkQuery.Parameters.Any(parameter => TenantCustomPageQueries.TryParseBinding(parameter.Binding, out var path)
                    && path.StartsWith(rowPrefix, StringComparison.Ordinal)))
                return Fail($"'bulkDeleteQuery' sorgusu bu listenin seçili satırına bağlı olmalıdır ({{{{{name}.seciliSatir.…}}}}): {bulkQueryId}.", out error);
            if (context.ComponentOperation(bulkQuery) is { } bulkOperation && context.Lookup(bulkOperation, out var bulkOp) && bulkOp.SourceOperation is not null)
                return Fail($"'bulkDeleteQuery' sorgusu kaynak kayıttan başlayan bir işlem olamaz: {bulkQueryId}.", out error);
            context.DirectWriteQueries.Add(bulkQueryId);
        }
        if (props.TryGetProperty("emptyText", out var emptyText) && !IsStaticTextUpTo(emptyText, 120))
            return Fail("'emptyText' en fazla 120 karakterlik metin olmalıdır.", out error);
        if (props.TryGetProperty("idleText", out var idleText) && !IsStaticTextUpTo(idleText, 120))
            return Fail("'idleText' en fazla 120 karakterlik metin olmalıdır.", out error);
        if (props.TryGetProperty("limit", out var limit))
        {
            if (props.TryGetProperty("paging", out _)) return Fail("'limit' sunucu sayfalı listede kullanılamaz.", out error);
            if (!hasQuery || !IsIntIn(limit, 1, 100))
                return Fail("'limit' yalnız sorguya bağlı veri listesinde 1–100 arasında bir tam sayı olabilir.", out error);
        }
        return true;
    }

    private static bool ValidateGridProps(JsonElement props, string id, string? name, Context context, out string? error)
    {
        error = null;
        var mode = StringOf(props, "gridMode");
        if (mode is not ("stage" or "list" or "matrix")) return Fail("'gridMode' stage, list veya matrix olmalıdır.", out error);
        if (name is null) return Fail($"Düzenlenebilir tablonun adı olmalıdır: {id}", out error);
        var stage = mode == "stage";
        var matrix = mode == "matrix";
        string? sourceQuery = null;
        var hasSource = props.TryGetProperty("sourceQuery", out var source);
        if (stage != hasSource || hasSource && (source.ValueKind != JsonValueKind.String || !context.IsReadQuery(source.GetString())))
            return Fail("'sourceQuery' yalnız stage kipinde ve sayfadaki bir okuma sorgusu olabilir.", out error);
        if (hasSource) sourceQuery = source.GetString();
        if (props.TryGetProperty("rowKey", out var rowKey))
        {
            if (!stage) return Fail("'rowKey' yalnız stage kipinde kullanılabilir.", out error);
            if (rowKey.ValueKind != JsonValueKind.String || rowKey.GetString()!.Length is < 1 or > 128)
                return Fail("'rowKey' 1–128 karakterlik sütun adı olmalıdır.", out error);
            if (OperationColumns(sourceQuery!, context) is { } sourceColumns && !sourceColumns.Contains(rowKey.GetString(), StringComparer.Ordinal))
                return Fail($"'rowKey' kaynak sorgunun sütunu olmalıdır: {rowKey.GetString()}", out error);
        }
        var columns = new List<string>();
        var numberColumns = new HashSet<string>(StringComparer.Ordinal);
        var readOnlyColumns = new HashSet<string>(StringComparer.Ordinal);
        var lookups = new Dictionary<string, GridColumnSpec.Lookup>(StringComparer.Ordinal);
        var columnTypes = new Dictionary<string, string>(StringComparer.Ordinal);
        var calcColumns = new HashSet<string>(StringComparer.Ordinal);
        var hasColumns = props.TryGetProperty("gridColumns", out var gridColumns);
        if (matrix)
        {
            foreach (var key in new[] { "gridColumns", "maxRows", "fixedRowLabel" })
                if (props.TryGetProperty(key, out _)) { error = $"'{key}' varyant (matrix) kipinde kullanılamaz."; return false; }
            if (!props.TryGetProperty("matrixCode", out _) || !props.TryGetProperty("matrixName", out _))
                return Fail("Varyant tablosu için 'matrixCode' ve 'matrixName' gerekli.", out error);
        }
        else
        {
            foreach (var key in new[] { "matrixCode", "matrixName" })
                if (props.TryGetProperty(key, out _)) { error = $"'{key}' yalnız varyant (matrix) kipinde kullanılabilir."; return false; }
            if (!hasColumns || gridColumns.ValueKind != JsonValueKind.Array || gridColumns.GetArrayLength() is < 1 or > MaxGridColumns)
                return Fail($"'gridColumns' 1–{MaxGridColumns} adet sütun tanımı içermelidir.", out error);
            foreach (var item in gridColumns.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.String) return Fail("'gridColumns' öğesi geçersiz: metin değil", out error);
                if (!GridColumnSpec.TryParse(item.GetString()!, out var code, out var inputType, out var lookup, out var calc, out var reason))
                    return Fail($"'gridColumns' öğesi geçersiz: {reason} ({item.GetString()})", out error);
                if (columns.Contains(code, StringComparer.Ordinal)) return Fail($"'gridColumns' sütun kodları benzersiz olmalıdır: {code}", out error);
                columns.Add(code);
                if (item.GetString()!.Split('|') is { Length: 4 } columnParts && columnParts[3].Split(',').Contains("readOnly")) readOnlyColumns.Add(code);
                columnTypes[code] = inputType;
                if (calc is not null)
                {
                    // The preview query and its row-key list parameter are resolved after every query and grid is known.
                    calcColumns.Add(code);
                    context.PendingCalcColumns.Add((name, code, calc));
                    continue;
                }
                if (inputType == "number") numberColumns.Add(code);
                if (lookup is null) continue;
                // A picker column's options come from a read query of the page; an operation query must return its columns.
                if (!context.IsReadQuery(lookup.QueryId))
                    return Fail($"'{code}' seçim sütununun sorgusu sayfadaki bir okuma sorgusu olmalıdır: {lookup.QueryId}", out error);
                if (OperationColumns(lookup.QueryId, context) is { } optionColumns
                    && new[] { lookup.ValueColumn, lookup.LabelColumn, lookup.DescriptionColumn }.FirstOrDefault(x => x is not null && !optionColumns.Contains(x, StringComparer.Ordinal)) is { } missingColumn)
                    return Fail($"'{code}' seçim sütununun '{missingColumn}' sütunu '{lookup.QueryId}' sorgusunun sonucunda yok.", out error);
                lookups[code] = lookup;
            }
            if (props.TryGetProperty("maxRows", out var maxRows) && !IsIntIn(maxRows, 1, MaxGridRows))
                return Fail($"'maxRows' 1 ile {MaxGridRows} arasında bir tam sayı olmalıdır.", out error);
            // A save that binds the grid is blocked while it has fewer rows ("En az {n} kalem girin.").
            if (props.TryGetProperty("minRows", out var minRows))
            {
                if (!IsIntIn(minRows, 0, 100)) return Fail("'minRows' 0 ile 100 arasında bir tam sayı olmalıdır.", out error);
                if (props.TryGetProperty("maxRows", out var upper) && minRows.GetInt32() > upper.GetInt32())
                    return Fail("'minRows' değeri 'maxRows' değerinden büyük olamaz.", out error);
            }
        }
        if (matrix && props.TryGetProperty("minRows", out _)) return Fail("'minRows' varyant (matrix) kipinde kullanılamaz.", out error);
        // Column totals (footer and {{<grid>.toplam.<code>}}): 1–12 distinct number columns of this grid; a matrix has none.
        if (props.TryGetProperty("totals", out var totals))
        {
            if (matrix) return Fail("'totals' varyant (matrix) kipinde kullanılamaz.", out error);
            if (totals.ValueKind != JsonValueKind.Array || totals.GetArrayLength() is < 1 or > MaxTotals
                || totals.EnumerateArray().Any(x => x.ValueKind != JsonValueKind.String)
                || totals.EnumerateArray().Select(x => x.GetString()).Distinct(StringComparer.Ordinal).Count() != totals.GetArrayLength())
                return Fail($"'totals' 1–{MaxTotals} adet farklı sütun kodu içermelidir.", out error);
            if (totals.EnumerateArray().Select(x => x.GetString()!).FirstOrDefault(x => !numberColumns.Contains(x)) is { } notNumber)
                return Fail($"'totals' ızgaranın sayı (number) sütunu olmalıdır: {notNumber}", out error);
        }
        if (!ValidatePickerColumnProps(props, lookups, context, out error)) return false;
        if (!ValidateGridEngineProps(props, mode, columns, numberColumns, calcColumns, lookups, context, out var formulas, out error)) return false;
        if (props.TryGetProperty("addLabel", out var addLabel) && !IsStaticTextUpTo(addLabel, 40))
            return Fail("'addLabel' en fazla 40 karakterlik metin olmalıdır.", out error);
        context.GridModesByName[name] = new GridInfo(id, name, mode, columns, sourceQuery)
            { Lookups = lookups, CalcColumns = calcColumns, Formulas = formulas, ReadOnly = readOnlyColumns };
        return true;
    }

    /// <summary>
    /// Per picker column: <c>columnOptionsWhen</c> "kod=koşul" (option-row condition, <c>satir</c> is the option row) and
    /// <c>columnStaticOptions</c> "kod=değer=Etiket" (a fixed option before the query's, e.g. "unitCode==Ana birim"). Both split
    /// on the first "=" only, and the code must be a lookup column of the grid.
    /// </summary>
    private static bool ValidatePickerColumnProps(JsonElement props, IReadOnlyDictionary<string, GridColumnSpec.Lookup> lookups, Context context, out string? error)
    {
        error = null;
        foreach (var key in new[] { "columnOptionsWhen", "columnStaticOptions" })
        {
            if (!props.TryGetProperty(key, out var value)) continue;
            var format = key == "columnOptionsWhen" ? "sütunKodu=koşul" : "sütunKodu=değer=Etiket";
            if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() is < 1 or > MaxStaticOptions)
                return Fail($"'{key}' 1–{MaxStaticOptions} adet {format} öğesi içermelidir.", out error);
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var item in value.EnumerateArray())
            {
                var text = item.ValueKind == JsonValueKind.String ? item.GetString()! : "";
                var at = text.IndexOf('=');
                if (at <= 0) return Fail($"'{key}' öğeleri {format} biçiminde olmalıdır.", out error);
                var code = text[..at];
                var rest = text[(at + 1)..];
                if (!lookups.ContainsKey(code)) return Fail($"'{key}' sütunu ızgaranın bir seçim (lookup) sütunu olmalıdır: {code}", out error);
                if (key == "columnOptionsWhen")
                {
                    if (!seen.Add(code)) return Fail($"'columnOptionsWhen' her sütun için bir kez yazılabilir: {code}", out error);
                    if (!QueueOptionCondition(key, rest, context, out error)) return false;
                }
                else if (!MatchesText(StaticOptionItem, rest))
                    return Fail($"'{key}' öğeleri {format} biçiminde olmalıdır.", out error);
            }
        }
        return true;
    }

    private static bool ValidateCustomFieldsBlock(JsonElement props, string id, string? name, Context context, out string? error)
    {
        error = null;
        if (name is null) return Fail($"Özel alanlar bloğunun adı olmalıdır: {id}", out error);
        foreach (var (key, required, columns, message) in new[]
        {
            ("definitionsQuery", true, new[] { "code", "label", "dataType" }, "'definitionsQuery' sorgusunun sonucu code, label ve dataType sütunlarını içermelidir."),
            ("valuesQuery", false, new[] { "code", "value" }, "'valuesQuery' sorgusunun sonucu code ve value sütunlarını içermelidir.")
        })
        {
            if (!props.TryGetProperty(key, out var query))
            {
                if (required) { error = $"'{key}' sayfadaki bir okuma sorgusu olmalıdır."; return false; }
                continue;
            }
            if (query.ValueKind != JsonValueKind.String || !context.IsReadQuery(query.GetString()))
            { error = $"'{key}' sayfadaki bir okuma sorgusu olmalıdır: {(query.ValueKind == JsonValueKind.String ? query.GetString() : "?")}"; return false; }
            if (OperationColumns(query.GetString()!, context) is { } resultColumns && columns.Any(x => !resultColumns.Contains(x, StringComparer.Ordinal)))
            { error = message; return false; }
        }
        context.CustomFieldBlocks[name] = props.TryGetProperty("valuesQuery", out var valuesQuery) ? valuesQuery.GetString() : null;
        return true;
    }

    private static bool ValidateDialogProps(JsonElement props, string id, Context context, out string? error)
    {
        error = null;
        if (!props.TryGetProperty("contains", out var contains) || !TryReadIds(contains, MaxDialogContains, out var ids))
            return Fail($"'contains' 1–{MaxDialogContains} adet farklı bileşen kimliği içermelidir.", out error);
        if (props.TryGetProperty("presentation", out _) && StringOf(props, "presentation") is not ("dialog" or "drawer"))
            return Fail("'presentation' dialog veya drawer olmalıdır.", out error);
        if (props.TryGetProperty("saveLabel", out var saveLabel) && !IsStaticTextUpTo(saveLabel, 40))
            return Fail("'saveLabel' en fazla 40 karakterlik metin olmalıdır.", out error);
        // Penceredeki "Kaydet ve Yeni": kaydeder, başarıda pencereyi boş olarak açık tutar.
        if (props.TryGetProperty("saveAndNew", out var saveAndNew))
        {
            if (!IsBool(saveAndNew)) return Fail("'saveAndNew' true veya false olmalıdır.", out error);
            if (saveAndNew.ValueKind == JsonValueKind.True && !(props.TryGetProperty("saveQuery", out _) || props.TryGetProperty("saveSequence", out _)))
                return Fail("'saveAndNew' için pencerede bir kayıt sorgusu ('saveQuery') ya da kayıt dizisi ('saveSequence') gerekli.", out error);
        }
        // 'size' is a shared prop (SafeProps); on a dialog it picks the window / drawer width.
        if (props.TryGetProperty("size", out _) && StringOf(props, "size") is not ("sm" or "md" or "lg" or "xl" or "full"))
            return Fail("'size' sm, md, lg, xl veya full olmalıdır.", out error);
        foreach (var key in new[] { "closeOnSave", "resetOnOpen", "backdropClose" })
            if (props.TryGetProperty(key, out var flag) && !IsBool(flag)) { error = $"'{key}' true veya false olmalıdır."; return false; }
        if (props.TryGetProperty("assignOnSave", out var assignOnSave))
        {
            if (!TryReadAssignOnSave(assignOnSave, out var inputIds))
                return Fail("'assignOnSave' 1–10 adet girdi=şablon öğesi içermelidir.", out error);
            context.PendingDialogAssignments.Add((id, inputIds));
        }
        context.PendingDialogContains.Add((id, ids));
        return true;
    }

    private static bool TryReadAssignOnSave(JsonElement value, out List<string> inputIds)
    {
        inputIds = [];
        if (value.ValueKind != JsonValueKind.Array || value.GetArrayLength() is < 1 or > 10) return false;
        foreach (var item in value.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.String) return false;
            var text = item.GetString()!;
            var at = text.IndexOf('=');
            if (at <= 0 || !MatchesText(AssignmentTarget, text[..at])) return false;
            var template = text[(at + 1)..];
            if (template.Length > MaxAssignmentTemplateLength || !SafeBindableText(template)) return false;
            inputIds.Add(text[..at]);
        }
        return inputIds.Distinct(StringComparer.Ordinal).Count() == inputIds.Count;
    }

    // ---- Süzgeç alanı (filterBar) ----

    private const int MaxFilterBarFilters = 20;
    private const int MaxSearchColumns = 8;
    private const int MaxSearchPlaceholderLength = 80;
    private const int MaxFilterLabelLength = 40;
    private static readonly HashSet<string> FilterKinds = new(StringComparer.Ordinal) { "auto", "text", "range", "date", "select", "toggle" };
    private static readonly Regex FilterColumnCode = new(@"^[^|=]{1,128}\z", RegexOptions.CultureInvariant, RegexTimeout);
    /// <summary>Seçenek kaynağı: <c>sorguKimliği[:değerSütunu[:etiketSütunu[:açıklamaSütunu]]]</c> (açıklama "etiket · açıklama" olarak eklenir).</summary>
    private static readonly Regex FilterOptionsSource = new(@"^([A-Za-z0-9_-]{1,64})(:[^:|=]{1,128}){0,3}\z", RegexOptions.CultureInvariant, RegexTimeout);
    /// <summary>Seçim süzgecinin bayrakları (yedinci bölüm, virgülle): searchable (yazarak ara), defaultFirst (ilk seçenek varsayılan), chips (çipler).</summary>
    private static readonly HashSet<string> FilterFlags = new(StringComparer.Ordinal) { "searchable", "defaultFirst", "chips" };
    private const string FilterFormat = "'filters' öğeleri anahtar|tür|yer|parametre|Etiket|seçenekler|bayraklar biçiminde olmalıdır " +
        "(tür: auto, text, range, date, select veya toggle; yer: row veya more; bayraklar: searchable, defaultFirst, chips; son dört bölüm isteğe bağlıdır).";

    /// <summary>
    /// Süzgeç alanı, bir veri listesine (<c>table</c>) bağlı arama kutusu ve süzgeçlerdir. <c>filters</c> öğeleri
    /// <c>anahtar|tür|yer|parametre|Etiket|seçenekler|bayraklar</c> biçimindedir: anahtar listenin sütun kodu (ya da yalnız sunucuya giden
    /// süzgeçte serbest bir ad), tür auto/text/range/date/select/toggle, yer row (satırda) veya more (Daha fazla süzgeç);
    /// parametre verilirse değer listenin sorgusundaki aynı adlı parametreye <c>{{&lt;ad&gt;.&lt;parametre&gt;}}</c> bağlamasıyla
    /// gider (sunucuda süzülür), verilmezse yüklenen satırlara uygulanır. Aralık ve tarih süzgeçleri iki uç taşıdığı için yalnız
    /// sayfada uygulanır. Seçenekler <c>sorguKimliği[:değerSütunu[:etiketSütunu[:açıklamaSütunu]]]</c> okuma sorgusundan gelir.
    /// Bayraklar (virgülle, yalnız seçim süzgecinde): <c>searchable</c> yazarak aranan açılır liste, <c>defaultFirst</c> değer
    /// yokken (sayfa parametresi, saklanan değer) ilk seçeneği seçer.
    /// </summary>
    private static bool ValidateFilterBar(JsonElement props, string id, string? name, Context context, out string? error)
    {
        error = null;
        if (name is null) return Fail($"Süzgeç alanının adı olmalıdır: {id}", out error);
        var table = StringOf(props, "table");
        if (string.IsNullOrEmpty(table)) return Fail("Süzgeç alanının 'table' değeri sayfadaki sorguya bağlı bir veri listesi kimliği olmalıdır.", out error);
        var search = false;
        if (props.TryGetProperty("search", out var searchFlag))
        {
            if (!IsBool(searchFlag)) return Fail("'search' true veya false olmalıdır.", out error);
            search = searchFlag.ValueKind == JsonValueKind.True;
        }
        foreach (var key in new[] { "searchPlaceholder", "searchColumns", "searchParam" })
            if (!search && props.TryGetProperty(key, out _)) return Fail($"'{key}' yalnız arama kutusu açıkken (search: true) kullanılabilir.", out error);
        if (props.TryGetProperty("searchPlaceholder", out var placeholder) && !IsStaticTextUpTo(placeholder, MaxSearchPlaceholderLength))
            return Fail($"'searchPlaceholder' en fazla {MaxSearchPlaceholderLength} karakterlik metin olmalıdır.", out error);
        if (props.TryGetProperty("searchColumns", out var searchColumns)
            && !(TryReadIds(searchColumns, MaxSearchColumns, out var columns) && columns.All(x => MatchesText(FilterColumnCode, x))))
            return Fail($"'searchColumns' 1–{MaxSearchColumns} adet farklı sütun kodu içermelidir.", out error);
        var parameters = new List<string>();
        if (props.TryGetProperty("searchParam", out var searchParam))
        {
            if (searchParam.ValueKind != JsonValueKind.String || !TenantCustomPageQueries.IsValidName(searchParam.GetString()))
                return Fail("'searchParam' geçerli bir sorgu parametresi adı olmalıdır.", out error);
            parameters.Add(searchParam.GetString()!);
        }
        var filterCount = 0;
        var filterKeys = new HashSet<string>(StringComparer.Ordinal);
        if (props.TryGetProperty("filters", out var filters))
        {
            if (filters.ValueKind != JsonValueKind.Array || filters.GetArrayLength() > MaxFilterBarFilters)
                return Fail($"'filters' en fazla {MaxFilterBarFilters} öğeli bir dizi olmalıdır.", out error);
            var keys = filterKeys;
            foreach (var item in filters.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.String) return Fail(FilterFormat, out error);
                var parts = item.GetString()!.Split('|');
                if (parts.Length is < 3 or > 7 || !FilterKinds.Contains(parts[1]) || parts[2] is not ("row" or "more")) return Fail(FilterFormat, out error);
                var (key, kind) = (parts[0], parts[1]);
                if (!MatchesText(FilterColumnCode, key)) return Fail(FilterFormat, out error);
                // Bayraklar (yedinci bölüm): bilinen, yinelenmeyen adlar; bozuk bölüm biçim hatasıdır.
                var flags = parts.Length > 6 ? parts[6] : "";
                if (flags.Length > 0 && flags.Split(',') is var flagNames
                    && (flagNames.Any(x => !FilterFlags.Contains(x)) || flagNames.Distinct(StringComparer.Ordinal).Count() != flagNames.Length))
                    return Fail(FilterFormat, out error);
                if (!keys.Add(key)) return Fail($"'filters' anahtarları benzersiz olmalıdır: {key}", out error);
                var parameter = parts.Length > 3 ? parts[3] : "";
                if (parameter.Length > 0)
                {
                    if (!TenantCustomPageQueries.IsValidName(parameter)) return Fail($"'filters' öğesindeki parametre adı geçersiz: {parameter}", out error);
                    if (kind is "range" or "date")
                        return Fail($"Aralık ve tarih süzgeçleri yalnız bu sayfada uygulanır; parametre verilemez: {key}", out error);
                    parameters.Add(parameter);
                }
                var label = parts.Length > 4 ? parts[4] : "";
                if (label.Length > MaxFilterLabelLength || label.Length > 0 && label.Trim().Length == 0)
                    return Fail($"'filters' etiketleri en fazla {MaxFilterLabelLength} karakter olmalıdır: {key}", out error);
                var options = parts.Length > 5 ? parts[5] : "";
                if (options.Length > 0)
                {
                    if (kind is not ("select" or "auto")) return Fail($"Seçenek kaynağı yalnız seçim süzgecinde kullanılabilir: {key}", out error);
                    Match match;
                    try { match = FilterOptionsSource.Match(options); }
                    catch (RegexMatchTimeoutException) { match = Match.Empty; }
                    if (!match.Success || !context.IsReadQuery(match.Groups[1].Value))
                        return Fail($"Süzgecin seçenek kaynağı sayfadaki bir okuma sorgusu olmalıdır (sorgu[:değerSütunu[:etiketSütunu[:açıklamaSütunu]]]): {options}", out error);
                }
                if (flags.Length > 0)
                {
                    if (kind is not ("select" or "auto"))
                        return Fail($"'searchable' ve 'defaultFirst' bayrakları yalnız seçim süzgecinde kullanılabilir: {key}", out error);
                }
                filterCount++;
            }
        }
        if (!search && filterCount == 0) return Fail("Süzgeç alanında arama kutusu ya da en az bir süzgeç olmalıdır.", out error);
        if (parameters.GroupBy(x => x, StringComparer.OrdinalIgnoreCase).FirstOrDefault(x => x.Count() > 1) is { } duplicate)
            return Fail($"Süzgeç alanında aynı parametre birden fazla kez kullanılamaz: {duplicate.Key}", out error);
        context.PendingFilterBars.Add(new FilterBarInfo(id, name, table, parameters));
        context.FilterBarKeys[id] = filterKeys;
        if (search) context.SearchFilterBarIds.Add(id);
        return true;
    }

    /// <summary>
    /// Süzgeç alanının tablosu sorguya bağlı bir veri listesi olmalı; parametre kullanan her süzgecin değeri listenin sorgusunda
    /// aynı adlı ve <c>{{&lt;ad&gt;.&lt;parametre&gt;}}</c> ile bağlı parametreye gider (Studio bağlamayı kendisi yazar).
    /// </summary>
    private static bool ResolveFilterBars(Context context, out string? error)
    {
        error = null;
        foreach (var bar in context.PendingFilterBars)
        {
            if (!context.TableQueries.TryGetValue(bar.TableId, out var queryId) || !context.QueryById.TryGetValue(queryId, out var query))
                return Fail($"'{bar.Name}' süzgeç alanının 'table' değeri sayfadaki sorguya bağlı bir veri listesi olmalıdır: {bar.TableId}", out error);
            foreach (var parameter in bar.Parameters)
            {
                var declared = query.Parameters.FirstOrDefault(x => string.Equals(x.Name, parameter, StringComparison.Ordinal));
                if (declared is null)
                    return Fail($"'{bar.Name}' süzgeç alanının '{parameter}' parametresi '{query.Name}' sorgusunda tanımlı değil.", out error);
                var expected = $"{bar.Name}.{parameter}";
                if (!TenantCustomPageQueries.TryParseBinding(declared.Binding, out var path) || !string.Equals(path, expected, StringComparison.Ordinal))
                    return Fail($"'{query.Name}' sorgusunun '{parameter}' parametresi {{{{{expected}}}}} ile bağlanmalıdır.", out error);
            }
        }
        return true;
    }

    private static bool IsFilterBarTarget(Context context, string target)
    {
        var at = target.IndexOf('.');
        return at > 0 && context.FilterBarKeys.TryGetValue(target[..at], out var keys) && keys.Contains(target[(at + 1)..]);
    }

    private static bool ValidateImageProps(JsonElement props, out string? error)
    {
        error = null;
        if (props.TryGetProperty("height", out var height) && !IsIntIn(height, 40, 400))
            return Fail("'height' 40 ile 400 arasında bir tam sayı olmalıdır.", out error);
        if (props.TryGetProperty("fit", out _) && StringOf(props, "fit") is not ("contain" or "cover"))
            return Fail("'fit' contain veya cover olmalıdır.", out error);
        return true;
    }

    /// <summary>
    /// Post-loop checks of Faz B references, after <see cref="ResolveFazAReferences"/> and sharing its <paramref name="owners"/>:
    /// dialog contents then row actions are owned by id, collection bindings resolve to grids and blocks, and grid-iterating
    /// queries and save sequences are checked.
    /// </summary>
    private static bool ResolveFazBReferences(Context context, Dictionary<string, string> owners, out string? error)
    {
        error = null;
        foreach (var dialogId in context.PendingDialogRefs)
            if (!context.ComponentTypesById.TryGetValue(dialogId, out var type) || type != "dialog")
                return Fail($"Açılacak pencere sayfada yok: {dialogId}", out error);
        foreach (var (dialogId, ids) in context.PendingDialogContains)
            foreach (var ownedId in ids)
            {
                if (!context.ComponentTypesById.TryGetValue(ownedId, out var type)) return Fail($"Pencerenin bileşeni sayfada yok: {ownedId}", out error);
                if (!context.TopLevelIds.Contains(ownedId)) return Fail($"Pencereler yalnız üst düzey bileşenleri içerebilir: {ownedId}", out error);
                if (type is "dialog" or "actionBar") return Fail($"Pencere pencere veya İşlem Çubuğu içeremez: {ownedId}", out error);
                if (!owners.TryAdd(ownedId, dialogId)) return Fail($"'{ownedId}' birden fazla sekmede veya yerleşimde kullanılamaz.", out error);
            }
        foreach (var (dialogId, inputIds) in context.PendingDialogAssignments)
            foreach (var inputId in inputIds)
                if (!context.InputIds.Contains(inputId))
                    return Fail($"'{dialogId}' bileşeninin 'assignOnSave' listesindeki giriş sayfada yok: {inputId}", out error);
        var menuButtons = context.PendingActionRefs.Where(x => x.Property == "moreButtons").Select(x => x.ComponentId).ToHashSet(StringComparer.Ordinal);
        foreach (var (tableId, ids) in context.PendingRowActions)
            foreach (var buttonId in ids)
            {
                if (!context.ButtonActionTypes.TryGetValue(buttonId, out var actionType) || actionType is not ("query" or "sequence" or "openDialog" or "link" or "erpPage" or "page" or "setInput"))
                    return Fail("'rowActions' 1–6 adet sorgu, kayıt dizisi, pencere, bağlantı, ERP ekranı veya sayfa düğmesi içermelidir.", out error);
                if (menuButtons.Contains(buttonId)) return Fail($"Satır işlemi düğmesi İşlem Çubuğu menüsünde kullanılamaz: {buttonId}", out error);
                if (!owners.TryAdd(buttonId, tableId)) return Fail($"'{buttonId}' birden fazla sekmede veya yerleşimde kullanılamaz.", out error);
            }
        // The open action may also be one of the same table's row actions; any other owner is refused.
        foreach (var (tableId, buttonId) in context.PendingRowOpenActions)
        {
            if (!context.ButtonActionTypes.TryGetValue(buttonId, out var actionType) || actionType is not ("setInput" or "link" or "erpPage" or "page" or "openDialog" or "query"))
                return Fail($"'rowOpenAction' sayfadaki bir değer atama, bağlantı, ERP ekranı, sayfa, pencere veya sorgu düğmesi olmalıdır: {buttonId}", out error);
            if (menuButtons.Contains(buttonId)) return Fail($"Satır açma düğmesi İşlem Çubuğu menüsünde kullanılamaz: {buttonId}", out error);
            if (!owners.TryAdd(buttonId, tableId) && owners[buttonId] != tableId)
                return Fail($"'{buttonId}' birden fazla sekmede veya yerleşimde kullanılamaz.", out error);
        }
        foreach (var (tableId, inputId) in context.PendingDetailToggles)
        {
            if (!context.InputTypesById.TryGetValue(inputId, out var toggleType) || toggleType != "checkbox")
                return Fail($"'detailToggleInput' sayfadaki bir onay kutusu girişi olmalıdır: {inputId}", out error);
            if (!owners.TryAdd(inputId, tableId))
                return Fail($"'{inputId}' birden fazla sekmede veya yerleşimde kullanılamaz.", out error);
        }
        foreach (var (headerId, ids) in context.PendingHeaderButtons)
            foreach (var buttonId in ids)
            {
                if (!context.ButtonActionTypes.TryGetValue(buttonId, out var actionType) || actionType is not ("query" or "sequence" or "openDialog" or "link" or "erpPage" or "page" or "setInput"))
                    return Fail($"Kayıt özetinin 'buttons' listesi eylemli (sorgu, kayıt dizisi, pencere, bağlantı, ERP ekranı, sayfa veya değer atama) düğmeler içermelidir: {buttonId}", out error);
                if (menuButtons.Contains(buttonId)) return Fail($"Kayıt özeti düğmesi İşlem Çubuğu menüsünde kullanılamaz: {buttonId}", out error);
                if (!owners.TryAdd(buttonId, headerId)) return Fail($"'{buttonId}' birden fazla sekmede veya yerleşimde kullanılamaz.", out error);
            }
        foreach (var (buttonId, inputId) in context.PendingAssignments)
            if (!context.InputIds.Contains(inputId))
                return Fail($"'{buttonId}' düğmesinin 'assignments' listesindeki giriş sayfada yok: {inputId}", out error);
        foreach (var (inputId, target) in context.PendingFills)
            if (!context.InputIds.Contains(target))
                return Fail($"'{inputId}' girişinin 'fillsInput' değeri sayfadaki başka bir giriş olmalıdır: {target}", out error);
        foreach (var (inputId, target) in context.PendingClears)
        {
            var dot = target.IndexOf('.');
            if (dot < 0)
            {
                if (target == inputId || !context.InputIds.Contains(target))
                    return Fail($"'{inputId}' girişinin 'clearsOnChange' öğesi sayfadaki başka bir giriş olmalıdır: {target}", out error);
                continue;
            }
            if (!context.GridModesByName.TryGetValue(target[..dot], out var grid) || !grid.Columns.Contains(target[(dot + 1)..], StringComparer.Ordinal))
                return Fail($"'{inputId}' girişinin 'clearsOnChange' öğesi bir düzenlenebilir tablonun sütunu olmalıdır: {target}", out error);
        }
        return ResolveCollectionBindings(context, out error) && ResolveGridIteration(context, out error) && ResolveGridRowBindings(context, out error)
            && ResolveSequences(context, out error) && ResolvePreviewReferences(context, out error);
    }

    /// <summary>
    /// Önizleme bağlantıları: <c>runOn</c> dizisindeki adlar sayfadaki giriş ya da düzenlenebilir tablodur; bir
    /// <c>calc:sorgu:alan</c> sütununun sorgusu, <c>rowKey</c> öğeli list parametresini bu tablonun <c>satirlar</c>'ına bağlayan
    /// bir işlem okuma sorgusudur ve sonucunun satırları <c>rowKey</c> ile <c>alan</c>'ı taşır (satırlar anahtarla eşleşir).
    /// </summary>
    private static bool ResolvePreviewReferences(Context context, out string? error)
    {
        error = null;
        foreach (var (queryName, names) in context.PendingRunOn)
            foreach (var componentName in names)
                if (!context.ComponentIdsByName.TryGetValue(componentName, out var componentId)
                    || context.ComponentTypesById.GetValueOrDefault(componentId) is not ("input" or "editableGrid"))
                    return Fail($"'{queryName}' sorgusu: runOn dizisindeki '{componentName}' sayfadaki bir giriş ya da düzenlenebilir tablo adı olmalıdır.", out error);
        foreach (var (gridName, column, calc) in context.PendingCalcColumns)
        {
            var prefix = $"'{gridName}' tablosunun '{column}' hesaplanan sütunu";
            if (!context.QueryById.TryGetValue(calc.QueryId, out var query) || query.Kind != "read" || context.ComponentOperation(query) is not { } operationName
                || !context.Lookup(operationName, out var operation))
                return Fail($"{prefix}: '{calc.QueryId}' sayfadaki bir ERP işlemi okuma sorgusu olmalıdır.", out error);
            var bindsRows = query.Parameters.Any(parameter => parameter.Type == "list"
                && TenantCustomPageQueries.TryParseBinding(parameter.Binding, out var path) && path == gridName + ".satirlar"
                && operation.Parameters.FirstOrDefault(x => x.Name == parameter.Name)?.Items?.Any(x => x.Code == "rowKey") == true);
            if (!bindsRows)
                return Fail($"{prefix}: '{calc.QueryId}' sorgusu rowKey alanlı bir list parametresini {{{{{gridName}.satirlar}}}} ile bağlamalıdır.", out error);
            var columns = operation.Result.Columns.Select(x => x.Code).ToHashSet(StringComparer.Ordinal);
            if (operation.Result.Shape != "list" || !columns.Contains("rowKey") || !columns.Contains(calc.Field))
                return Fail($"{prefix}: '{calc.QueryId}' sorgusunun satırlarında rowKey ve '{calc.Field}' sütunları olmalıdır.", out error);
        }
        return true;
    }

    /// <summary>
    /// A read query parameter bound to <c>{{grid.satir.column}}</c> is row-scoped (run once per distinct value of that grid
    /// cell, for the picker column options); <c>{{grid.arama}}</c> is the search text of the grid's focused picker cell. Both
    /// only feed read queries, and the column must be one of the grid's.
    /// </summary>
    private static bool ResolveGridRowBindings(Context context, out string? error)
    {
        error = null;
        foreach (var query in context.QueryById.Values)
            foreach (var parameter in query.Parameters)
            {
                if (!TenantCustomPageQueries.TryParseBinding(parameter.Binding, out var path)) continue;
                var segments = path.Split('.', 3);
                if (segments.Length < 2 || !context.GridModesByName.TryGetValue(segments[0], out var grid)
                    || segments[1] is not ("satir" or "arama")) continue;
                if (segments[1] == "arama" ? segments.Length != 2 : segments.Length != 3 || !grid.Columns.Contains(segments[2], StringComparer.Ordinal))
                    return Fail($"'{query.Name}' sorgusundaki '{parameter.Name}' parametresi '{grid.Name}' tablosunda olmayan bir alana bağlı: {path}", out error);
                if (query.Kind != "read")
                    return Fail($"'{query.Name}' sorgusundaki '{parameter.Name}' parametresi ızgara satırına bağlı; yalnız okuma sorgusunda kullanılabilir.", out error);
            }
        return true;
    }

    private static bool ResolveCollectionBindings(Context context, out string? error)
    {
        error = null;
        foreach (var (queryName, parameterName, kind, root, path) in context.PendingCollectionBindings)
        {
            if (path.EndsWith(".seciliSatirler", StringComparison.Ordinal))
            {
                if (kind != "list" || !context.SelectableTablesByName.TryGetValue(root, out var sentFields))
                    return Fail($"'{queryName}' sorgusundaki '{parameterName}' parametresi satır seçimli (selectableRows, selectionFields) bir tabloya bağlanmalıdır.", out error);
                var selectedQuery = context.QueryById.Values.First(x => x.Name == queryName);
                var selectedItems = context.ComponentOperation(selectedQuery) is { } selectedOperationName && context.Lookup(selectedOperationName, out var selectedOperation)
                    ? selectedOperation.Parameters.FirstOrDefault(x => x.Name == parameterName)?.Items ?? [] : [];
                foreach (var field in sentFields)
                    if (!selectedItems.Any(x => x.Code == field))
                        return Fail($"'{root}' tablosunun seçimle gönderdiği '{field}' alanı '{parameterName}' parametresinin alanlarında yok.", out error);
                foreach (var required in selectedItems.Where(x => x.Required))
                    if (!sentFields.Contains(required.Code))
                        return Fail($"'{parameterName}' parametresinin zorunlu '{required.Code}' alanı '{root}' tablosunun seçiminde gönderilmiyor.", out error);
                continue;
            }
            if (kind == "map")
            {
                if (!context.CustomFieldBlocks.TryGetValue(root, out var valuesQueryId))
                    return Fail($"'{queryName}' sorgusundaki '{parameterName}' parametresi bir özel alanlar bloğuna bağlanmalıdır.", out error);
                // The body map is the operation's whole value set: the block must show the very source read it is merged over,
                // otherwise untouched codes would be sent as "" and wipe the stored values. That read is a source read, so a
                // catalog reference never satisfies it (its own Operation is null).
                var mapQuery = context.QueryById.Values.First(x => x.Name == queryName);
                if (context.ComponentOperation(mapQuery) is { } mapOperationName && context.Lookup(mapOperationName, out var mapOperation)
                    && mapOperation.BodyMap is { } bodyMap && string.Equals(bodyMap.Property, parameterName, StringComparison.Ordinal)
                    && (valuesQueryId is null || !context.QueryById.TryGetValue(valuesQueryId, out var valuesRead)
                        || !string.Equals(valuesRead.Operation, bodyMap.SourceOperation, StringComparison.Ordinal)))
                    return Fail($"'{queryName}' sorgusundaki '{parameterName}' parametresi: '{root}' bloğunun 'valuesQuery' sorgusu '{bodyMap.SourceOperation}' okuma sorgusu olmalıdır; aksi halde kayıtlı özel alan değerleri silinebilir.", out error);
                continue;
            }
            if (!context.GridModesByName.TryGetValue(root, out var grid) || grid.Mode is not ("list" or "matrix"))
                return Fail($"'{queryName}' sorgusundaki '{parameterName}' parametresi listeli veya varyant kipinde bir düzenlenebilir tabloya bağlanmalıdır.", out error);
            var query = context.QueryById.Values.First(x => x.Name == queryName);
            var items = context.ComponentOperation(query) is { } operationName && context.Lookup(operationName, out var operation)
                ? operation.Parameters.FirstOrDefault(x => x.Name == parameterName)?.Items ?? [] : [];
            if (grid.Mode == "matrix")
            {
                if (new[] { "code", "name", "attributes" }.Any(code => !items.Any(x => x.Code == code)))
                    return Fail($"'{queryName}' sorgusundaki '{parameterName}' parametresinin alanları varyant tablosu için code, name ve attributes içermelidir.", out error);
                continue;
            }
            // Computed (calc) columns are shown from a preview and never sent.
            foreach (var code in grid.Columns.Where(x => !grid.CalcColumns.Contains(x)))
            {
                var item = items.FirstOrDefault(x => x.Code == GridColumnSpec.RootOf(code));
                // A formula or read-only column without a matching item is display-only: the runtime leaves it out of the row.
                if (item is null && (grid.Formulas.Contains(code) || grid.ReadOnly.Contains(code))) continue;
                // A dotted column writes into a map item; a plain column into a scalar item.
                if (item is null || code.Contains('.') != (item.DataType == "map"))
                    return Fail($"'{grid.Name}' tablosunun '{code}' sütunu '{parameterName}' parametresinin alanlarında yok.", out error);
            }
        }
        return true;
    }

    /// <summary>
    /// A parameter bound to <c>{{grid.eklenenSatir.x}}</c> / <c>{{grid.silinenSatir.x}}</c> makes its query run once per staged row
    /// of a stage grid. Such a query iterates one (grid, list) pair and runs only as a save-sequence step.
    /// </summary>
    private static bool ResolveGridIteration(Context context, out string? error)
    {
        error = null;
        foreach (var query in context.QueryById.Values)
        {
            var pairs = new HashSet<(string, string)>();
            foreach (var parameter in query.Parameters)
            {
                Match match;
                try { match = TenantCustomPageQueries.TryParseBinding(parameter.Binding, out var path) ? IterationBindingPath.Match(path) : Match.Empty; }
                catch (RegexMatchTimeoutException) { match = Match.Empty; }
                if (!match.Success) continue;
                var (root, list, column) = (match.Groups[1].Value, match.Groups[2].Value, match.Groups[3].Value);
                if (!context.GridModesByName.TryGetValue(root, out var grid) || grid.Mode != "stage")
                    return Fail($"'{query.Name}' sorgusundaki '{parameter.Name}' parametresi stage kipinde bir düzenlenebilir tabloya bağlanmalıdır.", out error);
                pairs.Add((root, list));
                if (pairs.Count > 1) return Fail($"'{query.Name}' adımı en fazla bir ızgara listesini dolaşabilir.", out error);
                // Removed rows are source rows: any source column (unchecked for SQL sources); added rows carry the grid columns.
                var known = grid.Columns.Contains(column, StringComparer.Ordinal)
                    || list == "silinenSatir" && (OperationColumns(grid.SourceQuery!, context) is not { } sourceColumns || sourceColumns.Contains(column, StringComparer.Ordinal));
                if (!known)
                    return Fail($"'{query.Name}' sorgusundaki '{parameter.Name}' parametresi '{grid.Name}' tablosunda olmayan bir sütuna bağlı: {column}", out error);
            }
            if (pairs.Count > 0 && context.DirectWriteQueries.Contains(query.Id))
                return Fail($"'{query.Name}' sorgusu ızgara satırlarına bağlı; yalnız kayıt dizisinde kullanılabilir.", out error);
        }
        return true;
    }

    /// <summary>
    /// A second step that starts from the source record would send the pre-sequence rowVersion and fail with a conflict.
    /// </summary>
    private static bool ResolveSequences(Context context, out string? error)
    {
        error = null;
        foreach (var (_, steps) in context.PendingSequences)
        {
            var sourceBacked = steps.Count(step => context.QueryById.TryGetValue(step, out var query) && context.ComponentOperation(query) is { } operationName
                && context.Lookup(operationName, out var operation) && operation.SourceOperation is not null);
            if (sourceBacked > 1) return Fail("Bir kayıt dizisinde kaynak kayıttan başlayan en fazla bir adım olabilir.", out error);
        }
        return true;
    }

    /// <summary>A bindable v2 string: every <c>{{…}}</c> must be a valid path and the remaining text must be safe.</summary>
    private static bool SafeBindableText(string text)
    {
        if (text.Length > 2000) return false;
        var remainder = TenantCustomPageQueries.EmbeddedBinding().Replace(text, " ");
        return !ContainsExecutableText(remainder);
    }

    private static bool SafeValue(JsonElement element, int depth)
    {
        if (depth > 2) return false;
        return element.ValueKind switch
        {
            JsonValueKind.String => (element.GetString()?.Length ?? 0) <= 2000 && !ContainsExecutableText(element.GetString()!),
            JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False or JsonValueKind.Null => true,
            JsonValueKind.Array => element.GetArrayLength() <= 40 && element.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && SafeValue(x, depth + 1)),
            _ => false
        };
    }
    /// <summary>Props holding condition text (or, for sequenceWhen, "query=condition" items); validated by the condition parser.</summary>
    private static readonly HashSet<string> ConditionTextProps = new(StringComparer.Ordinal)
    { "visibleWhen", "disabledWhen", "requiredWhen", "defaultWhen", "widthWhen", "sequenceWhen", "countWhen", "activeWhen", "optionsWhen", "defaultOptionWhen", "columnOptionsWhen", "lockColumnsWhen", "tabVisibleWhen", "badgeVisibleWhen" };

    /// <summary>
    /// <see cref="SafeValue"/> for condition text: the ordering operators (&lt;, &lt;=, &gt;, &gt;=) are allowed outside quoted
    /// literals; inside a quoted literal &lt; and &gt; stay rejected, as do the other executable markers everywhere.
    /// </summary>
    private static bool SafeConditionValue(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.String => SafeConditionText(element.GetString()!),
        JsonValueKind.Array => element.GetArrayLength() <= 40 && element.EnumerateArray().All(x => x.ValueKind == JsonValueKind.String && SafeConditionText(x.GetString()!)),
        JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False or JsonValueKind.Null => true,
        _ => false
    };

    private static bool SafeConditionText(string text)
    {
        if (text.Length > 2000) return false;
        var outside = new StringBuilder(text.Length);
        char? quote = null;
        foreach (var c in text)
        {
            if (quote is null && c is '\'' or '"') quote = c;
            else if (quote == c) quote = null;
            else if (quote is null && c is '<' or '>') continue;
            outside.Append(c);
        }
        return !ContainsExecutableText(outside.ToString());
    }

    private static bool ContainsExecutableText(string text) => text.Contains("<", StringComparison.Ordinal) || text.Contains(">", StringComparison.Ordinal)
        || text.Contains("javascript:", StringComparison.OrdinalIgnoreCase) || text.Contains("data:", StringComparison.OrdinalIgnoreCase)
        || text.Contains("{{", StringComparison.Ordinal) || text.Contains("}}", StringComparison.Ordinal);
    internal const string CatalogComponentCodeError = "Katalogdan seçilen bileşende kod (css, javascript) yazılmaz.";
    internal const int MaxComponentSettingValues = 10;

    /// <summary>
    /// Format rules for a catalog component reference (v2 <c>code</c> component only): <c>catalogComponent</c> is a catalog
    /// component code, <c>componentSettings</c> an object of at most 10 setting names to text / number / bool values, and the
    /// component carries no inline <c>css</c> / <c>javascript</c>. Whether the component exists in the active catalog and the
    /// settings fit it is checked on save only (TenantCustomPageEndpoints), so that publish and catalog activation never
    /// fail because a component was removed (the runtime then shows "Bu bileşen katalogda yok.").
    /// </summary>
    private static bool ValidateCatalogComponentProps(JsonElement props, string typeText, out string? error)
    {
        error = null;
        if (typeText != "code") { error = "Katalog bileşeni yalnız kod bileşeninde seçilebilir."; return false; }
        if (!props.TryGetProperty("catalogComponent", out var code))
        { error = "'componentSettings' yalnız katalogdan seçilen bileşenle kullanılabilir."; return false; }
        if (code.ValueKind != JsonValueKind.String || !TenantCatalogSchema.ComponentCodePattern.IsMatch(code.GetString()!))
        { error = TenantCatalogSchema.ComponentCodeError; return false; }
        if (props.TryGetProperty("css", out _) || props.TryGetProperty("javascript", out _)) { error = CatalogComponentCodeError; return false; }
        if (!props.TryGetProperty("componentSettings", out var settings)) return true;
        if (settings.ValueKind != JsonValueKind.Object || settings.EnumerateObject().Count() > MaxComponentSettingValues)
        { error = $"'componentSettings' en fazla {MaxComponentSettingValues} ayarlık ad-değer nesnesi olmalıdır."; return false; }
        foreach (var setting in settings.EnumerateObject())
        {
            if (!TenantCatalogSchema.SettingNamePattern.IsMatch(setting.Name)) { error = $"Bileşen ayarı '{setting.Name}' bileşende tanımlı değil."; return false; }
            var fits = setting.Value.ValueKind switch
            {
                JsonValueKind.String => setting.Value.GetString()!.Length <= TenantCatalogSchema.MaxSettingTextLength,
                JsonValueKind.Number => setting.Value.TryGetDouble(out var number) && double.IsFinite(number),
                JsonValueKind.True or JsonValueKind.False => true,
                _ => false,
            };
            if (!fits) { error = $"Bileşen ayarı '{setting.Name}' için değer türü uygun değil."; return false; }
        }
        return true;
    }

    internal static bool HasExternalCss(string css) => css.Contains("@import", StringComparison.OrdinalIgnoreCase)
        || css.Contains("url(", StringComparison.OrdinalIgnoreCase) || css.Contains("expression(", StringComparison.OrdinalIgnoreCase);
    private static bool IsHexColor(string? value) => value is { Length: 7 } && value[0] == '#' && value[1..].All(Uri.IsHexDigit);
    internal static bool OnlyKeys(JsonElement element, HashSet<string> allowed) => element.EnumerateObject().All(p => allowed.Contains(p.Name));
    private static string? StringOf(JsonElement element, string property) =>
        element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
