import { purchaseFormOf } from "./request-create/purchaseFormNavigation";
import { PAYMENT_INSTRUMENT_CREATE } from "./payment-instruments/paymentInstrumentCreateNavigation";
import { WORK_CENTER_VIEW } from "./manufacturing/workCenterView";
import { WorkspacePageLoading } from "./shell/WorkspacePageLoading";
import { requestCreateKind, SALES_REQUEST_EDIT_PAGE, SALES_REQUEST_VIEW_PAGE, PURCHASE_REQUEST_EDIT_PAGE, PURCHASE_REQUEST_VIEW_PAGE } from "./request-create/requestCreateNavigation";
import { lazy } from "react";
import type { Locale } from "./WorkspaceComponents";
import type { ModuleMenuSelection } from "./ModuleMarketplacePage";
import type * as AppTypes from "./erp-types";
import type { SystemPageMap } from "./system-pages/useSystemPageMap";
import { canBeSystemPage, canBeSystemPageAlias, HR_EMPLOYEE_VIEW_TAB } from "./system-pages/systemPageKeys";
import { manufacturingSalesDraftId } from "./manufacturing/manufacturingSalesDraft";
import { projectIdFromPage } from "./operational-projects/projectWorkspace";
import { recordIdOf, requestClosePage, setPageParams, usePageParams } from "./pageNavigation";
import { useEffect } from "react";
import { LegacyScreenBar } from "./system-pages/LegacyScreenBar";
import { systemPreviewFor } from "./workspace-storage";
import { settingsCategoryForRoute } from "./workspace-settings/settingsRoutes";

const PurchaseDeliveryNotesPage = lazy(
  () => import("./PurchaseDeliveryNotesPage"),
);
const CustomersPage = lazy(() =>
  import("./CustomersPage").then((module) => ({
    default: module.CustomersPage,
  })),
);
const CustomerLedgerPage = lazy(() => import("./CustomerLedgerPage"));
const CustomerReportsPage = lazy(() => import("./CustomerReportsPage").then((module) => ({ default: module.CustomerReportsPage })));
const ModuleMarketplacePage = lazy(() => import("./ModuleMarketplacePage"));
const TenantModuleScreen = lazy(() =>
  import("./ModuleMarketplacePage").then((module) => ({
    default: module.TenantModuleScreen,
  })),
);
const CustomMenusPage = lazy(() => import("./CustomMenusPage"));
const TenantCustomPage = lazy(() => import("./TenantCustomPage"));
const CustomFormsPage = lazy(() => import("./CustomFormsPage"));
const WorkflowPage = lazy(() => import("./WorkflowPage"));
const BusinessRulesPage = lazy(() => import("./BusinessRulesPage"));
const ReportsPage = lazy(() => import("./ReportsPage"));
const ReadyReportsPage = lazy(() => import("./ReadyReportsPage"));
const CustomListsPage = lazy(() => import("./CustomListsPage"));
const CrmOpportunitiesPage = lazy(() => import("./CrmOpportunitiesPage"));
const ManufacturingRecipesPage = lazy(
  () => import("./ManufacturingRecipesPage"),
);
const ManufacturingWorkCentersPage = lazy(
  () => import("./ManufacturingWorkCentersPage"),
);
const ManufacturingSetupFamiliesPage = lazy(() => import("./ManufacturingSetupFamiliesPage"));
const ManufacturingQualityPage = lazy(() => import("./ManufacturingQualityPage"));
const ManufacturingWorkCenterCreatePage = lazy(
  () => import("./ManufacturingWorkCenterCreatePage"),
);
const ManufacturingOrdersPage = lazy(() => import("./ManufacturingOrdersPage"));
const ManufacturingOrderCreatePage = lazy(() => import("./ManufacturingOrderCreatePage"));
const ManufacturingSalesDraftPage = lazy(() => import("./manufacturing/ManufacturingSalesDraftPage"));
const ManufacturingMrpPage = lazy(() => import("./ManufacturingMrpPage"));
const ManufacturingCapacityPage = lazy(() => import("./ManufacturingCapacityPage"));
const ManufacturingOperationsPage = lazy(() => import("./ManufacturingOperationsPage"));
const ManufacturingCompletionsPage = lazy(() => import("./ManufacturingCompletionsPage"));
const ManufacturingOeePage = lazy(() => import("./ManufacturingOeePage"));
const ManufacturingCostVariancePage = lazy(
  () => import("./ManufacturingCostVariancePage"),
);
const FixedAssetsPage = lazy(() => import("./FixedAssetsPage"));
const CommercialContractsPage = lazy(() => import("./CommercialContractsPage"));
const IntegrationQueuePage = lazy(() => import("./IntegrationQueuePage"));
const HumanResourcesPage = lazy(() => import("./HumanResourcesPage"));
const TenantOperationalSettingsPage = lazy(
  () => import("./TenantOperationalSettingsPage"),
);
const TenantLicensePage = lazy(() => import("./TenantLicensePage"));
const PaymentInstrumentsPage = lazy(() => import("./PaymentInstrumentsPage"));
const PaymentInstrumentCreatePage = lazy(() => import("./payment-instruments/PaymentInstrumentCreatePage"));
const ForeignTradePage = lazy(() => import("./ForeignTradePage"));
const ForeignTradeReportsPage = lazy(() => import("./ForeignTradeReportsPage"));
const WarehouseLocationsPage = lazy(() => import("./WarehouseLocationsPage"));
const InventoryTrackingPage = lazy(() => import("./InventoryTrackingPage"));
const InventoryStockCountPage = lazy(() => import("./InventoryStockCountPage"));
const InventoryMovementsPage = lazy(() => import("./InventoryMovementsPage"));
const FinanceBudgetPage = lazy(() => import("./FinanceBudgetPage"));
const DirectCashBudgetPage = lazy(() => import("./DirectCashBudgetPage"));
const FinanceAccountsPage = lazy(() => import("./FinanceAccountsPage"));
const BankStatementsPage = lazy(() => import("./BankStatementsPage"));
const CashFlowPage = lazy(() => import("./CashFlowPage"));
const FxSettingsPage = lazy(() => import("./FxSettingsPage"));
const LedgerOverviewPage = lazy(() => import("./LedgerOverviewPage"));
const FxExposurePage = lazy(() => import("./FxExposurePage"));
const MaturityTrackingPage = lazy(() => import("./MaturityTrackingPage"));
const CreditFacilitiesPage = lazy(() => import("./CreditFacilitiesPage"));
const FinancingInstitutionsPage = lazy(() => import("./credit-facilities/FinancingInstitutionsPage"));
const BuiltInScreenViewsPage = lazy(() => import("./BuiltInScreenViewsPage"));
const SalesPromotionsPage = lazy(() => import("./SalesPromotionsPage"));
const SalesDistributionPage = lazy(() => import("./SalesDistributionPage"));
const SalesQuotesPage = lazy(() => import("./SalesQuotesPage"));
const PurchaseInvoiceEntryScreenPage = lazy(
  () => import("./PurchaseInvoiceEntryScreenPage"),
);
const SalesRequestsPage = lazy(() => import("./SalesRequestsPage"));
const PurchaseSupplierQuotesScreenPage = lazy(
  () => import("./PurchaseSupplierQuotesScreenPage"),
);
const SalesOrdersPage = lazy(() => import("./SalesOrdersPage"));
const RetailQuickSalePage = lazy(() => import("./RetailQuickSalePage"));
const SalesInvoicesPage = lazy(() => import("./SalesInvoicesPage"));
const SalesDeliveriesScreenPage = lazy(
  () => import("./SalesDeliveriesScreenPage"),
);
const SupplierOrdersPage = lazy(() => import("./SupplierOrdersPage"));
const PurchaseInvoicesPage = lazy(() => import("./PurchaseInvoicesPage"));
const PurchaseInvoiceViewPage = lazy(() => import("./purchasing/PurchaseInvoiceViewPage"));
const PurchaseReceiptViewPage = lazy(() => import("./purchasing/PurchaseReceiptViewPage"));
const SalesInvoiceViewPage = lazy(() => import("./sales/SalesInvoiceViewPage"));
const PurchaseReceiptsPage = lazy(() => import("./PurchaseReceiptsPage"));
const SalesReturnsPage = lazy(() => import("./SalesReturnsPage"));
const RequestCreatePage = lazy(() => import("./request-create/RequestCreatePage"));
const PurchaseRequestRecordPage = lazy(() => import("./request-create/PurchaseRequestRecordPage"));
const PurchaseFormPage = lazy(() => import("./request-create/PurchaseFormPage"));
const AccountClosingPage = lazy(() => import("./customers/components/AccountClosingPage"));
const CustomerFreeReceiptPage = lazy(() => import("./customers/components/CustomerFreeReceiptPage"));
const ContractCreatePage = lazy(() => import("./request-create/ContractCreatePage"));
const SalesCustomerRequestsPage = lazy(() => import("./sales-customer-requests/SalesCustomerRequestsPage"));
const SalesRequestRecordPage = lazy(() => import("./sales-customer-requests/SalesRequestRecordPage"));
const PurchaseReturnsPage = lazy(() => import("./PurchaseReturnsPage"));
const SupplierInvoiceDraftsPage = lazy(
  () => import("./SupplierInvoiceDraftsPage"),
);
const OperationalProjectsPage = lazy(() => import("./OperationalProjectsPage"));
const ProjectDetailPage = lazy(() => import("./operational-projects/ProjectDetailPage"));
const InventoryStockPage = lazy(() => import("./InventoryStockPage"));
const InventoryCostPage = lazy(() => import("./InventoryCostPage"));
const InventoryServicesPage = lazy(() => import("./inventory/InventoryServicesPage"));
const InventoryWarehousesPage = lazy(() => import("./InventoryWarehousesPage"));
const InventoryTransfersPage = lazy(() => import("./InventoryTransfersPage"));
const InventoryReportsPage = lazy(() => import("./InventoryReportsPage").then((module) => ({ default: module.InventoryReportsPage })));
const WorkspaceSettingsPage = lazy(() =>
  import("./WorkspaceSettingsPage").then((module) => ({
    default: module.WorkspaceSettingsPage,
  })),
);
const CustomerLocationDefinitionsPage = lazy(() =>
  import("./CustomerLocationDefinitionsPage").then((module) => ({
    default: module.CustomerLocationDefinitionsPage,
  })),
);
const CustomerGroupsPage = lazy(() =>
  import("./CustomerGroupsPage").then((module) => ({
    default: module.CustomerGroupsPage,
  })),
);
const ERPAssistantPage = lazy(() =>
  import("./ERPAssistantPage").then((module) => ({
    default: module.ERPAssistantPage,
  })),
);
const AccessControlPage = lazy(() =>
  import("./AccessControlPage").then((module) => ({
    default: module.AccessControlPage,
  })),
);
const AuditLogPage = lazy(() =>
  import("./AuditLogPage").then((module) => ({ default: module.AuditLogPage })),
);


type ApiRequest = typeof import("./erpApi").api;
type Props = {
  page: string;
  employeeEditorOpen?: boolean;
  token: string;
  tenant: AppTypes.Tenant;
  locale: Locale;
  platformStatus: string;
  selectedModuleMenu: ModuleMenuSelection | null;
  pendingCustomerInvoiceId: string | null;
  initialCustomerSearch: string;
  onOpenSalesInvoice: (id: string) => void;
  onOpenPurchaseInvoices: (supplier: { id: string; name: string }) => void;
  onInitialInvoiceOpened: () => void;
  pendingPurchaseSupplier: { id: string; name: string } | null;
  onInitialSupplierOpened: () => void;
  onNavigate: (page: string, label?: string) => void;
  onNavigateWithinWorkCenters?: (page: string, label?: string) => void;
  onCloseWorkspaceTab?: (page: string) => void;
  onFormDirty?: (page: string, dirty: boolean) => void;
  onLocaleChange: (locale: Locale) => void;
  onThemeChange: (theme: AppTypes.Theme) => void;
  requestApi: ApiRequest;
  onOpenStudio: () => void;
  onDevelopModuleStarter: (template: {
    code: string;
    moduleCode: string;
    name: string;
  }) => void;
};
type RouterProps = Props & {
  /** Runtime map of system pages for the selected tenant; without it every key renders its legacy screen. */
  systemPages?: SystemPageMap;
};

// Keys that are not built-in screens: they never have a system page design.
const nonBuiltInPrefixes = ["custom-page:", "custom-page-preview:", "module:"];
const isBuiltInPageKey = (key: string) => !nonBuiltInPrefixes.some((prefix) => key.startsWith(prefix));

const EmployeeProfileView = lazy(() => import("./human-resources/EmployeeProfileView"));
const WorkCenterReadOnlyPage = lazy(() => import("./manufacturing/components/WorkCenterReadOnlyPage"));
const SupplierPaymentViewPage = lazy(() => import("./customers/components/SupplierPaymentViewPage"));

export function WorkspacePageRouter({ systemPages, ...props }: RouterProps) {
  const key = props.page;
  const createKind = requestCreateKind(key);
  // An alias key (a standard's `aliases`, e.g. customer-edit → customer-create) opens the target's system page in its own tab,
  // with the alias tab's page params. Without the required param (a tab restored after reload) it stays on the legacy screen.
  const aliasMap = systemPages && canBeSystemPageAlias(key) ? systemPages : undefined;
  const aliasParams = usePageParams(aliasMap ? key : undefined);
  const manufacturingSalesOrder = manufacturingSalesDraftId(key);
  if (manufacturingSalesOrder) return <ManufacturingSalesDraftPage key={props.tenant.id + ":" + key} token={props.token} orderId={manufacturingSalesOrder} tabKey={key} />;
  const purchaseForm = purchaseFormOf(key);
  if (purchaseForm) return <PurchaseFormPage key={props.tenant.id + ":" + key} form={purchaseForm} token={props.token}
    onDirty={dirty=>props.onFormDirty?.(key,dirty)} />;
  if (key === PURCHASE_REQUEST_VIEW_PAGE || key === PURCHASE_REQUEST_EDIT_PAGE)
    return <PurchaseRequestRecordPage key={props.tenant.id + ":" + key} mode={key === PURCHASE_REQUEST_EDIT_PAGE ? "edit" : "view"}
      token={props.token} tenantId={props.tenant.id} locale={props.locale} onDirty={(dirty) => props.onFormDirty?.(key, dirty)} />;
  if (key === SALES_REQUEST_VIEW_PAGE || key === SALES_REQUEST_EDIT_PAGE)
    return <SalesRequestRecordPage key={props.tenant.id + ":" + key} mode={key === SALES_REQUEST_EDIT_PAGE ? "edit" : "view"}
      token={props.token} tenantId={props.tenant.id} locale={props.locale} onDirty={(dirty) => props.onFormDirty?.(key, dirty)} />;
  if (key === PAYMENT_INSTRUMENT_CREATE) return <PaymentInstrumentCreatePage token={props.token} tenantId={props.tenant.id}
    role={props.tenant.role} onDirty={dirty => props.onFormDirty?.(key, dirty)} />;
  if (key === "supplier-payment-view") return <SupplierPaymentViewPage key={props.tenant.id} token={props.token} />;
  if (key === "purchase-receipt-view") return <PurchaseReceiptViewPage key={props.tenant.id} token={props.token} />;
  if (key === "purchase-invoice-view") return <PurchaseInvoiceViewPage token={props.token} />;
  if (key === "sales-invoice-view") return <SalesInvoiceViewPage token={props.token} role={props.tenant.role} />;
  if (key === "customer-account-closing") return <AccountClosingPage key={props.tenant.id} token={props.token} tenantId={props.tenant.id} locale={props.locale} onDirty={(dirty) => props.onFormDirty?.(key, dirty)} />;
  if (key === "customer-free-receipt" || key === "supplier-free-payment") return <CustomerFreeReceiptPage key={props.tenant.id} token={props.token}
    tenantId={props.tenant.id} locale={props.locale} outgoing={key === "supplier-free-payment"} onDirty={(dirty) => props.onFormDirty?.(key, dirty)} />;
  if (createKind) {
    const dirty = (value: boolean) => props.onFormDirty?.(key, value);
    return createKind === "contract"
      ? <ContractCreatePage key={props.tenant.id} token={props.token} role={props.tenant.role} locale={props.locale} onDirty={dirty} />
      : <RequestCreatePage key={props.tenant.id + ":" + createKind} kind={createKind} token={props.token} tenantId={props.tenant.id} locale={props.locale} onDirty={dirty} />;
  }
  // The employee view must never fall back to a writable form or replace an open edit tab.
  if (key === HR_EMPLOYEE_VIEW_TAB) {
    if (aliasMap?.status === "loading") return <WorkspacePageLoading locale={props.locale} />;
    const alias = aliasMap?.aliases[key];
    if (alias?.screenKey !== "hr-employee-create" || alias.param !== "employeeId" || !aliasMap?.screens[alias.screenKey]
      || aliasMap.legacy.has(alias.screenKey) || !recordIdOf(aliasParams.employeeId) || aliasParams.mode !== "view")
      return <div className="panel" role="status">Personel kartını görüntülemek için Personel listesinden bir kayıt açın.</div>;
    // Keep tenant overrides on their own existing read-only surface.
    if (aliasMap.screens[alias.screenKey].mode !== "standard") return <TenantCustomPage token={props.token} systemScreenKey={alias.screenKey} tabKey={key} />;
    return <EmployeeProfileView key={props.tenant.id + ":" + aliasParams.employeeId} employeeId={aliasParams.employeeId}
      token={props.token} locale={props.locale} editorOpen={props.employeeEditorOpen === true}
      leavePageEnabled={aliasMap.screens["hr-leave-requests"]?.mode === "standard" && !aliasMap.legacy.has("hr-leave-requests")} />;
  }
  if (aliasMap) {
    if (aliasMap.status === "loading")
      return <WorkspacePageLoading locale={props.locale} />;
    const alias = aliasMap.aliases[key];
    const usable = !!alias && Object.prototype.hasOwnProperty.call(aliasMap.screens, alias.screenKey) && (aliasParams[alias.param] ?? "") !== "";
    if (!alias || !usable) return <LegacyPageRouter {...props} />;
    if (aliasMap.legacy.has(alias.screenKey))
      return (
        <>
          <LegacyScreenBar onBack={() => aliasMap.closeLegacy(alias.screenKey)} />
          <LegacyPageRouter {...props} />
        </>
      );
    return (
      <TenantCustomPage
        token={props.token}
        systemScreenKey={alias.screenKey}
        tabKey={key}
        onOpenLegacy={() => aliasMap.openLegacy(alias.screenKey)}
        onSystemPageMissing={() => aliasMap.dropScreen(alias.screenKey)}
      />
    );
  }
  // Studio's preview of a system page draft opens on the screen's own key, so the workspace shows it as that built-in
  // screen (module menu, breadcrumb, tab title) with the draft in place of the published design or the legacy screen.
  const previewId = isBuiltInPageKey(key) && canBeSystemPage(key) ? systemPreviewFor(key) : undefined;
  if (previewId)
    return <TenantCustomPage token={props.token} systemScreenKey={key} previewId={previewId} />;
  // A key without a standard definition is never in the runtime map, so it need not wait for the map to load.
  if (!systemPages || !isBuiltInPageKey(key) || !canBeSystemPage(key)) return <LegacyPageRouter {...props} />;
  if (systemPages.status === "loading")
    return <WorkspacePageLoading locale={props.locale} />;
  const legacyInvoiceListRetired = key === "sales-purchase-invoices" || key === "sales-invoices";
  if (!legacyInvoiceListRetired && systemPages.legacy.has(key))
    return (
      <>
        <LegacyScreenBar onBack={() => systemPages.closeLegacy(key)} />
        <LegacyPageRouter {...props} />
      </>
    );
  if (Object.prototype.hasOwnProperty.call(systemPages.screens, key))
    return (
      <TenantCustomPage
        token={props.token}
        systemScreenKey={key}
        onInlineGridDirty={key === "inventory-units" ? (dirty) => props.onFormDirty?.(key, dirty) : undefined}
        onOpenLegacy={legacyInvoiceListRetired ? undefined : () => systemPages.openLegacy(key)}
        onSystemPageMissing={() => systemPages.dropScreen(key)}
      />
    );
  return <LegacyPageRouter {...props} />;
}

function LegacyPageRouter({
  page,
  token,
  tenant,
  locale,
  platformStatus,
  selectedModuleMenu,
  pendingCustomerInvoiceId,
  initialCustomerSearch,
  onOpenSalesInvoice,
  onOpenPurchaseInvoices,
  onInitialInvoiceOpened,
  pendingPurchaseSupplier,
  onInitialSupplierOpened,
  onNavigate,
  onNavigateWithinWorkCenters = onNavigate,
  onCloseWorkspaceTab,
  onFormDirty,
  onLocaleChange,
  onThemeChange,
  requestApi,
  onOpenStudio,
  onDevelopModuleStarter,
}: Props) {
  const salesPageProps = {
    token,
    role: tenant.role,
    onNavigate,
    initialInvoiceId: pendingCustomerInvoiceId,
    onInitialInvoiceOpened,
    initialSupplier: pendingPurchaseSupplier,
    onInitialSupplierOpened,
  };
  const projectId = projectIdFromPage(page);
  if (projectId)
    return <ProjectDetailPage key={tenant.id + ":" + projectId} token={token} locale={locale} projectId={projectId} tabKey={page}
      onBack={() => onNavigate("projects")} onClose={() => onCloseWorkspaceTab ? onCloseWorkspaceTab(page) : onNavigate("projects")}
      onDirty={onFormDirty} />;
  if (page === "projects")
    return <OperationalProjectsPage token={token} locale={locale} />;
  if (page === "foreign-trade" || page === "foreign-trade-case")
    return (
      <ForeignTradePage
        token={token}
        role={tenant.role}
        onNavigate={onNavigate}
        recordParamPage={page === "foreign-trade-case" ? page : undefined}
      />
    );
  if (page === "foreign-trade-reports") return <ForeignTradeReportsPage token={token} onNavigate={onNavigate} />;
  if (page === "integrations")
    return <IntegrationQueuePage token={token} requestApi={requestApi} canManageEDocuments={tenant.role === "TenantAdmin"} />;
  if (page === "erp-assistant") return <ERPAssistantPage token={token} />;
  if (page === "screen-views")
    return (
      <BuiltInScreenViewsPage
        token={token}
        role={tenant.role}
        locale={locale}
      />
    );
  if (page === "custom-lists")
    return <CustomListsPage token={token} role={tenant.role} />;
  if (page === "custom-menus")
    return <CustomMenusPage token={token} role={tenant.role} />;
  if (page === "business-rules")
    return <BusinessRulesPage token={token} role={tenant.role} />;
  if (page === "reports")
    return (
      <ReportsPage token={token} role={tenant.role} onNavigate={onNavigate} />
    );
  if (page === "ready-reports") return <ReadyReportsPage token={token} tenantId={tenant.id} locale={locale} onNavigate={onNavigate} />;
  if (page === "workflows")
    return <WorkflowPage token={token} role={tenant.role} />;
  if (page === "custom-forms")
    return <CustomFormsPage token={token} role={tenant.role} />;
  if (page.startsWith("custom-page:"))
    return <TenantCustomPage token={token} code={page.slice("custom-page:".length)} />;
  if (page.startsWith("custom-page-preview:"))
    return <TenantCustomPage token={token} previewId={page.slice("custom-page-preview:".length)} />;
  if (page.startsWith("module:") && selectedModuleMenu)
    return <TenantModuleScreen token={token} selection={selectedModuleMenu} />;
  if (page === "customers" || page === "customer-create" || page === "customer-edit")
    return (
      <CustomersPage
        token={token}
        role={tenant.role}
        initialSearch={initialCustomerSearch}
        initialCreate={page === "customer-create"}
        initialEdit={page === "customer-edit"}
        onNavigate={onNavigate}
        onOpenSalesInvoice={onOpenSalesInvoice}
        onOpenPurchaseInvoices={onOpenPurchaseInvoices}
      />
    );
  if (page === "customer-ledger")
    return <CustomerLedgerPage token={token} />;
  if (page === "customer-balance-report" || page === "customer-aging-report")
    return <CustomerReportsPage token={token} tenantId={tenant.id} report={page === "customer-aging-report" ? "aging" : "balances"} />;
  // Cari kart standardı kapalıysa eski cari formu aynı kayıt kimliğiyle açılır.
  if (page === "customer-card")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="customer-card" noun="Cari kartı" openKey="customer-create" openParam="customerId" createKey="customer-create" />;
  if (page === "crm-opportunities" || page === "crm-opportunity-create")
    return (
      <CrmOpportunitiesPage
        token={token}
        initialCreate={page === "crm-opportunity-create"}
        onNavigate={onNavigate}
      />
    );
  // The legacy screen has no separate create page, card or batch depreciation page; these keys open it.
  if (page === "fixed-assets" || page === "fixed-asset-create" || page === "fixed-asset-card" || page === "fixed-asset-depreciation-run" || page === "fixed-asset-assignments" || page === "fixed-asset-depreciation-report" || page === "fixed-asset-categories")
    return (
      <FixedAssetsPage
        token={token}
        locale={locale}
        recordParamPage={page === "fixed-asset-card" ? page : undefined}
      />
    );
  if (page === "hr-payroll-rule-sets")
    return <HumanResourcesPage key={page} token={token} role={tenant.role} locale={locale} rulesOnly />;
  if (page === "human-resources") {
    const payrollLink = new URLSearchParams(window.location.search);
    const initialSection = payrollLink.get("page") === page && payrollLink.get("section") === "runs" ? "runs" : "compensation";
    return <HumanResourcesPage token={token} role={tenant.role} locale={locale} initialSection={initialSection} onNavigate={onNavigate} />;
  }
  // The hr-* system page keys have no legacy screen of their own: they open the matching tab of the HR screen.
  if (page === "hr-employees" || page === "hr-employee-create")
    return (
      <HumanResourcesPage
        token={token}
        role={tenant.role}
        locale={locale}
        initialSection="employees"
        onNavigate={onNavigate}
        recordParamPage={page === "hr-employee-create" ? page : undefined}
      />
    );
  if (page === "hr-leave-requests")
    return <HumanResourcesPage token={token} role={tenant.role} locale={locale} initialSection="leave" onNavigate={onNavigate} />;
  if (page === "hr-attendance")
    return <HumanResourcesPage token={token} role={tenant.role} locale={locale} initialSection="attendance" onNavigate={onNavigate} />;
  if (page === "hr-workplace-calendar")
    return <HumanResourcesPage token={token} role={tenant.role} locale={locale} initialSection="calendar" onNavigate={onNavigate} />;
  if (page === "hr-period-summary")
    return <HumanResourcesPage token={token} role={tenant.role} locale={locale} initialSection="report" onNavigate={onNavigate} />;
  if (page === "manufacturing-cost-variance")
    return <ManufacturingCostVariancePage token={token} />;
  const manufacturingPageProps = { token, onNavigate };
  if (page === "manufacturing-recipes")
    return <ManufacturingRecipesPage {...manufacturingPageProps} />;
  if (page === "manufacturing-recipe-create")
    return <LegacyCreateRedirect sourceKey="manufacturing-recipe-create" targetKey="manufacturing-recipe-document" noun="Reçete" onNavigate={onNavigate} />;
  if (page === "manufacturing-recipe-document")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="manufacturing-recipe-document" noun="Reçete" openKey="manufacturing-recipes" openParam="id" createKey="manufacturing-recipe-document" />;
  if (page === WORK_CENTER_VIEW)
    return <WorkCenterReadOnlyPage key={tenant.id} token={token} navigate={onNavigateWithinWorkCenters} />;
  if (page === "manufacturing-work-centers")
    return <ManufacturingWorkCentersPage token={token} onNavigate={onNavigateWithinWorkCenters} />;
  if (page === "manufacturing-setup-families")
    return <ManufacturingSetupFamiliesPage token={token} />;
  if (page === "manufacturing-work-center-create")
    return <ManufacturingWorkCenterCreatePage token={token} onNavigate={onNavigateWithinWorkCenters} />;
  if (page === "manufacturing-orders")
    return <ManufacturingOrdersPage {...manufacturingPageProps} />;
  if (page === "manufacturing-operations")
    return <ManufacturingOperationsPage token={token} onNavigate={onNavigate} />;
  if (page === "manufacturing-order-create")
    return <ManufacturingOrderCreatePage {...manufacturingPageProps} />;
  if (page === "manufacturing-mrp")
    return <ManufacturingMrpPage {...manufacturingPageProps} />;
  if (page === "manufacturing-capacity")
    return <ManufacturingCapacityPage token={token} onNavigate={onNavigateWithinWorkCenters} />;
  if (page === "manufacturing-completions")
    return <ManufacturingCompletionsPage token={token} onNavigate={onNavigate} />;
  if (page === "manufacturing-quality")
    return <ManufacturingQualityPage token={token} />;
  if (page === "manufacturing-oee") return <ManufacturingOeePage token={token} />;
  if (page === "modules")
    return (
      <ModuleMarketplacePage
        token={token}
        role={tenant.role}
        onDevelopStarter={onDevelopModuleStarter}
      />
    );
  if (page === "inventory-stock-count") return <InventoryStockCountPage token={token} />;
  if (page === "inventory-tracking")
    return <InventoryTrackingPage token={token} />;
  if (page === "inventory-stock-balance-report") return <InventoryReportsPage token={token} kind="balance" locale={locale} />;
  if (page === "inventory-stock-movement-report") return <InventoryReportsPage token={token} kind="movement" locale={locale} />;
  if (page === "warehouse-location-report") return <InventoryReportsPage token={token} kind="location" locale={locale} />;
  if (page === "warehouse-transfer-report") return <InventoryReportsPage token={token} kind="transfer" locale={locale} />;
  if (page === "inventory-stock-movements")
    return <InventoryMovementsPage token={token} locale={locale} />;
  if (page === "inventory-cost")
    return <InventoryCostPage token={token} role={tenant.role} />;
  if (page === "inventory-locations")
    return <WarehouseLocationsPage token={token} role={tenant.role} />;
  // Stok kartı görüntüleme is a system page only: without it, the card opens on the legacy card form with the same id.
  if (page === "inventory-stock-card")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="inventory-stock-card" noun="Stok kartı" openKey="inventory-stock-create" openParam="id" createKey="inventory-stock" />;
  // Kategoriler has no legacy screen; the legacy Stok Kartları list keeps its category manager.
  if (page === "inventory-categories" || page === "inventory-units" || page === "inventory-vat-rates")
    return <InventoryStockPage token={token} role={tenant.role} section="inventory-stock" onNavigate={onNavigate} />;
  if (page === "inventory-services")
    return <InventoryServicesPage token={token} onNavigate={onNavigate} />;
  if (page === "inventory-stock" || page === "inventory-stock-create")
    return (
      <InventoryStockPage
        token={token}
        role={tenant.role}
        section={page as "inventory-stock" | "inventory-stock-create"}
        onNavigate={onNavigate}
      />
    );
  if (page === "inventory-warehouses")
    return <InventoryWarehousesPage token={token} role={tenant.role} onNavigate={onNavigate} />;
  if (page === "inventory-transfers")
    return <InventoryTransfersPage token={token} role={tenant.role} />;
  if (page === "inventory-transfer-document")
    return <InventoryTransfersPage token={token} role={tenant.role} />;
  if (page === "commercial-contracts")
    return (
      <CommercialContractsPage
        token={token}
        role={tenant.role}
        locale={locale}
      />
    );
  if (page === "sales-quick-sale") return <RetailQuickSalePage token={token} />;
  if (page === "sales-distribution")
    return <SalesDistributionPage token={token} />;
  if (page === "sales-promotions" || page === "sales-campaign-performance")
    return (
      <SalesPromotionsPage
        token={token}
        role={tenant.role}
        onBack={() => onNavigate("sales-quotes")}
      />
    );
  if (page === "sales-purchase-delivery-notes")
    return <PurchaseDeliveryNotesPage token={token} />;
  if (page === "sales-quotes") return <SalesQuotesPage {...salesPageProps} />;
  if (page === "sales-quote-create")
    return <SalesQuotesPage {...salesPageProps} createQuotePage />;
  if (page === "sales-requests")
    return <SalesRequestsPage {...salesPageProps} />;
  if (page === "sales-purchase-quotes")
    return <PurchaseSupplierQuotesScreenPage {...salesPageProps} />;
  if (page === "sales-orders") return <SalesOrdersPage {...salesPageProps} />;
  if (page === "sales-order-create")
    return <SalesOrderCreateRedirect onNavigate={onNavigate} />;
  if (page === "purchase-order-document")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="purchase-order-document" noun="Satınalma siparişi" openKey="sales-purchasing" openParam="id" createKey="purchase-order-document" />;
  if (page === "purchase-invoice-document")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="purchase-invoice-document" noun="Satınalma faturası" openKey="sales-purchase-invoices" openParam="id" createKey="purchase-invoice-document" />;
  if (page === "sales-order-document")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="sales-order-document" noun="Sipariş"
      openKey="sales-orders" openParam="orderId" createKey="sales-orders" />;
  if (page === "sales-quote-document")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="sales-quote-document" noun="Teklif"
      openKey="sales-quote-create" openParam="quoteId" createKey="sales-quote-create" />;
  if (page === "sales-delivery-document")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="sales-delivery-document" noun="İrsaliye"
      openKey="sales-deliveries" openParam="belgeIrsaliyeId" createKey="sales-delivery-create" />;
  if (page === "sales-invoice-document")
    return <LegacyDocumentCard onNavigate={onNavigate} documentKey="sales-invoice-document" noun="Fatura"
      openKey="sales-invoices" openParam="belgeFaturaId" createKey="sales-invoices" />;
  if (page === "sales-invoice-create")
    return <LegacyCreateRedirect sourceKey="sales-invoice-create" targetKey="sales-invoice-document" noun="Fatura" onNavigate={onNavigate} />;
  if (page === "sales-invoices")
    return <SalesInvoicesPage {...salesPageProps} />;
  if (page === "sales-deliveries")
    return <SalesDeliveriesScreenPage {...salesPageProps} />;
  if (page === "sales-delivery-create")
    return <SalesDeliveriesScreenPage {...salesPageProps} createDeliveryPage />;
  if (page === "sales-purchasing")
    return <SupplierOrdersPage {...salesPageProps} />;
  if (page === "sales-purchase-order-create")
    return <LegacyCreateRedirect sourceKey={page} targetKey="purchase-order-document" noun="Satınalma siparişi" onNavigate={onNavigate} />;
  if (page === "sales-purchase-invoice-entry")
    return <PurchaseInvoiceEntryScreenPage {...salesPageProps} />;
  if (page === "sales-purchase-invoices")
    return <PurchaseInvoicesPage {...salesPageProps} />;
  if (page === "sales-purchase-receipts")
    return <PurchaseReceiptsPage {...salesPageProps} />;
  if (page === "sales-customer-requests")
    return <SalesCustomerRequestsPage token={token} onNavigate={onNavigate} />;
  if (page === "sales-returns")
    return <SalesReturnsPage token={token} role={tenant.role} onNavigate={onNavigate} />;
  if (page === "sales-purchase-returns")
    return <PurchaseReturnsPage token={token} role={tenant.role} onNavigate={onNavigate} />;
  if (page === "sales-purchase-invoice-drafts")
    return <SupplierInvoiceDraftsPage {...salesPageProps} />;
  if (page === "finance-instruments")
    return (
      <div className="finance-embedded-workbench">
        <PaymentInstrumentsPage token={token} role={tenant.role} tenantId={tenant.id} />
      </div>
    );
  if (page === "finance-budget")
    return (
      <div className="finance-embedded-workbench">
        <FinanceBudgetPage token={token} role={tenant.role} />
      </div>
    );
  if (page === "finance-cash-budget")
    return (
      <div className="finance-embedded-workbench">
        <DirectCashBudgetPage token={token} role={tenant.role} />
      </div>
    );
  if (page === "finance-accounts")
    return <FinanceAccountsPage token={token} role={tenant.role} />;
  if (page === "finance-account-create")
    return (
      <FinanceAccountsPage token={token} role={tenant.role} createOnOpen />
    );
  if (page === "finance-banks")
    return (
      <FinanceAccountsPage
        token={token}
        role={tenant.role}
        section="finance-banks"
      />
    );
  if (page === "finance-statements")
    return <BankStatementsPage token={token} role={tenant.role} />;
  if (page === "finance-cash-flow")
    return <CashFlowPage token={token} role={tenant.role} />;
  if (page === "finance-fx")
    return <FxSettingsPage token={token} role={tenant.role} />;
  if (page === "finance-ledger")
    return (
      <LedgerOverviewPage
        token={token}
        role={tenant.role}
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-journal-vouchers")
    return <LegacyCreateRedirect sourceKey="finance-journal-vouchers" targetKey="finance-journal-voucher-document" noun="Yevmiye fişi" onNavigate={onNavigate} />;
  if (
    page === "finance-ledger-chart" ||
    page === "finance-ledger-mappings" ||
    page === "finance-journal-voucher-document" ||
    page === "finance-trial-balance" ||
    page === "finance-balance-sheet" ||
    page === "finance-journal-ledger" ||
    page === "finance-transfer-sources"
  )
    return (
      <LedgerOverviewPage
        token={token}
        role={tenant.role}
        section={page as AppTypes.FinancePageKey}
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-exposure")
    return (
      <FxExposurePage
        token={token}
        role={tenant.role}
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-maturities")
    return <MaturityTrackingPage token={token} role={tenant.role} />;
  if (page === "finance-credit-institutions")
    return <FinancingInstitutionsPage key={tenant.id} token={token} role={tenant.role} />;
  if (page === "finance-credit-facilities")
    return (
      <CreditFacilitiesPage
        token={token}
        role={tenant.role}
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-credit-facility-create")
    return (
      <CreditFacilitiesPage
        token={token}
        role={tenant.role}
        view="facility-create"
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-credit-schedule-create")
    return (
      <CreditFacilitiesPage
        token={token}
        role={tenant.role}
        view="schedule-create"
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-credit-movement-create")
    return (
      <CreditFacilitiesPage
        token={token}
        role={tenant.role}
        view="movement-create"
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-credit-repayment-create")
    return (
      <CreditFacilitiesPage
        token={token}
        role={tenant.role}
        view="repayment-create"
        onNavigate={onNavigate}
      />
    );
  if (page === "finance-credit-security-create")
    return (
      <CreditFacilitiesPage
        token={token}
        role={tenant.role}
        view="security-create"
        onNavigate={onNavigate}
      />
    );
  if (page === "address-definitions" && tenant.role === "TenantAdmin")
    return <CustomerLocationDefinitionsPage token={token} />;
  // Every role: the former "Gruplar" dialog of the customer list was open to all, and the API has no role check.
  // Ödeme vadeleri has no legacy screen; the legacy customer definitions screen stands in when the standard page is off.
  if (page === "customer-groups" || page === "customer-payment-terms") return <CustomerGroupsPage token={token} />;
  if (page === "audit") return <AuditLogPage token={token} />;
  if (page === "access") return <AccessControlPage token={token} />;
  if (page === "company-settings")
    return (
      <TenantOperationalSettingsPage
        token={token}
        role={tenant.role}
        tenant={tenant}
        onNavigate={onNavigate}
      />
    );
  if (page === "license-settings")
    return (
      <TenantLicensePage
        token={token}
        role={tenant.role}
        onBack={() => onNavigate("company-settings")}
      />
    );
  const settingsCategory = settingsCategoryForRoute(page);
  if (settingsCategory)
    return (
      <WorkspaceSettingsPage
        key={tenant.id + ":" + page}
        token={token}
        tenant={tenant}
        requestApi={requestApi}
        platformStatus={platformStatus}
        locale={locale}
        onLocaleChange={onLocaleChange}
        onThemeChange={onThemeChange}
        onNavigate={onNavigate}
        initialCategory={settingsCategory}
      />
    );
  return (
    <>
      <div className="page-heading studio-heading">
        <div>
          <p className="eyebrow">GELİŞTİRME ALANI</p>
          <h1>AI Development Studio</h1>
          <p className="muted">
            Proje ve workspace geliştirme araçları ayrı, yetkilendirilmiş Studio
            uygulamasında çalışır.
          </p>
        </div>
      </div>
      <div className="panel standalone-studio-card">
        <div className="panel-heading">
          <div>
            <h3>Ayrı geliştirme çalışma alanı</h3>
            <p>
              Yetkili projeler, Project Explorer, geliştirme talepleri ve AI
              Developer araçları.
            </p>
          </div>
          <button className="primary" onClick={onOpenStudio}>
            Studio’yu aç <span>↗</span>
          </button>
        </div>
        <div className="boundary-note">
          <span>
            Studio kendi frontend origin’inde Platform hesabıyla oturum açar;
            proje ve workspace izinleri API tarafında denetlenir.
          </span>
        </div>
      </div>
    </>
  );
}

/**
 * Eski "Yeni sipariş" ekranı kaldırıldı (Belge sayfası `sales-order-document` onun yerine geçti). Eski bağlantılar ve sekmeler
 * buraya düşer: `orderId` varsa o siparişin, yoksa boş Belge sayfası açılır; bu sekme kapanır. Belge sayfası bu firmada sistem
 * sayfası değilse `LegacyDocumentCard` siparişi eski listede açar, bu yüzden döngü olmaz.
 */
function LegacyCreateRedirect({ sourceKey, targetKey, noun, onNavigate }: {
  sourceKey: string; targetKey: string; noun: string; onNavigate: (page: string, label?: string) => void;
}) {
  const params = usePageParams(sourceKey);
  const id = params.id ?? params.invoiceId ?? params.bomId ?? "";
  useEffect(() => {
    // Eski kimlik adları (invoiceId, bomId) hedefte id olur; ikinci kopya taşınmaz.
    const { invoiceId: _invoiceId, bomId: _bomId, ...rest } = params;
    setPageParams(targetKey, id ? { ...rest, id } : params);
    onNavigate(targetKey);
    requestClosePage(sourceKey);
  }, [id, onNavigate, sourceKey, targetKey, JSON.stringify(params)]);
  return <div className="panel page-loading" role="status">{noun} belgesi açılıyor…</div>;
}

function SalesOrderCreateRedirect({ onNavigate }: { onNavigate: (page: string, label?: string) => void }) {
  const params = usePageParams("sales-order-create");
  const orderId = params.orderId ?? "";
  useEffect(() => {
    setPageParams("sales-order-document", orderId ? { id: orderId } : {});
    onNavigate("sales-order-document");
    requestClosePage("sales-order-create");
  }, [orderId, onNavigate]);
  return <div className="panel page-loading" role="status">Sipariş belgesi açılıyor…</div>;
}

/**
 * Belge kartı (sales-order-document, sales-quote-document) bu firmada sistem sayfası olarak açık değilse: belgenin eski kartı açılır.
 * Kimlik varsa `openKey` ekranı `openParam` parametresiyle (sipariş: liste ayrıntısı, teklif: eski teklif kartı), yoksa eski Yeni ekranı
 * (`createKey`); bu sekme kapanır. Eski ekran Belge sayfasına geri dönmez, bu yüzden döngü olmaz.
 */
function LegacyDocumentCard({ onNavigate, documentKey, noun, openKey, openParam, createKey }: {
  onNavigate: (page: string, label?: string) => void; documentKey: string; noun: string; openKey: string; openParam: string; createKey: string;
}) {
  const params = usePageParams(documentKey);
  const id = params.id ?? "";
  // Satış talebinden teklif: eski Yeni teklif ekranı talebi aynı adlı parametreden okur.
  const salesRequestId = params.salesRequestId ?? "";
  useEffect(() => {
    if (id) setPageParams(openKey, { [openParam]: id });
    else if (salesRequestId) setPageParams(createKey, { salesRequestId });
    onNavigate(id ? openKey : createKey);
    requestClosePage(documentKey);
  }, [id, salesRequestId, onNavigate, documentKey, openKey, openParam, createKey]);
  return <div className="panel page-loading" role="status">{noun} eski kartta açılıyor…</div>;
}
