import { adaptReceiptList, canonicalReceiptCopy, receiptDocumentRoute, receiptListFilter, receiptListOperation, receiptSupplierOperation, ReceiptDateFilter, ReceiptSupplierFilter } from "./system-pages/purchaseReceiptFilters";
import { adaptQuoteWaitingFilter, quoteWaitingChoices, quoteWaitingControl, quoteWaitingOperation, quoteWaitingParameter, QuoteWaitingSelect, supportsQuoteWaitingFilter } from "./system-pages/salesQuoteWaitingFilter";
import { ForeignTradeCounterpartyFilter } from "./foreign-trade/components/ForeignTradeCounterpartyFilter";
import { EMPLOYEE_LEAVE_DRAFT, EMPLOYEE_LEAVE_PAGE, readProfileEmployee, type ProfileEmployee } from "./human-resources/employeeProfile";
import { CommerceDetailGridContext } from "./document-detail/CommerceDetailGridContext";
import { documentLineWidth } from "./document-detail/documentLineWidths";
import { CustomerRecordOverview } from "./customers/components/CustomerRecordOverview";
import { CustomerBankEditor, useCustomerBankAccounts, type CustomerBankAccess } from "./customers/components/CustomerBankAccounts";
import { ListSearchShortcutHint, LIST_SEARCH_SHORTCUT } from "./list-page/ListSearchShortcut";
import { NativeSelectEmptyOption } from "./design/NativeSelectEmptyOption";
import { WorkspacePageLoading } from "./shell/WorkspacePageLoading";
import type { InlineDefinitionGrid } from "./custom-page/useInlineDefinitionGrid";
import { BooleanCell } from "./list-page/BooleanCell";
import { SalesRequestCustomerFilterField, adaptSalesRequestCustomerFilter, salesRequestCustomerFilter } from "./system-pages/salesRequestCustomerFilter";
import { StockMovementStockFilter, movementStockFilter, movementStockOption } from "./system-pages/StockMovementStockFilter";
import { AssignmentField, useAssignmentFilterOptions } from "./system-pages/AssetAssignmentFilters";
import "./system-pages/depreciation-run-workspace.css";
import "./system-pages/workplace-calendar-create.css";
import { purchaseFormOf, purchaseFormForDialog, openPurchaseForm, setPurchaseFormDirty, type PurchaseForm } from "./request-create/purchaseFormNavigation";
import "./request-create/purchase-request-record.css";
import { openRequestCreate, openSalesRequestRecord, openPurchaseRequestRecord, PURCHASE_REQUEST_VIEW_PAGE, standardRequestCreateKind } from "./request-create/requestCreateNavigation";
import { SalesRequestExactSearch } from "./sales-customer-requests/SalesRequestExactSearch";
import { SalesRequestRecordFacts, type FactsQuery } from "./sales-customer-requests/components/SalesRequestRecordFacts";
import { ManufacturingCostRecordFacts } from "./manufacturing-cost-variance/components/ManufacturingCostRecordFacts";
import { createElement, Fragment, useCallback, useContext, useId, type ComponentProps, type CSSProperties, type FormEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DateInput } from "./custom-page/DateInput";
import { CustomerLedgerEmptyList, CustomerLedgerEmptyState, CustomerLedgerPicker, customerLedgerPresentation } from "./system-pages/customerLedgerPresentation";
import { CustomerParentCompanyPicker } from "./system-pages/customerCardFields";
import { STOCK_LEDGER_CHART, StockLedgerAccountField, isStockLedgerCode } from "./system-pages/StockLedgerAccountField";
import { ServiceUnitTariffs, serviceUnitTariffsEnabled } from "./system-pages/ServiceUnitTariffs";
import { readPageTemplate, type PageTemplate } from "./page-templates/pageTemplate";
import { DocumentTemplate } from "./page-templates/DocumentTemplate";
import { COUNTER_PURCHASE_SOURCE_PARAM } from "./page-templates/counterPurchaseDraft";
import { assertManufacturingSalesDraft, manufacturingSalesDraftId, PRODUCTION_CREATE_OPERATION, type ProductionDraft } from "./manufacturing/manufacturingSalesDraft";
import { ManufacturingRecipeDocument } from "./page-templates/ManufacturingRecipeDocument";
import { JournalVoucherTemplate } from "./page-templates/JournalVoucherTemplate";
import { BELGE_PARTS, layoutDocumentTemplate } from "./page-templates/documentTemplateModel";
import { commandsBarOf, compatibleDeliveryListOverride, deliveryFilterChips, hasListSlot, layoutListTemplate } from "./page-templates/listTemplateModel";
import { WorkspaceFilterSelect } from "./custom-page/WorkspaceFilterSelect";
import { ListTemplate } from "./page-templates/ListTemplate";
import { RecordDetailPanel } from "./list-page/RecordDetailPanel";
import { ActionButton as PageShellActionButton, type ShellAction, type ShellCommandsProps } from "./page-templates/PageShell";
import { shellCommandActions, templateBarProps } from "./page-templates/templateCommands";
import { hasRecordSlot, layoutRecordTemplate, recordKeyParam } from "./page-templates/recordTemplateModel";
import { commerceDocumentDialogOpen, useCommerceDocumentWidgetsHidden, useCustomerOverviewWidgetsHidden, WorkspaceCustomPageWidgets } from "./shell/workspaceWidgets";
import { RecordLines, RecordSection, RecordTemplate } from "./page-templates/RecordTemplate";
import { hasFreeSlot, layoutFreeTemplate } from "./page-templates/freeTemplateModel";
import { FreeSection, FreeTemplate } from "./page-templates/FreeTemplate";
import { DepreciationReportExcel, ReportTemplate } from "./page-templates/ReportTemplate";
import { DepreciationBookControl, DepreciationCategoryControl, DepreciationMonthControl, reportMonth } from "./page-templates/DepreciationReportInputs";
import { depreciationRunReasonLabel, depreciationRunReasonLabels } from "./system-pages/depreciationRunReasons";
import { inlineReportOf } from "./page-templates/inlineReportModel";
import { orderDialogParts, orderGroupChildren } from "./page-templates/templateSkeleton";
import { AlertCircle, AlertTriangle, Archive, Ban, CheckCircle2, ClipboardList, Download, Eye, FileText, Filter, Hash, Info, LayoutTemplate, ListOrdered, MapPin, Maximize2, PanelRight, Play, Plus, ReceiptText, RefreshCw, Search, ShieldAlert, ShieldCheck, ShoppingCart, SquarePen, Tag, Trash2, Truck, Wallet, type LucideIcon } from "lucide-react";
import { api } from "./erpApi";
import { CommercePrintByIdButton } from "./commerce-print/CommercePrintButton";
import { BulkWarehouseLocationAction, type BulkWarehouseLocation } from "./inventory/BulkWarehouseLocationAction";
import type { PrintKind } from "./commerce-print/commercePrint";
import { sessionPreferenceOwner } from "./authApi";
import TenantReportWidget from "./TenantReportWidget";
import { MetricCard } from "./custom-page/MetricCard";
import { metricCompare } from "./custom-page/metricCompare";
import { DismissibleBox } from "./custom-page/DismissibleBox";
import { countRowsWhen, countText } from "./custom-page/countWhen";
import { openParamRow, openParamTargets, sameOpenRequest } from "./custom-page/openParam";
import TenantWorkflowAction, { runWorkflowStart } from "./TenantWorkflowAction";
import { setWorkspacePageTitle } from "./workspacePageTitles";
import { bindingPath, bindingsAllEmpty, displayText, interpolate, interpolateWith, joinTextParts, pageDateScope, resolvePath, type PageScope } from "./custom-page/pageBindings";
import { readPageQueries, resolveQueryParameters, usePageQueries, type PageQueryDefinition, type QueryState, type WriteResult } from "./custom-page/usePageQueries";
import { collectTexts, COUNTS_ROOT, referencedCountCodes, usePageCounts } from "./custom-page/usePageCounts";
import { columnTotal, formatCell, trendPoints, isRightAligned, parseColumnFormats, parseToneMap, toneFor, type ColumnFormat, type Tone } from "./custom-page/cellFormat";
import { chipText, ContextPanel, facetCount, FacetPanel, FilterChips, FormCard, type FacetGroup } from "./custom-page/LayoutComponents";
import { dialogOwnedIds, headerButtonIds, idList, ownedInputIds, parseFieldList, parseTabs, rowActionIds, tableDetailToggleIds, tableSearchInputIds, tabOwnedIds } from "./custom-page/layoutRefs";
import { activeStepIndex, stepLabels, StepsIndicator } from "./custom-page/StepsIndicator";
import { RecordHeader, recordHeaderFields, templateText } from "./custom-page/RecordHeader";
import { assignmentsValid, resolveAssignments } from "./custom-page/setInputAction";
import { toIsoDateTime, toLocalInputText } from "./custom-page/dateTimeInput";
import { EmployeeFilterPicker } from "./system-pages/EmployeeFilterPicker";
import { LookupInput, lookupCandidates, lookupOptions, lookupOptionsWithValue, staticLookupOptions, type LookupOption } from "./custom-page/LookupInput";
import SearchableRecordPicker from "./SearchableRecordPicker";
import { PagedTableFooter } from "./custom-page/PagedTableFooter";
import { blockedInPreview, PREVIEW_ERP_WRITE_BLOCKED, PREVIEW_WRITE_WARNING, runWriteAction } from "./custom-page/writeAction";
import { conditionHolds } from "./custom-page/conditions";
import { applyTyping, boundInputNames, inputRules, maskedCaret, maskText, validateInputValue, VALIDATION_BLOCKED } from "./custom-page/inputValidation";
import { boundTab, PageTabs } from "./custom-page/PageTabs";
import type { BridgeHost } from "./custom-page/codeBridge";
import { CodeFrame } from "./custom-page/CodeFrame";
import { createPageEvents, type PageEvents } from "./custom-page/pageEvents";
import { mapOperationResult, missingRequiredValue, type ErpOperation } from "./custom-page/erpOperations";
import { CREATED_REOPEN, RECORD_UNSAVED_SUBTITLE, SOURCE_FAILED, SOURCE_LOADING } from "./custom-page/recordMessages";
import { useErpOperations } from "./custom-page/useErpOperations";
import { actionBarOf, barCommandHidden, barCommandPlan, buildPageCommands, commandWhenOf, exportRows, movedButtonIds, optionalListExportColumns, parseBarLook, SAVE_AND_NEW_COMMAND_ID, VIEW_MODE_PARAM, VIEW_MODE_REASON, VIEW_MODE_VALUE, type BarCommandId, type BarPageNavigation } from "./custom-page/pageActions";
import { openDialogs, useWindowKeyDown } from "./record-form/recordFormKeys";
import { usePageCommands, useViewPageCommands, ViewActiveContext } from "./commands/CommandProvider";
import type { StandardCommandId } from "./commands/types";
import { startPageWorkflow } from "./custom-page/workflowStart";
import { downloadCsv, downloadXlsx } from "./general-ledger/ledgerReportUtils";
import { confirmDialog, promptDialog } from "./confirmDialog";
import { confirmStartNew } from "./commands/PageCommandsSlot";
import { EditableGrid, type GridPicker } from "./custom-page/EditableGrid";
import { WeeklySchedule } from "./custom-page/WeeklySchedule";
import { DateOverrides } from "./custom-page/DateOverrides";
import { gridColumnTotals, parseGridTotals } from "./custom-page/gridTotals";
import { CALC_EMPTY, calcText, previewRows, previewScopeState, usePreviewQueries, withRowKeys, type PreviewPlan } from "./custom-page/previewQueries";
import { DataTableGrid, gridToolsOf, NO_GRID_TOOLS, type BulkGridSelection } from "./custom-page/DataTableGrid";
import { ReportGridSummary } from "./list-page/ReportGridSummary";
import { CLIENT_PAGE_SIZES, DEFAULT_CLIENT_PAGE_SIZE } from "./page-templates/listResponsive";
import { StockListThumbnail } from "./inventory/components/StockListThumbnail";
import { RecordInfoState } from "./custom-page/RecordInfoState";
import { CustomFieldsBlock } from "./custom-page/CustomFieldsBlock";
import { StockCardImageTab } from "./inventory/components/StockCardImages";
import { emptyGridState, fixedRowValues, gridReducer, gridScope, iterationRows, parseColumnEntries, parseGridColumns, sentDrafts, validateGrid, wireRow, MATRIX_MAX_ROWS,
  type GridAction, type GridColumn, type GridDraft, type GridMode, type GridState } from "./custom-page/gridState";
import { countedGridState, filledGridState, gridEngineReducer, lockedColumns, lookupFillCells, optionRowOf, parseGridEngine, withFormulaColumns, withoutLockedErrors,
  type GridEngine, type GridEngineAction } from "./custom-page/gridFill";
import { customFieldSpecs, customFieldValues, validateCustomFields, type CustomFieldSpec } from "./custom-page/customFields";
import { countVariantDrafts } from "./inventory/variantDrafts";
import { PageDialog, type ActionStatus } from "./custom-page/PageDialog";
import { depreciationParameterFields, matchesDepreciationParametersForm } from "./fixed-assets/depreciationParametersForm";
import "./fixed-assets/depreciation-parameters-modal.css";
import { SalesInvoiceDetailHeader, SalesInvoiceDetailLines } from "./sales/SalesInvoiceDetailPresentation";

import { PageImage } from "./custom-page/PageImage";
import { CompactList, compactCell } from "./custom-page/CompactList";
import { FilterBar } from "./custom-page/FilterBar";
import { SearchableSelect } from "./custom-page/SearchableSelect";
import { isSelectPrompt } from "./custom-page/SearchSelectControl";
import { applyFirstChoices, firstChoiceValue, applyClientFilters, filterChoices, filterScope, filterStorageKey, isEmptyFilterValue, loadFilterValues, parseFilterEntries, presetFromPageParams, resolveKind, saveFilterValues, EMPTY_FILTER_VALUES, type FilterBarValues, type FilterValue, type ResolvedFilter } from "./custom-page/filterBarModel";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { iterationOf, NOTHING_TO_SAVE, runSaveSequence, stepLabel, type SequenceList, type SequenceStep } from "./custom-page/saveSequence";
import { isNavigationType, runNavigation } from "./custom-page/navigationActions";
import { STOCK_CARD_ORIGIN_PARAM, persistedStockCardKind, stockCardKindFor, stockCardListFor, stockCardOrigin } from "./inventory/stockCardKind";
import { StockUnitConversionTools, type ConversionRow } from "./inventory/StockUnitConversionTools";
import { dropPageParam, OPEN_PAGE_EVENT, openerOf, openWorkspacePage, pageParamsOf, publishRecordsDeleted, recordIdOf, requestClosePage, setPageParams, usePageParams, type PageParams, type WorkspaceOpenRequest } from "./pageNavigation";
import { afterRecordDelete, afterRecordSave, RECORD_DELETED_NOTICE, RECORD_SAVED_NOTICE, type AfterSave } from "./page-templates/recordAfterSave";
import { deletedRecordIds } from "./custom-page/deletedRecords";
import { CanvasAnchorContext, CanvasDialogContext } from "./designer-canvas/anchorContext";
import { ANCHOR_ATTRIBUTE } from "./designer-canvas/canvasProtocol";
import "./tenant-custom-page.css";
import "./custom-page/form-fields.css";
import "./system-pages/system-pages.css";
import { InventoryCategoryTree, InventoryCategoryViews, useInventoryCategoryTreeState, type InventoryCategoryTreeState } from "./system-pages/InventoryCategoryTree";
import { isPaymentTermsList, paymentTermEditRow, paymentTermRowActionsMenu, restoreStandardPaymentTermRowActions } from "./system-pages/paymentTermsPresentation";
import "./custom-page/detail-panel.css";

/** Yazmanın kaynağı: `recordDelete` İşlem Çubuğu "Sil" komutudur (sayfanın gösterdiği kaydın silmesi). */
type WriteOptions = { recordDelete?: boolean; bindingScope?: PageScope };
type DynamicField = {
  code: string; label: string; dataType: "Text" | "Decimal" | "Date" | "Boolean" | "Choice";
  isRequired: boolean; maxLength?: number; options?: string[] | null; placeholder?: string | null;
  helpText?: string | null; isMultiline?: boolean; defaultValue?: string | null;
  visibleWhenFieldCode?: string | null; visibleWhenValue?: string | null;
  requiredWhenFieldCode?: string | null; requiredWhenValue?: string | null;
  minLength?: number; minValue?: number | null; maxValue?: number | null;
  minDate?: string | null; maxDate?: string | null;
};
type EmbeddedForm = { id: string; code: string; name: string; description?: string | null; version: number; fields: DynamicField[] };
const salesOrderFullPageList = Symbol("salesOrderFullPageList");
const salesOrderLegacyDeliveryParam = "legacyDelivery";
type ComponentDefinition = {
  id: string; type: string; name?: string; props?: Record<string, unknown>; children?: ComponentDefinition[];
  [movementGridLayout]?: true;
  [movementStockFilter]?: true;
  [customerLedgerPresentation]?: "picker" | "empty" | "document-links";
  [salesRequestCustomerFilter]?: true;
  [receiptListFilter]?: true;
  [receiptDocumentRoute]?: true;
  [salesOrderFullPageList]?: true;
  [quoteWaitingControl]?: true;
  [paymentTermRowActionsMenu]?: true;
};
function adaptSalesOrderList(components: ComponentDefinition[], queries: PageQueryDefinition[]): ComponentDefinition[] {
  const list = components.find((item) => item.id === "liste" && item.type === "dataTable");
  const view = components.find((item) => item.id === "acDugmesi" && item.type === "button");
  const edit = components.find((item) => item.id === "duzenleDugmesi" && item.type === "button");
  if (list?.props?.query !== "siparisler" || list.props.rowOpenAction !== "acDugmesi"
    || view?.props?.actionType !== "openDialog" || view.props.dialogId !== "siparisPenceresi"
    || edit?.props?.actionType !== "erpPage" || edit.props.pageKey !== "sales-order-document"
    || !queries.some((query) => query.id === "siparisler" && query.operation === "satis.siparis.listele")
    || !queries.some((query) => query.id === "siparis" && query.operation === "satis.siparis.getir")) return components;
  return components.map((item) => {
    if (item === list) return { ...item, [salesOrderFullPageList]: true as const,
      props: { ...list.props, rowActions: [...new Set(["acDugmesi", "duzenleDugmesi", ...idList(list.props?.rowActions)])] } };
    if (item.id === "irsaliyeOlusturDugmesi" && item.props?.pageKey === "sales-orders" && item.props.legacyScreen === true) {
      // This existing action hands the orderId to the legacy delivery flow, not the modern order viewer.
      return { ...item, props: { ...item.props, params: [...idList(item.props.params), salesOrderLegacyDeliveryParam + "=1"] } };
    }
    if (item !== view) return item;
    const { dialogId: _dialog, ...other } = view.props!;
    return { ...view, props: { ...other, text: "Görüntüle", actionType: "erpPage", pageKey: "sales-order-document",
      target: "newTab", params: ["id={{liste.seciliSatir.id}}", VIEW_MODE_PARAM + "=" + VIEW_MODE_VALUE] } };
  });
}

type PublishedPage = {
  id: string; code: string; name: string; description?: string | null; revision: number;
  definitionJson: string; forms: EmbeddedForm[];
  rights?: { view?: boolean; insert?: boolean; update?: boolean; delete?: boolean };
  source?: "standard" | "override";
};

const measureUnitInlineFields: InlineDefinitionGrid["fields"] = [
  { key: "code", label: "Kod", kind: "text", required: true, maxLength: 8, uppercase: true,
    readOnly: (row) => Number(row?.usageCount ?? 0) > 0 },
  { key: "name", label: "Birim adı", kind: "text", required: true, maxLength: 80 },
  { key: "eInvoiceCode", label: "e-Fatura kodu", kind: "text", maxLength: 8, uppercase: true },
  { key: "decimalPlaces", label: "Ondalık basamak", kind: "integer", required: true, min: 0, max: 6, initial: "0" },
];
const textValue = (value: unknown, fallback = "") =>
  typeof value === "string" || typeof value === "number" ? String(value) : fallback;

const BINDABLE_PROPS = ["text", "title", "description", "label", "value", "placeholder", "defaultValue", "disabledReason",
  "promptLabel", "fixedRowLabel", "matrixCode", "matrixName", "recordKey", "compareValue", "progressTotal"];
const CASH_STATEMENT_WIDTHS = {
  transactionDate: 102, sourceType: 123, description: 166, cashFlowCategory: 119,
  reference: 96, inflow: 94, outflow: 94, isReversed: 98, isReversal: 99,
};
const PURCHASE_QUOTE_PARTY_PARAM = "quoteSupplierId";
const PURCHASE_QUOTE_SCREEN = "sales-purchase-quotes";
const PURCHASE_DELIVERY_PARTY_PARAM = "deliverySupplierId";
const PURCHASE_DELIVERY_SCREEN = "sales-purchase-delivery-notes";
const customerPurchaseDocuments = [
  { id: "yeniSatinalmaTalebi", label: "Satınalma talebi", icon: ClipboardList, page: "purchase-request-create", param: "" },
  { id: "yeniSatinalmaTeklifi", label: "Satınalma teklifi", icon: FileText, page: "purchase-quote-create", param: PURCHASE_QUOTE_PARTY_PARAM },
  { id: "yeniSatinalmaSiparisi", label: "Satınalma siparişi", icon: ShoppingCart, page: "purchase-order-document", param: "createSupplierId" },
  { id: "yeniSatinalmaIrsaliyesi", label: "Satınalma irsaliyesi", icon: Truck, page: "purchase-delivery-create", param: PURCHASE_DELIVERY_PARTY_PARAM },
  { id: "yeniSatinalmaFaturasi", label: "Satınalma faturası", icon: ReceiptText, page: "purchase-invoice-document", param: "createSupplierId" },
] as const;
const customerSalesActions = [
  { id: "yeniSatisTalebi", label: "Satış talebi", icon: ClipboardList, page: "sales-customer-request-create" },
  { id: "yeniTeklif", label: "Satış teklifi", icon: FileText, page: "sales-quote-create" },
  { id: "yeniSiparis", label: "Satış siparişi", icon: ShoppingCart, page: "sales-order-document" },
  { id: "yeniIrsaliye", label: "Satış irsaliyesi", icon: Truck, page: "sales-delivery-create" },
  { id: "yeniFatura", label: "Satış faturası", icon: ReceiptText, page: "sales-invoice-document" },
] as const;
const customerMenuGroups = {
  record: { id: "record" },
  sales: { id: "sales", title: "Satış", icon: Tag, nested: true },
  purchase: { id: "purchase", title: "Satınalma", icon: ShoppingCart, nested: true },
  collections: { id: "collections", title: "Tahsilat", icon: Wallet, nested: true },
  payments: { id: "payments", title: "Ödeme", icon: Wallet, nested: true },
  danger: { id: "danger", danger: true },
};
const salesRequestMenuGroups = {
  record: { id: "request-record", title: "Talep" },
  quote: { id: "request-quote", title: "Teklif" },
  danger: { id: "request-danger", title: "İptal ve silme", danger: true },
  info: { id: "request-info", title: "Bilgi" },
};
const salesRequestMenuAppearance: Partial<Record<string, Pick<RowAction, "icon" | "menuGroup">>> = {
  acDugmesi: { icon: Eye, menuGroup: salesRequestMenuGroups.record },
  duzenleDugmesi: { icon: SquarePen, menuGroup: salesRequestMenuGroups.record },
  teklifDugmesi: { icon: FileText, menuGroup: salesRequestMenuGroups.quote },
  iptalDugmesi: { icon: Ban, menuGroup: salesRequestMenuGroups.danger },
  silDugmesi: { icon: Trash2, menuGroup: salesRequestMenuGroups.danger },
  "workspace-record-facts": { icon: Info, menuGroup: salesRequestMenuGroups.info },
};
const foreignTradeRowMenuGroups = {
  record: { id: "trade-record", title: "Dosya" },
  stages: { id: "trade-stage", title: "Aşama ve belgeler" },
  danger: { id: "trade-danger", title: "İptal ve silme" },
};
// Reuse only the existing canonical buttons; creation and bulk delete remain in the toolbar.
const foreignTradeRowMenu = [
  { id: "goruntuleDugmesi", icon: Eye, group: "record", access: "view" },
  { id: "acDugmesi", icon: SquarePen, group: "record", access: "edit" },
  { id: "planlaDugmesi", icon: ClipboardList, group: "stages", query: "planla" },
  { id: "sevkDugmesi", icon: Truck, group: "stages", query: "sevkEt" },
  { id: "gumrukDugmesi", icon: ShieldCheck, group: "stages", query: "gumrugeGecir" },
  { id: "varisDugmesi", icon: MapPin, group: "stages", query: "varisKaydet" },
  { id: "kapatDugmesi", icon: CheckCircle2, group: "stages", query: "kapat" },
  { id: "belgeBaglaDugmesi", icon: FileText, group: "stages", query: "bagla" },
  { id: "iptalDugmesi", icon: Ban, group: "danger", query: "iptalEt" },
  { id: "taslakSilDugmesi", icon: Trash2, group: "danger", access: "delete", query: "taslakSil" },
] as const;
const personnelRowMenuAppearance: Partial<Record<string, Pick<RowAction, "icon" | "menuGroup">>> = {
  goruntuleDugmesi: { icon: Eye, menuGroup: { id: "personnel-card", title: "Personel kartı" } },
  acDugmesi: { icon: SquarePen, menuGroup: { id: "personnel-card", title: "Personel kartı" } },
  "workspace-record-facts": { icon: Info, menuGroup: { id: "personnel-facts", title: "Bilgi" } },
};
const manufacturingOrderRowMenu = [
  { id: "emirAcDugmesi", query: "emir", dialog: "emirPenceresi", label: "Görüntüle", icon: Eye, menuGroup: { id: "production-order", title: "Üretim emri" } },
  { id: "rotaDugmesi", query: "operasyonlar", dialog: "rotaPenceresi", label: "Rota", icon: ListOrdered, menuGroup: { id: "production-order-details", title: "Ayrıntılar" } },
  { id: "bilesenDugmesi", query: "bilesenler", dialog: "bilesenPenceresi", label: "Bileşenler", icon: ClipboardList, menuGroup: { id: "production-order-details", title: "Ayrıntılar" } },
] as const;
const stockRowMenuAppearance: Partial<Record<string, Pick<RowAction, "icon" | "menuGroup">>> = {
  detayKartiAc: { icon: Eye, menuGroup: { id: "stock-record", title: "Stok kartı" } },
  "workspace-edit": { icon: SquarePen, menuGroup: { id: "stock-record", title: "Stok kartı" } },
  hareketGirDugmesi: { icon: Plus, menuGroup: { id: "stock-movements", title: "Stok hareketleri" } },
  hareketlerDugmesi: { icon: ListOrdered, menuGroup: { id: "stock-movements", title: "Stok hareketleri" } },
  devreDisiBirak: { icon: Ban, menuGroup: { id: "stock-status", title: "Durum" } },
  etkinlestir: { icon: CheckCircle2, menuGroup: { id: "stock-status", title: "Durum" } },
};
const isSalesParty = (type: unknown) => type === "Customer" || type === "Both" || type === "Dealer";
const isPurchaseParty = (type: unknown) => type === "Supplier" || type === "Both";
const isCashParty = (type: unknown) => isSalesParty(type) || isPurchaseParty(type);
const activePartyId = (party?: Record<string, unknown> | null) =>
  typeof party?.id === "string" && party.isActive !== false ? party.id : "";
/** Compatibility for published standards whose return button still refers to the old invoice list. */
function invoiceNavigationProps(component: ComponentDefinition, otherwise = component.props ?? {}): Record<string, unknown> {
  const props = component.props ?? {};
  return component.id === "iadeEkleDugmesi" && props.pageKey === "sales-invoices" && props.legacyScreen === true
    ? { ...props, target: "newTab", params: [...stringList(props.params), "initialAction=return", "tab=transactions"] }
    : otherwise;
}
function openCustomerAccountClosing(customerId?: string, from?: string) {
  const page = "customer-account-closing";
  const existing = pageParamsOf(page).customerId;
  openWorkspacePage({ page, params: customerId ? { customerId } : {}, replace: false, from,
    ...(!customerId ? { keepParams: true } : existing && existing !== customerId
      ? { keepParams: true, notice: "Başka bir cari için açık Hesap Kapatma sekmesini önce kapatın." } : {}) });
}
function openStandaloneCustomerCollection(customerId: string, from?: string) {
  const page = "customer-free-receipt";
  const existing = pageParamsOf(page).customerId;
  openWorkspacePage({ page, params: { customerId }, replace: false, from,
    ...(existing && existing !== customerId
      ? { keepParams: true, notice: "Başka bir cari için tahsilat açmadan önce açık tahsilat sekmesini kapatın." } : {}) });
}

function openStandaloneSupplierPayment(supplierId: string, from?: string) {
  const page = "supplier-free-payment";
  const existing = pageParamsOf(page).supplierId;
  openWorkspacePage({ page, params: { supplierId }, replace: false, from,
    ...(existing && existing !== supplierId
      ? { keepParams: true, notice: "Başka bir tedarikçi için ödeme açmadan önce açık ödeme sekmesini kapatın." } : {}) });
}

function openPurchaseDocumentFor(action: typeof customerPurchaseDocuments[number], party: Record<string, unknown> | null | undefined, runtime: PageRuntime) {
  const id = activePartyId(party);
  if (!id || !runtime.rights.view || runtime.readOnly || !isPurchaseParty(party?.type)
    || resolvePath(runtime.scope, "kullanici.rol") !== "TenantAdmin") return;
  const existing = pageParamsOf(action.page);
  const recordOpen = action.param === "createSupplierId" && !!existing.id;
  const purchaseForm = purchaseFormOf(action.page);
  if (purchaseForm) { void openPurchaseForm(purchaseForm, action.param ? { [action.param]: id } : {}, runtime.tabKey); return; }
  openWorkspacePage({ page: action.page, params: action.param ? { [action.param]: id } : {},
    replace: false, from: runtime.tabKey,
    ...(recordOpen ? { keepParams: true, notice: "Yeni belge açmak için önce açık belge sekmesini kapatın." } : {}), });
}
function openSalesDocumentFor(action: typeof customerSalesActions[number], party: Record<string, unknown> | null | undefined, runtime: PageRuntime) {
  const customerId = activePartyId(party);
  if (!customerId || !runtime.rights.view || runtime.readOnly || !isSalesParty(party?.type)) return;
  const existing = pageParamsOf(action.page);
  const occupied = [existing.id, existing.orderId, existing.invoiceId, existing.deliveryId, existing.quoteId].some(Boolean);
  openWorkspacePage({ page: action.page, params: { customerId }, replace: false, from: runtime.tabKey,
    ...(occupied ? { keepParams: true, notice: "Yeni belge açmak için önce açık belge sekmesini kapatın." } : {}) });
}
type InputRaw = string | boolean;
/** v2 sayfaların çalışma zamanı: bağlama kapsamı, sorgu durumları, giriş değerleri ve ızgara seçimleri. */
const commerceDetailDialogs: Readonly<Record<string, string>> = {
  "@sales-customer-requests": "detayPenceresi",
  "@sales-orders": "siparisPenceresi",
  "@sales-deliveries": "irsaliyePenceresi",
  "@sales-invoices": "faturaPenceresi",
  "@sales-purchase-invoices": "belgePenceresi",
  "@sales-purchasing": "siparisDetayPenceresi",
  "@sales-purchase-delivery-notes": "irsaliyeDetayPenceresi",
  "@sales-requests": "talepDetayPenceresi",
  "@sales-purchase-quotes": "teklifPenceresi",
  "@sales-returns": "belgePenceresi",
  "@sales-purchase-returns": "belgePenceresi",
};
const commercePrintKinds: Readonly<Record<string, PrintKind>> = {
  "@sales-customer-requests": "sales-request", "@sales-orders": "sales-order", "@sales-deliveries": "sales-delivery", "@sales-invoices": "sales-invoice",
  "@sales-requests": "purchase-request", "@sales-purchasing": "purchase-order", "@sales-purchase-delivery-notes": "purchase-delivery", "@sales-purchase-invoices": "purchase-invoice",
};
const commerceDetailLines = new Set(["satirTablosu", "kalemTablosu", "belgeSatirlari", "faturaSatirlari"]);
const WORKPLACE_GRIDS = {
  calendarList: { query: "calendars", button: "newButton" },
  assignmentList: { query: "assignments", button: "newAssignmentButton" },
  overrideList: { query: "overrides", button: "newOverrideButton" },
} as const;
type WorkplaceGrid = keyof typeof WORKPLACE_GRIDS;

type PurchaseRequestTab = { record: Record<string, unknown>; canEdit: boolean; onEdit: () => void; onClose: () => void };
const crmStageSources: Record<string,string> = {
  nitelikliDugmesi: "Prospecting", teklifDugmesi: "Qualified", muzakereDugmesi: "Proposal", kazanildiDugmesi: "Negotiation",
};
function completeCrmOpportunityMenu(components: ComponentDefinition[]): ComponentDefinition[] {
  const row = components.find(item=>item.id === "liste" && item.type === "dataTable" && item.props?.query === "firsatlar");
  const edit = components.find(item=>item.id === "acDugmesi" && item.props?.pageCode === "@crm-opportunity-create");
  if (!row || !edit) return components;
  const stageIds = [...Object.keys(crmStageSources), "kaybedildiDugmesi"];
  const hasSelection = "liste.seciliSatir.id != null";
  const closed = "liste.seciliSatir.stage == 'Won' || liste.seciliSatir.stage == 'Lost'";
  const record = { ...edit, id:"crmViewAction", name:"crmViewAction", props:{...edit.props,text:"Görüntüle",icon:"eye",disabledWhen:undefined,disabledReason:undefined,params:["opportunityId={{liste.seciliSatir.id}}",`${VIEW_MODE_PARAM}=${VIEW_MODE_VALUE}`]} };
  const remove: ComponentDefinition = {id:"crmDeleteAction",name:"crmDeleteAction",type:"button",props:{text:"Sil",icon:"trash",actionType:"query",queryId:"sil",visibleWhen:hasSelection,confirmEnabled:true,confirmText:"{{liste.seciliSatir.code}} · {{liste.seciliSatir.name}} fırsatı silinsin mi?",refreshQueries:["firsatlar","ozet"],slot:"rowActions"}};
  return [...components.map(item=>{
    if (item===row) return {...item,props:{...item.props,crmOpportunityRowActions:true,rowActions:[record.id,edit.id,...stageIds,remove.id]}};
    if (item===edit) return {...item,props:{...item.props,text:"Düzenle",icon:"edit"}};
    if (!stageIds.includes(item.id)) return item;
    const source = crmStageSources[item.id];
    const wrongStage = source ? `liste.seciliSatir.stage != '${source}'` : closed;
    const requiresCustomer = item.id === "kazanildiDugmesi";
    return {...item,props:{...item.props,visibleWhen:hasSelection,disabledWhen:requiresCustomer ? `${wrongStage} || liste.seciliSatir.customerId == null` : wrongStage,disabledReason:requiresCustomer ? "Fırsat müzakere aşamasında olmalı; önce bir müşteri carisi bağlayın." : "Mevcut aşamadan bu geçiş yapılamaz."}};
  }),record,remove];
}

type PageRuntime = {
  purchaseRequestTab?: PurchaseRequestTab;
  purchaseForm?: PurchaseForm;
  workplaceGrids?: { refresh: (query: string) => void; actions?: ShellAction[] };
  commerceDetailDialog?: string;
  compactCommerceDetail?: boolean;
  commerceDocumentGrid?: boolean;
  inlineMeasureUnits?: InlineDefinitionGrid;
  standardMeasureUnits?: boolean;
  /** Presentation is limited to the built-in standard, never a firm override. */
  salesInvoiceStandard?: boolean;
  refreshCashStatement?: () => void;
  refreshCustomerAddresses?: () => void;
  recordReadRefresh?: (id: string) => (() => void) | undefined;
  compactCashStatement?: boolean;
  refreshStockCardGrid?: (queryId: "varyantlar" | "receteler" | "birimler") => void;
  /** Record/dialog visual treatment; not a change to the published layout or data actions. */
  recordGridFrame?: boolean;
  allowRecordGridFrame?: boolean;
  requestCreateStandard?: boolean;
  customerCodeSeries?: { pending: boolean; error: string; suggest: () => void };
  compactSalesInvoice?: boolean;
  quoteWaitingFilterActive?: boolean;
  standardPersonnelRowMenu?: boolean;
  standardManufacturingOrderRowMenu?: boolean;
  purchaseReceiptStandard?: boolean;
  stockCardSelectStandard?: boolean;
  customerCardStandard?: boolean;
  customerBank?: { access: CustomerBankAccess; onAfterWrite: () => Promise<void> };
  customerCardSummary?: boolean;
  inventoryCategoryView?: { tree: boolean; change: (tree: boolean) => void; state: InventoryCategoryTreeState };
  depreciationRunPreview?: boolean;
  depreciationRunWorkspace?: boolean;
  depreciationReportGrid?: { id: string; refresh: ShellAction; notes: ReactNode; exportReady: boolean };
  dockGridExcel?: boolean;
  scope: PageScope;
  setActiveTabLabel: (label: string) => void;
  states: Record<string, QueryState>;
  queryNames: Record<string, string>;
  inputValues: Record<string, InputRaw>;
  setInput: (componentId: string, value: InputRaw) => void;
  /** Kullanıcının giriş değişikliği: `setInput` ve değer değiştiyse `clearsOnChange` hedeflerinin temizlenmesi. */
  changeInput: (componentId: string, value: InputRaw) => void;
  /** Seçim girişinin seçenek sorgusu durumu, `optionsWhen` ile süzülmüş (geçerli değerin satırı kalır). */
  inputOptions: (component: ComponentDefinition) => QueryState | undefined;
  selections: Record<string, Record<string, unknown> | null>;
  workspaceBulkSelection: BulkGridSelection | null;
  setWorkspaceBulkSelection: (selection: BulkGridSelection | null) => void;
  selectMany: (tableName: string, rows: Record<string, unknown>[]) => void;
  /** Liste kalıbında arama kutusu kabuğa taşınan süzgeç alanları (alan aramasız çizilir). */
  /**
   * Kayıt kartı kalıbı (yalnız `template: record`): yeni kayıt kipi, sekmede çizilen bloklar (bölüm / satır tablosu / not) ve
   * onların sarıcısı (`draw` bileşenin kendi çizimi). Sekme düğmeleri tuval işareti taşır.
   */
  record?: { isNew: boolean; blockIds: ReadonlySet<string>; block: (component: ComponentDefinition, draw: () => ReactNode) => ReactNode;
    /** Yeni kayıt kipinde özetin başlığı ("Yeni <sayfa adı>"). */
    newTitle: string };
  /**
   * Serbest gövde (yalnız `template: free`): bölümler (`slot: block` olan `section`) ve onların çizimi; üyeler `renderMember`
   * ile (tuval işaretleriyle) bölümün ızgarasında çizilir. Sekme düğmeleri tuval işareti taşır.
   */
  free?: { blockIds: ReadonlySet<string>; block: (component: ComponentDefinition, title: string, renderMember: (member: ComponentDefinition) => ReactNode) => ReactNode };
  /** `user`: kullanıcının satır tıklaması (satır işlemi dahil); veri yenilemesinin seçimi temizlemesi değil. */
  select: (tableName: string, row: Record<string, unknown> | null, options?: { user?: boolean }) => void;
  queryById: Record<string, PageQueryDefinition>;
  /** ERP işlemi doğrulama hataları, giriş adına göre (parametre bağlaması `{{<giriş>.value}}`). */
  inputErrors: Record<string, string>;
  /** formCard/facetPanel'in sahiplendiği girişler (üst düzeyde ayrıca çizilmez) ve kimliğe göre giriş bileşenleri. */
  ownedInputs: Set<string>;
  inputById: Record<string, ComponentDefinition>;
  /** contextPanel'in `table` başvurusu için kimliğe göre veri tabloları. */
  tableById: Record<string, ComponentDefinition>;
  registerVisibleGridColumns: (tableId: string, read: () => string[] | undefined) => (() => void);
  visibleGridColumns: (tableId: string) => string[] | undefined;
  rights: NonNullable<PublishedPage["rights"]>;
  rerun: (queryIds: string[]) => void;
  /** Studio taslak önizlemesi: yazma sorguları her zaman onay sorar ve sunucuya açık onay (confirmWrite) gönderir. */
  isPreview: boolean;
  /** `recordDelete`: İşlem Çubuğu "Sil" (kaydın kendi silmesi); kaydı gösteren bu sekme de kapanır. */
  writeFor: (query: PageQueryDefinition, confirmWrite: boolean, options?: WriteOptions) => Promise<WriteResult>;
  /** Kod bileşenleri arası olay merkezi (load/select/beforeSave/afterSave) ve köprünün sayfa tarafı. */
  events: PageEvents;
  codeHost: BridgeHost;
  /** `actionBar.moreButtons` ile İşlemler menüsüne taşınan düğmeler: sayfada çizilmez. */
  movedButtons: Set<string>;
  /** Sayfadaki tüm yazma yolları (sorgu düğmeleri, İşlem Çubuğu, Ctrl+S) için tek uçuş kilidi. */
  writeLock: { current: boolean };
  /** İşlem Çubuğu eylemlerinin sonucu (sayfadaki durum satırı). */
  actionStatus: ActionStatus | null;
  /** Gösterilen istemci doğrulama iletileri, giriş kimliğine göre (bulanıklaşınca veya engellenen yazmada). */
  validationErrors: Record<string, string>;
  /** Yazmadan önce sorgunun bağladığı görünür, etkin girişleri doğrular; geçersizse VALIDATION_BLOCKED döner. */
  validateFor: (query: PageQueryDefinition) => string | null;
  /** Giriş doğrulanmıyor mu (kendisi veya bir sahibi gizli, ya da kendisi pasif). */
  skipsValidation: (inputId: string) => boolean;
  /** Engellenen yazmada hangi sekmeler bileşeninin hangi sekmesine atlanacağı (kimliğe göre); `signal` her engelde artar. */
  errorJump: { signal: number; targets: Record<string, number> } | null;
  /** Giriş bulanıklaştı: iletisi gösterilir veya kaldırılır. */
  blurInput: (componentId: string) => void;
  /** Sekmelerin sahiplendiği bileşenler (üst düzeyde ayrıca çizilmez) ve kimliğe göre üst düzey bileşenler. */
  tabOwned: Set<string>;
  topLevelById: Record<string, ComponentDefinition>;
  /** Sekme başına hata sayısı için: bileşenin sahip zinciri (giriş → formCard → sekmeler…). */
  ancestorsOf: (componentId: string) => string[];
  /** Arama kutusu (inputType: lookup) girişinin seçenekleri ve seçim/arama geri çağrıları. */
  lookupFor: (component: ComponentDefinition, props: Record<string, unknown>) => LookupBinding;
  /** Sunucu sayfalı veri listesinin geçerli sayfası ve sayfa değiştirme (sayfalı değilse undefined). */
  tablePaging: (table: ComponentDefinition) => Omit<TablePaging, "meta"> | undefined;
  standardListWorkspace?: StandardListWorkspace;
  workspaceListId?: string;
  stockEditorStandard?: boolean;
  stockLedgerChart?: { load?: () => Promise<unknown>; editable: boolean };
  attendanceStandard?: boolean;
  stockCardEditorHeader?: boolean;
  stockCardOrigin?: ReturnType<typeof stockCardOrigin>;
  standardListDialogs?: boolean;
  stockCategoryInIdentity?: boolean;
  standardFormFields?: boolean;
  workspaceDetailActionIds?: string[];
  openWorkspaceRecordFacts?: (row: Record<string, unknown>, opener: HTMLElement | null) => void;
  /** En güncel bağlama kapsamı (ref): bekleyen işlemler render anındaki kapsamı değil bunu okur. */
  currentScope: () => PageScope;
  /** Bu sayfanın çalışma sekmesi anahtarı (gezinme eylemi aynı sekmede açarken yerine geçilecek sekme). */
  tabKey?: string;
  writeWith: (query: PageQueryDefinition, values: Record<string, unknown>, confirmWrite: boolean) => Promise<WriteResult>;
  /** Kayıt dizisini (`saveSequence`) ya da istemli tek yazmayı çalıştırır (İşlem Çubuğu, düğme, pencere, satır işlemi). */
  runSequence: (source: SequenceSource) => Promise<void>;
  /** Düzenlenebilir tablonun yineleme satırları ve gönderilen satırların listeden düşürülmesi (Görev 6'ya kadar boş). */
  gridIteration: (grid: string, list: SequenceList) => { key: string; row: Record<string, unknown> }[];
  commitGrid: (grid: string, list: SequenceList, keys: string[]) => void;
  /** Pencereler: açık/kapalı durumu, açma (açan öğeye odak geri döner) ve kapatma. */
  dialogs: Record<string, boolean>;
  openDialog: (id: string, opener: HTMLElement | null) => void;
  closeDialog: (id: string) => void;
  saveDialog: (id: string, andNew?: boolean) => void;
  dialogStatus: Record<string, ActionStatus | null>;
  dialogBusy: Record<string, boolean>;
  dialogOpener: (id: string) => HTMLElement | null;
  /**
   * Yalnız kalıplı sayfada (Liste / Kayıt kartı / Serbest yerleşimiyle çizilen): pencere içeriği (`dialog` yeri) ve grup
   * çocukları. Bunlarda genişlik (`width`/`widthWhen`) uygulanmaz; pencere ve grup sabit iskeletle çizilir (taslak 12).
   */
  unplaced?: Set<string>;
  /** Pencerelerin ve satır işlemlerinin sahiplendiği bileşenler: üst düzeyde ayrıca çizilmez. */
  dialogOwned: Set<string>;
  rowOwned: Set<string>;
  /** Kayıt özetlerinin (`recordHeader.buttons`) sahiplendiği düğmeler: özette çizilir. */
  headerOwned: Set<string>;
  /** `setInput` düğmesi: atamaları (satır bindirmesiyle) çözer ve girişlere yazar; sunucuya bir şey gitmez. */
  applyAssignments: (props: Record<string, unknown>, overlay: Record<string, unknown>) => void;
  buttonById: Record<string, ComponentDefinition>;
  /** Düğmenin çalıştırılabilir eylemi ve gereken sayfa hakları (yoksa null). */
  buttonAction: (button: ComponentDefinition) => ButtonAction | null;
  /** Satır işlemi: satırı seçer, düğmeyi o satırın bindirmesiyle çalıştırır. */
  runRowAction: (table: ComponentDefinition, button: ComponentDefinition, row: Record<string, unknown>, opener: HTMLElement | null) => void;
  /**
   * Toplu silme (`dataTable.bulkDeleteQuery`): tek onaydan sonra silme sorgusu satır başına (satır `<tablo>.seciliSatir`)
   * sırayla çalışır, özet listenin durum satırında gösterilir ve yükleme sorguları yenilenir. Silme çalıştıysa true.
   */
  bulkDelete: (table: ComponentDefinition, query: PageQueryDefinition, rows: Record<string, unknown>[]) => Promise<boolean>;
  tableStatus: Record<string, ActionStatus | null>;
  /** Düzenlenebilir tablonun ve özel alanlar bloğunun çizim verisi (kimlik/ad, durum, iletiler, geri çağrılar). */
  gridFor: (grid: ComponentDefinition) => GridView;
  blockFor: (block: ComponentDefinition) => BlockView;
  /** `trackChanges` formCard'ının değişen giriş sayısı. */
  cardChanges: (card: ComponentDefinition) => number;
  /** Doğrulama iletisi gösterilen tablo ve blokların kimlikleri (sekme hata sayısı için). */
  componentErrorIds: string[];
  /** Kullanıcının pencereyi kapatması (Esc, Kapat, Vazgeç): kirliyse önce sorar. */
  requestCloseDialog: (id: string) => void;
  /** Sayfada kaydedilmemiş değişiklik var mı (İşlem Çubuğu Yeni). */
  isDirty: () => boolean;
  /** İşlem Çubuğu Yeni: tablolar, bloklar, kayıt tablolarının seçimi ve kayıt yolunun yazma sonuçları sıfırlanır. */
  startNew: () => void;
  /** Sorgunun bağlı ERP işlemine katalog izni var mı (`allowed`); SQL sorgusu ve katalog yüklenmeden önce true. */
  paymentTermEditAllowed?: boolean;
  queryAllowed: (queryId: string) => boolean;
  hrLeaveEmployeeFilter?: boolean;
  operationAllowed: (operation: string) => boolean;
  /** İşlem Çubuğu `formDialog` (kayıt penceresi); yoksa null. */
  formDialog: {
    id: string; hasRecord: boolean; recordLoading: boolean; recordFailed: boolean; open: (opener: HTMLElement | null) => void;
    /** Pencerenin girişlerini sıfırlar, kapalıysa açar ve boyamadan sonra `focusId` girişine (sekmesini etkinleştirerek) odaklanır. */
    startNew: (focusId: string | undefined, opener: HTMLElement | null) => void;
  } | null;
  /** İşlem Çubuğu'nun Yeni komutu (onay ve sıfırlama dahil); kayıt penceresinde F2 bununla çalışır. */
  newCommand: { current: (() => void | Promise<void>) | null };
  /** İşlem Çubuğu'nun etkin Aç komutu (yoksa null); satıra çift tıklama bununla çalışır. */
  openCommand: { current: (() => void | Promise<void>) | null };
  /** Aç komutunun kaydını seçen tablolar (`openButton` bağlamalarının `<tablo>.seciliSatir` kökleri, kayıt penceresinin kayıt tabloları). */
  openTables: Set<string>;
  /** Satıra çift tıklama: satırı seçer, çizimden sonra Aç komutunu çalıştırır. */
  openRow: (tableName: string, row: Record<string, unknown>) => void;
  /** Kayıt kartlarının (`recordKey` taşıyan formCard) girişlerini kaynak değerlerine döndürür (yazılan, ileti, arama durumu). */
  clearRecordInputs: () => void;
  /** Süzgeç alanının çizim verisi (tablosu yoksa null). */
  filterBarFor: (bar: ComponentDefinition) => FilterBarView | null;
  /**
   * Göstergenin süzgeç alanı hedefi (`filterInput: "<süzgeçAlanı>.<anahtar>"`): süzgecin şu anki seçim değeri ve yazılması
   * (undefined temizler). Süzgeç alanı ya da anahtar yoksa null.
   */
  filterBarTarget: (target: string) => { value: string; set: (value: string | undefined) => void } | null;
  /** Görüntüleme kipi (`{{sayfa.parametre.mode}}` = view, İşlem Çubuğu Görüntüle): kayıt salt okunur (bkz. viewModeLocked). */
  readOnly: boolean;
  /** Listenin gösterilen satırları: bağlı süzgeç alanlarının sayfada uygulanan süzgeçleri (sorgu durumu değişmez). */
  visibleRows: (table: ComponentDefinition, state: QueryState) => QueryState;
};
type FilterBarView = {
  renderField?: ComponentProps<typeof FilterBar>["renderField"];
  search: { placeholder: string; hint: string } | null; values: FilterBarValues; filters: ResolvedFilter[];
  /** Arama kutusunun kimliği (`page-input-<bileşen>`): İşlem Çubuğu'nun Filtre komutu (focusInput) buna odaklanır. */
  searchInputId: string;
  onSearch: (text: string) => void; onChange: (key: string, value: FilterValue | undefined) => void; onClearAll: () => void;
};
type GridView = {
  id: string; mode: GridMode; columns: GridColumn[]; state: GridState; sourceRows: Record<string, unknown>[]; rowKey: string;
  dispatch: (action: GridAction) => void; errors: Record<string, Record<string, string>>; maxRows: number; loading: boolean; error?: string;
  matrixPreviewCount?: number;
  /** Sütun toplamları (`totals`; yoksa boş). */
  totals: Record<string, number>;
  pickerFor: (column: GridColumn, draft: GridDraft) => GridPicker;
  pickerLabel: (column: GridColumn, value: string, draft?: GridDraft) => string;
  /** Hesaplanan (`calc`) hücrenin metni. */
  calcText: (column: GridColumn, draft: GridDraft) => string;
  /** Satırın kilitli sütunları (`lockColumnsWhen`). */
  lockedFor: (draft: GridDraft) => ReadonlySet<string>;
};
type BlockView = {
  id: string; specs: CustomFieldSpec[]; values: Record<string, string>; onChange: (code: string, value: string) => void;
  errors: Record<string, string>; loading: boolean; error?: string;
};
/** Kayıt dizisinin kaynağı: İşlem Çubuğu, düğme ya da pencere özellikleri (bağlanmamış) ve sonucun gideceği yer. */
type SequenceSource = {
  props: Record<string, unknown>;
  /** İstem yanıtının adı (`{{<düğmeAdı>.yanit}}`). */
  name?: string;
  /** Satır işlemi bindirmesi (`{ <tablo>: { seciliSatir: satır } }`): koşullar, doğrulama ve değerler bununla çözülür. */
  overlay?: Record<string, unknown>;
  onStatus: (status: ActionStatus | null) => void;
  onBusy: (busy: boolean) => void;
  /** Tüm çağrılar başarılı oldu (pencere `closeOnSave`). */
  onSuccess?: () => void;
  /** Tablonun satır işlemi: başarıdan sonra yalnız `refreshQueries` yenilenir (seçim ve açık pencere korunur). */
  rowAction?: boolean;
};
type ButtonAction = { type: "query" | "sequence" | "openDialog" | "workflow" | "navigate" | "setInput"; rights: string[]; query?: PageQueryDefinition; creates?: boolean };
export type RowAction = {
  id: string; label: string; visible: (row: Record<string, unknown>) => boolean;
  icon?: LucideIcon;
  menuGroup?: { id: string; title?: string; icon?: LucideIcon; danger?: boolean; nested?: boolean };
  /** Pasifse nedeni, değilse null. */
  disabled: (row: Record<string, unknown>) => string | null;
  run: (row: Record<string, unknown>, opener: HTMLElement | null) => void;
};
type LookupBinding = {
  options: LookupOption[]; loading: boolean; error?: string;
  onChange: (value: string, row: Record<string, unknown> | null, label: string) => void; onSearch: (text: string) => void;
  /** Son seçimin değeri ve etiketi (çalışma zamanında saklanır; giriş yeniden bağlanınca etiket korunur). */
  selected: { value: string; label: string } | null;
};
/** Sayfalı listenin alt satırı ve başlıktaki arama girişi. */
export type TablePaging = { page: number; pageSize: number; meta: { label: string; value: string }[]; onPage: (page: number) => void; onPageSize?: (size: number) => void; search?: ReactNode };

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
/** Bindirme kök başına birleşir: sorgu durumu ya da tablo kapsamı korunur, yalnız verilen alanlar değişir. */
const mergeOverlay = (scope: PageScope, overlay: Record<string, unknown>): PageScope => {
  const merged: PageScope = { ...scope };
  for (const [key, value] of Object.entries(overlay)) merged[key] = isPlainObject(scope[key]) && isPlainObject(value) ? { ...scope[key], ...value } : value;
  return merged;
};
const stringList = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
const rightOf = (kind: string) => (kind === "read" ? "view" : kind);
/** Kayıt dizisinin `sequenceWhen` öğeleri (`<sorgu kimliği>=<koşul>`, en çok 8): adım, koşulu varsa yalnız koşul tutunca çalışır. */
const sequenceConditions = (value: unknown): Record<string, string> => {
  const when: Record<string, string> = {};
  for (const entry of stringList(value).slice(0, 8)) {
    const index = entry.indexOf("=");
    if (index > 0) when[entry.slice(0, index).trim()] = entry.slice(index + 1).trim();
  }
  return when;
};
/** Kayıt kartı yeni kayıt kipinde ve Kaydet'in hiçbir ekleme adımı çalışamıyor (ör. yalnız güncelleme eylemi bağlı). */
export const RECORD_NO_INSERT_REASON = "Bu kartta yeni kayıt eklenemez.";

/** Düğmenin çalıştırılabilir eylemi: sorgu, kayıt dizisi, pencere ya da iş akışı; eylemi yoksa null. */
function buttonActionOf(props: Record<string, unknown>, queryById: Record<string, PageQueryDefinition>, dialogIds: Set<string>, inputIds: ReadonlySet<string>): ButtonAction | null {
  if (props.actionType === "workflow") return typeof props.workflowId === "string" && props.workflowId.trim() !== "" ? { type: "workflow", rights: [] } : null;
  if (props.actionType === "query") {
    const query = typeof props.queryId === "string" ? queryById[props.queryId] : undefined;
    return query ? { type: "query", rights: [rightOf(query.kind)], query } : null;
  }
  if (props.actionType === "sequence") {
    const steps = idList(props.saveSequence, 8).map((id) => queryById[id]);
    if (steps.length === 0 || steps.some((query) => !query || query.kind === "read")) return null;
    return { type: "sequence", rights: [...new Set(steps.map((query) => query!.kind))] };
  }
  if (props.actionType === "openDialog") return typeof props.dialogId === "string" && dialogIds.has(props.dialogId)
    && (props.assignments === undefined || assignmentsValid(props.assignments, inputIds)) ? { type: "openDialog", rights: ["view"] } : null;
  // Giriş ataması yalnız sayfa durumunu değiştirir (veri yazmaz): her ataması sayfadaki bir girişe gitmeli.
  if (props.actionType === "setInput") return assignmentsValid(props.assignments, inputIds) ? { type: "setInput", rights: ["view"] } : null;
  // Gezinme (bağlantı, ERP ekranı, sayfa) veri yazmaz; hedef tıklamada kapsamla çözülür ve yeniden doğrulanır.
  if (isNavigationType(props.actionType)) {
    const target = props.actionType === "link" ? props.href : props.actionType === "erpPage" ? props.pageKey : props.pageCode;
    return typeof target === "string" && target !== "" ? { type: "navigate", rights: ["view"] } : null;
  }
  return null;
}
const actionAllowed = (action: ButtonAction | null, rights: Record<string, boolean | undefined>) => !!action && action.rights.every((right) => rights[right] === true);
const NO_OPERATION_RIGHT = "Bu işlem için yetkiniz yok";
/** Sorgu eylemi, bağlı ERP işleminin katalog izni (`allowed === false`) yüzünden çalışamaz: düğme nedenli pasif çizilir. */
const operationBlocked = (action: ButtonAction | null | undefined, runtime: Pick<PageRuntime, "queryAllowed">) =>
  action?.type === "query" && !!action.query && !runtime.queryAllowed(action.query.id);
/** İstemli (promptLabel) yazma ya da dizi düğmesi `runSaveSequence` ile çalışır; düz sorgu düğmesi Faz A yolunu korur. */
const usesSequence = (action: ButtonAction | null, props: Record<string, unknown>) =>
  !!action && (action.type === "sequence" || (action.type === "query" && action.query!.kind !== "read" && textValue(props.promptLabel).trim() !== ""));

const bindProps = (props: Record<string, unknown>, scope: PageScope): Record<string, unknown> => {
  const bound = { ...props };
  for (const key of BINDABLE_PROPS) if (typeof bound[key] === "string") bound[key] = interpolate(bound[key] as string, scope);
  return bound;
};

const cellText = (value: unknown): string => {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Evet" : "Hayır";
  if (typeof value === "number" && Number.isFinite(value)) return new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(value);
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

/** Sayı (öndeki sıfırsız tamsayı ya da ondalık): gösterge açıklamasında `format` ile yazılır; kod gibi "0012" dokunulmaz. */
const PLAIN_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
/**
 * Göstergenin açıklaması: `descriptionFormat` (number/money) verilmişse bağlamaların sayı çözülenleri o biçimle yazılır
 * (ör. "matrah {{onizleme.meta.taxableTotal}}" → "matrah 2.000,00"); metin bağlamaları olduğu gibi kalır. Biçimsiz açıklama
 * (ör. "+ {{x.digerDovizSayisi}} dövizde" sayacı) düz çözülür.
 */
export function metricDescription(raw: unknown, format: unknown, scope: PageScope): string {
  const template = textValue(raw);
  if (format !== "money" && format !== "number") return interpolate(template, scope);
  return interpolateWith(template, scope, (text) => (PLAIN_NUMBER.test(text) ? formatCell(Number(text), format) : text));
}

const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const sessionUser = (token: string) => {
  let id = "";
  let rol = "";
  try {
    const payload = token.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/") ?? "";
    const claims = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))) as { sub?: unknown; role?: unknown };
    id = String(claims.sub ?? "");
    // `role` talebi dizi olabilir: ilk öğe kullanılır; yoksa boş.
    const role = Array.isArray(claims.role) ? claims.role[0] : claims.role;
    rol = typeof role === "string" ? role : "";
  } catch { /* geçersiz belirteç: kimlik ve rol boş kalır */ }
  let name = "";
  try { name = localStorage.getItem("aierp.user") ?? ""; } catch { /* depolama kapalı */ }
  return { id, ad: name, rol };
};

/** Belirtecin firma talebi (`tenant_id`); yoksa ya da okunamazsa boş. */
const sessionTenant = (token: string) => {
  try {
    const payload = token.split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/") ?? "";
    const claims = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))) as { tenant_id?: unknown };
    return typeof claims.tenant_id === "string" ? claims.tenant_id : "";
  } catch { return ""; }
};

/** v2 bileşen koşulları (`visibleWhen`, `disabledWhen`) sayfa kapsamında; v1'de (çalışma zamanı yok) her şey görünür ve etkindir. */
const componentVisible = (component: ComponentDefinition, runtime?: PageRuntime) =>
  !runtime || (!(runtime.stockCardEditorHeader && component.id === "barkod"
    && resolvePath(runtime.scope, "kartTuru.value") !== "Goods")
    && conditionHolds(component.props?.visibleWhen, runtime.scope, true));
/** Veri yazan düğme eylemi (yazma sorgusu, kayıt dizisi, iş akışı): görüntüleme kipinde kilitlidir. */
const actionWrites = (action: ButtonAction | null) =>
  !!action && (!!action.creates || action.type === "sequence" || action.type === "workflow" || (action.type === "query" && !!action.query && action.query.kind !== "read"));
/**
 * Görüntüleme kipi (`mode=view`, İşlem Çubuğu Görüntüle): girişler, düzenlenebilir tablolar, özel alan blokları ve veri yazan
 * düğmeler kilitlidir (yeni kayıt penceresi açanlar dahil); gezinen, diğer pencereleri açan ve okuyan düğmeler çalışır.
 */
const viewModeLocked = (component: ComponentDefinition, runtime?: PageRuntime) =>
  (!!runtime && component.type === "input" && component.props?.readOnly === true) || !!runtime?.readOnly && (component.type === "input" || component.type === "editableGrid" || component.type === "customFieldsBlock"
    || (component.type === "button" && actionWrites(runtime.buttonAction(component))));
const componentDisabled = (component: ComponentDefinition, runtime?: PageRuntime) =>
  !!runtime && (component.type === "button" || component.type === "input" || component.type === "editableGrid" || component.type === "customFieldsBlock")
  && (viewModeLocked(component, runtime) || conditionHolds(component.props?.disabledWhen, runtime.scope, false));
/** Pasif bileşenin nedeni: görüntüleme kipi kilidi, yoksa bileşenin `disabledReason`'ı. */
const disabledReasonOf = (component: ComponentDefinition, props: Record<string, unknown>, runtime?: PageRuntime) =>
  viewModeLocked(component, runtime) ? VIEW_MODE_REASON : textValue(props.disabledReason).trim();
/** İşlem Çubuğu `commandWhen`: komutun koşulu `visibleWhen` ile aynı değerlendiriciyle sayfa kapsamında; koşulsuz komut görünür. */
const barCommandVisible = (barProps: Record<string, unknown>, scope: PageScope) => {
  const when = commandWhenOf(barProps);
  return (id: BarCommandId) => when[id] === undefined || conditionHolds(when[id], scope, true);
};
const BUTTON_UNAVAILABLE = "Bu işlem şu anda kullanılamaz.";

const flattenComponents = (components: ComponentDefinition[]): ComponentDefinition[] =>
  components.flatMap((component) => [component, ...flattenComponents(component.children ?? [])]);

const rawInputDefault = (inputType: string, defaultValue: string): InputRaw =>
  inputType === "checkbox" ? /^(true|1|evet)$/i.test(defaultValue.trim()) : defaultValue;

/** Giriş değerini bağlama kapsamındaki türüne çevirir: sayı → number|null, onay kutusu → boolean. */
const scopeInputValue = (inputType: string, raw: InputRaw): unknown => {
  if (inputType === "checkbox") return raw === true;
  if (typeof raw !== "string") return null;
  if (inputType === "number") { const parsed = raw.trim() === "" ? Number.NaN : Number(raw); return Number.isFinite(parsed) ? parsed : null; }
  // Tarih + saat: yerel ham metin (veya kaynaktan gelen ISO) UTC ISO 8601'e; boş/geçersiz → null.
  if (inputType === "datetime") return toIsoDateTime(raw);
  return raw;
};


// Tasarım dili varsayılanları (kart iç boşluğu 12px, köşe 8px); Studio tuvali aynı değerleri kullanır.
const DEFAULT_BLOCK_PADDING = 12;
const DEFAULT_RADIUS = 8;
const visualStyle = (type: string, props: Record<string, unknown>): CSSProperties => {
  const bounded = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = value == null || value === "" ? Number.NaN : Number(value);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
  };
  const span = bounded(props.width, type === "metric" ? 3 : type === "heading" || type === "text" || type === "label" || type === "divider" || type === "spacer" || type === "formCard" || type === "tabs" || type === "filterChips" || type === "actionBar" || type === "editableGrid" || type === "customFieldsBlock" || type === "filterBar" || type === "steps" || type === "recordHeader" ? 12 : type === "facetPanel" ? 3 : type === "contextPanel" ? 4 : 6, 1, 12);
  const number = (key: string, fallback: number, max: number) => bounded(props[key], fallback, 0, max);
  const color = (key: string) => typeof props[key] === "string" && /^#[\da-f]{6}$/i.test(props[key] as string) ? props[key] as string : undefined;
  return {
    // Süzgeç alanı her zaman yeni bir satırda başlar: üstündeki göstergeler satırı doldurmasa da yanlarına kaymaz.
    gridColumn: `${type === "filterBar" ? "1 / " : ""}span ${Math.max(1, Math.min(12, span))}`,
    margin: `${number("margin", 0, 64)}px`,
    padding: `${number("padding", ["card", "section", "dataTable", "metric", "form", "alert", "list", "progress", "formCard", "facetPanel", "contextPanel", "tabs", "editableGrid", "customFieldsBlock", "recordHeader"].includes(type) ? DEFAULT_BLOCK_PADDING : 0, 64)}px`,
    backgroundColor: color("backgroundColor"),
    color: color("textColor"),
    borderRadius: `${number("borderRadius", DEFAULT_RADIUS, 32)}px`,
    // ERP kabuğunun eski `[class*="-card"]`/`-panel` köşe kuralı !important; seçilen köşe bu değişkenle korunur.
    ["--tp-radius" as string]: `${number("borderRadius", DEFAULT_RADIUS, 32)}px`,
  };
};

/**
 * `widthWhen: "8=koşul"`: koşul tutunca bileşenin sütun genişliği verilen değerdir (ör. satır seçilince liste 8, yan panel 4).
 * Biçimi bozuk veya koşulu tutmayan değer stili değiştirmez.
 */
const withConditionalWidth = (style: CSSProperties, raw: unknown, scope: PageScope | undefined): CSSProperties => {
  if (!scope || typeof raw !== "string") return style;
  const match = /^([1-9]|1[0-2])=([\s\S]+)$/.exec(raw);
  return match && conditionHolds(match[2], scope, false) ? { ...style, gridColumn: `${String(style.gridColumn ?? "").startsWith("1 / ") ? "1 / " : ""}span ${match[1]}` } : style;
};

/** Kalıplı sayfanın pencere içeriği ve grup çocukları: sütun genişliği yazılmaz (iskelet yerleşimi). */
const withoutWidth = ({ gridColumn: _gridColumn, ...style }: CSSProperties): CSSProperties => style;

/** `valueLabels: ["kolon:değer=Etiket"]`: kolon başına ham değerin gösterilen etiketi (ör. "stockItem.trackingMode:None=Yok"). */
const parseValueLabels =(value: unknown): Record<string, Record<string, string>> => {
  const map: Record<string, Record<string, string>> = {};
  if (!Array.isArray(value)) return map;
  for (const item of value) {
    const match = typeof item === "string" ? /^([^=:]{1,128}):([^=]{0,60})=([^=]{1,60})$/.exec(item) : null;
    if (match) (map[match[1]] ??= {})[match[2]] = match[3];
  }
  return map;
};

/** "anahtar=değer" listesi (columnLabels, columnUnits); ilk "=" ayraçtır, bozuk öğe atlanır. */
const pairMap = (value: unknown): Record<string, string> => Object.fromEntries((Array.isArray(value) ? value : []).flatMap((item) => {
  const text = typeof item === "string" ? item : "";
  const at = text.indexOf("=");
  return at > 0 && at < text.length - 1 ? [[text.slice(0, at), text.slice(at + 1)]] : [];
}));

/** Hücre değeri: eşleşen değer etiketi varsa o, yoksa biçimlenmiş değer. */
const labeledCell = (labels: Record<string, Record<string, string>>, code: string, value: unknown, format?: ColumnFormat, dataType?: string) => {
  const own = labels[code];
  const key = value == null ? "" : typeof value === "object" ? null : String(value);
  return own && key !== null && Object.prototype.hasOwnProperty.call(own, key) ? own[key] : formatCell(value, format, dataType);
};

function EmbeddedCustomForm({ form, token }: { form: EmbeddedForm; token: string }) {
  const [values, setValues] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(form.fields.map((field) => [field.code, field.defaultValue ?? (field.dataType === "Boolean" ? "false" : "")])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const isVisible = (field: DynamicField) => !field.visibleWhenFieldCode || field.visibleWhenValue == null
    || values[field.visibleWhenFieldCode]?.trim() === field.visibleWhenValue.trim()
    || (form.fields.find((source) => source.code === field.visibleWhenFieldCode)?.dataType === "Decimal"
      && Number(values[field.visibleWhenFieldCode]) === Number(field.visibleWhenValue));
  const isRequired = (field: DynamicField) => field.isRequired || (!!field.requiredWhenFieldCode
    && field.requiredWhenValue != null && (values[field.requiredWhenFieldCode]?.trim() === field.requiredWhenValue.trim()
      || (form.fields.find((source) => source.code === field.requiredWhenFieldCode)?.dataType === "Decimal"
        && Number(values[field.requiredWhenFieldCode]) === Number(field.requiredWhenValue))));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api(`/api/custom-forms/${form.id}/submissions`, token, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ values }),
      });
      setSubmitted(true);
    } catch (cause) { setError((cause as Error).message || "Form gönderilemedi."); }
    finally { setBusy(false); }
  };
  if (submitted) return <section className="tenant-page-block tenant-page-form tenant-page-form-success" role="status"><h3>{form.name}</h3><p>Formunuz gönderildi.</p></section>;
  return <form className="tenant-page-block tenant-page-form" onSubmit={(event) => void submit(event)}>
    <h3>{form.name}</h3>{form.description && <p>{form.description}</p>}
    {form.fields.filter(isVisible).map((field) => {
      const required = isRequired(field);
      return <label className="tenant-page-form-field" key={field.code}>
        <span>{field.label}{required && <b aria-hidden="true"> *</b>}</span>
        {field.dataType === "Boolean" ? <input type="checkbox" checked={values[field.code] === "true"} onChange={(event) => setValues((current) => ({ ...current, [field.code]: String(event.target.checked) }))} />
          : field.dataType === "Choice" ? <select required={required} value={values[field.code] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.code]: event.target.value }))}><NativeSelectEmptyOption value={values[field.code] ?? ""} required={required}>Seçin</NativeSelectEmptyOption>{(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}</select>
          : field.isMultiline ? <textarea required={required} minLength={field.minLength || undefined} maxLength={field.maxLength || undefined} placeholder={field.placeholder ?? ""} value={values[field.code] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.code]: event.target.value }))} />
          : <input required={required} minLength={field.dataType === "Text" ? field.minLength || undefined : undefined} maxLength={field.dataType === "Text" ? field.maxLength || undefined : undefined} min={field.dataType === "Decimal" ? field.minValue ?? undefined : field.dataType === "Date" ? field.minDate ?? undefined : undefined} max={field.dataType === "Decimal" ? field.maxValue ?? undefined : field.dataType === "Date" ? field.maxDate ?? undefined : undefined} type={field.dataType === "Date" ? "date" : field.dataType === "Decimal" ? "number" : "text"} step={field.dataType === "Decimal" ? "any" : undefined} placeholder={field.placeholder ?? ""} value={values[field.code] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [field.code]: event.target.value }))} />}
        {field.helpText && <small>{field.helpText}</small>}
      </label>;
    })}
    {error && <p className="tenant-page-form-error" role="alert">{error}</p>}
    <button className="tenant-page-submit" type="submit" disabled={busy}>{busy ? "Gönderiliyor…" : "Gönder"}</button>
  </form>;
}

function QueryError({ message }: { message: string }) {
  return <div className="tenant-custom-page-error tenant-page-query-error" role="alert"><AlertCircle size={16} /><span>{message}</span></div>;
}

type MetricExtras = Pick<ComponentProps<typeof MetricCard>, "tone" | "icon" | "trend" | "active" | "onActivate" | "size">;

const MANUAL_QUERY_IDLE = "Bu sorgu elle çalıştırılır.";
/** Elle çalışan ve henüz hiç çalışmamış sorgu (yükleme sorguları açılışta yüklenme durumuyla başlar). */
const neverRan = (state: QueryState) => !state.ran && !state.loading && !state.error;

function QueryMetric({ state, title, description, style, count, sumField, format, compareValue, ...card }: { state: QueryState; title: string; description: string; style: CSSProperties; count?: number | null; sumField?: unknown; format?: unknown; compareValue?: unknown } & MetricExtras) {
  const first = state.columns[0]?.code;
  // `countWhen` varsa değer koşulu sağlayan yüklenmiş satır sayısıdır; yoksa ilk satırın ilk sütunu.
  const aggregate = typeof sumField === "string" && sumField ? state.rows.reduce((sum, row) => sum + (typeof row[sumField] === "number" ? row[sumField] as number : 0), 0) : undefined;
  const value = aggregate !== undefined ? formatCell(aggregate, format === "money" ? "money" : "number") : count !== undefined ? countText(count) : state.rows.length > 0 && first ? cellText(state.rows[0][first]) : "—";
  const rawValue = aggregate !== undefined ? aggregate : count !== undefined ? count : state.rows.length > 0 && first ? state.rows[0][first] : null;
  const compare = state.loading || state.error ? null : metricCompare(rawValue, compareValue);
  return <MetricCard title={title} description={description} style={style} hasError={!!state.error} compare={compare} {...card}
    value={state.loading ? <strong className="tenant-report-status" role="status">Yükleniyor…</strong> : state.error ? <QueryError message={state.error} />
      : neverRan(state) ? <strong className="tenant-report-status" role="status">{MANUAL_QUERY_IDLE}</strong> : <strong>{value}</strong>} />;
}

export function QueryTable({ state, columns, title, description, style, selected, onSelect, onOpenRow, formats = parseColumnFormats(undefined), toneMap = [], totals = [], density = "dense", paging, rowActions = [], emptyText = "", limit, status = null, valueLabels = {}, columnLabels = {}, columnUnits = {} }: {
  state: QueryState; columns: string[]; title: string; description: string; style: CSSProperties;
  /** Kolon başına ham değer → gösterilen etiket (`valueLabels`). */
  valueLabels?: Record<string, Record<string, string>>;
  /** Kolon → başlık (`columnLabels`) ve kolon → aynı satırdaki birim kolonu (`columnUnits`). */
  columnLabels?: Record<string, string>; columnUnits?: Record<string, string>;
  selected?: Record<string, unknown> | null; onSelect?: (row: Record<string, unknown> | null, options?: { user?: boolean }) => void;
  /** Satıra çift tıklama (Aç); verilmezse çift tıklama yalnız seçimi değiştirir. */
  onOpenRow?: (row: Record<string, unknown>) => void;
  formats?: Record<string, ColumnFormat>; toneMap?: { key: string; tone: Tone }[]; totals?: string[]; density?: "dense" | "comfort";
  /** Sunucu sayfalı liste: sonuç her zaman "kesilmiş"tir; uyarı yerine sayfa alt satırı gösterilir. */
  paging?: TablePaging;
  /** Satır işlemleri: en az biri çizilen bir satırda görünürse son sütun "İşlemler" eklenir. */
  rowActions?: RowAction[];
  /** Boş liste metni: elle çalışan sorgunun bekleme metninin ve boş sonuç metninin yerine geçer. */
  emptyText?: string;
  /** Yalnız ilk `limit` satır çizilir (toplamlar da çizilen satırlardan). */
  limit?: number;
  /** Satır işleminin sonucu. */
  status?: ActionStatus | null;
}) {
  // Seçilen sütunlar tasarımcının seçim sırasıyla çizilir (sorgunun sütun sırasıyla değil); başlık `columnLabels` ile değişebilir.
  const chosen = columns.length > 0 ? columns.flatMap((code) => state.columns.filter((column) => column.code === code)
    .map((column) => columnLabels[code] ? { ...column, label: columnLabels[code] } : column)) : [];
  const visible = (chosen.length > 0 ? chosen : state.columns).slice(0, 20);
  const hasTotals = visible.some((column) => totals.includes(column.code));
  const drawn = limit !== undefined ? state.rows.slice(0, limit) : state.rows;
  const actionsShown = rowActions.length > 0 && drawn.some((row) => rowActions.some((action) => action.visible(row)));
  // Yeni sonuç gelince eski satır nesnesi geçersizdir: aynı kimlikli satır (ör. Yenile) varsa seçim ona geçer, yoksa kalkar.
  // Böylece açık kayıt penceresi yenilemeden sonra da aynı kaydı günceller.
  useEffect(() => {
    if (!selected || state.rows.includes(selected)) return;
    const identity = rowIdentity(selected);
    const same = identity === null ? undefined : state.rows.find((row) => rowIdentity(row) === identity);
    onSelect?.(same ?? null);
  }, [state.rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (row: Record<string, unknown>) => onSelect?.(selected === row ? null : row, { user: true });
  // Kod sütunu bölünmez, metin sütunu en az okunur genişlikte kalır: dar tabloda sözcükler harf harf kırılmaz.
  const cellClass = (column: { code: string; dataType?: string }) => {
    const format = formats[column.code];
    const right = isRightAligned(format, column.dataType);
    const isText = !right && (format === "text" || (format === undefined && (column.dataType ?? "text") === "text"));
    return [right ? "num" : "", format === "code" ? "code" : "", isText ? "is-text" : ""].filter(Boolean).join(" ") || undefined;
  };
  const renderCell = (column: { code: string; dataType?: string }, row: Record<string, unknown>) => {
    const value = labeledCell(valueLabels, column.code, row[column.code], formats[column.code], column.dataType);
    const unit = columnUnits[column.code] ? displayText(row[columnUnits[column.code]]) : "";
    const text = unit && value !== "—" ? `${value} ${unit}` : value;
    const raw = row[column.code];
    if (typeof raw === "boolean" && text !== "—") return <BooleanCell value={raw}>{text}</BooleanCell>;
    if (formats[column.code] !== "status" || text === "—") return text;
    const tone = toneFor(text, toneMap);
    return <span className={`tenant-page-tag${tone ? ` tone-${tone}` : ""}`}>{text}</span>;
  };
  const totalLabel = paging ? `Sayfa toplamı · ${drawn.length} kayıt`
    : state.truncated ? `Toplam · ilk ${drawn.length} satır` : `Toplam · ${drawn.length} kayıt`;
  // Satır işlemi tıklaması (ve klavyesi) satır seçimini değiştirmez; satırı işlem kendisi seçer.
  const actionCell = (row: Record<string, unknown>) => <td className="tenant-page-row-actions" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    {rowActions.filter((action) => action.visible(row)).map((action) => {
      const reason = action.disabled(row);
      return <button key={action.id} type="button" className="tenant-page-row-action" disabled={reason !== null} title={reason ?? undefined}
        onClick={(event) => { event.stopPropagation(); action.run(row, event.currentTarget); }}>{action.label}</button>;
    })}
  </td>;
  return <section className={`tenant-page-block tenant-page-table tenant-page-report-widget ${state.error ? "is-error" : ""}`} style={style}>
    {title && <h3>{title}</h3>}
    {description && <p>{description}</p>}
    {/* Arama girişi yükleme sırasında da yerinde kalır (yazarken odak kaybolmasın). */}
    {paging?.search && <div className="tenant-page-table-search">{paging.search}</div>}
    {state.loading ? <div className="tenant-report-state" role="status">Yükleniyor…</div>
      : state.error ? <QueryError message={state.error} />
        : neverRan(state) ? <div className="tenant-report-state" role="status">{emptyText || MANUAL_QUERY_IDLE}</div>
        : <div className="tenant-page-table-scroll"><table className={density === "comfort" ? "is-comfort" : undefined}>
          <thead><tr>{visible.map((column) => <th scope="col" key={column.code} className={isRightAligned(formats[column.code], column.dataType) ? "num" : undefined}>{column.label || column.code}</th>)}
            {actionsShown && <th scope="col" className="tenant-page-row-actions">İşlemler</th>}</tr></thead>
          <tbody>
            {drawn.length === 0 && <tr><td colSpan={Math.max(1, visible.length)} className="tenant-report-state">{emptyText || "Gösterilecek kayıt bulunamadı."}</td></tr>}
            {drawn.map((row, index) => <tr key={index} className={onSelect ? `tenant-page-row-selectable${selected === row ? " is-selected" : ""}` : undefined}
              aria-selected={onSelect ? selected === row : undefined} tabIndex={onSelect ? 0 : undefined}
              onClick={onSelect ? () => toggle(row) : undefined}
              onDoubleClick={onOpenRow ? () => onOpenRow(row) : undefined}
              onKeyDown={onSelect ? (event) => {
                // Enter bir sayfa komutunu (Aç) çalıştırdıysa satır seçimi değişmez: açılan kayıt seçili kalır.
                if (event.defaultPrevented) return;
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(row); }
              } : undefined}>
              {visible.map((column) => <td key={column.code} className={cellClass(column)}>{renderCell(column, row)}</td>)}
              {actionsShown && actionCell(row)}
            </tr>)}
          </tbody>
          {hasTotals && drawn.length > 0 && <tfoot><tr className="tenant-page-total">
            {visible.map((column, index) => {
              const total = totals.includes(column.code) ? columnTotal(drawn, column.code) : null;
              const inTotals = totals.includes(column.code);
          const text = total !== null ? formatCell(total, formats[column.code] === "money" ? "money" : "number") : inTotals ? "—" : "";
              if (index === 0 && total !== null) return <td key={column.code}><span className="tenant-page-total-label">{totalLabel}</span><span className="num">{text}</span></td>;
              return <td key={column.code} className={total !== null ? "num" : undefined}>{index === 0 ? totalLabel : text}</td>;
            })}
            {actionsShown && <td />}
          </tr></tfoot>}
        </table></div>}
    {status && <p className={`tenant-page-action-feedback is-${status.tone}`} role={status.tone === "error" ? "alert" : "status"}>{status.text}</p>}
    {!paging && !state.loading && !state.error && state.truncated && <p className="tenant-page-truncated" role="status">İlk 5.000 satır gösteriliyor.</p>}
    {paging && !state.error && !neverRan(state) && <PagedTableFooter page={paging.page} pageSize={paging.pageSize} total={state.rowCount}
      meta={paging.meta} onPage={paging.onPage} loading={state.loading} />}
  </section>;
}

/** Durum rozeti: değer toneMap ile eşleşirse o ton, yoksa variant geri dönüş tonudur. */
export function PageBadge({ text, variant, toneMap, title, style }: { text: string; variant?: unknown; toneMap?: unknown; title?: string; style?: CSSProperties }) {
  const fallback = ["success", "warning", "danger", "info"].includes(textValue(variant)) ? textValue(variant) : "info";
  const tone = toneFor(text, parseToneMap(toneMap)) ?? fallback;
  return <span className={`tenant-page-badge tone-${tone}`} title={title || undefined} style={style}>{text}</span>;
}

/**
 * Yazma hatasının metni. 400/403/409 yanıtlarında sunucunun nedeni (ProblemDetails `detail`/`title`) her zaman gösterilir:
 * yapılandırılmış hata mesajı varsa "{mesaj} ({sunucu})" biçiminde, yoksa yalnız sunucu mesajı.
 */
function writeErrorText(configured: string, cause: unknown): string {
  const failure = cause as Error & { status?: number; serverError?: string };
  const server = failure.status === 400 || failure.status === 403 || failure.status === 409 ? (failure.serverError || failure.message || "").trim() : "";
  if (configured) return server ? `${configured} (${server})` : configured;
  return failure.serverError || failure.message || "İşlem tamamlanamadı.";
}

type ButtonRunHooks = {
  setFeedback: (status: ActionStatus | null) => void; setBusy: (busy: boolean) => void; inFlight: { current: boolean };
};

/**
 * Eylemli düğmenin tıklaması (onay, doğrulama, yazma, yenileme dahil): sayfa düğmesi ve kalıp kabuğunun işlem çubuğu aynı
 * yolu kullanır. Pasiflik ve hak denetimi çağırana aittir. `onDone`: kayıt dizisi ya da yazma tam başarılı olunca (yalnız
 * kayıt kartı kalıbının Kaydet ve Sil düğmeleri verir).
 */
async function runButtonClick(component: ComponentDefinition, props: Record<string, unknown>, runtime: PageRuntime, action: ButtonAction,
  opener: HTMLElement, { setFeedback, setBusy, inFlight }: ButtonRunHooks, onDone?: () => void) {
  const query = action.query;
  const write = action.type === "sequence" || (!!query && query.kind !== "read");
  const refreshIds = stringList(props.refreshQueries);
  const bound = (key: string) => interpolate(textValue(props[key]), runtime.scope).trim();
  setFeedback(null);
  if (action.type === "openDialog") {
    const createKind = runtime.requestCreateStandard && !runtime.isPreview && !props.assignments && standardRequestCreateKind(runtime.tabKey, component.id, props.dialogId);
    if (createKind) { openRequestCreate(createKind); return; }
    runtime.openDialog(props.dialogId as string, opener);
    if (Array.isArray(props.assignments)) runtime.applyAssignments(props, {});
    return;
  }
  if (action.type === "setInput") { runtime.applyAssignments(component.props ?? {}, {}); return; }
  if (action.type === "navigate") {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const failure = await runNavigation(invoiceNavigationProps(component), runtime.currentScope, runtime.tabKey);
      if (failure) setFeedback({ tone: "error", text: failure });
    } finally { inFlight.current = false; }
    return;
  }
  if (usesSequence(action, props)) {
    await runtime.runSequence({
      props: component.props ?? {}, name: component.name,
      onStatus: (status) => setFeedback(status),
      onBusy: (next) => setBusy(next),
      onSuccess: onDone,
    });
    return;
  }
  if (!query) return;
  if (!write) {
    if (inFlight.current) return;
    inFlight.current = true;
    try { runtime.rerun([query.id]); } finally { inFlight.current = false; }
    return;
  }
  const result = await runWriteAction({
    query, isPreview: runtime.isPreview, inFlight: runtime.writeLock,
    confirm: {
      enabled: props.confirmEnabled === true, text: bound("confirmText"),
      tone: query.kind === "delete" || query.kind === "update" ? "danger" : "default",
    },
    write: async (target, confirmWrite) => {
      setBusy(true);
      try { return await runtime.writeFor(target, confirmWrite); } finally { setBusy(false); }
    },
    errorText: (cause) => writeErrorText(bound("errorMessage"), cause),
    validate: () => runtime.validateFor(query),
    ...codeWriteHooks(runtime.events),
  });
  if ("ok" in result && result.ok) {
    setFeedback({ tone: "success", text: `${bound("successMessage") || "İşlem tamamlandı."} (${result.affectedRows} kayıt)` });
    runtime.rerun(refreshIds);
    onDone?.();
  } else if ("error" in result) {
    setFeedback({ tone: "error", text: result.error });
  }
}

const MOVEMENT_GRID_ID = "custom-page.@inventory-stock-movements.liste";
const MOVEMENT_VOUCHER_LABEL = "Fiş numarası";
const MOVEMENT_STOCK_HINT = "Hareketleri görmek için filtreden bir stok seçin.";
const movementGridLayout = Symbol("movementGridLayout");

function migrateMovementGrid(owner: string) {
  const key = (id: string) => "nexora.grid.user.v1:" + JSON.stringify([owner, id]);
  try {
    const current = key(MOVEMENT_GRID_ID + ".voucher");
    if (localStorage.getItem(current) !== null) return;
    const previous = localStorage.getItem(key(MOVEMENT_GRID_ID));
    if (!previous) return;
    const settings = JSON.parse(previous);
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return;
    const mapIndex = (index: number) => index === 0 ? 0 : index + 1;
    const valid = (index: unknown): index is number => typeof index === "number" && Number.isInteger(index) && index >= 0 && index <= 8;
    const indices = (value: unknown) => Array.isArray(value) ? value.filter(valid).map(mapIndex) : [];
    const record = (value: unknown) => Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {})
      .filter(([index]) => /^[0-8]$/.test(index)).map(([index, item]) => [mapIndex(Number(index)), item]));
    const order = indices(settings.order);
    if (order.length > 0) order.splice(order.indexOf(0) + 1, 0, 1);
    localStorage.setItem(current, JSON.stringify({ ...settings, order, hidden: indices(settings.hidden), widths: record(settings.widths), pinned: record(settings.pinned) }));
  } catch { /* Inaccessible or malformed preferences should not prevent viewing stock movements. */ }
}

const PLACEHOLDER_PATH = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/;
const stockDocumentPage = (type: unknown): string | null => ({
  SalesDelivery: "sales-delivery-document", StandaloneSalesDelivery: "sales-delivery-document",
  PurchaseReceipt: "sales-purchase-receipts", StandalonePurchaseReceipt: "sales-purchase-receipts",
  SalesReturn: "sales-purchase-returns", SupplierReturn: "sales-purchase-returns",
  InventoryTransfer: "inventory-transfer-document", ManufacturingOrder: "manufacturing-order-create",
} as Record<string, string>)[String(type)] ?? null;
/**
 * Kayıt kartının anahtar girdisi: ilk bölümün `recordKey`'i (`{{kayit.rows[0].<k>}}`) ile aynı alana bağlı (`defaultValue`)
 * girdi; önce bölümün kendi girdilerinde aranır. Bulunamazsa undefined.
 */
function recordKeyInput(components: ComponentDefinition[], inputById: Record<string, ComponentDefinition>): ComponentDefinition | undefined {
  const section = components.find((component) => component.type === "formCard" && component.props?.slot === "head")
    ?? components.find((component) => component.type === "formCard" && component.props?.slot === "section");
  const key = PLACEHOLDER_PATH.exec(textValue(section?.props?.recordKey))?.[1];
  if (!section || !key) return undefined;
  const boundToKey = (input: ComponentDefinition | undefined) => !!input && PLACEHOLDER_PATH.exec(textValue(input.props?.defaultValue))?.[1] === key;
  return idList(section.props?.inputs).map((id) => inputById[id]).find(boundToKey)
    ?? components.find((component) => component.type === "input" && boundToKey(component));
}

/**
 * Eylemli düğme (sorgu, kayıt dizisi, pencere): hak yoksa gizlenir; yazma türünde isteğe bağlı onay sorar, çalışırken pasif
 * kalır ve sonucu bildirir. İstemli yazma ve dizi `runtime.runSequence` ile, düz sorgu Faz A yoluyla çalışır.
 */
function QueryActionButton({ component, props, label, runtime, iconLabel, disabled: conditionDisabled = false, disabledReason: conditionReason = "" }: {
  component: ComponentDefinition; props: Record<string, unknown>; label: ReactNode; runtime: PageRuntime; iconLabel?: string; disabled?: boolean; disabledReason?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ActionStatus | null>(null);
  const action = runtime.buttonAction(component);
  // Bağlı ERP işlemine katalog izni yoksa düğme yetki nedeniyle pasiftir.
  const blocked = operationBlocked(action, runtime);
  const disabled = conditionDisabled || blocked;
  const disabledReason = blocked ? NO_OPERATION_RIGHT : conditionReason;
  // ERP işlemi yazmaları da (SQL yazmaları gibi) sayfanın insert/update/delete hakkını ister; sunucu yalnız işlemin kendi iznine bakar, istemci bilerek daha sıkıdır.
  const allowed = actionAllowed(action, runtime.rights);
  const mounted = useRef(true);
  // Okuma yeniden çalıştırmada çift tıklamayı engeller; yazmalar sayfanın ortak kilidini (runtime.writeLock) kullanır.
  const inFlight = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (!allowed || !action) return null;
  const query = action.query;
  const write = action.type === "sequence" || (!!query && query.kind !== "read");
  const buttonText = textValue(props.text ?? props.label);
  const danger = props.variant === "danger" || (query?.kind === "delete" && write)
    || /(?:^|\s)(sil|iptal et|pasife al)$/i.test(buttonText.trim());
  const click = (opener: HTMLElement) => {
    if (disabled) return;
    return runButtonClick(component, props, runtime, action, opener, {
      setFeedback: (status) => { if (mounted.current) setFeedback(status); },
      setBusy: (next) => { if (mounted.current) setBusy(next); },
      inFlight,
    });
  };
  return <div className="tenant-page-query-action">
    <button className={`tenant-page-button is-secondary${danger ? " is-danger" : ""}`} type="button"
      disabled={busy || disabled} aria-label={iconLabel} aria-busy={iconLabel && busy ? true : undefined} title={disabled && disabledReason ? disabledReason : iconLabel} onClick={(event) => void click(event.currentTarget)}>{busy ? "Çalışıyor…" : label}</button>
    {!iconLabel && disabled && disabledReason && <small className="tenant-page-disabled-reason">{disabledReason}</small>}
    {feedback && <p className={`tenant-page-action-feedback is-${feedback.tone}`} role={feedback.tone === "error" ? "alert" : "status"}>{feedback.text}</p>}
  </div>;
}

/**
 * Seçim girişinin seçenekleri: önce sabit seçenekler (`staticOptions`, "değer=Etiket"), sonra optionsQuery satırları;
 * satır başına seçilen sütun değeri ve etiketi. Sayı sütunu için `row` korunur (sabit seçeneklerde boş satır). Açıklama sütunu
 * (`optionDescriptionColumn`) verilmişse etiket eski depo seçicileri gibi "etiket · açıklama" olur (ör. "D01 · Merkez").
 */
const selectOptions = (props: Record<string, unknown>, optionsState?: QueryState) => {
  const valueColumn = textValue(props.optionValueColumn) || optionsState?.columns[0]?.code || "";
  const labelColumn = textValue(props.optionLabelColumn) || valueColumn;
  const descriptionColumn = textValue(props.optionDescriptionColumn);
  const fixed = staticLookupOptions(props.staticOptions).map(({ value, label }) => ({ value, label, row: {} as Record<string, unknown> }));
  return [...fixed, ...(optionsState?.rows ?? []).map((row) => {
    const label = displayText(row[labelColumn]) || displayText(row[valueColumn]);
    const description = descriptionColumn ? displayText(row[descriptionColumn]).trim() : "";
    return { value: displayText(row[valueColumn]), label: description ? `${label} · ${description}` : label, row };
  })];
};

/**
 * `optionsWhen`: seçenek satırı koşulu; `satir` seçenek satırıdır, diğer yollar sayfa kapsamından çözülür. Tutmayan satırlar
 * gizlenir; `keep` tutan satırlar (ör. geçerli değerin satırı) her zaman kalır. Koşul yoksa durum olduğu gibi döner.
 */
const filterOptionRows = (state: QueryState | undefined, condition: unknown, scope: PageScope, keep?: (row: Record<string, unknown>) => boolean): QueryState | undefined => {
  if (!state || typeof condition !== "string" || condition.trim() === "") return state;
  const rows = state.rows.filter((row) => keep?.(row) || conditionHolds(condition, { ...scope, satir: row }, true));
  return rows.length === state.rows.length ? state : { ...state, rows };
};

/** Tekrar deneme kimliği (`autoId`): yeni bir GUID (randomUUID yoksa rastgele baytlardan sürüm 4). */
const newRequestId = (): string => {
  const source = globalThis.crypto;
  if (typeof source?.randomUUID === "function") return source.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof source?.getRandomValues === "function") source.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const isAutoId = (input: ComponentDefinition | undefined) => input?.props?.autoId === true;
/** Görüntüleme kartındaki değerin metni: sayı ve tarih Türkçe biçimde, seçim seçeneğin etiketiyle; boşsa "—". */
const readOnlyFieldText = (raw: unknown, props: Record<string, unknown>, optionsState?: QueryState): string => {
  const inputType = textValue(props.inputType, "text");
  if (raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")) return "—";
  if (inputType === "checkbox") return raw === true || raw === "true" ? "Evet" : "Hayır";
  if (inputType === "select") {
    const option = selectOptions(props, optionsState).find((item) => item.value === String(raw));
    if (option && option.value !== "") return option.label;
  }
  if (inputType === "number") return Number.isFinite(Number(raw)) ? formatCell(Number(raw), "number") : String(raw);
  if (inputType === "date") return formatCell(raw, "date");
  return String(raw);
};

/** Seçeneğin görünen metni: "etiket · açıklama" (açıklama yoksa etiket). */
const optionText = (option: LookupOption) => (option.description ? `${option.label} · ${option.description}` : option.label);

/** İlk seçenek varsayılanı (`defaultFirst`) için girişin ilk boş olmayan seçeneği; seçenekler henüz yüklenmediyse null. */
const firstInputOption = (props: Record<string, unknown>, optionsState: QueryState | undefined): string | null => {
  if (optionsState?.loading) return null;
  const inputType = textValue(props.inputType, "text");
  const options = inputType === "lookup" ? lookupCandidates(props, optionsState, "", false) : inputType === "select" ? selectOptions(props, optionsState) : [];
  return firstChoiceValue(options);
};

/** Düğme simgeleri (`icon`): ör. detay panelinin "Aç" düğmesi. */
const BUTTON_ICONS: Record<string, LucideIcon> = { open: Maximize2, play: Play, "refresh-cw": RefreshCw };

/**
 * Kart `variant: "panel"` — eski liste ekranlarının sağ detay paneli (InventoryStockDetailPanel): üst satırda kod
 * (`description`), başlıktan önceki düğmeler ve `closeInput` verilmişse ✕ (o onay kutusunu kapatır); başlık (`title`);
 * rozet alt bileşenleri etiket satırında; diğer alt bileşenler (ör. sekmeler) gövdede; gövdeden sonraki düğmeler altlıkta.
 */
/** "A ·  · C" gibi bağlamaları boş çözülmüş " · " ile birleşik metinden boş parçaları atar ("A · C"). */
export function dropEmptyParts(text: string): string {
  return text.includes("·") ? text.split("·").map((part) => part.trim()).filter(Boolean).join(" · ") : text;
}

function DetailPanel({ component, title, code, style, runtime, render, closeInput, onSelectionClose, detailActions = [] }: {
  component: ComponentDefinition; title: string; code: string; style: CSSProperties; runtime?: PageRuntime;
  render: (child: ComponentDefinition) => ReactNode; closeInput: string; onSelectionClose?: () => void; detailActions?: ComponentDefinition[];
}) {
  const tags: ReactNode[] = [], body: ReactNode[] = [], footerActions: ReactNode[] = [];
  const actionRefs = new Map<string, HTMLButtonElement | null>();
  const metricProps = (child: ComponentDefinition): { label: string; value: string; subline?: string } | null => {
    if (child.type !== "metric" || !runtime || typeof child.props?.value !== "string" || child.props.value.includes("{{") && textValue(child.props.query)) return null;
    const raw = child.props.value as string;
    const lead = /^\s*(\{\{[^{}]*\}\})([\s\S]*)$/.exec(raw);
    const path = lead ? bindingPath(lead[1]) : null;
    const resolved = path ? resolvePath(runtime.scope, path) : raw;
    const rest = path && lead ? interpolate(lead[2], runtime.scope).replace(/\s+/g, " ").trim() : "";
    const format = child.props.format === "number" || child.props.format === "money" || child.props.format === "date" || child.props.format === "datetime" ? child.props.format : "text";
    let value = `${formatCell(typeof resolved === "object" && resolved !== null ? null : resolved, format)}${rest ? ` ${rest}` : ""}`.trim();
    let subline = textValue(child.props.description);
    if (/^\s*(?:b\s*:\s*borç\s*,?\s*a\s*:\s*alacak|borç\s*:\s*b\s*,?\s*alacak\s*:\s*a)/i.test(subline)) subline = "";
    const side = /\s+([BA])$/.exec(value);
    if (format === "money" && side) {
      value = value.slice(0, side.index).trim();
      subline = side[1] === "B" ? "Borç" : "Alacak";
    } else if (subline.includes("{{")) subline = interpolate(subline, runtime.scope).trim();
    return { label: textValue(child.props.title) || textValue(child.props.text) || "Gösterge", value: value || "—", ...(subline ? { subline } : {}) };
  };
  const projectedMetrics = (component.children ?? []).filter((child) => child.type === "metric" && componentVisible(child, runtime))
    .map((child) => ({ child, metric: metricProps(child) })).filter((entry): entry is { child: ComponentDefinition; metric: NonNullable<ReturnType<typeof metricProps>> } => entry.metric !== null);
  const metrics = projectedMetrics.slice(0, 2).map(({ metric }) => metric);
  const extraMetricFacts = projectedMetrics.slice(2).map(({ metric }) => ({ label: metric.label, value: metric.value }));
  const titledText = (component.children ?? []).filter((child) => child.type === "text" && textValue(child.props?.title).trim() !== "" && componentVisible(child, runtime));
  const textFacts = titledText.map((child) => ({ label: textValue(child.props?.title), value: runtime ? dropEmptyParts(interpolate(textValue(child.props?.text), runtime.scope)) || "—" : textValue(child.props?.text) || "—" }));
  const subtitleTable = runtime ? Object.values(runtime.topLevelById).find((item) => item.type === "dataTable" && item.props?.slot === "list") : undefined;
  const helperNotes = (component.children ?? []).filter((child) => child.type === "text" && textValue(child.props?.title).trim() === "" && componentVisible(child, runtime));
  const note = runtime ? helperNotes.map((child) => dropEmptyParts(interpolate(textValue(child.props?.text), runtime.scope))).filter(Boolean).join(" · ") : undefined;
  const contextFacts = runtime ? (component.children ?? []).filter((child) => child.type === "contextPanel" && componentVisible(child, runtime)).flatMap((child) => {
    const tableId = typeof child.props?.table === "string" ? child.props.table : subtitleTable?.id;
    const table = tableId ? runtime.tableById[tableId] : undefined;
    const row = table?.name ? runtime.selections[table.name] ?? null : null;
    const formats = parseColumnFormats(table?.props?.columnFormats);
    const labels = parseValueLabels(table?.props?.valueLabels);
    const units = pairMap(table?.props?.columnUnits);
    const fieldUnits = pairMap(child.props?.fieldUnits);
    return parseFieldList(child.props?.fields).map((field) => {
      const value = row ? labeledCell(labels, field.code, row[field.code], formats[field.code]) : "—";
      const unit = fieldUnits[field.code] || (row && units[field.code] ? displayText(row[units[field.code]]) : "");
      return { label: field.label, value: unit && value !== "—" ? `${value} ${unit}` : value };
    });
  }) : [];
  const factCards = (component.children ?? []).filter((child) => child.type === "formCard" && componentVisible(child, runtime));
  const formFacts = runtime ? factCards.flatMap((card) => {
    const inputs = idList(card.props?.inputs).map((id) => runtime.inputById[id]).filter((input): input is ComponentDefinition => Boolean(input));
    if (!inputs.length || !inputs.every((input) => input.props?.readOnly === true)) return [];
    return inputs.flatMap((input) => {
      if (!componentVisible(input, runtime)) return [];
      const props = bindProps(input.props ?? {}, runtime.scope);
      const optionsState = typeof props.optionsQuery === "string" ? runtime.states[runtime.queryNames[props.optionsQuery]] : undefined;
      const raw = runtime.inputValues[input.id] ?? props.defaultValue;
      const value = readOnlyFieldText(raw, props, optionsState);
      const rawLabel = textValue(props.label) || input.name || input.id;
      const percent = /\s*%$/.test(rawLabel);
      return [{ label: percent ? rawLabel.replace(/\s*%$/, "") : rawLabel, value: percent && value !== "—" ? `%${value}` : value }];
    });
  }) : [];
  const factCardIds = new Set(factCards.filter((card) => {
    const inputs = runtime ? idList(card.props?.inputs).map((id) => runtime.inputById[id]).filter((input): input is ComponentDefinition => Boolean(input)) : [];
    return inputs.length > 0 && inputs.every((input) => input.props?.readOnly === true);
  }).map((card) => card.id));
  const metricIds = new Set(projectedMetrics.map(({ child }) => child.id));
  const textFactIds = new Set(titledText.map((child) => child.id));
  const detailActionIds = new Set(idList(component.props?.actionIds, 40));
  const subtitleRow = subtitleTable?.name && runtime ? runtime.selections[subtitleTable.name] : null;
  const subtitleLabels = parseValueLabels(subtitleTable?.props?.valueLabels);
  const subtitleFields = idList(component.props?.subtitleFields, 12);
  const subtitle = runtime && subtitleRow && subtitleFields.length > 0
    ? dropEmptyParts(subtitleFields.map((field) => labeledCell(subtitleLabels, field, subtitleRow[field], undefined)).filter((part) => part !== "—").join(" · "))
    : code;
  const opening = (child: ComponentDefinition) => child.type === "button" && (
    child.props?.icon === "open" || (child.props?.actionType === "page" && child.props?.target === "newTab" && /^(kartı aç|aç)$/i.test(textValue(child.props?.text ?? child.props?.label).trim()))
  );
  const navigable = (child: ComponentDefinition) => child.type === "button" && child.props?.actionType === "page";
  const openChild = (component.children ?? []).find(opening);
  const renderFooterAction = (button: ComponentDefinition) => {
    const props = runtime ? bindProps(button.props ?? {}, runtime.scope) : button.props ?? {};
    const rawLabel = textValue(props.text ?? props.label);
    const label = rawLabel.replace(/[›»]+\s*$/, "").trim();
    return render({ ...button, props: { ...button.props, _renderInDetail: true, ...(props.label != null ? { label } : { text: label }) } });
  };
  const trigger = (id: string) => { const button = actionRefs.get(id); if (button && !button.disabled) button.click(); };
  for (const child of component.children ?? []) {
    if (child.type === "badge") tags.push(render(child));
    else if (metricIds.has(child.id)) continue;
    else if (textFactIds.has(child.id) || helperNotes.some((item) => item.id === child.id) || child.type === "contextPanel") continue;
    else if (child.type === "button" && child === openChild) {
      if (!componentVisible(child, runtime)) continue;
      continue;
    }
    else if (navigable(child)) {
      if (!componentVisible(child, runtime)) continue;
      footerActions.push(renderFooterAction(child));
    }
    else if (factCardIds.has(child.id)) continue;
    else if (child.type === "button") footerActions.push(renderFooterAction(child));
    else body.push(render(child.type === "contextPanel" ? { ...child, props: { ...child.props, detailFacts: true } } : child));
  }
  // Alt komutlar `actionIds` sırasıyla dizilir (sayfadaki bileşen sırasıyla değil).
  const selectedActions = [...detailActionIds].map((id) => detailActions.find((action) => action.id === id)).filter((action): action is ComponentDefinition => Boolean(action));
  for (const action of selectedActions) {
    if (action.type !== "button" || !componentVisible(action, runtime)) continue;
    const props = runtime ? bindProps(action.props ?? {}, runtime.scope) : action.props ?? {};
    const actionText = textValue(props.text ?? props.label).replace(/[›»]+\s*$/, "").trim();
    if (actionText) footerActions.push(renderFooterAction(action));
  }
  const canClose = (!!runtime && !!closeInput && closeInput in runtime.inputById) || !!onSelectionClose;
  const onOpen = openChild ? () => trigger(openChild.id) : undefined;
  const openAction = openChild && runtime?.buttonAction(openChild);
  const openDisabled = !!openChild && (componentDisabled(openChild, runtime) || !runtime || !openAction || operationBlocked(openAction, runtime) || !actionAllowed(openAction, runtime.rights));
  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" && !event.defaultPrevented && onOpen && actionRefs.get(openChild!.id) && !actionRefs.get(openChild!.id)!.disabled) { event.preventDefault(); event.stopPropagation(); onOpen(); }
  };
  // The original rendered action owns all navigation, visibility, permission and disabled behavior.
  const wiredActions = (component.children ?? []).filter((item) => item.type === "button" && item === openChild && componentVisible(item, runtime)).map((child) => {
    return <span key={child.id} hidden ref={(element) => { actionRefs.set(child.id, element?.querySelector("button") ?? null); }} onClick={(event) => event.stopPropagation()}>{render(child)}</span>;
  });
  return <RecordDetailPanel
    ariaLabel={title || "Kayıt ayrıntısı"}
    className="tenant-page-detail"
    code={code || undefined}
    kind={textValue(component.props?.kind) || undefined}
    subtitle={subtitle || undefined}
    title={title}
    tags={tags.some(Boolean) ? tags : undefined}
    showClose={canClose}
    onClose={() => { if (runtime && closeInput && closeInput in runtime.inputById) runtime.setInput(closeInput, false); else onSelectionClose?.(); }}
    onOpen={onOpen}
    openDisabled={openDisabled}
    onKeyDown={onKeyDown}
    metrics={metrics}
    facts={[...extraMetricFacts, ...contextFacts, ...textFacts, ...formFacts]}
    note={note || undefined}
    tabIndex={onOpen ? 0 : undefined}
    actions={footerActions.length > 0 ? footerActions : undefined}
    style={style}>
    {wiredActions}
    {body}
  </RecordDetailPanel>;
}

/** Durum şeridi (simgeli uyarı) simgeleri; sunucudaki AlertIcons ile aynı küme. */
const ALERT_STRIP_ICONS: Record<string, LucideIcon> = { shield: ShieldCheck, shieldAlert: ShieldAlert, check: CheckCircle2, alert: AlertTriangle, info: Info };

/** Tek satır süzgeç diziliminde onay kutusunu düz anahtar düğmesi olarak çizen simgeler (`icon`); simgesiz onay kutusu çiptir. */
const INLINE_TOGGLE_ICONS: Record<string, LucideIcon> = { panel: PanelRight, archive: Archive, eye: Eye, filter: Filter };

/**
 * `inline`: giriş, tek satırlık süzgeç diziliminde (form kartı `layout: "inline"`) eski liste araç satırının görünümüyle çizilir —
 * yer tutuculu metin girişi büyüteçli arama kutusu (`list-v2-search`), arama kutusu (lookup) açılır liste, onay kutusu çip
 * (`list-v2-chip`; `description` sayaç olur) ya da `icon` verilmişse düz anahtar düğmesi (eski "Detay paneli" düğmesi).
 */
export function PageInput({ component, props, raw, onChange, optionsState, style, error, disabled = false, onBlur, lookup, inline = false, lockedReason, trailingUnit, customerCodeSeries, customerCardField, presentation }: {
  component: ComponentDefinition; props: Record<string, unknown>; raw: InputRaw; onChange: (value: InputRaw) => void;
  optionsState?: QueryState; style: CSSProperties; error?: string; disabled?: boolean; onBlur?: () => void; lookup?: LookupBinding;
  inline?: boolean;
  /** Kayıt kartı: kilitli alanın nedeni; sarmalayıcı ve denetim `title`'ında (ipucu) gösterilir. Verilmezse çizim değişmez. */
  lockedReason?: string;
  trailingUnit?: string;
  customerCodeSeries?: PageRuntime["customerCodeSeries"];
  customerCardField?: "group" | "parent" | "recipient-alias";
  presentation?: { help: string; switch?: boolean };
}) {
  const inputType = textValue(props.inputType, "text");
  const label = textValue(props.label);
  const inputId = `page-input-${component.id}`;
  const searchableErrorId = useId();
  const descriptionId = presentation?.help ? searchableErrorId + "-help" : undefined;
  // Zorunlu giriş (required veya tutan requiredWhen) etiketin ardında "*" ile işaretlenir (CSS ::after; erişilebilir ad değişmez).
  const requiredClass = props.required === true && inputType !== "checkbox" ? " is-required" : "";
  if (inputType === "lookup" && component[customerLedgerPresentation] === "picker" && lookup) {
    return <div className="tenant-page-input tenant-page-input-lookup" style={style} onBlur={onBlur}>
      <CustomerLedgerPicker inputId={inputId} label={label} raw={typeof raw === "string" ? raw : ""}
        placeholder={textValue(props.placeholder)} disabled={disabled} allowClear={props.allowClear === true} {...lookup} />
      {error && <small className="tenant-page-input-error" role="alert">{error}</small>}
    </div>;
  }
  if (inputType === "lookup" && customerCardField === "parent" && lookup) {
    return <div className={"tenant-page-input tenant-page-input-lookup" + (error ? " is-invalid" : "")} style={style} onBlur={onBlur}>
      <CustomerParentCompanyPicker inputId={inputId} label={label} raw={typeof raw === "string" ? raw : ""}
        placeholder={textValue(props.placeholder)} disabled={disabled} allowClear={props.allowClear === true} {...lookup} />
      {error && <small className="tenant-page-input-error" role="alert">{error}</small>}
    </div>;
  }
  if (inputType === "lookup") {
    // Arama kutusu yalnız `required` kuralını destekler; bulanıklaşma sarmalayıcıda yakalanır (doğrulama iletisi için).
    return <div className={`tenant-page-input tenant-page-input-lookup${requiredClass}${error ? " is-invalid" : ""}`} style={style} onBlur={onBlur}>
      <LookupInput inputId={inputId} label={label} raw={typeof raw === "string" ? raw : ""} placeholder={textValue(props.placeholder)}
        allowClear={props.allowClear === true} disabled={disabled} options={lookup?.options ?? []} loading={lookup?.loading ?? false}
        error={lookup?.error} selected={lookup?.selected} onChange={(value, row, chosenLabel) => (lookup ? lookup.onChange(value, row, chosenLabel) : onChange(value))}
        onSearch={(text) => lookup?.onSearch(text)} appearance={inline || customerCardField === "group" ? "select" : "search"} />
      {error && <small className="tenant-page-input-error" role="alert">{error}</small>}
    </div>;
  }
  const rules = inputRules(props);
  const invalid = !!error;
  // Erişilebilir ad sarmalayan etiketten de gelir; `aria-label` onu etiket ağacını izlemeyen araçlar (ve tarih girişinin
  // parçalı denetimi) için de açık kılar.
  const locked = disabled && lockedReason ? lockedReason : undefined;
  const common = { id: inputId, required: rules.required || undefined, "aria-invalid": invalid || undefined, "aria-label": label || undefined, "aria-description": trailingUnit, "aria-describedby": descriptionId, onBlur, title: locked };
  const limit = (value: number | string | undefined) =>
    value === undefined ? undefined : inputType === "number" ? (typeof value === "number" ? value : undefined) : inputType === "date" ? (typeof value === "string" ? value : undefined) : undefined;
  let control;
  if (inputType === "checkbox") {
    control = <input {...common} type="checkbox" role={presentation?.switch ? "switch" : undefined} checked={raw === true} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />;
  } else if (inputType === "select" && props.searchable === true) {
    const choices = selectOptions(props, optionsState);
    return <div className={`tenant-page-input tenant-page-input-lookup tenant-page-input-searchable${requiredClass}${invalid ? " is-invalid" : ""}`} style={style}>
      <SearchableSelect inputId={inputId} label={label} value={typeof raw === "string" ? raw : ""} choices={choices}
        emptyLabel={optionsState && neverRan(optionsState) && !optionsState.loading ? MANUAL_QUERY_IDLE : choices.find((option) => option.value === "")?.label || "Seçin"} loading={Boolean(optionsState?.loading)}
        disabled={disabled} required={rules.required} invalid={invalid} describedBy={error ? searchableErrorId : undefined} title={locked} onBlur={onBlur} allowCustom={props.allowCustom === true} allowClear={props._showSelectClear !== false} onChange={(next) => onChange(next)} />
      {optionsState?.error && <QueryError message={optionsState.error} />}
      {error && <small id={searchableErrorId} className="tenant-page-input-error" role="alert">{error}</small>}
    </div>;
  } else if (inputType === "select") {
    const options = selectOptions(props, optionsState);
    const current = typeof raw === "string" ? raw : "";
    // Seçeneklerde olmayan geçerli değer (ör. listeden kaldırılmış kategori) silinmez; kendi seçeneğiyle gösterilir.
    const orphan = current !== "" && !optionsState?.loading && !options.some((option) => option.value === current);
    // Boş değerli bir sabit seçenek (ör. "=Türkiye (varsayılan)") varsa "Seçin" eklenmez: boş değer tek seçenekle gösterilir.
    const loading = Boolean(optionsState?.loading);
    const ownEmpty = !loading && options.find((option) => option.value === "");
    const hasDomainEmpty = ownEmpty && !isSelectPrompt(ownEmpty.label);
    const canClear = !rules.required && current !== "" && !loading;
    control = <select {...common} value={current} disabled={disabled || loading} onChange={(event) => onChange(event.target.value)}>
      {!hasDomainEmpty && <option value="" hidden={!canClear} disabled={!canClear}>{loading ? "Yükleniyor…" : canClear ? "Seçimi temizle" : ownEmpty ? ownEmpty.label || "Seçin" : "Seçin"}</option>}
      {options.filter((option) => option.value !== "" || hasDomainEmpty).map((option, index) => <option key={`${index}-${option.value}`} value={option.value}>{option.label}</option>)}
      {orphan && <option value={current}>{current}</option>}
    </select>;
  } else if (inputType === "text" && props.multiline === true) {
    // Çok satırlı metin (`multiline`, ör. not alanı): aynı kurallar, satır sonları korunur.
    control = <textarea {...common} rows={3} disabled={disabled} maxLength={rules.maxLength}
      placeholder={textValue(props.placeholder)} value={typeof raw === "string" ? raw : ""} onChange={(event) => onChange(applyTyping(rules, event.target.value))} />;
  } else if (inputType === "date") {
    control = <DateInput id={common.id} aria-label={common["aria-label"]} aria-invalid={common["aria-invalid"]} aria-describedby={descriptionId} required={rules.required || undefined} onBlur={onBlur} title={locked} disabled={disabled} min={typeof rules.min === "string" ? rules.min : undefined} max={typeof rules.max === "string" ? rules.max : undefined}
      placeholder={textValue(props.placeholder) || undefined} value={typeof raw === "string" ? raw : ""} onChange={(iso) => onChange(applyTyping(rules, iso))} />;
  } else {
    const htmlType = inputType === "number" || inputType === "date" ? inputType : inputType === "datetime" ? "datetime-local" : "text";
    // Tarih + saat girişi kaynaktan gelen ISO değeri yerel saatle gösterir; ham değer kullanıcı değiştirene kadar ISO kalır.
    const mask = htmlType === "text" ? rules.mask : undefined;
    const shown = typeof raw !== "string" ? "" : inputType === "datetime" ? toLocalInputText(raw) : mask ? maskText(mask, raw) : raw;
    // Maskeli giriş (`mask: "iban"`): değer boşluksuz saklanır, ekranda gruplanır; `maxLength` boşluksuz değere uygulanır
    // (applyTyping keser), bu yüzden gruplu metne tarayıcı sınırı konmaz — boşluklu ya da küçük harfli yapıştırma kesilmez.
    const changeMasked = (target: HTMLInputElement) => {
      const before = target.value.slice(0, target.selectionStart ?? target.value.length);
      const next = applyTyping(rules, target.value);
      onChange(next);
      const caret = maskedCaret(mask!, Math.min(applyTyping({ ...rules, maxLength: undefined }, before).length, next.length));
      const place = () => { if (document.activeElement === target) target.setSelectionRange(caret, caret); };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(place); else setTimeout(place, 0);
    };
    control = <input {...common} type={htmlType} disabled={disabled}
      step={inputType === "number" ? rules.step ?? "any" : undefined} min={limit(rules.min)} max={limit(rules.max)}
      maxLength={htmlType === "text" && !mask ? rules.maxLength : undefined} inputMode={mask ? "text" : undefined} autoCapitalize={mask ? "characters" : undefined}
      placeholder={textValue(props.placeholder)} value={shown} onChange={(event) => (mask ? changeMasked(event.target) : onChange(applyTyping(rules, event.target.value)))} />;
  }
  if (customerCodeSeries && inputType === "text" && props.multiline !== true && !inline) {
    const hintId = searchableErrorId + "-series";
    return <div className={`tenant-page-input tenant-page-input-text tenant-customer-code-series${requiredClass}${invalid ? " is-invalid" : ""}`} style={style} title={locked}>
      <span className="tenant-customer-code-series-label">{label}</span>
      <div className="tenant-customer-code-series-group" role="group" aria-label={label}>
        {control}
        <button type="button" className="tenant-customer-code-series-button" onClick={customerCodeSeries.suggest}
          disabled={customerCodeSeries.pending || disabled} aria-busy={customerCodeSeries.pending || undefined} aria-describedby={hintId}>
          <Hash size={14} aria-hidden="true" />
          {customerCodeSeries.pending ? "Kod aranıyor…" : "Otomatik kod"}
        </button>
      </div>
      <small id={hintId} className="tenant-page-disabled-reason">Seri önekini yazın (ör. 120).</small>
      {error && <small className="tenant-page-input-error" role="alert">{error}</small>}
      {customerCodeSeries.error && <small role="alert" className="tenant-page-field-error">{customerCodeSeries.error}</small>}
    </div>;
  }
  // Etiket girişi sarar ve `htmlFor` taşımaz: açık tutulan sekmelerde aynı bileşen kimliği (`page-input-kod`) birden çok sayfada
  // bulunabilir; `for` belgedeki ilk kimliğe (gizli sekmedeki girişe) gider ve görünen giriş adsız kalırdı.
  let field = <label>{label && <span>{label}</span>}{trailingUnit
    ? <span className="stock-price-amount">{control}<span className="stock-price-unit" aria-hidden="true">{trailingUnit}</span></span>
    : control}</label>;
  if (inline && inputType === "checkbox") {
    const Icon = INLINE_TOGGLE_ICONS[textValue(props.icon)];
    const count = textValue(props.description);
    const active = raw === true ? " is-active" : "";
    field = Icon
      ? <label className={`tenant-page-toggle${active}`}>{control}<Icon size={15} aria-hidden="true" /><span>{label}</span></label>
      : <label className={`list-v2-chip${active}`}>{control}<span>{label}</span>
        {count && <>{" "}<span className="list-v2-chip-count">{count}</span></>}</label>;
  } else if (inline && inputType === "text" && textValue(props.placeholder)) {
    field = <label className="list-v2-search"><Search size={16} aria-hidden="true" />{label && <span>{label}</span>}{control}</label>;
  } else if (inline) {
    field = <label className="list-v2-filter">{label && <span>{label}</span>}{control}</label>;
  }
  // Hazır değerler (`presets`: "değer=Etiket", ör. olasılık %10…%90): girişin altında bitişik düğmeler; seçili olan basılı görünür.
  const presets = !inline && (inputType === "text" || inputType === "number") ? parsePresets(props.presets) : [];
  return <div className={`tenant-page-input tenant-page-input-${inputType}${props.multiline === true ? " tenant-page-input-multiline" : ""}${requiredClass}${invalid ? " is-invalid" : ""}${locked ? " is-locked" : ""}${customerCardField === "recipient-alias" ? " customer-card-recipient-alias" : ""}`} style={style} title={locked}>
    {field}
    {descriptionId && <small id={descriptionId} className="tenant-page-field-help">{presentation?.help}</small>}
    {presets.length > 0 && <div className="tenant-page-presets" role="group" aria-label={label ? `${label}: hazır değerler` : "Hazır değerler"}>
      {presets.map((preset) => <button key={preset.value} type="button" disabled={disabled} aria-pressed={String(raw ?? "") === preset.value}
        onClick={() => onChange(preset.value)}>{preset.label}</button>)}
    </div>}
    {inputType === "select" && optionsState?.error && <QueryError message={optionsState.error} />}
    {error && <small className="tenant-page-input-error" role="alert">{error}</small>}
  </div>;
}

/** Sayfa parametresinin istediği sekme: 0'dan başlayan sıra ya da sekme etiketi (büyük/küçük harf duyarsız); yoksa null. */
function requestedTabIndex(tabs: { label: string }[], requested: string): number | null {
  const text = requested.trim();
  if (/^\d+$/.test(text)) { const index = Number(text); return index < tabs.length ? index : null; }
  const needle = text.toLocaleLowerCase("tr-TR");
  const index = tabs.findIndex((tab) => tab.label.trim().toLocaleLowerCase("tr-TR") === needle);
  return index >= 0 ? index : null;
}

/** `presets` öğeleri ("değer=Etiket"); bozuk öğe atlanır. */
function parsePresets(value: unknown): { value: string; label: string }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (typeof item !== "string") return [];
    const at = item.indexOf("=");
    if (at < 1 || at === item.length - 1) return [];
    return [{ value: item.slice(0, at), label: item.slice(at + 1) }];
  });
}

/** `requiredWhen` koşulu tutan giriş zorunludur (ör. yalnız kayıtlı kart düzenlenirken); kural `required` gibi uygulanır. */
const withConditionalRequired = (props: Record<string, unknown>, raw: Record<string, unknown> | undefined, scope: PageScope) =>
  props.required !== true && conditionHolds(raw?.requiredWhen, scope, false) ? { ...props, required: true } : props;

function isAttendanceEmployeeLookup(component: ComponentDefinition, props: Record<string, unknown>) {
  return component.id === "kayitPersoneli" && props.inputType === "lookup" && props.optionsQuery === "kayitPersonelleri" && props.slot === "dialog";
}

function renderPageInput(component: ComponentDefinition, boundProps: Record<string, unknown>, style: CSSProperties, runtime?: PageRuntime, inline = false,
  lockedReason?: string, trailingUnit?: string, presentation?: { help: string; switch?: boolean }) {
  // `hidden`: giriş hiç çizilmez, değeri (varsayılan ve sayfa parametresi bağlaması dahil) kapsamda kalır.
  if (!componentVisible(component, runtime) || component.props?.hidden === true) return null;
  if (runtime?.stockCardEditorHeader && component.id === "kartTuru") {
    const kind = runtime.inputValues.kartTuru;
    return <label className="tenant-page-input" style={style}>Kart türü
      <input id="page-input-kartTuru" type="text" readOnly value={kind === "Service" ? "Hizmet" : kind === "Goods" ? "Mal" : ""} />
    </label>;
  }
  const requiredProps = runtime ? withConditionalRequired(boundProps, component.props, runtime.scope) : boundProps;
  const searchableStockField = runtime?.stockCardSelectStandard === true;
  const searchableCountry = runtime?.customerCardStandard && component.id === "ulke";
  const props = requiredProps.inputType === "select" && (searchableStockField || searchableCountry)
    ? { ...requiredProps, searchable: true, _showSelectClear: !searchableStockField || requiredProps.defaultFirst !== true || Boolean(requiredProps.defaultOptionWhen) } : requiredProps;
  // İstemci doğrulama iletisi sunucunun alan hatasından önce gelir.
  const error = runtime ? runtime.validationErrors[component.id] ?? (component.name ? runtime.inputErrors[component.name] : undefined) : undefined;
  const series = component.id === "kod" ? runtime?.customerCodeSeries : undefined;
  const customerCardField = runtime?.customerCardStandard
    ? component.id === "cariGrubu" ? "group" : component.id === "anaFirma" ? "parent"
      : component.id === "eFaturaEtiketi" ? "recipient-alias" : undefined
    : undefined;
  // An unmodified primary country means the real Türkiye default; only the district needs a province first.
  const addressPrerequisite = runtime?.customerCardStandard && component.id === "ilce" && !textValue(runtime.inputValues.il).trim()
    ? "Önce il seçin." : undefined;
  if (runtime?.hrLeaveEmployeeFilter && component.id === "personelSecimi"
    && props.inputType === "lookup" && props.optionsQuery === "suzgecPersonelleri") {
    return <EmployeeFilterPicker key={component.id} inputId={`page-input-${component.id}`} label={textValue(props.label)}
      value={textValue(runtime.inputValues[component.id])} placeholder={textValue(props.placeholder)}
      disabled={componentDisabled(component, runtime) || !runtime.queryAllowed("suzgecPersonelleri")}
      lookup={runtime.lookupFor(component, props)} />;
  }
  if (runtime?.attendanceStandard && isAttendanceEmployeeLookup(component, props)) {
    const lookup = runtime.lookupFor(component, props);
    const id = `page-input-${component.id}`;
    const errorId = `${id}-error`;
    const label = textValue(props.label);
    const required = props.required === true;
    const disabled = componentDisabled(component, runtime) || !runtime.queryAllowed("kayitPersonelleri");
    return <div key={component.id} data-dialog-initial-focus className={`tenant-page-input tenant-page-input-lookup attendance-employee-field${required ? " is-required" : ""}${error ? " is-invalid" : ""}`}
      style={style} onBlur={() => runtime.blurInput(component.id)}>
      <label htmlFor={id}><span>{label}</span></label>
      <SearchableRecordPicker id={id} triggerLabel={label} title="Personel seçin" placeholder={textValue(props.placeholder)}
        searchPlaceholder="Personel kodu veya adı" emptyMessage="Personel bulunamadı."
        options={lookup.options.map((option) => ({ id: option.value, label: [option.description, option.label].filter(Boolean).join(" · ") }))}
        selectedId={textValue(runtime.inputValues[component.id])} selectedLabel={lookup.selected?.label}
        required={required} disabled={disabled} describedBy={error ? errorId : undefined} modalKeyboard serverFiltered
        loading={lookup.loading} error={lookup.error} onSearchChange={lookup.onSearch}
        onSelect={(value) => {
          const option = lookup.options.find((item) => item.value === value);
          if (!disabled && !lookup.loading && !lookup.error && option) lookup.onChange(option.value, option.row, option.label);
        }} />
      {error && <small id={errorId} className="tenant-page-input-error" role="alert">{error}</small>}
    </div>;
  }
  if (runtime?.stockLedgerChart && props.inputType === "text" && isStockLedgerCode(component.id)) {
    const chart = runtime.stockLedgerChart;
    const disabled = componentDisabled(component, runtime) || !chart.editable;
    return <StockLedgerAccountField key={component.id} id={`page-input-${component.id}`} label={textValue(props.label)}
      value={textValue(runtime.inputValues[component.id])} style={style} error={error} disabled={disabled}
      disabledReason={lockedReason ?? (disabled ? disabledReasonOf(component, props, runtime) : undefined)}
      load={chart.load} onBlur={() => runtime.blurInput(component.id)}
      onChange={(value) => { if (!disabled) runtime.changeInput(component.id, value); }} />;
  }
  return <PageInput key={component.id} component={component} props={props} style={style}
    raw={runtime?.inputValues[component.id] ?? ""} onChange={(next) => { if (!(component.props?.readOnly === true)) runtime?.changeInput(component.id, next); }}
    error={error} disabled={componentDisabled(component, runtime) || Boolean(addressPrerequisite)} onBlur={runtime ? () => runtime.blurInput(component.id) : undefined}
    optionsState={runtime ? runtime.inputOptions(component) : undefined}
    lookup={runtime && textValue(props.inputType, "text") === "lookup" ? runtime.lookupFor(component, props) : undefined} inline={inline} lockedReason={lockedReason ?? addressPrerequisite} trailingUnit={trailingUnit} customerCodeSeries={series} customerCardField={customerCardField} presentation={presentation} />;
}

/**
 * Kayıt kartında kilitli alanın ipucu: `disabledWhen` tutuyorsa ya da alan `readOnly` ise alanın `disabledReason`'ı
 * (ör. "Kayıt kodu değiştirilemez."), yalnız görüntüleme kipi kilitliyorsa onun nedeni; kilitli değilse ya da neden yoksa boş.
 */
function lockedReason(component: ComponentDefinition, boundProps: Record<string, unknown>, runtime: PageRuntime): string | undefined {
  if (!componentDisabled(component, runtime)) return undefined;
  const own = conditionHolds(component.props?.disabledWhen, runtime.scope, false) || component.props?.readOnly === true;
  return (own ? textValue(boundProps.disabledReason).trim() : runtime.readOnly ? VIEW_MODE_REASON : "") || undefined;
}

/** Sayfa düğmesi (üst düzeyde ya da kayıt özetinin sağında): eylemli düğme, iş akışı ya da pasif düğme. */
function renderPageButton(component: ComponentDefinition, props: Record<string, unknown>, style: CSSProperties, token: string, pageCode: string, runtime?: PageRuntime, plusOnly = false): ReactNode {
  const text = textValue(props.text ?? props.label);
  const title = textValue(props.title);
  const disabled = componentDisabled(component, runtime);
  const reason = disabled ? disabledReasonOf(component, props, runtime) : "";
  const workflow = props.actionType === "workflow" && typeof props.workflowId === "string";
  const danger = props.variant === "danger" || /(?:^|\s)(sil|iptal et|pasife al)$/i.test(text.trim());
  const action = runtime?.buttonAction(component);
  return <div className="tenant-page-action" style={style} key={component.id}>
    {runtime && action && action.type !== "workflow"
      ? <QueryActionButton component={component} props={props} iconLabel={plusOnly ? text || title || "Yeni kategori" : undefined} label={plusOnly ? <Plus size={16} aria-hidden="true" /> : BUTTON_ICONS[textValue(props.icon)] ? <>{createElement(BUTTON_ICONS[textValue(props.icon)], { size: 13, "aria-hidden": true })}<span>{text || title || "Eylem"}</span></> : text || title || "Eylem"} runtime={runtime} disabled={disabled} disabledReason={reason} />
      : workflow && !disabled
        ? <TenantWorkflowAction token={token} workflowId={props.workflowId as string} title={text || title || "İş akışını başlat"} pageCode={pageCode} componentId={component.id} />
        : <>
          <button className={`tenant-page-button is-secondary${danger ? " is-danger" : ""}`} type="button" disabled title={reason || undefined}>{text || title || (workflow ? "İş akışını başlat" : "Eylem")}</button>
          {reason && <small className="tenant-page-disabled-reason">{reason}</small>}
        </>}
  </div>;
}

/** `rowOpenAction` düğmesinin çalışabileceği eylemler (satıra çift tıklama / Enter). */
const ROW_OPEN_ACTIONS = new Set<ButtonAction["type"]>(["setInput", "navigate", "openDialog", "query"]);

/** Tuval modunda bileşenin önüne görünmez bir işaretçi koyar (`<template>` yerleşime girmez); normal modda çocuğu olduğu gibi döner. */
function Anchored({ id, children }: { id: string; children: ReactNode }): ReactNode {
  const canvas = useContext(CanvasAnchorContext);
  if (!canvas || children === null || children === undefined) return children;
  return <>{createElement("template", { [ANCHOR_ATTRIBUTE]: id })}{children}</>;
}

/** Tuval modunda yalnız işaretçiyi çizer: kendi `renderComponent`'i olmayan öğelerin (kabuğa taşınan düğme ve arama) önüne konur. */
function AnchorMark({ id }: { id: string }): ReactNode {
  const canvas = useContext(CanvasAnchorContext);
  return canvas ? createElement("template", { [ANCHOR_ATTRIBUTE]: id }) : null;
}

/** Bilgi kutusu ve kartın `items` özelliği: yalnız metinler, en fazla 40. */
const boxItemList = (raw: unknown): string[] => Array.isArray(raw) ? raw.filter((item): item is string => typeof item === "string" && item.trim() !== "").slice(0, 40) : [];

const RECORD_KEY_ROOT = /^\s*\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\./;

/**
 * Kayıt kartının sekme blokları: bölüm kendi kutusuna göre kolon azaltır ve kayıt sorgusu yüklenirken iskelet gösterir
 * (yeni kayıtta göstermez); satır tablosu yeni kayıtta çizilmez. Kayıt sorgusu bölümün `recordKey`'inden (`{{X.rows[0].k}}`,
 * X sorgu adı ya da kimliği) bulunur; `recordKey`'i olmayan bölüm ilk bölümün sorgusunu izler.
 */
function recordBlockRuntime(layout: ReturnType<typeof layoutRecordTemplate<ComponentDefinition>>, isNew: boolean, queries: PageQueryDefinition[],
  stateOf: (queryId: string) => QueryState | undefined, pageName: string): NonNullable<PageRuntime["record"]> {
  const blocks = layout.tabList.flatMap((tab) => tab.blocks);
  const sections = blocks.filter((block) => block.type === "formCard");
  const queryOf = (section: ComponentDefinition | undefined) => {
    const root = RECORD_KEY_ROOT.exec(textValue(section?.props?.recordKey))?.[1];
    return root ? queries.find((query) => query.name === root) ?? queries.find((query) => query.id === root) : undefined;
  };
  const pageQuery = queryOf(sections.find((section) => RECORD_KEY_ROOT.test(textValue(section.props?.recordKey))));
  return {
    isNew,
    newTitle: /^yeni\s/i.test(pageName.trim()) ? pageName.trim() : `Yeni ${pageName.trim()}`.trim(),
    blockIds: new Set(blocks.map((block) => block.id)),
    block: (component, draw) => {
      if (component.type === "formCard") {
        const columns = component.props?.columns === 1 || component.props?.columns === 3 ? component.props.columns : 2;
        const query = queryOf(component) ?? pageQuery;
        // İskelet yalnız ilk yüklemede: yeniden çalışmada (Kaydet, yenileme) satırlar korunur, bölüm gizlenmez, sayfa zıplamaz.
        const state = query ? stateOf(query.id) : undefined;
        const loading = !isNew && state?.loading === true && state.ran !== true;
        return <RecordSection columns={columns} fieldCount={idList(component.props?.inputs).length} loading={loading}>{draw()}</RecordSection>;
      }
      if (component.type === "dataTable") return <RecordLines title={textValue(component.props?.title)} isNew={isNew} render={draw} />;
      return draw();
    },
  };
}

function renderComponent(component: ComponentDefinition, forms: EmbeddedForm[], token: string, pageCode: string, runtime?: PageRuntime, onSelectionClose?: () => void, detailActions?: ComponentDefinition[], gridReport?: { summary: ReactNode }): ReactNode {
  const body = renderComponentBody(component, forms, token, pageCode, runtime, onSelectionClose, detailActions, gridReport);
  return body === null || body === undefined ? body : <Anchored key={component.id} id={component.id}>{body}</Anchored>;
}

/** `newTitleWhen` ("Başlık=koşul"): koşulu tutan ilk başlık, yeni kayıtta "Yeni <sayfa adı>" yerine yazılır. */
function conditionalNewTitle(value: unknown, scope: PageScope): string | undefined {
  return idList(value, 4).map((item) => ({ title: item.slice(0, item.indexOf("=")).trim(), when: item.slice(item.indexOf("=") + 1).trim() }))
    .find((item) => item.title && conditionHolds(item.when, scope, false))?.title;
}

/** The built-in run's unsaved results are a local preview, not the paged run history. */
function isDepreciationRunPreview(component: ComponentDefinition, query: PageQueryDefinition | undefined) {
  const props = component.props;
  return component.id === "kaydedilecekTablo" && component.name === component.id
    && props?.slot === "item" && props.query === "onizleme"
    && query?.kind === "read" && query.operation === "duranVarlik.amortisman.topluOnizleme"
    && Object.keys(props).every(key => ["title", "query", "columns", "columnLabels", "columnFormats", "totals", "emptyText", "slot"].includes(key));
}

function renderComponentBody(component: ComponentDefinition, forms: EmbeddedForm[], token: string, pageCode: string, runtime?: PageRuntime, onSelectionClose?: () => void, detailActions: ComponentDefinition[] = [], gridReport?: { summary: ReactNode }): ReactNode {
  // `visibleWhen` her şeyden önce uygulanır (formCard, sekmeler ve iç içe bileşenler dahil).
  if (!componentVisible(component, runtime)) return null;
  const props = runtime ? bindProps(component.props ?? {}, runtime.scope) : component.props ?? {};
  const baseStyle = runtime?.unplaced?.has(component.id) ? withoutWidth(visualStyle(component.type, props))
    : withConditionalWidth(visualStyle(component.type, props), component.props?.widthWhen, runtime?.scope);
  const alignable = component.type === "heading" || component.type === "text" || component.type === "label" || component.type === "section";
  const style: CSSProperties = alignable && props.textAlign === "center" ? { ...baseStyle, textAlign: "center" } : baseStyle;
  const title = textValue(props.title);
  const text = textValue(props.text ?? props.label);
  const description = textValue(props.description);
  const value = textValue(props.value);
  const children = (component.children ?? []).map((child) => renderComponent(child, forms, token, pageCode, runtime));

  switch (component.type) {
    // `pageTitle`: başlık sayfa üst bilgisinde (h1) çizilir, gövdede tekrarlanmaz.
    case "heading": return runtime && component.props?.pageTitle === true ? null : <h2 key={component.id} className="tenant-page-heading" style={style}>{title || text}</h2>;
    // `parts`: boş bağlamalı parçalar (etiketleri ve ayraçlarıyla) düşer; varsa `text` yerine çizilir.
    case "text": return <p key={component.id} className="tenant-page-text" style={style}>{runtime && Array.isArray(component.props?.parts) ? joinTextParts(component.props.parts, runtime.scope) : text || description}</p>;
    case "label": return <p key={component.id} className="tenant-page-text tenant-page-label" style={style}>{text}</p>;
    case "input": return runtime?.ownedInputs.has(component.id) ? null : renderPageInput(component, props, style, runtime);
    case "formCard": {
      const leaveFilterForm = runtime?.hrLeaveEmployeeFilter && component.id === "suzgecSecimleri";
      const columns = leaveFilterForm ? 1 : props.columns === 1 || props.columns === 3 ? props.columns : 2;
      const customerBank = component.id === "muhasebeKarti" ? runtime?.customerBank : undefined;
      const bank = customerBank?.access.state.phase !== "legacy" ? customerBank : undefined;
      const owned = runtime ? idList(props.inputs).filter((id) => !bank || !["bankaAdi", "subeKodu", "iban"].includes(id))
        .map((id) => runtime.inputById[id]).filter((input): input is ComponentDefinition => Boolean(input)) : [];
      const changes = runtime && props.trackChanges === true ? runtime.cardChanges(component) : 0;
      const inline = !leaveFilterForm && props.layout === "inline";
      const stockEditorFields = runtime?.stockEditorStandard === true && !inline
        && ["fiyatKarti", "vergiKarti", "lojistikKarti"].includes(component.id);
      const currency = runtime?.inputValues.fiyatParaBirimi;
      const priceUnit = typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? currency : undefined;
      // Kayıt kartında çok satırlı girdi tam satırdır.
      const wideCells = runtime?.record ? owned.map((input) => input.props?.multiline === true && textValue(input.props?.inputType, "text") === "text") : undefined;
      // Bütün alanları salt okunur kart (görüntüleme ekranı): alanlar kutu değil düz değer olarak çizilir.
      const readOnlyCard = owned.length > 0 && owned.every((input) => input.props?.readOnly === true);
      const card = <FormCard key={component.id} title={leaveFilterForm ? "" : bank ? "Muhasebe" : title} columns={bank ? 2 : columns} style={style} meta={changes > 0 && !runtime?.customerCardStandard ? `${changes} değişiklik` : undefined} inline={inline} wideCells={wideCells} readOnly={readOnlyCard} fieldStyle={runtime?.standardFormFields && !inline && !readOnlyCard && props.slot !== "above" ? "standard" : undefined}>
        {owned.map((input) => {
          const bound = bindProps(input.props ?? {}, runtime!.scope);
          if (!runtime?.record) return renderPageInput(input, bound, {}, runtime, inline);
          // Görüntüleme kartı: alan kutusu yerine etiket + biçimli değer; boş değer "—".
          if (readOnlyCard) {
            if (!componentVisible(input, runtime)) return null;
            const optionsState = typeof bound.optionsQuery === "string" ? runtime.states[runtime.queryNames[bound.optionsQuery]] : undefined;
            const value = readOnlyFieldText(runtime.inputValues[input.id] ?? bound.defaultValue, bound, optionsState);
            // "Alış KDV %" → etiket "Alış KDV", değer "%20".
            const rawLabel = textValue(bound.label) || input.name || input.id;
            const percent = /\s*%$/.test(rawLabel);
            return <Anchored key={input.id} id={input.id}><div className="tenant-page-readonly-field" data-input-id={input.id}>
              <span>{percent ? rawLabel.replace(/\s*%$/, "") : rawLabel}</span><b>{percent && value !== "—" ? `%${value}` : value}</b></div></Anchored>;
          }
          // Kayıt kartı: kilitli alanın nedeni ipucunda; tuvalde her alanın kendi işaretçisi (Studio alanı seçer, taşır).
          // Çizilmeyen (gizli) alan sarılmaz: FormCard boş hücre çizmesin.
          let unit: string | undefined;
          if (stockEditorFields && bound.inputType === "number") {
            if (component.id === "fiyatKarti" && ["alisFiyati", "satisFiyati"].includes(input.id)) unit = priceUnit;
            if (component.id === "lojistikKarti") {
              if (["netAgirlik", "brutAgirlik"].includes(input.id)) unit = "kg";
              if (["uzunluk", "genislik", "yukseklik"].includes(input.id)) unit = "cm";
            }
          }
          const body = renderPageInput(input, bound, {}, runtime, inline, lockedReason(input, bound, runtime), unit);
          const categoryAction = runtime.stockCategoryInIdentity && component.id === "kimlikKarti" && input.id === "kategori"
            ? runtime.buttonById.yeniKategoriDugmesi : undefined;
          return body === null ? null : <Anchored key={input.id} id={input.id}>{categoryAction && componentVisible(categoryAction, runtime)
            ? <div className="stock-category-field">{body}{renderPageButton(categoryAction, bindProps(categoryAction.props ?? {}, runtime.scope), {}, token, pageCode, runtime, true)}</div>
            : body}</Anchored>;
        })}
      </FormCard>;
      const savedService = component.id === "fiyatKarti" && runtime?.stockEditorStandard && runtime.rights.view === true && serviceUnitTariffsEnabled()
        && resolvePath(runtime.scope, "kart.rows[0].itemKind") === "Service" ? textValue(resolvePath(runtime.scope, "kart.rows[0].id")) : "";
      if (savedService && runtime) return <Fragment key={component.id}>{card}
        <ServiceUnitTariffs key={savedService} stockId={savedService} token={token}
          canEdit={runtime.rights.update === true && !runtime.readOnly && resolvePath(runtime.scope, "kullanici.rol") === "TenantAdmin"}
          cardDirty={runtime.writeLock.current || runtime.isDirty()} stockCurrency={textValue(runtime.inputValues.fiyatParaBirimi)} />
      </Fragment>;
      return bank && runtime ? <div className="cari-bank-edit-stack">{card}
        <CustomerBankEditor access={bank.access} editable={runtime.rights.update === true && !runtime.readOnly}
          blockedByCard={() => runtime.writeLock.current || runtime.isDirty()} onAfterWrite={bank.onAfterWrite} />
      </div> : customerBank?.access.state.phase === "legacy" && !runtime?.readOnly
        ? <div className="cari-bank-edit-stack">{card}<p className="cari-bank-note">Bu sunucu sürümünde tek banka hesabı düzenlenebilir.</p></div>
        : card;
    }
    case "filterChips": {
      if (!runtime) return null;
      const chips = idList(props.inputs).flatMap((id) => {
        const input = runtime.inputById[id];
        if (!input || !componentVisible(input, runtime)) return [];
        const inputProps = bindProps(input.props ?? {}, runtime.scope);
        const inputType = textValue(inputProps.inputType, "text");
        const optionsState = typeof inputProps.optionsQuery === "string" ? runtime.states[runtime.queryNames[inputProps.optionsQuery]] : undefined;
        const text = chipText(runtime.inputValues[id], inputType, inputType === "select" ? selectOptions(inputProps, optionsState) : undefined);
        return text === null ? [] : [{ id, label: textValue(inputProps.label) || input.name || id, text }];
      });
      const clear = (id: string) => runtime.setInput(id, textValue(runtime.inputById[id]?.props?.inputType, "text") === "checkbox" ? false : "");
      return <FilterChips key={component.id} chips={chips} style={style} onClear={clear} onClearAll={() => chips.forEach((chip) => clear(chip.id))} />;
    }
    case "facetPanel": {
      if (!runtime) return null;
      const counts = Object.fromEntries(parseFieldList(props.facetCounts).map((entry) => [entry.code, entry.label]));
      const groups = idList(props.inputs).flatMap((id): FacetGroup[] => {
        const input = runtime.inputById[id];
        if (!input || !componentVisible(input, runtime)) return [];
        const inputProps = bindProps(input.props ?? {}, runtime.scope);
        if (textValue(inputProps.inputType, "text") !== "select") return [];
        const optionsState = typeof inputProps.optionsQuery === "string" ? runtime.states[runtime.queryNames[inputProps.optionsQuery]] : undefined;
        const countColumn = counts[id];
        const options = selectOptions(inputProps, optionsState).map(({ value, label, row }) => {
          return { value, label, count: countColumn ? facetCount(row[countColumn]) : undefined };
        });
        const raw = runtime.inputValues[id];
        return [{ id, label: textValue(inputProps.label) || input.name || id, options, selected: typeof raw === "string" ? raw : "", loading: Boolean(optionsState?.loading), error: optionsState?.error || undefined, disabled: componentDisabled(input, runtime) }];
      });
      return <FacetPanel key={component.id} title={title} groups={groups} style={style} onSelect={(inputId, next) => runtime.setInput(inputId, next)} />;
    }
    case "filterBar": {
      const view = runtime?.filterBarFor(component);
      if (!view) return null;
      return <FilterBar key={component.id} style={style} {...view} />;
    }
    case "contextPanel": {
      if (!runtime) return null;
      const table = typeof props.table === "string" ? runtime.tableById[props.table] : undefined;
      const row = table?.name ? runtime.selections[table.name] ?? null : null;
      const formats = parseColumnFormats(table?.props?.columnFormats);
      const labels = parseValueLabels(table?.props?.valueLabels);
      // Birim, listenin `columnUnits` eşlemesinden gelir (ör. "0,00 TRY", "0 EA"); listede gösterildiği gibi.
      const units = pairMap(table?.props?.columnUnits);
      const fields = parseFieldList(props.fields).map((field) => {
        const value = row ? labeledCell(labels, field.code, row[field.code], formats[field.code]) : "";
        const unit = row && units[field.code] ? displayText(row[units[field.code]]) : "";
        return { ...field, text: unit && value !== "—" ? `${value} ${unit}` : value };
      });
      const relatedState = typeof props.relatedQuery === "string" ? runtime.states[runtime.queryNames[props.relatedQuery]] : undefined;
      const relatedCodes = (relatedState?.columns ?? []).slice(0, 2).map((column) => column.code);
      const related = relatedState ? {
        title: textValue(props.relatedTitle) || "İlgili kayıtlar", loading: relatedState.loading, error: relatedState.error || undefined,
        rows: relatedState.rows.map((relatedRow) => relatedCodes.map((code) => displayText(relatedRow[code])).filter(Boolean).join(" · ")),
      } : undefined;
      return <ContextPanel key={component.id} title={title} row={row} fields={fields} related={related} style={style}
        detail={props.detailFacts === true || !!onSelectionClose} onClose={onSelectionClose} />;
    }
    case "metric": {
      if (component[quoteWaitingControl] && runtime?.quoteWaitingFilterActive) return null;
      const queryName = runtime && typeof props.query === "string" ? runtime.queryNames[props.query] : undefined;
      let description = runtime ? metricDescription(component.props?.description, props.descriptionFormat, runtime.scope) : textValue(props.description);
      const tone = runtime ? (["info", "success", "warning", "danger"] as const).find((name) => name === props.variant) ?? "info" : "info";
      const icon = runtime && typeof props.icon === "string" ? props.icon : undefined;
      const trendState = runtime && typeof props.trendQuery === "string" ? runtime.states[runtime.queryNames[props.trendQuery]] : undefined;
      const trend = trendState ? trendPoints(trendState.rows) : undefined;
      const filterInput = typeof props.filterInput === "string" && props.filterInput ? props.filterInput : undefined;
      const filterValue = typeof props.filterValue === "string" ? props.filterValue : "";
      // `filterInput` bir giriş kimliği ya da süzgeç alanının bir süzgeci ("<süzgeçAlanı>.<anahtar>"): karta tıklamak değeri yazar,
      // yeniden tıklamak temizler.
      const barTarget = runtime && filterInput && !runtime.inputById[filterInput] ? runtime.filterBarTarget(filterInput) : null;
      const active = !!runtime && !!filterInput && filterValue !== ""
        && (barTarget ? barTarget.value === filterValue : String(runtime.inputValues[filterInput] ?? "") === filterValue);
      // Onay kutusu süzgeci mantıksal değer alır (true/false); diğer girişler metin.
      const filterIsCheckbox = !!runtime && !!filterInput && inputIsCheckbox(runtime.inputById[filterInput]);
      const onActivate = !runtime || !filterInput || filterValue === "" ? undefined
        : barTarget ? () => barTarget.set(active ? undefined : filterValue)
        : runtime.inputById[filterInput] ? () => runtime.setInput(filterInput, filterIsCheckbox ? (active ? filterValue !== "true" : filterValue === "true") : active ? "" : filterValue)
        : undefined;
      const size: "sm" | "lg" | undefined = props.size === "sm" ? "sm" : props.size === "lg" ? "lg" : undefined;
      const card = { tone, icon, trend, active, onActivate, size };
      const descriptionSumQuery = runtime && typeof props.descriptionSumQuery === "string" ? runtime.queryNames[props.descriptionSumQuery] : queryName;
      if (runtime && descriptionSumQuery && typeof props.descriptionSumField === "string" && runtime.states[descriptionSumQuery]) {
        const total = runtime.states[descriptionSumQuery].rows.reduce((sum, row) => sum + (typeof row[props.descriptionSumField as string] === "number" ? row[props.descriptionSumField as string] as number : 0), 0);
        description = description.replace("{{sum}}", formatCell(total, props.descriptionSumFormat === "money" ? "money" : "number"));
      }
      if (runtime && queryName && runtime.states[queryName]) return <QueryMetric key={component.id} state={runtime.states[queryName]} title={title || text || "Gösterge"} description={description} style={style} {...card} compareValue={props.compareValue}
        count={countRowsWhen(component.props?.countWhen, runtime.states[queryName].rows, queryName, runtime.scope)} sumField={props.sumField} format={props.format} />;
      // Değeri bağlama olan (sorgusuz, kaynaksız) v2 gösterge: çözülen değer `format` ile (number/money; diğerleri metin) yazılır.
      const rawValue = component.props?.value;
      if (runtime && typeof props.sumValueQuery === "string" && typeof props.sumField === "string") {
        const sourceName = runtime.queryNames[props.sumValueQuery];
        const source = sourceName ? runtime.states[sourceName] : undefined;
        if (source) {
          const total = source.rows.reduce((sum, row) => sum + (typeof row[props.sumField as string] === "number" ? row[props.sumField as string] as number : 0), 0);
          return <MetricCard key={component.id} title={title || text || "Gösterge"} value={formatCell(total, props.format === "money" ? "money" : "number")} description={description} style={style} {...card} />;
        }
      }
      if (runtime && !queryName && !textValue(props.source).trim() && typeof rawValue === "string" && rawValue.includes("{{")) {
        // Değer tek bağlamayla başlayıp metinle sürebilir (ör. "{{b.tutar}} {{b.doviz}} {{b.yon}}" → "4.050.000,00 TRY B"):
        // baştaki bağlama `format` ile yazılır, kalan şablon çözülüp ardına eklenir.
        const lead = /^\s*(\{\{[^{}]*\}\})([\s\S]*)$/.exec(rawValue);
        const path = lead ? bindingPath(lead[1]) : null;
        const resolved = path ? resolvePath(runtime.scope, path) : value;
        const rest = path && lead ? interpolate(lead[2], runtime.scope).replace(/\s+/g, " ").trim() : "";
        const format = props.format === "number" || props.format === "money" || props.format === "date" || props.format === "datetime" ? props.format : "text";
        const shown = formatCell(typeof resolved === "object" && resolved !== null ? null : resolved, format);
        return <MetricCard key={component.id} title={title || text || "Gösterge"} description={description} style={style} {...card}
          compare={metricCompare(resolved, props.compareValue)} value={<strong>{rest ? `${shown} ${rest}` : shown}</strong>} />;
      }
      return <TenantReportWidget key={component.id} kind="metric" source={props.source} title={title || text || "Gösterge"} description={description} fallbackValue={value} style={style} token={token} {...card} />;
    }
    case "card": case "section": if (component.type === "section" && runtime?.free?.blockIds.has(component.id)) return runtime.free.block(component, title, (member) => renderComponent(member, forms, token, pageCode, runtime));
      if (component.type === "card" && props.variant === "panel") return <DetailPanel key={component.id} component={component} title={title} code={dropEmptyParts(description)} style={style}
      runtime={runtime} detailActions={detailActions} render={(child) => renderComponent(child, forms, token, pageCode, runtime)} closeInput={textValue(props.closeInput).trim()} onSelectionClose={onSelectionClose} />;
      // Kalıplı sayfanın grubu (pencerede ya da Liste detayında): başlık ve açıklama, rozetler ilk satırda, sonra çocuklar
      // kendi sırasıyla, düğmeler en altta bir satırda. Çizilmeyen (koşulu tutmayan) çocuklar için boş satır kalmaz.
      if (runtime?.unplaced && (component.children ?? []).length > 0) {
        const parts = orderGroupChildren(component.children ?? []);
        const drawn = (items: ComponentDefinition[]) => items.map((child) => renderComponent(child, forms, token, pageCode, runtime)).filter((node) => node !== null && node !== undefined);
        const badges = drawn(parts.badges);
        const buttons = drawn(parts.buttons);
        return <section key={component.id} className={`tenant-page-block tenant-page-${component.type} tenant-page-group`} style={style}>
          {title && <h3>{title}</h3>}{description && <p>{description}</p>}
          {badges.length > 0 && <div className="tenant-page-group-badges">{badges}</div>}
          {drawn(parts.body)}
          {buttons.length > 0 && <div className="tenant-page-group-buttons">{buttons}</div>}
        </section>;
      }
      {
        const boxItems = component.type === "card" ? boxItemList(props.items) : [];
        return <DismissibleBox key={component.id} dismissible={component.type === "card" && props.dismissible === true}>{(close) =>
          <section className={`tenant-page-block tenant-page-${component.type}${close ? " is-dismissible" : ""}`} style={style}>{close}{title && <h3>{title}</h3>}{description && <p>{description}</p>}{boxItems.length ? <ul>{boxItems.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : text && <p>{text}</p>}{children}</section>}</DismissibleBox>;
      }
    case "divider": return <hr key={component.id} style={style} />;
    case "spacer": return <div className="tenant-page-spacer" style={style} aria-hidden="true" key={component.id} />;
    case "actionBar": {
      const status = runtime?.actionStatus;
      return status ? <div key={component.id} className={`tenant-page-action-status is-${status.tone}`} role={status.tone === "error" ? "alert" : "status"} style={{ gridColumn: style.gridColumn, margin: style.margin }}>{status.text}</div> : null;
    }
    case "button": {
      if (props._renderInDetail !== true && (runtime?.movedButtons.has(component.id) || runtime?.rowOwned.has(component.id) || runtime?.headerOwned.has(component.id))) return null;
      return renderPageButton(component, props, style, token, pageCode, runtime);
    }
    case "steps": {
      const labels = stepLabels(component.props?.steps);
      return <StepsIndicator key={component.id} labels={labels} style={style}
        active={runtime ? activeStepIndex(labels.length, component.props?.activeWhen, runtime.scope) : 0} />;
    }
    case "recordHeader": {
      if (!runtime) return null;
      const raw = component.props ?? {};
      if (runtime.compactCashStatement && component.id === "hesapBasligi") {
        return <dl className="cash-statement-facts" aria-label="Kasa özeti">
          {recordHeaderFields(raw, runtime.scope).map(({ label, text }) =>
            <div key={label}><dt>{label}</dt><dd>{label === "Tür" && text === "Cash" ? "Kasa" : text}</dd></div>)}
        </dl>;
      }
      if (runtime.compactSalesInvoice && component.id === "faturaBasligi") {
        const selectedId = runtime.selections.liste?.id;
        const invoiceState = runtime.states[runtime.queryNames.fatura];
        const source = invoiceState?.rows[0];
        const invoice = source && selectedId && source.id === selectedId ? source : undefined;
        const status = runtime.topLevelById.faturaDurumu;
        const compactAction = (id: string, cleanLabel?: string) => {
          if (!invoice || !idList(raw.buttons, 3).includes(id)) return null;
          const button = runtime.buttonById[id];
          return button && componentVisible(button, runtime) && actionAllowed(runtime.buttonAction(button), runtime.rights)
            ? renderPageButton(button, { ...bindProps(button.props ?? {}, runtime.scope), ...(cleanLabel ? { text: cleanLabel } : {}) }, {}, token, pageCode, runtime)
            : null;
        };
        const extra = status && componentVisible(status, runtime)
          ? renderComponent({ ...status, children: status.children?.filter(({ id }) => id !== "rozetKesildi" && id !== "rozetIptal") }, forms, token, pageCode, runtime)
          : null;
        return <SalesInvoiceDetailHeader key={component.id} invoice={invoice}
          pending={!!selectedId && (!invoiceState?.ran || invoiceState.loading || (!!source && !invoice))}
          error={invoiceState?.error} extra={extra}
          returnAction={compactAction("iadeEkleDugmesi", "İade ekle")} cancelAction={compactAction("faturaIptalDugmesi")} />;
      }
      // Özetin düğmeleri sayfa düğmesi gibi çalışır (koşulları dahil); en fazla 3.
      const buttons = idList(raw.buttons, 3).filter((id) => !runtime.stockCategoryInIdentity || id !== "yeniKategoriDugmesi").map((id) => runtime.buttonById[id])
        .filter((button): button is ComponentDefinition => !!button && componentVisible(button, runtime))
        .map((button) => renderPageButton(button, bindProps(button.props ?? {}, runtime.scope), {}, token, pageCode, runtime));
      // Kayıt kartının yeni kayıt kipi: "Yeni <sayfa adı>", "Kaydedilmedi", değer yok (taslak 08).
      const fresh = runtime.record?.isNew === true;
      const imageItemId = raw.stockImageHeader === true ? templateText("{{kart.rows[0].id}}", runtime.scope) : undefined;
      // Hide the three built-in facts, but keep any extra summary a firm added to its copy.
      const stockFields = runtime.stockCardEditorHeader && component.id === "kartOzeti"
        ? { ...raw, fields: idList(raw.fields).filter((field) =>
          !/^(?:Kategori\s*=\s*\{\{\s*kart\.rows\[0\]\.category\s*\}\}|Ana birim\s*=\s*\{\{\s*kart\.rows\[0\]\.unitCode\s*\}\}|Durum\s*=\s*\{\{\s*kart\.rows\[0\]\.isActive\s*\}\})$/.test(field)) }
        : raw;
      // The employee edit form already exposes these two values in its Görev and Çalışma tabs.
      // Keep view mode and company-specific summary entries unchanged.
      const employeeEditSummary = pageCode === "@hr-employee-create" && component.id === "ozet" && raw.slot === "summary"
        && !runtime.isPreview && !runtime.readOnly && runtime.rights.update
        && runtime.queryById.kart?.operation === "ik.personel.getir"
        && !!resolvePath(runtime.scope, "kart.rows[0].id");
      const summaryFields = employeeEditSummary && Array.isArray(raw.fields)
        ? { ...raw, fields: raw.fields.filter((field) => field !== "Görev={{kart.rows[0].jobTitle}}" && field !== "İşe giriş={{kart.rows[0].hireDate}}") }
        : stockFields;
      const hideStandardCustomerFacts = runtime.customerCardStandard && component.id === "kartOzeti";
      const subtitle = fresh ? RECORD_UNSAVED_SUBTITLE : templateText(textValue(raw.subtitle), runtime.scope);
      const customerCode = !fresh && hideStandardCustomerFacts ? textValue(resolvePath(runtime.scope, "kart.rows[0].code")).trim() : "";
      const customerActive = !fresh && hideStandardCustomerFacts ? resolvePath(runtime.scope, "kart.rows[0].isActive") : undefined;
      const customerIdentity = customerCode || typeof customerActive === "boolean"
        ? { code: customerCode, active: typeof customerActive === "boolean" ? customerActive : undefined }
        : undefined;
      const remainingSubtitle = customerCode && subtitle.startsWith(customerCode + " · ")
        ? subtitle.slice(customerCode.length + 3) : customerCode && subtitle === customerCode ? "" : subtitle;
      return <RecordHeader key={component.id} icon={textValue(raw.icon) || undefined} style={style} record={runtime.record ? { isNew: runtime.record.isNew } : undefined}
        customerFacts={!hideStandardCustomerFacts && runtime.customerCardSummary && component.id === "kartOzeti"}
        title={fresh ? conditionalNewTitle(raw.newTitleWhen, runtime.scope) ?? runtime.record!.newTitle : templateText(textValue(raw.title), runtime.scope)}
        subtitle={remainingSubtitle} customerIdentity={customerIdentity}
        fields={fresh || hideStandardCustomerFacts ? [] : recordHeaderFields(summaryFields, runtime.scope)} buttons={buttons.length > 0 ? buttons : undefined}
        token={imageItemId ? token : undefined} imageItemId={imageItemId}
        badgeText={!fresh && conditionHolds(raw.badgeVisibleWhen, runtime.scope, false) ? textValue(raw.badgeText) : undefined} />;
    }
    case "tabs": {
      if (!runtime) return null;
      const tabVisibility = new Map(idList(props.tabVisibleWhen, 8).flatMap((item) => {
        const separator = item.indexOf("=");
        return separator > 0 ? [[item.slice(0, separator).trim(), item.slice(separator + 1).trim()] as const] : [];
      }));
      const serviceSections = runtime.stockCardEditorHeader && component.id === "kartSekmeleri"
        && resolvePath(runtime.scope, "kartTuru.value") === "Service";
      const tabs = parseTabs(props.tabs).filter((tab) => !tabVisibility.has(tab.label) || conditionHolds(tabVisibility.get(tab.label), runtime.scope, true))
        .map((tab) => {
          const bound = boundTab(tab, runtime.scope);
          if (!serviceSections) return bound;
          const ids = bound.ids.filter((id) => id !== "varyantListesi" && id !== "receteListesi");
          return { ...bound, ids, unavailable: bound.ids.length > 0 && ids.length === 0,
            ...(bound.label.toLocaleLowerCase("tr-TR") === "lojistik ve muhasebe" ? { displayLabel: "Muhasebe" } : {}) };
        });
      const defaultTab = typeof props.defaultTab === "number" ? props.defaultTab : 0;
      // `tabParam`: sayfa parametresi (ör. "tab=Adresler" ya da "tab=4") açılış sekmesini seçer; eşleşmezse `defaultTab`.
      const requested = typeof props.tabParam === "string" ? displayText(resolvePath(runtime.scope, `sayfa.parametre.${props.tabParam}`)) : "";
      const requestedTab = requested ? requestedTabIndex(tabs, requested) : null;
      // Doğrulanmayan (gizli veya pasif) girişlerin kalan iletileri sayılmaz.
      // Doğrulama iletisi gösterilen düzenlenebilir tablolar ve özel alan blokları da sayılır.
      const errorCounts = tabs.map((tab) => [...Object.keys(runtime.validationErrors).filter((inputId) => !runtime.skipsValidation(inputId)), ...runtime.componentErrorIds]
        .filter((id) => runtime.ancestorsOf(id).some((owner) => tab.ids.includes(owner))).length);
      const target = runtime.errorJump?.targets[component.id];
      const jumpTo = runtime.errorJump && target !== undefined ? { tab: target, signal: runtime.errorJump.signal } : null;
      const record = runtime.record;
      const renderOwned = (id: string) => {
        const owned = runtime.topLevelById[id];
        // Sekme yalnız üst düzey bileşen sahiplenir; sekme içinde sekme, pencere ve İşlem Çubuğu çizilmez.
        if (!owned || owned.type === "tabs" || owned.type === "actionBar" || owned.type === "dialog") return null;
        if (!record) return renderComponent(owned, forms, token, pageCode, runtime);
        // Kayıt kartı: yalnız bölüm, satır tablosu ve not; tuval işareti sarıcının (iskelet / yer tutucu dahil) önündedir.
        if (owned.type === "button" && owned.props?.slot === "tabAction") return null;
        if (runtime.stockEditorStandard && record.isNew && component.id === "kartSekmeleri") {
          if (id === "birimIzgarasi") return <RecordInfoState key={id} icon="units" title="Birim dönüşümleri"
            message="Stok kartını kaydettikten sonra alternatif birim ve ana birim katsayısı ekleyebilirsiniz." />;
          if (id === "varyantListesi") return <RecordInfoState key={id} icon="variants" title="Varyantlar ve reçeteler"
            message="Stok kartını kaydettikten sonra bu karta bağlı varyantlar ve üretim reçeteleri burada görünür." />;
          if (id === "receteListesi") return null;
        }
        if (!record.blockIds.has(id) || !componentVisible(owned, runtime)) return null;
        return <Anchored key={owned.id} id={owned.id}>{record.block(owned, () => renderComponentBody(owned, forms, token, pageCode, runtime))}</Anchored>;
      };
      return <PageTabs key={component.id} id={component.id} tabs={tabs} defaultTab={requestedTab ?? defaultTab}
        requestedTab={requestedTab === null ? null : { tab: requestedTab, key: JSON.stringify(resolvePath(runtime.scope, "sayfa.parametre") ?? null) }} renderOwned={renderOwned}
        renderActions={(ids) => {
          const tabActions = ids.filter((id) => runtime.topLevelById[id]?.props?.slot === "tabAction"
            && !(runtime.refreshCustomerAddresses && ids.includes("adresTablosu") && id === "yeniAdresDugmesi"));
          return tabActions.length > 0 ? <div className="record-tab-actions">{tabActions.map((id) => {
            const button = runtime.topLevelById[id];
            return button && componentVisible(button, runtime) ? <Anchored key={id} id={id}>{renderPageButton(button, bindProps(button.props ?? {}, runtime.scope), {}, token, pageCode, runtime)}</Anchored> : null;
          })}</div> : null;
        }}
        errorCounts={errorCounts} jumpTo={jumpTo} style={style} onActiveChange={props.slot === "tabs" ? runtime.setActiveTabLabel : undefined} tabAnchor={record || runtime.free ? (index) => <AnchorMark id={`${component.id}#tab${index}`} /> : undefined} />;
    }
    case "dataTable": {
      const columns = Array.isArray(props.columns) ? props.columns.filter((column): column is string => typeof column === "string").slice(0, 20) : [];
      const queryName = runtime && typeof props.query === "string" ? runtime.queryNames[props.query] : undefined;
      if (runtime?.compactSalesInvoice && component.id === "satirTablosu" && queryName) {
        const lines = runtime.states[queryName];
        const selected = runtime.selections.liste;
        const invoice = runtime.states[runtime.queryNames.fatura]?.rows[0];
        const stale = !selected?.id || (lines?.ranWith?.id !== undefined && lines.ranWith.id !== selected.id);
        return <SalesInvoiceDetailLines key={String(selected?.id ?? "")} state={lines}
          currency={invoice?.id === selected?.id ? invoice?.currencyCode : selected?.currencyCode} stale={stale} />;
      }
      if (runtime && queryName && runtime.states[queryName]) {
        const tableName = component.name;
        if (props.variant === "bars" || props.variant === "list") {
          // Dar panel görünümleri (eski detay panelinin "Depo dağılımı" ve "Son hareketler" satırları); seçim ve sayfalama yok.
          const cell = compactCell(parseValueLabels(props.valueLabels), parseColumnFormats(props.columnFormats), pairMap(props.columnUnits), displayText);
          return <CompactList key={component.id} variant={props.variant} state={runtime.states[queryName]} columns={columns} title={title}
            emptyText={textValue(props.emptyText).trim()} limit={tableLimit(props.limit)} cell={cell} toneMap={parseToneMap(props.toneMap)} style={style}
            linkCode={stringList(props.cellLinks).find((item) => item.startsWith("documentLabel="))?.slice("documentLabel=".length)}
            onCellLink={(row) => { const target = stockDocumentPage(row.documentType); if (target && typeof row.documentId === "string") openWorkspacePage({ page: target, params: { id: row.documentId }, replace: false, from: pageCode }); }} />;
        }
        const totals = Array.isArray(props.totals) ? props.totals.filter((code): code is string => typeof code === "string") : [];
        const queried = runtime.states[queryName];
        const movementGrid = component[movementGridLayout] === true;
        const stockRequired = movementGrid && !textValue(resolvePath(runtime.scope, "suzgec.stockItemId")).trim();
        const stockGridQuery = component.id === "varyantListesi" && props.query === "varyantlar" ? "varyantlar"
          : component.id === "receteListesi" && props.query === "receteler" ? "receteler"
          : component.id === "birimIzgarasi" && props.query === "birimler" ? "birimler" : undefined;
        const stockGridRefresh = runtime.refreshStockCardGrid;
        const stockUnitTools = stockGridQuery === "birimler" && !!stockGridRefresh && runtime.stockCardEditorHeader
          && runtime.queryById.birimler?.operation === "stok.kart.birimleri";
        const stockUnitId = stockUnitTools ? textValue(resolvePath(runtime.scope, "kart.rows[0].id")) : "";
        const cashGridRefresh = runtime.compactCashStatement && component.id === "hareketler" && props.query === "ekstre"
          ? runtime.refreshCashStatement : undefined;
        const embeddedStockTitle = stockGridRefresh && stockGridQuery && (stockGridQuery === "varyantlar" ? "Varyantlar" : stockGridQuery === "receteler" ? "Reçeteler" : title || "Birim dönüşümleri");
        const addressGridRefresh = component.id === "adresTablosu" && props.query === "adresler" ? runtime.refreshCustomerAddresses : undefined;
        const genericRecordRefresh = runtime.recordGridFrame && component.id !== runtime.workspaceListId
          && typeof props.query === "string" && !movementGrid
          ? runtime.recordReadRefresh?.(props.query) : undefined;
        const embeddedGridRefresh = cashGridRefresh ?? addressGridRefresh ?? genericRecordRefresh;
        const addressButton = addressGridRefresh ? runtime.topLevelById.yeniAdresDugmesi : undefined;
        const addressGridAction = addressButton && componentVisible(addressButton, runtime)
          ? renderPageButton(addressButton, bindProps(addressButton.props ?? {}, runtime.scope), {}, token, pageCode, runtime) : undefined;
        const staleCashStatement = cashGridRefresh && queried.ranWith?.id !== runtime.selections.liste?.id && !queried.error;
        const liveState = staleCashStatement ? { ...queried, rows: [], rowCount: 0, loading: true } : runtime.visibleRows(component, queried);
        const state = stockRequired ? {
          ...liveState, ran: true, rows: [], rowCount: 0, loading: false, error: "", meta: undefined,
          columns: columns.map((code) => liveState.columns.find((column) => column.code === code) ?? {
            code, label: code, dataType: code === "entryDate" ? "date" : code === "displayQuantity" ? "decimal" : "text",
          }),
        } : liveState;
        const pager = runtime.tablePaging(component);
        let paging: TablePaging | undefined;
        if (pager) {
          const searchInput = typeof props.searchInput === "string" ? runtime.inputById[props.searchInput.trim()] : undefined;
          paging = {
            ...pager,
            meta: parseFieldList(props.footerMeta).map((item) => ({ label: item.label, value: cellText(state.meta?.[item.code]) })),
            search: searchInput ? renderPageInput(searchInput, bindProps(searchInput.props ?? {}, runtime.scope), {}, runtime) : undefined,
          };
        }
        // Satır işlemleri satır bindirmesiyle (`<tablo>.seciliSatir = satır`) değerlendirilir; tablo adsızsa çizilmez.
        const workspaceKind = component.id === runtime.workspaceListId ? runtime.standardListWorkspace : undefined;
        const stockWorkspace = workspaceKind === "inventory-stock";
        const salesOrderList = component[salesOrderFullPageList] === true;
        const canViewOrder = !salesOrderList || runtime.operationAllowed("satis.siparis.getir");
        const canEditOrder = canViewOrder && runtime.rights.update === true && !runtime.readOnly
          && runtime.operationAllowed("satis.siparis.guncelle");
        const foreignTradeList = workspaceKind === "standard-list" && !runtime.isPreview && pageCode === "@foreign-trade"
          && component.id === "liste" && tableName === "liste" && props.rowOpenAction === "goruntuleDugmesi"
          && runtime.queryById[queryName]?.operation === "disTicaret.dosya.listele";
        const rowActionKeys: string[] = foreignTradeList ? foreignTradeRowMenu.map(action => action.id) : idList(props.rowActions, props.crmOpportunityRowActions === true ? 8 : props.purchaseRequestRowActions === true ? 7 : 6);
        const manufacturingOrderList = runtime.standardManufacturingOrderRowMenu === true && workspaceKind === "standard-list"
          && component.id === "liste" && tableName === "liste" && props.rowOpenAction === "emirAcDugmesi"
          && runtime.queryById[queryName]?.operation === "uretim.emir.listele";
        if (manufacturingOrderList) {
          // The existing detail is not a record editor. Lifecycle writes stay in their existing commands.
          rowActionKeys.unshift(...manufacturingOrderRowMenu.map(({ id }) => id).filter(id => !rowActionKeys.includes(id)));
        }
        const personnelList = runtime.standardPersonnelRowMenu === true && workspaceKind === "standard-list"
          && component.id === "liste" && tableName === "liste" && runtime.queryById[queryName]?.operation === "ik.personel.listele";
        if (personnelList) {
          // Use the same dedicated view/edit pages as the existing commands, with the clicked row's binding.
          for (const id of ["goruntuleDugmesi", "acDugmesi"]) {
            if (!rowActionKeys.includes(id)) rowActionKeys.push(id);
          }
        }
        // These commands were reachable only from the former side preview on some standard lists.
        if (workspaceKind === "standard-list" && !foreignTradeList) {
          for (const id of runtime.workspaceDetailActionIds ?? []) {
            if (!rowActionKeys.includes(id)) rowActionKeys.push(id);
          }
        }
        if (stockWorkspace) {
          for (const id of ["detayKartiAc", "hareketGirDugmesi", "hareketlerDugmesi", "devreDisiBirak", "etkinlestir"]) {
            if (!rowActionKeys.includes(id)) rowActionKeys.push(id);
          }
        }
        const rowActions: RowAction[] = tableName ? rowActionKeys.flatMap((id) => {
          const button = runtime.buttonById[id];
          if (!button || !actionAllowed(runtime.buttonAction(button), runtime.rights)) return [];
          if (salesOrderList && (id === "acDugmesi" && !canViewOrder || id === "duzenleDugmesi" && !canEditOrder)) return [];
          if (runtime.inventoryCategoryView && id === "ustKategoriDugmesi" &&
            (runtime.rights.update !== true || !runtime.queryAllowed("ustKategoriKaydet"))) return [];
          const trade = foreignTradeList ? foreignTradeRowMenu.find(action => action.id === id) : undefined;
          const raw = button.props ?? {};
          const manufacturingOrderAction = manufacturingOrderList ? manufacturingOrderRowMenu.find(action => action.id === id) : undefined;
          if (manufacturingOrderAction && (runtime.rights.view !== true || !runtime.queryAllowed(manufacturingOrderAction.query)
            || raw.actionType !== "openDialog" || raw.dialogId !== manufacturingOrderAction.dialog)) return [];
          if (trade) {
            const access = "access" in trade ? trade.access : undefined;
            if (!runtime.rights.view || !runtime.operationAllowed("disTicaret.dosya.getir") ||
              (access !== "view" && runtime.readOnly) ||
              (access === "edit" && (!runtime.rights.update || !runtime.operationAllowed("disTicaret.dosya.guncelle"))) ||
              ("query" in trade && (!runtime.queryAllowed(trade.query) || !(access === "delete" ? runtime.rights.delete : runtime.rights.update)))) return [];
          }
          const rowScope = (row: Record<string, unknown>) => mergeOverlay(runtime.scope, { [tableName]: { seciliSatir: row } });
          const buttonProps = bindProps(raw, runtime.scope);
          const blocked = operationBlocked(runtime.buttonAction(button), runtime);
          const crmRecordAction = props.crmOpportunityRowActions === true && (id === "crmViewAction" || id === "acDugmesi");
          if (crmRecordAction && (!runtime.operationAllowed("crm.firsat.getir") || (id === "acDugmesi" && (!runtime.rights.update || !runtime.operationAllowed("crm.firsat.guncelle"))))) return [];
          const locked = viewModeLocked(button, runtime);
          // The HR editor is admin-only. A read-only employee may still view their own authorized list row.
          const personnelCard = personnelList && (id === "goruntuleDugmesi" || id === "acDugmesi");
          const personnelDenied = personnelCard && (!runtime.rights.view || !runtime.operationAllowed("ik.personel.getir")
            || (id === "acDugmesi" && (!runtime.rights.update || runtime.readOnly
              || resolvePath(runtime.scope, "kullanici.rol") !== "TenantAdmin" || !runtime.operationAllowed("ik.personel.guncelle"))));
          return [{
            id, label: manufacturingOrderAction ? manufacturingOrderAction.label : stockWorkspace && id === "detayKartiAc" ? "Görüntüle"
              : (salesOrderList && id === "duzenleDugmesi" || personnelCard && id === "acDugmesi") ? "Düzenle"
              : textValue(buttonProps.text ?? buttonProps.label) || textValue(buttonProps.title) || "Eylem",
            ...(salesOrderList && (id === "acDugmesi" || id === "duzenleDugmesi")
              ? { icon: id === "acDugmesi" ? Eye : SquarePen } : {}),
            ...(trade ? { icon: trade.icon, menuGroup: foreignTradeRowMenuGroups[trade.group] } : {}),
            ...(props.crmOpportunityRowActions === true ? { icon: id === "crmViewAction" ? Eye : id === "acDugmesi" ? SquarePen : id === "crmDeleteAction" ? Trash2 : undefined, menuGroup: id === "crmDeleteAction" ? {id:"crm-danger"} : crmRecordAction ? {id:"crm-record"} : {id:"crm-stage"} } : {}),
            ...(manufacturingOrderAction ? { icon: manufacturingOrderAction.icon, menuGroup: manufacturingOrderAction.menuGroup } : {}),
            visible: (row) => (!trade || (typeof row.id === "string" && !!row.id)) && conditionHolds(raw.visibleWhen, rowScope(row), true),
            disabled: (row) => blocked || personnelDenied ? NO_OPERATION_RIGHT : locked ? VIEW_MODE_REASON : conditionHolds(raw.disabledWhen, rowScope(row), false)
              ? interpolate(textValue(raw.disabledReason), rowScope(row)).trim() || BUTTON_UNAVAILABLE : null,
            run: (row, opener) => { if (!personnelDenied) runtime.runRowAction(component, button, row, opener); },
          }];
        }) : [];
        if (component[customerLedgerPresentation] === "document-links" && runtime.rights.view === true) {
          rowActions.push({ id: "standalone-payment-document", label: "Belgeye git ›",
            visible: (row) => row.sourceType === "StandaloneSupplierPayment",
            disabled: (row) => typeof row.sourceOpenId === "string" && row.sourceOpenId ? null : "Ödeme belgesi açılamıyor.",
            run: (row) => {
              if (typeof row.sourceOpenId === "string" && row.sourceOpenId)
                openWorkspacePage({ page: "supplier-payment-view", params: { id: row.sourceOpenId }, replace: false, from: runtime.tabKey });
            },
          });
        }
        // The document number uses the same visible, enabled and authorized ERP navigation as the row menu.
        const documentActions = component[customerLedgerPresentation] === "document-links"
          ? rowActions.filter(({ id }) => id === "standalone-payment-document" || runtime.buttonById[id]?.props?.actionType === "erpPage") : [];
        const invoiceList = runtime.tabKey === "sales-invoices" && runtime.queryById[queryName]?.operation === "satis.fatura.listele"
          && runtime.rights.view === true;
        const cellAction = invoiceList ? (code: string, row: Record<string, unknown>) => {
          const target = code === "deliveryCode" ? { page: "sales-delivery-document", id: row.deliveryDocumentId, label: "İrsaliyeyi aç" }
            : code === "orderCode" ? { page: "sales-order-document", id: row.orderDocumentId, label: "Siparişi aç" } : null;
          // The invoice list API sends these target IDs only after checking permission to read the exact document.
          if (!target || typeof target.id !== "string" || !target.id || !textValue(row[code]).trim()) return undefined;
          const id = target.id;
          return { label: target.label, run: () => openWorkspacePage({ page: target.page, params: { id }, replace: false, from: pageCode }) };
        } : documentActions.length > 0
          ? (code: string, row: Record<string, unknown>) => code === "sourceCode" && textValue(row.sourceCode).trim()
            ? documentActions.find((action) => action.visible(row) && action.disabled(row) === null) : undefined
          : movementGrid ? (code: string, row: Record<string, unknown>) => {
            if (code !== "documentCode" || !textValue(row.documentCode).trim() || typeof row.documentId !== "string" || !row.documentId) return undefined;
            const page = stockDocumentPage(row.documentType);
            if (!page) return undefined;
            const id = row.documentId;
            return { label: "Fişi aç", run: () => openWorkspacePage({ page, params: { id }, replace: false, from: pageCode }) };
          } : undefined;
        const limit = tableLimit(props.limit);
        // `bulkDeleteQuery`: ızgaranın işaretli satırları için "Seçilenleri sil"; tek silme gibi sayfanın silme hakkını ve işlemin
        // katalog iznini ister (yoksa nedeniyle pasif).
        const bulkQuery = tableName && typeof props.bulkDeleteQuery === "string" ? runtime.queryById[props.bulkDeleteQuery.trim()] : undefined;
        const bulkDelete = bulkQuery && bulkQuery.kind === "delete" ? {
          disabledReason: runtime.rights.delete !== true || !runtime.queryAllowed(bulkQuery.id) ? NO_OPERATION_RIGHT : runtime.readOnly ? VIEW_MODE_REASON : null,
          run: (rows: Record<string, unknown>[]) => runtime.bulkDelete(component, bulkQuery, rows),
        } : undefined;
        // `rowOpenAction`: satıra çift tıklama / Enter o düğmeyi satır işlemi olarak çalıştırır (İşlem Çubuğu Aç'ın önüne geçer).
        const openButton = tableName && typeof props.rowOpenAction === "string" ? runtime.buttonById[props.rowOpenAction.trim()] : undefined;
        const openAction = openButton ? runtime.buttonAction(openButton) : null;
        const openByAction = canViewOrder && openButton && openAction && ROW_OPEN_ACTIONS.has(openAction.type) && actionAllowed(openAction, runtime.rights)
          && (!foreignTradeList || runtime.operationAllowed("disTicaret.dosya.getir"))
          ? (row: Record<string, unknown>) => runtime.runRowAction(component, openButton, row, null) : undefined;
        const measureUnitList = runtime.standardMeasureUnits && component.id === "liste" && tableName === "liste";
        if (measureUnitList && openButton && openByAction && !runtime.inlineMeasureUnits?.canUpdate
          && runtime.rights.update === true && !runtime.readOnly && conditionHolds("kullanici.rol == 'TenantAdmin'", runtime.scope, false)) {
          rowActions.unshift({ id: "measure-unit-edit", label: "Düzenle", visible: (row) => typeof row.id === "string" && row.id !== "",
            disabled: () => null, run: (row, opener) => runtime.runRowAction(component, openButton, row, opener) });
        }
        const workbench = workspaceKind !== undefined;
        if (workbench && runtime.openWorkspaceRecordFacts && runtime.rights.view === true) {
          const showFacts = runtime.openWorkspaceRecordFacts;
          rowActions.push({
            id: "workspace-record-facts", label: "Kayıt bilgileri",
            visible: () => true, disabled: () => null,
            run: (row, opener) => showFacts(row, opener),
          });
        }
        if (stockWorkspace && tableName && runtime.openTables.has(tableName) && runtime.rights.update === true && !runtime.readOnly) {
          rowActions.unshift({
            id: "workspace-edit", label: "Düzenle",
            visible: (row) => typeof resolvePath(row, "stockItem.id") === "string",
            disabled: () => null,
            run: (row) => runtime.openRow(tableName, row),
          });
        }
        if (workspaceKind === "customers" && openButton && openByAction) {
          const rowAction = (id: string, label: string, button: ComponentDefinition): RowAction => ({
            id, label, icon: id === "workspace-edit" ? SquarePen : Eye, menuGroup: customerMenuGroups.record,
            visible: (row) => typeof row.id === "string" && row.id !== "", disabled: () => null,
            run: (row, opener) => runtime.runRowAction(component, button, row, opener),
          });
          if (runtime.rights.update === true && !runtime.readOnly) rowActions.push(rowAction("workspace-edit", "Düzenle", openButton));
          const params = stringList(openButton.props?.params);
          rowActions.push(rowAction("workspace-view", "Görüntüle", { ...openButton, props: {
            ...openButton.props, params: [...params.filter((param) => !param.startsWith(VIEW_MODE_PARAM + "=")), VIEW_MODE_PARAM + "=" + VIEW_MODE_VALUE],
          } }));
        }
        if (workspaceKind === "customers" && runtime.rights.view) {
          rowActions.push({ id: "workspace-customer-ledger", label: "Cari Hesap Hareketleri", icon: ListOrdered, menuGroup: customerMenuGroups.record,
            visible: (row) => typeof row.id === "string" && row.id !== "", disabled: () => null, run: (row) => {
              if (typeof row.id === "string" && row.id) openWorkspacePage({ page: "customer-ledger",
                params: { customerId: row.id }, replace: false, from: runtime.tabKey });
            } });
          rowActions.push({ id: "workspace-account-closing", label: "Hesap Kapatma", icon: ClipboardList, menuGroup: customerMenuGroups.record,
            visible: (row) => typeof row.id === "string" && !!row.id && (isSalesParty(row.type) || isPurchaseParty(row.type)),
            disabled: () => null, run: (row) => {
              if (typeof row.id === "string" && row.id) openCustomerAccountClosing(row.id, runtime.tabKey);
            } });
        }
        if (workspaceKind === "customers" && runtime.rights.view && !runtime.readOnly) {
          for (const action of customerSalesActions) {
            const defined = runtime.buttonById[action.id];
            if (action.id !== "yeniSatisTalebi" && (!defined || !actionAllowed(runtime.buttonAction(defined), runtime.rights))) continue;
            rowActions.push({ id: action.id, label: action.label, icon: action.icon, menuGroup: customerMenuGroups.sales,
              visible: (row) => !!activePartyId(row) && isSalesParty(row.type),
              disabled: () => null, run: (row) => openSalesDocumentFor(action, row, runtime) });
          }
          if (resolvePath(runtime.scope, "kullanici.rol") === "TenantAdmin") {
            rowActions.push(...customerPurchaseDocuments.map((action) => ({ id: action.id, label: action.label, icon: action.icon, menuGroup: customerMenuGroups.purchase,
              visible: (row: Record<string, unknown>) => !!activePartyId(row) && isPurchaseParty(row.type),
              disabled: () => null, run: (row: Record<string, unknown>) => openPurchaseDocumentFor(action, row, runtime) })));
          }
        }
        if (workspaceKind === "customers" && runtime.rights.view && !runtime.readOnly) {
          rowActions.push({ id: "collection-standalone", label: "Serbest Tahsilat", icon: Wallet, menuGroup: customerMenuGroups.collections,
            visible: (row) => !!activePartyId(row) && isCashParty(row.type), disabled: () => null, run: (row) => {
              const customerId = activePartyId(row);
              if (!customerId || !isCashParty(row.type)) return;
              openStandaloneCustomerCollection(customerId, runtime.tabKey);
            } });
          rowActions.push({ id: "payment-standalone", label: "Serbest Ödeme", icon: Wallet, menuGroup: customerMenuGroups.payments,
            visible: (row) => !!activePartyId(row) && isCashParty(row.type), disabled: () => null, run: (row) => {
              const supplierId = activePartyId(row);
              if (!supplierId || !isCashParty(row.type)) return;
              openStandaloneSupplierPayment(supplierId, runtime.tabKey);
            } });
        }
        // Prefer the explicit per-row delete action; the generic entry must not bypass its conditions.
        const explicitDelete = bulkQuery && rowActionKeys.some((id) => {
          const button = runtime.buttonById[id];
          return !!button && runtime.buttonAction(button)?.query?.id === bulkQuery.id;
        });
        if (workbench && bulkDelete && !explicitDelete && runtime.rights.delete === true) {
          rowActions.push({ id: "workspace-delete", label: "Sil", icon: workspaceKind === "customers" ? Trash2 : undefined, menuGroup: workspaceKind === "customers" ? customerMenuGroups.danger : undefined, visible: (row) => typeof row.id === "string" && row.id !== "",
            disabled: () => bulkDelete.disabledReason, run: (row) => { void bulkDelete.run([row]); } });
        }
        // `detailToggleInput`: araç çubuğundaki "Detay paneli" düğmesi bağlı onay kutusunu açıp kapatır (etiket girişin etiketidir);
        // panelin `visibleWhen`/`closeInput` koşulları aynı girişe bağlı kaldığından davranış onay kutusuyla aynıdır.
        const toggleInput = typeof props.detailToggleInput === "string" ? runtime.inputById[props.detailToggleInput.trim()] : undefined;
        const toolbarToggles = toggleInput && inputIsCheckbox(toggleInput) ? [{
          id: toggleInput.id, label: textValue(toggleInput.props?.label).trim() || "Detay paneli", pressed: runtime.inputValues[toggleInput.id] === true,
          icon: <PanelRight size={15} aria-hidden="true" />,
          onToggle: () => runtime.changeInput(toggleInput.id, runtime.inputValues[toggleInput.id] !== true),
        }] : undefined;
        const compactDocumentLines = runtime.compactCommerceDetail && commerceDetailLines.has(component.id);
        // Published screen variants can retain the original tab/summary layout. Give only the four
        // period result grids the same single frame without replacing that saved layout.
        const depreciationQuery = runtime.queryById[queryName]?.operation;
        const depreciationSingleFrame = pageCode === "@fixed-asset-depreciation-run" && runtime.depreciationRunPreview && (
          component.id === "kaydedilecekTablo" && depreciationQuery === "duranVarlik.amortisman.topluOnizleme"
          || component.id === "atlananTablo" && depreciationQuery === "duranVarlik.amortisman.topluAtlanan"
          || component.id === "kayitliTablo" && depreciationQuery === "duranVarlik.amortisman.topluKayitli"
          || component.id === "gecmisTablosu" && depreciationQuery === "duranVarlik.amortisman.topluGecmis"
        );
        const depreciationDetail = runtime.depreciationRunWorkspace && component.id === "detayTablosu" && depreciationQuery === "duranVarlik.amortisman.topluDetay";
        const reportGrid = runtime.depreciationReportGrid?.id === component.id ? runtime.depreciationReportGrid : undefined;
        const depreciationGrid = runtime.depreciationRunWorkspace && (depreciationSingleFrame || depreciationDetail);
        const skippedReasonLabels = depreciationSingleFrame && depreciationQuery === "duranVarlik.amortisman.topluAtlanan"
          ? depreciationRunReasonLabels(state.rows) : undefined;
        const dockedListQuery = runtime.dockGridExcel && component.id === runtime.workspaceListId
          ? runtime.queryById[queryName] : undefined;
        const dockedListExcel = dockedListQuery ? {
          allowed: runtime.rights.view === true && runtime.queryAllowed(dockedListQuery.id),
          pending: !queried.ranWith || Object.entries(resolveQueryParameters(dockedListQuery, runtime.scope))
            .some(([key, value]) => queried.ranWith?.[key] !== value),
        } : undefined;
        const salesRequestList = pageCode === "@sales-customer-requests" && component.id === "liste"
          && runtime.queryById[queryName]?.operation === "satis.talep.listele";
        // Decorate existing actions after evaluating their catalog, row and permission rules.
        const presentedRowActions = salesRequestList
          ? rowActions.map((action) => ({ ...action, ...(Object.hasOwn(salesRequestMenuAppearance, action.id) ? salesRequestMenuAppearance[action.id] : undefined) }))
          : personnelList ? rowActions.map((action) => ({ ...action, ...(Object.hasOwn(personnelRowMenuAppearance, action.id) ? personnelRowMenuAppearance[action.id] : undefined) }))
            : stockWorkspace
              ? rowActions.map((action) => ({ ...action, ...(Object.hasOwn(stockRowMenuAppearance, action.id) ? stockRowMenuAppearance[action.id] : undefined) }))
              : rowActions;
        const documentWidths = compactDocumentLines ? Object.fromEntries(state.columns.map(column => [column.code,
          /^(?:lineNumber|orderLineNumber)$/.test(column.code) ? 48 : documentLineWidth(column.code, isRightAligned(undefined, column.dataType) ? "number" : "text")])) : undefined;
        const unitAdd = stockUnitTools ? runtime.buttonById.birimEkleDugmesi : undefined;
        const selectedUnitId = tableName ? runtime.selections[tableName]?.id : undefined;
        const selectedUnit = typeof selectedUnitId === "string" && stockUnitTools ? state.rows.find((row) => row.id === selectedUnitId) : undefined;
        const logicalUnit = selectedUnit && typeof selectedUnit.unitCode === "string" && typeof selectedUnit.factorToBase === "number"
          ? selectedUnit as ConversionRow : undefined;
        if (runtime.inventoryCategoryView?.tree && component.id === "liste" && tableName) {
          return <InventoryCategoryTree key={component.id} source={queried} filtered={state}
            selection={runtime.selections[tableName]} select={(row) => runtime.select(tableName, row)}
            actions={rowActions} status={runtime.tableStatus[component.id]} state={runtime.inventoryCategoryView.state} />;
        }
        const workplaceGrid = runtime.workplaceGrids && Object.hasOwn(WORKPLACE_GRIDS, component.id)
          ? WORKPLACE_GRIDS[component.id as WorkplaceGrid] : undefined;
        const dockedWorkplace = workplaceGrid && props.query === workplaceGrid.query && runtime.workplaceGrids;
        const grid = <DataTableGrid key={component.id} gridId={movementGrid ? MOVEMENT_GRID_ID + ".voucher" : `custom-page.${pageCode}.${component.id}`} state={state} columns={columns} title={embeddedStockTitle || title || "Kayıtlar"} description={description} style={style}
          inlineDefinition={component.id === "liste" && tableName === "liste" && props.query === "kayitlar" ? runtime.inlineMeasureUnits : undefined}
          embedded={dockedWorkplace && workplaceGrid ? {
            refresh: () => dockedWorkplace.refresh(workplaceGrid.query), hideHeading: true, fillViewport: true,
            leading: (actions) => <>
              {workplaceGrid.button === "newButton" ? <WorkplaceCalendarGridNew /> : dockedWorkplace.actions?.filter(action => action.id === workplaceGrid.button)
                .map(action => <PageShellActionButton key={action.id} action={action} />)}
              <PageShellActionButton action={{ id: "workplace-grid-excel", command: "export", label: "Excel", kind: "normal",
                icon: <Download size={14} aria-hidden="true" />,
                disabled: state.loading || state.rows.length === 0 || !runtime.queryAllowed(workplaceGrid.query),
                run: () => { void actions.current?.exportExcel(); } }} />
            </>,
          } : stockGridRefresh && stockGridQuery ? { refresh: () => stockGridRefresh(stockGridQuery),
            leading: stockUnitTools ? (actions) => <StockUnitConversionTools key={stockUnitId} token={token} stockId={stockUnitId}
              selected={logicalUnit} loading={state.loading} hasRows={state.rows.length > 0} actions={actions} onRefresh={() => stockGridRefresh("birimler")}
              canEdit={!runtime.readOnly && !!stockUnitId && runtime.rights.update === true && resolvePath(runtime.scope, "kullanici.rol") === "TenantAdmin"
                && runtime.operationAllowed("stok.kart.guncelle") && runtime.queryAllowed("birimEkle")}
              newButton={unitAdd && renderComponent({ ...unitAdd, props: { ...unitAdd.props, text: "Yeni", icon: "plus" } }, forms, token, pageCode, runtime)} /> : undefined,
          } : embeddedGridRefresh ? { refresh: embeddedGridRefresh, keepExport: !addressGridRefresh, leading: addressGridAction, hideHeading: !!addressGridRefresh, fillViewport: !!addressGridRefresh } : undefined}
          recordGridFrame={!workbench && (runtime.recordGridFrame || depreciationGrid)}
          singleOuterFrame={depreciationSingleFrame || depreciationDetail || !!reportGrid}
          reportWorkspace={reportGrid ? { refresh: reportGrid.refresh, toolbar: <DepreciationReportExcel ready={reportGrid.exportReady} />, notes: reportGrid.notes } : undefined}
          workspaceTable={depreciationGrid ? depreciationDetail ? "detail" : "result" : undefined}
          cellLeading={stockWorkspace && runtime.rights.view === true ? (code, row) => code === "balance.name"
            ? <StockListThumbnail token={token} itemId={textValue(row["stockItem.id"] ?? resolvePath(row, "stockItem.id") ?? row["balance.stockItemId"])} />
            : null : undefined}
          gridSettingsOwner={workbench || embeddedStockTitle || embeddedGridRefresh || dockedWorkplace || reportGrid ? sessionPreferenceOwner(token) : undefined}
          initialWidthsByCode={workspaceKind && workspaceKind !== "standard-list" ? STANDARD_WORKSPACE_WIDTHS[workspaceKind] : cashGridRefresh ? CASH_STATEMENT_WIDTHS : documentWidths}
          expiryCue={workbench && runtime.tabKey === "inventory-tracking" && component.id === "liste" ? (row) => {
            if (typeof row.expiryDate !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(row.expiryDate)) return undefined;
            // Preserve the original read-only expiry semantics after removing the selection-dependent panel.
            const scope = mergeOverlay(runtime.scope, { izSatiri: row });
            if (conditionHolds("izSatiri.expiryDate < bugun", scope, false)) return "expired";
            if (conditionHolds("izSatiri.expiryDate >= bugun && izSatiri.expiryDate <= bugun + 30", scope, false)) return "near";
            return undefined;
          } : undefined}
          formats={parseColumnFormats(props.columnFormats)} toneMap={parseToneMap(props.toneMap)} positiveToneColumns={idList(props.positiveToneColumns, 20)} totals={gridReport ? [] : totals} rowsSummary={gridReport?.summary} density={props.density === "comfort" ? "comfort" : "dense"}
          selected={tableName ? runtime.selections[tableName] : undefined} onSelect={tableName ? (row, options) => runtime.select(tableName, row, options) : undefined}
          onSelectedRowsChange={props.selectableRows === true && tableName ? (rows) => {
            const fields = Array.isArray(props.selectionFields) ? props.selectionFields.filter((field): field is string => typeof field === "string") : [];
            const selectedRows = rows.map((row) => Object.fromEntries(fields.filter((field) => Object.prototype.hasOwnProperty.call(row, field)).map((field) => [field, row[field]])));
            runtime.selectMany(tableName, selectedRows);
          } : undefined}
          onBulkSelectionChange={workspaceKind && bulkDelete ? runtime.setWorkspaceBulkSelection : undefined} paging={paging}
          hideFooter={!depreciationGrid && runtime.depreciationRunPreview === true && !pager && !state.loading && state.rows.length === 0
            && isDepreciationRunPreview(component, runtime.queryById[queryName])}
          hideExportCommand={runtime.depreciationRunWorkspace}
          dockWorkspaceExcel={dockedListExcel}
          viewportEmptyMessage={depreciationGrid}
          rowActions={presentedRowActions} listWorkspace={workbench} dedicatedRowMenuColumn={workbench} showRowActionsHeading={foreignTradeList || manufacturingOrderList} rowActionsMenuOnly={workbench || component[paymentTermRowActionsMenu]} hideOpenCodeLink={measureUnitList || component[paymentTermRowActionsMenu]} cellAction={cellAction} bulkDelete={bulkDelete} emptyText={stockRequired ? MOVEMENT_STOCK_HINT : textValue(props.emptyText).trim()} idleText={textValue(props.idleText).trim()} limit={limit} status={runtime.tableStatus[component.id] ?? null}
          registerVisibleColumns={workbench && idList(props.optionalColumns, 20).length > 0
            ? (read) => runtime.registerVisibleGridColumns(component.id, read) : undefined}
          optionalColumnsRollout={idList(props.optionalColumnsRollout, 20)}
          valueLabels={{ ...parseValueLabels(props.valueLabels), ...(skippedReasonLabels ? { reason: skippedReasonLabels } : undefined) }} columnLabels={pairMap(props.columnLabels)} columnUnits={pairMap(props.columnUnits)} columnSubtexts={pairMap(props.columnSubtexts)} optionalColumns={Array.isArray(props.optionalColumns) ? props.optionalColumns.filter((code): code is string => typeof code === "string") : undefined} tools={dockedWorkplace ? { ...NO_GRID_TOOLS, columns: true } : stockUnitTools ? { ...NO_GRID_TOOLS, columns: gridToolsOf(props).columns } : compactDocumentLines ? { ...gridToolsOf(props), search: false, filters: false, columns: false, export: false, csv: false, pivot: false } : reportGrid ? { ...NO_GRID_TOOLS, columns: true } : depreciationGrid || runtime.free && props.slot === "item" ? NO_GRID_TOOLS : addressGridRefresh ? { ...gridToolsOf(props), export: false, csv: false } : gridToolsOf(props)} toolbarToggles={toolbarToggles}
          clientPageSize={pager ? undefined : typeof props.pageSize === "number" && CLIENT_PAGE_SIZES.includes(props.pageSize) ? props.pageSize : DEFAULT_CLIENT_PAGE_SIZE}
          onOpenRow={openByAction ?? (!foreignTradeList && tableName && runtime.openTables.has(tableName) ? (row) => runtime.openRow(tableName, row) : undefined)}
          cellLinks={stringList(props.cellLinks).map((item) => item.split("=", 2)[0])}
          onCellLink={(row) => { const target = stockDocumentPage(row.documentType); if (target && typeof row.documentId === "string") openWorkspacePage({ page: target, params: { id: row.documentId }, replace: false, from: pageCode }); }} />;
        return grid;
      }
      return <TenantReportWidget key={component.id} kind="dataTable" source={props.source} columns={columns} title={title || "Kayıtlar"} description={description} style={style} token={token} rowActionsEnabled={props.rowActionsEnabled === true} rowActionWorkflowId={textValue(props.rowActionWorkflowId) || undefined} rowActionLabel={textValue(props.rowActionLabel, "İşlemi başlat")} pageCode={pageCode} componentId={component.id} columnFormats={props.columnFormats} toneMap={props.toneMap} density={props.density} />;
    }
    case "form": {
      const formCode = textValue(props.formCode);
      const form = forms.find((item) => item.code === formCode);
      return form ? <div key={component.id} className="tenant-page-form-wrap" style={style}><EmbeddedCustomForm form={form} token={token} /></div> : <section className="tenant-page-block tenant-page-form" style={style} key={component.id}><h3>{title || "Form"}</h3><p>Bu sayfa için seçilen form artık yayımlanmış değil.</p></section>;
    }
    case "code": {
      const host = runtime?.codeHost ?? INERT_CODE_HOST;
      if (props.catalogMissing === true) {
        return <section className="tenant-page-block tenant-page-code-missing" style={style} key={component.id} role="note" hidden={props.hidden === true}><p>{CATALOG_MISSING_TEXT}</p></section>;
      }
      const catalogCode = textValue(props.catalogComponent);
      const frameHeight = typeof props.height === "number" && Number.isFinite(props.height) && props.height > 0 ? props.height : null;
      return <CodeFrame key={component.id} id={component.id} css={textValue(props.css)} javascript={textValue(props.javascript)}
        hidden={props.hidden === true} style={catalogCode && frameHeight !== null ? { ...style, height: `${frameHeight}px` } : style} title={title || "Yalıtılmış özel kod"}
        host={catalogCode ? catalogComponentHost(host, props.componentSettings, props.componentDefaults) : host} events={runtime?.events ?? INERT_PAGE_EVENTS} />;
    }
    case "alert": {
      if (component[customerLedgerPresentation] === "empty") return <CustomerLedgerEmptyState key={component.id} style={style} />;
      const variant = ["success", "warning", "danger", "info"].includes(textValue(props.variant)) ? textValue(props.variant) : "info";
      const role = variant === "danger" ? "alert" : "status";
      // `icon` verilen uyarı eski Stok Kartları alt notunun (NegativeStockPolicyNote) durum şeridi olarak çizilir: beyaz kart,
      // tonlu simge kutusu, kalın başlık, soluk alt metin ve sağda `value` rozeti.
      const StripIcon = ALERT_STRIP_ICONS[textValue(props.icon)];
      if (StripIcon) {
        const badge = textValue(props.value);
        return <aside key={component.id} className={`tenant-page-status-strip tone-${variant}`} style={style} role={role}>
          <span className="tenant-page-status-strip-mark" aria-hidden="true"><StripIcon size={17} /></span>
          <span className="tenant-page-status-strip-text"><b>{title || "Bilgilendirme"}</b>{text && <small>{text}</small>}</span>
          {badge && <span className="tenant-page-status-strip-badge">{badge}</span>}
        </aside>;
      }
      const alertItems = boxItemList(props.items);
      return <DismissibleBox key={component.id} dismissible={props.dismissible === true}>{(close) =>
        <aside className={`tenant-page-alert tone-${variant}${close ? " is-dismissible" : ""}`} style={style} role={role}>{close}<strong>{title || "Bilgilendirme"}</strong>{alertItems.length ? <ul>{alertItems.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : text && <p>{text}</p>}</aside>}</DismissibleBox>;
    }
    case "badge": {
      if (runtime?.customerCardStandard && (component.id === "durumAktif" || component.id === "durumPasif")) return null;
      return <PageBadge key={component.id} text={text || title || "Durum"} variant={props.variant} toneMap={props.toneMap} title={title && text ? title : undefined} style={style} />;
    }
    case "list": {
      const items = Array.isArray(props.items) ? props.items.filter((item): item is string => typeof item === "string").slice(0, 40) : [];
      return <section key={component.id} className="tenant-page-block tenant-page-list" style={style}>{title && <h3>{title}</h3>}{description && <p>{description}</p>}{items.length ? <ul>{items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul> : <p>Henüz liste öğesi eklenmedi.</p>}</section>;
    }
    case "dialog": {
      if (!runtime) return null;
      const ids = idList(props.contains, 20);
      const steps = idList(props.saveSequence, 8);
      const saveIds = steps.length > 0 ? steps : typeof props.saveQuery === "string" && props.saveQuery.trim() ? [props.saveQuery.trim()] : [];
      const saveQueries = saveIds.map((id) => runtime.queryById[id]);
      const canSave = !runtime.readOnly && saveQueries.length > 0 && saveQueries.every((query) => query && query.kind !== "read" && runtime.rights[query.kind] === true);
      const standardListEditor = runtime.standardListDialogs && props.presentation !== "drawer" && canSave;
      const dialogKinds = ids.map((id) => runtime.topLevelById[id]?.type);
      const flatFields = standardListEditor && dialogKinds.filter((kind) => kind === "formCard").length === 1
        && dialogKinds.every((kind) => kind === "formCard" || kind === "text" || kind === "label" || kind === "alert");
      // Kayıt kartı kalıbındaki pencerenin içeriği kartın bölüm/satır/not kurallarıyla (yeni kayıt kipi dahil) çizilmez.
      const compactInvoice = runtime.salesInvoiceStandard && component.id === "faturaPenceresi"
        && !canSave && props.presentation === "dialog" && ids.length === 3
        && ["faturaBasligi", "faturaDurumu", "faturaSekmeleri"].every((id) => ids.includes(id));
      const compactCashStatement = !!runtime.refreshCashStatement && component.id === "ekstrePenceresi"
        && saveIds.length === 0 && props.presentation === "dialog" && ids.length === 2
        && ids.includes("hesapBasligi") && ids.includes("hareketler")
        && runtime.topLevelById.hesapBasligi?.type === "recordHeader"
        && runtime.topLevelById.hareketler?.type === "dataTable";
      const depreciationParameters = runtime.depreciationRunWorkspace && component.id === "parametrePenceresi"
        && saveIds.length === 0 && props.presentation === "dialog" && ids.length === 1 && ids[0] === "parametreler"
        && matchesDepreciationParametersForm(runtime.topLevelById.parametreler, runtime.inputById);
      const compactCommerceDetail = !canSave && runtime.commerceDetailDialog === component.id;
      const printKind = !runtime.isPreview && !canSave && runtime.dialogs[component.id] && commerceDetailDialogs[pageCode] === component.id ? commercePrintKinds[pageCode] : undefined;
      const printId = printKind ? textValue(printKind === "sales-delivery"
        ? runtime.selections.liste?.salesDeliveryId ?? runtime.selections.liste?.id : runtime.selections.liste?.id).trim() : "";
      const printAction = printKind && printId && token
        ? <CommercePrintByIdButton key={printKind + ":" + printId} token={token} kind={printKind} recordId={printId} /> : null;
      const requestTab = component.id === "talepDetayPenceresi" ? runtime.purchaseRequestTab : undefined;
      const inner: PageRuntime = {
        compactCashStatement,
        ...runtime, ...(requestTab ? { scope: { ...runtime.scope, talepler: { rows: [requestTab.record] } } } : {}), record: undefined, compactSalesInvoice: compactInvoice,
        recordGridFrame: runtime.allowRecordGridFrame,
        compactCommerceDetail,
        commerceDocumentGrid: !runtime.isPreview && commerceDocumentDialogOpen(pageCode.startsWith("@") ? pageCode.slice(1) : undefined, { [component.id]: true }),
      };
      const renderOwned = (id: string) => {
        if (depreciationParameters && id === "parametreler")
          return <div className="depreciation-parameters-fields">
            {depreciationParameterFields.map(({ id: fieldId, label, placeholder, help, switch: isSwitch }) => {
              const input = runtime.inputById[fieldId];
              if (!input) return null;
              const bound = bindProps(input.props ?? {}, runtime.scope);
              const body = renderPageInput(input, { ...bound, label, ...(placeholder ? { placeholder } : {}) },
                {}, inner, false, lockedReason(input, bound, inner), undefined, { help, switch: isSwitch });
              return body === null ? null : <div key={fieldId} className={`dep-parameters-field dep-parameters-field--${fieldId}`}>{body}</div>;
            })}
          </div>;
        if (compactInvoice && id === "faturaDurumu") return null; // Özete taşındı.
        const owned = runtime.topLevelById[id];
        // Pencere yalnız üst düzey bileşen sahiplenir; pencere içinde pencere ve İşlem Çubuğu çizilmez.
        if (!owned || owned.type === "dialog" || owned.type === "actionBar") return null;
        const boundProps = bindProps(owned.props ?? {}, runtime.scope);
        const boundTitle = owned.type === "heading"
          ? textValue(boundProps.title) || textValue(boundProps.text)
          : textValue(boundProps.title);
        const repeatsDialogTitle = boundTitle === title || title.startsWith(`${boundTitle} ·`);
        if (ids.length === 1 && boundTitle.length > 0 && repeatsDialogTitle && owned.type === "heading") return null;
        const withoutRepeatedTitle = ids.length === 1 && boundTitle.length > 0 && repeatsDialogTitle
          ? { ...owned, props: { ...owned.props, title: "" } }
          : owned;
        return renderComponent(withoutRepeatedTitle, forms, token, pageCode, inner);
      };
      // Kalıplı sayfa: sabit iskelet (özet üstte, sekmeler sonda, pencerenin düğmeleri alt satırda Kaydet'in solunda).
      const parts = runtime.unplaced ? orderDialogParts(ids, (id) => runtime.topLevelById[id]?.type) : null;
      const footerStart = depreciationParameters
        ? <p className="depreciation-parameters-note">Dönem, kategori ve eksik ay seçimi önizlemeyi günceller. Bu pencereden fiş kaydedilmez.</p>
        : parts && parts.footer.length > 0 ? parts.footer.map((id) => <Fragment key={id}>{renderOwned(id)}</Fragment>) : undefined;
      // Kayıt penceresi açıkken (kısayollar pencere içinde çalışmaz) F2 İşlem Çubuğu'nun Yeni komutunu çalıştırır.
      const onNew = runtime.formDialog?.id === component.id ? () => { void runtime.newCommand.current?.(); } : undefined;
      const newCustomerAddress = runtime.customerCardStandard && component.id === "yeniAdresPenceresi";
      const workplaceCreate = !!runtime.workplaceGrids && component.id === "createDialog" && props.saveQuery === "createCalendar";
      const addressCardCode = newCustomerAddress ? textValue(resolvePath(runtime.scope, "kart.rows[0].code")).trim() : "";
      if (runtime.purchaseForm?.dialog === component.id) {
        if (runtime.dialogs[component.id] !== true) return null;
        const status = runtime.dialogStatus[component.id];
        const busy = runtime.dialogBusy[component.id] === true;
        const sourceReady = runtime.purchaseForm.page !== "purchase-invoice-payment-create" || !!runtime.selections.liste?.id && resolvePath(runtime.scope,"fatura.rows[0].id") === runtime.selections.liste.id;
        return <section className="purchase-request-record-tab doc-form">
          <ListPageHeader title={runtime.purchaseForm.title} listTitle={false} shellSlotBelow>
            <button type="button" className="secondary" disabled={busy} onClick={()=>runtime.requestCloseDialog(component.id)}>Vazgeç</button>
            <button type="button" className="primary page-shell-action page-shell-action--primary" disabled={!canSave || busy || !sourceReady}
              onClick={()=>runtime.saveDialog(component.id)}>{busy ? "Kaydediliyor…" : textValue(props.saveLabel).trim() || "Kaydet"}</button>
          </ListPageHeader>
          {status && <p className={`tenant-page-action-status is-${status.tone}`} role={status.tone==="error"?"alert":"status"}>{status.text}</p>}
          <section className="purchase-request-record-body">{(parts ? parts.body : ids).map(id=><Fragment key={id}>{renderOwned(id)}</Fragment>)}{footerStart && <div className="purchase-form-extra-actions">{footerStart}</div>}</section>
        </section>;
      }
      if (requestTab) return <CommerceDetailGridContext.Provider key={component.id} value={true}>
        <div className="purchase-request-record-tab doc-form">
          <ListPageHeader title={String(requestTab.record.code ?? "Satınalma talebi")} listTitle={false} shellSlotBelow>
            <button type="button" className="secondary" onClick={requestTab.onClose}>Listeye dön</button>
            {printAction}
            <button type="button" className="primary" disabled={!requestTab.canEdit}
              title={requestTab.canEdit ? undefined : "Yalnızca yetkili kullanıcının onay bekleyen ve bağlantısız talebi düzenlenebilir."}
              onClick={requestTab.onEdit}>Düzenle</button>
          </ListPageHeader>
          <section className="purchase-request-record-body">
            {(parts ? parts.body : ids).map(id => <Fragment key={id}>{renderOwned(id)}</Fragment>)}
            {footerStart}
          </section>
        </div>
      </CommerceDetailGridContext.Provider>;
      return <CommerceDetailGridContext.Provider key={component.id} value={compactCommerceDetail}><PageDialog id={component.id} title={compactInvoice ? "Satış faturası" : title || "Pencere"} presentation={props.presentation === "drawer" ? "drawer" : "dialog"}
        size={compactInvoice ? "lg" : props.size === "sm" || props.size === "lg" || props.size === "xl" || props.size === "full" ? props.size : undefined} backdropClose={props.backdropClose === true}
        trapFocus={depreciationParameters || undefined}
        className={workplaceCreate ? "tenant-page-dialog--workplace-calendar" : depreciationParameters ? "tenant-page-dialog--depreciation-parameters" : newCustomerAddress ? "tenant-page-dialog--customer-address" : compactInvoice ? "tenant-page-dialog--sales-invoice" : compactCashStatement ? "tenant-page-dialog--cash-statement" : flatFields ? "tenant-page-dialog--flat-fields" : compactCommerceDetail ? "tenant-page-dialog--commerce-detail" : undefined} hideCloseFooter={compactInvoice}
        titleContent={depreciationParameters ? <span className="depreciation-parameters-identity"><strong>{title}</strong>
          <small>Dönem amortismanı önizlemesinin kapsamını belirleyin.</small></span> : newCustomerAddress ? <span className="cari-address-dialog-identity">
          <span className="cari-address-dialog-icon"><MapPin size={19} aria-hidden="true" /></span>
          <span><strong>Yeni adres</strong>{addressCardCode && <small>Cari Kod <b>{addressCardCode}</b></small>}</span>
        </span> : undefined}
        headerEnd={printAction}
        open={runtime.dialogs[component.id] === true} onClose={() => runtime.requestCloseDialog(component.id)} renderOwned={renderOwned}
        ids={parts ? parts.body : ids} onNew={onNew}
        skeleton={parts !== null} footerStart={footerStart}
        saveInDialogOnly={standardListEditor || (runtime.topLevelById.liste?.[paymentTermRowActionsMenu] === true && ["yeniPenceresi", "duzenlePenceresi"].includes(component.id))}
        save={canSave ? { label: textValue(props.saveLabel).trim() || "Kaydet", busy: runtime.dialogBusy[component.id] === true, run: () => runtime.saveDialog(component.id),
          ...(props.saveAndNew === true ? { andNew: () => runtime.saveDialog(component.id, true) } : {}) } : undefined}
        status={runtime.dialogStatus[component.id] ?? null} returnFocus={runtime.dialogOpener(component.id)} /></CommerceDetailGridContext.Provider>;
    }
    case "editableGrid": {
      if (!runtime || !component.name) return null;
      const grid = runtime.gridFor(component);
      const disabled = componentDisabled(component, runtime);
      return <EditableGrid key={component.id} {...grid} title={title} description={runtime.unplaced ? description : ""} style={style} disabled={disabled}
        recordGridFrame={runtime.recordGridFrame}
        documentGridWidths={runtime.commerceDocumentGrid && grid.mode !== "matrix" ? grid.columns.map(c => documentLineWidth(c.code, c.inputType)) : undefined}
        disabledReason={disabled ? disabledReasonOf(component, props, runtime) || BUTTON_UNAVAILABLE : ""}
        fixedRowLabel={textValue(props.fixedRowLabel).trim()} addLabel={textValue(props.addLabel).trim() || "Satır ekle"} />;
    }
    case "customFieldsBlock": {
      if (!runtime || !component.name) return null;
      const block = runtime.blockFor(component);
      const disabled = componentDisabled(component, runtime);
      const columns = props.columns === 1 || props.columns === 3 ? props.columns : 2;
      return <CustomFieldsBlock key={component.id} {...block} title={title} columns={columns} disabled={disabled} style={style} styledEmpty={runtime.stockEditorStandard} fillViewport={runtime.customerCardStandard && component.id === "ozelAlanlar"} />;
    }
    case "stockImages": {
      if (!runtime) return null;
      const itemId = templateText("{{kart.rows[0].id}}", runtime.scope);
      if (runtime.stockEditorStandard && runtime.record?.isNew) return <RecordInfoState key={component.id} icon="images" title="Resimler"
        message="Resimler kart kaydedildikten sonra eklenebilir. Bir ana resim ve en fazla sekiz ek resim yükleyebilirsiniz." />;
      return <StockCardImageTab key={component.id} token={token} itemId={itemId || undefined} isNew={runtime.record?.isNew === true || !itemId} readOnly={props.mode !== "edit" || runtime.readOnly} />;
    }
    case "image": {
      const height = typeof props.height === "number" && Number.isFinite(props.height) ? Math.max(40, Math.min(400, Math.round(props.height))) : 160;
      return <PageImage key={component.id} url={value} alt={title} height={height} fit={props.fit === "cover" ? "cover" : "contain"} style={style} />;
    }
    case "progress": {
      const totalText = textValue(props.progressTotal).trim();
      const total = totalText !== "" && Number.isFinite(Number(totalText)) && Number(totalText) !== 0 ? Number(totalText) : null;
      const current = Number(props.value) || 0;
      const progress = Math.max(0, Math.min(100, total === null ? current : Math.round((current / total) * 100)));
      return <section key={component.id} className="tenant-page-block tenant-page-progress" style={style}><div><strong>{title || "İlerleme"}</strong><span>{progress}%</span></div><progress max={100} value={progress} aria-label={title || "İlerleme"} />{total !== null && <small className="tenant-progress-total">{`${current} / ${total}`}</small>}</section>;
    }
    case "weeklySchedule": {
      if (!runtime) return null;
      const control = typeof props.controlInput === "string" ? runtime.inputById[props.controlInput] : undefined;
      const raw = control ? runtime.inputValues[control.id] : props.value;
      return <WeeklySchedule key={component.id} value={textValue(raw)} mode={props.mode === "edit" ? "edit" : "display"}
        workplaceCreate={!!runtime.workplaceGrids && component.id === "weeklyEdit" && props.controlInput === "weeklyInput"}
        onChange={control ? (next) => runtime.setInput(control.id, next) : undefined} style={style} />;
    }
    case "dateOverrides": {
      if (!runtime) return null;
      const control = typeof props.controlInput === "string" ? runtime.inputById[props.controlInput] : undefined;
      const weekly = typeof props.weeklyInput === "string" ? runtime.inputById[props.weeklyInput] : undefined;
      const raw = control ? runtime.inputValues[control.id] : props.value;
      const weeklyRaw = weekly ? runtime.inputValues[weekly.id] : "{}";
      return <DateOverrides key={component.id} value={textValue(raw)} weeklyValue={textValue(weeklyRaw)} mode={props.mode === "edit" ? "edit" : "display"}
        workplaceCreate={!!runtime.workplaceGrids && component.id === "dateOverrideEdit" && props.controlInput === "dateOverrideInput"}
        onChange={control ? (next) => runtime.setInput(control.id, next) : undefined} style={style} />;
    }
    default: return null;
  }
}

type GridSpec = {
  name: string; mode: GridMode; columns: GridColumn[]; maxRows: number; rowKey: string; sourceQuery: string;
  /** En az satır (`minRows`, 0–100); yoksa sınır yok. */
  minRows?: number;
  /** Seçim sütunlarının sabit ilk seçenekleri (`columnStaticOptions`, "değer=Etiket") ve seçenek koşulları (`columnOptionsWhen`). */
  staticOptions: Record<string, string[]>; optionsWhen: Record<string, string>;
  /** Toplamı alınan `number` sütunları (`totals`). */
  totals: string[];
  /** `list` kipinin doldurma, seçimle doldurma ve formül ekleri (gridFill.ts). */
  engine: GridEngine;
};
/**
 * Düzenlenebilir tablonun özellikleri: kip, sütunlar, en fazla satır (1–500, varsayılan 50), en az satır, satır anahtarı, kaynak
 * sorgu ve seçim sütunlarının sabit seçenekleri ile koşulları.
 */
const gridSpecOf = (grid: ComponentDefinition): GridSpec => {
  const props = grid.props ?? {};
  const mode: GridMode = props.gridMode === "list" || props.gridMode === "matrix" ? props.gridMode : "stage";
  const maxRows = typeof props.maxRows === "number" && Number.isInteger(props.maxRows) && props.maxRows >= 1 && props.maxRows <= 500 ? props.maxRows : 50;
  const parsedColumns = mode === "matrix" ? [] : parseGridColumns(props.gridColumns);
  const engine = parseGridEngine(props, parsedColumns, mode);
  const columns = withFormulaColumns(parsedColumns, engine);
  return {
    name: grid.name ?? "", mode, columns, maxRows, engine,
    rowKey: mode === "stage" ? textValue(props.rowKey).trim() || "id" : "id", sourceQuery: mode === "stage" ? textValue(props.sourceQuery).trim() : "",
    ...(typeof props.minRows === "number" && Number.isInteger(props.minRows) && props.minRows >= 0 && props.minRows <= 100 ? { minRows: props.minRows } : {}),
    staticOptions: parseColumnEntries(props.columnStaticOptions),
    optionsWhen: Object.fromEntries(Object.entries(parseColumnEntries(props.columnOptionsWhen)).map(([code, conditions]) => [code, conditions[conditions.length - 1]])),
    totals: parseGridTotals(props.totals, columns, mode),
  };
};
/** Satır kapsamlı okuma: bir parametresi `{{<tablo>.satir.<sütun>}}` bağlıyorsa o tablonun adı (yoksa null). */
const rowScopeOf = (query: PageQueryDefinition, gridNames: ReadonlySet<string>): string | null => {
  if (query.kind !== "read") return null;
  for (const parameter of query.parameters) {
    const root = /^([A-Za-z_][A-Za-z0-9_]*)\.satir\./.exec(bindingPath(parameter.binding) ?? "")?.[1];
    if (root && gridNames.has(root)) return root;
  }
  return null;
};
/** Varyant kipinin önizleme sayısı: geçerli özelliklerin (adı ve değeri olan) farklı değer sayılarının çarpımı (200 sınırı uygulanmadan). */
const matrixVariantCount = (state: GridState) => countVariantDrafts(state.rows.slice(0, MATRIX_MAX_ROWS)
  .map((draft) => ({ name: String(draft.cells.name ?? ""), values: String(draft.cells.values ?? "") })));
/** `stage` tablosunun sabit satır (ör. ana birim) değerleri: `unique` sütunlar bunlarla da karşılaştırılır. */
const gridFixedValues = (grid: ComponentDefinition, spec: GridSpec, scope: PageScope) => spec.mode === "stage"
  ? fixedRowValues(textValue(grid.props?.fixedRowLabel), spec.columns, (path) => resolvePath(scope, path)) : undefined;
/** Bağlama yolu tablonun `satirlar`/`eklenenSatir`/`silinenSatir` alanına bakıyorsa o alan, değilse null. */
const gridBindingList = (path: string | null, name: string) => {
  if (!path || !path.startsWith(`${name}.`)) return null;
  return /^(satirlar|eklenenSatir|silinenSatir)(?:\.|\[|$)/.exec(path.slice(name.length + 1))?.[1] ?? null;
};
const bindsGrid = (query: PageQueryDefinition, name: string, list?: string) =>
  query.parameters.some((parameter) => { const bound = gridBindingList(bindingPath(parameter.binding), name); return bound !== null && (!list || bound === list); });
/**
 * Satırın kimliği (yeniden yüklemede aynı kaydı bulmak için): üst düzey `id`, yoksa iç nesnelerin `id` alanları
 * (ör. `stockItem.id`) ya da düzleştirilmiş `<ad>.id` anahtarları. Kimliği olmayan satırda null.
 */
const rowIdentity = (row: Record<string, unknown>): string | null => {
  const scalar = (value: unknown) => (typeof value === "string" || typeof value === "number") && value !== "";
  if (scalar(row.id)) return `id=${String(row.id)}`;
  const parts: string[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (value !== null && typeof value === "object" && !Array.isArray(value) && scalar((value as Record<string, unknown>).id)) parts.push(`${key}.id=${String((value as Record<string, unknown>).id)}`);
    else if (key.endsWith(".id") && scalar(value) && !(key.slice(0, -3) in row)) parts.push(`${key}=${String(value)}`);
  }
  return parts.length > 0 ? parts.sort().join("|") : null;
};
const bindsBlock = (query: PageQueryDefinition, name: string) => query.parameters.some((parameter) => bindingPath(parameter.binding) === `${name}.degerler`);
/** Verilen anahtarlar olmadan kayıt (hiçbiri yoksa aynı nesne). */
const without = <T,>(record: Record<string, T>, ids: string[]) => {
  if (!ids.some((id) => id in record)) return record;
  const next = { ...record };
  for (const id of ids) delete next[id];
  return next;
};
const LEAVE_MESSAGE = "Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?";
const PLACEHOLDER_ROOT = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)/g;

const inputIsCheckbox = (input: ComponentDefinition | undefined) => textValue(input?.props?.inputType, "text") === "checkbox";
/** Veri listesinin `limit` özelliği (1–100 tamsayı); geçersizse sınır yok. */
const tableLimit = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100 ? value : undefined);

/** Sayfa yazma yollarının kod bileşeni kancaları: beforeSave sorusu ve afterSave olayı. */
const codeWriteHooks = (events: PageEvents) => ({
  beforeWrite: (query: PageQueryDefinition) => events.beforeSave(query.name),
  afterWrite: (query: PageQueryDefinition, result: WriteResult) => events.emit("afterSave", { query: query.name, sonuc: result.sonuc ?? null }),
});

const CATALOG_MISSING_TEXT = "Bu bileşen katalogda yok.";
const SETTINGS_PREFIX = "ayarlar.";
const isSettingValue = (value: unknown): value is string | number | boolean => typeof value === "string" || typeof value === "number" || typeof value === "boolean";
const ownSetting = (bag: unknown, name: string) => bag && typeof bag === "object" && !Array.isArray(bag) && Object.prototype.hasOwnProperty.call(bag, name) && isSettingValue((bag as Record<string, unknown>)[name])
  ? (bag as Record<string, unknown>)[name] : undefined;
/** Katalog bileşeninin köprüsü: `ayarlar.<ad>` yalnız bu bileşenin ayarından (yoksa varsayılanından, o da yoksa null); başka yollar sayfa köprüsüne gider. */
const catalogComponentHost = (host: BridgeHost, settings: unknown, defaults: unknown): BridgeHost => ({
  ...host,
  get: (path) => {
    if (!path.startsWith(SETTINGS_PREFIX)) return host.get(path);
    const name = path.slice(SETTINGS_PREFIX.length);
    return ownSetting(settings, name) ?? ownSetting(defaults, name) ?? null;
  },
});
/** v1 sayfalarda bağlama/sorgu yoktur: köprü yalnız yüksekliği ve abonelikleri kabul eder, veri isteklerini reddeder. */
const V1_BRIDGE_ERROR = "Bu sayfada kod köprüsü kullanılamaz.";
const INERT_CODE_HOST: BridgeHost = {
  get: () => { throw new Error(V1_BRIDGE_ERROR); },
  setInput: () => { throw new Error(V1_BRIDGE_ERROR); },
  runQuery: async () => { throw new Error(V1_BRIDGE_ERROR); },
  callOperation: async () => { throw new Error(V1_BRIDGE_ERROR); },
  subscribe: () => undefined,
  setHeight: () => undefined,
};
const INERT_PAGE_EVENTS = createPageEvents();

const NO_RIGHTS = "Bu işlem için yetkiniz yok.";
const WRITE_BUSY = "Başka bir yazma işlemi sürüyor; biraz sonra yeniden deneyin.";
const CATALOG_WAIT_MS = 10_000;

/**
 * Sayfadaki `actionBar` bileşeninin komutlarını kabuğun İşlem Çubuğu'na kaydeder (yalnız actionBar varken bağlanır;
 * kalkınca kayıt da kalkar). Tüm yazma yolları tek uçuş kilidini paylaşır.
 */
function PageActionCommands({ barProps, runtime, page, token, flat, loadIds, onStatus, onBusy, busy, rootRef, shell = false, afterSaveFallback, afterDeleteFallback, hide = [], exportRequiresRows = false }: {
  barProps: Record<string, unknown>; runtime: PageRuntime; page: PublishedPage; token: string; flat: ComponentDefinition[];
  loadIds: string[]; onStatus: (status: ActionStatus | null) => void; onBusy: (busy: boolean) => void; busy: boolean;
  /** Sayfa içeriği: gizli (arka plandaki) sekmede ya da açık pencere varken Ctrl+F2 çalışmaz. */
  rootRef?: { current: HTMLElement | null };
  /** Kalıplı sayfa: komutları ortak çubuk değil sayfanın kabuğu çizer (`PageCommands.shell`). */
  shell?: boolean;
  /** A read-only report never exports until it has visible result rows (including keyboard commands). */
  exportRequiresRows?: boolean;
  /** Kayıttan sonrası seçilmemişken (`afterSave` kapalı) başarılı Kaydet'ten sonra çalışır (Kayıt kartının kuralı). */
  afterSaveFallback?: () => void;
  /** Başarılı Sil'den sonra çalışır (Kayıt kartı: açan sekmeye dönüş). */
  afterDeleteFallback?: () => void;
  /** Kayıt defterinde gizlenen komutlar (Kayıt kartı: yeni kayıtta Sil); çizilmez, kısayolu bir şey yapmaz. */
  hide?: StandardCommandId[];
}) {
  const inFlight = runtime.writeLock;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const latest = useRef(runtime);
  latest.current = runtime;
  /** Yeni komutunun onaysız ve sıfırlamasız çekirdeği (gezinme ya da girişleri temizleme); Kaydet ve yeni kayıttan sonra çalıştırır. */
  const newAfterSave = useRef<(() => void | Promise<void>) | null>(null);
  const buttonProps = (component: ComponentDefinition) => bindProps(component.props ?? {}, latest.current.scope);
  const buttonLabel = (id: string) => {
    const component = flat.find((item) => item.id === id && item.type === "button");
    if (!component) return undefined;
    const props = buttonProps(component);
    const label = textValue(props.text ?? props.label) || textValue(props.title);
    if (props.actionType === "workflow" && typeof props.workflowId === "string" && props.workflowId) return label || "İş akışını başlat";
    // Sorgu ve dizi her adım türünün sayfa hakkını, pencere yalnız görüntüleme hakkını ister.
    if (!actionAllowed(runtime.buttonAction(component), runtime.rights)) return undefined;
    return label || "Eylem";
  };
  const sequenceSource = (props: Record<string, unknown>, name?: string, onSuccess?: () => void): SequenceSource => ({
    props, name, onSuccess,
    onStatus: (status) => { if (mounted.current) onStatus(status); },
    onBusy: (next) => { if (mounted.current) onBusy(next); },
  });
  // `afterSaveButton`: kayıt yolu tam başarılı olunca kayıt kartları kaynak değerlerine döner (aynı değerlerle ikinci bir oluşturma
  // gitmez) ve düğmenin eylemi çalışır (ör. listeye dön); gezinilen sayfa açılış sorgularını yeniler.
  // Düz özelliklerde (`afterSaveAction: page`) sayfa doğrudan açılır; yenileme `afterSaveRefresh` ile seçilir.
  const barPlan = barCommandPlan(barProps, !!runtime.formDialog);
  const afterSavePlan = barPlan.afterSave;
  const navigateBar = (navigation: BarPageNavigation, options?: { refreshTarget?: boolean }) => {
    onStatus(null);
    const current = latest.current;
    if (current.stockCardEditorHeader && navigation.pageCode === "@inventory-stock") {
      openWorkspacePage({ page: current.stockCardOrigin ?? stockCardListFor(current.inputValues.kartTuru),
        params: {}, replace: navigation.target !== "newTab", from: current.tabKey, keepParams: true, refresh: options?.refreshTarget });
      return;
    }
    if (navigation.pageCode === "@inventory-stock-create" && (current.stockCardEditorHeader || (!current.isPreview && page.code === "@inventory-stock"))) {
      const target = current.stockCardEditorHeader ? stockCardListFor(current.inputValues.kartTuru) : "inventory-stock";
      navigation = { ...navigation, params: [`${STOCK_CARD_ORIGIN_PARAM}=${target}`, ...(navigation.params ?? [])] };
    }
    void runNavigation(navigation, latest.current.currentScope, latest.current.tabKey, options)
      .then((failure) => { if (failure && mounted.current) onStatus({ tone: "error", text: failure }); });
  };
  const afterSave = afterSavePlan.mode === "button" && afterSavePlan.button ? () => {
    if (!mounted.current) return;
    latest.current.clearRecordInputs();
    const current = latest.current;
    const target = current.buttonById[afterSavePlan.button!]?.props;
    if (current.stockCardEditorHeader && target?.actionType === "page" && target.pageCode === "@inventory-stock"
      && actionAllowed(current.buttonAction(current.buttonById[afterSavePlan.button!]), current.rights)) {
      navigateBar({ actionType: "page", pageCode: "@inventory-stock", target: textValue(target.target) }, { refreshTarget: true });
      return;
    }
    runButton(afterSavePlan.button!, { refreshTarget: true });
  } : afterSavePlan.mode === "page" && afterSavePlan.page ? () => {
    if (!mounted.current) return;
    latest.current.clearRecordInputs();
    if (!actionAllowed({ type: "navigate", rights: ["view"] }, latest.current.rights)) return;
    navigateBar(afterSavePlan.page!, afterSavePlan.refresh ? { refreshTarget: true } : undefined);
  } : afterSavePlan.mode === "off" && afterSaveFallback ? () => { if (mounted.current) afterSaveFallback(); } : undefined;

  const writeThroughBar = async (query: PageQueryDefinition, confirm: Parameters<typeof runWriteAction>[0]["confirm"], successText: string, errorPrefix: string, extraRefresh: string[] = [], onSuccess?: () => void, options?: WriteOptions) => {
    onStatus(null);
    const result = await runWriteAction({
      query, isPreview: latest.current.isPreview, inFlight, confirm,
      write: async (target, confirmWrite) => {
        if (mounted.current) onBusy(true);
        try { return await latest.current.writeFor(target, confirmWrite, options); } finally { if (mounted.current) onBusy(false); }
      },
      errorText: (cause) => writeErrorText(errorPrefix, cause),
      validate: () => latest.current.validateFor(query),
      ...codeWriteHooks(latest.current.events),
    });
    if (!mounted.current || !("ok" in result)) return;
    if (result.ok) {
      onStatus({ tone: "success", text: `${successText} (${result.affectedRows} kayıt)` });
      latest.current.rerun([...new Set([...loadIds, ...extraRefresh])]);
      onSuccess?.();
    } else if ("error" in result) onStatus({ tone: "error", text: result.error });
  };

  const runButton = (id: string, options?: { refreshTarget?: boolean }) => {
    const component = flat.find((item) => item.id === id && item.type === "button");
    if (!component) return;
    // Menü komutu oluşturulduktan sonra koşul değişmiş olabilir: gizli veya pasif düğme çalışmaz.
    if (!componentVisible(component, latest.current) || componentDisabled(component, latest.current)) return;
    const props = buttonProps(component);
    const bound = (key: string) => interpolate(textValue(props[key]), latest.current.scope).trim();
    if (props.actionType === "workflow" && typeof props.workflowId === "string") {
      const title = textValue(props.text ?? props.label) || textValue(props.title) || "İş akışını başlat";
      if (inFlight.current) return;
      inFlight.current = true;
      onStatus(null);
      void startPageWorkflow(token, props.workflowId, title, page.code, id)
        .then(() => { if (mounted.current) onStatus({ tone: "success", text: "İş akışı başlatıldı." }); })
        .catch((cause: unknown) => { if (mounted.current) onStatus({ tone: "error", text: (cause as Error).message || "İş akışı başlatılamadı." }); })
        .finally(() => { inFlight.current = false; });
      return;
    }
    const action = latest.current.buttonAction(component);
    if (!actionAllowed(action, latest.current.rights) || operationBlocked(action, latest.current)) return;
    if (action?.type === "openDialog") {
      const inlineInsert = id === "yeniDugmesi" && latest.current.inlineMeasureUnits?.canInsert
        ? latest.current.inlineMeasureUnits.insertCommand?.current : undefined;
      if (inlineInsert) { onStatus(null); inlineInsert(); return; }
      const createKind = latest.current.requestCreateStandard && !latest.current.isPreview && !props.assignments && standardRequestCreateKind(latest.current.tabKey, id, props.dialogId);
      if (createKind) { openRequestCreate(createKind); return; }
      latest.current.openDialog(props.dialogId as string, document.activeElement instanceof HTMLElement ? document.activeElement : null);
      if (Array.isArray(props.assignments)) latest.current.applyAssignments(props, {});
      return;
    }
    if (action?.type === "setInput") { onStatus(null); latest.current.applyAssignments(component.props ?? {}, {}); return; }
    if (action?.type === "navigate") {
      onStatus(null);
      void runNavigation(invoiceNavigationProps(component), latest.current.currentScope, latest.current.tabKey, options)
        .then((failure) => { if (failure && mounted.current) onStatus({ tone: "error", text: failure }); });
      return;
    }
    if (usesSequence(action, props)) {
      onStatus(null);
      void latest.current.runSequence(sequenceSource(component.props ?? {}, component.name));
      return;
    }
    const query = action?.query;
    if (!query) return;
    if (query.kind === "read") { latest.current.rerun([query.id]); return; }
    const refresh = Array.isArray(props.refreshQueries) ? props.refreshQueries.filter((item): item is string => typeof item === "string") : [];
    void writeThroughBar(query, {
      enabled: props.confirmEnabled === true, text: bound("confirmText"),
      tone: query.kind === "delete" || query.kind === "update" ? "danger" : "default",
    }, bound("successMessage") || "İşlem tamamlandı.", bound("errorMessage"), refresh, undefined,
      // Confirm and write the very same selection, even if a refresh completes while the dialog is open.
      query.kind === "delete" ? { bindingScope: latest.current.scope } : undefined);
  };

  const tradeExportPending = (current: PageRuntime, table: ComponentDefinition, state: QueryState) => {
    if (page.source !== "standard" || page.code !== "@foreign-trade" || table.id !== "liste" || runtime.isPreview) return false;
    const query = current.queryById.dosyalar;
    if (!query || state.loading || !state.ranWith || state.error) return true;
    return !Object.entries(resolveQueryParameters(query, current.scope)).every(([key, value]) => value === state.ranWith?.[key]);
  };

  const exportTable = async (tableId: string, format: "xlsx" | "csv" = "xlsx") => {
    const current = latest.current;
    const table = current.tableById[tableId];
    const loaded = table && typeof table.props?.query === "string" ? current.states[current.queryNames[table.props.query]] : undefined;
    if (!table || !loaded || tradeExportPending(current, table, loaded)) return;
    // Aktarım listede görünen (süzgeç alanının sayfada uyguladığı) satırları kullanır.
    const state = current.visibleRows(table, loaded);
    const configured = idList(table.props?.columns, 20);
    const optional = idList(table.props?.optionalColumns, 20);
    const respectVisibility = tableId === current.workspaceListId && !!current.standardListWorkspace
      && configured.length > 0 && optional.length > 0;
    const exportLabels = table[movementGridLayout] || respectVisibility ? pairMap(table.props?.columnLabels) : {};
    const exportColumns = respectVisibility
      ? optionalListExportColumns(state.columns, configured, optional, current.visibleGridColumns(tableId), exportLabels)
      : table[movementGridLayout] ? state.columns.map((column) => ({ ...column, label: exportLabels[column.code] ?? column.label })) : state.columns;
    const chosen = respectVisibility ? exportColumns.map((column) => column.code)
      : Array.isArray(table.props?.columns) ? table.props.columns.filter((column): column is string => typeof column === "string").slice(0, 20) : [];
    if (respectVisibility && exportColumns.length === 0) return;
    const title = interpolate(textValue(table.props?.title), current.scope).trim() || "Liste";
    // `limit`: aktarım da yalnız çizilen satırları kullanır.
    const limit = tableLimit(table.props?.limit);
    const rows = limit !== undefined ? state.rows.slice(0, limit) : state.rows;
    if (exportRequiresRows && (loaded.loading || loaded.error || rows.length === 0)) return;
    onStatus(null);
    try {
      // CSV: eski listelerle aynı yardımcı (UTF-8 BOM, virgül ayraç, formül korumalı hücreler).
      if (format === "csv") downloadCsv(`${page.code}.csv`, exportRows(exportColumns, rows, chosen));
      else await downloadXlsx(`${page.code}.xlsx`, title, exportRows(exportColumns, rows, chosen));
      // Sunucu sayfalı liste her zaman "kesilmiş"tir: yalnız görünen sayfa aktarılır ve bu bildirilir.
      if (mounted.current && table.props?.paging === "server") onStatus({ tone: "warning", text: `Yalnız görünen sayfa aktarıldı (${state.rows.length} satır).` });
      else if (mounted.current && state.truncated) onStatus({ tone: "warning", text: `Liste ilk ${state.rows.length} satırla sınırlı` });
    } catch (cause) {
      if (mounted.current) onStatus({ tone: "error", text: (cause as Error).message || (format === "csv" ? "CSV dosyası oluşturulamadı." : "Excel dosyası oluşturulamadı.") });
    }
  };

  // Checkbox selection is independent of the focused record. Only route the toolbar to it
  // when the primary grid and the toolbar are bound to the very same delete operation.
  const workspaceBulkDelete = (current: PageRuntime, queryId: string) => {
    const table = current.workspaceListId ? current.tableById[current.workspaceListId] : undefined;
    const selection = current.workspaceBulkSelection;
    if (!table || !selection || textValue(table.props?.bulkDeleteQuery).trim() !== queryId) return undefined;
    const state = current.states[current.queryNames[textValue(table.props?.query)]];
    const visible = state && !state.loading && !state.error ? current.visibleRows(table, state).rows : [];
    const ready = selection.rows.every((row) => visible.includes(row));
    return { table, selection, ready };
  };

  const guardedDeleteReason = (current: PageRuntime, queryId: string): string | undefined => {
    const table = current.workspaceListId ? current.tableById[current.workspaceListId] : undefined;
    const operation = current.queryById[queryId]?.operation;
    const isStockCategory = operation === "stok.kategori.sil";
    if (queryId !== "sil" || (!isStockCategory && (operation !== "tanim.vade.sil" || !table?.[paymentTermRowActionsMenu])) || !table?.name) return undefined;
    const checked = workspaceBulkDelete(current, queryId);
    const focused = current.selections[table.name];
    const rows = checked?.selection.rows ?? (focused ? [focused] : []);
    const state = current.states[current.queryNames[textValue(table.props?.query)]];
    const visible = state && !state.loading && !state.error ? current.visibleRows(table, state).rows : [];
    if (!rows.length || rows.some((row) => !visible.includes(row))) return "Önce bir kayıt seçin";
    const tableName = table.name;
    // Keep the canonical per-record condition, including admin and usageCount == 0.
    if (rows.some((row) => (isStockCategory ? row.canDelete !== true : row.usageCount !== 0)
      || !barCommandVisible(barProps, mergeOverlay(current.scope, { [tableName]: { seciliSatir: row } }))("delete")))
      return isStockCategory ? "Yalnızca kullanılmayan ve alt kategorisi olmayan kategoriler firma yöneticisince silinebilir."
        : "Kullanılan tanım silinemez; pasifleştirin. Silme yalnız firma yöneticisindedir.";
  };
  const deleteId = textValue(barProps.deleteQuery).trim();
  const paymentTermToolbar = deleteId === "sil" && runtime.queryById[deleteId]?.operation === "tanim.vade.sil"
    && !!(runtime.workspaceListId && runtime.tableById[runtime.workspaceListId]?.[paymentTermRowActionsMenu]);
  const categoryToolbar = deleteId === "sil" && runtime.queryById[deleteId]?.operation === "stok.kategori.sil";
  const checkedDelete = workspaceBulkDelete(runtime, deleteId);
  const foreignTradeToolbar = shell && !runtime.isPreview && page.source === "standard" && page.code === "@foreign-trade"
    && barProps.openButton === "acDugmesi" && runtime.queryById.dosyalar?.operation === "disTicaret.dosya.listele";
  const commands = buildPageCommands(barProps, {
    rights: runtime.rights, busy,
    queryKind: (id) => runtime.queryById[id]?.kind,
    inputIds: new Set(Object.values(runtime.inputById).filter((input) => input.props?.hidden !== true && componentVisible(input, runtime)).map((input) => input.id)),
    searchBarIds: new Set(flat.filter((component) => component.type === "filterBar" && component.props?.search === true
      && componentVisible(component, runtime) && !!runtime.filterBarFor(component)?.search).map((component) => component.id)),
    tableState: (tableId) => {
      const table = runtime.tableById[tableId];
      const state = table && typeof table.props?.query === "string" ? runtime.states[runtime.queryNames[table.props.query]] : undefined;
      const noRows = !!table && !!state && exportRequiresRows && runtime.visibleRows(table, state).rows.length === 0;
      return state ? { loading: state.loading || neverRan(state) || (!!table && tradeExportPending(runtime, table, state)), error: state.error || (noRows ? "Aktarılacak rapor satırı yok." : undefined), rowCount: state.rowCount } : undefined;
    },
    buttonLabel,
    inlineButtonIds: !shell || foreignTradeToolbar ? undefined : new Set(flat.filter((component) => component.type === "button"
      && Array.isArray(barProps.moreButtons) && (barProps.moreButtons as unknown[]).includes(component.id)
      && typeof component.props?.visibleWhen === "string" && /\b[A-Za-z_]\w*\.seciliSatir(?:\.|\b)/.test(component.props.visibleWhen))
      .map((component) => component.id)),
    buttonDanger: (id) => {
      if (!shell) return false;
      const component = flat.find((item) => item.id === id && item.type === "button");
      if (!component) return false;
      const props = component.props ?? {};
      const action = runtime.buttonAction(component);
      const operation = `${component.id} ${textValue(props.actionType)} ${textValue(props.queryId)} ${action?.type === "query" ? action.query?.kind ?? "" : ""}`;
      if (/iptal|sil|void|delete|cancel/i.test(operation)) return true;
      const confirmation = `${textValue(props.confirmText)} ${textValue(props.confirmTitle)}`;
      return props.confirmEnabled === true && /iptal|sil|void|delete|cancel|geri al[ıi]namaz/i.test(confirmation);
    },
    // Aktarım tablosu ya da bir sahibi `visibleWhen` ile gizliyse Excel/CSV gizlenir.
    tableVisible: (tableId) => runtime.ancestorsOf(tableId).every((id) => {
      const component = flat.find((item) => item.id === id);
      return !component || componentVisible(component, runtime);
    }),
    buttonGate: (id) => {
      const component = flat.find((item) => item.id === id && item.type === "button");
      if (!component) return undefined;
      if (!componentVisible(component, runtime)) {
        // Keep the built-in stock movement shortcut discoverable before a card is selected.
        // Do not override a firm's custom visibility condition or a different action.
        const isStockMovements = shell && id === "hareketlerDugmesi"
          && (page.code === "@inventory-stock" || runtime.tabKey === "inventory-stock")
          && component.props?.actionType === "page" && component.props?.pageCode === "@inventory-stock-movements"
          && component.props?.visibleWhen === "liste.seciliSatir.stockItem.id != null";
        return isStockMovements ? { disabled: true, disabledReason: "Önce bir stok kartı seçin." } : { hidden: true };
      }
      if (operationBlocked(runtime.buttonAction(component), runtime)) return { disabled: true, disabledReason: NO_OPERATION_RIGHT };
      if (!componentDisabled(component, runtime)) return undefined;
      return { disabled: true, disabledReason: disabledReasonOf(component, buttonProps(component), runtime) || BUTTON_UNAVAILABLE };
    },
    deleteNeedsSelection: (() => {
      const deleteQuery = latest.current.queryById[typeof barProps.deleteQuery === "string" ? barProps.deleteQuery.trim() : ""];
      if (deleteQuery && checkedDelete) return !checkedDelete.ready;
      return !!deleteQuery && deleteQuery.parameters.some((parameter) => {
        const table = /^([A-Za-z_][A-Za-z0-9_]*)\.seciliSatir(?:\.|$)/.exec(bindingPath(parameter.binding) ?? "")?.[1];
        return !!table && !runtime.selections[table];
      });
    })(),
    queryAllowed: (id) => runtime.queryAllowed(id),
    commandVisible: (id) => ((paymentTermToolbar || categoryToolbar) && id === "delete") || barCommandVisible(barProps, runtime.scope)(id),
    readOnly: runtime.readOnly,
    formDialog: runtime.formDialog ? {
      hasRecord: runtime.formDialog.hasRecord, recordLoading: runtime.formDialog.recordLoading, recordFailed: runtime.formDialog.recordFailed,
      open: () => latest.current.formDialog?.open(document.activeElement instanceof HTMLElement ? document.activeElement : null),
      startNew: (focusId) => latest.current.formDialog?.startNew(focusId, document.activeElement instanceof HTMLElement ? document.activeElement : null),
    } : undefined,
    tableSelected: (tableId) => {
      const name = runtime.tableById[tableId]?.name;
      return !!name && !!runtime.selections[name];
    },
    run: {
      navigate: (navigation) => navigateBar(navigation),
      clearInputs: (ids) => ids.forEach((id) => latest.current.setInput(id, inputIsCheckbox(latest.current.inputById[id]) ? false : "")),
      write: (queryId, kind) => {
        const query = latest.current.queryById[queryId];
        if (!query) return;
        if (kind === "save") void writeThroughBar(query, { enabled: false }, "İşlem tamamlandı.", "", [], afterSave);
        else {
          if (guardedDeleteReason(latest.current, query.id)) return;
          const checked = workspaceBulkDelete(latest.current, query.id);
          if (checked) {
            if (checked.ready) void latest.current.bulkDelete(checked.table, query, checked.selection.rows)
              .then((ran) => { if (ran) checked.selection.clear(); });
            return;
          }
          void writeThroughBar(query, { enabled: true, title: barDeleteConfirmTitle(barProps.deleteConfirmText, latest.current.scope), confirmLabel: "Sil", tone: "danger" }, "İşlem tamamlandı.", "", [],
            afterDeleteFallback ? () => { if (mounted.current) afterDeleteFallback(); } : undefined, { recordDelete: query.operation !== "stok.kategori.sil" });
        }
      },
      saveSequence: () => {
        onStatus(null);
        void latest.current.runSequence(sequenceSource(barProps, undefined, afterSave));
      },
      // Kaydet ve yeni: kayıttan sonra eylemi yerine Yeni'nin sıfırlaması (onaysız: değişiklikler az önce kaydedildi) çalışır.
      saveAndNew: () => {
        const startNext = () => {
          if (!mounted.current) return;
          latest.current.startNew();
          latest.current.clearRecordInputs();
          const next = newAfterSave.current;
          void Promise.resolve(next?.()).then(() => {
            if (mounted.current) onStatus({ tone: "success", text: "Kaydedildi. Yeni kayıt için alanlar temizlendi." });
          });
        };
        const saveId = textValue(barProps.saveQuery).trim();
        onStatus(null);
        if (idList(barProps.saveSequence, 8).length > 0) { void latest.current.runSequence(sequenceSource(barProps, undefined, startNext)); return; }
        const query = latest.current.queryById[saveId];
        if (query) void writeThroughBar(query, { enabled: false }, "İşlem tamamlandı.", "", [], startNext);
      },
      refresh: () => latest.current.rerun(loadIds),
      focus: (inputId) => document.getElementById(`page-input-${inputId}`)?.focus(),
      print: () => window.print(),
      exportTable: (tableId, format) => void exportTable(tableId, format),
      button: runButton,
    },
  });
  if (paymentTermToolbar && shell && !runtime.isPreview && page.source === "standard"
    && page.code === "@customer-payment-terms" && barProps.openButton === "duzenleDugmesi" && !commands.open?.hidden) {
    const editAction = (current: PageRuntime) => {
      const table = current.workspaceListId ? current.tableById[current.workspaceListId] : undefined;
      const button = current.buttonById.duzenleDugmesi;
      if (!table?.name || !table[paymentTermRowActionsMenu] || button?.props?.dialogId !== "duzenlePenceresi"
        || current.queryById.guncelle?.operation !== "tanim.vade.guncelle") return { reason: BUTTON_UNAVAILABLE };
      if (!current.rights.view || !current.rights.update || current.paymentTermEditAllowed !== true || current.readOnly
        || resolvePath(current.scope, "kullanici.rol") !== "TenantAdmin") return { reason: NO_OPERATION_RIGHT };
      const state = current.states[current.queryNames[textValue(table.props?.query)]];
      const visible = state && !state.loading && !state.error ? current.visibleRows(table, state).rows : [];
      const checked = current.workspaceBulkSelection?.rows ?? [];
      const row = paymentTermEditRow(checked, current.selections[table.name], visible);
      if (!row || typeof row.id !== "string" || !row.id.trim()) return { reason: "Düzenlemek için tek bir kayıt seçin." };
      const rowRuntime = { ...current, scope: mergeOverlay(current.scope, { [table.name]: { seciliSatir: row } }) };
      if (!componentVisible(button, rowRuntime) || componentDisabled(button, rowRuntime) || busy)
        return { reason: disabledReasonOf(button, bindProps(button.props ?? {}, rowRuntime.scope), rowRuntime) || BUTTON_UNAVAILABLE };
      return { table, button, row };
    };
    const target = editAction(runtime);
    commands.open = { label: "Düzenle", disabledReason: target.reason, run: target.reason ? undefined : () => {
      const current = latest.current;
      const next = editAction(current);
      if (next.table && next.button && next.row) current.runRowAction(next.table, next.button, next.row,
        document.activeElement instanceof HTMLElement ? document.activeElement : null);
    } };
  }
  if (shell && runtime.tableById.liste?.[salesOrderFullPageList] && barProps.openButton === "acDugmesi") {
    const orderCommand = (edit: boolean) => {
      const key = edit ? "open" : "view";
      const label = edit ? "Düzenle" : "Görüntüle";
      if (barCommandHidden(barProps, key, barCommandVisible(barProps, runtime.scope))) return { hidden: true };
      const availability = (current: PageRuntime) => {
        if (!current.rights.view || !current.operationAllowed("satis.siparis.getir")
          || (edit && (!current.rights.update || current.readOnly || !current.operationAllowed("satis.siparis.guncelle")))) return NO_OPERATION_RIGHT;
        const row = current.selections.liste;
        if (!row?.id) return "Önce bir sipariş seçin.";
        if (edit && row.status !== "Draft") return "Yalnızca taslak siparişler düzenlenebilir.";
        return busy ? BUTTON_UNAVAILABLE : undefined;
      };
      const disabledReason = availability(runtime);
      return { label, disabledReason, run: disabledReason ? undefined : () => {
        const current = latest.current;
        const table = current.tableById.liste;
        const button = current.buttonById[edit ? "duzenleDugmesi" : "acDugmesi"];
        const row = current.selections.liste;
        if (!availability(current) && table && button && row) current.runRowAction(table, button, row,
          document.activeElement instanceof HTMLElement ? document.activeElement : null);
      } };
    };
    commands.open = orderCommand(true);
    commands.view = orderCommand(false);
  }
  const salesRequestToolbar = shell && !runtime.isPreview && !runtime.readOnly && page.source === "standard"
    && page.code === "@sales-customer-requests" && barProps.openButton === "acDugmesi";
  if (foreignTradeToolbar && !runtime.readOnly) {
    const availability = (current: PageRuntime, edit: boolean) => {
      if (!current.rights.view || !current.operationAllowed("disTicaret.dosya.getir")
        || (edit && (!current.rights.update || !current.operationAllowed("disTicaret.dosya.guncelle")))) return NO_OPERATION_RIGHT;
      const record = current.selections.liste;
      if (!record?.id) return "Önce bir dosya seçin.";
      if (edit && record.status !== "Draft" && record.status !== "Booked") return "Yalnız Taslak ve Planlandı dosyalar düzenlenebilir";
      return busy ? BUTTON_UNAVAILABLE : undefined;
    };
    const canCreate = runtime.rights.insert === true && runtime.operationAllowed("disTicaret.dosya.olustur");
    if (!canCreate) {
      if (commands.new && !commands.new.hidden) commands.new = { label: "İthalat dosyası", disabledReason: NO_OPERATION_RIGHT };
      commands.more = commands.more?.filter((item) => item.id !== "ihracatDugmesi");
    }
    const tradeCommand = (edit: boolean) => {
      if (barCommandHidden(barProps, edit ? "open" : "view", barCommandVisible(barProps, runtime.scope))) return { hidden: true };
      const disabledReason = availability(runtime, edit);
      return { label: edit ? "Düzenle" : "Görüntüle", disabledReason, run: disabledReason ? undefined : () => {
        if (availability(latest.current, edit)) return;
        navigateBar({ actionType: "page", pageCode: "@foreign-trade-case", target: "newTab",
          params: ["id={{liste.seciliSatir.id}}", ...(edit ? [] : [VIEW_MODE_PARAM + "=" + VIEW_MODE_VALUE])] });
      } };
    };
    commands.open = tradeCommand(true);
    commands.view = tradeCommand(false);
  }
  if (salesRequestToolbar) {
    const recordCommand = (mode: "edit" | "view") => {
      const edit = mode === "edit";
      const id = edit ? "duzenleDugmesi" : "acDugmesi";
      const item = flat.find((component) => component.id === id && component.type === "button");
      const label = edit ? "Düzenle" : "Görüntüle";
      if (!item || commands.open?.hidden || barCommandHidden(barProps, mode === "view" ? "view" : "open", barCommandVisible(barProps, runtime.scope)))
        return { hidden: true };
      const disabled = (current: PageRuntime) => !current.rights.view || !current.queryAllowed("talep")
        || (edit && (!current.rights.update || !current.queryAllowed("guncelle"))) ? NO_OPERATION_RIGHT
        : !current.selections.liste?.id ? "Bir talep seçin."
        : !componentVisible(item, current) || componentDisabled(item, current)
          ? disabledReasonOf(item, bindProps(item.props ?? {}, current.scope), current) || BUTTON_UNAVAILABLE
          : busy ? BUTTON_UNAVAILABLE : undefined;
      const disabledReason = disabled(runtime);
      return { label, disabledReason, run: disabledReason ? undefined : () => {
        if (!disabled(latest.current)) runButton(id);
      } };
    };
    const view = recordCommand("view");
    commands.open = recordCommand("edit");
    commands.view = view;
  }
  if (shell && runtime.standardListWorkspace === "customers" && page.code === "@customers" && commands.more) {
    const party = runtime.selections.liste;
    const entries = commands.more.filter((item) => !customerSalesActions.some((action) => action.id === item.id));
    if (runtime.rights.view && !runtime.readOnly && activePartyId(party) && isSalesParty(party?.type)) {
      const original = commands.more;
      entries.unshift(...customerSalesActions.flatMap((action) => {
        const item = original.find((entry) => entry.id === action.id);
        if (!item && action.id !== "yeniSatisTalebi") return [];
        return [{ ...item, id: action.id, label: action.label,
          run: () => openSalesDocumentFor(action, latest.current.selections.liste, latest.current) }];
      }));
    }
    if (runtime.rights.view && !runtime.readOnly && activePartyId(party) &&
      isPurchaseParty(party?.type) && resolvePath(runtime.scope, "kullanici.rol") === "TenantAdmin") {
      entries.unshift(...customerPurchaseDocuments.map((action) => ({ id: action.id, label: action.label,
        run: () => openPurchaseDocumentFor(action, latest.current.selections.liste, latest.current) })));
    }
    commands.more = entries;
  }
  const statementAction = shell && runtime.refreshCashStatement && flat.find((item) =>
    item.id === "acDugmesi" && item.type === "button" && item.props?.actionType === "openDialog"
    && item.props?.dialogId === "ekstrePenceresi");
  if (statementAction && actionAllowed(runtime.buttonAction(statementAction), runtime.rights)
    && componentVisible(statementAction, runtime)) {
    const selected = Boolean(runtime.selections.liste?.id);
    const disabledReason = !selected ? "Önce bir kasa seçin." : componentDisabled(statementAction, runtime)
      ? disabledReasonOf(statementAction, buttonProps(statementAction), runtime) || BUTTON_UNAVAILABLE : undefined;
    commands.inlineMore = [...(commands.inlineMore ?? []), {
      id: "cash-statement", label: "Hareketler", disabledReason,
      run: disabledReason ? undefined : () => {
        if (latest.current.selections.liste?.id && latest.current.queryAllowed("ekstre")) runButton(statementAction.id);
      },
    }];
  }
  if (commands.delete?.run) {
    const blocked = guardedDeleteReason(runtime, deleteId);
    if (blocked) commands.delete = { disabledReason: blocked };
    else if (checkedDelete?.ready) commands.delete.selectionCount = checkedDelete.selection.rows.length;
  }
  // Yeni: kaydedilmemiş değişiklik varsa önce sorulur; devam edilirse tablolar, bloklar ve kayıt sonuçları da sıfırlanır.
  const clearAndFocus = commands.new?.run;
  newAfterSave.current = clearAndFocus ?? null;
  if (commands.new && clearAndFocus) {
    commands.new = {
      ...commands.new,
      run: async () => {
        if (!(await confirmStartNew(latest.current.isDirty()))) return;
        latest.current.startNew();
        // Yeni bir düğmeyi çalıştırıyorsa (ör. aynı kayıt ekranını parametresiz açar) kayıt kartları da boşalır.
        if (barPlan.new.mode === "button" || barPlan.new.mode === "page") latest.current.clearRecordInputs();
        await clearAndFocus();
      },
    };
  }
  // Kayıt defterinden gizlenen komutlar (`hiddenCommands` gibi yalın `{ hidden: true }`); kalıp kabuğu bu görünümü çizer.
  for (const id of hide) commands[id] = { hidden: true };
  if (shell) commands.shell = true;
  // Kayıt penceresi açıkken F2 aynı Yeni komutunu (onay dahil) çalıştırır. Gizli komutun (`hiddenCommands` / `commandWhen`)
  // `run`'ı yoktur: gizli Aç'ta satıra çift tıklama / Enter, gizli Yeni'de pencere içi F2 bir şey yapmaz.
  runtime.newCommand.current = commands.new?.run && !commands.new.disabledReason ? commands.new.run : null;
  // Enter/double-click still open the read-only page, not the toolbar's Edit action.
  const rowOpen = salesRequestToolbar ? commands.view : commands.open;
  runtime.openCommand.current = rowOpen?.run && !rowOpen.disabledReason ? rowOpen.run : null;
  usePageCommands(commands);
  // Ctrl+F2 = Kaydet ve yeni (kayıt formlarındaki gibi): yalnız görünen sekmede ve açık pencere yokken.
  const saveAndNewRun = commands.barItems?.find((item) => item.id === SAVE_AND_NEW_COMMAND_ID);
  useWindowKeyDown(!!saveAndNewRun, (event) => {
    if (event.key !== "F2" || !event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
    const root = rootRef?.current;
    if (!root || root.closest("[hidden]") || openDialogs().length > 0) return;
    event.preventDefault();
    void saveAndNewRun?.run?.();
  });
  return null;
}

/**
 * Komut çubuklu kalıplı sayfanın kabuğu: kayıt defterinin bu görünüm için birleştirdiği komutları (sayfanın ve açık formların)
 * okur, sayfa düğmeleriyle sabit sıraya dizer ve kalıba "⋯" menüsüyle verir. Yalnız komut çubuğu varken çizilir; çubuksuz kalıplı
 * sayfa kabuğa menü vermez ve Alt+İ'yi üstlenmez.
 */
function WorkplaceCalendarGridNew() {
  const action = shellCommandActions(useViewPageCommands(), []).actions.find(item => item.command === "new");
  return action ? <PageShellActionButton action={action} /> : null;
}

function TemplateShellCommands({ barId, pageButtons, keepPagePrimary, dockWorkplace, children }: {
  barId: string; pageButtons: ShellAction[]; keepPagePrimary?: boolean; dockWorkplace?: boolean;
  children: (actions: ShellAction[], commands: ShellCommandsProps) => ReactNode;
}) {
  const { actions, menu, moreMenuHidden } = shellCommandActions(useViewPageCommands(), pageButtons, { keepPagePrimary });
  return <>{children(dockWorkplace ? actions.filter(action => !["new", "refresh", "export"].includes(action.command ?? "")) : actions,
    { menu, moreMenuHidden, barAnchor: <AnchorMark id={barId} /> })}</>;
}

/** Sayfa içeriği: v2 tanımlarda sorguları çalıştırır, girişleri ve ızgara seçimini tutar, bağlama kapsamını kurar. v1'de bağlama yoktur. */
function PageBody({ page, components, queryDefinitions, isV2, pageTemplate = null, token, previewId, systemScreenKey, tabKey, pageParams, legacyLink = null, onTitle, initialStatus = null, onRestart, adaptDeliveryOverride = false, onInlineGridDirty, manufacturingSalesDraft, purchaseRequestTab, purchaseFormSeed }: {
  purchaseFormSeed?: Record<string,Record<string,unknown>>;
  purchaseRequestTab?: PurchaseRequestTab;
  page: PublishedPage; components: ComponentDefinition[]; queryDefinitions: ReturnType<typeof readPageQueries>; isV2: boolean;
  /** Sayfa tanımındaki kalıp (yoksa null: eski çizim). Liste yerinde tablo yoksa da eski çizim kullanılır. */
  pageTemplate?: PageTemplate | null; token: string; previewId?: string; systemScreenKey?: string;
  adaptDeliveryOverride?: boolean;
  manufacturingSalesDraft?: ProductionDraft;
  onInlineGridDirty?: (dirty: boolean) => void;
  /** Sayfanın çalışma sekmesi anahtarı ve "Sayfa aç" eyleminin verdiği parametreler (`{{sayfa.parametre.<ad>}}`). */
  tabKey?: string; pageParams: PageParams;
  /** İşlem çubuklu sayfada başlık satırına konan "Eski ekranda aç" bağlantısı. */
  legacyLink?: ReactNode;
  /** Görünen ilk `pageTitle` başlığının metni (yoksa null): sayfa üst bilgisinin başlığı olur. */
  onTitle?: (title: string | null, recordTitle: boolean) => void;
  /** Gövde yeniden kurulunca gösterilen işlem bildirimi (kayıt kartı kaydedilip temizlendi ya da yeniden açıldı). */
  initialStatus?: ActionStatus | null;
  /** Gövdeyi baştan kurar (kayıt kartında yeni kayıt kaydedildi, form temizlenir); `status` yeni gövdede görünür. */
  onRestart?: (status: ActionStatus | null) => void;
}) {
  // Görüntüleme kipi: başka bir sayfanın Görüntüle komutu bu sayfayı `mode=view` ile açtı (kayıt salt okunur).
  const [activeTabLabel, setActiveTabLabel] = useState("");
  const onCanvas = useContext(CanvasAnchorContext);
  const formCandidate = purchaseFormOf(tabKey);
  const purchaseForm = !previewId && !onCanvas && page.source === "standard" && formCandidate?.screen === systemScreenKey ? formCandidate : undefined;
  const purchaseQuoteCreate = purchaseForm?.page === "purchase-quote-create";
  const stockEditorStandard = !previewId && !onCanvas && page.source === "standard" && page.code === "@inventory-stock-create";
  const stockCardEditorHeader = stockEditorStandard || (!previewId && !onCanvas
    && systemScreenKey === "inventory-stock-create" && page.source === "override" && pageTemplate?.name === "record"
    && components.some((component) => component.id === "kartOzeti" && component.type === "recordHeader")
    && components.some((component) => component.id === "kimlikKarti" && idList(component.props?.inputs).includes("kategori")));
  const stockOrigin = stockCardOrigin(pageParams[STOCK_CARD_ORIGIN_PARAM]);
  const movementOwner = components.some((component) => component[movementGridLayout]) ? sessionPreferenceOwner(token) : null;
  const [migratedMovementOwner, setMigratedMovementOwner] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (movementOwner !== null) migrateMovementGrid(movementOwner);
    setMigratedMovementOwner(movementOwner);
  }, [movementOwner]);
  const listedComponent = isV2 && pageTemplate?.name === "list"
    ? components.find((component) => component.type === "dataTable" && component.props?.slot === "list") : undefined;
  const assignmentWorkspace = !previewId && !onCanvas && systemScreenKey === "fixed-asset-assignments"
    && (page.source === "standard" || page.source === "override") && !!listedComponent
    && queryDefinitions.some((query) => query.id === listedComponent.props?.query && query.operation === "duranVarlik.zimmet.liste");
  const fixedAssetCategoryWorkspace = !previewId && !onCanvas && systemScreenKey === "fixed-asset-categories"
    && (page.source === "standard" || page.source === "override") && listedComponent?.id === "liste"
    && queryDefinitions.some((query) => query.id === listedComponent.props?.query && query.operation === "duranVarlik.kategori.listele");
  const dockGridExcel = assignmentWorkspace || fixedAssetCategoryWorkspace;
  const workspaceList = !previewId && !onCanvas && (page.source === "standard" || adaptDeliveryOverride || dockGridExcel)
    ? listedComponent : undefined;
  const standardWorkspace = workspaceList
    ? page.code === "@customers" ? "customers" : page.code === "@inventory-stock" ? "inventory-stock" : "standard-list"
    : undefined;
  // These lists had record data or workflow context unavailable in any other view.
  // Keep the grid full width and reveal that information only on explicit request.
  const factsAvailable = standardWorkspace === "standard-list" && ([
    "@hr-employees", "@sales-customer-requests", "@sales-purchase-quotes",
    "@sales-distribution", "@manufacturing-cost-variance",
  ] as readonly string[]).includes(page.code);
  const factsDialogId = useId();
  const [factsSelection, setFactsSelection] = useState<{ row: Record<string, unknown>; opener: HTMLElement | null } | null>(null);
  const workspaceDetailActionIds = useMemo(() => {
    if (standardWorkspace !== "standard-list" || factsAvailable) return [];
    const detail = components.find((component) => component.props?.slot === "detail");
    return detail ? [
      ...idList(detail.props?.actionIds),
      ...flattenComponents(detail.children ?? []).filter((child) => child.type === "button").map((child) => child.id),
    ] : [];
  }, [components, standardWorkspace, factsAvailable]);
  const [workspacePageSize, setWorkspacePageSize] = useState<number | undefined>();
  const readOnly = isV2 && pageParams[VIEW_MODE_PARAM] === VIEW_MODE_VALUE;
  const [touched, setTouched] = useState<Record<string, InputRaw>>({});
  // Sayfa içerik alanının genişliği (`{{sayfa.genislik}}`, px); ölçülemezse 0. Eski liste ekranları detay panelini yalnız
  // geniş alanda kendiliğinden açar: onay kutusunun `defaultWhen` koşulu buna bağlanır.
  const contentRef = useRef<HTMLDivElement>(null);
  const [pageWidth, setPageWidth] = useState(0);
  const [categoryTree, setCategoryTree] = useState(false);
  const categoryTreeState = useInventoryCategoryTreeState();
  useLayoutEffect(() => {
    const element = contentRef.current;
    if (!element) return;
    // Gizli (keep-alive) görünüm 0 ölçer: son genişlik korunur, sekme değişimi varsayılanı sıfırlamaz.
    const measure = () => { const width = Math.round(element.getBoundingClientRect().width); if (width > 0) setPageWidth(width); };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const touchedRef = useRef(touched);
  touchedRef.current = touched;
  const [selections, setSelections] = useState<Record<string, Record<string, unknown> | null>>((): Record<string, Record<string, unknown> | null> => purchaseRequestTab ? { liste: purchaseRequestTab.record } : purchaseFormSeed ?? {});
  const [multiSelections, setMultiSelections] = useState<Record<string, Record<string, unknown>[]>>({});
  const visibleGridColumns = useRef(new Map<string, () => string[] | undefined>());
  const [workspaceBulkSelection, updateWorkspaceBulkSelection] = useState<BulkGridSelection | null>(null);
  const selectionsRef = useRef(selections);
  selectionsRef.current = selections;
  const [actionStatus, setActionStatus] = useState<ActionStatus | null>(initialStatus);
  const [actionBusy, setActionBusy] = useState(false);
  // Kalıp kabuğundaki işlem düğmelerinin ortak okuma kilidi (sayfa düğmesinin kendi `inFlight`'ı gibi).
  const shellInFlight = useRef(false);
  const flat = useMemo(() => flattenComponents(components), [components]);
  const bar = useMemo(() => (isV2 ? actionBarOf(flat) : null), [isV2, flat]);
  const queryById = useMemo(() => Object.fromEntries(queryDefinitions.map((query) => [query.id, query])), [queryDefinitions]);
  const dialogById = useMemo(() => Object.fromEntries((isV2 ? components : []).filter((component) => component.type === "dialog").map((dialog) => [dialog.id, dialog])), [isV2, components]);
  const dialogIds = useMemo(() => new Set(Object.keys(dialogById)), [dialogById]);
  const dialogOwned = useMemo(() => (isV2 ? dialogOwnedIds(components) : new Set<string>()), [isV2, components]);
  const rowOwned = useMemo(() => (isV2 ? rowActionIds(flat) : new Set<string>()), [isV2, flat]);
  const buttonById = useMemo(() => Object.fromEntries(flat.filter((component) => component.type === "button").map((button) => [button.id, button])), [flat]);
  const headerOwned = useMemo(() => (isV2 ? headerButtonIds(flat) : new Set<string>()), [isV2, flat]);
  // Sayfadaki tüm yazma yolları (sorgu düğmeleri ve İşlem Çubuğu) için tek uçuş kilidi.
  const writeLock = useRef(false);
  const newCommand = useRef<(() => void | Promise<void>) | null>(null);
  const openCommand = useRef<(() => void | Promise<void>) | null>(null);
  const user = useMemo(() => sessionUser(token), [token]);
  const inputs = useMemo(() => flattenComponents(components).filter((component) => component.type === "input"), [components]);
  // {{sayilar.x}}: yalnız sayfada geçen rapor kaynaklarının kayıt sayısı getirilir.
  const countCodes = useMemo(() => isV2
    ? referencedCountCodes(collectTexts([flattenComponents(components).map((component) => component.props ?? {}), queryDefinitions.map((query) => query.parameters)]))
    : [], [isV2, components, queryDefinitions]);
  const counts = usePageCounts(countCodes, token);
  const queryNames = useMemo(() => Object.fromEntries(queryDefinitions.map((query) => [query.id, query.name])), [queryDefinitions]);
  // formCard/facetPanel girişleri, sayfalı listelerin arama girişleri ve listelerin "Detay paneli" düğmesine bağlı onay kutuları
  // üst düzeyde ayrıca çizilmez.
  const ownedInputs = useMemo(() => {
    const layout = flattenComponents(components).map((component) => ({ id: component.id, type: component.type, props: component.props }));
    return new Set([...ownedInputIds(layout), ...(isV2 ? [...tableSearchInputIds(layout), ...tableDetailToggleIds(layout)] : [])]);
  }, [components, isV2]);
  const pagedTables = useMemo(() => (isV2 ? flat.filter((component) => component.type === "dataTable" && component.props?.paging === "server" && !!component.name) : []), [isV2, flat]);
  const inputById = useMemo(() => Object.fromEntries(inputs.map((input) => [input.id, input])), [inputs]);
  // Tekrar deneme kimlikleri (`autoId`): sayfa açılınca üretilir; `touched`'dan ayrı tutulur (girişleri sıfırlayan yollar
  // kimliği boşaltmasın). Yenilenir: girişi içeren pencere `resetOnOpen` ile açılınca ve girişi bağlayan yazma başarılı olunca.
  const [autoIds, setAutoIds] = useState<Record<string, string>>(() => Object.fromEntries(inputs.filter(isAutoId).map((input) => [input.id, newRequestId()])));
  useEffect(() => {
    const missing = inputs.filter((input) => isAutoId(input) && !(input.id in autoIds));
    if (missing.length === 0) return;
    const fresh = Object.fromEntries(missing.map((input) => [input.id, newRequestId()]));
    setAutoIds((previous) => ({ ...fresh, ...previous }));
  }, [inputs]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Verilen girişlerden `autoId` olanların kimliği yenilenir (yazılmış değer de atılır). */
  const rotateAutoIds = (ids: string[]) => {
    const owned = ids.filter((id) => isAutoId(inputById[id]));
    if (owned.length === 0) return;
    const fresh = Object.fromEntries(owned.map((id) => [id, newRequestId()]));
    setAutoIds((previous) => ({ ...previous, ...fresh }));
    setTouched((previous) => without(previous, owned));
  };
  const inputIds = useMemo(() => new Set(inputs.map((input) => input.id)), [inputs]);
  const tableById = useMemo(() => Object.fromEntries(flattenComponents(components).filter((component) => component.type === "dataTable").map((table) => [table.id, table])), [components]);
  const flatById = useMemo(() => Object.fromEntries(flat.map((component) => [component.id, component])), [flat]);
  const topLevelById = useMemo(() => Object.fromEntries(components.map((component) => [component.id, component])), [components]);
  const tabOwned = useMemo(() => (isV2 ? tabOwnedIds(flat) : new Set<string>()), [isV2, flat]);
  // Sahip zinciri: iç içe çocuk → üst bileşen, formCard/facetPanel girişi → kart, sekmenin bileşeni → sekmeler.
  const parentOf = useMemo(() => {
    const map: Record<string, string> = {};
    const walk = (list: ComponentDefinition[], parent?: string) => list.forEach((component) => {
      if (parent) map[component.id] = parent;
      walk(component.children ?? [], component.id);
    });
    walk(components);
    for (const component of flat) {
      if (component.type === "formCard" || component.type === "facetPanel") for (const id of idList(component.props?.inputs)) map[id] = component.id;
      // Sayfalı listenin arama girişi liste başlığında çizilir: görünürlüğü ve sekme hata zinciri listeyi izler.
      if (component.type === "dataTable" && component.props?.paging === "server" && typeof component.props.searchInput === "string") {
        const searchId = component.props.searchInput.trim();
        if (searchId && !(searchId in map)) map[searchId] = component.id;
      }
    }
    // Pencerenin bileşeni → pencere (kapalı pencere gizli sahip sayılır: girişleri doğrulanmaz).
    for (const component of components) {
      if (component.type !== "dialog") continue;
      for (const id of idList(component.props?.contains, 20)) if (!(id in map)) map[id] = component.id;
    }
    for (const component of flat) {
      if (component.type !== "tabs") continue;
      for (const tab of parseTabs(component.props?.tabs)) for (const id of tab.ids) if (!(id in map)) map[id] = component.id;
    }
    return map;
  }, [components, flat]);
  const ancestorsOf = (componentId: string): string[] => {
    const chain: string[] = [];
    for (let id: string | undefined = componentId; id !== undefined && !chain.includes(id); id = parentOf[id]) chain.push(id);
    return chain;
  };
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [errorJump, setErrorJump] = useState<PageRuntime["errorJump"]>(null);
  // Arama kutuları: yazılan metin ve seçim anında saklanan satır (yalnız değer hâlâ aynıyken geçerli).
  const [lookupState, setLookupState] = useState<Record<string, { search: string; value?: string; row?: Record<string, unknown> | null; label?: string }>>({});
  // İlk seçenek varsayılanı (`defaultFirst`): seçenekler ilk yüklendiğinde bir kez saklanır (sorgu yeniden çalışınca ya da sunucu
  // aramasında değer sıçramaz); yalnız varsayılan değer (`defaultValue`, sayfa parametresi bağlaması dahil) boşken kullanılır.
  const [firstOptions, setFirstOptions] = useState<Record<string, string>>({});
  // Sayfalı listeler: sayfa, hangi sorgu değerleri (sayfa parametreleri hariç) ve arama metniyle seçildiyse o anahtarla saklanır.
  const [tablePages, setTablePages] = useState<Record<string, { page: number; key: string }>>({});
  // Pencereler: açık durumu, kayıt sonucu ve meşguliyeti; açan öğe odağın döneceği yerdir.
  const [dialogs, setDialogs] = useState<Record<string, boolean>>((): Record<string, boolean> => purchaseRequestTab ? { talepDetayPenceresi: true } : purchaseForm ? {[purchaseForm.dialog]:true} : {});
  useCommerceDocumentWidgetsHidden(!previewId && commerceDocumentDialogOpen(systemScreenKey, dialogs));
  const [deliverySupplier, setDeliverySupplier] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!dialogs.yeniIrsaliyePenceresi) setDeliverySupplier(null);
  }, [dialogs.yeniIrsaliyePenceresi]);
  const [dialogStatus, setDialogStatus] = useState<Record<string, ActionStatus | null>>({});
  const [dialogBusy, setDialogBusy] = useState<Record<string, boolean>>({});
  const dialogOpeners = useRef<Record<string, HTMLElement | null>>({});
  const [tableStatus, setTableStatus] = useState<Record<string, ActionStatus | null>>({});
  // Düzenlenebilir tablolar (ada göre bekleyen satırlar) ve özel alan blokları (ada göre yazılan değerler).
  const [grids, setGrids] = useState<Record<string, GridState>>({});
  // Yazma sorgusu başına gönderilen tablo satırlarının taslak anahtarları (sunucu satır hatalarını hücrelere eşlemek için).
  const sentKeys = useRef<Record<string, Record<string, string[]>>>({});
  const [customTyped, setCustomTyped] = useState<Record<string, Record<string, string>>>({});
  const customTypedRef = useRef(customTyped);
  customTypedRef.current = customTyped;
  // Engellenen kayıttan sonra iletisi gösterilen tablolar ve bloklar (iletiler düzeltildikçe canlı güncellenir).
  const [gridShown, setGridShown] = useState<Record<string, boolean>>({});
  const [blockShown, setBlockShown] = useState<Record<string, boolean>>({});
  const gridComponents = useMemo(() => (isV2 ? flat.filter((component) => component.type === "editableGrid" && !!component.name) : []), [isV2, flat]);
  // Satır kapsamlı seçenek sorguları (`{{<tablo>.satir.<sütun>}}`) sayfa düzeyinde çalışmaz: satır değeri başına önbellekten okunur.
  const gridNames = useMemo(() => new Set(gridComponents.map((grid) => grid.name!)), [gridComponents]);
  const rowScopedQueries = useMemo(() => new Set(queryDefinitions.filter((query) => rowScopeOf(query, gridNames) !== null).map((query) => query.id)), [queryDefinitions, gridNames]);
  // Önizleme sorguları (`runOn` dizisi) sayfa sorgusu olarak çalışmaz; ayrı zamanlayıcıyla çalışır (previewQueries.ts).
  const previewQueries = useMemo(() => (isV2 ? queryDefinitions.filter((query) => !!query.preview && !!query.operation) : []), [isV2, queryDefinitions]);
  // Seçim hücresinde yazılan arama: tablo başına odaktaki hücre ve metni. `{{<tablo>.arama}}` yalnız odaktaki hücrenin sorgusu
  // onu bağlıyorsa doludur (başka sütunda yazmak sunucu aramasını yeniden çalıştırmaz).
  const [gridSearch, setGridSearch] = useState<Record<string, { cell: string; code: string; text: string }>>({});
  const bindsGridSearch = (queryId: string, gridName: string) =>
    !!queryById[queryId]?.parameters.some((parameter) => bindingPath(parameter.binding) === `${gridName}.arama`);
  const gridSearchText = (spec: GridSpec): string | null => {
    const entry = gridSearch[spec.name];
    const column = entry ? spec.columns.find((item) => item.code === entry.code) : undefined;
    return entry && entry.text !== "" && column?.lookup && bindsGridSearch(column.lookup.query, spec.name) ? entry.text : null;
  };
  const blockComponents = useMemo(() => (isV2 ? flat.filter((component) => component.type === "customFieldsBlock" && !!component.name) : []), [isV2, flat]);
  const formCards = useMemo(() => (isV2 ? flat.filter((component) => component.type === "formCard") : []), [isV2, flat]);
  // Süzgeç alanları: değerler sayfa + bileşen başına tarayıcıda saklanır (önizlemede okunmaz, yazılmaz). İlk değerler eşzamanlı
  // okunur; böylece sunucuya giden süzgeçli sorgu açılışta iki kez çalışmaz. Sayfa parametreleri aynı adlı parametreli süzgeci
  // doldurur (gövde parametreler değişince baştan kurulur, ilk değer yeter).
  const filterBars = useMemo(() => (isV2 ? flat.filter((component) => component.type === "filterBar" && !!component.name) : []), [isV2, flat]);
  const tenantId = useMemo(() => sessionTenant(token), [token]);
  const [filterValues, setFilterValues] = useState<Record<string, FilterBarValues>>(() => Object.fromEntries(filterBars.map((filterBar) => {
    const specs = parseFilterEntries(filterBar.props?.filters);
    const stored = previewId ? EMPTY_FILTER_VALUES : loadFilterValues(filterStorageKey(page.code, filterBar.id, tenantId), specs);
    const searchParam = filterBar.props?.search === true ? textValue(filterBar.props?.searchParam).trim() : "";
    return [filterBar.id, presetFromPageParams(stored, specs, pageParams, searchParam)];
  })));
  // Süzgeç alanında ilk seçenek varsayılanı (`defaultFirst`): süzgeç başına bir kez (bileşen ömründe) uygulanır.
  const firstFilterApplied = useRef(new Set<string>());
  useEffect(() => {
    if (previewId) return;
    for (const filterBar of filterBars) saveFilterValues(filterStorageKey(page.code, filterBar.id, tenantId), filterValues[filterBar.id] ?? EMPTY_FILTER_VALUES,
      parseFilterEntries(filterBar.props?.filters).filter((spec) => spec.defaultFirst).map((spec) => spec.key));
  }, [filterValues, filterBars, previewId, page.code, tenantId]);
  const visibleCache = useRef(new Map<string, { state: QueryState; key: string; result: QueryState }>());
  /** Süzgeç alanının tablosu, sorgusu ve türü/etiketi/seçenekleri çözülmüş süzgeçleri; tablo ya da sorgu yoksa null. */
  const filterBarModel = (filterBar: ComponentDefinition, states: Record<string, QueryState>) => {
    const props = filterBar.props ?? {};
    const table = typeof props.table === "string" ? tableById[props.table] : undefined;
    const query = table && typeof table.props?.query === "string" ? queryById[table.props.query] : undefined;
    if (!table || !query) return null;
    const tableState = states[query.name];
    const formats = parseColumnFormats(table.props?.columnFormats);
    const labels = parseValueLabels(table.props?.valueLabels);
    const headings = pairMap(table.props?.columnLabels);
    const columns = tableState?.columns ?? [];
    const headingOf = (code: string) => headings[code] || columns.find((column) => column.code === code)?.label || code;
    const listOperation = erpOperations.operations?.get("satis.talep.listele");
    const customerLookup = erpOperations.operations?.get("satis.talep.musteriler");
    const requestCustomerFilter = filterBar[salesRequestCustomerFilter] === true;
    const canFilterCustomer = listOperation?.allowed === true && customerLookup?.allowed === true
      && listOperation.parameters.some((item) => item.name === "customerId" && item.in === "query" && item.type === "guid");
    const isTradeFilter = page.source === "standard" && page.code === "@foreign-trade" && !previewId && filterBar.id === "suzgec"
      && query.operation === "disTicaret.dosya.listele";
    const tradeListOperation = erpOperations.operations?.get("disTicaret.dosya.listele");
    const canFilterTradeParty = tradeListOperation?.allowed === true
      && erpOperations.operations?.get("cari.listele")?.allowed === true
      && tradeListOperation.parameters.some((parameter) => parameter.name === "counterpartyId" && parameter.in === "query" && parameter.type === "guid");
    const receipts = filterBar[receiptListFilter] === true ? erpOperations.operations?.get(receiptListOperation) : undefined;
    const receiptParam = (name: string) => receipts?.allowed === true
      && receipts.parameters.some((parameter) => parameter.name === name && parameter.in === "query");
    const allowedForReceipts = (key: string) => receiptParam(key)
      && (key !== "supplierId" || erpOperations.operations?.get(receiptSupplierOperation)?.allowed === true)
      && (key !== "warehouseId" || erpOperations.operations?.get("depo.listele")?.allowed === true);
    const assignmentListOperation = query.operation === "duranVarlik.zimmet.liste"
      ? erpOperations.operations?.get(query.operation) : undefined;
    const quoteWaitingFilter = filterBar[quoteWaitingControl] === true && supportsQuoteWaitingFilter(erpOperations.operations?.get(quoteWaitingOperation));
    const stockBalanceOperation = query.operation === "stok.bakiye.sayfa" ? erpOperations.operations?.get(query.operation) : undefined;
    const stockBalanceFilter = (param: string | undefined) => query.operation === "stok.bakiye.sayfa" && (param === "category" || param === "trackingMode");
    const filters: ResolvedFilter[] = parseFilterEntries(props.filters)
      .filter((spec) => filterBar[quoteWaitingControl] !== true || spec.key !== quoteWaitingParameter || quoteWaitingFilter)
      .filter((spec) => !stockBalanceFilter(spec.param) || (stockBalanceOperation?.allowed === true
        && stockBalanceOperation.parameters.some((item) => item.name === spec.param && item.in === "query")
        && (spec.param !== "category" || !spec.options || queryById[spec.options.query]?.operation !== "stok.kategoriler"
          || erpOperations.operations?.get("stok.kategoriler")?.allowed === true)))
      .filter((spec) => filterBar[receiptListFilter] !== true || spec.key === "status" || allowedForReceipts(spec.key))
      .map((spec) => filterBar[receiptListFilter] === true && spec.key === "status" && !receiptParam("status") ? { ...spec, param: undefined } : spec)
      .filter((spec) => !isTradeFilter || spec.key !== "counterpartyId" || canFilterTradeParty)
      .filter((spec) => !requestCustomerFilter || spec.key !== "customerId" || canFilterCustomer)
      .filter((spec) => query.operation !== "duranVarlik.zimmet.liste" || !spec.param
        || ["status", "department"].includes(spec.param)
        || assignmentListOperation?.parameters.some((item) => item.name === spec.param && item.in === "query"))
      .map((spec) => {
      const column = columns.find((item) => item.code === spec.key);
      const paramType = spec.param ? query.parameters.find((parameter) => parameter.name === spec.param)?.type : undefined;
      const kind = resolveKind(spec, { format: formats[spec.key], hasValueLabels: !!labels[spec.key], dataType: column?.dataType, paramType });
      const optionsState = spec.options ? states[queryNames[spec.options.query]] : undefined;
      const stockCategory = stockBalanceFilter(spec.param) && spec.param === "category" && spec.options
        && queryById[spec.options.query]?.operation === "stok.kategoriler";
      // Search the authorized full definition catalog, not categories from this result page.
      // SearchableSelect caps rendered hits after matching, not before filtering.
      const choices = quoteWaitingFilter && spec.key === quoteWaitingParameter ? quoteWaitingChoices : kind !== "select" ? [] : stockCategory
        ? (optionsState?.rows ?? []).flatMap((row) => typeof row.name === "string" && row.name.trim()
          ? [{ value: row.name, label: row.name, row }] : [])
        : filterChoices(spec, { optionRows: optionsState?.rows, valueLabels: labels[spec.key], rows: tableState?.rows ?? [] });
      return { ...spec, kind, label: spec.label || headingOf(spec.key), choices };
    });
    const search = props.search === true;
    const searchParam = search && typeof props.searchParam === "string" && props.searchParam
      && (filterBar[receiptListFilter] !== true || receiptParam(props.searchParam)) ? props.searchParam : undefined;
    const chosenColumns = stringList(props.searchColumns);
    const tableColumns = stringList(table.props?.columns);
    return {
      filters, values: filterValues[filterBar.id] ?? EMPTY_FILTER_VALUES, search, searchParam, labels,
      searchColumns: chosenColumns.length > 0 ? chosenColumns : tableColumns.length > 0 ? tableColumns : columns.map((column) => column.code),
      hint: chosenColumns.length > 0 ? `${chosenColumns.map(headingOf).join(", ")} içinde arar` : "",
    };
  };

  /** Girişin kapsamdaki nesnesi; arama kutusunda `search` (minChars altında null) ve `seciliSatir` da vardır. */
  const inputScope = (input: ComponentDefinition, raw: InputRaw, states: Record<string, QueryState>): Record<string, unknown> => {
    const inputType = textValue(input.props?.inputType, "text");
    const value = scopeInputValue(inputType, raw);
    if (inputType !== "lookup") return { value };
    const stored = lookupState[input.id];
    const search = stored?.search ?? "";
    const minChars = typeof input.props?.minChars === "number" ? input.props.minChars : 1;
    const text = typeof raw === "string" ? raw : "";
    let seciliSatir: Record<string, unknown> | null = null;
    if (stored && "value" in stored && stored.value === text) seciliSatir = stored.row ?? null;
    else if (text !== "") {
      // Değer dışarıdan geldi (varsayılan, setInput): eşleşen sorgu satırı; sabit veya bilinmeyen seçenekte null.
      const optionsId = input.props?.optionsQuery;
      const optionsState = typeof optionsId === "string" ? states[queryNames[optionsId]] : undefined;
      seciliSatir = lookupCandidates(input.props ?? {}, optionsState, "", false).find((option) => option.value === text)?.row ?? null;
    }
    return { value, search: search.length >= minChars ? search : null, seciliSatir };
  };
  /** Sayfalı listenin sayfası: saklanan anahtar güncel sorgu değerleriyle (sayfa parametreleri hariç) ve arama metniyle eşleşmezse 1. */
  const tablePageInfo = (table: ComponentDefinition, scope: PageScope, raw: Record<string, InputRaw>) => {
    const props = table.props ?? {};
    const preferredSize = table.id === workspaceList?.id ? workspacePageSize : undefined;
    const pageSize = preferredSize ?? (typeof props.pageSize === "number" && Number.isInteger(props.pageSize) && props.pageSize >= 5 && props.pageSize <= 100 ? props.pageSize : 25);
    const pageParam = textValue(props.pageParam) || "page";
    const pageSizeParam = textValue(props.pageSizeParam) || "pageSize";
    const query = typeof props.query === "string" ? queryById[props.query] : undefined;
    const values = query ? resolveQueryParameters({ ...query, parameters: query.parameters.filter((parameter) => parameter.name !== pageParam && parameter.name !== pageSizeParam) }, scope) : null;
    const searchId = typeof props.searchInput === "string" ? props.searchInput.trim() : "";
    const key = JSON.stringify([values, searchId ? raw[searchId] ?? "" : null]);
    const stored = tablePages[table.name!];
    return { page: stored && stored.key === key ? stored.page : 1, pageSize, key };
  };

  /** `stage` tablosunun kaynak sorgu durumu (diğer kiplerde yok). */
  const gridSourceState = (spec: GridSpec, states: Record<string, QueryState>) => (spec.sourceQuery ? states[queryNames[spec.sourceQuery]] : undefined);
  /** Kaynak anahtarı: kaynak okumasının çalıştığı değerler (`ranWith`). */
  const gridKey = (spec: GridSpec, states: Record<string, QueryState>) => JSON.stringify(gridSourceState(spec, states)?.ranWith ?? null);
  const gridSourceRows = (spec: GridSpec, states: Record<string, QueryState>) => (spec.mode === "stage" ? gridSourceState(spec, states)?.rows ?? [] : []);
  /** Doldurma (`fillQuery`) anahtarı: yanıt almış ve hatasız doldurma sorgusunun `ranWith`'i; yoksa null. */
  const gridFillKey = (spec: GridSpec, states: Record<string, QueryState>) => {
    const fill = spec.engine.fillQuery ? states[queryNames[spec.engine.fillQuery]] : undefined;
    return fill && fill.ran && !fill.error ? JSON.stringify(fill.ranWith ?? null) : null;
  };
  /**
   * Saklanmamış tablo, güncel kaynak anahtarıyla boş başlar. Doldurma sorgulu tablo, saklı durumu o doldurma anahtarına ait
   * değilse (yeni sonuç, sıfırlama, başarılı kayıt) doldurma satırlarından türetilir.
   */
  const resolvedGridState = (spec: GridSpec, stored: GridState | undefined, states: Record<string, QueryState>): GridState => {
    const fillKey = gridFillKey(spec, states);
    if (fillKey !== null && stored?.fillKey !== fillKey)
      return filledGridState(spec.columns, spec.engine, fillKey, states[queryNames[spec.engine.fillQuery]]?.rows ?? []);
    return stored ?? emptyGridState(gridKey(spec, states));
  };
  const gridStateOf = (spec: GridSpec, states: Record<string, QueryState>) => resolvedGridState(spec, grids[spec.name], states);
  /** `list` tablosunun doldurma sorgusunun durumu (`fillQuery`; yoksa undefined): yüklenirken ya da yüklenemediyse kayıt bekler. */
  const gridFillState = (spec: GridSpec, states: Record<string, QueryState>) => (spec.engine.fillQuery ? states[queryNames[spec.engine.fillQuery]] : undefined);
  const blockData = (block: ComponentDefinition, states: Record<string, QueryState>) => {
    const definitionsId = textValue(block.props?.definitionsQuery).trim();
    const valuesId = textValue(block.props?.valuesQuery).trim();
    const definitions = definitionsId ? states[queryNames[definitionsId]] : undefined;
    const valuesState = valuesId ? states[queryNames[valuesId]] : undefined;
    const specs = customFieldSpecs(definitions?.rows ?? []);
    const typed = customTyped[block.name!] ?? {};
    const values = customFieldValues(specs, valuesState?.rows ?? [], typed);
    // Kirli: yazılan değerlerden en az biri kaynak değerden farklı (başarılı kayıttan sonra yazılanlar kaynağa eşitlenir).
    const stored = customFieldValues(specs, valuesState?.rows ?? [], {});
    const dirty = specs.some((spec) => Object.prototype.hasOwnProperty.call(typed, spec.code) && typed[spec.code] !== stored[spec.code]);
    return { specs, values, dirty, definitions, valuesState };
  };

  // Kapsam: oturum + sorgu durumları + ızgara seçimleri + girişler. Girişin varsayılanı yalnız sorgu/oturum/dokunulmuş
  // girişlerden çözülür (başka girişin varsayılanına bağlanamaz), böylece döngü oluşmaz.
  const effective = (states: Record<string, QueryState>) => {
    // `tarih` (ay/yıl başı, son 3 ay) ve sorguların `satirSayisi`'ı (`rowCount`: sayfalı işlemde sunucunun totalCount'u, diğerlerinde
    // satır sayısı) kapsamdadır; aynı adlı sorgu ya da giriş bunları ezer.
    const counted: PageScope = {};
    for (const [name, state] of Object.entries(states)) counted[name] = { ...state, satirSayisi: state.rowCount };
    const base: PageScope = { kullanici: user, bugun: localToday(), tarih: pageDateScope(), [COUNTS_ROOT]: counts, ...counted, tabs: { aktifSekme: activeTabLabel }, sayfa: { parametre: pageParams, genislik: pageWidth, genis: pageWidth >= WIDE_PAGE } };
    for (const [name, row] of Object.entries(selections)) base[name] = { seciliSatir: row, seciliSatirler: multiSelections[name] ?? [] };
    for (const table of flat.filter((item) => item.type === "dataTable" && item.name && item.props?.selectableRows === true)) {
      base[table.name!] = { ...(base[table.name!] as Record<string, unknown> ?? {}), seciliSatir: selections[table.name!] ?? null, seciliSatirler: multiSelections[table.name!] ?? [] };
    }
    for (const dialog of Object.values(dialogById)) if (dialog.name) base[dialog.name] = { acik: dialogs[dialog.id] === true };
    // Süzgeç alanı değerleri (`{{<ad>.<parametre>}}`): parametreli süzgeç sorguyu yeniden çalıştırır, sayfalı liste 1. sayfaya döner.
    for (const filterBar of filterBars) {
      const model = filterBarModel(filterBar, states);
      if (model) base[filterBar.name!] = filterScope(model.filters, model.values, model.searchParam);
    }
    // Sayfalı listenin kapsamı seçimden önce de vardır (ilk istek sayfa 1 ile gider); kesin sayfa girişlerden sonra çözülür.
    for (const table of pagedTables) base[table.name!] = { seciliSatir: selections[table.name!] ?? null, seciliSatirler: multiSelections[table.name!] ?? [], sayfa: tablePages[table.name!]?.page ?? 1, sayfaBoyutu: 25 };
    for (const input of inputs) {
      if (input.name && input.id in touched) base[input.name] = inputScope(input, touched[input.id], states);
    }
    const scope: PageScope = { ...base };
    const raw: Record<string, InputRaw> = {};
    const defaults: Record<string, InputRaw> = {};
    for (const input of inputs) {
      const inputType = textValue(input.props?.inputType, "text");
      defaults[input.id] = isAutoId(input) ? autoIds[input.id] ?? ""
        : inputType === "checkbox" && typeof input.props?.defaultWhen === "string" && input.props.defaultWhen.trim()
        // Onay kutusunun koşullu varsayılanı (ör. "sayfa.genis == true"); kullanıcı değiştirince onun seçimi geçerlidir.
        ? conditionHolds(input.props.defaultWhen, base, false)
        // `emptyDefault`: varsayılan değer boş çözülürse (ör. yeni kayıtta `{{kart.rows[0].currencyCode}}`) kullanılan sabit değer
        // ("TRY"); kayıt yüklenince saklı değer geçerli olur (her çizimde yeniden çözülür, kullanıcı değiştirene dek). Tarih
        // girişinde şema tek bir tarih bağlamasına da izin verir (`{{bugun}}`: yeni belge bugünle başlar); o da çözülür.
        : rawInputDefault(inputType, interpolate(textValue(input.props?.defaultValue), base) || interpolate(textValue(input.props?.emptyDefault), base));
      if (defaults[input.id] === "" && input.id in firstOptions) defaults[input.id] = firstOptions[input.id];
      if (stockCardEditorHeader && input.id === "kartTuru") {
        const card = resolvePath(base, "kart.rows[0]") as { id?: string; itemKind?: unknown } | null;
        defaults[input.id] = !pageParams.id ? stockCardKindFor(stockOrigin)
          : card?.id === pageParams.id ? persistedStockCardKind(card.itemKind) : "";
        raw[input.id] = defaults[input.id];
      } else raw[input.id] = input.id in touched ? touched[input.id] : defaults[input.id];
      if (input.name) scope[input.name] = inputScope(input, raw[input.id], states);
    }
    // `fillsInput` seçimi hedef girişin güncel değerini gösterir; hedef elle değişince seçim de izler.
    for (const input of inputs) {
      const filled = input.props?.fillsInput;
      if (typeof filled !== "string" || !(filled in raw)) continue;
      raw[input.id] = raw[filled];
      if (input.name) scope[input.name] = inputScope(input, raw[input.id], states);
    }
    // Düzenlenebilir tablolar ve özel alan blokları girişlerden sonra çözülür (varyant kod/ad önekleri girişlere bağlanır).
    for (const grid of gridComponents) {
      const spec = gridSpecOf(grid);
      const matrix = spec.mode === "matrix"
        ? { code: interpolate(textValue(grid.props?.matrixCode), scope), name: interpolate(textValue(grid.props?.matrixName), scope) } : undefined;
      const state = gridStateOf(spec, states);
      const view = gridScope(spec.mode, spec.columns, countedGridState(spec.engine, state), gridSourceRows(spec, states), spec.rowKey, matrix);
      // Doldurma satırlarından türetilen (dokunulmamış) tablo değişmiş sayılmaz.
      const derived = !!spec.engine.fillQuery && state !== grids[spec.name];
      scope[spec.name] = { ...view, degisti: view.degisti && !derived, arama: gridSearchText(spec), ...(spec.totals.length > 0 ? { toplam: gridColumnTotals(spec.totals, view.satirlar) } : {}) };
    }
    for (const block of blockComponents) {
      const data = blockData(block, states);
      scope[block.name!] = { degerler: data.values, degisti: data.dirty };
    }
    const pages: Record<string, { page: number; pageSize: number; key: string }> = {};
    for (const table of pagedTables) {
      const info = tablePageInfo(table, scope, raw);
      pages[table.name!] = info;
      scope[table.name!] = { seciliSatir: selections[table.name!] ?? null, seciliSatirler: multiSelections[table.name!] ?? [], sayfa: info.page, sayfaBoyutu: info.pageSize };
    }
    // Project selected rows after every scope builder, so bindings always see the current input value.
    for (const table of flat.filter((item) => item.type === "dataTable" && item.name && item.props?.selectableRows === true)) {
      const fields = Array.isArray(table.props?.selectionFields)
        ? table.props.selectionFields.filter((field): field is string => typeof field === "string") : [];
      const valueInputId = typeof table.props?.selectionValueInput === "string" ? table.props.selectionValueInput : "";
      const valueField = typeof table.props?.selectionValueField === "string" ? table.props.selectionValueField : "";
      const selectedRows = (multiSelections[table.name!] ?? []).map((row) => {
        const selected = Object.fromEntries(fields.filter((field) => Object.prototype.hasOwnProperty.call(row, field)).map((field) => [field, row[field]]));
        if (valueInputId && valueField && valueInputId in raw) selected[valueField] = raw[valueInputId];
        return selected;
      });
      scope[table.name!] = { ...(scope[table.name!] as Record<string, unknown> ?? {}), seciliSatirler: selectedRows };
    }
    return { scope, raw, pages, defaults };
  };

  // ERP işlem kataloğu yalnız işlem kullanan sayfalarda getirilir; SQL sorgulu sayfalar ek istek yapmaz.
  // Kod bileşeni callOperation çağırınca katalog ilk kez o an istenir (kod kullanmayan sayfalar ek istek yapmaz).
  const usesOperations = isV2 && queryDefinitions.some((query) => query.operation !== undefined);
  const [codeWantsOperations, setCodeWantsOperations] = useState(false);
  const erpOperations = useErpOperations(token, usesOperations || codeWantsOperations);
  const categoryLookupAllowed = page.code !== "@inventory-stock" || erpOperations.operations?.get("stok.kategoriler")?.allowed === true;
  const pageQueries = useMemo(() => queryDefinitions.filter((query) => !rowScopedQueries.has(query.id) && !query.preview
    && (query.operation !== "stok.kategoriler" || categoryLookupAllowed)), [queryDefinitions, rowScopedQueries, categoryLookupAllowed]);
  const preview = usePreviewQueries(token, erpOperations.operations);
  // Önizleme sonuçları kapsama sorgu durumu olarak girer; eskimiş önizlemenin satırları gizlenir (`eskidi`).
  const previewStates = useMemo<Record<string, QueryState>>(() => Object.fromEntries(previewQueries.map((query) =>
    [query.name, previewScopeState(preview.entries[query.name])])), [previewQueries, preview.entries]);
  const { states: pageStates, scope, rerun, runWrite, runRead, callOperation, clearResults, resetReads, fetchRead } = usePageQueries({
    queries: isV2 ? pageQueries : [], token, pageCode: page.code, previewId, buildScope: (current) => effective({ ...current, ...previewStates }).scope,
    operations: erpOperations.operations, operationsError: erpOperations.error,
  });
  const states = useMemo<Record<string, QueryState>>(() => (previewQueries.length > 0 ? { ...pageStates, ...previewStates } : pageStates),
    [pageStates, previewStates, previewQueries]);
  const statesRef = useRef(states);
  statesRef.current = states;
  // İlk seçenek varsayılanları: seçenekleri yüklenen girişler ve süzgeçler (bkz. firstOptions, firstFilterApplied).
  useEffect(() => {
    const found: Record<string, string> = {};
    for (const input of inputs) {
      if (input.props?.defaultFirst !== true || input.id in firstOptions) continue;
      const optionsId = input.props?.optionsQuery;
      const shown = filterOptionRows(typeof optionsId === "string" ? states[queryNames[optionsId]] : undefined, input.props?.optionsWhen, scope);
      const first = firstInputOption(input.props, filterOptionRows(shown, input.props?.defaultOptionWhen, scope));
      if (first !== null) found[input.id] = first;
    }
    if (Object.keys(found).length > 0) setFirstOptions((previous) => ({ ...found, ...previous }));
    // Uygulanacak ilk seçenekler güncel değerlerle (çizimdeki) hesaplanır; güncelleyici yalnız hâlâ anahtarı olmayanlara yazar.
    const additions: Record<string, Record<string, string>> = {};
    for (const filterBar of filterBars) {
      if (!parseFilterEntries(filterBar.props?.filters).some((spec) => spec.defaultFirst && !firstFilterApplied.current.has(`${filterBar.id}.${spec.key}`))) continue;
      const filters = filterBarModel(filterBar, states)?.filters ?? [];
      const current = filterValues[filterBar.id] ?? EMPTY_FILTER_VALUES;
      const applied = applyFirstChoices(current, filters, firstFilterApplied.current, `${filterBar.id}.`);
      if (applied === current) continue;
      additions[filterBar.id] = Object.fromEntries(Object.entries(applied.values).filter(([key]) => !Object.prototype.hasOwnProperty.call(current.values, key))) as Record<string, string>;
    }
    if (Object.keys(additions).length === 0) return;
    setFilterValues((previous) => {
      const next = { ...previous };
      for (const [id, values] of Object.entries(additions)) {
        const current = previous[id] ?? EMPTY_FILTER_VALUES;
        const kept = Object.fromEntries(Object.entries(values).filter(([key]) => !Object.prototype.hasOwnProperty.call(current.values, key)));
        next[id] = { ...current, values: { ...current.values, ...kept } };
      }
      return next;
    });
  });
  const inputErrors = operationInputErrors(queryDefinitions, states);
  const events = useMemo(() => createPageEvents(), []);
  const rights = page.rights ?? { view: true };
  const assignmentStandards = assignmentWorkspace
    && rights.view === true && erpOperations.operations?.get("duranVarlik.zimmet.liste")?.allowed === true;
  const assignmentFilterOptions = useAssignmentFilterOptions(token, assignmentStandards);
  const customerCardStandard = !previewId && !onCanvas && page.source === "standard" && page.code === "@customer-create";
  const customerOverviewId = customerCardStandard && readOnly ? pageParams.customerId || null : null;
  const customerOverview = Boolean(customerOverviewId);
  useCustomerOverviewWidgetsHidden(customerOverviewId);
  const bankCustomerId = customerCardStandard && rights.view && pageParams.customerId && states.kart?.rows[0]?.id === pageParams.customerId
    ? pageParams.customerId : null;
  const customerBankAccounts = useCustomerBankAccounts(bankCustomerId, token);
  const hasCustomerCodeSeries = customerCardStandard && !pageParams.customerId && rights.insert === true;
  const [customerCodePending, setCustomerCodePending] = useState(false);
  const [customerCodeError, setCustomerCodeError] = useState("");
  const customerCodeRequest = useRef<AbortController | null>(null);
  const customerCodeProposal = useRef<{ code: string; series: string } | null>(null);
  useEffect(() => () => customerCodeRequest.current?.abort(), []);
  const isPreview = Boolean(previewId);
  /**
   * Düzenleme (bodyMap) eşlemi kaynak satırların üzerine birleştirilir: yalnız kullanıcının yazdığı kodlar ve kaynakta değeri
   * olmayan Boolean alanların "false"u gönderilir; dokunulmamış kodlar "" ile gidip kayıtlı değeri silmez.
   */
  const editMapValues = (query: PageQueryDefinition, values: Record<string, unknown>): Record<string, unknown> => {
    const op = query.operation ? erpOperations.operations?.get(query.operation) : undefined;
    if (!op?.bodyMap) return values;
    const parameter = query.parameters.find((item) => item.name === op.bodyMap!.property);
    const path = parameter ? bindingPath(parameter.binding) : null;
    const block = path ? blockComponents.find((component) => `${component.name}.degerler` === path) : undefined;
    if (!parameter || !block) return values;
    const current = currentScope() as Record<string, unknown>;
    const stateOf = (id: string) => (id ? current[queryNames[id]] as QueryState | undefined : undefined);
    const specs = customFieldSpecs(stateOf(textValue(block.props?.definitionsQuery).trim())?.rows ?? []);
    const rows = stateOf(textValue(block.props?.valuesQuery).trim())?.rows ?? [];
    const typed = customTypedRef.current[block.name!] ?? {};
    const all = customFieldValues(specs, rows, typed);
    // Kaynakta değeri olan kodlar eşlemin gerçek kaynağından (bodyMap.sourceOperation okuması) okunur, bloğun valuesQuery'sinden değil.
    const { sourceOperation, keyColumn, valueColumn } = op.bodyMap;
    const mapSource = queryDefinitions.find((candidate) => candidate.kind === "read" && candidate.operation === sourceOperation);
    const mapRows = (mapSource ? (current[mapSource.name] as QueryState | undefined)?.rows : undefined) ?? [];
    const sourceHas = new Set(mapRows.filter((row) => typeof row?.[keyColumn] === "string" && displayText(row[valueColumn]) !== "")
      .map((row) => row[keyColumn] as string));
    const overlay: Record<string, string> = {};
    for (const spec of specs) {
      if (Object.prototype.hasOwnProperty.call(typed, spec.code)) overlay[spec.code] = all[spec.code];
      else if (spec.inputType === "checkbox" && !sourceHas.has(spec.code)) overlay[spec.code] = "false";
    }
    return { ...values, [parameter.name]: overlay };
  };
  /**
   * Kullanıcının boşalttığı alanlar: `{{<giriş>.value}}` bağlı, girişi dokunulmuş ve ham değeri boş, çözülen değeri null olan
   * parametreler. Kaynak kayıttan başlayan güncellemede bunlar kaynak değeri korumak yerine null yazar (isteğe bağlı sayıyı
   * temizlemek). Boşaltılması geçersiz alanlar (null kabul etmeyen istek üyeleri) tanımda zorunlu işaretlenir, buraya ulaşmaz.
   */
  const clearedParameters = (query: PageQueryDefinition, values: Record<string, unknown>): Set<string> => {
    const cleared = new Set<string>();
    const typed = touchedRef.current;
    for (const parameter of query.parameters) {
      const name = bindingPath(parameter.binding)?.match(/^([A-Za-z_][A-Za-z0-9_]*)\.value$/)?.[1];
      const input = name ? inputs.find((candidate) => candidate.name === name) : undefined;
      if (!input || !(input.id in typed) || inputIsCheckbox(input)) continue;
      const raw = typed[input.id];
      if (typeof raw === "string" && raw.trim() === "" && values[parameter.name] === null) cleared.add(parameter.name);
    }
    return cleared;
  };
  // Başarılı yazma `{{<tablo>.satirlar}}` bağlıyorsa o list/matrix tablosunun satırları sıfırlanır (her yazma yolu buradan geçer).
  const trackedWrite = async (query: PageQueryDefinition, resolved: Record<string, unknown>, confirmWrite: boolean, options?: WriteOptions) => {
    const values = editMapValues(query, resolved);
    if (manufacturingSalesDraft) {
      if (query.operation !== PRODUCTION_CREATE_OPERATION || erpOperations.operations?.get(PRODUCTION_CREATE_OPERATION)?.allowed !== true)
        throw new Error("Siparişe bağlı üretim kaydetme yetkisi doğrulanamadı.");
      await assertManufacturingSalesDraft(token, manufacturingSalesDraft, values);
    }
    // A hidden field is not an instruction to erase a barcode on an existing card.
    // For a new service, also ignore any value typed before switching from Mal.
    if (stockCardEditorHeader && (query.operation === "stok.kart.olustur" || query.operation === "stok.kart.guncelle")) {
      const effective = resolvePath(currentScope(), "kartTuru.value");
      if (effective !== "Goods" && effective !== "Service") throw new Error("Kart türü belirlenemedi.");
      values.itemKind = effective;
      if (effective === "Service") values.barcode = query.operation === "stok.kart.guncelle" ? resolvePath(currentScope(), "kart.rows[0].barcode") ?? null : null;
    }
    const omittedBodyFields = customerCardStandard && customerBankAccounts.managed && query.operation === "cari.guncelle"
      ? new Set(["bankname", "bankbranchcode", "iban"]) : undefined;
    if (hasCustomerCodeSeries && query.operation === "cari.olustur") {
      if (customerCodeRequest.current) throw new Error("Otomatik kodun gelmesini bekleyin.");
      const proposal = customerCodeProposal.current;
      if (proposal && values.code === proposal.code) values.codeSeries = proposal.series;
    }
    // Gönderilen satırların taslak anahtarları: sunucunun `<liste>[i]` hataları sonradan silinen/atlanan satırlarda kaymasın.
    sentKeys.current[query.name] = Object.fromEntries(gridComponents.filter((grid) => bindsGrid(query, grid.name!, "satirlar")).map((grid) => {
      const spec = gridSpecOf(grid);
      return [spec.name, gridSentRows(spec, gridStateOf(spec, statesRef.current)).map((row) => row.key)];
    }));
    const result = await runWrite(query, values, confirmWrite, clearedParameters(query, values), omittedBodyFields);
    // Silinen kaydın kart sekmeleri kapanır (her silme yolu: İşlem Çubuğu, toplu/satır silme, düğme, dizi). Bu sekme yalnız
    // kendi kaydını sildiğinde (`recordDelete`) kapanır; satır silmesi belgeyi gösteren kartı kapatmaz.
    const recordDelete = options?.recordDelete === true;
    publishRecordsDeleted({ ids: deletedRecordIds(query, values, { recordDelete }), from: tabKey, closeSource: recordDelete });
    // Yazma sonucu (`<sorgu>.sonuc`) bir sonraki çizime kadar güncel kapsama bindirilir: kayıttan hemen sonra çalışan eylem
    // (ör. `afterSaveButton` gezinmesi `{{olustur.sonuc.id}}`) sonucu görür.
    if (result && typeof result === "object" && "sonuc" in result && result.sonuc !== undefined) freshResults.current[query.name] = { sonuc: result.sonuc };
    // Başarılı yazma bağladığı tekrar deneme kimliklerini yeniler (hata fırlatırsa kimlik korunur: yeniden deneme aynı istektir).
    const boundNames = new Set(boundInputNames(query));
    rotateAutoIds(inputs.filter((input) => isAutoId(input) && !!input.name && boundNames.has(input.name)).map((input) => input.id));
    const sent = gridComponents.filter((grid) => gridSpecOf(grid).mode !== "stage" && bindsGrid(query, grid.name!, "satirlar")).map((grid) => grid.name!);
    if (sent.length > 0) {
      setGrids((previous) => without(previous, sent));
      setGridShown((previous) => without(previous, sent));
    }
    return result;
  };
  const writeFor = (query: PageQueryDefinition, confirmWrite: boolean, options?: WriteOptions) => trackedWrite(query, resolveQueryParameters(query, options?.bindingScope ?? scope), confirmWrite, options);
  const writeWith = (query: PageQueryDefinition, values: Record<string, unknown>, confirmWrite: boolean) => trackedWrite(query, values, confirmWrite);
  // Bekleyen işlemler (dizi adımları, istem/onay sonrası) render anındaki değil en güncel kapsamı okur.
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  // Çizimden beri biten yazmaların sonuçları (çizim kapsamı onları içerince boşalır).
  const freshResults = useRef<Record<string, { sonuc: unknown }>>({});
  freshResults.current = {};
  const currentScope = () => (Object.keys(freshResults.current).length > 0 ? mergeOverlay(scopeRef.current, freshResults.current) : scopeRef.current);
  // Eylemi olan düğme (sorgu, dizi, pencere, iş akışı) İşlemler menüsüne taşınır; eylemsiz düğme sayfada kalır. İşlemler menüsü
  // gizliyse (`hiddenCommands` / `commandWhen`, kapsama bağlı) menü düğmeleri de sayfada kalır.
  const moreHidden = !!bar && barCommandHidden(bar.props, "more", barCommandVisible(bar.props, scope));
  const movedButtons = useMemo(() => (bar ? movedButtonIds(flat, (button) => buttonActionOf(button.props ?? {}, queryById, dialogIds, inputIds) !== null, moreHidden)
    : new Set<string>()), [bar, flat, queryById, dialogIds, inputIds, moreHidden]);
  const loadIds = useMemo(() => queryDefinitions.filter((query) => query.kind === "read" && query.runOn === "load").map((query) => query.id), [queryDefinitions]);
  // Açık sekme beklerken başka sekmede proje ya da depo transferi kaydedilmiş olabilir: dönünce yalnız bu listeler yeniden okunur.
  const tabActive = useContext(ViewActiveContext);
  const tabWasActive = useRef(tabActive);
  useEffect(() => {
    const returned = tabActive && !tabWasActive.current;
    tabWasActive.current = tabActive;
    const ids = returned ? queryDefinitions.filter((query) => query.kind === "read" && query.runOn === "load" && (query.operation === "proje.listele" || query.operation === "depo.transfer.listele")).map((query) => query.id) : [];
    if (ids.length > 0) rerun(ids);
  }, [tabActive, queryDefinitions, rerun]);

  // Sayfa yüklendi: açılış sorgularının hiçbiri yüklenmiyorken load bir kez yayımlanır. ERP kataloğu yüklenemediyse
  // işlem sorguları hiç çalışmaz; onlar sonuçlanmış sayılır (load yine yayımlanır).
  const operationsFailed = Boolean(erpOperations.error);
  const loadSettled = isV2 && queryDefinitions.every((query) => query.kind !== "read" || query.runOn !== "load"
    || (query.operation !== undefined && operationsFailed) || !states[query.name]?.loading);
  useEffect(() => { if (loadSettled && !events.isLoaded()) events.emit("load", {}); }, [loadSettled, events]);

  // Köprü (BridgeHost) bir kez kurulur ve sayfanın en güncel durumunu okur; çerçeve her girdiye güvenilmez gözle bakar.
  const codeLatest = useRef({ scope, inputs, queryDefinitions, rights, isPreview, writeFor, runRead, callOperation, erpOperations });
  codeLatest.current = { scope, inputs, queryDefinitions, rights, isPreview, writeFor, runRead, callOperation, erpOperations };
  // İstemci giriş doğrulaması (aşağıda tanımlanır); köprünün yazma yolu da diğer yazma yolları gibi önce doğrular.
  const codeValidate = useRef<(query: PageQueryDefinition) => string | null>(() => null);
  const catalogWaiters = useRef(new Set<() => void>());
  useEffect(() => {
    if (!erpOperations.operations && !erpOperations.error) return;
    const waiters = [...catalogWaiters.current];
    catalogWaiters.current.clear();
    waiters.forEach((wake) => wake());
  }, [erpOperations.operations, erpOperations.error]);
  useEffect(() => () => { catalogWaiters.current.forEach((wake) => wake()); catalogWaiters.current.clear(); }, []);
  const codeHost = useMemo<BridgeHost>(() => {
    const catalog = async (): Promise<Map<string, ErpOperation>> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const { operations, error } = codeLatest.current.erpOperations;
        if (operations) return operations;
        if (error) throw new Error(`ERP işlem kataloğu yüklenemedi: ${error}`);
        if (attempt === 1) break;
        setCodeWantsOperations(true);
        await new Promise<void>((resolve) => {
          const wake = () => { clearTimeout(timer); catalogWaiters.current.delete(wake); resolve(); };
          const timer = setTimeout(wake, CATALOG_WAIT_MS);
          catalogWaiters.current.add(wake);
        });
      }
      throw new Error("ERP işlem kataloğu yüklenemedi.");
    };
    return {
      get: (path) => resolvePath(codeLatest.current.scope, path),
      setInput: (name, value) => {
        const input = codeLatest.current.inputs.find((candidate) => candidate.name === name);
        if (!input) throw new Error(`Giriş bulunamadı: ${name}`);
        const raw: InputRaw = inputIsCheckbox(input) ? value === true || value === "true" : value === null ? "" : String(value);
        setTouched((current) => ({ ...current, [input.id]: raw }));
      },
      runQuery: async (name) => {
        const current = codeLatest.current;
        const query = current.queryDefinitions.find((candidate) => candidate.name === name);
        if (!query) throw new Error(`Sorgu bulunamadı: ${name}`);
        if (current.rights[query.kind === "read" ? "view" : query.kind] !== true) throw new Error(NO_RIGHTS);
        if (query.kind === "read") {
          const state = await current.runRead(query.id);
          return { rows: state.rows, rowCount: state.rowCount };
        }
        const outcome = await runWriteAction({
          query, isPreview: current.isPreview, inFlight: writeLock, confirm: { enabled: false },
          write: (target, confirmWrite) => codeLatest.current.writeFor(target, confirmWrite),
          validate: () => codeValidate.current(query),
          errorText: (cause) => writeErrorText("", cause),
          ...codeWriteHooks(events),
        });
        if (outcome.ok) return { affectedRows: outcome.affectedRows, sonuc: outcome.sonuc ?? null };
        if ("busy" in outcome) throw new Error(WRITE_BUSY);
        if ("cancelled" in outcome) throw new Error("İşlem iptal edildi.");
        throw new Error(outcome.error);
      },
      callOperation: async (name, values) => {
        const op = (await catalog()).get(name);
        if (!op) throw new Error(`ERP işlemi bulunamadı: ${name}`);
        const current = codeLatest.current;
        // Yazma işlemi sayfanın ekle/güncelle/sil hakkını ister; tutarsız (yazma + pageKind "read") giriş reddedilir.
        const right = op.kind === "read" ? "view" : op.pageKind === "read" ? null : op.pageKind;
        if (!op.allowed || !right || current.rights[right] !== true) throw new Error(NO_RIGHTS);
        if (op.kind === "read") {
          const mapped = mapOperationResult(op, await current.callOperation(op, values));
          return { rows: mapped.rows, rowCount: mapped.rowCount };
        }
        if (current.isPreview) throw new Error("Önizlemede ERP yazma işlemi çalıştırılmaz.");
        if (writeLock.current) throw new Error(WRITE_BUSY);
        writeLock.current = true;
        try { return { sonuc: await current.callOperation(op, values) }; } finally { writeLock.current = false; }
      },
      subscribe: () => undefined,
      setHeight: () => undefined,
    };
  }, [events]);

  const current = effective(states);
  const inputValues = current.raw;
  // Arama metni veya listenin sorgu değerleri değişti: sayfa 1'e döner ve öyle saklanır (eski anahtara dönülse de 1 kalır).
  const stalePages = Object.entries(current.pages).filter(([name, info]) => tablePages[name] && tablePages[name].key !== info.key);
  const stalePageSignature = JSON.stringify(stalePages.map(([name, info]) => [name, info.key]));
  useEffect(() => {
    if (stalePages.length === 0) return;
    setTablePages((previous) => {
      const next = { ...previous };
      for (const [name, info] of stalePages) next[name] = { page: 1, key: info.key };
      return next;
    });
  }, [stalePageSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Girişin istemci doğrulama iletisi (yoksa null); kurallar girişin kendi özelliklerinden okunur. */
  const inputMessage = (componentId: string, raw: InputRaw | undefined): string | null => {
    const input = inputById[componentId];
    if (!input) return null;
    return validateInputValue(textValue(input.props?.inputType, "text"), inputRules(withConditionalRequired(input.props ?? {}, input.props, currentScope())), raw ?? "");
  };
  const storeMessage = (componentId: string, message: string | null) => setValidationErrors((current) => {
    if (message === null) {
      if (!(componentId in current)) return current;
      const next = { ...current };
      delete next[componentId];
      return next;
    }
    return current[componentId] === message ? current : { ...current, [componentId]: message };
  });
  // Doğrulanmayan girişler: kendisi veya bir sahibi `visibleWhen` ile gizli (kapalı pencere de gizli sahiptir), ya da kendisi `disabledWhen` ile pasif.
  const skipsValidation = (input: ComponentDefinition) =>
    ancestorsOf(input.id).some((id) => flatById[id] && (!conditionHolds(flatById[id].props?.visibleWhen, scope, true)
      || (flatById[id].type === "dialog" && dialogs[id] !== true)))
    || conditionHolds(input.props?.disabledWhen, scope, false)
    // Salt okunur (`readOnly`) giriş değiştirilemez: doğrulanmaz.
    || (input.type === "input" && input.props?.readOnly === true)
    // Gizli (`hidden`) giriş hiç çizilmez: doğrulanmaz.
    || (input.type === "input" && input.props?.hidden === true);
  const validateFor = (query: PageQueryDefinition): string | null => validateForAll([query]);
  /** Sorguların bağladığı girişlerin birleşimini tek geçişte doğrular (kayıt dizisi: etkin adımlar). */
  const validateForAll = (queries: PageQueryDefinition[]): string | null => {
    const names: string[] = [];
    for (const query of queries) {
      for (const name of boundInputNames(query)) if (!names.includes(name)) names.push(name);
      // Arama kutusu `{{ad.seciliSatir…}}` ile de bağlanabilir: o zaman da doğrulanır.
      for (const parameter of query.parameters) {
        const root = /^([A-Za-z_][A-Za-z0-9_]*)\.seciliSatir(?:\.|$)/.exec(bindingPath(parameter.binding) ?? "")?.[1];
        if (root && !names.includes(root) && inputs.some((input) => input.name === root && textValue(input.props?.inputType, "text") === "lookup")) names.push(root);
      }
    }
    const failures: Record<string, string> = {};
    const cleared: string[] = [];
    for (const input of inputs) {
      if (!input.name || !names.includes(input.name)) continue;
      const message = skipsValidation(input) ? null : inputMessage(input.id, inputValues[input.id]);
      if (message) failures[input.id] = message; else cleared.push(input.id);
    }
    setValidationErrors((current) => {
      const next = { ...current, ...failures };
      for (const id of cleared) delete next[id];
      return next;
    });
    // Sorguların bağladığı düzenlenebilir tablolar (`satirlar` ya da yineleme listesi) ve özel alan blokları (`degerler`).
    const componentFailures: string[] = [];
    const shownGrids: Record<string, boolean> = {};
    for (const grid of gridComponents) {
      const spec = gridSpecOf(grid);
      if (!queries.some((query) => bindsGrid(query, spec.name))) continue;
      // Doldurma satırları yükleniyor ya da yüklenemedi: yarım belge kaydedilmez (güncelleme tüm satır listesini gönderir).
      const fill = gridFillState(spec, states);
      if (fill?.loading) return SOURCE_LOADING;
      if (fill?.error) return SOURCE_FAILED;
      const counted = countedGridState(spec.engine, gridStateOf(spec, states));
      const errors = skipsValidation(grid) ? {} : withoutLockedErrors(spec.engine, counted, validateGrid(spec.mode, spec.columns, counted, gridSourceRows(spec, states), spec.rowKey, spec.maxRows, gridFixedValues(grid, spec, currentScope()), spec.minRows));
      shownGrids[spec.name] = Object.keys(errors).length > 0;
      if (shownGrids[spec.name]) componentFailures.push(grid.id);
    }
    const shownBlocks: Record<string, boolean> = {};
    for (const block of blockComponents) {
      if (!queries.some((query) => bindsBlock(query, block.name!))) continue;
      const data = blockData(block, states);
      const errors = skipsValidation(block) ? {} : validateCustomFields(data.specs, data.values);
      shownBlocks[block.name!] = Object.keys(errors).length > 0;
      if (shownBlocks[block.name!]) componentFailures.push(block.id);
    }
    if (Object.keys(shownGrids).length > 0) setGridShown((current) => ({ ...current, ...shownGrids }));
    if (Object.keys(shownBlocks).length > 0) setBlockShown((current) => ({ ...current, ...shownBlocks }));
    const failing = [...Object.keys(failures), ...componentFailures];
    if (failing.length === 0) return null;
    // Her sekmeler bileşeninde (sekme sırasıyla) geçersiz girişi doğrudan veya bir sahip üzerinden içeren ilk sekme.
    const targets: Record<string, number> = {};
    for (const component of flat) {
      if (component.type !== "tabs") continue;
      const index = parseTabs(component.props?.tabs).findIndex((tab) => failing.some((id) => ancestorsOf(id).some((owner) => tab.ids.includes(owner))));
      if (index >= 0) targets[component.id] = index;
    }
    setErrorJump((current) => ({ signal: (current?.signal ?? 0) + 1, targets }));
    return VALIDATION_BLOCKED;
  };

  codeValidate.current = validateFor;

  const setInput = (componentId: string, value: InputRaw) => {
    setTouched((previous) => ({ ...previous, [componentId]: value }));
    // Gösterilen ileti, değer geçerli olunca kalkar (geçersiz kaldıkça güncel iletiyle kalır).
    const message = inputMessage(componentId, value);
    setValidationErrors((previous) => {
      if (!(componentId in previous)) return previous;
      const next = { ...previous };
      if (message) next[componentId] = message; else delete next[componentId];
      return next;
    });
  };
  /** `setInput` atamaları: şablonlar en güncel kapsamla (ve satır bindirmesiyle) birlikte çözülür, sonra girişlere yazılır. */
  const applyAssignments = (props: Record<string, unknown>, overlay: Record<string, unknown>) => {
    const assignmentScope = mergeOverlay(currentScope(), overlay);
    for (const { inputId, raw } of resolveAssignments(props.assignments, assignmentScope, (id) => inputIsCheckbox(inputById[id]))) {
      if (inputById[inputId]) setInput(inputId, raw);
    }
  };
  /** `clearsOnChange`: girişin değeri kullanıcı tarafından değişince hedef girişler ve tablo sütunları (her satırda) temizlenir. */
  const applyClears = (componentId: string) => {
    for (const target of stringList(inputById[componentId]?.props?.clearsOnChange)) {
      const dot = target.indexOf(".");
      if (dot < 0) {
        if (target === componentId || !inputById[target]) continue;
        setInput(target, inputIsCheckbox(inputById[target]) ? false : "");
        setLookupState((previous) => without(previous, [target]));
        continue;
      }
      const grid = gridByName[target.slice(0, dot)];
      if (grid) dispatchGrid(gridSpecOf(grid), { type: "clearColumn", code: target.slice(dot + 1) });
    }
  };
  const suggestCustomerCode = async () => {
    const series = (customerCodeProposal.current?.series ?? String(inputValues.kod ?? "")).trim();
    if (!series) { setCustomerCodeError("Önce bir cari kodu serisi yazın (ör. 120)."); return; }
    const request = new AbortController();
    customerCodeRequest.current?.abort();
    customerCodeRequest.current = request;
    setCustomerCodeError("");
    setCustomerCodePending(true);
    try {
      const proposal = await api<{ code: string; series: string }>("/api/customers/code-series/preview", token, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ series }), signal: request.signal,
      });
      if (request.signal.aborted) return;
      customerCodeProposal.current = proposal;
      setInput("kod", proposal.code);
    } catch (error) {
      if (!request.signal.aborted) setCustomerCodeError(error instanceof Error ? error.message : "Otomatik kod alınamadı.");
    } finally {
      if (customerCodeRequest.current === request) {
        customerCodeRequest.current = null;
        if (!request.signal.aborted) setCustomerCodePending(false);
      }
    }
  };
  const changeInput = (componentId: string, value: InputRaw) => {
    if (hasCustomerCodeSeries && componentId === "kod" && value !== inputValues.kod) {
      customerCodeRequest.current?.abort();
      customerCodeRequest.current = null;
      customerCodeProposal.current = null;
      setCustomerCodePending(false);
      setCustomerCodeError("");
    }
    // `fillsInput`: seçim kendi değerini tutmaz, hedef girişi doldurur ("Seçin" hedefe dokunmaz).
    const filled = inputById[componentId]?.props?.fillsInput;
    if (typeof filled === "string") {
      if (value !== "" && inputById[filled]) changeInput(filled, value);
      return;
    }
    const previous = inputValues[componentId] ?? "";
    setInput(componentId, value);
    if (previous !== value) applyClears(componentId);
  };
  /** Seçim girişinin (select) seçenek durumu: `optionsWhen` ile süzülür, geçerli değerin satırı kalır (değer görünmeye devam eder). */
  const inputOptions = (component: ComponentDefinition): QueryState | undefined => {
    const optionsId = component.props?.optionsQuery;
    if (typeof optionsId !== "string") return undefined;
    const state = states[queryNames[optionsId]];
    const valueColumn = textValue(component.props?.optionValueColumn) || state?.columns[0]?.code || "";
    const currentValue = textValue(inputValues[component.id]);
    return filterOptionRows(state, component.props?.optionsWhen, scope, (row) => currentValue !== "" && displayText(row[valueColumn]) === currentValue);
  };
  const hrLeaveEmployeeFilter = !previewId && !onCanvas && page.source === "standard" && page.code === "@hr-leave-requests"
    && queryById.suzgecPersonelleri?.operation === "ik.personel.listele";
  const attendanceStandard = !previewId && !onCanvas && page.source === "standard" && page.code === "@hr-attendance";
  const lookupFor = (component: ComponentDefinition, props: Record<string, unknown>): LookupBinding => {
    const optionsId = typeof props.optionsQuery === "string" ? props.optionsQuery : "";
    const optionsState = optionsId ? states[queryNames[optionsId]] : undefined;
    // `optionsWhen` tutmayan satırları listeden gizler; seçili değerin etiketi süzülmemiş satırlardan çözülür.
    const eligibleState = filterOptionRows(optionsState, props.optionsWhen, scope);
    const supplierId = component.id === "irsaliyeSiparisi" ? deliverySupplier?.id : undefined;
    const shownState = eligibleState && supplierId ? {
      ...eligibleState, rows: eligibleState.rows.filter((row) => row.supplierId === supplierId),
    } : eligibleState;
    // Sunucu araması: seçenek sorgusunun bir parametresi `{{<ad>.search}}` bağlıyor; değilse satırlar istemcide süzülür.
    const serverSearch = !!component.name && !!queryById[optionsId]?.parameters.some((parameter) => bindingPath(parameter.binding) === `${component.name}.search`);
    const id = component.id;
    const value = textValue(inputValues[id]);
    const stored = lookupState[id] && "value" in lookupState[id] ? { value: lookupState[id].value ?? "", label: lookupState[id].label ?? "" } : null;
    const own = !stored && value !== "" && shownState !== optionsState ? lookupCandidates(props, optionsState, "", false).find((option) => option.value === value) : undefined;
    const search = lookupState[id]?.search ?? "";
    // Keep stale choices from being selected during a popup search or the reset on reopening.
    const isCustomerParentPicker = customerCardStandard && id === "anaFirma";
    const isHrLeavePicker = hrLeaveEmployeeFilter && id === "personelSecimi" && optionsId === "suzgecPersonelleri";
    const isAttendanceEmployeePicker = attendanceStandard && isAttendanceEmployeeLookup(component, props);
    const isPickerSearchPending = (component[customerLedgerPresentation] === "picker" || isCustomerParentPicker || isAttendanceEmployeePicker || isHrLeavePicker) && serverSearch && !optionsState?.error
      && (!optionsState?.ran || textValue(optionsState.ranWith?.q).trim() !== search.trim());
    const customerCard = customerCardStandard && (isCustomerParentPicker || id === "cariGrubu") ? states[queryNames.kart]?.rows[0] : undefined;
    const cardRelationId = textValue(isCustomerParentPicker ? customerCard?.parentCompanyId : customerCard?.groupId);
    const cardRelationName = textValue(isCustomerParentPicker ? customerCard?.parentCompanyName : customerCard?.groupName);
    const initialRelation = value && cardRelationId === value && cardRelationName ? { value, label: cardRelationName } : null;
    return {
      options: lookupOptionsWithValue(props, shownState, search, serverSearch, value),
      loading: Boolean(optionsState?.loading || isPickerSearchPending), error: optionsState?.error || undefined,
      onSearch: (text) => setLookupState((previous) => ({ ...previous, [id]: { ...previous[id], search: text } })),
      selected: stored ?? initialRelation ?? (own ? { value: own.value, label: own.label } : null),
      onChange: (next, row, label) => {
        setLookupState((previous) => ({ ...previous, [id]: { search: previous[id]?.search ?? "", value: next, row, label } }));
        changeInput(id, next);
      },
    };
  };
  const tablePaging = (table: ComponentDefinition) => {
    const name = table.name;
    const info = name && table.props?.paging === "server" ? current.pages[name] : undefined;
    if (!name || !info) return undefined;
    return { page: info.page, pageSize: info.pageSize,
      onPage: (page: number) => setTablePages((previous) => ({ ...previous, [name]: { page: Math.max(1, page), key: info.key } })),
      onPageSize: table.id === workspaceList?.id ? (size: number) => {
        if (![10, 25, 50, 100].includes(size) || size === info.pageSize) return;
        setWorkspacePageSize(size);
        setTablePages((previous) => ({ ...previous, [name]: { page: 1, key: info.key } }));
      } : undefined,
    };
  };

  /** Pencerenin doğrudan ya da formCard/facetPanel, sekmeler, bölüm/kart çocukları ve sayfalı liste araması üzerinden sahiplendiği girişler. */
  const dialogInputIds = (dialogId: string): string[] => dialogContent(dialogId).filter((id) => flatById[id]?.type === "input");
  /** Pencerenin doğrudan ya da sahipler üzerinden içerdiği tüm bileşenler (girişler, kartlar, tablolar, bloklar…). */
  const dialogContent = (dialogId: string): string[] => {
    const found: string[] = [];
    const seen = new Set<string>();
    const visit = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      const component = flatById[id];
      if (!component) return;
      found.push(id);
      if (component.type === "input") return;
      if (component.type === "formCard" || component.type === "facetPanel") idList(component.props?.inputs).forEach(visit);
      if (component.type === "tabs") parseTabs(component.props?.tabs).forEach((tab) => tab.ids.forEach(visit));
      if (component.type === "dataTable" && typeof component.props?.searchInput === "string") visit(component.props.searchInput.trim());
      (component.children ?? []).forEach((child) => visit(child.id));
    };
    idList(dialogById[dialogId]?.props?.contains, 20).forEach(visit);
    return found;
  };
  const openDialog = (id: string, opener: HTMLElement | null, targetRow?: Record<string, unknown>) => {
    const dialog = dialogById[id];
    if (!dialog) return;
    if (!previewId && !onCanvas && dialog[receiptDocumentRoute] === true && id === "belgePenceresi") {
      const target = targetRow ?? selectionsRef.current.liste;
      if (rights.view && runtimeQueryAllowed("kabul") && typeof target?.id === "string" && target.id) openWorkspacePage({
        page: "purchase-receipt-view", params: { id: target.id }, replace: false, from: tabKey,
      });
      return;
    }
    if (!previewId && !onCanvas && page.source === "standard" && !purchaseForm && systemScreenKey) {
      const form = purchaseFormForDialog(systemScreenKey,id);
      if (form) {
        const selected = targetRow ?? selectionsRef.current.liste;
        const record = form.seed ? recordIdOf(selected?.id) : undefined;
        const quoteId = form.quoteSeed ? recordIdOf(selectionsRef.current.teklifTablosu?.id) : undefined;
        if (rights.insert && (!form.seed || record) && (!form.quoteSeed || quoteId))
          void openPurchaseForm(form,{...(record ? {id:record} : {}),...(quoteId ? {quoteId} : {})},tabKey);
        return;
      }
    }

    if (!previewId && !onCanvas && page.source === "standard" && page.code === "@sales-requests" && id === "talepDetayPenceresi" && !purchaseRequestTab) {
      const target = targetRow ?? selectionsRef.current.liste;
      if (rights.view && typeof target?.id === "string") openPurchaseRequestRecord(target.id, "view", tabKey);
      return;
    }
    if (!previewId && !onCanvas && page.source === "standard" && page.code === "@sales-customer-requests"
      && (id === "detayPenceresi" || id === "duzenlePenceresi")) {
      const target = targetRow ?? selectionsRef.current.liste;
      if (typeof target?.id === "string") openSalesRequestRecord(target.id, id === "duzenlePenceresi" ? "edit" : "view", tabKey);
      return;
    }
    // resetOnOpen (varsayılan açık): sahip olunan girişlerin yazılan değeri, doğrulama iletisi ve arama durumu temizlenir.
    if (dialog.props?.resetOnOpen !== false) {
      const owned = dialogInputIds(id);
      setTouched((previous) => without(previous, owned));
      setValidationErrors((previous) => without(previous, owned));
      setLookupState((previous) => without(previous, owned));
      // Yeni açılış yeni istektir: pencerenin tekrar deneme kimlikleri yenilenir.
      rotateAutoIds(owned);
    }
    dialogOpeners.current[id] = opener;
    setDialogStatus((previous) => ({ ...previous, [id]: null }));
    setDialogs((previous) => ({ ...previous, [id]: true }));
  };
  const closeDialog = (id: string) => {
    setDialogs(previous => previous[id] ? { ...previous, [id]: false } : previous);
    if (purchaseForm?.dialog === id && tabKey) {
      const from = openerOf(tabKey) || purchaseForm.screen;
      setPurchaseFormDirty(tabKey,false);
      onInlineGridDirty?.(false);
      requestClosePage(tabKey);
      openWorkspacePage({page:from,params:{},keepParams:true,replace:false,refresh:true});
    }
  };
  // Tasarımcı tuvali (`showDialog`): istenen pencere açılır, diğer açık pencereler kapanır; `null` hepsini kapatır. Tanım
  // yüklenince (ya da yeniden yüklemede) son istek yeniden uygulanır.
  const canvasDialog = useContext(CanvasDialogContext);
  const dialogRequestRef = useRef({ openDialog, closeDialog });
  dialogRequestRef.current = { openDialog, closeDialog };
  useEffect(() => {
    if (!canvasDialog) return;
    const { dialogId } = canvasDialog;
    for (const id of Object.keys(dialogById)) if (id !== dialogId) dialogRequestRef.current.closeDialog(id);
    if (dialogId && dialogById[dialogId]) dialogRequestRef.current.openDialog(dialogId, null);
  }, [canvasDialog, dialogById]);
  /** Tabloların bekleyen satırları ve blokların yazılan değerleri (ve gösterilen iletileri) atılır. */
  const resetCollections = (ids: string[]) => {
    const names = ids.map((id) => flatById[id]).filter((component) => component && (component.type === "editableGrid" || component.type === "customFieldsBlock") && component.name)
      .map((component) => component!.name!);
    if (names.length === 0) return;
    setGrids((previous) => without(previous, names));
    setGridShown((previous) => without(previous, names));
    setCustomTyped((previous) => without(previous, names));
    setBlockShown((previous) => without(previous, names));
  };
  /** Kullanıcı kapatması (Esc, Kapat, Vazgeç): içerik kirliyse sorulur; kapanınca tabloları ve blokları atılır (kirliyse girişleri de). */
  const requestCloseDialog = (id: string) => {
    const content = dialogContent(id);
    const close = (dirty: boolean) => {
      resetCollections(content);
      if (dirty) {
        const owned = content.filter((owned) => flatById[owned]?.type === "input");
        setTouched((previous) => without(previous, owned));
        setValidationErrors((previous) => without(previous, owned));
        setLookupState((previous) => without(previous, owned));
      }
      closeDialog(id);
    };
    if (!content.some((owned) => flatById[owned] && componentDirty(flatById[owned]))) { close(false); return; }
    void confirmDialog({ title: "Pencere kapatılsın mı?", message: LEAVE_MESSAGE, confirmLabel: "Kapat" }).then((ok) => { if (ok) close(true); });
  };

  /** Kaynak okumaları: adımların `sourceOperation` ve `bodyMap.sourceOperation` okumaları ile yinelenen tabloların `sourceQuery`'si. */
  const sourceReadIds = (steps: SequenceStep[]): string[] => {
    const ids = new Set<string>();
    const readOf = (operation: string | null | undefined) => {
      if (!operation) return;
      for (const query of queryDefinitions) if (query.kind === "read" && query.operation === operation) ids.add(query.id);
    };
    for (const step of steps) {
      const op = step.query.operation ? erpOperations.operations?.get(step.query.operation) : undefined;
      readOf(op?.sourceOperation);
      readOf(op?.bodyMap?.sourceOperation);
      if (step.iterate) {
        const grid = flat.find((component) => component.type === "editableGrid" && component.name === step.iterate!.grid);
        const sourceQuery = textValue(grid?.props?.sourceQuery).trim();
        if (sourceQuery && queryById[sourceQuery]?.kind === "read") ids.add(sourceQuery);
      }
    }
    return [...ids];
  };
  /**
   * Okuma kullanılabilir mi: yükleniyor ("loading"), hata verdi ya da hiç çalışmadı ("failed"), değilse null. Parametresi
   * eksik olduğu için boş kalan okuma (ör. Yeni'de seçili kaydın ayrıntısı) kullanılabilir sayılır.
   */
  const readProblem = (query: PageQueryDefinition): "loading" | "failed" | null => {
    // Sorgu durumu kapsamdan değil sorgu durumlarından okunur: aynı adlı tablo ya da giriş kapsamda sorgunun yerini alabilir.
    const state = statesRef.current[query.name];
    if (!state) return null;
    if (state.loading) return "loading";
    if (state.error) return "failed";
    if (state.ran) return null;
    const op = query.operation ? erpOperations.operations?.get(query.operation) : undefined;
    if (op && missingRequiredValue(op, resolveQueryParameters(query, currentScope()), null)) return null;
    // Açılışta çalışan okuma birazdan çalışır; elle çalışan hiç çalışmamış okuma kaynak olarak kullanılamaz.
    return query.runOn === "load" ? "loading" : "failed";
  };
  /**
   * Adım yazacak bir şey taşımıyor mu: yalnız özel alan bloklarını (`degerler`) bağlıyor (giriş ve düzenlenebilir tablo yok)
   * ve bu bloklarda kullanıcının değiştirdiği değer yok.
   */
  const writesNothing = (query: PageQueryDefinition): boolean => {
    const blocks = blockComponents.filter((block) => bindsBlock(query, block.name!));
    if (blocks.length === 0 || boundInputNames(query).length > 0 || gridComponents.some((grid) => bindsGrid(query, grid.name!))) return false;
    const current = currentScope() as Record<string, unknown>;
    return blocks.every((block) => !(isPlainObject(current[block.name!]) && (current[block.name!] as Record<string, unknown>).degisti === true));
  };
  /** Dizinin girişlerini bağlayan formCard'lar (kayıt anahtarı olanlar). */
  const boundRecordCards = (queries: PageQueryDefinition[]) => {
    const names = new Set(queries.flatMap((query) => boundInputNames(query)));
    return formCards.filter((card) => textValue(card.props?.recordKey).trim() !== ""
      && idList(card.props?.inputs).some((id) => !!inputById[id]?.name && names.has(inputById[id].name!)));
  };
  /**
   * Kayıt dizisinin ön denetimi (ilk yazmadan önce): etkin adımların ERP izni; kayıt okumaları (girişleri bağlayan kartların
   * `recordKey`'i ve `sequenceWhen` koşulları) ile adımların kaynak okumaları yüklenmiş ve hatasız olmalı; kayıt tablosunda
   * seçim varken kayıt anahtarı boş olmamalı. Aksi halde okunamayan kayıt yeni kayıt sanılır ya da kısmi kayıt olur.
   */
  const sequenceReadGuard = (queries: PageQueryDefinition[], active: SequenceStep[], when: Record<string, string>): string | null => {
    // ERP işlem izni ve sayfanın ekle/güncelle/sil hakkı yalnız çalışacak adımlar için aranır (kayıt kartı Kaydet'i de böyle gösterir).
    const denied = active.find((step) => !step.allowed || (rights as Record<string, boolean | undefined>)[rightOf(step.query.kind)] !== true);
    if (denied) return `${denied.label} için yetkiniz yok; bu değişiklik kaydedilemez. Hiçbir değişiklik kaydedilmedi.`;
    const readByName = new Map(queryDefinitions.filter((query) => query.kind === "read").map((query) => [query.name, query]));
    const reads = new Set(sourceReadIds(active).map((id) => queryById[id]).filter((query): query is PageQueryDefinition => !!query));
    const cards = boundRecordCards(queries);
    const roots = [
      ...cards.flatMap((card) => [...textValue(card.props?.recordKey).matchAll(PLACEHOLDER_ROOT)].map((match) => match[1])),
      ...Object.values(when).flatMap((condition) => [...condition.matchAll(/(?<![\w.'"])([A-Za-z_][A-Za-z0-9_]*)\./g)].map((match) => match[1])),
    ];
    for (const root of roots) { const read = readByName.get(root); if (read) reads.add(read); }
    const problems = [...reads].map(readProblem);
    if (problems.includes("loading")) return SOURCE_LOADING;
    if (problems.includes("failed")) return SOURCE_FAILED;
    // Kayıt tablosunda seçim var ama kayıt anahtarı çözülmedi (okuma boş döndü): güncelleme yerine oluşturma yapılmasın.
    const selected = selectionsRef.current;
    const unread = cards.some((card) => [...(recordTableSets.byCard[card.id] ?? [])].some((name) => !!selected[name])
      && interpolate(textValue(card.props?.recordKey), currentScope()).trim() === "");
    return unread ? SOURCE_FAILED : null;
  };

  /**
   * Kayıt dizisi ya da istemli tek yazma (Wire sözleşmesi): etkin adımlar (`sequenceWhen`, yineleme satırları, katalog izni),
   * tek doğrulama, beforeSave, istem/onay, adımlar; sonra satır kesinleştirme, yenileme ve sonuç temizleme.
   */
  const startSequence = async (source: SequenceSource) => {
    const { props } = source;
    const overlay = source.overlay ?? {};
    const sequenceIds = idList(props.saveSequence, 8);
    const single = textValue(props.saveQuery).trim() || textValue(props.queryId).trim();
    const queries = (sequenceIds.length > 0 ? sequenceIds : single ? [single] : [])
      .map((id) => queryById[id]).filter((query): query is PageQueryDefinition => !!query && query.kind !== "read");
    if (queries.length === 0) return;
    const baseScope = mergeOverlay(currentScope(), overlay);
    const bound = bindProps(props, baseScope);
    const text = (key: string) => interpolate(textValue(props[key]), baseScope).trim();
    // `sequenceWhen` ilk adımdan önce bir kez, sayfa kapsamında (ve satır bindirmesiyle) değerlendirilir; anahtar sorgu kimliğidir.
    const when = sequenceConditions(props.sequenceWhen);
    const names = new Set(queries.map((query) => query.name));
    // İzni olmayan ve yalnız özel alan blokları yazan adım, bloklarda değişiklik yoksa yazacak bir şeyi olmadığından hiç çalışmaz
    // (sıfır satırlı yinelenen adım gibi); değişiklik varsa ön denetim tüm kaydı ilk yazmadan önce reddeder.
    const steps: SequenceStep[] = queries.filter((query) => !(query.id in when) || conditionHolds(when[query.id], baseScope, true)).map((query) => {
      const op = query.operation ? erpOperations.operations?.get(query.operation) : undefined;
      const refs = new Set<string>();
      for (const parameter of query.parameters) {
        const root = bindingPath(parameter.binding)?.match(/^[A-Za-z_][A-Za-z0-9_]*/)?.[0];
        if (root && (root === "onceki" || (root !== query.name && names.has(root)))) refs.add(root);
      }
      const iteration = iterationOf(query);
      return {
        query, label: stepLabel(query, op), allowed: query.operation ? op?.allowed !== false : true, refs: [...refs],
        iterate: iteration ? { ...iteration, rows: gridIteration(iteration.grid, iteration.list) } : null,
      };
    }).filter((step) => step.allowed || !writesNothing(step.query));
    // Doğrulama yalnız çalışacak adımları kapsar (yürütücünün süzgeciyle aynı: sıfır satırlı yinelenen adım atlanır).
    const active = steps.filter((step) => !step.iterate || step.iterate.rows.length > 0).map((step) => step.query);
    const promptLabel = text("promptLabel");
    // İstemin açıklaması (`promptText`, bağlamalı) ve yanıtın en fazla uzunluğu (`promptMaxLength`, 1–4000).
    const promptText = text("promptText");
    const promptMaxLength = typeof props.promptMaxLength === "number" && Number.isInteger(props.promptMaxLength) && props.promptMaxLength >= 1
      && props.promptMaxLength <= 4000 ? props.promptMaxLength : undefined;
    const buttonText = textValue(bound.text ?? bound.label) || textValue(bound.title) || "Eylem";
    const kinds = new Set(queries.map((query) => query.kind));
    // Kısmi oluşturmadan sonraki deneme: girişleri yazan oluşturma ve güncelleme adımlarının hepsi koşullarıyla atlandıysa
    // (oluştur zaten başarılı, güncelle kayıt seçili olmadığı için seçilmedi) alan değişiklikleri gönderilmez; kullanıcıya söylenir.
    const fieldsSkipped = queries.some((query) => statesRef.current[query.name]?.sonuc !== undefined)
      && (["insert", "update"] as const).every((kind) => queries.some((query) => query.kind === kind && boundInputNames(query).length > 0))
      && steps.every((step) => boundInputNames(step.query).length === 0);
    const outcome = await runSaveSequence({
      steps, stopOnError: props.stopOnError !== false, lock: writeLock, isPreview,
      confirm: { enabled: props.confirmEnabled === true, text: text("confirmText"), tone: kinds.has("delete") || kinds.has("update") ? "danger" : "default" },
      successText: text("successMessage"),
      // Kayıt ya da kaynak okuması yüklenirken, hata verdiyse ya da hiç çalışmadıysa (ör. kart açılır açılmaz kaydet, özel alan
      // değerleri okunamadı) ve etkin bir adımın ERP işlemine izin yoksa hiçbir yazma başlamaz: kısmi kayıt olmaz.
      validate: () => sequenceReadGuard(queries, steps.filter((step) => active.includes(step.query)), when)
        ?? validateForAll(active),
      beforeWrite: (query) => events.beforeSave(query.name),
      prompt: promptLabel ? () => promptDialog({ title: buttonText, label: promptLabel, message: promptText || undefined, maxLength: promptMaxLength,
        required: props.promptRequired === true, multiline: true, confirmLabel: buttonText }) : undefined,
      promptName: promptLabel ? source.name : undefined,
      resolve: (query, stepOverlay) => resolveQueryParameters(query, mergeOverlay(mergeOverlay(currentScope(), overlay), stepOverlay)),
      write: async (query, values, confirmWrite) => {
        source.onBusy(true);
        try { return await writeWith(query, values, confirmWrite); } finally { source.onBusy(false); }
      },
      errorText: (cause) => writeErrorText(text("errorMessage"), cause),
      afterWrite: (payload) => events.emit("afterSave", payload),
    });
    if (outcome.status === "busy" || outcome.status === "cancelled") return;
    if (outcome.status === "blocked") { source.onStatus({ tone: "error", text: outcome.message }); return; }
    if (fieldsSkipped) {
      source.onStatus({ tone: "warning", text: outcome.message === NOTHING_TO_SAVE ? CREATED_REOPEN : `${outcome.message} ${CREATED_REOPEN}` });
    } else source.onStatus({ tone: outcome.tone, text: outcome.message });
    // Gönderilen yineleme satırları tablonun bekleyen listelerinden düşer.
    const committed = new Map<string, { grid: string; list: SequenceList; keys: string[] }>();
    for (const call of outcome.calls) {
      const iterate = steps.find((step) => step.query.name === call.query)?.iterate;
      if (!call.ok || !iterate || call.rowKey === undefined) continue;
      const key = `${iterate.grid}|${iterate.list}`;
      if (!committed.has(key)) committed.set(key, { grid: iterate.grid, list: iterate.list, keys: [] });
      committed.get(key)!.keys.push(call.rowKey);
    }
    committed.forEach((group) => commitGrid(group.grid, group.list, group.keys));
    if (outcome.succeeded === 0) return;
    const refresh = stringList(props.refreshQueries);
    if (outcome.calls.every((call) => call.ok)) {
      // Satır işleminin istemli tek yazması (ör. "Ters kayıt") yalnız refreshQueries'i yeniler: açılış sorgularının yenilenmesi
      // yeni satır nesneleri döndürür ve tabloların seçimini (pencere açıkken) düşürürdü. Diğer istemli düğmeler refreshQueries
      // vermezse önceki gibi açılış sorgularını yeniler.
      const reloadAll = sequenceIds.length > 0 || (!source.rowAction && refresh.length === 0);
      rerun([...new Set([...(reloadAll ? loadIds : []), ...refresh])]);
      // Alanları yazan adımlar atlandıysa sonuçlar korunur ve pencere açık kalır: temizlenseydi sonraki kayıt kartı yeniden
      // oluştururdu; kapansaydı uyarı görünmezdi.
      if (fieldsSkipped) return;
      // Tam başarı: dizinin yazma sonuçları temizlenir, sonraki kayıt yeni oluşturma ile başlar (tek saveQuery Proje 1 gibi korunur).
      if (sequenceIds.length > 0) clearResults(queries.map((query) => query.name));
      source.onSuccess?.();
    } else {
      // Kısmi hata: liste yenilenmez (seçim ve bekleyen satırlar kalır); kaynak okumaları ve refreshQueries yenilenir.
      rerun([...new Set([...sourceReadIds(steps), ...refresh])]);
    }
  };
  const sequenceRef = useRef(startSequence);
  sequenceRef.current = startSequence;

  /** Bindirmeli düz tek yazma (Faz A yolu, `runWriteAction`): satır işlemi ve pencerenin `saveQuery`'si. */
  const runQueryWrite = async (query: PageQueryDefinition, props: Record<string, unknown>, overlay: Record<string, unknown>,
    onStatus: (status: ActionStatus | null) => void, onBusy: (busy: boolean) => void, onSuccess?: () => void) => {
    const text = (key: string) => interpolate(textValue(props[key]), mergeOverlay(currentScope(), overlay)).trim();
    onStatus(null);
    const result = await runWriteAction({
      query, isPreview, inFlight: writeLock,
      confirm: { enabled: props.confirmEnabled === true, text: text("confirmText"), tone: query.kind === "delete" || query.kind === "update" ? "danger" : "default" },
      write: async (target, confirmWrite) => {
        onBusy(true);
        try { return await writeWith(target, resolveQueryParameters(target, mergeOverlay(currentScope(), overlay)), confirmWrite); } finally { onBusy(false); }
      },
      errorText: (cause) => writeErrorText(text("errorMessage"), cause),
      validate: () => validateFor(query),
      ...codeWriteHooks(events),
    });
    if (result.ok) {
      onStatus({ tone: "success", text: `${text("successMessage") || "İşlem tamamlandı."} (${result.affectedRows} kayıt)` });
      await rerun(stringList(props.refreshQueries));
      for (const assignment of stringList(props.assignOnSave)) {
        const match = /^([A-Za-z_][A-Za-z0-9_-]*)=\{\{\s*([^{}]+?)\s*\}\}$/.exec(assignment);
        if (!match || !inputById[match[1]]) continue;
        const value = resolvePath(currentScope(), match[2]);
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") setInput(match[1], String(value));
      }
      onSuccess?.();
    } else if ("error" in result) onStatus({ tone: "error", text: result.error });
  };
  const queryWriteRef = useRef(runQueryWrite);
  queryWriteRef.current = runQueryWrite;

  const saveDialog = (id: string, andNew = false) => {
    const dialog = dialogById[id];
    if (!dialog || dialogs[id] !== true) return;
    const props = dialog.props ?? {};
    const onStatus = (status: ActionStatus | null) => setDialogStatus((previous) => ({ ...previous, [id]: status }));
    const onBusy = (busy: boolean) => setDialogBusy((previous) => ({ ...previous, [id]: busy }));
    // closeOnSave (varsayılan açık): yalnız tam başarıda kapanır. Kaydet ve Yeni pencereyi açık tutup alanlarını sıfırlar.
    const onSuccess = andNew ? () => openDialog(id, dialogOpeners.current[id] ?? null)
      : props.closeOnSave === false ? undefined : () => closeDialog(id);
    if (idList(props.saveSequence, 8).length > 0) { void sequenceRef.current({ props, onStatus, onBusy, onSuccess }); return; }
    const query = queryById[textValue(props.saveQuery).trim()];
    if (query && query.kind !== "read") void queryWriteRef.current(query, props, {}, onStatus, onBusy, onSuccess);
  };

  // ---- Değişiklik izleme ----
  /** formCard'ın değişen girişleri: dokunulmuş ve ham değeri çözülmüş varsayılandan farklı olan sahip olunan girişler. */
  const cardChanges = (card: ComponentDefinition) =>
    idList(card.props?.inputs).filter((id) => inputById[id] && id in touched && touched[id] !== current.defaults[id]).length;
  const componentDirty = (component: ComponentDefinition): boolean => {
    if (component.type === "formCard") return component.props?.trackChanges === true && cardChanges(component) > 0;
    if ((component.type !== "editableGrid" && component.type !== "customFieldsBlock") || !component.name) return false;
    const value = scope[component.name];
    return isPlainObject(value) && value.degisti === true;
  };
  const inlineDefinitionDirty = useRef(false);
  const measureUnitInsert = useRef<(() => void) | null>(null);
  const isDirty = () => inlineDefinitionDirty.current || [...formCards, ...gridComponents, ...blockComponents].some(componentDirty);
  const purchaseDraftDirty = !!purchaseForm && dialogs[purchaseForm.dialog] === true && (isDirty() || dialogBusy[purchaseForm.dialog] === true
    || dialogInputIds(purchaseForm.dialog).some(id => id in touched && touched[id] !== current.defaults[id]));
  const purchaseDraftDirtyCallback = useRef(onInlineGridDirty);
  purchaseDraftDirtyCallback.current=onInlineGridDirty;
  useEffect(()=>{ if(purchaseForm){setPurchaseFormDirty(purchaseForm.page,purchaseDraftDirty);purchaseDraftDirtyCallback.current?.(purchaseDraftDirty);} },[purchaseForm,purchaseDraftDirty]);
  useEffect(()=>()=>{if(purchaseForm) setPurchaseFormDirty(purchaseForm.page,false);},[purchaseForm]);
  /** Kayıt tabloları: `recordKey` bağlamasının ve ondan ulaşılan sorguların parametre bağlamalarının kökündeki tablolar. */
  const recordTableSets = useMemo(() => {
    const tableNames = new Set(Object.values(tableById).map((table) => table.name).filter((name): name is string => !!name));
    const queryByName = new Map(queryDefinitions.map((query) => [query.name, query]));
    const tablesOf = (text: string) => {
      const found = new Set<string>();
      const visited = new Set<string>();
      const visit = (root: string) => {
        if (visited.has(root)) return;
        visited.add(root);
        if (tableNames.has(root)) found.add(root);
        for (const parameter of queryByName.get(root)?.parameters ?? []) for (const match of parameter.binding.matchAll(PLACEHOLDER_ROOT)) visit(match[1]);
      };
      for (const match of text.matchAll(PLACEHOLDER_ROOT)) visit(match[1]);
      return found;
    };
    const all = new Set<string>();
    const tracked = new Set<string>();
    const byCard: Record<string, Set<string>> = {};
    for (const card of formCards) {
      const tables = tablesOf(textValue(card.props?.recordKey));
      byCard[card.id] = tables;
      tables.forEach((name) => { all.add(name); if (card.props?.trackChanges === true) tracked.add(name); });
    }
    return { all, tracked, byCard };
  }, [tableById, queryDefinitions, formCards]);
  /** İşlem Çubuğu'nun kayıt penceresi (`formDialog`): sayfada bir pencerenin kimliğiyse. */
  const formDialogId = useMemo(() => {
    const id = bar ? textValue(bar.props.formDialog).trim() : "";
    return id && dialogById[id] ? id : "";
  }, [bar, dialogById]);
  /** Kayıt yolunun (İşlem Çubuğu ve kayıt penceresinin saveQuery/saveSequence) yazma sorgularının adları. */
  const saveQueryNames = useMemo(() => {
    if (!bar) return [];
    const savePath = (props: Record<string, unknown> | undefined) => [textValue(props?.saveQuery).trim(), ...idList(props?.saveSequence, 8)];
    const ids = [...savePath(bar.props), ...(formDialogId ? savePath(dialogById[formDialogId].props) : [])].filter(Boolean);
    return [...new Set(ids.map((id) => queryById[id]).filter((query) => query && query.kind !== "read").map((query) => query.name))];
  }, [bar, queryById, formDialogId, dialogById]);
  const startNew = () => {
    setGrids({});
    setGridShown({});
    setCustomTyped({});
    setBlockShown({});
    clearResults(saveQueryNames);
    // Kayıt tablolarının seçimi kalkar: kayıt yolu seçili kaydı güncellemez, yeni kayıt oluşturur.
    const cleared = [...recordTableSets.all].filter((name) => (selections[name] ?? null) !== null);
    if (cleared.length === 0) return;
    setSelections((current) => ({ ...current, ...Object.fromEntries(cleared.map((name) => [name, null])) }));
    for (const name of cleared) events.emit("select", { table: name, row: null });
    // Seçili satıra bağlı okumalar (ör. `kart`) hemen boşalır ve gecikmesiz yeniden çalışır: kayıt koşulları (`kart.rows[0].id
    // == null`) ve kayıt anahtarları okuma gecikmesi boyunca eski kaydı göstermez; yazılmaya başlanan değerler sonradan sıfırlanmaz.
    const selectionRef = new RegExp(String.raw`\{\{\s*(?:${cleared.join("|")})\.seciliSatir\b`);
    const reset = resetReads(queryDefinitions.filter((query) => query.kind === "read" && query.parameters.some((parameter) => selectionRef.test(parameter.binding)))
      .map((query) => query.name));
    // Sıfırlamadan sonraki anahtarlar önceden kaydedilir: kart anahtarı ve özel alan değer okumasının `ranWith`'i değişti diye
    // Yeni'den hemen sonra yazılan değerler silinmez.
    const after: PageScope = { ...scope, ...Object.fromEntries(cleared.map((name) => [name, { ...(isPlainObject(scope[name]) ? scope[name] as Record<string, unknown> : {}), seciliSatir: null }])) };
    for (const name of reset) after[name] = { rows: [], rowCount: 0, columns: [], truncated: false, loading: false, error: "", ran: false };
    for (const card of formCards) {
      const key = textValue(card.props?.recordKey);
      if (key.trim() !== "" && [...key.matchAll(PLACEHOLDER_ROOT)].some((match) => reset.includes(match[1]) || cleared.includes(match[1]))) {
        previousCardKeys.current[card.id] = interpolate(key, after);
      }
    }
    for (const block of blockComponents) {
      const valuesId = textValue(block.props?.valuesQuery).trim();
      if (valuesId && reset.includes(queryNames[valuesId])) blockKeys.current[block.name!] = JSON.stringify(null);
    }
  };
  /** Kayıt penceresinin bir formCard'ının kayıt tablosunda seçim var mı (Aç). */
  const formDialogCards = formDialogId ? dialogContent(formDialogId).filter((id) => recordTableSets.byCard[id]) : [];
  const formDialogHasRecord = formDialogCards.some((id) => [...recordTableSets.byCard[id]].some((name) => !!selections[name]));
  // Seçimli kartların kayıt anahtarı okumaları (ör. `kart`): Aç yalnız okuma yanıt verip hatasız bir satır döndürdüyse çalışır;
  // yükleniyorken beklenir, hata ya da boş yanıtta pasiftir. Boş satırlarla açılan pencere seçili kaydı yeni kayıt sanmasın.
  const formDialogRecordStates = formDialogCards.filter((id) => [...recordTableSets.byCard[id]].some((name) => !!selections[name]))
    .flatMap((id) => [...textValue(flatById[id]?.props?.recordKey).matchAll(PLACEHOLDER_ROOT)].map((match) => states[match[1]]))
    .filter((state): state is QueryState => !!state);
  const formDialogRecordLoading = formDialogRecordStates.some((state) => state.loading || !state.ran);
  const formDialogRecordFailed = !formDialogRecordLoading && formDialogRecordStates.some((state) => !!state.error || state.rows.length === 0);
  const pendingNewFocus = useRef<string | null>(null);
  const [newFocusSignal, setNewFocusSignal] = useState(0);
  const startNewInDialog = (focusId: string | undefined, opener: HTMLElement | null) => {
    if (!formDialogId) return;
    // resetOnOpen ile aynı sıfırlama: sahip olunan girişlerin yazılan değeri, doğrulama iletisi ve arama durumu.
    const owned = dialogInputIds(formDialogId);
    setTouched((previous) => without(previous, owned));
    setValidationErrors((previous) => without(previous, owned));
    setLookupState((previous) => without(previous, owned));
    rotateAutoIds(owned);
    setDialogStatus((previous) => ({ ...previous, [formDialogId]: null }));
    if (!dialogs[formDialogId]) {
      dialogOpeners.current[formDialogId] = opener;
      setDialogs((previous) => ({ ...previous, [formDialogId]: true }));
    }
    if (!focusId || !inputById[focusId]) return;
    // Girişin sekmesi etkinleşir (sekme atlama sinyali); odak boyamadan sonra verilir.
    const targets: Record<string, number> = {};
    for (const component of flat) {
      if (component.type !== "tabs") continue;
      const index = parseTabs(component.props?.tabs).findIndex((tab) => ancestorsOf(focusId).some((owner) => tab.ids.includes(owner)));
      if (index >= 0) targets[component.id] = index;
    }
    if (Object.keys(targets).length > 0) setErrorJump((current) => ({ signal: (current?.signal ?? 0) + 1, targets }));
    pendingNewFocus.current = focusId;
    setNewFocusSignal((value) => value + 1);
  };
  useEffect(() => {
    const focusId = pendingNewFocus.current;
    if (!focusId) return;
    pendingNewFocus.current = null;
    // Pencere açılışı ilk alana, sekme atlaması geçersiz alana odaklanır: Yeni'nin odağı onlardan sonra verilir.
    let frame = 0;
    let tries = 0;
    const focus = () => {
      const element = document.getElementById(`page-input-${focusId}`);
      element?.focus();
      if ((!element || document.activeElement !== element || element.closest("[hidden]")) && tries++ < 5) frame = schedule(focus);
    };
    const schedule = (run: () => void) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(run) : window.setTimeout(run, 0));
    frame = schedule(focus);
    return () => { if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame); window.clearTimeout(frame); };
  }, [newFocusSignal]);

  const applySelect = (tableName: string, row: Record<string, unknown> | null) => {
    setSelections((current) => ({ ...current, [tableName]: row }));
    // Güncelleyicinin dışında: StrictMode güncelleyiciyi iki kez çalıştırır.
    events.emit("select", { table: tableName, row });
  };
  /**
   * Kullanıcının satır değiştirmesi: `trackChanges` kartının kayıt tablosunda ve sayfa kirliyken önce sorulur (Vazgeç seçimi
   * korur, olay yayımlanmaz). Kayıt tablosunda değişen seçim kayıt yolunun yazma sonuçlarını temizler; sonra `then` çalışır.
   */
  const userSelect = (tableName: string, row: Record<string, unknown> | null, then?: () => void) => {
    const changes = (selections[tableName] ?? null) !== row;
    const commit = () => {
      applySelect(tableName, row);
      if (changes && recordTableSets.all.has(tableName)) clearResults(saveQueryNames);
      then?.();
    };
    if (!changes || !recordTableSets.tracked.has(tableName) || !isDirty()) { commit(); return; }
    void confirmDialog({ title: "Kayıt değiştirilsin mi?", message: LEAVE_MESSAGE, confirmLabel: "Devam" }).then((ok) => { if (ok) commit(); });
  };
  const select = (tableName: string, row: Record<string, unknown> | null, options?: { user?: boolean }) => {
    if (options?.user) userSelect(tableName, row);
    else applySelect(tableName, row);
  };
  /** Sorgunun bağlı ERP işlemine katalog izni var mı; SQL sorgusu ve katalog yüklenmeden önce true. */
  const runtimeQueryAllowed = (queryId: string) => {
    const query = queryById[queryId];
    return !query?.operation || erpOperations.operations?.get(query.operation)?.allowed !== false;
  };
  // Reuse the native leave dialog. Navigation only preselects an authorized active employee; only its Talep et action submits.
  const leaveProfileEmployeeId = pageParams[EMPLOYEE_LEAVE_DRAFT];
  const leaveProfileAllowed = !previewId && !onCanvas && !readOnly && tabKey === EMPLOYEE_LEAVE_PAGE
    && page.source === "standard" && page.code === "@hr-leave-requests" && rights.view === true && rights.insert === true
    && dialogById.talepPenceresi?.props?.saveQuery === "talepEt" && flatById.talepPersoneli?.props?.inputType === "lookup"
    && queryById.talepEt?.operation === "ik.izin.talepEt"
    && erpOperations.operations?.get("ik.izin.talepEt")?.allowed === true;
  const leaveProfileHandoff = useRef<(employee?: ProfileEmployee) => void>(() => {});
  leaveProfileHandoff.current = employee => {
    if (Object.values(dialogs).some(Boolean) || isDirty()) {
      setActionStatus({ tone: "warning", text: "Açık izin işlemi korundu. Yeni bir talep için önce açık pencereyi kapatın." });
      return;
    }
    if (!employee || employee.status !== "Active") {
      setActionStatus({ tone: "warning", text: "İzin talebi için aktif personel doğrulanamadı." });
      return;
    }
    openDialog("talepPenceresi", null);
    setInput("talepPersoneli", employee.id);
    setLookupState(previous => ({ ...previous, talepPersoneli: { search: "", value: employee.id, row: employee,
      label: [employee.personnelCode, employee.fullName].filter(Boolean).join(" · ") } }));
  };
  useEffect(() => {
    if (!leaveProfileAllowed || !tabKey || !recordIdOf(leaveProfileEmployeeId)) return;
    const ctrl = new AbortController();
    const finish = (employee?: ProfileEmployee) => {
      if (ctrl.signal.aborted || pageParamsOf(tabKey)[EMPLOYEE_LEAVE_DRAFT] !== leaveProfileEmployeeId) return;
      dropPageParam(tabKey, EMPLOYEE_LEAVE_DRAFT);
      leaveProfileHandoff.current(employee);
    };
    void readProfileEmployee(leaveProfileEmployeeId, token, ctrl.signal).then(finish, () => finish());
    return () => ctrl.abort();
  }, [leaveProfileAllowed, leaveProfileEmployeeId, tabKey, token]);
  // The purchasing dialog owns its original validation and writes. This shortcut only loads
  // the selected supplier and opens that existing dialog; it never creates a quote.
  const quoteHandoff = useRef<(row?: Record<string, unknown>) => void>(() => {});
  quoteHandoff.current = (row) => {
    if ((!purchaseQuoteCreate && Object.values(dialogs).some(Boolean)) || isDirty()) {
      setActionStatus({ tone: "warning", text: "Önce açık teklif işlemini tamamlayın veya kapatın." });
      return;
    }
    if (!purchaseQuoteCreate) openDialog("yeniTeklifPenceresi", null);
    if (row && typeof row.id === "string" && typeof row.name === "string") {
      const id = "yeniTeklifTedarikci";
      const { id: value, name: label } = row;
      setInput(id, value);
      setLookupState((previous) => ({ ...previous, [id]: { search: "", value, row, label } }));
    } else {
      setActionStatus({ tone: "warning", text: "Tedarikçi seçili gelmedi. Aktif tedarikçiyi teklif formundan seçin." });
    }
  };
  const purchaseQuoteSupplierId = pageParams[PURCHASE_QUOTE_PARTY_PARAM];
  const quoteWriteAllowed = erpOperations.operations?.get("satinalma.talep.teklifKaydet")?.allowed === true;
  const isQuoteHandoffTarget = !previewId && !onCanvas && !readOnly && page.source === "standard" && page.code === "@sales-purchase-quotes"
    && !!tabKey && !!dialogById.yeniTeklifPenceresi && flatById.yeniTeklifTedarikci?.props?.inputType === "lookup"
    && rights.view === true && rights.insert === true && resolvePath(scope, "kullanici.rol") === "TenantAdmin"
    && queryById.yeniTeklifKaydet?.operation === "satinalma.talep.teklifKaydet";
  useEffect(() => {
    if (!tabKey || !purchaseQuoteSupplierId || !isQuoteHandoffTarget || !quoteWriteAllowed) return;
    const ctrl = new AbortController();
    const finish = (row?: Record<string, unknown>) => {
      if (ctrl.signal.aborted || pageParamsOf(tabKey)[PURCHASE_QUOTE_PARTY_PARAM] !== purchaseQuoteSupplierId) return;
      dropPageParam(tabKey, PURCHASE_QUOTE_PARTY_PARAM);
      quoteHandoff.current(row);
    };
    void api<Record<string, unknown>>(`/api/customers/${encodeURIComponent(purchaseQuoteSupplierId)}`, token, { signal: ctrl.signal })
      .then((row) => finish(row && row.id === purchaseQuoteSupplierId && row.isActive === true && isPurchaseParty(row.type) ? row : undefined))
      .catch(() => finish());
    return () => ctrl.abort();
  }, [tabKey, purchaseQuoteSupplierId, isQuoteHandoffTarget, quoteWriteAllowed, token]);
  const deliveryHandoff = useRef<(row: Record<string, unknown>) => void>(() => {});
  deliveryHandoff.current = (row) => {
    if ((!purchaseForm && Object.values(dialogs).some(Boolean)) || isDirty()) {
      setActionStatus({ tone: "warning", text: "Önce açık irsaliye işlemini tamamlayın veya kapatın." });
      return;
    }
    if (!purchaseForm) openDialog("yeniIrsaliyePenceresi", null);
    setDeliverySupplier({ id: String(row.id), name: String(row.name) });
    setLookupState((previous) => ({ ...previous, irsaliyeSiparisi: { search: textValue(row.code) } }));
  };
  const deliverySupplierId = pageParams[PURCHASE_DELIVERY_PARTY_PARAM];
  const deliveryWriteAllowed = erpOperations.operations?.get("satinalma.irsaliye.olustur")?.allowed === true;
  const isDeliveryHandoffTarget = !previewId && !onCanvas && !readOnly && page.source === "standard" && page.code === "@sales-purchase-delivery-notes"
    && !!dialogById.yeniIrsaliyePenceresi && !!flatById.irsaliyeSiparisi && rights.view === true && rights.insert === true
    && queryById.irsaliyeOlustur?.operation === "satinalma.irsaliye.olustur";
  useEffect(() => {
    if (!tabKey || !deliverySupplierId || !isDeliveryHandoffTarget || !deliveryWriteAllowed) return;
    const ctrl = new AbortController();
    const finish = (row?: Record<string, unknown>) => {
      if (ctrl.signal.aborted || pageParamsOf(tabKey)[PURCHASE_DELIVERY_PARTY_PARAM] !== deliverySupplierId) return;
      dropPageParam(tabKey, PURCHASE_DELIVERY_PARTY_PARAM);
      if (row?.id === deliverySupplierId && row.isActive === true && isPurchaseParty(row.type)) deliveryHandoff.current(row);
      else setActionStatus({ tone: "warning", text: "İrsaliye için aktif tedarikçi doğrulanamadı." });
    };
    void api<Record<string, unknown>>(`/api/customers/${encodeURIComponent(deliverySupplierId)}`, token, { signal: ctrl.signal })
      .then(finish).catch(() => finish());
    return () => ctrl.abort();
  }, [tabKey, deliverySupplierId, isDeliveryHandoffTarget, deliveryWriteAllowed, token]);
  const measureUnitWriteQuery = (original: Record<string, unknown> | null) => {
    if (previewId || onCanvas || readOnly || page.source !== "standard" || page.code !== "@inventory-units" ||
      workspaceList?.id !== "liste" || resolvePath(currentScope(), "kullanici.rol") !== "TenantAdmin") return undefined;
    const kind = original ? "update" : "insert";
    const id = original ? "guncelle" : "ekle";
    const operation = original ? "tanim.birim.guncelle" : "tanim.birim.ekle";
    const candidate = queryById[id];
    return candidate?.kind === kind && candidate.operation === operation && rights[kind] === true
      && erpOperations.operations?.get(operation)?.allowed === true ? candidate : undefined;
  };
  const saveInlineMeasureUnit: InlineDefinitionGrid["save"] = async (original, values) => {
    const query = measureUnitWriteQuery(original);
    if (!query) throw new Error("Bu satırı düzenleme yetkiniz yok.");
    if (writeLock.current) throw new Error(WRITE_BUSY);
    const current = statesRef.current.kayitlar;
    if (!current?.ran || current.loading || current.error)
      throw new Error("Liste güncelleniyor. Satırı biraz sonra yeniden deneyin.");
    writeLock.current = true;
    try {
      // The definition endpoint has no row version. Re-read just before an update to catch
      // changes since the draft opened; the server still protects in-use codes and duplicates.
      let latest: Record<string, unknown> | undefined;
      if (original) {
        const read = queryById.kayitlar;
        if (!read || read.kind !== "read" || read.operation !== "tanim.birim.listele" || !runtimeQueryAllowed(read.id))
          throw new Error("Güncel ölçü birimi okunamadı.");
        const fresh = await fetchRead(read, resolveQueryParameters(read, currentScope()));
        if (!fresh.ran || fresh.error) throw new Error("Güncel ölçü birimi okunamadı. Yeniden deneyin.");
        latest = fresh.rows.find((row) => row.id === original.id);
        if (!latest || ["code", "name", "eInvoiceCode", "decimalPlaces", "isActive", "usageCount"].some((field) => latest?.[field] !== original[field])) {
          rerun([read.id]);
          throw new Error("Kayıt değişti. İptal edip güncel satırı yeniden açın.");
        }
        if (Number(latest.usageCount ?? 0) > 0 && latest.code !== values.code)
          throw new Error("Kullanılan birimin kodu değiştirilemez.");
      }
      const prefix = original ? "duzenle" : "yeni";
      const overlay = Object.fromEntries(Object.entries(values).map(([key, value]) => [prefix + key[0].toUpperCase() + key.slice(1), { value }]));
      const bindingScope = mergeOverlay(currentScope(), { ...overlay, ...(latest ? { liste: { seciliSatir: latest } } : {}) });
      await writeWith(query, resolveQueryParameters(query, bindingScope), false);
      rerun(["kayitlar"]);
    } finally {
      writeLock.current = false;
    }
  };
  const runRowAction = (table: ComponentDefinition, button: ComponentDefinition, row: Record<string, unknown>, opener: HTMLElement | null) => {
    const tableName = table.name;
    const action = buttonActionOf(button.props ?? {}, queryById, dialogIds, inputIds);
    if (!tableName || !actionAllowed(action, rights) || !action || operationBlocked(action, { queryAllowed: runtimeQueryAllowed })) return;
    if (table[salesOrderFullPageList] && (button.id === "acDugmesi" || button.id === "duzenleDugmesi")) {
      if (erpOperations.operations?.get("satis.siparis.getir")?.allowed !== true) return;
      if (button.id === "duzenleDugmesi" && (readOnly || rights.update !== true
        || erpOperations.operations?.get("satis.siparis.guncelle")?.allowed !== true)) return;
    }
    const overlay = { [tableName]: { seciliSatir: row } };
    // Koşullar satırın bindirmesiyle yeniden denetlenir (çizimden sonra değişmiş olabilir).
    const rowScope = mergeOverlay(currentScope(), overlay);
    if (!conditionHolds(button.props?.visibleWhen, rowScope, true) || conditionHolds(button.props?.disabledWhen, rowScope, false)) return;
    const props = button.props ?? {};
    const onStatus = (status: ActionStatus | null) => setTableStatus((previous) => ({ ...previous, [table.id]: status }));
    // Satır işlemi de satır değiştirir: kayıt tablosunda kirli sayfa önce sorar; Vazgeç işlemi de çalıştırmaz.
    userSelect(tableName, row, () => {
      if (action.type === "openDialog") { openDialog(props.dialogId as string, opener, row); return; }
      if (action.type === "setInput") { onStatus(null); applyAssignments(props, overlay); return; }
      if (action.type === "navigate") {
        onStatus(null);
        void runNavigation(invoiceNavigationProps(button, props), () => mergeOverlay(currentScope(), overlay), tabKey).then((failure) => { if (failure) onStatus({ tone: "error", text: failure }); });
        return;
      }
      if (usesSequence(action, props)) { onStatus(null); void sequenceRef.current({ props, name: button.name, overlay, onStatus, onBusy: () => undefined, rowAction: true }); return; }
      if (!action.query) return;
      if (action.query.kind === "read") { rerun([action.query.id]); return; }
      void queryWriteRef.current(action.query, props, overlay, onStatus, () => undefined);
    });
  };
  const bulkDelete = async (table: ComponentDefinition, query: PageQueryDefinition, rows: Record<string, unknown>[]): Promise<boolean> => {
    const tableName = table.name;
    const onStatus = (status: ActionStatus | null) => setTableStatus((previous) => ({ ...previous, [table.id]: status }));
    if (!tableName || rows.length === 0 || query.kind !== "delete" || rights.delete !== true || !runtimeQueryAllowed(query.id)) return false;
    if (readOnly) return false;
    if (standardWorkspace && table.id === workspaceList?.id) {
      const actions = idList(table.props?.rowActions).map((id) => buttonById[id])
        .filter((button) => button && buttonActionOf(button.props ?? {}, queryById, dialogIds, inputIds)?.query?.id === query.id);
      const barProps = commandsBarOf(components)?.props;
      const barMatches = barProps && textValue(barProps.deleteQuery).trim() === query.id;
      const blockedRow = rows.some((row) => {
        const scope = mergeOverlay(currentScope(), { [tableName]: { seciliSatir: row } });
        return (table[paymentTermRowActionsMenu] && query.operation === "tanim.vade.sil" && row.usageCount !== 0)
          || (barMatches && !barCommandVisible(barProps, scope)("delete"))
          || (actions.length > 0 && !actions.some((button) =>
            conditionHolds(button.props?.visibleWhen, scope, true) && !conditionHolds(button.props?.disabledWhen, scope, false)));
      });
      if (blockedRow) {
        onStatus({ tone: "warning", text: "Seçilen kayıtlardan en az biri silinemez. Seçimi değiştirin." });
        return false;
      }
    }
    // ERP işlemi önizlemede yazılmaz (tek silmeyle aynı ileti); SQL sorgusu önizlemede uyarıyla sorulur.
    if (blockedInPreview(isPreview, [query])) { onStatus({ tone: "error", text: PREVIEW_ERP_WRITE_BLOCKED }); return false; }
    if (writeLock.current) { onStatus({ tone: "warning", text: WRITE_BUSY }); return false; }
    writeLock.current = true;
    try {
      const confirmed = await confirmDialog({
        // Başlık kaç kaydın silineceğini söyler (ör. "Seçilen 3 kayıt silinsin mi?").
        title: `Seçilen ${rows.length} kayıt silinsin mi?`, message: isPreview ? PREVIEW_WRITE_WARNING : undefined,
        confirmLabel: "Sil", cancelLabel: "Vazgeç", tone: "danger",
      });
      if (!confirmed) return false;
      onStatus(null);
      let deleted = 0;
      const failures: string[] = [];
      // Sırayla: her satır kendi bindirmesiyle çözülür; bir satırın hatası diğerlerini durdurmaz.
      for (const row of rows) {
        try {
          await writeWith(query, resolveQueryParameters(query, mergeOverlay(currentScope(), { [tableName]: { seciliSatir: row } })), isPreview);
          deleted += 1;
        } catch (cause) {
          failures.push(writeErrorText("", cause));
        }
      }
      const reasons = [...new Set(failures)];
      onStatus(failures.length === 0 ? { tone: "success", text: `${deleted} kayıt silindi.` }
        : { tone: deleted > 0 ? "warning" : "error", text: `${deleted} silindi, ${failures.length} silinemedi: ${reasons.join("; ")}` });
      rerun(loadIds);
      return true;
    } finally {
      writeLock.current = false;
    }
  };

  // ---- Düzenlenebilir tablolar ve özel alan blokları ----
  const gridByName = useMemo(() => Object.fromEntries(gridComponents.map((grid) => [grid.name!, grid])), [gridComponents]);
  const dispatchGrid = (spec: GridSpec, action: GridEngineAction) => {
    setGrids((previous) => {
      const stored = resolvedGridState(spec, previous[spec.name], states);
      const next = gridEngineReducer(stored, action, { mode: spec.mode, maxRows: spec.maxRows }, spec.engine);
      return next === stored && (previous[spec.name] || spec.engine.fillQuery) ? previous : { ...previous, [spec.name]: next };
    });
  };
  /** Yinelenen dizi adımının satırları (yalnız `stage` tablosu). */
  const gridIteration = (gridName: string, list: SequenceList): { key: string; row: Record<string, unknown> }[] => {
    const grid = gridByName[gridName];
    if (!grid) return [];
    const spec = gridSpecOf(grid);
    if (spec.mode !== "stage") return [];
    return iterationRows(list, spec.columns, gridStateOf(spec, states), gridSourceRows(spec, states), spec.rowKey);
  };
  /** Gönderilen satırlar tablonun bekleyen listesinden düşer. */
  const commitGrid = (gridName: string, list: SequenceList, keys: string[]) => {
    const grid = gridByName[gridName];
    if (grid && keys.length > 0) dispatchGrid(gridSpecOf(grid), { type: "commit", list, keys });
  };
  // ---- Seçim (lookup) hücreleri ----
  // Satır kapsamlı seçenek sorgusu satırın değerleri başına bir kez çalışır; sonuç anahtar (sorgu + çözülen parametreler) ile saklanır.
  const [rowOptions, setRowOptions] = useState<Record<string, QueryState>>({});
  const rowOptionsRequested = useRef(new Set<string>());
  const rowOptionNeed = (query: PageQueryDefinition, spec: GridSpec, draft: GridDraft) => {
    const values = resolveQueryParameters(query, mergeOverlay(scope, { [spec.name]: { satir: wireRow(spec.columns, draft) } }));
    return { query, values, key: `${query.id}|${JSON.stringify(values)}`, empty: Object.values(values).every((value) => value === null) };
  };
  const rowOptionNeeds = gridComponents.flatMap((grid) => {
    const spec = gridSpecOf(grid);
    const state = gridStateOf(spec, states);
    const drafts = spec.mode === "stage" ? state.added : state.rows;
    return spec.columns.flatMap((column) => {
      const query = column.lookup && rowScopedQueries.has(column.lookup.query) ? queryById[column.lookup.query] : undefined;
      return query ? drafts.map((draft) => rowOptionNeed(query, spec, draft)).filter((need) => !need.empty) : [];
    });
  });
  const rowOptionSignature = JSON.stringify([erpOperations.operations ? 1 : 0, [...new Set(rowOptionNeeds.map((need) => need.key))]]);
  useEffect(() => {
    for (const need of rowOptionNeeds) {
      // ERP işlemi sorgusu katalog yüklenene kadar bekler; aynı anahtar bir kez istenir (hata verirse sonraki değişimde yeniden).
      if (rowOptionsRequested.current.has(need.key) || (need.query.operation !== undefined && !erpOperations.operations)) continue;
      rowOptionsRequested.current.add(need.key);
      const { key } = need;
      setRowOptions((previous) => ({ ...previous, [key]: { rows: [], rowCount: 0, columns: [], truncated: false, loading: true, error: "", ran: false } }));
      void fetchRead(need.query, need.values).then((result) => {
        if (result.error) rowOptionsRequested.current.delete(key);
        setRowOptions((previous) => ({ ...previous, [key]: result }));
      });
    }
  }, [rowOptionSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Seçim sütununun seçenek durumu: satır kapsamlı sorguda o satırın önbellek girdisi, değilse sayfa düzeyindeki sorgu durumu. */
  const pickerState = (spec: GridSpec, column: GridColumn, draft: GridDraft | undefined): QueryState | undefined => {
    const lookup = column.lookup;
    if (!lookup) return undefined;
    if (!rowScopedQueries.has(lookup.query)) return states[queryNames[lookup.query]];
    const query = queryById[lookup.query];
    if (!draft || !query) return undefined;
    const need = rowOptionNeed(query, spec, draft);
    return need.empty ? undefined : rowOptions[need.key] ?? { rows: [], rowCount: 0, columns: [], truncated: false, loading: true, error: "", ran: false };
  };
  const pickerProps = (spec: GridSpec, column: GridColumn): Record<string, unknown> => ({
    optionValueColumn: column.lookup?.valueColumn, optionLabelColumn: column.lookup?.labelColumn,
    optionDescriptionColumn: column.lookup?.descriptionColumn, staticOptions: spec.staticOptions[column.code] ?? [],
  });
  /** Seçim hücresinin görünen metni: seçimde saklanan etiket, değilse seçeneğin "etiket · açıklama"sı, değilse ham değer. */
  const pickerText = (spec: GridSpec, column: GridColumn, value: string, draft?: GridDraft): string => {
    const stored = draft?.labels?.[column.code];
    if (stored !== undefined) return stored;
    const option = lookupCandidates(pickerProps(spec, column), pickerState(spec, column, draft), "", false).find((item) => item.value === value);
    return option ? optionText(option) : value;
  };
  const pickerFor = (spec: GridSpec) => (column: GridColumn, draft: GridDraft): GridPicker => {
    const cell = `${draft.key}.${column.code}`;
    const entry = gridSearch[spec.name];
    const search = entry?.cell === cell ? entry.text : "";
    const raw = draft.cells[column.code];
    const value = typeof raw === "string" ? raw : "";
    const props = pickerProps(spec, column);
    const base = pickerState(spec, column, draft);
    // Koşul satırın kendisini de görür (`<tablo>.satir`); `satir` seçenek satırıdır.
    const shown = filterOptionRows(base, spec.optionsWhen[column.code], mergeOverlay(scope, { [spec.name]: { satir: wireRow(spec.columns, draft) } }));
    const server = !!column.lookup && bindsGridSearch(column.lookup.query, spec.name);
    const stored = draft.labels?.[column.code];
    const own = stored === undefined ? lookupCandidates(props, base, "", false).find((option) => option.value === value) : undefined;
    return {
      options: lookupOptions(props, shown, search, server), loading: Boolean(base?.loading), error: base?.error || undefined,
      selected: stored !== undefined ? { value, label: stored } : own ? { value, label: optionText(own) } : null,
      onSearch: (text) => setGridSearch((previous) => (text === "" && previous[spec.name]?.cell !== cell ? previous
        : { ...previous, [spec.name]: { cell, code: column.code, text } })),
      onChange: (next, row, label) => {
        const option = lookupCandidates(props, base, "", false).find((item) => item.value === next);
        // Seçenek seçilince `lookupFills` hücreleri aynı satıra yazılır (temizleme ve sabit seçenek doldurmaz).
        const fills = next === "" ? {} : lookupFillCells(spec.columns, spec.engine, column.code, optionRowOf(option?.row ?? row), draft);
        dispatchGrid(spec, { type: "pick", key: draft.key, code: column.code, value: next, label: option ? optionText(option) : label, fills });
      },
    };
  };
  /** Gönderilen satırlar ve taslak anahtarları (`list` kipi; atlanan satırlar hariç) — `satirlar` dizinleriyle aynı sırada. */
  const gridSentRows = (spec: GridSpec, state: GridState) => sentDrafts(spec.mode, countedGridState(spec.engine, state))
    .map((draft) => ({ key: draft.key, row: wireRow(spec.columns, draft) }));
  /**
   * Yazma sorgularının sunucu satır hataları: `{{<tablo>.satirlar}}` bağlayan liste parametresinin `<param>[i].<alan>` hataları,
   * gönderilen i. satırın (taslak anahtarı) alanla aynı kodlu (büyük/küçük harf duyarsız) sütununa yazılır (yalnız `list` kipi).
   */
  const gridServerErrors = (spec: GridSpec, state: GridState): Record<string, Record<string, string>> => {
    const result: Record<string, Record<string, string>> = {};
    if (spec.mode !== "list") return result;
    const present = new Set(state.rows.map((draft) => draft.key));
    for (const query of queryDefinitions) {
      const fieldErrors = query.kind === "read" ? undefined : states[query.name]?.fieldErrors;
      const sent = sentKeys.current[query.name]?.[spec.name];
      if (!fieldErrors || !sent) continue;
      for (const parameter of query.parameters) {
        if (bindingPath(parameter.binding) !== `${spec.name}.satirlar`) continue;
        const prefix = parameter.name.toLowerCase();
        for (const [key, message] of Object.entries(fieldErrors)) {
          const match = /^([^[\]]+)\[(\d+)\]\.(.+)$/.exec(key);
          if (!match || match[1].toLowerCase() !== prefix) continue;
          const draftKey = sent[Number(match[2])];
          const column = spec.columns.find((item) => item.code.toLowerCase() === match[3].toLowerCase());
          if (draftKey !== undefined && present.has(draftKey) && column) (result[draftKey] ??= {})[column.code] = message;
        }
      }
    }
    return result;
  };
  /** Hesaplanan hücrenin metni: önizleme sorgusunun (eskimemiş) sonucundan, satır anahtarıyla; aksi halde "—". */
  const gridCalcText = (column: GridColumn, draft: GridDraft): string => {
    const query = column.calc ? queryById[column.calc.query] : undefined;
    if (!query || !column.calc) return CALC_EMPTY;
    const op = query.operation ? erpOperations.operations?.get(query.operation) : undefined;
    const state = states[query.name];
    if (!state || (state as { eskidi?: boolean }).eskidi === true || state.loading || state.error) return CALC_EMPTY;
    return calcText(previewRows(op, state), draft.key, column.calc.field);
  };
  const gridFor = (grid: ComponentDefinition): GridView => {
    const spec = gridSpecOf(grid);
    const source = gridSourceState(spec, states);
    const state = gridStateOf(spec, states);
    const sourceRows = gridSourceRows(spec, states);
    const counted = countedGridState(spec.engine, state);
    const clientErrors = gridShown[spec.name] && !skipsValidation(grid) ? withoutLockedErrors(spec.engine, counted, validateGrid(spec.mode, spec.columns, counted, sourceRows, spec.rowKey, spec.maxRows, gridFixedValues(grid, spec, scope), spec.minRows)) : {};
    // Sunucunun satır hataları (`<liste>[i].<alan>`) hücrelerde; istemci iletisi önce gelir.
    const serverErrors = gridServerErrors(spec, state);
    const errors: Record<string, Record<string, string>> = { ...serverErrors };
    for (const [key, cells] of Object.entries(clientErrors)) errors[key] = { ...errors[key], ...cells };
    const initial = gridFillState(spec, states);
    return {
      id: spec.name, mode: spec.mode, columns: spec.columns, state, sourceRows, rowKey: spec.rowKey, errors, maxRows: spec.maxRows,
      dispatch: (action) => dispatchGrid(spec, action),
      pickerFor: pickerFor(spec), pickerLabel: (column, value, draft) => pickerText(spec, column, value, draft),
      // Yeniden yüklemede eski kaynak satırlar yerinde kalır (bekleyen satırların girişleri sökülmesin).
      loading: (!!source && source.loading && !source.ran) || !!initial?.loading, error: source?.error || initial?.error || undefined,
      matrixPreviewCount: spec.mode === "matrix" ? matrixVariantCount(state) : undefined,
      totals: spec.totals.length > 0 ? gridColumnTotals(spec.totals, gridScope(spec.mode, spec.columns, counted, sourceRows, spec.rowKey).satirlar) : {},
      calcText: (column, draft) => gridCalcText(column, draft),
      lockedFor: (draft) => lockedColumns(spec.engine, draft),
    };
  };
  /** Bloğun sunucu hataları: `degerler` bağlayan yazmaların `<param>.<KOD>` alan hataları (büyük/küçük harf duyarsız önek). */
  const blockServerErrors = (name: string): Record<string, string> => {
    const errors: Record<string, string> = {};
    for (const query of queryDefinitions) {
      const fieldErrors = query.kind === "read" ? undefined : states[query.name]?.fieldErrors;
      if (!fieldErrors) continue;
      for (const parameter of query.parameters) {
        if (bindingPath(parameter.binding) !== `${name}.degerler`) continue;
        const prefix = `${parameter.name.toLowerCase()}.`;
        for (const [key, message] of Object.entries(fieldErrors)) if (key.toLowerCase().startsWith(prefix)) errors[key.slice(prefix.length)] = message;
      }
    }
    return errors;
  };
  const blockFor = (block: ComponentDefinition): BlockView => {
    const name = block.name!;
    const data = blockData(block, states);
    // İstemci iletisi sunucu hatasından önce gelir.
    const clientErrors = blockShown[name] && !skipsValidation(block) ? validateCustomFields(data.specs, data.values) : {};
    return {
      id: name, specs: data.specs, values: data.values, errors: { ...blockServerErrors(name), ...clientErrors },
      onChange: (code, value) => setCustomTyped((previous) => ({ ...previous, [name]: { ...previous[name], [code]: value } })),
      loading: !!data.definitions && data.definitions.loading && !data.definitions.ran,
      error: data.definitions?.error || data.valuesState?.error || undefined,
    };
  };
  const componentErrorIds = [
    ...gridComponents.filter((grid) => gridShown[grid.name!] && Object.keys(gridFor(grid).errors).length > 0).map((grid) => grid.id),
    ...blockComponents.filter((block) => blockShown[block.name!] && !skipsValidation(block)
      && Object.keys(validateCustomFields(blockData(block, states).specs, blockData(block, states).values)).length > 0).map((block) => block.id),
  ];

  // ---- Önizleme sorguları (`runOn` dizisi) ----
  // İzlenen bileşenin kapsam değeri: tabloda gönderilen satırlar, girişte değeri (arama metni ve seçim etiketi tetiklemez).
  const watchedValue = (name: string): unknown => {
    const value = scope[name];
    if (!isPlainObject(value)) return value ?? null;
    if ("satirlar" in value) return value.satirlar;
    if ("value" in value) return value.value;
    return value;
  };
  const previewPlans: PreviewPlan[] = previewQueries.map((query) => {
    const op = query.operation ? erpOperations.operations?.get(query.operation) : undefined;
    const values = withRowKeys(op, query, resolveQueryParameters(query, scope), (path) => {
      const grid = gridByName[path.replace(/\.satirlar$/, "")];
      if (!grid || !path.endsWith(".satirlar")) return null;
      const spec = gridSpecOf(grid);
      return spec.mode === "list" ? gridSentRows(spec, gridStateOf(spec, states)) : null;
    });
    // Bağlı tabloda geçersiz satır varsa ya da başlangıç satırları yükleniyorsa önizleme çalışmaz (son sonuç eskimiş kalır, "—").
    const blocked = gridComponents.some((grid) => {
      if (!bindsGrid(query, grid.name!) && !query.preview!.watch.includes(grid.name!)) return false;
      const spec = gridSpecOf(grid);
      if (gridFillState(spec, states)?.loading) return true;
      const counted = countedGridState(spec.engine, gridStateOf(spec, states));
      const errors = withoutLockedErrors(spec.engine, counted, validateGrid(spec.mode, spec.columns, counted, gridSourceRows(spec, states), spec.rowKey, spec.maxRows));
      return Object.keys(errors).length > 0;
    });
    return { query, values, key: JSON.stringify([values, query.preview!.watch.map(watchedValue)]), blocked, debounceMs: query.preview!.debounceMs };
  });
  const previewSignature = JSON.stringify([erpOperations.operations ? 1 : 0, previewPlans.map((plan) => [plan.query.name, plan.key, plan.blocked])]);
  const latestPreviewPlans = useRef(previewPlans);
  latestPreviewPlans.current = previewPlans;
  useEffect(() => { if (previewQueries.length > 0) preview.sync(latestPreviewPlans.current); }, [previewSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  // Doldurma sorgusunun yeni sonucu (`ranWith`) eski düzenlemeleri atar: aynı anahtara dönülse de geri gelmezler.
  const gridFillSignature = JSON.stringify(gridComponents.flatMap((grid) => {
    const spec = gridSpecOf(grid);
    const key = gridFillKey(spec, states);
    return key === null ? [] : [[spec.name, key]];
  }));
  useEffect(() => {
    const entries = JSON.parse(gridFillSignature) as [string, string][];
    setGrids((previous) => {
      const stale = entries.filter(([name, key]) => previous[name] && previous[name].fillKey !== key).map(([name]) => name);
      return stale.length > 0 ? without(previous, stale) : previous;
    });
  }, [gridFillSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kaynak değişti (`ranWith`): bekleyen satırlar sıfırlanır; aynı kaynak yenilendiyse yalnız artık olmayan silme işaretleri düşer.
  // Yüklenmekte olan kaynak beklenir (yeniden yükleme eski satırları ve `ranWith`'i korur).
  const gridSourceSignature = JSON.stringify(gridComponents.flatMap((grid) => {
    const spec = gridSpecOf(grid);
    const source = gridSourceState(spec, states);
    if (spec.mode !== "stage" || !source || source.loading) return [];
    return [[spec.name, gridKey(spec, states), source.rows.map((row) => displayText(row[spec.rowKey]))]];
  }));
  useEffect(() => {
    const entries = JSON.parse(gridSourceSignature) as [string, string, string[]][];
    setGrids((previous) => {
      let next = previous;
      for (const [name, key, keys] of entries) {
        const stored = previous[name];
        const grid = gridByName[name];
        if (!stored || !grid) continue;
        const spec = gridSpecOf(grid);
        const reset = gridReducer(stored, stored.sourceKey === key ? { type: "reset", sourceKey: key, sourceKeys: keys } : { type: "reset", sourceKey: key },
          { mode: spec.mode, maxRows: spec.maxRows });
        if (reset === stored) continue;
        if (next === previous) next = { ...previous };
        next[name] = reset;
      }
      return next;
    });
  }, [gridSourceSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bloğun değer sorgusunun `ranWith`'i değişti: yazılan değerler atılır (ilk yanıt yalnız kaydedilir).
  const blockKeys = useRef<Record<string, string>>({});
  const blockSignature = JSON.stringify(blockComponents.flatMap((block) => {
    const valuesId = textValue(block.props?.valuesQuery).trim();
    const state = valuesId ? states[queryNames[valuesId]] : undefined;
    return state && !state.loading ? [[block.name!, JSON.stringify(state.ranWith ?? null)]] : [];
  }));
  // Düzen etkisi: sıfırlama boyamadan önce olur, kullanıcının yazmaya başladığı değer sonradan silinmez.
  useLayoutEffect(() => {
    const changed: string[] = [];
    for (const [name, key] of JSON.parse(blockSignature) as [string, string][]) {
      const previous = blockKeys.current[name];
      blockKeys.current[name] = key;
      if (previous !== undefined && previous !== key) changed.push(name);
    }
    if (changed.length === 0) return;
    setCustomTyped((previous) => without(previous, changed));
    setBlockShown((previous) => without(previous, changed));
  }, [blockSignature]);

  // formCard `recordKey`: çözülen anahtar ilk çizimden sonra değişirse kartın girişleri sıfırlanır (dokunma, ileti, arama durumu).
  const previousCardKeys = useRef<Record<string, string>>({});
  const cardKeySignature = JSON.stringify(formCards.filter((card) => textValue(card.props?.recordKey).trim() !== "")
    .map((card) => [card.id, interpolate(textValue(card.props?.recordKey), scope)]));
  useLayoutEffect(() => {
    const reset: string[] = [];
    for (const [id, key] of JSON.parse(cardKeySignature) as [string, string][]) {
      const previous = previousCardKeys.current[id];
      previousCardKeys.current[id] = key;
      if (previous !== undefined && previous !== key) reset.push(...idList(flatById[id]?.props?.inputs));
    }
    if (reset.length === 0) return;
    setTouched((previous) => without(previous, reset));
    setValidationErrors((previous) => without(previous, reset));
    setLookupState((previous) => without(previous, reset));
  }, [cardKeySignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const openTables = useMemo(() => {
    const tables = new Set<string>();
    const plan = bar ? barCommandPlan(bar.props, !!formDialogId) : null;
    const openId = plan?.open.mode === "button" ? plan.open.button ?? "" : "";
    const button = openId ? buttonById[openId] : undefined;
    for (const match of JSON.stringify(button?.props ?? {}).matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\.seciliSatir\b/g)) tables.add(match[1]);
    // Düz Aç (`openAction: page`): seçili satırı kullanılan liste.
    const openTableName = plan?.open.mode === "page" && plan.open.table ? tableById[plan.open.table]?.name : undefined;
    if (openTableName) tables.add(openTableName);
    if (formDialogId && plan?.open.mode === "dialog") recordTableSets.all.forEach((name) => tables.add(name));
    return tables;
  }, [bar, buttonById, formDialogId, recordTableSets, tableById]);
  const pendingOpen = useRef(false);
  const [openSignal, setOpenSignal] = useState(0);
  const openRow = (tableName: string, row: Record<string, unknown>) => {
    if ((selections[tableName] ?? null) !== row) select(tableName, row, { user: true });
    pendingOpen.current = true;
    setOpenSignal((value) => value + 1);
  };
  // Seçim çizildikten sonra (Aç komutu yeni seçimle kaydedildi) çalışır.
  useEffect(() => {
    if (!pendingOpen.current) return;
    pendingOpen.current = false;
    void openCommand.current?.();
  }, [openSignal]);
  // dataTable `openParam`: sayfa parametresiyle gelen kaydın satır açma düğmesi, liste sorgusu yanıt verdikten sonra bir kez
  // çalışır. Sekmeye aynı parametrelerle yeniden gelinirse (gövde yeniden kurulmaz) gezinme olayı kaydı yeniden açar.
  const paramOpens = useMemo(() => isV2
    ? openParamTargets(flat, pageParams).filter(({ table }) => !table[salesOrderFullPageList] || pageParams[salesOrderLegacyDeliveryParam] !== "1")
    : [], [isV2, flat, pageParams]);
  const [paramOpenRound, setParamOpenRound] = useState(() => (paramOpens.length > 0 ? 1 : 0));
  const paramOpenDone = useRef(0);
  useEffect(() => {
    if (paramOpenRound === 0 || paramOpenDone.current === paramOpenRound) return;
    const stateOf = (table: ComponentDefinition) => typeof table.props?.query === "string" ? states[queryNames[table.props.query]] : undefined;
    if (paramOpens.some(({ table }) => stateOf(table)?.loading)) return;
    paramOpenDone.current = paramOpenRound;
    for (const { table, button, value } of paramOpens) {
      if (buttonById[button]) runRowAction(table, buttonById[button], openParamRow(stateOf(table)?.rows, value), null);
    }
  });
  useEffect(() => {
    if (paramOpens.length === 0) return;
    const onOpen = (event: Event) => {
      const request = (event as CustomEvent<WorkspaceOpenRequest>).detail;
      if (request?.page === tabKey && !request.legacy && !request.keepParams && request.params && sameOpenRequest(request.params, pageParams)) setParamOpenRound((round) => round + 1);
    };
    window.addEventListener(OPEN_PAGE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PAGE_EVENT, onOpen);
  }, [paramOpens, tabKey, pageParams]);
  /** Kayıt kartlarının girişleri kaynak değerlerine döner (İşlem Çubuğu Yeni düğmesi ve `afterSaveButton`). */
  const clearRecordInputs = () => {
    const owned = formCards.filter((card) => textValue(card.props?.recordKey).trim() !== "").flatMap((card) => idList(card.props?.inputs));
    if (owned.length === 0) return;
    setTouched((previous) => without(previous, owned));
    setValidationErrors((previous) => without(previous, owned));
    setLookupState((previous) => without(previous, owned));
  };
  // Başka bir sayfanın `afterSaveButton` gezinmesi bu sekmeyi hedefliyorsa açılış sorguları yenilenir (ör. kayıttan sonra liste).
  const rerunRef = useRef(rerun);
  rerunRef.current = rerun;
  const loadIdsRef = useRef(loadIds);
  loadIdsRef.current = loadIds;
  useEffect(() => {
    if (!tabKey) return;
    const onOpen = (event: Event) => {
      const request = (event as CustomEvent<WorkspaceOpenRequest>).detail;
      if (request?.refresh && request.page === tabKey && request.from !== tabKey) rerunRef.current(loadIdsRef.current);
    };
    window.addEventListener(OPEN_PAGE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PAGE_EVENT, onOpen);
  }, [tabKey]);

  const pageTitleComponent = isV2 ? flat.find((component) => component.type === "heading" && component.props?.pageTitle === true
    && conditionHolds(component.props?.visibleWhen, scope, true)) : undefined;
  const pageTitleTemplate = pageTitleComponent ? textValue(pageTitleComponent.props?.title) || textValue(pageTitleComponent.props?.text) : "";
  // Sayfa başlığı yoksa Kayıt kartının özet başlığı (ör. "{{kart.rows[0].name}}") açık kaydı adlandırır; yeni kayıtta bağlama
  // boştur, sekme sabit adında ("Yeni stok kartı") kalır.
  const summaryTitleComponent = isV2 && pageTemplate?.name === "record" && !pageTitleComponent
    ? flat.find((component) => component.type === "recordHeader" && component.props?.slot === "summary") : undefined;
  const summaryTitleTemplate = summaryTitleComponent ? textValue(summaryTitleComponent.props?.title) : "";
  const summaryTitleText = summaryTitleTemplate.includes("{{") ? interpolate(summaryTitleTemplate, scope).trim() : "";
  const pageTitle = pageTitleComponent ? interpolate(pageTitleTemplate, scope).trim() || null : summaryTitleText || null;
  // Bağlamalı başlık (ör. "{{kart.rows[0].name}}") açık kaydı adlandırır; sabit başlık ("Yeni cari kart") sayfanın kendi adıdır.
  const recordTitle = pageTitle !== null && (pageTitleTemplate || summaryTitleTemplate).includes("{{");
  const onTitleRef = useRef(onTitle);
  onTitleRef.current = onTitle;
  useEffect(() => { onTitleRef.current?.(pageTitle, recordTitle); }, [pageTitle, recordTitle]);
  useEffect(() => () => onTitleRef.current?.(null, false), []);

  // Kalıp yerleri yalnız üst düzeyde çizilen bileşenlerle kurulur: sekmenin, pencerenin, satır işlemlerinin ve kayıt özetinin
  // sahiplendiği bileşenler (eski gövdedeki gibi) yalnız sahiplerinin içinde çizilir.
  const templateComponents = isV2 && pageTemplate?.name === "list"
    ? components.filter((component) => !tabOwned.has(component.id) && !dialogOwned.has(component.id) && !rowOwned.has(component.id) && !headerOwned.has(component.id))
    : [];
  const listLayout = isV2 && pageTemplate?.name === "list" && hasListSlot(templateComponents) ? layoutListTemplate(templateComponents) : null;
  // Kayıt kartının bölüm, tablo ve notları sekmeye aittir (Liste'nin tersine): formCard girdileri, pencere, satır eylemi ve
  // özet düğmeleri dışındaki bütün üst düzey bileşenler yerleşime girer; sekmeye ait olanlar sekme listesinden yerleşir.
  // Özeti ya da sekmesi olmayan kayıt kartı (sunucu bunu reddeder) eski biçimde çizilir.
  const recordLayout = isV2 && pageTemplate?.name === "record" && hasRecordSlot(components)
    ? layoutRecordTemplate(components.filter((component) => !ownedInputs.has(component.id) && !dialogOwned.has(component.id) && !rowOwned.has(component.id) && !headerOwned.has(component.id)))
    : null;

  const recordParam = recordLayout ? recordKeyParam(components, queryDefinitions) : null;
  // Serbest gövde: bölümler sırayla (ya da sekmelerinde), üyeler bölümün `members`'ından; bölümü olmayan sayfa eski biçimde çizilir.
  const freeLayout = isV2 && pageTemplate?.name === "free" && hasFreeSlot(components)
    ? layoutFreeTemplate(components.filter((component) => !ownedInputs.has(component.id) && !dialogOwned.has(component.id) && !rowOwned.has(component.id) && !headerOwned.has(component.id)))
    : null;
  // Kalıplı sayfada pencere içeriği (`dialog` yeri) ve grup çocukları (pencerede ya da Liste detayında) genişlik taşımaz.
  const unplaced = listLayout || recordLayout || freeLayout ? new Set(components.flatMap((component) => {
    const slot = component.props?.slot;
    const children = slot === "dialog" || slot === "detail" ? (component.children ?? []).map((child) => child.id) : [];
    return slot === "dialog" ? [component.id, ...children] : children;
  })) : undefined;
  const freeMembers = freeLayout ? new Map(freeLayout.blocks.map((entry) => [entry.block.id, entry.members])) : null;
  const depreciationRunWorkspace = !!freeLayout?.tabsComponent && !previewId && !onCanvas
    && page.source === "standard" && page.code === "@fixed-asset-depreciation-run"
    && queryById.onizleme?.operation === "duranVarlik.amortisman.topluOnizleme";
  const workplaceCalendarStandard = !previewId && !onCanvas && page.source === "standard"
    && page.code === "@hr-workplace-calendar";
  const workplaceTableByBlock: Readonly<Record<string, string>> = {
    calendarBlock: "calendarList", assignmentBlock: "assignmentList", overrideBlock: "overrideList",
  };
  const freeBlocks: PageRuntime["free"] = freeMembers ? {
    blockIds: new Set(freeMembers.keys()),
    block: (component, title, renderMember) => depreciationRunWorkspace && ["kaydedilecekBlok", "atlananBlok", "kayitliBlok", "gecmisBlok"].includes(component.id)
      ? <div className="depreciation-run-grid" key={component.id}>{(freeMembers.get(component.id) ?? []).map((member) =>
        renderMember(member.id === "kaydedilecekTablo" ? { ...member, props: { ...member.props, emptyText: "Kaydedilecek amortisman satırı bulunmuyor." } } : member))}</div>
      : <FreeSection block={component} title={title} members={freeMembers.get(component.id) ?? []} render={renderMember}
        flushTableId={workplaceCalendarStandard && Object.hasOwn(workplaceTableByBlock, component.id) ? workplaceTableByBlock[component.id] : undefined}
        tabOwnsTitle={workplaceCalendarStandard
          && freeLayout?.tabs?.some((tab) => tab.label.trim() === title.trim() && tab.blocks.some(({ block }) => block.id === component.id))}
        summaryMetricIds={workplaceCalendarStandard && component.id === "calendarBlock"
          ? ["activeMetric", "pendingMetric", "missingMetric"] : undefined} />,
  } : undefined;
  const isNewRecord = !recordParam || (pageParams[recordParam] ?? "").trim() === "";
  const stockChart = stockEditorStandard ? erpOperations.operations?.get(STOCK_LEDGER_CHART) : undefined;
  const recordBlocks = recordLayout ? recordBlockRuntime(recordLayout, isNewRecord, queryDefinitions, (id) => states[queryNames[id]], page.name) : undefined;
  const runtime: PageRuntime | undefined = isV2 ? {
    purchaseRequestTab, purchaseForm,
    workplaceGrids: workplaceCalendarStandard && freeLayout && rights.view ? {
      refresh: (query) => { if (queryById[query]?.kind === "read" && runtimeQueryAllowed(query)) void runRead(query); },
    } : undefined,
    customerCodeSeries: hasCustomerCodeSeries ? { pending: customerCodePending, error: customerCodeError, suggest: suggestCustomerCode } : undefined,
    commerceDetailDialog: !previewId && !onCanvas && page.source === "standard" ? commerceDetailDialogs[page.code] : undefined,
    salesInvoiceStandard: !previewId && page.source === "standard" && page.code === "@sales-invoices",
    attendanceStandard,
    refreshCashStatement: !previewId && !onCanvas && (systemScreenKey === "finance-accounts" || page.code === "@finance-accounts")
      && rights.view && queryById.ekstre?.kind === "read" && queryById.ekstre.operation === "finans.hesap.ekstre"
      && runtimeQueryAllowed("ekstre") ? () => { void runRead("ekstre"); } : undefined,
    refreshStockCardGrid: stockCardEditorHeader && rights.view
      ? (id) => { if (queryDefinitions.some((query) => query.id === id && query.kind === "read")) void runRead(id); } : undefined,
    refreshCustomerAddresses: customerCardStandard && !isNewRecord && rights.view && runtimeQueryAllowed("adresler")
      && queryById.adresler?.kind === "read" && queryById.adresler.operation === "cari.adresleri"
      ? () => { void runRead("adresler"); } : undefined,
    stockCardSelectStandard: stockCardEditorHeader,
    customerCardStandard,
    customerBank: bankCustomerId ? { access: customerBankAccounts, onAfterWrite: async () => { await runRead("kart"); } } : undefined,
    customerCardSummary: recordLayout?.summary?.id === "kartOzeti" && (customerCardStandard || (!previewId && !onCanvas
      && systemScreenKey === "customer-create" && page.source === "override")),
    inventoryCategoryView: !previewId && !onCanvas && page.source === "standard" && page.code === "@inventory-categories" && queryById.ustKategoriKaydet?.operation === "stok.kategori.ustDegistir"
      ? { tree: categoryTree, change: setCategoryTree, state: categoryTreeState } : undefined,
    requestCreateStandard: !previewId && page.source === "standard",
    stockEditorStandard,
    stockLedgerChart: stockEditorStandard ? {
      editable: rights.view === true && (isNewRecord ? rights.insert === true : rights.update === true),
      load: stockChart?.kind === "read" && stockChart.method === "GET" && stockChart.allowed === true
        ? () => callOperation(stockChart, {}) : undefined,
    } : undefined,
    stockCardEditorHeader,
    stockCardOrigin: stockOrigin,
    stockCategoryInIdentity: stockCardEditorHeader
      && Boolean(recordLayout?.head.some((component) => component.id === "kimlikKarti" && idList(component.props?.inputs).includes("kategori"))),
    standardFormFields: !previewId && !onCanvas && page.source === "standard",
    standardListDialogs: !previewId && !onCanvas && page.source === "standard" && !!listLayout,
    standardMeasureUnits: !previewId && !onCanvas && page.source === "standard" && page.code === "@inventory-units",
    inlineMeasureUnits: measureUnitWriteQuery(null) || measureUnitWriteQuery({}) ? {
      fields: measureUnitInlineFields,
      canInsert: !!measureUnitWriteQuery(null),
      insertCommand: measureUnitInsert,
      canUpdate: !!measureUnitWriteQuery({}),
      onDirty: (dirty) => { inlineDefinitionDirty.current = dirty; onInlineGridDirty?.(dirty); },
      save: saveInlineMeasureUnit,
    } : undefined,
    unplaced,
    record: recordBlocks,
    allowRecordGridFrame: !previewId && !onCanvas,
    recordReadRefresh: !previewId && !onCanvas && page.source === "standard" && rights.view
      ? (id) => queryById[id]?.kind === "read" && runtimeQueryAllowed(id) ? () => { void runRead(id); } : undefined
      : undefined,
    quoteWaitingFilterActive: supportsQuoteWaitingFilter(erpOperations.operations?.get(quoteWaitingOperation)),
    standardPersonnelRowMenu: !previewId && !onCanvas && page.source === "standard" && page.code === "@hr-employees",
    standardManufacturingOrderRowMenu: !previewId && !onCanvas && page.source === "standard" && page.code === "@manufacturing-orders",
    recordGridFrame: !previewId && !onCanvas && !!recordBlocks,
    free: freeBlocks,
    scope, setActiveTabLabel, states, queryNames, inputValues, setInput, changeInput, inputOptions, lookupFor, tablePaging,
    validationErrors, validateFor, errorJump,
    skipsValidation: (inputId) => !!inputById[inputId] && skipsValidation(inputById[inputId]),
    // Kullanıcının hiç değiştirmediği giriş bulanıklaşınca doğrulanmaz (ör. pencere açılışında odaklanan boş zorunlu alandan
    // sekmeye geçmek): ileti ve sekme işareti ancak değişiklikten ya da eylem denemesinden (validateFor) sonra görünür.
    blurInput: (componentId) => { if (componentId in touchedRef.current) storeMessage(componentId, inputMessage(componentId, inputValues[componentId])); },
    tabOwned, topLevelById, ancestorsOf,
    workspaceBulkSelection,
    setWorkspaceBulkSelection: (next) => updateWorkspaceBulkSelection((previous) =>
      previous && next && previous.rows.length === next.rows.length && previous.rows.every((row, index) => row === next.rows[index])
        ? previous : next),
    selections, select, selectMany: (tableName, rows) => setMultiSelections((current) => current[tableName]?.length === rows.length && current[tableName]?.every((row, index) => {
      const next = rows[index];
      const keys = Object.keys(row);
      return keys.length === Object.keys(next).length && keys.every((key) => Object.is(row[key], next[key]));
    }) ? current : { ...current, [tableName]: rows }),
    queryById, inputErrors, ownedInputs, inputById, tableById, rights, isPreview,
    registerVisibleGridColumns: (tableId, read) => {
      const registry = visibleGridColumns.current;
      registry.set(tableId, read);
      return () => { if (registry.get(tableId) === read) registry.delete(tableId); };
    },
    visibleGridColumns: (tableId) => visibleGridColumns.current.get(tableId)?.(),
    rerun: (ids) => {
      if (bankCustomerId && ids.includes("kart")) customerBankAccounts.reload();
      return rerun(ids);
    },
    writeFor, events, codeHost,
    movedButtons, writeLock, actionStatus,
    currentScope, writeWith, runSequence: (source) => sequenceRef.current(source), gridIteration, commitGrid,
    dialogs, openDialog, closeDialog, saveDialog, dialogStatus, dialogBusy, dialogOpener: (id) => dialogOpeners.current[id] ?? null,
    dialogOwned, rowOwned, headerOwned, buttonById, applyAssignments,
    buttonAction: (button) => {
      const action = buttonActionOf(button.props ?? {}, queryById, dialogIds, inputIds);
      if (action?.type !== "openDialog") return action;
      // Boş açılan ve kaydeden pencere yalnız yeni veri girmek içindir: görüntüleme kipinde yazan düğme sayılır.
      const dialog = dialogById[String(button.props?.dialogId)]?.props;
      return dialog?.resetOnOpen === true && (dialog.saveQuery || dialog.saveSequence) ? { ...action, creates: true } : action;
    },
    runRowAction, bulkDelete, tableStatus, tabKey,
    gridFor, blockFor, cardChanges, componentErrorIds, requestCloseDialog, isDirty, startNew,
    paymentTermEditAllowed: erpOperations.operations?.get("tanim.vade.guncelle")?.allowed === true,
    queryAllowed: runtimeQueryAllowed,
    hrLeaveEmployeeFilter,
    operationAllowed: (operation) => erpOperations.operations?.get(operation)?.allowed === true,
    formDialog: formDialogId ? {
      id: formDialogId, hasRecord: formDialogHasRecord, recordLoading: formDialogRecordLoading, recordFailed: formDialogRecordFailed,
      open: (opener) => openDialog(formDialogId, opener),
      startNew: startNewInDialog,
    } : null,
    newCommand, openCommand, clearRecordInputs, openTables, openRow, readOnly, standardListWorkspace: standardWorkspace, workspaceListId: workspaceList?.id, workspaceDetailActionIds,
    openWorkspaceRecordFacts: factsAvailable && workspaceList?.name && rights.view === true
      ? (row, opener) => userSelect(workspaceList.name!, row, () => setFactsSelection({ row, opener })) : undefined,
    depreciationRunPreview: !!freeLayout && !previewId && !onCanvas && tabKey === "fixed-asset-depreciation-run",
    depreciationRunWorkspace,
    dockGridExcel,
    filterBarFor: (filterBar) => {
      const model = filterBarModel(filterBar, states);
      if (!model) return null;
      const stockPickerQuery = filterBar[movementStockFilter] ? queryById.stokBakiyeleri : undefined;
      const selectedStock = model.values.values.stockItemId;
      const selectedMovementStock = stockPickerQuery && typeof selectedStock === "string"
        ? states[queryNames.stokOzeti]?.rows.map(movementStockOption).find((option) => option?.id === selectedStock) : undefined;
      const displayedFilters = selectedMovementStock ? model.filters.map((filter) =>
        filter.key === "stockItemId" && !filter.choices.some((choice) => choice.value === selectedMovementStock.id)
          ? { ...filter, choices: [...filter.choices, { value: selectedMovementStock.id, label: selectedMovementStock.label }] }
          : filter) : model.filters;
      const update = (change: (current: FilterBarValues) => FilterBarValues) =>
        setFilterValues((previous) => ({ ...previous, [filterBar.id]: change(previous[filterBar.id] ?? EMPTY_FILTER_VALUES) }));
      return {
        search: model.search ? { placeholder: textValue(filterBar.props?.searchPlaceholder) || "Ara", hint: model.hint } : null,
        values: model.values, filters: displayedFilters, searchInputId: `page-input-${filterBar.id}`,
        renderField: filterBar[receiptListFilter] === true ? (field, id, value, change) => {
          const bounds = model.values.values;
          if (field.key === "supplierId") return <ReceiptSupplierFilter id={id} label={field.label} token={token} value={value} change={change} />;
          if (field.key === "dateFrom" || field.key === "dateTo") return <ReceiptDateFilter id={id} label={field.label} value={value} change={change}
            min={field.key === "dateTo" && typeof bounds.dateFrom === "string" ? bounds.dateFrom : undefined}
            max={field.key === "dateFrom" && typeof bounds.dateTo === "string" ? bounds.dateTo : undefined} />;
          return undefined;
        } : filterBar[quoteWaitingControl] === true ? (field, id, value, change) => field.key === quoteWaitingParameter
          ? <QuoteWaitingSelect id={id} label={field.label} value={value} change={change} /> : undefined
          : assignmentStandards && filterBar.id === "suzgec" ? (field, id, value, change) =>
          ["status", "department", "category", "employmentStatus", "employeeId", "assignedFrom", "assignedTo"].includes(field.key)
            ? <AssignmentField field={field.key} id={id} label={field.label} token={token} value={value} onChange={change} options={assignmentFilterOptions} />
            : undefined
          : page.source === "standard" && page.code === "@foreign-trade" && !previewId && filterBar.id === "suzgec"
          ? (field, id, value, change) => field.key === "counterpartyId"
            ? <ForeignTradeCounterpartyFilter id={id} label={field.label} token={token} value={value} onChange={change} />
            : undefined
          : filterBar[salesRequestCustomerFilter] === true ? (field, id, value, change) => field.key === "customerId"
          ? <SalesRequestCustomerFilterField id={id} label={field.label} token={token} customerId={value} onChange={change} />
          : undefined : stockPickerQuery ? (field, id, value, change) => field.key === "stockItemId"
          ? <StockMovementStockFilter id={id} label={field.label} value={value}
            selectedLabel={field.choices.find((choice) => choice.value === value)?.label}
            disabled={rights.view !== true || !runtimeQueryAllowed(stockPickerQuery.id)}
            load={(parameters) => fetchRead(stockPickerQuery, parameters)} onChange={change} />
          : undefined : undefined,
        onSearch: (text) => update((current) => ({ ...current, search: text })),
        // İlk seçenek varsayılanlı süzgeçte "Tümü" boş metin olarak tutulur: varsayılan (yeniden açılışta da) onu ezmez.
        onChange: (key, value) => update((current) => {
          const values = { ...current.values };
          if (value !== undefined) values[key] = value;
          else if (model.filters.some((filter) => filter.key === key && filter.defaultFirst)) values[key] = "";
          else delete values[key];
          return { ...current, values };
        }),
        onClearAll: () => update(() => ({ search: "", values: Object.fromEntries(model.filters.filter((filter) => filter.defaultFirst).map((filter) => [filter.key, ""])) })),
      };
    },
    filterBarTarget: (target) => {
      const at = target.indexOf(".");
      const filterBar = at > 0 ? filterBars.find((item) => item.id === target.slice(0, at)) : undefined;
      if (!filterBar) return null;
      const key = target.slice(at + 1);
      const spec = parseFilterEntries(filterBar.props?.filters).find((item) => item.key === key);
      if (!spec) return null;
      const current = filterValues[filterBar.id]?.values[key];
      return {
        value: typeof current === "string" ? current : current === true ? "true" : "",
        // Süzgeç alanının kendi değişikliği gibi: ilk seçenek varsayılanlı süzgeçte temizlemek "Tümü"dür (boş metin).
        set: (value) => setFilterValues((previous) => {
          const bar = previous[filterBar.id] ?? EMPTY_FILTER_VALUES;
          const values = { ...bar.values };
          if (value !== undefined) values[key] = spec.kind === "toggle" ? value === "true" : value;
          else if (spec.defaultFirst) values[key] = "";
          else delete values[key];
          return { ...previous, [filterBar.id]: { ...bar, values } };
        }),
      };
    },
    visibleRows: (table, state) => {
      const bars = filterBars.filter((filterBar) => filterBar.props?.table === table.id);
      if (bars.length === 0) return state;
      // Aynı satırlar ve aynı süzgeç değerleri için aynı sonuç döner (ızgara her çizimde yeni dizi görmesin).
      const key = JSON.stringify(bars.map((filterBar) => filterValues[filterBar.id] ?? null));
      const cached = visibleCache.current.get(table.id);
      if (cached && cached.state === state && cached.key === key) return cached.result;
      let rows = state.rows;
      for (const filterBar of bars) {
        const model = filterBarModel(filterBar, states);
        if (model) rows = applyClientFilters(rows, model.filters, model.values, model.search ? { columns: model.searchColumns, server: !!model.searchParam } : null, model.labels);
      }
      // Sunucu sayfalı listede toplam kayıt sunucunundur; süzgeç yalnız görünen sayfaya uygulanır.
      const result = rows === state.rows ? state : { ...state, rows, rowCount: table.props?.paging === "server" ? state.rowCount : rows.length };
      visibleCache.current.set(table.id, { state, key, result });
      return result;
    },
  } : undefined;

  // İşlem çubuklu sayfa eski liste ekranlarının başlık satırını kullanır: başlık (ve isteğe bağlı kayıt sayısı) işlem çubuğunun
  // üstünde, çubuk başlığın hemen altındaki yuvaya (ActionBarSlot) taşınır; açıklama başlığın ipucudur (eski ekranda satır yok).
  // `barLook` `title=false`: başlık satırı (ve onun çubuk yuvası, "Eski ekranda aç" bağlantısı) çizilmez; çubuk kabuğun kendi
  // yerinde (sayfanın üstünde) kalır, iz (breadcrumb) kabuğun satırında bir kez görünür.
  // Kayıt sayısı aktarım tablosunu izler: tablo (ya da bir sahibi) `visibleWhen` ile gizliyken eski sorgunun sayısı gösterilmez.
  const countTable = bar && typeof bar.props.exportTable === "string" ? bar.props.exportTable.trim() : "";
  const countTableHidden = !!runtime && countTable !== "" && !ancestorsOf(countTable).every((id) => { const item = flatById[id]; return !item || componentVisible(item, runtime); });
  const titleCount = bar && !countTableHidden ? pageTitleCount(bar.props.titleCount, scope) : null;
  const showTitle = !!bar && parseBarLook(bar.props.barLook)?.title !== false;
  /**
   * Kalıp kabuğunun işlem düğmeleri. Sayfa düğmesi gibi: görünmeyen ve hakkı olmayan eylem gizlenir (eylemsiz düğme pasif
   * kalır); silme sorgulu düğme `danger`. Ana düğme bu süzmeden sonra seçilir: `primary`'ye uyan ilk silme olmayan düğme,
   * yoksa kalan ilk silme olmayan düğme. `gate` (yalnız kayıt kartı) düğmenin istediği hakları ve pasiflik nedenini verir.
   */
  const shellActionsFor = (buttons: ComponentDefinition[], runtime: PageRuntime, primary?: (button: ComponentDefinition) => boolean,
    onDoneFor?: (button: ComponentDefinition, kind: ShellAction["kind"]) => (() => void) | undefined,
    gate?: (button: ComponentDefinition, action: ButtonAction) => { rights: string[]; blockedReason: string | null } | null,
    plain?: (button: ComponentDefinition) => boolean): ShellAction[] => {
    const gateOf = (button: ComponentDefinition) => { const action = runtime.buttonAction(button); return action && gate ? gate(button, action) : null; };
    const shownActions = buttons.filter((button) => {
      if (!componentVisible(button, runtime)) return false;
      const action = runtime.buttonAction(button);
      const gated = gateOf(button);
      return !action || actionAllowed(gated ? { ...action, rights: gated.rights } : action, runtime.rights);
    });
    const isDelete = (button: ComponentDefinition) => runtime.buttonAction(button)?.query?.kind === "delete";
    const primaryId = (primary ? shownActions.find((button) => !isDelete(button) && primary(button)) : undefined)?.id
      ?? shownActions.find((button) => !isDelete(button))?.id;
    return shownActions.map((button): ShellAction => {
      // `plain`: sayfada çizilse de başkasının (komut çubuğunun) düğmesi; silme sorgulu olsa da kartın Sil'i gibi kırmızı çizilmez.
      const kind: ShellAction["kind"] = plain?.(button) ? "normal" : isDelete(button) ? "danger" : button.id === primaryId ? "primary" : "normal";
      const action = runtime.buttonAction(button);
      const props = bindProps(button.props ?? {}, runtime.scope);
      const text = textValue(props.text ?? props.label) || textValue(props.title);
      const workflowId = action?.type === "workflow" ? textValue(props.workflowId).trim() : "";
      const blocked = operationBlocked(action, runtime);
      const gateReason = gateOf(button)?.blockedReason ?? null;
      const conditionDisabled = componentDisabled(button, runtime);
      const disabled = !action || blocked || !!gateReason || conditionDisabled || actionBusy;
      const reason = blocked ? NO_OPERATION_RIGHT : gateReason ?? (conditionDisabled ? disabledReasonOf(button, props, runtime) : "");
      const categoryAdd = fixedAssetCategoryWorkspace && button.id === "yeni" && props.slot === "actions"
        && props.actionType === "openDialog" && props.dialogId === "yeniDialog";
      const Icon = BUTTON_ICONS[textValue(props.icon)] ?? (categoryAdd && !props.icon ? Plus : undefined);
      return {
        id: button.id, label: text || (workflowId ? "İş akışını başlat" : "Eylem"),
        kind,
        icon: Icon && createElement(Icon, { size: 14, "aria-hidden": true }),
        disabled, disabledReason: reason || undefined, anchor: <AnchorMark id={button.id} />,
        run: (opener) => {
          if (disabled || !action) return;
          const hooks = { setFeedback: setActionStatus, setBusy: setActionBusy, inFlight: shellInFlight };
          // İş akışı düğmesi eski sayfadaki TenantWorkflowAction ile aynı başlatma yolunu kullanır.
          if (workflowId) { void runWorkflowStart({ token, workflowId, title: text || "İş akışını başlat", pageCode: page.code, componentId: button.id }, hooks); return; }
          // Kaydet ve Sil'in sonrası tıklama anında kurulur: anahtar girdinin o anki değeri okunur.
          void runButtonClick(button, props, runtime, action, opener ?? contentRef.current ?? document.body, hooks, onDoneFor?.(button, kind));
        },
      };
    });
  };
  // Görüntüleme kipi şeridi: kayıt salt okunur; Düzenle aynı kaydı (mode parametresi olmadan) düzenleme kipinde yeniden açar.
  const movementCustomerId = customerOverview && states.kart?.rows[0]?.id === pageParams.customerId ? pageParams.customerId : null;
  const viewTradeEditable = page.source !== "standard" || page.code !== "@foreign-trade-case"
    || (runtime?.operationAllowed("disTicaret.dosya.guncelle") === true && ["Draft", "Booked"].includes(String(states.kart?.rows[0]?.status)));
  const enterRecordEdit = tabKey && runtime?.rights.update === true && viewTradeEditable
    ? () => setPageParams(tabKey, Object.fromEntries(Object.entries(pageParams).filter(([key]) => key !== VIEW_MODE_PARAM))) : undefined;
  const customerOverviewEdit: ShellAction | undefined = customerOverview && enterRecordEdit
    ? { id: "customer-overview-edit", label: "Düzenle", kind: "primary", run: enterRecordEdit } : undefined;
  const collectionParty = customerCardStandard && rights.view ? states.kart?.rows[0] : undefined;
  const collectionCustomerId = collectionParty?.id === pageParams.customerId && isCashParty(collectionParty?.type)
    ? activePartyId(collectionParty) : "";
  const customerCollect: ShellAction | undefined = collectionCustomerId
    ? { id: "customer-standalone-collection", label: "Serbest Tahsilat", icon: <Wallet size={15} aria-hidden="true" />,
      kind: "normal", run: () => openStandaloneCustomerCollection(collectionCustomerId, tabKey) } : undefined;
  const paymentSupplierId = collectionParty?.id === pageParams.customerId && isCashParty(collectionParty?.type)
    ? activePartyId(collectionParty) : "";
  const supplierPay: ShellAction | undefined = paymentSupplierId
    ? { id: "supplier-standalone-payment", label: "Serbest Ödeme", icon: <Wallet size={15} aria-hidden="true" />,
      kind: "normal", run: () => openStandaloneSupplierPayment(paymentSupplierId, tabKey) } : undefined;
  const partyCashActions = [customerCollect, supplierPay].filter((action): action is ShellAction => !!action);
  const viewModeStrip = readOnly && <div className="tenant-page-view-mode" role="status">
    <Eye size={15} aria-hidden="true" /><span>Görüntüleme kipi: kayıt salt okunur.</span>
    {!customerOverview && enterRecordEdit && <button type="button" className="tenant-page-button" onClick={enterRecordEdit}>Düzenle</button>}
  </div>;
  /**
   * Kayıt kartında Kaydet (ana kayıt dizisi düğmesi) ve Sil (silme sorgulu düğme) tam başarılı olunca: var olan kayıt zaten
   * yeniden yüklendi; yazılan anahtarla yeni kayıt o anahtarla yeniden açılır (ikinci Kaydet günceller); sistem anahtarlı yeni
   * kayıttan ve silmeden sonra açan sekmeye dönülür (parametreleri korunur, açılış sorguları yenilenir), açan yoksa form
   * temizlenir ya da sekme kapanır. Önizlemede ve sekmesiz çizimde hiçbir şey yapılmaz.
   */
  const backToOpener = (tab: string, opener: string, notice?: string) => {
    requestClosePage(tab);
    openWorkspacePage({ page: opener, params: {}, replace: false, from: tab, refresh: true, keepParams: true, ...(notice ? { notice } : {}) });
  };
  /** Kayıt kartında başarılı Sil'den sonrası (silme düğmesinden ya da komut çubuğunun Sil'inden). */
  const recordDeleteDone = (): (() => void) | undefined => {
    if (!tabKey || isPreview) return undefined;
    return () => {
      const next = afterRecordDelete(openerOf(tabKey));
      if (next.kind === "backToOpener") backToOpener(tabKey, next.opener, RECORD_DELETED_NOTICE);
      else requestClosePage(tabKey);
    };
  };
  /**
   * Kayıt kartında başarılı Kaydet'ten sonrası (kayıt dizisi düğmesinden ya da komut çubuğunun Kaydet'inden). Yazılan anahtar
   * bu çizimdeki değerdir: komutun çalıştığı (tıklama ya da kısayol) andaki çizimin kapanışı kullanılır, kayıttan sonraki yeniden
   * yükleme onu değiştirmez.
   */
  const recordSaveDone = (runtime: PageRuntime): (() => void) | undefined => {
    if (!tabKey || isPreview) return undefined;
    const keyInput = recordKeyInput(components, inputById);
    const raw = keyInput && keyInput.props?.readOnly !== true ? runtime.inputValues[keyInput.id] : undefined;
    const typedKey = typeof raw === "string" || typeof raw === "number" ? String(raw).trim() || null : null;
    const saved = { tone: "success" as const, text: RECORD_SAVED_NOTICE };
    return () => {
      const next: AfterSave = afterRecordSave({ isNew: isNewRecord, keyParam: recordParam, typedKey, opener: openerOf(tabKey) });
      if (next.kind === "reopen") { onRestart?.(saved); setPageParams(tabKey, { ...pageParams, [next.param]: next.value }); }
      else if (next.kind === "backToOpener") backToOpener(tabKey, next.opener, RECORD_SAVED_NOTICE);
      else if (next.kind === "clear") onRestart?.(saved);
      // reload: kayıt dizisi açılış sorgularını zaten yeniden çalıştırdı.
    };
  };
  const recordDoneFor = (button: ComponentDefinition, kind: ShellAction["kind"], runtime: PageRuntime): (() => void) | undefined => {
    const action = runtime.buttonAction(button);
    if (kind === "danger" && action?.type === "query" && action.query?.kind === "delete") return recordDeleteDone();
    if (kind !== "primary" || action?.type !== "sequence") return undefined;
    return recordSaveDone(runtime);
  };
  /**
   * Kayıt kartında kayıt dizisi düğmesinin (Kaydet) hakları yalnız şu an `sequenceWhen`'i tutan adımlarındandır: güncelleme
   * hakkı olup ekleme hakkı olmayan kullanıcı var olan kayıtta Kaydet'i görür (tersi yeni kayıtta). Yeni kayıt kipinde hiçbir
   * ekleme adımı çalışamıyorsa Kaydet nedenli pasif çizilir. Kalıpsız sayfa ve Liste bütün adım türlerinin hakkını ister.
   */
  const recordSequenceGate = (button: ComponentDefinition, action: ButtonAction, runtime: PageRuntime) => {
    if (action.type !== "sequence") return null;
    const when = sequenceConditions(button.props?.sequenceWhen);
    const steps = idList(button.props?.saveSequence, 8).map((id) => queryDefinitions.find((query) => query.id === id))
      .filter((query): query is PageQueryDefinition => !!query && query.kind !== "read");
    const active = steps.filter((query) => !(query.id in when) || conditionHolds(when[query.id], runtime.scope, true));
    return {
      rights: [...new Set(active.map((query) => query.kind))],
      blockedReason: isNewRecord && !active.some((query) => query.kind === "insert") ? RECORD_NO_INSERT_REASON : null,
    };
  };
  /**
   * Kalıplı sayfanın komut çubuğu (`commands` yerinde üst düzey actionBar). Varsa eski çubuğun komutları aynen kaydedilir
   * (`shell`: kabuk çizer, ortak çubuk çizmez); yoksa sayfa bugünkü gibi çizilir ve komut kaydetmez (Karar 5).
   */
  const templateBar = listLayout || recordLayout || freeLayout ? commandsBarOf(components) : null;
  const templateCommands = (runtime: PageRuntime, extra: { afterSaveFallback?: () => void; afterDeleteFallback?: () => void; hide?: StandardCommandId[]; exportRequiresRows?: boolean } = {}) =>
    templateBar && <PageActionCommands barProps={templateBarProps(runtime.workplaceGrids
      ? { ...templateBar.props, exportTable: activeTabLabel === "Personel atamaları" ? "assignmentList" : activeTabLabel === "Kişisel istisnalar" ? "overrideList" : "calendarList" }
      : templateBar.props ?? {})} runtime={runtime} page={page} token={token} flat={flat}
      loadIds={loadIds} onStatus={setActionStatus} onBusy={setActionBusy} busy={actionBusy} rootRef={contentRef} shell {...extra} />;
  /** Komut çubuğunun çalıştırdığı düğmeler (moreButtons, newButton, openButton, afterSaveButton) kabukta ayrıca çizilmez. */
  const withoutBarButtons = (buttons: ComponentDefinition[], runtime: PageRuntime) => buttons.filter((button) => !runtime.movedButtons.has(button.id));
  // Başlıkta kayıt sayısı: komut çubuğunda `titleCount` varsa o (eski çubuğun kuralıyla: aktarım tablosu gizliyken yok), yoksa kalıbın sayısı.
  // `titleCount: "off"` (Studio'da "Başlıkta kayıt sayısı" kapalı): sayı hiç çizilmez.
  const titleCountProp = templateBar ? textValue(templateBar.props?.titleCount).trim() : "";
  const titleCountOff = titleCountProp === TITLE_COUNT_OFF;
  const templateTitleCount = titleCountProp !== "" && !titleCountOff ? titleCount : undefined;
  if (recordLayout && runtime) {
    // Kaydet (kayıt dizisi) ana düğmedir; Sil en sağda, yeni kayıt kipinde gizli (RecordTemplate). Komut çubuğunun çalıştırdığı
    // düğmeler Kaydet/Sil sayılmaz ve çizilmez (sunucunun IkiKaydet/IkiSil kuralı gibi).
    // İşlemler gizliyken (`more`) moreButtons sayfada çizilir ama yine çubuğun düğmesidir: kartın Kaydet'i/Sil'i sayılmaz,
    // silme sorgulu olsa da "normal" çizilir (ekranda iki kırmızı Sil olmaz).
    const barRun = templateBar ? movedButtonIds(flat) : new Set<string>();
    const unitEditorOwnsCreate = runtime.stockCardEditorHeader && runtime.queryById.birimler?.operation === "stok.kart.birimleri"
      && runtime.tableById.birimIzgarasi?.props?.query === "birimler";
    const recordButtons = recordLayout.actions.filter((component) =>
      (!runtime.stockCategoryInIdentity || component.id !== "yeniKategoriDugmesi")
      && (!unitEditorOwnsCreate || component.id !== "birimEkleDugmesi"));
    const pageButtons = shellActionsFor(withoutBarButtons(recordButtons, runtime), runtime,
      (button) => !barRun.has(button.id) && runtime.buttonAction(button)?.type === "sequence",
      (button, kind) => (barRun.has(button.id) ? undefined : recordDoneFor(button, kind, runtime)),
      (button, action) => (barRun.has(button.id) ? null : recordSequenceGate(button, action, runtime)),
      (button) => barRun.has(button.id));
    if (stockCardEditorHeader && tabKey) pageButtons.push({
      id: "stock-editor-cancel", label: "Vazgeç", kind: "normal", disabled: actionBusy,
      run: async () => {
        if (isDirty() && !await confirmDialog({ title: "Karttan çıkılsın mı?", message: LEAVE_MESSAGE, confirmLabel: "Çık" })) return;
        openWorkspacePage({ page: stockOrigin ?? stockCardListFor(runtime.inputValues.kartTuru),
          params: {}, replace: true, from: tabKey, keepParams: true });
      },
    });
    // Kaydet çubukta değil kayıt dizisi düğmesindeyse o düğme ana düğme kalır.
    const recordSaveButton = pageButtons.some((action) => action.kind === "primary" && !barRun.has(action.id) && !!buttonById[action.id]
      && runtime.buttonAction(buttonById[action.id])?.type === "sequence");
    const summaryTitle = recordLayout.summary ? templateText(textValue(recordLayout.summary.props?.title), scope) : "";
    const crumbs = [page.name, isNewRecord ? "Yeni kayıt" : summaryTitle].filter((crumb) => crumb.trim() !== "");
    const knownCustomerBalance = customerOverview && recordLayout.summary?.props && states.bakiye?.ran && !states.bakiye.loading
      && !states.bakiye.error && states.bakiye.rows[0]?.balanceAmount != null
      ? recordHeaderFields(recordLayout.summary.props, runtime.scope).find((field) => field.label === "Bakiye")?.text : undefined;
    const renderSlot = (component: ComponentDefinition) => renderComponent(component, page.forms ?? [], token, page.code, runtime);
    // Kalıp eski 12 sütunlu `.tenant-custom-page-content` ızgarasının dışında çizilir (Liste gibi).
    const record = (shellActions: ShellAction[], commands?: ShellCommandsProps) =>
      <RecordTemplate layout={recordLayout} render={renderSlot} title={(pageTitleComponent && pageTitle) || page.name} crumbs={crumbs} actions={customerOverview ? [...shellActions, ...(customerOverviewEdit ? [customerOverviewEdit] : []), ...partyCashActions] : [...partyCashActions, ...shellActions]} isNew={isNewRecord} commands={commands}
        body={customerOverview ? <CustomerRecordOverview cardState={states.kart} addresses={states.adresler} definitions={states.ozelTanimlar} values={states.ozelDegerler} token={token} balance={knownCustomerBalance} bankAccounts={bankCustomerId ? customerBankAccounts : undefined}
          movementAccount={movementCustomerId ? { id: movementCustomerId, open: () => openWorkspacePage({ page: "customer-ledger", params: { customerId: movementCustomerId }, replace: false, ...(tabKey ? { from: tabKey } : {}) }) } : undefined} /> : undefined}
        notices={<>
          {viewModeStrip}
          {actionStatus && <div className={`tenant-page-action-status is-${actionStatus.tone}`} role={actionStatus.tone === "error" ? "alert" : "status"}>{actionStatus.text}</div>}
          {usesOperations && erpOperations.error && <QueryError message={`ERP işlem kataloğu yüklenemedi: ${erpOperations.error}`} />}
        </>} />;
    return <div className={`record-template-page${runtime.stockEditorStandard ? " is-stock-editor" : ""}`} ref={contentRef}>
      {templateBar ? <>
        {templateCommands(runtime, { afterSaveFallback: recordSaveDone(runtime), afterDeleteFallback: recordDeleteDone(), hide: isNewRecord ? ["delete"] : [] })}
        <TemplateShellCommands barId={templateBar.id} pageButtons={pageButtons} keepPagePrimary={recordSaveButton}>{record}</TemplateShellCommands>
      </> : record(pageButtons)}
    </div>;
  }
  if (freeLayout && runtime) {
    if (depreciationRunWorkspace && freeLayout.tabsComponent) {
      const tab = freeLayout.tabsComponent;
      const renderSlot = (component: ComponentDefinition) => renderComponent(component, page.forms ?? [], token, page.code, runtime);
      const metrics: [string, unknown, ColumnFormat][] = [
        ["Kaydedilecek", resolvePath(runtime.scope, "onizleme.rowCount"), "number"],
        ["Atlanacak", resolvePath(runtime.scope, "atlanan.rowCount"), "number"],
        ["Zaten kayıtlı", resolvePath(runtime.scope, "kayitli.rowCount"), "number"],
        ["Toplam tutar", resolvePath(runtime.scope, "onizleme.meta.totals.amountBase"), "money"],
      ];
      const tableId = activeTabLabel === "Atlanacak" ? "atlananTablo" : activeTabLabel === "Zaten kayıtlı" ? "kayitliTablo"
        : activeTabLabel === "Çalıştırma geçmişi" ? "gecmisTablosu" : "kaydedilecekTablo";
      const table = runtime.tableById[tableId];
      const query = table && typeof table.props?.query === "string" ? runtime.queryById[table.props.query] : undefined;
      const state = query ? runtime.states[query.name] : undefined;
      const parametersMatch = query && state?.ranWith && Object.entries(resolveQueryParameters(query, runtime.scope))
        .every(([key, value]) => Object.is(value, state.ranWith?.[key]));
      const mayExport = !!parametersMatch && !!state?.ran && !state.loading && !state.error && state.rows.length > 0;
      const exportVisible: ShellAction = { id: "depreciation-excel", command: "export", label: "Excel", kind: "normal",
        disabled: !mayExport, disabledReason: "Aktarılacak satır yok.",
        run: () => {
          if (!mayExport || !state || !table) return;
          const columns = stringList(table.props?.columns);
          const labels = pairMap(table.props?.columnLabels);
          const exportColumns = state.columns.map((column) => ({ ...column, label: labels[column.code] || column.label }));
          const title = textValue(table.props?.title).trim() || "Dönem amortismanı";
          const rows = query?.operation === "duranVarlik.amortisman.topluAtlanan"
            ? state.rows.map(row => ({ ...row, reason: depreciationRunReasonLabel(row.reason) })) : state.rows;
          void downloadXlsx("donem-amortismani.xlsx", title, exportRows(exportColumns, rows, columns))
            .then(() => { if (table.props?.paging === "server") setActionStatus({ tone: "warning", text: `Yalnız görünen sayfa aktarıldı (${state.rows.length} satır).` }); })
            .catch(() => setActionStatus({ tone: "error", text: "Excel dosyası oluşturulamadı." }));
        } };
      const pageButtons = shellActionsFor(withoutBarButtons(freeLayout.actions, runtime), runtime, (button) => button.id === "amortismanKaydet",
        undefined, undefined, (button) => button.id !== "amortismanKaydet");
      const parameters = pageButtons.find((button) => button.id === "parametreleriAc");
      const buttons = pageButtons.filter((button) => button.id !== "parametreleriAc");
      const blockingReason = textValue(resolvePath(runtime.scope, "onizleme.meta.blockingReason"));
      const noEligibleRows = blockingReason === "Bu döneme kadar kaydedilecek amortisman yok.";
      const blockingComponent = runtime.topLevelById.engeller;
      const tabs = { ...tab, props: { ...tab.props, tabs: stringList(tab.props?.tabs).map((entry) => entry.replace("=ozetBlok,", "=")) } };
      const body = <>
        <dl className="depreciation-run-summary" aria-label="Amortisman özeti">{metrics.map(([label, value, format]) =>
          <div key={label}><dt>{label}</dt><dd>{value == null ? "—" : formatCell(value, format)}</dd></div>)}</dl>
        {noEligibleRows ? <p className="depreciation-run-notice" role="status"><Info size={16} aria-hidden="true" />{blockingReason}</p> : blockingComponent ? renderSlot(blockingComponent) : null}
        {renderSlot(tabs)}
        {freeLayout.dialogs.map(renderSlot)}
      </>;
      return <div className="free-template-page depreciation-run-workspace" ref={contentRef}>
        <FreeTemplate layout={freeLayout} render={renderSlot} title={pageTitle || page.name} crumbs={[]} actions={[...buttons, exportVisible]}
          commands={parameters ? { menu: [{ ...parameters, run: () => parameters.run() }], moreMenuHidden: false } : undefined}
          reportBody={body} notices={<>
            {viewModeStrip}
            {actionStatus && <div className={`tenant-page-action-status is-${actionStatus.tone}`} role={actionStatus.tone === "error" ? "alert" : "status"}>{actionStatus.text}</div>}
            {usesOperations && erpOperations.error && <QueryError message={`ERP işlem kataloğu yüklenemedi: ${erpOperations.error}`} />}
          </>} />
      </div>;
    }
    const inlineReport = templateBar && !previewId && !onCanvas && page.source === "standard"
      ? inlineReportOf(freeLayout, components, queryDefinitions, templateBar)
      : null;
    if (inlineReport) {
      const state = runtime.states[inlineReport.query.name];
      const tableState = state ? runtime.visibleRows(inlineReport.table, state) : undefined;
      const monthStart = /\s*\(ayın ilk günü\)$/i;
      const dateFields = inlineReport.fields.filter(({ props }) => props?.inputType === "date");
      const dateHelp = dateFields.length === 2 && dateFields.every(({ props }) => monthStart.test(textValue(props?.label)));
      const depreciation = page.code === "@fixed-asset-depreciation-report" && dateHelp
        && dateFields.some(({ id }) => id === "donem") && dateFields.some(({ id }) => id === "bitis");
      const startMonth = reportMonth(runtime.inputValues.donem);
      const endMonth = reportMonth(runtime.inputValues.bitis);
      const invalidRange = depreciation && !!startMonth && !!endMonth && startMonth > endMonth;
      const missingPeriod = depreciation && (!startMonth || !endMonth);
      const periodHint = invalidRange ? "Bitiş dönemi başlangıç döneminden önce olamaz."
        : missingPeriod ? "Başlangıç ve bitiş ayını seçin." : "";
      const changeInput = (id: string, value: InputRaw) => {
        if (runtime.inputValues[id] !== value) resetReads([inlineReport.query.name]);
        runtime.changeInput(id, value);
      };
      const reportRuntime = depreciation ? { ...runtime, changeInput } : runtime;
      const resetReport = () => {
        resetReads([inlineReport.query.name]);
        for (const component of [...inlineReport.fields, ...(inlineReport.toggle ? [inlineReport.toggle] : [])]) {
          const props = bindProps(component.props ?? {}, runtime.scope);
          runtime.changeInput(component.id, rawInputDefault(textValue(props.inputType), textValue(props.defaultValue)));
        }
      };
      const categoryOp = depreciation && inlineReport.query.operation
        && erpOperations.operations?.get(inlineReport.query.operation)?.allowed === true
        ? erpOperations.operations?.get("duranVarlik.kategori.listele") : undefined;
      const categoryLookup = categoryOp?.allowed === true ? () => callOperation(categoryOp, {}) : undefined;
      const input = (component: ComponentDefinition) => {
        const props = { ...bindProps(component.props ?? {}, runtime.scope) };
        if (dateHelp && props.inputType === "date") props.label = textValue(props.label).replace(monthStart, "");
        if (depreciation && props.inputType === "date") return <DepreciationMonthControl
          id={"page-input-" + component.id} label={textValue(props.label)} value={reportMonth(runtime.inputValues[component.id])}
          onChange={(value) => changeInput(component.id, value)} invalid={invalidRange}
          error={component.name ? runtime.inputErrors[component.name] : undefined} />;
        if (depreciation && component.id === "defter") return <DepreciationBookControl
          value={textValue(runtime.inputValues[component.id])} options={props.staticOptions} onChange={(value) => changeInput(component.id, value)} />;
        if (depreciation && component.id === "kategori") return <DepreciationCategoryControl id="page-input-kategori"
          value={textValue(runtime.inputValues[component.id])} onChange={(value) => changeInput(component.id, value)}
          loadCategories={categoryLookup} lookupScope={categoryLookup ? token : undefined} />;
        if (props.inputType === "text" && props.required !== true && !props.placeholder) props.placeholder = "Tümü";
        return renderPageInput(component, props, {}, reportRuntime);
      };
      const renderSlot = (component: ComponentDefinition) => renderComponent(component, page.forms ?? [], token, page.code, runtime);
      const reportState = state?.loading ? "loading" : state?.error ? "error" : !state || neverRan(state) ? "waiting" : tableState?.rows.length ? "results" : "empty";
      const reportAction = invalidRange || missingPeriod
        ? { ...inlineReport.run, props: { ...inlineReport.run.props, disabledWhen: "1 == 1", disabledReason: periodHint } }
        : inlineReport.run;
      const reportFilterKey = JSON.stringify([...inlineReport.fields, ...(inlineReport.toggle ? [inlineReport.toggle] : [])].map((item) => runtime.inputValues[item.id]));
      const reportQuery = runtime.queryById[inlineReport.query.id];
      // A pager is purely client-side; only an explicitly applied, still-matching read can refresh.
      const appliedReport = !!reportQuery && !!state?.ranWith && !invalidRange && !missingPeriod &&
        Object.entries(resolveQueryParameters(reportQuery, runtime.scope)).every(([key, value]) => Object.is(value, state.ranWith?.[key]));
      const canRefreshReport = depreciation && runtime.rights.view === true && runtime.queryAllowed(inlineReport.query.id)
        && !!state?.ran && !state.error && !state.loading && appliedReport;
      const refreshReport: ShellAction = { id: "depreciation-report-refresh", kind: "normal", label: "Yenile",
        disabled: !canRefreshReport, disabledReason: "Önce geçerli filtrelerle raporu getirin.",
        run: () => { if (canRefreshReport) runtime.rerun([inlineReport.query.id]); } };
      const showReportGrid = depreciation && appliedReport && !!tableState?.rows.length && !state?.error;
      const reportNotes = inlineReport.notes.map(renderSlot);
      const resultTable = { ...inlineReport.table, props: { ...inlineReport.table.props, title: "Sonuçlar" } };
      const depreciationGridRuntime = showReportGrid ? { ...runtime, depreciationReportGrid: {
        id: resultTable.id, refresh: refreshReport, notes: reportNotes, exportReady: reportState === "results",
      } } : runtime;
      const report = <ReportTemplate
        fields={inlineReport.fields.map((component) => ({ id: component.id, element: input(component) }))}
        toggle={inlineReport.toggle ? input(inlineReport.toggle) : undefined} dateHelp={dateHelp}
        run={depreciation ? <div key={reportFilterKey}>{renderSlot(reportAction)}</div> : renderSlot(inlineReport.run)}
        result={renderComponent(resultTable, page.forms ?? [], token, page.code, depreciationGridRuntime)}
        notes={reportNotes}
        state={reportState} depreciation={depreciation ? { onReset: resetReport, invalidRange, periodHint, showGrid: showReportGrid, refresh: refreshReport } : undefined} />;
      return <div className={depreciation ? "free-template-page is-depreciation-report-page" : "free-template-page"} ref={contentRef}>
        {templateCommands(runtime, { exportRequiresRows: true })}
        <FreeTemplate layout={freeLayout} render={renderSlot} title={pageTitle || page.name} crumbs={[]} actions={[]} reportBody={report}
          notices={<>
            {viewModeStrip}
            {actionStatus && <div className={`tenant-page-action-status is-${actionStatus.tone}`} role={actionStatus.tone === "error" ? "alert" : "status"}>{actionStatus.text}</div>}
            {usesOperations && erpOperations.error && <QueryError message={`ERP işlem kataloğu yüklenemedi: ${erpOperations.error}`} />}
          </>} />
      </div>;
    }
    const allButtons = shellActionsFor(withoutBarButtons(freeLayout.actions, runtime), runtime);
    const dockedButtons = [WORKPLACE_GRIDS.assignmentList.button, WORKPLACE_GRIDS.overrideList.button] as string[];
    const dockWorkplace = !!runtime.workplaceGrids && !!templateBar;
    const pageButtons = dockWorkplace ? allButtons.filter(action => !dockedButtons.includes(action.id)) : allButtons;
    const freeRuntime: PageRuntime = dockWorkplace && runtime.workplaceGrids
      ? { ...runtime, workplaceGrids: { ...runtime.workplaceGrids, actions: allButtons.filter(action => dockedButtons.includes(action.id)) } }
      : runtime;
    const renderSlot = (component: ComponentDefinition) => renderComponent(component, page.forms ?? [], token, page.code, freeRuntime);
    const free = (shellActions: ShellAction[], commands?: ShellCommandsProps) =>
      <FreeTemplate layout={freeLayout} render={renderSlot} title={pageTitle || page.name} crumbs={[]} actions={shellActions} commands={commands} count={templateTitleCount} listTitle={workplaceCalendarStandard}
        notices={<>
          {viewModeStrip}
          {actionStatus && <div className={`tenant-page-action-status is-${actionStatus.tone}`} role={actionStatus.tone === "error" ? "alert" : "status"}>{actionStatus.text}</div>}
          {usesOperations && erpOperations.error && <QueryError message={`ERP işlem kataloğu yüklenemedi: ${erpOperations.error}`} />}
        </>} />;
    // Kalıp eski 12 sütunlu `.tenant-custom-page-content` ızgarasının dışında çizilir (Liste ve Kayıt kartı gibi).
    return <div className={`free-template-page${dockWorkplace ? " workplace-calendar-grids" : ""}`} ref={contentRef}>
      {templateBar ? <>
        {templateCommands(runtime)}
        <TemplateShellCommands barId={templateBar.id} pageButtons={pageButtons} dockWorkplace={dockWorkplace}>{free}</TemplateShellCommands>
      </> : free(pageButtons)}
    </div>;
  }
  if ((purchaseRequestTab || purchaseForm) && runtime) {
    return <div ref={contentRef} className="purchase-request-tab-workspace">
      {components.filter(component => component.type === "dialog").map(component => renderComponent(component, page.forms ?? [], token, page.code, runtime))}
    </div>;
  }
  if (listLayout && runtime) {
    const list = listLayout.list;
    const listQueryId = typeof list.props?.query === "string" ? list.props.query : undefined;
    const listQuery = listQueryId ? runtime.queryNames[listQueryId] : undefined;
    const listState = listQuery ? runtime.states[listQuery] : undefined;
    // Kayıt sayısı tablonun (süzülmüş) satır sayısıdır; yüklenirken, hatada ya da hiç çalışmamışken gösterilmez.
    const count = listState && !listState.loading && !listState.error && !neverRan(listState) ? runtime.visibleRows(list, listState).rowCount : null;
    const pageButtons = shellActionsFor(withoutBarButtons(listLayout.actions, runtime), runtime);
    // These two primary asset lists use a grid Excel lane, without a shell action bar.
    // Refresh only the already-bound list read, keeping the active filter and paging scope.
    const assetListRead = dockGridExcel && !templateBar && listQueryId ? runtime.queryById[listQueryId] : undefined;
    if (assetListRead?.kind === "read" && assetListRead.runOn === "load" && assetListRead.operation
      && runtime.rights.view && runtime.operationAllowed(assetListRead.operation)) {
      pageButtons.push({ id: "asset-list-refresh", command: "refresh", label: "Yenile", kind: "normal",
        disabled: listState?.loading, run: () => runtime.rerun([assetListRead.id]) });
    }
    if (standardWorkspace === "customers" && runtime.rights.view) {
      pageButtons.push({ id: "customer-account-closing", label: "Hesap Kapatma",
        icon: <ClipboardList size={15} aria-hidden="true" />, kind: "normal", run: () => openCustomerAccountClosing(undefined, tabKey) });
    }
    const detailOpen = !!list.name && !!runtime.selections[list.name];
    // Panelin `actionIds`i satır eylemi düğmelerini de adlandırabilir; bunlar kalıp dizilimlerinden ayıklanır, o yüzden tüm düğmeler verilir.
    // Detay panelinin tablosu yazılmamışsa listenin kendisidir.
    const ledgerEmptyHint = list[customerLedgerPresentation] === "document-links"
      ? listLayout.above.find((item) => item[customerLedgerPresentation] === "empty") : undefined;
    const ledgerEmpty = !!ledgerEmptyHint && componentVisible(ledgerEmptyHint, runtime);
    // These totals describe the whole account/report period, not the displayed rows or a decorative KPI.
    const report = standardWorkspace && !ledgerEmpty && listQueryId
      ? listQueryId === "mizan" && page.code === "@finance-trial-balance" ? "trial-balance"
        : listQueryId === "ekstre" && page.code === "@customer-ledger" ? "customer-ledger" : null
      : null;
    const reportQuery = report && listQueryId ? runtime.queryById[listQueryId] : undefined;
    const reportArgs = reportQuery ? resolveQueryParameters(reportQuery, runtime.scope) : null;
    const reportMeta = listState?.ran && !listState.loading && !listState.error && listState.ranWith && reportArgs
      && Object.entries(reportArgs).every(([key, value]) => value === listState.ranWith?.[key]) ? listState.meta : undefined;
    const reportMoney = (key: string, note = "") => {
      const value = reportMeta?.[key];
      return typeof value === "number" && Number.isFinite(value) ? [formatCell(value, "money"), note].filter(Boolean).join(" ") : null;
    };
    const currency = textValue(reportMeta?.currencyCode);
    const closingNote = [textValue(reportMeta?.closingSide), currency].filter(Boolean).join(" ");
    const balanceText = typeof reportMeta?.isBalanced === "boolean" ? reportMeta.isBalanced ? "Mizan dengede" : "Dengede değil" : null;
    const movedAccounts = typeof reportMeta?.movedAccountCount === "number" ? ` ${reportMeta.movedAccountCount} hareketli hesap` : "";
    const reportEntries: [string, string | null][] = report === "trial-balance" ? [
      ["Dönem borç", reportMoney("totalDebit")], ["Dönem alacak", reportMoney("totalCredit")],
      ["Durum", balanceText ? balanceText + (movedAccounts ? " ·" + movedAccounts : "") : null],
    ] : report === "customer-ledger" ? [
      ["Borç toplamı", reportMoney("debitTotal", currency)], ["Alacak toplamı", reportMoney("creditTotal", currency)],
      ["Dönem sonu bakiye", reportMoney("closingAmount", closingNote)],
    ] : [];
    const reportTotals = report === "trial-balance" && reportEntries.some(([, value]) => value !== null) ? <dl className="list-workspace-report-totals" aria-label="Dönem toplamları">
      {reportEntries.map(([label, value]) => value !== null && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl> : undefined;
    const ledgerGridReport = report === "customer-ledger" ? { summary: <ReportGridSummary label="Dönem toplamları"
      groups={[{ key: "period", entries: reportEntries }]} /> } : undefined;
    const listFilterView = listLayout.filters && componentVisible(listLayout.filters, runtime) ? runtime.filterBarFor(listLayout.filters) : null;
    const filterView = standardWorkspace ? listFilterView : null;
    const deliveryFilters = filterView && deliveryFilterChips(tabKey, listLayout);
    const deliveryInputs = deliveryFilters ? idList(deliveryFilters.props?.inputs).map((id) => runtime.inputById[id]).filter(Boolean) : [];
    // The two purchasing standards expose these controls as metric shortcuts; retain their existing query bindings.
    const purchasingSelects = new Map<ComponentDefinition, { inputId: string; filterValue: string }>();
    if (standardWorkspace === "standard-list" && (page.code === "@sales-requests" || page.code === "@sales-purchasing")) {
      const allowedStatuses = page.code === "@sales-requests" ? ["Submitted", "Approved", "Ordered", "Rejected"] : ["Open", "PartiallyReceived"];
      for (const indicator of listLayout.indicators) {
        const inputId = indicator.props?.filterInput;
        const filterValue = indicator.props?.filterValue;
        if (typeof inputId !== "string" || typeof filterValue !== "string" || !runtime.inputById[inputId] || !componentVisible(indicator, runtime)) continue;
        if (inputId === "durumSecimi" && allowedStatuses.includes(filterValue)
          || page.code === "@sales-purchasing" && inputId === "gecikmisSecimi" && filterValue === "true") {
          purchasingSelects.set(indicator, { inputId, filterValue });
        }
      }
    }
    const purchasingInputs = [...new Set([...purchasingSelects.values()].map(({ inputId }) => inputId))];
    const filterInputs = listLayout.above.filter((component) => component.type === "input" && component.props?.hidden !== true);
    const filterNames = [listLayout.filters?.name, ...filterInputs.map((component) => component.name)];
    const resultVisibility = textValue(list.props?.visibleWhen);
    const filtersRequired = filterInputs.some((component) => component.props?.required === true)
      || filterNames.some((name) => name && resultVisibility.includes(name + "."));
    const searchLabel = standardWorkspace === "inventory-stock" ? "Stok ara" : standardWorkspace === "customers" ? "Cari ara" : "Listede ara";
    const exactSalesRequestSearch = standardWorkspace === "standard-list" && !runtime.isPreview && page.source === "standard"
      && page.code === "@sales-customer-requests" && runtime.rights.view && runtime.queryAllowed("talepler") && runtime.queryAllowed("talep");
    const headingSearch = filterView?.search ? exactSalesRequestSearch ? <SalesRequestExactSearch token={token} tabKey={tabKey}
      id={filterView.searchInputId} label={searchLabel} value={filterView.values.search} hint={filterView.search.hint}
      placeholder={filterView.search.placeholder} onChange={filterView.onSearch} />
      : <label className="list-workspace-search list-v2-search" title={filterView.search.hint || undefined}>
      <Search size={16} aria-hidden="true" />
      <input type="search" id={filterView.searchInputId} aria-label={searchLabel} aria-keyshortcuts={LIST_SEARCH_SHORTCUT} placeholder={filterView.search.placeholder}
        value={filterView.values.search} onChange={(event) => filterView.onSearch(event.target.value)} />
      <ListSearchShortcutHint />
    </label> : undefined;
    const renderSlot = (component: ComponentDefinition, isDetail = false) => {
      const shortcut = purchasingSelects.get(component);
      if (shortcut) {
        const { inputId, filterValue } = shortcut;
        const active = String(runtime.inputValues[inputId] ?? "") === filterValue;
        const booleanInput = inputIsCheckbox(runtime.inputById[inputId]);
        return <div className="list-workspace-metric-select" key={component.id}>
          <WorkspaceFilterSelect id={factsDialogId + "-shortcut-" + component.id} label={textValue(component.props?.title)}
            value={active ? "true" : "false"} choices={[{ value: "true", label: "Evet" }, { value: "false", label: "Hayır" }]}
            placeholder="Hayır" clearable={false} onChange={(value) => {
              if (value === "true") runtime.changeInput(inputId, booleanInput ? true : filterValue);
              else if (active) runtime.changeInput(inputId, booleanInput ? false : "");
            }} />
        </div>;
      }
      // The independent overdue control is already represented by its shortcut above; avoid a duplicate checkbox.
      if (component === runtime.inputById.gecikmisSecimi && purchasingInputs.includes("gecikmisSecimi")) return null;
      if (component[movementGridLayout] && movementOwner !== migratedMovementOwner) return null;
      if (filterView && component === listLayout.filters) {
        const statusSelect = standardWorkspace === "standard-list"
          ? page.code === "@sales-promotions" ? "state"
            : (["@customer-payment-terms", "@inventory-vat-rates"].includes(page.code) || runtime.standardMeasureUnits) ? "isActive" : null
          : null;
        const dockedFilters = statusSelect
          ? filterView.filters.map((filter) => filter.key === statusSelect ? { ...filter, chips: false } : filter) : filterView.filters;
        return <FilterBar key={component.id} {...filterView} filters={dockedFilters} style={{}} placement="sidebar" toggleAsSelect={standardWorkspace === "inventory-stock"} />;
      }
      if (!isDetail && standardWorkspace === "standard-list" && !runtime.isPreview && page.source === "standard"
        && page.code === "@manufacturing-cost-variance" && queryById.rapor?.operation === "uretim.maliyetAnalizi"
        && component.type === "formCard" && component.id === "parametreler") {
        return renderComponent({ ...component, props: { ...component.props, title: "", layout: undefined, columns: 1 } },
          page.forms ?? [], token, page.code, runtime);
      }
      if (filterView && deliveryFilters && component.type === "formCard" && component.id === "suzgecSecimleri") {
        return <div className="list-workspace-delivery-filters" role="group" aria-label={textValue(component.props?.title) || "Süzgeçler"}>{deliveryInputs.map((input) => {
          const props = bindProps(input.props ?? {}, runtime.scope);
          const choices = selectOptions(props);
          return <WorkspaceFilterSelect key={input.id} id={filterView.searchInputId + "-" + input.id}
            label={textValue(props.label) || input.name || input.id} value={String(runtime.inputValues[input.id] ?? "")}
            choices={choices} placeholder={choices.find((choice) => choice.value === "")?.label || "Tümü"}
            onChange={(value) => runtime.changeInput(input.id, value)} />;
        })}</div>;
      }
      if (ledgerEmpty) {
        if (component === ledgerEmptyHint) return null;
        if (component === list) {
          const labels = pairMap(list.props?.columnLabels);
          const columns = idList(list.props?.columns).map((key) => ({ key, label: labels[key] || key }));
          if (idList(list.props?.rowActions).length) columns.push({ key: "row-actions", label: "İşlemler" });
          return <CustomerLedgerEmptyList key={list.id} title={textValue(list.props?.title) || "Hesap hareketleri"} columns={columns} />;
        }
        if (component.type === "metric" && listLayout.indicators.includes(component)) {
          return <MetricCard key={component.id} title={textValue(component.props?.title)} icon={textValue(component.props?.icon)}
            tone="info" description="" value={<strong>—</strong>} style={{}} />;
        }
      }
      return renderComponent(
        component.type === "contextPanel" && typeof component.props?.table !== "string" ? { ...component, props: { ...component.props, table: list.id } } : component,
        page.forms ?? [], token, page.code, runtime,
        isDetail && list.name ? () => runtime.select(list.name!, null) : undefined, isDetail ? components.filter((item) => item.type === "button") : undefined,
        !isDetail && component === list ? ledgerGridReport : undefined);
    };
    // Kalıp eski 12 sütunlu `.tenant-custom-page-content` ızgarasının dışında çizilir: `> *` kuralları (dar ekranda span 6) kalıbı daraltmasın.
    const selectedFacts = factsAvailable && factsSelection && list.name && runtime.selections[list.name] === factsSelection.row ? factsSelection : null;
    const detailQueries = selectedFacts ? queryDefinitions.filter((query) => query.kind === "read" && query.runOn === "load"
      && query.parameters.some((parameter) => bindingPath(parameter.binding)?.startsWith(list.name + ".seciliSatir."))) : [];
    const detailResponse = (query: PageQueryDefinition) => {
      const state = runtime.states[query.name];
      const args = resolveQueryParameters(query, runtime.scope);
      const matches = !!state?.ran && !!state.ranWith && Object.entries(args).every(([key, value]) => value === state.ranWith?.[key]);
      return { pending: !matches || !!state?.loading, error: matches ? state.error : "", rows: matches ? state.rows : [] };
    };
    const detailResponses = detailQueries.map(detailResponse);
    const detailPending = detailResponses.some((response) => response.pending);
    const detailError = detailResponses.some((response) => response.error);
    const standardSalesRequestFacts = standardWorkspace === "standard-list" && !runtime.isPreview
      && page.source === "standard" && page.code === "@sales-customer-requests";
    const standardCostFacts = standardWorkspace === "standard-list" && !runtime.isPreview
      && systemScreenKey === "manufacturing-cost-variance" && page.source === "standard" && page.code === "@manufacturing-cost-variance"
      && list.id === "liste" && list.props?.query === "rapor" && queryById.rapor?.operation === "uretim.maliyetAnalizi"
      && listLayout.detail?.id === "detayKarti";
    const factsQuery = (name: string): FactsQuery => {
      const query = detailQueries.find((item) => item.name === name);
      if (!query || !runtime.queryAllowed(name)) return { rows: [], state: "forbidden" };
      const response = detailResponse(query);
      return { rows: response.rows, state: response.pending ? "loading" : response.error ? "error" : "ready" };
    };
    const recordFacts = listLayout.detail && selectedFacts ? <PageDialog id={factsDialogId} title={standardCostFacts ? "Kayıt Bilgileri" : "Kayıt bilgileri"}
      open presentation="dialog" size="lg" trapFocus hideCloseFooter={!standardSalesRequestFacts && !standardCostFacts} status={null} returnFocus={selectedFacts.opener}
      className={standardSalesRequestFacts ? "sales-record-dialog" : standardCostFacts ? "manufacturing-cost-record-dialog" : undefined}
      onClose={() => setFactsSelection(null)} ids={[listLayout.detail.id]} renderOwned={() =>
        standardSalesRequestFacts ? <SalesRequestRecordFacts header={factsQuery("talep")} lines={factsQuery("satirlar")} quotes={factsQuery("teklifler")} />
          : detailPending ? <p role="status">Kayıt bilgileri yükleniyor…</p> : detailError ? <p role="alert">Kayıt bilgileri yüklenemedi.</p>
          : standardCostFacts ? <ManufacturingCostRecordFacts row={selectedFacts.row} baseCurrency={runtime.states.rapor?.meta?.baseCurrencyCode}
            status={labeledCell(parseValueLabels(list.props?.valueLabels), "status", selectedFacts.row.status, "status")} />
          : renderComponent(listLayout.detail!, page.forms ?? [], token, page.code, runtime, undefined, components.filter((item) => item.type === "button"))} /> : null;
    // Older published category copies may still use the original default casing.
    const listTitle = pageTitle || (fixedAssetCategoryWorkspace && page.name === "Duran varlık kategorileri"
      ? "Duran Varlık Kategorileri" : page.name);
    const renderList = (shellActions: ShellAction[], commands?: ShellCommandsProps) =>
      <ListTemplate layout={listLayout} render={renderSlot} title={listTitle} count={titleCountOff ? null : templateTitleCount !== undefined ? templateTitleCount : count}
        actions={shellActions} detailOpen={detailOpen} commands={commands} screenKey={previewId ? undefined : tabKey} headerSearch={headingSearch}
        titleControls={runtime.inventoryCategoryView && <InventoryCategoryViews tree={runtime.inventoryCategoryView.tree} onChange={runtime.inventoryCategoryView.change} />}
        workspaceKind={standardWorkspace} compactToolbarFirst={page.source === "standard" && !runtime.isPreview && (systemScreenKey === "hr-period-summary" || systemScreenKey === "manufacturing-cost-variance")} treeView={runtime.inventoryCategoryView?.tree} dockGridExcel={fixedAssetCategoryWorkspace ? "end" : runtime.dockGridExcel} filtersRequired={filtersRequired} hasFilterFields={!!listFilterView?.filters.length} isFilterControlVisible={(component) => componentVisible(component, runtime)}
        reportTotals={reportTotals} recordFacts={recordFacts} filterReset={(inputIds, metricTargets) => {
          const ids = [...new Set([...inputIds, ...metricTargets]
            .filter((id) => inputById[id]).map((id) => {
              const target = inputById[id].props?.fillsInput;
              return typeof target === "string" && inputById[target] ? target : id;
            }))];
          const resets = filterBars.flatMap((bar) => {
            const isPanelBar = bar.id === listLayout.filters?.id && !!filterView;
            const metricKeys = metricTargets.filter((target) => target.startsWith(bar.id + ".")).map((target) => target.slice(bar.id.length + 1));
            if (!isPanelBar && !metricKeys.length) return [];
            const model = filterBarModel(bar, states);
            if (!model) return [];
            const defaults = Object.fromEntries(model.filters.filter((field) => isPanelBar || metricKeys.includes(field.key))
              .map((field) => [field.key, field.defaultFirst ? firstChoiceValue(field.choices) ?? "" : undefined]));
            const clearSearch = isPanelBar && model.search;
            const count = Object.entries(defaults).filter(([key, value]) =>
              value ? model.values.values[key] !== value : !isEmptyFilterValue(model.values.values[key])).length;
            const changed = count > 0 || (clearSearch && model.values.search.trim() !== "");
            return [{ id: bar.id, defaults, clearSearch, changed, count }];
          });
          if (!ids.length && !resets.length) return undefined;
          const changedInputs = ids.filter((id) => runtime.inputValues[id] !== current.defaults[id]);
          return {
            enabled: changedInputs.length > 0 || resets.some((item) => item.changed),
            count: changedInputs.length + resets.reduce((total, item) => total + item.count, 0),
            run: () => {
              // Drop overrides so bound date, checkbox, and lookup defaults keep their original behavior.
              setTouched((previous) => without(previous, ids));
              setLookupState((previous) => without(previous, ids));
              setValidationErrors((previous) => without(previous, ids));
              setFilterValues((previous) => {
                const next = { ...previous };
                for (const { id, defaults, clearSearch } of resets) {
                  const bar = previous[id] ?? EMPTY_FILTER_VALUES;
                  const values = { ...bar.values };
                  for (const [key, value] of Object.entries(defaults)) {
                    if (value === undefined) delete values[key]; else values[key] = value;
                  }
                  next[id] = { search: clearSearch ? "" : bar.search, values };
                }
                return next;
              });
              if (list.name) {
                const tableName = list.name;
                setTablePages((previous) => without(previous, [tableName]));
                runtime.select(tableName, null);
                runtime.selectMany(tableName, []);
              }
            },
          };
        }}
        notices={<>
          {actionStatus && <div className={`tenant-page-action-status is-${actionStatus.tone}`} role={actionStatus.tone === "error" ? "alert" : "status"}>{actionStatus.text}</div>}
          {usesOperations && erpOperations.error && <QueryError message={`ERP işlem kataloğu yüklenemedi: ${erpOperations.error}`} />}
        </>} />;
    const locationBulkStandard = !previewId && !onCanvas && systemScreenKey === "inventory-locations"
      && page.source === "standard" && page.code === "@inventory-locations" && list.id === "konumListesi"
      && listQueryId === "konumlar" && queryById.konumlar?.operation === "depo.konumlari"
      && queryById.olustur?.operation === "depo.konum.olustur" && templateBar?.props?.newButton === "yeniKonumDugmesi"
      && !runtime.readOnly && runtime.rights.view === true && runtime.rights.insert === true && resolvePath(runtime.scope, "kullanici.rol") === "TenantAdmin";
    const locationWarehouseId = locationBulkStandard ? recordIdOf(resolvePath(runtime.scope, "suzgec.warehouseId")) ?? "" : "";
    const locationWarehouse = locationWarehouseId && runtime.states.depolar?.rows.find(row => recordIdOf(row.id) === locationWarehouseId);
    const locationRowsReady = !!locationWarehouseId && !!listState?.ran && !listState?.loading && !listState?.error
      && recordIdOf(listState.ranWith?.warehouseId) === locationWarehouseId;
    const locationsForBulk: BulkWarehouseLocation[] = locationRowsReady ? listState!.rows.flatMap(row => {
      const id = recordIdOf(row.id);
      return !id || recordIdOf(row.warehouseId) !== locationWarehouseId || typeof row.code !== "string" || typeof row.name !== "string"
        ? [] : [{ id, code: row.code, name: row.name, isActive: row.isActive === true }];
    }) : [];
    const locationBulkDisabled = !locationWarehouseId || !locationWarehouse ? "Önce bir depo seçin."
      : locationWarehouse.isActive !== true ? "Pasif depoya konum eklenemez."
      : !runtime.queryAllowed("olustur") || !runtime.queryAllowed("konumlar") ? NO_OPERATION_RIGHT
      : !locationRowsReady ? "Depo konumlarının yüklenmesini bekleyin." : undefined;
    const listView = (shellActions: ShellAction[], commands?: ShellCommandsProps) => !locationBulkStandard ? renderList(shellActions, commands)
      : <BulkWarehouseLocationAction token={token} warehouseId={locationWarehouseId}
        warehouseLabel={locationWarehouse ? [locationWarehouse.code, locationWarehouse.name].filter(Boolean).join(" · ") : ""}
        locations={locationsForBulk} disabledReason={locationBulkDisabled}
        onUncertain={() => runtime.rerun(["konumlar"])}
        onSaved={(total) => { runtime.rerun(["konumlar"]); setActionStatus({ tone: "success", text: `${total} konum eklendi.` }); }}>
        {(bulkAction) => {
          const index = shellActions.findIndex(action => action.command === "new");
          const position = index < 0 ? 0 : index + 1;
          return renderList([...shellActions.slice(0, position), bulkAction, ...shellActions.slice(position)], commands);
        }}
      </BulkWarehouseLocationAction>;
    return <div className="list-template-page" ref={contentRef}>
      {templateBar ? <>
        {templateCommands(runtime, {
          hide: runtime.inventoryCategoryView?.tree ? ["export", "print", "open", "delete"] : runtime.standardMeasureUnits ? ["open"]
            : runtime.dockGridExcel && templateBar.props?.exportTable === list.id ? ["export"] : [],
          exportRequiresRows: listLayout.list[movementGridLayout] === true,
        })}
        <TemplateShellCommands barId={templateBar.id} pageButtons={pageButtons}>{listView}</TemplateShellCommands>
      </> : listView(pageButtons)}
    </div>;
  }
  return <div className="tenant-custom-page-content" ref={contentRef}>
    {showTitle && <div className="list-v2 tenant-custom-page-title">
      <ListPageHeader listTitle={!recordTitle && components.some((component) => component.type === "dataTable")
        && !components.some((component) => component.type === "formCard" || component.type === "recordHeader")}
        title={pageTitle || page.name} description={page.description || undefined} count={titleCount}>{legacyLink}</ListPageHeader>
    </div>}
    {runtime && bar && conditionHolds(bar.props.visibleWhen, scope, true) && <PageActionCommands barProps={bar.props} runtime={runtime} page={page} token={token} flat={flat}
      loadIds={loadIds} onStatus={setActionStatus} onBusy={setActionBusy} busy={actionBusy} rootRef={contentRef} />}
    {viewModeStrip}
    {usesOperations && erpOperations.error && <QueryError message={`ERP işlem kataloğu yüklenemedi: ${erpOperations.error}`} />}
    {components.filter((component) => !tabOwned.has(component.id) && !dialogOwned.has(component.id) && !rowOwned.has(component.id) && !headerOwned.has(component.id))
      .map((component) => renderComponent(component, page.forms ?? [], token, page.code, runtime))}
  </div>;
}

/**
 * `{{sayfa.genis}}`: içerik alanı en az bu kadar (px) geniş. Eski Stok Kartları gibi liste ekranları detay panelini yalnız
 * bu genişlikte kendiliğinden açar (liste varsayılan sütunlarıyla panelin yanında kaydırmasız sığar).
 */
export const WIDE_PAGE = 1440;

/** Başlıkta kayıt sayısını kapatan `titleCount` değeri (Studio anahtarı). */
export const TITLE_COUNT_OFF = "off";

/** İşlem çubuğunun `titleCount` bağlaması sayıya çözülürse başlığın yanındaki kayıt sayısı; boş/sayı değilse gösterilmez. */
/** Sil komutunun varsayılan onay başlığı (`deleteConfirmText` yoksa ya da bütün bağlamaları boşsa). */
export const BAR_DELETE_CONFIRM = "Kayıt silinsin mi?";

/**
 * İşlem Çubuğu Sil onayının başlığı: `deleteConfirmText` tıklama anındaki kapsamla çözülür (ör. "{{liste.seciliSatir.code}} ·
 * {{liste.seciliSatir.name}} cari kartı silinsin mi?"). Metin yoksa ya da bağlamalarının hiçbiri çözülmediyse genel başlık kalır.
 */
export function barDeleteConfirmTitle(raw: unknown, scope: PageScope): string {
  const template = textValue(raw).trim();
  if (!template) return BAR_DELETE_CONFIRM;
  return bindingsAllEmpty(template, scope) ? BAR_DELETE_CONFIRM : interpolate(template, scope).trim() || BAR_DELETE_CONFIRM;
}

export function pageTitleCount(raw: unknown, scope: PageScope): number | null {
  const template = textValue(raw);
  if (!template) return null;
  const text = interpolate(template, scope).trim();
  const value = text === "" ? NaN : Number(text);
  return Number.isFinite(value) ? value : null;
}

/** İşlem çubuğu (iç içe bileşenler dahil) olan sayfa. */
const hasActionBar = (list: ComponentDefinition[]): boolean => list.some((component) => component.type === "actionBar" || hasActionBar(component.children ?? []));

/** Sorgu durumlarındaki ERP doğrulama hatalarını (parametre adına göre) `{{<giriş>.value}}` bağlamasıyla giriş adlarına eşler. */
function operationInputErrors(queries: PageQueryDefinition[], states: Record<string, QueryState>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const query of queries) {
    const errors = states[query.name]?.fieldErrors;
    if (!errors) continue;
    const byLower = new Map(Object.entries(errors).map(([name, message]) => [name.toLowerCase(), message]));
    for (const parameter of query.parameters) {
      const message = byLower.get(parameter.name.toLowerCase());
      const input = bindingPath(parameter.binding)?.match(/^([A-Za-z_][A-Za-z0-9_]*)\.value$/)?.[1];
      if (message && input) result[input] = message;
    }
  }
  return result;
}

type StandardListWorkspace = "customers" | "inventory-stock" | "standard-list";
const STANDARD_WORKSPACE_WIDTHS: Record<Exclude<StandardListWorkspace, "standard-list">, Record<string, number>> = {
  customers: { code: 100, name: 224, groupName: 146, type: 104, currencyCode: 74, paymentTermDays: 76, taxNumber: 122, isActive: 82 },
  "inventory-stock": { "balance.code": 109, "balance.name": 235, "stockItem.category": 138,
    "balance.quantityOnHand": 124, "balance.availableQuantity": 123, "balance.minimumStock": 101, status: 106 },
};
const FLAT_STANDARD_LIST_KEYS = new Set(["customers", "inventory-stock"]);

type TenantCustomPageProps = {
  purchaseRequestTab?: PurchaseRequestTab;
  purchaseFormSeed?: Record<string,Record<string,unknown>>;
  code?: string; previewId?: string; token: string;
  /** System mode: the page key of a built-in screen whose firm design or standard is served by `/api/system-pages`. */
  systemScreenKey?: string;
  /** The workspace tab the page lives in when it is not the screen's own key (an alias key such as `customer-edit`). */
  tabKey?: string;
  onOpenLegacy?: () => void;
  /** Studio tuvali: belge kalıbında çizilecek örnek belgenin durumu (Taslak, Onaylı, Sevk edildi…). */
  belgePreviewState?: string | null;
  /** Called on a 404 in system mode (stale runtime map) instead of showing an error. */
  onSystemPageMissing?: () => void;
  onInlineGridDirty?: (dirty: boolean) => void;
  manufacturingSalesDraft?: ProductionDraft;
};

export default function TenantCustomPage({ code, previewId, token, systemScreenKey, tabKey: aliasTabKey, onOpenLegacy, onSystemPageMissing, onInlineGridDirty, manufacturingSalesDraft, purchaseRequestTab, purchaseFormSeed, belgePreviewState = null }: TenantCustomPageProps) {
  const [page, setPage] = useState<PublishedPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [titleOverride, setTitleOverride] = useState<string | null>(null);
  // Kaydı adlandıran (bağlamalı) başlık: çalışma sekmesinin adı ve sayfa yolu olur.
  const [recordTitle, setRecordTitle] = useState<string | null>(null);
  // The router passes inline callbacks; keep them out of the load effect's dependencies.
  const onMissingRef = useRef(onSystemPageMissing);
  onMissingRef.current = onSystemPageMissing;
  // A system page (published or a Studio draft preview) lives in its built-in screen's tab.
  const tabKey = (systemScreenKey && aliasTabKey) || (systemScreenKey ?? (previewId ? `custom-page-preview:${previewId}` : code ? `custom-page:${code}` : undefined));
  const pageParams = usePageParams(tabKey);
  // Görünen bağlamalı `pageTitle` başlığı (düzenlenen kaydın adı) çalışma sekmesinin adı ve sayfa yolu olur. Sabit başlıkta
  // (ör. yeni kartta "Yeni cari kart"), başlık yokken ya da sayfa kapanınca sekme sabit adında kalır ("Yeni Cari Kart").
  useEffect(() => {
    if (!tabKey) return;
    setWorkspacePageTitle(tabKey, recordTitle ?? (purchaseRequestTab ? String(purchaseRequestTab.record.code) : manufacturingSalesDraft ? "Siparişe üretim emri" : null));
    return () => setWorkspacePageTitle(tabKey, null);
  }, [tabKey, recordTitle, manufacturingSalesDraft, purchaseRequestTab]);
  const onPageTitle = useCallback((title: string | null, fromRecord: boolean) => {
    setTitleOverride(title);
    setRecordTitle(fromRecord ? title : null);
  }, []);
  // Sekme başka parametrelerle yeniden açıldı (ör. başka bir kayıt): sayfa gövdesi baştan kurulur, yazılanlar ve sonuçlar taşınmaz.
  // Kayıt kartı kaydedilip temizlenince (ya da yeniden açılınca) gövde baştan kurulur; bildirimi yeni gövdeye taşınır.
  const [restart, setRestart] = useState<{ count: number; status: ActionStatus | null }>({ count: 0, status: null });
  const onRestart = useCallback((status: ActionStatus | null) => setRestart((current) => ({ count: current.count + 1, status })), []);
  // Taşınan bildirim yalnız yeni gövdenin ilk durumudur: sonraki yeniden kurulumlara (başka kayıt) geçmez.
  useEffect(() => { if (restart.status) setRestart((current) => ({ ...current, status: null })); }, [restart.status]);
  const paramKeys = useRef(new WeakMap<object, number>());
  const paramCounter = useRef(0);
  let paramKey = paramKeys.current.get(pageParams);
  if (paramKey === undefined) { paramKey = ++paramCounter.current; paramKeys.current.set(pageParams, paramKey); }

  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setPage(null);
    const endpoint = previewId
      ? `/api/custom-pages/${encodeURIComponent(previewId)}/preview`
      : systemScreenKey
        ? `/api/system-pages/${encodeURIComponent(systemScreenKey)}/published`
        : `/api/custom-pages/${encodeURIComponent(code || "")}/published`;
    let missing = false;
    // api() maps every 403 to a generic text; the published endpoint's own 403 message
    // ("Bu sayfayı görüntüleme yetkiniz yok.") travels on the error as serverError.
    void api<PublishedPage>(endpoint, token)
      .catch((cause: unknown) => {
        const failure = cause as Error & { status?: number; serverError?: string };
        if (systemScreenKey && !previewId && failure.status === 404) { missing = true; throw cause; }
        throw failure.status === 403 && failure.serverError ? new Error(failure.serverError) : cause;
      })
      .then((result) => {
        if (!active) return;
        const definition = JSON.parse(result.definitionJson) as { schemaVersion?: unknown; components?: unknown };
        if ((definition.schemaVersion !== 1 && definition.schemaVersion !== 2) || !Array.isArray(definition.components)) throw new Error("Yayımlanan sayfa tanımı geçersiz.");
        setPage(result);
      })
      .then(() => { if (active) setLoading(false); }, (cause: unknown) => {
        if (!active) return;
        // Stale map: stay in the loading state while the router falls back to the legacy screen.
        if (missing) { onMissingRef.current?.(); return; }
        setError((cause as Error).message || "Sayfa yüklenemedi.");
        setLoading(false);
      });
    return () => { active = false; };
  }, [code, previewId, systemScreenKey, token]);

  const legacyLink = onOpenLegacy
    ? <button type="button" className="link-button system-page-legacy-link" onClick={onOpenLegacy}>Eski ekranda aç</button>
    : null;
  if (loading) return <WorkspacePageLoading />;
  if (error || !page) return <div className="tenant-custom-page-state tenant-custom-page-error" role="alert"><AlertCircle size={18} /><span>{error || "Yayımlanmış sayfa bulunamadı."}</span>{legacyLink}</div>;

  let components: ComponentDefinition[] = [];
  let queryDefinitions: ReturnType<typeof readPageQueries> = [];
  let isV2 = false;
  let pageTemplate: PageTemplate | null = null;
  const standardLedger = systemScreenKey === "customer-ledger" && page.source === "standard" && !previewId;
  const standardPaymentTerms = systemScreenKey === "customer-payment-terms" && page.source === "standard" && !previewId;
  try {
    const definition = JSON.parse(page.definitionJson) as { schemaVersion?: unknown; components?: ComponentDefinition[]; queries?: unknown };
    pageTemplate = readPageTemplate(definition);
    components = Array.isArray(definition.components) ? definition.components : [];
    if (standardLedger && components.some((item) => item.id === "cariSecimi" && item.type === "input" && item.props?.inputType === "lookup")) {
      components = components.map((item) => item.id === "cariSecimi" && item.type === "input"
        ? { ...item, [customerLedgerPresentation]: "picker" }
        : item.id === "secimIpucu" && item.type === "alert"
          ? { ...item, [customerLedgerPresentation]: "empty" }
          : item.id === "liste" && item.type === "dataTable"
            ? { ...item, props: { ...item.props,
                valueLabels: [...(Array.isArray(item.props?.valueLabels) ? item.props.valueLabels : []), "sourceType:StandaloneSupplierPayment=Serbest ödeme"] },
                [customerLedgerPresentation]: "document-links" } : item);
    }
    isV2 = definition.schemaVersion === 2;
    if (isV2) queryDefinitions = readPageQueries(definition);
    if (systemScreenKey === "sales-orders" && page.source === "standard" && !previewId && isV2 && pageTemplate?.name === "list") {
      components = adaptSalesOrderList(components, queryDefinitions);
    }
    if (systemScreenKey === "sales-customer-requests" && page.source === "standard" && !previewId && isV2 && pageTemplate?.name === "list") {
      ({ components, queryDefinitions } = adaptSalesRequestCustomerFilter(components, queryDefinitions));
    }
    if (systemScreenKey === "sales-purchase-receipts" && !previewId && isV2 && pageTemplate?.name === "list") {
      const capability = page.source === "standard" ? { document: true, filters: true }
        : canonicalReceiptCopy(components, definition.queries);
      if (capability.document) components = components.map((item) => item.id === "belgePenceresi"
        ? { ...item, [receiptDocumentRoute]: true } : item);
      if (capability.filters) ({ components, queryDefinitions } = adaptReceiptList(components, queryDefinitions));
    }
    if (systemScreenKey === "sales-quotes" && page.source === "standard" && !previewId && isV2 && pageTemplate?.name === "list") {
      ({ components, queryDefinitions } = adaptQuoteWaitingFilter(components, queryDefinitions));
    }
    if (systemScreenKey === "inventory-stock-movements" && page.source === "standard" && !previewId && isV2 && pageTemplate?.name === "list"
      && queryDefinitions.some((query) => query.id === "gecmis" && query.operation === "stok.hareket.gecmisi")) {
      // Local previews can receive the older published standard from the live API. Leave tenant overrides intact.
      components = components.filter((item) => item.id !== "secimIpucu").map((item) => {
        if (item.id === "suzgec" && item.type === "filterBar" && item.props?.table === "liste"
          && queryDefinitions.some((query) => query.id === "stokBakiyeleri" && query.kind === "read" && query.operation === "stok.bakiye.sayfa"))
          return { ...item, [movementStockFilter]: true };
        if (item.id !== "liste" || item.type !== "dataTable" || item.props?.query !== "gecmis") return item;
        const columns = stringList(item.props.columns).filter((code) => code !== "documentCode");
        columns.splice(columns.indexOf("entryDate") + 1, 0, "documentCode");
        return { ...item, [movementGridLayout]: true, props: {
          ...item.props, visibleWhen: undefined, columns,
          columnLabels: [...stringList(item.props.columnLabels).filter((label) => !label.startsWith("documentCode=")), "documentCode=" + MOVEMENT_VOUCHER_LABEL],
        } };
      });
    }
    if (standardPaymentTerms && isV2 && pageTemplate?.name === "list")
      components = restoreStandardPaymentTermRowActions(components, queryDefinitions)
        .map(item => isPaymentTermsList(item) ? {
          ...item,
          [paymentTermRowActionsMenu]: true as const,
          props: { ...item.props, ...(queryDefinitions.some(q => q.id === "sil" && q.kind === "delete" && q.operation === "tanim.vade.sil")
            ? { bulkDeleteQuery: "sil" } : {}) },
        } : item);
  } catch { return <div className="tenant-custom-page-state tenant-custom-page-error" role="alert">Sayfa tanımı okunamadı.{legacyLink}</div>; }

  if (!previewId && page.source === "standard" && page.code === "@crm-opportunities" && isV2 && pageTemplate?.name === "list"
    && queryDefinitions.some(query=>query.id === "sil" && query.kind === "delete" && query.operation === "crm.firsat.sil")) components = completeCrmOpportunityMenu(components);

  if (!previewId && page.source === "standard" && page.code === "@sales-requests") {
    components = components.map(item => item.id === "acDugmesi" && item.props?.dialogId === "talepDetayPenceresi"
      ? { ...item, props: { ...item.props, text: "Görüntüle" } } : item);
    if (!purchaseRequestTab && page.rights?.update === true && components.some(item => item.id === "liste")) {
      components = components.map(item => item.id === "liste" ? { ...item, props: { ...item.props,
        purchaseRequestRowActions: true, rowActions: [...new Set([...stringList(item.props?.rowActions).flatMap(id => id === "acDugmesi" ? [id, "purchaseRequestEditAction"] : [id])])] } } : item);
      components = [...components, { id: "purchaseRequestEditAction", name: "purchaseRequestEditAction", type: "button",
        props: { text: "Düzenle", icon: "edit", actionType: "erpPage", pageKey: "purchase-request-edit", target: "newTab",
          params: ["id={{liste.seciliSatir.id}}"], disabledWhen: "liste.seciliSatir.id == null || liste.seciliSatir.status != 'Submitted' || liste.seciliSatir.purchaseOrderId != null || liste.seciliSatir.quoteCount > 0",
          disabledReason: "Yalnızca onay bekleyen ve bağlantısız talepler düzenlenebilir.", slot: "rowActions" } }];
    }
  }
  const requestedPurchaseForm = purchaseFormOf(tabKey);
  if (requestedPurchaseForm && (page.source !== "standard" || systemScreenKey !== requestedPurchaseForm.screen || !components.some(item=>item.id===requestedPurchaseForm.dialog && item.type==="dialog")))
    return <div className="panel" role="alert">Standart satınalma kayıt formu bulunamadı.</div>;
  if (purchaseRequestTab && (page.source !== "standard" || page.code !== "@sales-requests" || tabKey !== PURCHASE_REQUEST_VIEW_PAGE
    || !components.some(item => item.id === "talepDetayPenceresi" && item.type === "dialog"))) {
    return <div className="panel" role="alert">Standart satınalma talebi görünümü bulunamadı.</div>;
  }

  if (manufacturingSalesDraft) {
    const save = queryDefinitions.find(query => query.id === "olustur" && query.kind === "insert" && query.operation === PRODUCTION_CREATE_OPERATION);
    const bound = new Map(save?.parameters.map(parameter => [parameter.name, parameter.binding]));
    const lockedValues = new Map<string, string>([
      ["uretimTuru", "SalesOrder"],
      ["siparis", manufacturingSalesDraft.orderId],
      ["siparisSatiri", String(manufacturingSalesDraft.line.lineNumber)],
      ["recete", manufacturingSalesDraft.recipe.id],
    ]);
    if (systemScreenKey !== "manufacturing-order-create" || !tabKey || manufacturingSalesDraftId(tabKey) !== manufacturingSalesDraft.orderId
      || page.source !== "standard" || previewId || !isV2 || pageTemplate?.name !== "record" || page.rights?.view !== true || page.rights?.insert !== true
      || bound.get("sourceSalesOrderId") !== "{{siparis.value}}" || bound.get("sourceSalesOrderLineNumber") !== "{{siparisSatiri.value}}"
      || bound.get("billOfMaterialId") !== "{{recete.value}}" || bound.get("plannedQuantity") !== "{{miktar.value}}"
      || ![...lockedValues.keys(), "miktar"].every(id => components.some(item => item.id === id && item.name === id && item.type === "input")))
      return <div role="alert" className="tenant-custom-page-state">Siparişe bağlı üretim taslağı için standart üretim emri formu ve kayıt yetkisi gerekli.</div>;
    queryDefinitions = queryDefinitions.filter(query => !["receteler", "siparisler", "siparisSatirlari"].includes(query.id));
    // Populate the native form's original bindings; the verified source and recipe remain immutable for this handoff.
    components = components.filter(item => item.id !== "siparisKarti").map(item => {
      const value = lockedValues.get(item.id);
      if (value !== undefined) return { ...item, props: { inputType: item.id === "siparisSatiri" ? "number" : "text", hidden: true, defaultValue: value, slot: "field" } };
      if (item.id === "miktar") return { ...item, props: { ...item.props, defaultValue: "" } };
      if (item.id === "sekme") return { ...item, props: { ...item.props, tabs: stringList(item.props?.tabs).filter(tab => !tab.endsWith("=siparisKarti")) } };
      if (item.id === "komutlar") return { ...item, props: { ...item.props, saveAndNew: false, newAction: undefined, newPageCode: undefined,
        hiddenCommands: [...new Set([...stringList(item.props?.hiddenCommands), "new"])] } };
      return item;
    });
  }

  if (isV2 && pageTemplate?.name === "belge") {
    // Belge kalıbı: veri modelin uçlarından gelir; ek eylemler ve üst/alt bileşenler sayfanın kendi sorgularıyla çizilir.
    const belgeLayout = layoutDocumentTemplate(components);
    const orderId = typeof pageParams.id === "string" && pageParams.id ? pageParams.id : null;
    const extra = (part: ComponentDefinition[]) => <PageBody key={`${page.id}:${page.revision}:${paramKey}:${part.map((c) => c.id).join(",")}`}
      page={page} components={part} queryDefinitions={queryDefinitions} isV2 pageTemplate={null} token={token} previewId={previewId}
      tabKey={tabKey} pageParams={pageParams} legacyLink={null} />;
    if (pageTemplate.document === "muhasebe.fis") return <main className={`tenant-custom-page${previewId ? " is-preview" : ""}`}>
      <JournalVoucherTemplate key={`${page.id}:${page.revision}`} document={pageTemplate.document} layout={belgeLayout} token={token} orderId={orderId}
        isPreview={!!previewId} previewState={belgePreviewState} title={titleOverride || page.name} tabKey={tabKey}
        renderExtra={(part) => extra(part.filter((c) => !(BELGE_PARTS as readonly string[]).includes(c.type)))} />
    </main>;
    if (pageTemplate.document === "uretim.recete") return <main className={`tenant-custom-page${previewId ? " is-preview" : ""}`}>
      <ManufacturingRecipeDocument id={orderId} token={token} onSaved={(id) => { if (tabKey) setPageParams(tabKey, { ...pageParams, id }); }} />
    </main>;
    return <main className={`tenant-custom-page${previewId ? " is-preview" : ""}`}>
      {previewId && !belgePreviewState && <div className="tenant-custom-page-preview-banner" role="status"><strong>Studio taslak önizlemesi</strong><span>Bu taslak henüz yayımlanmadı; ERP kullanıcılarının aktif sayfasını değiştirmez.</span></div>}
      <DocumentTemplate key={`${page.id}:${page.revision}`} document={pageTemplate.document} layout={belgeLayout} token={token} orderId={orderId}
        isPreview={!!previewId} previewState={belgePreviewState} title={page.name}
        readOnly={!previewId && systemScreenKey === "sales-order-document" && pageTemplate.document === "satis.siparis"
          && pageParams[VIEW_MODE_PARAM] === VIEW_MODE_VALUE}
        salesRequestId={orderId ? null : pageParams.salesRequestId || null}
        counterPurchaseSourceId={!orderId && !previewId && page.source === "standard" && page.rights?.insert === true ? pageParams[COUNTER_PURCHASE_SOURCE_PARAM] : undefined}
        counterPurchaseTab={tabKey && !previewId && page.source === "standard" ? tabKey : undefined}
        createSupplierId={!orderId && !previewId && page.source === "standard" && page.rights?.insert === true ? pageParams.createSupplierId || null : null}
        createCustomerId={!orderId && !previewId && page.source === "standard" && page.rights?.insert === true ? pageParams.customerId || null : null}
        onRecordTitle={(code) => onPageTitle(code, code !== null)}
        onSaved={(id) => { if (tabKey) { const { salesRequestId: _used, createSupplierId: _supplier, customerId: _customer, ...kept } = pageParams; setPageParams(tabKey, { ...kept, id }); } }}
        onOpenDocument={(pageKey, id) => openWorkspacePage({ page: pageKey, params: pageKey === "customer-create" ? { customerId: id } : pageKey === "sales-customer-requests" ? { requestId: id } : { id }, replace: false, ...(tabKey ? { from: tabKey } : {}) })}
        renderExtra={(part) => extra(part.filter((c) => !(BELGE_PARTS as readonly string[]).includes(c.type)))} />
    </main>;
  }

  const customRecordEditor = isV2 && pageTemplate?.name === "record" && hasRecordSlot(components)
    && pageParams[VIEW_MODE_PARAM] !== VIEW_MODE_VALUE
    && queryDefinitions.some((query) => (query.kind === "insert" || query.kind === "update") && page.rights?.[query.kind] === true);
  const allowPublishedPageWidgets = code && !systemScreenKey && !previewId && !customRecordEditor;
  const adaptDeliveryOverride = !previewId && isV2 && pageTemplate?.name === "list" && systemScreenKey === "sales-deliveries"
    && page.source === "override" && page.code === "@sales-deliveries" && compatibleDeliveryListOverride(components);
  return <main className={`tenant-custom-page${previewId ? " is-preview" : ""}`} data-system-screen={systemScreenKey === "customer-ledger" || systemScreenKey === "crm-opportunities" || systemScreenKey === "sales-invoices" ? systemScreenKey : undefined} data-ledger-standard={standardLedger ? "" : undefined}
    data-hr-leave-filters={systemScreenKey === "hr-leave-requests" && page.source === "standard" && !previewId && pageTemplate?.name === "list" ? "" : undefined}
    data-attendance-filters={systemScreenKey === "hr-attendance" && !previewId && isV2 && pageTemplate?.name === "list" ? "" : undefined}
    data-personnel-list-filters={systemScreenKey === "hr-employees" && page.source === "standard" && !previewId && pageTemplate?.name === "list" ? "" : undefined}
    data-cost-variance-filters={systemScreenKey === "manufacturing-cost-variance" && page.source === "standard" && !previewId && pageTemplate?.name === "list" ? "" : undefined}
    data-payment-terms-standard={standardPaymentTerms && pageTemplate?.name === "list" ? "" : undefined}
    data-vat-rates-standard={systemScreenKey === "inventory-vat-rates" && page.source === "standard" && !previewId && pageTemplate?.name === "list" ? "" : undefined}
    data-flat-standard-list={(page.source === "standard" || adaptDeliveryOverride) && !previewId && systemScreenKey && isV2
      && pageTemplate?.name === "list" && hasListSlot(components)
      ? FLAT_STANDARD_LIST_KEYS.has(systemScreenKey) ? systemScreenKey : "standard-list"
      : undefined}>
    {allowPublishedPageWidgets && <WorkspaceCustomPageWidgets />}
    {previewId && <div className="tenant-custom-page-preview-banner" role="status"><strong>Studio taslak önizlemesi</strong><span>Bu taslak henüz yayımlanmadı; ERP kullanıcılarının aktif sayfasını değiştirmez.</span></div>}
    {!(isV2 && (hasActionBar(components) || (pageTemplate?.name === "list" && hasListSlot(components)) || (pageTemplate?.name === "record" && hasRecordSlot(components)) || (pageTemplate?.name === "free" && hasFreeSlot(components)))) && <header className="tenant-custom-page-header"><span className="tenant-custom-page-icon"><LayoutTemplate size={20} /></span><div><h1>{titleOverride || page.name}</h1>{page.description && <p>{page.description}</p>}</div>{legacyLink}</header>}
    <PageBody key={`${page.id}:${page.revision}:${page.source === "standard" && (systemScreenKey === PURCHASE_QUOTE_SCREEN || systemScreenKey === PURCHASE_DELIVERY_SCREEN || systemScreenKey === EMPLOYEE_LEAVE_PAGE) ? JSON.stringify(Object.entries(pageParams).filter(([name]) => name !== PURCHASE_QUOTE_PARTY_PARAM && name !== PURCHASE_DELIVERY_PARTY_PARAM && name !== EMPLOYEE_LEAVE_DRAFT)) : paramKey}:${restart.count}`} initialStatus={restart.status} onRestart={onRestart} page={page} components={components} queryDefinitions={queryDefinitions} isV2={isV2} pageTemplate={pageTemplate} token={token} previewId={previewId} systemScreenKey={systemScreenKey} tabKey={tabKey} pageParams={pageParams} legacyLink={legacyLink} onTitle={onPageTitle} adaptDeliveryOverride={adaptDeliveryOverride} onInlineGridDirty={onInlineGridDirty} manufacturingSalesDraft={manufacturingSalesDraft} purchaseRequestTab={purchaseRequestTab} purchaseFormSeed={purchaseFormSeed} />
  </main>;
}
