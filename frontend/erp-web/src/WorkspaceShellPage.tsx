import { PrintDesignWorkspacePage, PrintDesignWorkspaceProvider } from "./commerce-print/PrintDesignWorkspace";
import { PRINT_DESIGN_PAGE } from "./commerce-print/printDesignRoute";
import { TAB_LIMIT } from "./useWorkspaceTabs";
import { payrollPage, type PayrollMenuAccess } from "./human-resources/usePayrollMenuAccess";
import { WorkspacePageLoading } from "./shell/WorkspacePageLoading";
import { requestCreateKind, SALES_REQUEST_EDIT_PAGE } from "./request-create/requestCreateNavigation";
import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import {
  ChevronDown,
  ChevronUp,
  ChevronRight,
  PanelLeftClose, PanelLeftOpen, LayoutGrid,
  Eye,
  EyeOff,
  Link2,
  SlidersHorizontal,
  AlertTriangle,
  X,
} from "lucide-react";
import { api } from "./erpApi";
import { ActionBar } from "./action-bar/ActionBar";
import { ActionBarSlotProvider } from "./action-bar/ActionBarSlot";
import { WorkspaceSearchDialog } from "./WorkspaceSearchDialog";
import type { ActiveModuleMenuItem } from "./useWorkspaceMenuData";
import { WorkspaceTopbar } from "./WorkspaceTopbar";
import { StandaloneStudioHeader } from "./StandaloneStudioHeader";
import { WorkspacePageRouter } from "./WorkspacePageRouter";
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
import { isWorkCenterPage, moduleForPage, moduleMenus, subNavRows, workCenterRailForPage, type SharedDefinitionRail, type WorkCenterRail, type WorkspaceMenuRail } from "./shell/moduleMenus";
import { MenuFlyout, WorkspaceSubNav } from "./shell/WorkspaceSubNav";
import { ShellNoticeToast } from "./shell/ShellNoticeToast";
import { WorkspaceWidgetSignalContext, workspacePageUsesWidgets, type WorkspaceWidgetSignal } from "./shell/workspaceWidgets";
import { usePageParams } from "./pageNavigation";
type ApiRequest = typeof import("./erpApi").api;

const standardListPages = new Set([
  "customers", "customer-ledger", "customer-groups", "customer-payment-terms", "inventory-categories", "inventory-units", "inventory-vat-rates", "crm-opportunities", "fixed-assets", "human-resources", "hr-payroll-rule-sets",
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
  "finance-maturities", "finance-credit-facilities", "finance-credit-institutions", "address-definitions",
  "inventory-stock-balance-report", "inventory-stock-movement-report", "warehouse-location-report", "warehouse-transfer-report",
  "projects", "foreign-trade", "workflows", "custom-forms", "custom-lists", "custom-menus",
  "business-rules", "screen-views", "access", "audit", "reports", "integrations",
]);

export function WorkspaceRail({
  page,
  locale,
  token,
  role,
  hiddenPages,
  sourceRail,
  pageLabels,
  activatedModuleMenuItems,
  onSelectModule,
  onNavigate,
}: {
  page: string;
  locale: Locale;
  token: string;
  role: string;
  hiddenPages?: ReadonlySet<string>;
  sourceRail?: WorkspaceMenuRail;
  pageLabels: GlobalSearchResult[];
  activatedModuleMenuItems: ActiveModuleMenuItem[];
  onSelectModule: (item: ModuleMenuSelection) => void;
  onNavigate: Navigate;
}) {
  const english = locale === "en";
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("nexora.workspace-menu") === "compact"; }
    catch { return false; }
  });
  const [mobile, setMobile] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 760px)").matches);
  const [open, setOpen] = useState<{ id: string; anchor: HTMLButtonElement; pinned: boolean } | null>(null);
  const railRef = useRef<HTMLElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const idPrefix = useId();
  const compact = mobile || collapsed;
  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const closeSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpen(current => current?.pinned ? current : null), 180);
  };
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 760px)");
    if (!query) return;
    const change = () => { setMobile(query.matches); setOpen(null); };
    query.addEventListener?.("change", change);
    return () => query.removeEventListener?.("change", change);
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!railRef.current?.contains(event.target as Node)) setOpen(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setOpen(null);
      open.anchor.focus();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [open]);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  useEffect(() => { setOpen(null); }, [token]);
  const toggleCompact = () => {
    const next = !collapsed;
    cancelClose();
    setOpen(null);
    setCollapsed(next);
    try { localStorage.setItem("nexora.workspace-menu", next ? "compact" : "expanded"); } catch { /* storage may be off */ }
  };
  const reveal = (id: string, anchor: HTMLButtonElement, pinned: boolean, moveFocus = false) => {
    cancelClose();
    setOpen(current => current?.id === id && current.pinned && pinned && !moveFocus
      ? null
      : { id, anchor, pinned });
    if (moveFocus) requestAnimationFrame(() => document.getElementById(idPrefix + "-" + id)?.querySelector<HTMLElement>("button")?.focus());
  };
  const navigateFromMenu: Navigate = (nextPage, label, rail) => {
    if (compact) {
      open?.anchor.focus();
      setOpen(null);
    }
    onNavigate(nextPage, label, rail);
  };
  const submenuProps = { page, locale, token, pageLabels, hiddenPages, sourceRail, onNavigate: navigateFromMenu,
    onSelectModule: (selection: ModuleMenuSelection) => {
      if (compact) { open?.anchor.focus(); setOpen(null); }
      onSelectModule(selection);
    }, activatedModuleMenuItems };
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
  const pageRailId = moduleForPage(page, sourceRail)?.railId;
  const isActive = (item: WorkbenchRailItem) => (exactItem ? item.page === page : item.id === pageRailId);
  const startEditing = () => {
    setOpen(null);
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
    <aside ref={railRef} className="workspace-rail" data-menu-compact={compact}
      onPointerEnter={cancelClose} onPointerLeave={compact && !mobile ? closeSoon : undefined}>
      <div className="workspace-rail-logo"><span className="workspace-rail-brand" aria-hidden="true"><Link2 size={17} /></span><b>Nexora ERP</b></div>
      <nav className="workspace-rail-nav" aria-label={english ? "Main navigation" : "Ana menü"}>
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const label = pageLabels.find(entry => entry.page === item.page && entry.label)?.label;
          const name = item.id === "customer-create"
            ? (english ? "Create customer card" : "Cari Kart Oluştur")
            : item.id === "inventory-stock-create"
              ? (english ? "Create stock card" : "Stok Kartı Oluştur")
              : item.id === "projects" ? label ?? item.label[english ? 1 : 0] : item.label[english ? 1 : 0];
          const active = isActive(item);
          const module = moduleMenus.find(menu => menu.railId === item.id);
          const hasMenu = !!module && subNavRows(module, hiddenPages).length > 0;
          const expanded = hasMenu && open?.id === item.id;
          const menuId = idPrefix + "-" + item.id;
          const panel = expanded && <WorkspaceSubNav {...submenuProps} railOverride={item.id}
            mode={compact ? "flyout" : "inline"} narrow={mobile} id={menuId} />;
          return (
            <div className="workspace-rail-entry" key={item.id}>
              <button type="button" className={`workspace-rail-item${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined} aria-label={name} title={compact && !hasMenu ? name : undefined}
                aria-expanded={hasMenu ? expanded : undefined} aria-controls={expanded ? menuId : undefined}
                onPointerEnter={compact && !mobile ? event => {
                  if (event.pointerType !== "mouse" || open?.pinned) return;
                  if (hasMenu) reveal(item.id, event.currentTarget, false); else setOpen(null);
                } : undefined}
                onKeyDown={hasMenu ? event => {
                  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                    event.preventDefault();
                    reveal(item.id, event.currentTarget, true, true);
                  }
                } : undefined}
                onClick={event => {
                  if (hasMenu) reveal(item.id, event.currentTarget, true, event.detail === 0 && !expanded);
                  else { setOpen(null); onNavigate(item.page); }
                }}>
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" /><span>{name}</span>
                {hasMenu && <ChevronRight className="workspace-rail-chevron" size={13} aria-hidden="true" />}
              </button>
              {expanded && (compact
                ? <MenuFlyout anchor={open.anchor} rail narrow={mobile} onEnter={cancelClose}>{panel}</MenuFlyout>
                : panel)}
            </div>
          );
        })}
        <div className="workspace-rail-entry workspace-rail-custom-entry">
          <button type="button" className="workspace-rail-item" aria-label={english ? "Custom" : "Özel"}
            aria-expanded={open?.id === "custom"} aria-controls={open?.id === "custom" ? idPrefix + "-custom" : undefined}
            onPointerEnter={compact && !mobile ? event => {
              if (event.pointerType === "mouse" && !open?.pinned) reveal("custom", event.currentTarget, false);
            } : undefined}
            onKeyDown={event => {
              if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                event.preventDefault(); reveal("custom", event.currentTarget, true, true);
              }
            }}
            onClick={event => reveal("custom", event.currentTarget, true, event.detail === 0 && open?.id !== "custom")}>
            <LayoutGrid size={18} aria-hidden="true" /><span>{english ? "Custom" : "Özel"}</span><ChevronRight className="workspace-rail-chevron" size={13} aria-hidden="true" />
          </button>
          <MenuFlyout anchor={open?.id === "custom" && compact ? open.anchor : null} rail narrow={mobile} onEnter={cancelClose}
            inline={!compact} hidden={open?.id !== "custom"}>
            <WorkspaceSubNav {...submenuProps} customOnly mode={compact ? "flyout" : "inline"} id={idPrefix + "-custom"} />
          </MenuFlyout>
        </div>
      </nav>
      {mobile && open && <div className="workspace-menu-mobile-scrim" aria-hidden="true"
        onClick={() => { setOpen(null); open.anchor.focus(); }} />}
      <div className="workspace-rail-footer">
        {!mobile && <button type="button" className="workspace-rail-edit workspace-rail-toggle"
          aria-label={collapsed ? (english ? "Expand menu" : "Menüyü aç") : (english ? "Collapse menu" : "Menüyü kapat")}
          onClick={toggleCompact}>
          {collapsed ? <PanelLeftOpen size={17} aria-hidden="true" /> : <PanelLeftClose size={17} aria-hidden="true" />}
          <span>{collapsed ? (english ? "Expand" : "Aç") : (english ? "Collapse" : "Kapat")}</span>
        </button>}
        <button type="button" className="workspace-rail-edit" aria-label={english ? "Edit menu" : "Menüyü düzenle"} onClick={startEditing}>
          <SlidersHorizontal size={17} aria-hidden="true" /><span>{english ? "Actions" : "Eylemler"}</span>
        </button>
      </div>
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

type Tab = { id: string; label: string };
type Navigate = (page: string, label?: string, sourceRail?: WorkspaceMenuRail) => void;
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
  sharedDefinitionRail?: SharedDefinitionRail;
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
  payrollMenuAccess?: PayrollMenuAccess;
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
  activatedModuleMenuItems: ActiveModuleMenuItem[];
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
    sharedDefinitionRail: tabSharedDefinitionRail,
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
    payrollMenuAccess = "denied",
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
    activatedModuleMenuItems,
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
  const sharedDefinitionRail = tabSharedDefinitionRail !== "modules" || tenant.role === "TenantAdmin" ? tabSharedDefinitionRail : undefined;
  const sourceRail = workCenterRail ?? sharedDefinitionRail;
  const onNavigateWithinWorkCenters: Navigate = (nextPage, label) => {
    const rail = isWorkCenterPage(page) ? workCenterRail ?? "manufacturing" : "manufacturing";
    onNavigate(nextPage, label, workCenterRailForPage(nextPage, rail));
  };
  const searchDialogId = useId();
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const [rightWidgetsOpen, setRightWidgetsOpen] = useState(() => {
    const defaultOpen = !(window.matchMedia?.("(max-width: 1450px)").matches ?? false);
    try {
      const saved = window.localStorage.getItem("nexora.workspace-right-widgets");
      return saved === "open" ? true : saved === "closed" ? false : defaultOpen;
    } catch {
      return defaultOpen;
    }
  });
  const pageParams = usePageParams(page);
  const [widgetSignals, setWidgetSignals] = useState<Record<string, WorkspaceWidgetSignal[]>>({});
  const registerWidgetSignal = useCallback((viewKey: string, signal: WorkspaceWidgetSignal) => {
    setWidgetSignals((current) => ({ ...current, [viewKey]: [...(current[viewKey] ?? []), signal] }));
    return () => setWidgetSignals((current) => {
      const remaining = current[viewKey]?.filter((value) => value !== signal);
      if (!remaining) return current;
      const next = { ...current };
      if (remaining.length) next[viewKey] = remaining;
      else delete next[viewKey];
      return next;
    });
  }, []);
  const activeWidgetSignals = widgetSignals[page] ?? [];
  const widgetSignal = activeWidgetSignals.find((value) => value.kind === "commerce-document") ?? activeWidgetSignals.at(-1);
  const hasRightWidgets = !standaloneStudio && workspacePageUsesWidgets(page, pageParams, widgetSignal);
  const showRightWidgets = hasRightWidgets && rightWidgetsOpen;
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
  // Sayfanın görünen başlığı (ör. düzenlenen kaydın adı) sekme adının yerine geçer; yoksa sabit ad kalır.
  const pageTitles = useWorkspacePageTitles();
  const shownTabs = useMemo(() => withPageTitles(moduleTabs, pageTitles), [moduleTabs, pageTitles]);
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
      {!standaloneStudio && (
        <WorkspaceRail page={page} locale={locale} token={token} role={tenant.role} hiddenPages={hiddenMenuPages}
          sourceRail={sourceRail} pageLabels={globalSearchPages} activatedModuleMenuItems={activatedModuleMenuItems}
          onSelectModule={onSelectModule} onNavigate={onNavigate} />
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
          className={`content workspace-content${standardListPages.has(page) ? " standard-list-screen" : ""}${showRightWidgets ? " with-reference-widgets" : ""}${hasRightWidgets && !rightWidgetsOpen ? " widgets-collapsed" : ""}`}
          onChangeCapture={(event) => {
            const target = event.target as HTMLElement;
            if (
              !requestCreateKind(page) && page !== SALES_REQUEST_EDIT_PAGE && page !== PRINT_DESIGN_PAGE && target.closest("form") &&
              !target.closest(".advanced-grid-search, input[type='search'], .tenant-page-filter") &&
              !target.closest(
                ".customer-search, .customer-toolbar, .global-search-dialog",
              )
            )
              onMarkDirty(page);
          }}
        >
          {hasRightWidgets && <CustomerReferenceSidebar token={token} page={page} locale={locale}
            open={showRightWidgets} onToggle={() => setRightWidgetsOpen((open) => !open)} />}
          <div className="workspace-page-main">
          <ActionBarSlotProvider hidePageBreadcrumbs={!standaloneStudio}>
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
          {/* Standalone forms can own the visible actions while keeping their scoped shortcuts. */}
          {!standaloneStudio && page !== "launcher" && page !== "dashboard" && page !== "customer-free-receipt" && page !== "supplier-free-payment" && page !== "supplier-payment-view" && page !== "customer-account-closing" && !requestCreateKind(page) && page !== SALES_REQUEST_EDIT_PAGE && page !== PRINT_DESIGN_PAGE && <ActionBar locale={locale} hideSave={["ai-settings", "audit", "integrations"].includes(page)} />}
          <WorkspaceWidgetSignalContext.Provider value={registerWidgetSignal}>
          <PrintDesignWorkspaceProvider key={tenant.id} openPages={moduleTabs.map(tab => tab.id)} atLimit={moduleTabs.length >= TAB_LIMIT}
            token={token} onCloseTab={onCloseTab} onFormDirty={onFormDirty}>
          <KeepAliveViews
            activeKey={page}
            openKeys={moduleTabs.map((tab) => tab.id)}
          >
            <Suspense
              fallback={<WorkspacePageLoading locale={locale} />}
            >
              {page === PRINT_DESIGN_PAGE ? <PrintDesignWorkspacePage /> : page === payrollPage && payrollMenuAccess !== "allowed"
                ? payrollMenuAccess === "checking"
                  ? <WorkspacePageLoading locale={locale} />
                  : <div className="alert inline-alert" role="status">{locale === "en"
                    ? "You do not have permission to open Payroll and pay."
                    : "Bordro ve ücret ekranını açma yetkiniz yok."}</div>
                : <WorkspacePageRouter
                page={page}
                employeeEditorOpen={moduleTabs.some(tab => tab.id === "hr-employee-create")}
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
                onCloseWorkspaceTab={onCloseTab}
                onFormDirty={onFormDirty}
                onLocaleChange={onLocaleChange}
                onThemeChange={onThemeChange}
                requestApi={requestApi}
                onOpenStudio={onOpenStudio}
                onDevelopModuleStarter={onDevelopModuleStarter}
              />}
            </Suspense>
          </KeepAliveViews>
          </PrintDesignWorkspaceProvider>
          </WorkspaceWidgetSignalContext.Provider>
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
        </section>
      </main>
    </div>
  );
}
