import { requestCreateKind } from "./request-create/requestCreateNavigation";
import { Fragment, lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import {
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Eye,
  EyeOff,
  Home,
  Link2,
  SlidersHorizontal,
  AlertTriangle,
  X,
} from "lucide-react";
import { api } from "./erpApi";
import { ActionBar } from "./action-bar/ActionBar";
import { ActionBarSlotProvider, ShellBreadcrumbRow } from "./action-bar/ActionBarSlot";
import { WorkspaceSearchDialog } from "./WorkspaceSearchDialog";
import { WorkspaceTopbar } from "./WorkspaceTopbar";
import { StandaloneStudioHeader } from "./StandaloneStudioHeader";
import { WorkspacePageRouter } from "./WorkspacePageRouter";
import { workspacePageLabel } from "./workspace-navigation";
import { subrouteCrumbs } from "./shell/breadcrumb";
import { useWorkspacePageTitles, withPageTitles } from "./workspacePageTitles";
import type { SystemPageMap } from "./system-pages/useSystemPageMap";
import { CustomerReferenceSidebar } from "./customers/components/CustomerReferenceSidebar";
import {
  WorkspaceTabs,
  KeepAliveViews,
  type GlobalSearchResult,
  type Locale,
} from "./WorkspaceComponents";
import type { ModuleMenuSelection } from "./ModuleMarketplacePage";
import type { Tenant, Theme } from "./erp-types";
import { workbenchRailItems, type WorkbenchRailItem } from "./shell/railItems";
import { isWorkCenterPage, moduleForPage, workCenterRailForPage, type WorkCenterRail } from "./shell/moduleMenus";
import { WorkspaceSubNav } from "./shell/WorkspaceSubNav";
import { ShellNoticeToast } from "./shell/ShellNoticeToast";
type ApiRequest = typeof import("./erpApi").api;

const standardListPages = new Set([
  "customers", "customer-ledger", "customer-groups", "customer-payment-terms", "inventory-categories", "inventory-units", "inventory-vat-rates", "crm-opportunities", "fixed-assets", "human-resources",
  "hr-employees", "hr-leave-requests", "hr-attendance", "hr-workplace-calendar", "hr-period-summary",
  "manufacturing-cost-variance", "manufacturing-recipes", "manufacturing-work-centers", "manufacturing-setup-families",
  "manufacturing-orders", "manufacturing-operations", "manufacturing-mrp", "manufacturing-capacity", "manufacturing-quality", "manufacturing-completions", "manufacturing-oee", "inventory-tracking", "inventory-stock-movements",
  "inventory-cost", "inventory-locations", "inventory-stock", "inventory-warehouses", "inventory-stock-count", "inventory-transfers",
  "commercial-contracts", "sales-distribution", "sales-promotions", "sales-campaign-performance", "sales-purchase-delivery-notes",
  "sales-quick-sale", "sales-quotes", "sales-requests", "sales-purchase-quotes", "sales-orders", "sales-invoices",
  "sales-deliveries", "sales-purchasing", "sales-purchase-invoices", "sales-purchase-receipts", "sales-purchase-invoice-entry",
  "sales-returns", "sales-purchase-returns", "sales-customer-requests",
  "sales-purchase-invoice-drafts", "finance-instruments", "finance-budget", "finance-cash-budget",
  "finance-accounts", "finance-banks", "finance-statements", "finance-cash-flow", "finance-fx",
  "finance-ledger", "finance-ledger-chart", "finance-ledger-mappings", "finance-journal-voucher-document",
  "finance-trial-balance", "finance-balance-sheet", "finance-journal-ledger", "finance-transfer-sources", "finance-exposure",
  "finance-maturities", "finance-credit-facilities", "address-definitions",
  "inventory-stock-balance-report", "inventory-stock-movement-report", "warehouse-location-report", "warehouse-transfer-report",
  "projects", "foreign-trade", "workflows", "custom-forms", "custom-lists", "custom-menus",
  "business-rules", "screen-views", "access", "audit", "reports", "integrations",
]);

function WorkspaceRail({
  page,
  locale,
  token,
  role,
  hiddenPages,
  workCenterRail,
  onNavigate,
}: {
  page: string;
  locale: Locale;
  token: string;
  role: string;
  hiddenPages?: ReadonlySet<string>;
  workCenterRail?: WorkCenterRail;
  onNavigate: (page: string, label?: string) => void;
}) {
  const defaultOrder = workbenchRailItems.map((item) => item.id);
  const [order, setOrder] = useState(defaultOrder);
  const [hidden, setHidden] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draftOrder, setDraftOrder] = useState(defaultOrder);
  const [draftHidden, setDraftHidden] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [preferenceError, setPreferenceError] = useState("");
  useEffect(() => {
    let active = true;
    void api<{ revision: number; orderedPageIds: string[]; hiddenPageIds: string[] }>(
      "/api/user-preferences/workspace-rail", token,
    ).then((saved) => {
      if (!active) return;
      const known = new Set(defaultOrder);
      setOrder([...saved.orderedPageIds.filter((id) => known.has(id)), ...defaultOrder.filter((id) => !saved.orderedPageIds.includes(id))]);
      setHidden(saved.hiddenPageIds.filter((id) => known.has(id)));
      setRevision(saved.revision);
    }).catch(() => {
      // Keep the default rail available if preferences cannot be fetched.
    });
    return () => { active = false; };
  }, [token]);
  const orderedItems = order.map((id) => workbenchRailItems.find((item) => item.id === id)).filter((item): item is WorkbenchRailItem => Boolean(item));
  const visibleItems = orderedItems.filter(
    (item) => !hidden.includes(item.id) && !(item.id === "projects" && hiddenPages?.has(item.page)) && (!("adminOnly" in item) || role === "TenantAdmin"),
  );
  // A rail item that opens exactly this page wins ("Cari Ekle" on customer-create); otherwise the page's module lights.
  const exactItem = visibleItems.some((item) => item.page === page);
  const pageRailId = moduleForPage(page, workCenterRail)?.railId;
  const isActive = (item: WorkbenchRailItem) => (exactItem ? item.page === page : item.id === pageRailId);
  const startEditing = () => {
    setDraftOrder(order);
    setDraftHidden(hidden);
    setPreferenceError("");
    setEditing(true);
  };
  const moveDraftItem = (index: number, delta: number) => {
    const destination = index + delta;
    if (destination < 0 || destination >= draftOrder.length) return;
    setDraftOrder((current) => {
      const next = [...current];
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  };
  const savePreferences = async () => {
    setSaving(true);
    setPreferenceError("");
    try {
      const result = await api<{ revision: number }>("/api/user-preferences/workspace-rail", token, {
        method: "PUT",
        body: JSON.stringify({ expectedRevision: revision, orderedPageIds: draftOrder, hiddenPageIds: draftHidden }),
      });
      setOrder(draftOrder);
      setHidden(draftHidden);
      setRevision(result.revision);
      setEditing(false);
    } catch (error) {
      setPreferenceError((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <aside className="workspace-rail">
      <span className="workspace-rail-brand" title="Nexora ERP" aria-hidden="true"><Link2 size={16} /></span>
      <nav aria-label={locale === "en" ? "Main navigation" : "Ana menü"}>
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const label = item.label[locale === "en" ? 1 : 0];
          const active = isActive(item);
          const name = item.id === "customer-create"
            ? (locale === "en" ? "Create customer card" : "Cari Kart Oluştur")
            : item.id === "inventory-stock-create"
              ? (locale === "en" ? "Create stock card" : "Stok Kartı Oluştur")
              : label;
          return (
            <button
              type="button"
              key={item.id}
              className={`workspace-rail-item${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
              aria-label={name}
              title={name}
              // Sekme, menüdeki modül adını ("Satış") değil açılan ekranın kendi başlığını ("Satış Faturaları") taşır.
              onClick={() => onNavigate(item.page)}
            >
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
            </button>
          );
        })}
      </nav>
      <button
        type="button"
        className="workspace-rail-edit"
        aria-label={locale === "en" ? "Edit menu" : "Menüyü düzenle"}
        title={locale === "en" ? "Edit menu" : "Menüyü düzenle"}
        onClick={startEditing}
      >
        <SlidersHorizontal size={17} aria-hidden="true" />
      </button>
      {editing && (
        <div className="workspace-rail-editor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(false); }}>
          <section className="workspace-rail-editor" role="dialog" aria-modal="true" aria-labelledby="workspace-rail-editor-title">
            <header>
              <div><small>{locale === "en" ? "PERSONAL MENU" : "KİŞİSEL MENÜ"}</small><h2 id="workspace-rail-editor-title">{locale === "en" ? "Arrange menu" : "Menüyü düzenle"}</h2></div>
              <button type="button" aria-label={locale === "en" ? "Close" : "Kapat"} onClick={() => setEditing(false)}><X size={18} /></button>
            </header>
            <p>{locale === "en" ? "Choose which shortcuts to show and adjust their order. These settings are saved to your account." : "Görünecek kısayolları seçip sıralarını değiştirin. Tercihleriniz hesabınıza özel kaydedilir."}</p>
            <ol>
              {draftOrder.map((id, index) => {
                const item = workbenchRailItems.find((entry) => entry.id === id)!;
                const label = item.label[locale === "en" ? 1 : 0];
                const isHidden = draftHidden.includes(id);
                return <li key={id} className={isHidden ? "is-hidden" : ""}>
                  <span className="workspace-rail-editor-item"><item.icon size={17} /><b>{label}</b></span>
                  <div className="workspace-rail-editor-actions">
                    <button type="button" aria-label={locale === "en" ? `Move ${label} up` : `${label} öğesini yukarı taşı`} disabled={index === 0} onClick={() => moveDraftItem(index, -1)}><ChevronUp size={16} /></button>
                    <button type="button" aria-label={locale === "en" ? `Move ${label} down` : `${label} öğesini aşağı taşı`} disabled={index === draftOrder.length - 1} onClick={() => moveDraftItem(index, 1)}><ChevronDown size={16} /></button>
                    <button type="button" aria-label={isHidden ? (locale === "en" ? `Show ${label}` : `${label} göster`) : (locale === "en" ? `Hide ${label}` : `${label} gizle`)} aria-pressed={!isHidden} onClick={() => setDraftHidden((current) => isHidden ? current.filter((value) => value !== id) : [...current, id])}>{isHidden ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </div>
                </li>;
              })}
            </ol>
            {preferenceError && <div className="workspace-rail-editor-error" role="alert">{preferenceError}</div>}
            <footer><button type="button" className="secondary" disabled={saving} onClick={() => setEditing(false)}>{locale === "en" ? "Cancel" : "Vazgeç"}</button><button type="button" className="primary" disabled={saving || draftHidden.length === draftOrder.length} onClick={() => void savePreferences()}>{saving ? (locale === "en" ? "Saving…" : "Kaydediliyor…") : (locale === "en" ? "Save menu" : "Menüyü kaydet")}</button></footer>
          </section>
        </div>
      )}
    </aside>
  );
}

const DeveloperModePanel = lazy(() =>
  import("./DeveloperModePanel").then((module) => ({
    default: module.DeveloperModePanel,
  })),
);
const TenantModuleNavigation = lazy(() =>
  import("./ModuleMarketplacePage").then((module) => ({
    default: module.TenantModuleNavigation,
  })),
);

type Tab = { id: string; label: string };
type Navigate = (page: string, label?: string, workCenterRail?: WorkCenterRail) => void;
type Props = {
  page: string;
  token: string;
  tenant: Tenant;
  tenants: Tenant[];
  locale: Locale;
  theme: Theme;
  standaloneStudio: boolean;
  developerModeOpen: boolean;
  moduleTabs: Tab[];
  workCenterRail?: WorkCenterRail;
  dirtyTabs: Set<string>;
  error: string;
  notice: string;
  platformStatus: string;
  selectedModuleMenu: ModuleMenuSelection | null;
  systemPages: SystemPageMap;
  pendingCustomerInvoiceId: string | null;
  pendingPurchaseSupplier: { id: string; name: string } | null;
  initialCustomerSearch: string;
  globalSearchOpen: boolean;
  globalSearchQuery: string;
  globalSearchResults: GlobalSearchResult[];
  globalSearchPages: GlobalSearchResult[];
  hiddenMenuPages?: ReadonlySet<string>;
  globalQuickLinks: GlobalSearchResult[];
  globalSearchActiveIndex: number;
  globalSearchInputRef: RefObject<HTMLInputElement | null>;
  globalQuickMenuEditMode: boolean;
  globalQuickMenuPageIds: string[];
  onOpenSearch: () => void;
  onThemeChange: (theme: Theme) => void;
  onLocaleChange: (locale: Locale) => void;
  onSelectTenant: (tenant: Tenant) => void | Promise<void>;
  onSignOut: () => void;
  onOpenCompanySettings: () => void;
  onOpenDeveloperMode: () => void;
  onCloseDeveloperMode: () => void;
  onOpenLicenseSettings: () => void;
  onOpenStudioSource: () => void;
  onNavigate: Navigate;
  onCloseTab: (tabId: string) => void;
  pendingCloseTab: string | null;
  onConfirmCloseTab: () => void;
  onCancelCloseTab: () => void;
  onMoveTab: (draggedId: string, targetId: string) => void;
  onDismissError: () => void;
  onDismissNotice: () => void;
  tabLastUsed: Record<string, number>;
  onCloseTabForOpen: (tabId: string) => void;
  onMarkDirty: (page: string) => void;
  onFormDirty?: (page: string, dirty: boolean) => void;
  onSearchItems: (items: GlobalSearchResult[]) => void;
  onSelectModule: (item: ModuleMenuSelection) => void;
  onInitialInvoiceOpened: () => void;
  onInitialSupplierOpened: () => void;
  onOpenSalesInvoice: (id: string) => void;
  onOpenPurchaseInvoices: (supplier: { id: string; name: string }) => void;
  onOpenStudio: () => void;
  onDevelopModuleStarter: (template: {
    code: string;
    moduleCode: string;
    name: string;
  }) => void;
  onQueryChange: (value: string) => void;
  onMoveActiveIndex: (delta: number) => void;
  onOpenSearchResult: (result: GlobalSearchResult) => void;
  onCloseSearch: () => void;
  onToggleEditMode: () => void;
  onToggleQuickLink: (page: string) => void;
  onShowMarketplace: () => void;
  requestApi: ApiRequest;
};

export function WorkspaceShellPage(props: Props) {
  const {
    page,
    token,
    tenant,
    tenants,
    locale,
    theme,
    standaloneStudio,
    developerModeOpen,
    moduleTabs,
    workCenterRail: tabWorkCenterRail,
    dirtyTabs,
    error,
    notice,
    platformStatus,
    selectedModuleMenu,
    systemPages,
    pendingCustomerInvoiceId,
    pendingPurchaseSupplier,
    initialCustomerSearch,
    globalSearchOpen,
    globalSearchQuery,
    globalSearchResults,
    globalSearchPages,
    hiddenMenuPages,
    globalQuickLinks,
    globalSearchActiveIndex,
    globalSearchInputRef,
    globalQuickMenuEditMode,
    globalQuickMenuPageIds,
    onOpenSearch,
    onThemeChange,
    onLocaleChange,
    onSelectTenant,
    onSignOut,
    onOpenCompanySettings,
    onOpenDeveloperMode,
    onCloseDeveloperMode,
    onOpenLicenseSettings,
    onOpenStudioSource,
    onNavigate,
    onCloseTab,
    pendingCloseTab,
    onConfirmCloseTab,
    onCancelCloseTab,
    onMoveTab,
    onDismissError,
    onDismissNotice,
    tabLastUsed,
    onCloseTabForOpen,
    onMarkDirty,
    onFormDirty,
    onSearchItems,
    onSelectModule,
    onInitialInvoiceOpened,
    onInitialSupplierOpened,
    onOpenSalesInvoice,
    onOpenPurchaseInvoices,
    onOpenStudio,
    onDevelopModuleStarter,
    onQueryChange,
    onMoveActiveIndex,
    onOpenSearchResult,
    onCloseSearch,
    onToggleEditMode,
    onToggleQuickLink,
    onShowMarketplace,
    requestApi,
  } = props;
  const workCenterRail = tenant.role === "TenantAdmin" ? tabWorkCenterRail : undefined;
  const onNavigateWithinWorkCenters: Navigate = (nextPage, label) => {
    const rail = isWorkCenterPage(page) ? workCenterRail ?? "manufacturing" : "manufacturing";
    onNavigate(nextPage, label, workCenterRailForPage(nextPage, rail));
  };
  const searchDialogId = useId();
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const [subrouteTitle, setSubrouteTitle] = useState<{ page: string; title: string } | null>(null);
  useEffect(() => {
    const onSubrouteTitle = (event: Event) => {
      const detail = (event as CustomEvent<{ page?: string; title?: string }>).detail;
      if (!detail?.page) return;
      setSubrouteTitle(detail.title ? { page: detail.page, title: detail.title } : null);
    };
    window.addEventListener("workspace-subroute-title", onSubrouteTitle);
    return () => window.removeEventListener("workspace-subroute-title", onSubrouteTitle);
  }, []);
  const [rightWidgetsOpen, setRightWidgetsOpen] = useState(() => {
    try {
      return window.localStorage.getItem("nexora.workspace-right-widgets") !== "closed";
    } catch {
      return true;
    }
  });
  const showRightWidgets = !standaloneStudio && rightWidgetsOpen;
  useEffect(() => {
    try {
      window.localStorage.setItem(
        "nexora.workspace-right-widgets",
        rightWidgetsOpen ? "open" : "closed",
      );
    } catch {
      // Keep the control functional when browser storage is unavailable.
    }
  }, [rightWidgetsOpen]);
  useEffect(() => {
    if (!pendingCloseTab) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancelCloseTab();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [pendingCloseTab, onCancelCloseTab]);
  // Sayfanın görünen başlığı (ör. düzenlenen kaydın adı) sekme adının ve sayfa yolunun yerine geçer; yoksa sabit ad kalır.
  const pageTitles = useWorkspacePageTitles();
  const shownTabs = useMemo(() => withPageTitles(moduleTabs, pageTitles), [moduleTabs, pageTitles]);
  const activeTabLabel = workspacePageLabel(page, locale, shownTabs, globalSearchPages);
  const currentSubrouteTitle = subrouteTitle?.page === page ? subrouteTitle.title : null;
  const crumbs = subrouteCrumbs({
    page,
    locale: locale === "en" ? "en" : "tr",
    labelOf: (key) => workspacePageLabel(key, locale, moduleTabs, globalSearchPages),
    recordTitle: currentSubrouteTitle ?? pageTitles[page],
  });
  const breadcrumbNav = (
    <nav
      className="workspace-breadcrumb"
      aria-label={locale === "en" ? "Breadcrumb" : "Sayfa yolu"}
    >
      <button type="button" onClick={() => onNavigate("launcher")}>
        <Home size={14} aria-hidden="true" />
        <span>{locale === "en" ? "Home" : "Ana Sayfa"}</span>
      </button>
      <ChevronRight size={13} aria-hidden="true" />
      {crumbs ? crumbs.map((crumb, index) => (
        <Fragment key={`${index}-${crumb.label}`}>
          {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
          {index === crumbs.length - 1
            ? <span aria-current="page">{crumb.label}</span>
            : crumb.page
              ? <button type="button" onClick={() => onNavigate(crumb.page!)}><span>{crumb.label}</span></button>
              : <span>{crumb.label}</span>}
        </Fragment>
      )) : currentSubrouteTitle ? <>
        <span>{activeTabLabel}</span>
        <ChevronRight size={13} aria-hidden="true" />
        <span aria-current="page">{currentSubrouteTitle}</span>
      </> : <span aria-current="page">{activeTabLabel}</span>}
    </nav>
  );
  // Open-screen tabs sit inside the top bar; studio mode hides the top bar, so they stay a row of their own there.
  const workspaceTabs = (
    <WorkspaceTabs
      tabs={shownTabs}
      activeId={page}
      locale={locale}
      dirtyTabs={dirtyTabs}
      onSelect={onNavigate}
      onClose={onCloseTab}
      onMove={onMoveTab}
    />
  );

  return (
    <div className={`app-shell${standaloneStudio ? " standalone-studio" : ""}`}>
      {standaloneStudio ? (
        // Studio mode has no sub-menu; the module list is still mounted for the global search index.
        <div className="workspace-search-index" aria-hidden="true">
          <Suspense fallback={null}>
            <TenantModuleNavigation
              token={token}
              page={page}
              onSearchItems={onSearchItems}
              onSelect={onSelectModule}
            />
          </Suspense>
        </div>
      ) : (
        <>
          <WorkspaceRail page={page} locale={locale} token={token} role={tenant.role} hiddenPages={hiddenMenuPages} workCenterRail={workCenterRail} onNavigate={onNavigate} />
          <WorkspaceSubNav
            page={page}
            locale={locale}
            token={token}
            pageLabels={globalSearchPages}
            hiddenPages={hiddenMenuPages}
            workCenterRail={workCenterRail}
            onNavigate={onNavigate}
            onSelectModule={onSelectModule}
            onSearchItems={onSearchItems}
          />
        </>
      )}
      <main className="main-area">
        <WorkspaceTopbar
          tabs={standaloneStudio ? undefined : workspaceTabs}
          locale={locale}
          token={token}
          tenant={tenant}
          tenants={tenants}
          theme={theme}
          standaloneStudio={standaloneStudio}
          rightWidgetsOpen={rightWidgetsOpen}
          onToggleRightWidgets={() => setRightWidgetsOpen((open) => !open)}
          developerModeOpen={developerModeOpen}
          onOpenSearch={onOpenSearch}
          searchOpen={globalSearchOpen}
          searchDialogId={searchDialogId}
          searchTriggerRef={searchTriggerRef}
          onThemeChange={onThemeChange}
          onLocaleChange={onLocaleChange}
          onOpenDeveloperMode={onOpenDeveloperMode}
          onSelectTenant={onSelectTenant}
          onOpenCompanySettings={onOpenCompanySettings}
          onNavigate={onNavigate}
          onSignOut={onSignOut}
        />
        {developerModeOpen && (
          <Suspense fallback={null}>
            <DeveloperModePanel
              page={page}
              locale={locale}
              token={token}
              onClose={onCloseDeveloperMode}
              onNavigate={onNavigate}
              onLicense={onOpenLicenseSettings}
              onOpenSource={onOpenStudioSource}
            />
          </Suspense>
        )}
        {standaloneStudio && (
          <StandaloneStudioHeader
            tenant={tenant}
            locale={locale}
            onReturn={() => window.location.assign("/")}
            onSignOut={onSignOut}
          />
        )}
        {standaloneStudio && workspaceTabs}
        <section
          className={`content workspace-content${standardListPages.has(page) ? " standard-list-screen" : ""}${showRightWidgets ? " with-reference-widgets" : ""}${!rightWidgetsOpen ? " widgets-collapsed" : ""}`}
          onChangeCapture={(event) => {
            const target = event.target as HTMLElement;
            if (
              !requestCreateKind(page) && target.closest("form") &&
              !target.closest(".advanced-grid-search, input[type='search'], .tenant-page-filter") &&
              !target.closest(
                ".customer-search, .customer-toolbar, .global-search-dialog",
              )
            )
              onMarkDirty(page);
          }}
        >
          <div className="workspace-page-main">
          <ActionBarSlotProvider breadcrumb={standaloneStudio ? null : breadcrumbNav}>
          {!standaloneStudio && <ShellBreadcrumbRow>{breadcrumbNav}</ShellBreadcrumbRow>}
          {error && (
            <div className="alert inline-alert">
              {error}
              <button onClick={onDismissError}>
                <X size={15} />
              </button>
            </div>
          )}
          <ShellNoticeToast notice={notice} locale={locale} onDismiss={onDismissNotice}
            tabs={moduleTabs.filter((tab) => tab.id !== page).map((tab) => ({ id: tab.id, label: tab.label, dirty: dirtyTabs.has(tab.id), lastUsed: tabLastUsed[tab.id] ?? 0 }))}
            onCloseTab={onCloseTabForOpen} openTabCount={moduleTabs.length} />
          {/* Standalone Studio has no ERP commands; its forms keep their own buttons. */}
          {!standaloneStudio && page !== "launcher" && page !== "dashboard" && !requestCreateKind(page) && <ActionBar locale={locale} hideSave={["access", "ai-settings", "audit", "integrations"].includes(page)} />}
          <KeepAliveViews
            activeKey={page}
            openKeys={moduleTabs.map((tab) => tab.id)}
          >
            <Suspense
              fallback={
                <div className="panel page-loading" role="status">
                  Sayfa yükleniyor…
                </div>
              }
            >
              <WorkspacePageRouter
                page={page}
                token={token}
                tenant={tenant}
                locale={locale}
                platformStatus={platformStatus}
                selectedModuleMenu={selectedModuleMenu}
                systemPages={systemPages}
                pendingCustomerInvoiceId={pendingCustomerInvoiceId}
                onInitialInvoiceOpened={onInitialInvoiceOpened}
                pendingPurchaseSupplier={pendingPurchaseSupplier}
                onInitialSupplierOpened={onInitialSupplierOpened}
                initialCustomerSearch={initialCustomerSearch}
                onOpenSalesInvoice={onOpenSalesInvoice}
                onOpenPurchaseInvoices={onOpenPurchaseInvoices}
                onNavigate={onNavigate}
                onNavigateWithinWorkCenters={onNavigateWithinWorkCenters}
                onFormDirty={onFormDirty}
                onLocaleChange={onLocaleChange}
                onThemeChange={onThemeChange}
                requestApi={requestApi}
                onOpenStudio={onOpenStudio}
                onDevelopModuleStarter={onDevelopModuleStarter}
              />
            </Suspense>
          </KeepAliveViews>
          </ActionBarSlotProvider>
          <WorkspaceSearchDialog
            open={globalSearchOpen}
            id={searchDialogId}
            returnFocusRef={searchTriggerRef}
            locale={locale}
            query={globalSearchQuery}
            results={globalSearchResults}
            allItems={globalSearchPages}
            quickLinks={globalQuickLinks}
            activeIndex={globalSearchActiveIndex}
            inputRef={globalSearchInputRef}
            editMode={globalQuickMenuEditMode}
            quickMenuPageIds={globalQuickMenuPageIds}
            onQueryChange={onQueryChange}
            onMoveActiveIndex={onMoveActiveIndex}
            onOpenResult={onOpenSearchResult}
            onClose={onCloseSearch}
            onToggleEditMode={onToggleEditMode}
            onToggleQuickLink={onToggleQuickLink}
            onShowMarketplace={onShowMarketplace}
          />
          {pendingCloseTab && (
            <div
              className="workspace-confirm-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) onCancelCloseTab();
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") onCancelCloseTab();
              }}
            >
              <section
                className="workspace-confirm-dialog"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="workspace-close-title"
                aria-describedby="workspace-close-description"
              >
                <span className="workspace-confirm-icon"><AlertTriangle size={21} /></span>
                <div className="workspace-confirm-copy">
                  <h2 id="workspace-close-title">{locale === "en" ? "Close this screen?" : "Bu ekran kapatılsın mı?"}</h2>
                  <p id="workspace-close-description">
                    {locale === "en"
                      ? "There may be unsaved changes in this screen."
                      : "Bu ekranda kaydedilmemiş değişiklikler olabilir."}
                  </p>
                  <small>{shownTabs.find((tab) => tab.id === pendingCloseTab)?.label}</small>
                </div>
                <div className="workspace-confirm-actions">
                  <button type="button" className="secondary" onClick={onCancelCloseTab}>{locale === "en" ? "Keep editing" : "Düzenlemeye devam et"}</button>
                  <button type="button" className="danger" onClick={onConfirmCloseTab}>{locale === "en" ? "Close screen" : "Ekranı kapat"}</button>
                </div>
              </section>
            </div>
          )}
          </div>
          {showRightWidgets && <CustomerReferenceSidebar token={token} page={page} />}
        </section>
      </main>
    </div>
  );
}
