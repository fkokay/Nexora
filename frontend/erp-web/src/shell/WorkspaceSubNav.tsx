import { lazy, Suspense, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronRight, FileText, Folder, Landmark, Package, Settings2, ShoppingCart, Users } from "lucide-react";
import type { GlobalSearchResult, Locale } from "../WorkspaceComponents";
import type { ModuleMenuSelection } from "../ModuleMarketplacePage";
import { TenantCustomMenuNavigation } from "../TenantCustomMenuNavigation";
import { financePageTitles } from "../financeCatalog";
import { manufacturingPageTitle, standalonePageTitle } from "../workspace-navigation";
import type { ActiveModuleMenuItem } from "../useWorkspaceMenuData";
import { moduleForPage, moduleMenus, subNavRowForPage, subNavRows, workspaceMenuRailForPage, type WorkspaceMenuRail } from "./moduleMenus";

const TenantModuleNavigation = lazy(() =>
  import("../ModuleMarketplacePage").then((module) => ({
    default: module.TenantModuleNavigation,
  })),
);

export function MenuFlyout({ anchor, rail, narrow, inline, hidden, onEnter, children }: {
  anchor: HTMLButtonElement | null;
  rail?: boolean;
  narrow?: boolean;
  inline?: boolean;
  hidden?: boolean;
  onEnter?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!anchor || narrow || inline) return;
    const panel = ref.current;
    if (!panel) return;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const railRight = anchor.closest(".workspace-rail")?.getBoundingClientRect().right;
      const origin = rail ? (railRight ?? rect.right) : (anchor.closest(".workspace-menu-flyout")?.getBoundingClientRect().right ?? rect.right);
      const left = origin - 2;
      panel.style.left = Math.max(6, Math.min(left, window.innerWidth - panel.offsetWidth - 6)) + "px";
      panel.style.top = Math.max(6, Math.min(rect.top, window.innerHeight - panel.offsetHeight - 6)) + "px";
      panel.dataset.clamped = String(rect.top + panel.offsetHeight + 6 > window.innerHeight);
      panel.style.setProperty("--menu-anchor-notch", Math.max(12, rect.top + rect.height / 2 - panel.getBoundingClientRect().top) + "px");
    };
    position();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(position) : null;
    observer?.observe(panel);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [anchor, rail, narrow, inline]);
  return <div ref={ref} hidden={hidden} className={inline ? "workspace-menu-inline" : `workspace-menu-flyout ${rail ? "workspace-menu-flyout-primary" : "workspace-menu-flyout-child"}`}
    onPointerEnter={onEnter}>{children}</div>;
}

type Props = {
  page: string;
  railOverride?: string;
  mode?: "inline" | "flyout";
  narrow?: boolean;
  customOnly?: boolean;
  id?: string;
  locale: Locale;
  token: string;
  /** Screen labels as the tabs and global search show them (includes tenant renames). */
  pageLabels: GlobalSearchResult[];
  /** Standard pages the tenant hid from the module sub-menu (Studio → Menüler). */
  hiddenPages?: ReadonlySet<string>;
  sourceRail?: WorkspaceMenuRail;
  onNavigate: (page: string, label?: string, sourceRail?: WorkspaceMenuRail) => void;
  onSelectModule: (selection: ModuleMenuSelection) => void;
  activatedModuleMenuItems: ActiveModuleMenuItem[];
};

/**
 * Module sub-menu next to the icon rail: the current module's screens and the tenant's
 * own entries ("Özel"). It stays mounted on every page and width (CSS hides it below
 * 1280px). Activated-module entries are shared with the global search.
 */
export function WorkspaceSubNav({ page, locale, token, pageLabels, hiddenPages, sourceRail, onNavigate, onSelectModule, activatedModuleMenuItems,
  id, railOverride, mode, narrow, customOnly }: Props) {
  const english = locale === "en";
  const menu = customOnly ? undefined : railOverride ? moduleMenus.find(({ railId }) => railId === railOverride) : moduleForPage(page, sourceRail);
  const groupsId = useId();
  const [child, setChild] = useState<{ group: string; anchor: HTMLButtonElement; pinned: boolean } | null>(null);
  const childTimer = useRef<number | undefined>(undefined);
  const cancelChildClose = () => window.clearTimeout(childTimer.current);
  useLayoutEffect(() => () => window.clearTimeout(childTimer.current), []);
  const closeChildSoon = () => {
    cancelChildClose();
    childTimer.current = window.setTimeout(() => setChild(current => current?.pinned ? current : null), 160);
  };
  const openChild = (group: string, anchor: HTMLButtonElement, pinned: boolean, focus = false) => {
    cancelChildClose();
    setChild(current => current?.group === group && current.pinned && pinned && !focus ? null : { group, anchor, pinned });
    if (focus) requestAnimationFrame(() => document.getElementById(groupsId)?.querySelector<HTMLElement>("button")?.focus());
  };
  const activeRow = subNavRowForPage(page);
  const title = menu ? menu.title[english ? 1 : 0] : "";
  const labelFor = (key: string) => {
    const raw = key.replace(/[-_]/g, " ");
    const published = pageLabels.find((item) => item.page === key)?.label;
    // The authorized search index can omit this built-in page; its rail label must still be localized.
    if (!published || published === raw) {
      if (key === "manufacturing-orders") return manufacturingPageTitle(key, locale);
      if (key === "finance-maturities") return english ? "Maturity tracking" : financePageTitles[key];
    }
    return published ?? standalonePageTitle(key, locale) ?? raw;
  };
  const rows = menu ? subNavRows(menu, hiddenPages) : [];
  const financeGroups: [string, string[]][] = [
    [english ? "Cash and banking" : "Kasa ve banka", ["finance-accounts", "finance-banks", "finance-statements", "finance-account-create", "finance-account-transactions", "finance-statement-lines", "finance-statement-unmatched-book"]],
    [english ? "Receivables, payables and financing" : "Alacak, borç ve finansman", ["finance-maturities", "finance-maturity-aging", "finance-instruments", "finance-credit-facilities", "finance-credit-facility-create", "finance-credit-schedule-create", "finance-credit-movement-create", "finance-credit-repayment-create", "finance-credit-security-create"]],
    [english ? "Cash and budget" : "Nakit ve bütçe", ["finance-cash-flow", "finance-budget", "finance-cash-budget", "finance-cash-flow-forecast", "finance-cash-flow-report", "finance-budget-scenarios"]],
    [english ? "Foreign currency" : "Döviz", ["finance-fx", "finance-exposure", "finance-fx-exposure", "finance-fx-revaluations", "finance-fx-revaluation-lines"]],
    [english ? "General ledger" : "Genel muhasebe", ["finance-ledger", "finance-ledger-chart", "finance-ledger-mappings", "finance-journal-ledger", "finance-journal-voucher-document", "finance-journal-vouchers", "finance-transfer-sources", "finance-journals"]],
    [english ? "Financial statements" : "Mali tablolar", ["finance-trial-balance", "finance-balance-sheet", "finance-income-statement"]],
  ];
  const assignedFinancePages = new Set(financeGroups.flatMap(([, keys]) => keys));
  const groupedFinanceRows = financeGroups.map(([group, keys], index) => [
    group,
    rows.filter(key => keys.includes(key) || (index === financeGroups.length - 1 && !assignedFinancePages.has(key))),
  ] as const);
  const isFinance = menu?.railId === "finance";
  const definitionGroups: [string, string[]][] = [
    [english ? "Company" : "Firma", ["address-definitions"]],
    [english ? "Customer accounts" : "Cari hesaplar", ["customer-groups", "customer-payment-terms"]],
    [english ? "Inventory" : "Stok", ["inventory-categories", "inventory-units", "inventory-vat-rates"]],
    [english ? "Fixed assets" : "Duran varlıklar", ["fixed-asset-categories"]],
    [english ? "Manufacturing" : "Üretim", ["manufacturing-work-centers", "manufacturing-setup-families"]],
    [english ? "Workplace and calendar" : "İşyeri ve takvim", ["hr-workplace-calendar"]],
  ];
  const isDefinitions = menu?.railId === "modules";
  const navigate = (key: string) => {
    const rail = workspaceMenuRailForPage(key, menu?.railId);
    if (rail) onNavigate(key, undefined, rail);
    else onNavigate(key);
  };
  const renderRow = (key: string) => {
    const Icon = /customer|supplier|hr-/.test(key) ? Users : /inventory|warehouse/.test(key) ? Package
      : /finance/.test(key) ? Landmark : /sales/.test(key) ? ShoppingCart : /settings|address/.test(key) ? Settings2 : FileText;
    return <button type="button" key={key} className={`workspace-subnav-item${key === activeRow ? " active" : ""}`}
      aria-current={key === activeRow ? "page" : undefined} onClick={() => navigate(key)}>{mode === "flyout" && <Icon size={15} aria-hidden="true" />}<span>{labelFor(key)}</span></button>;
  };
  const groups = (isFinance ? groupedFinanceRows : isDefinitions
    ? definitionGroups.map(([group, keys]) => [group, rows.filter(key => keys.includes(key))] as const) : [])
    .filter(([, groupRows]) => groupRows.length > 0);
  const selectedGroup = groups.find(([group]) => group === child?.group);
  if (mode) return (
    <aside id={id} className={`workspace-subnav workspace-subnav-${mode}`} aria-label={title || (english ? "Custom menu" : "Özel menü")}
      onKeyDown={event => {
        if (!child || (event.key !== "Escape" && !(event.key === "ArrowLeft" && document.getElementById(groupsId)?.contains(event.target as Node)))) return;
        event.preventDefault();
        event.stopPropagation();
        setChild(null);
        requestAnimationFrame(() => child.anchor.focus());
      }}>
      {menu && <nav aria-label={title} hidden={narrow && !!selectedGroup}>
        {mode === "flyout" && <div className="workspace-subnav-group workspace-menu-flyout-caption">{title}</div>}
        {groups.length ? groups.map(([group, groupRows]) => mode === "inline"
          ? <details className="workspace-subnav-accordion" key={group} open={groupRows.includes(activeRow)}>
              <summary>{group}</summary>{groupRows.map(renderRow)}
            </details>
          : <button key={group} type="button" className="workspace-subnav-item workspace-menu-group-trigger"
              aria-expanded={child?.group === group} aria-controls={child?.group === group ? groupsId : undefined}
              onPointerEnter={event => { if (!narrow && event.pointerType === "mouse" && !child?.pinned) openChild(group, event.currentTarget, false); }}
              onPointerLeave={narrow ? undefined : closeChildSoon}
              onKeyDown={event => { if (event.key === "ArrowRight") {
                event.preventDefault(); openChild(group, event.currentTarget, true, true);
              } }}
              onClick={event => openChild(group, event.currentTarget, true, narrow || event.detail === 0)}>
                <Folder size={15} aria-hidden="true" /><span>{group}</span><ChevronRight size={14} aria-hidden="true" />
            </button>)
          : rows.map(renderRow)}
      </nav>}
      {child && selectedGroup && <MenuFlyout anchor={child.anchor} narrow={narrow} onEnter={cancelChildClose}>
        <div onPointerLeave={narrow ? undefined : closeChildSoon}>
          <nav id={groupsId} aria-label={selectedGroup[0]}>
            {narrow && <button type="button" className="workspace-subnav-item workspace-menu-back" onClick={() => {
              setChild(null);
              requestAnimationFrame(() => child.anchor.focus());
            }}><ArrowLeft size={15} aria-hidden="true" />{english ? "Back" : "Geri"}</button>}
            <div className="workspace-subnav-group workspace-menu-flyout-caption">{selectedGroup[0]}</div>
            {selectedGroup[1].map(renderRow)}
          </nav>
        </div>
      </MenuFlyout>}
      {customOnly && <div className="workspace-subnav-custom">
        <Suspense fallback={null}>
          <TenantModuleNavigation items={activatedModuleMenuItems} page={page} onSelect={onSelectModule} />
        </Suspense>
        <TenantCustomMenuNavigation token={token} page={page} onSelect={onNavigate} />
      </div>}
    </aside>
  );
  return (
    <aside className="workspace-subnav" aria-label={english ? "Module menu" : "Modül menüsü"}>
      {menu && (
        <>
          <div className="workspace-subnav-title">{title}</div>
          <nav aria-label={title}>
            {isFinance ? groupedFinanceRows.map(([group, groupRows]) => groupRows.length > 0 && (
              <details className="workspace-subnav-accordion" key={group} open={groupRows.includes(activeRow)}>
                <summary>{group}</summary>
                {groupRows.map((key) => (
                  <button type="button" key={key} className={`workspace-subnav-item${key === activeRow ? " active" : ""}`}
                    aria-current={key === activeRow ? "page" : undefined} onClick={() => onNavigate(key)}>{labelFor(key)}</button>
                ))}
              </details>
            )) : isDefinitions ? definitionGroups.map(([group, keys]) => {
              const groupRows = rows.filter((key) => keys.includes(key));
              return groupRows.length > 0 && <details className="workspace-subnav-accordion" key={group} open={groupRows.includes(activeRow)}>
                <summary>{group}</summary>
                {groupRows.map(renderRow)}
              </details>;
            }) : rows.map((key) => (
              <button
                type="button"
                key={key}
                className={`workspace-subnav-item${key === activeRow ? " active" : ""}`}
                aria-current={key === activeRow ? "page" : undefined}
                onClick={() => navigate(key)}
              >
                {labelFor(key)}
              </button>
            ))}
          </nav>
        </>
      )}
      <div className="workspace-subnav-custom">
        <div className="workspace-subnav-group">{english ? "Custom" : "Özel"}</div>
        <Suspense fallback={null}>
          <TenantModuleNavigation items={activatedModuleMenuItems} page={page} onSelect={onSelectModule} />
        </Suspense>
        <TenantCustomMenuNavigation token={token} page={page} onSelect={onNavigate} />
      </div>
    </aside>
  );
}
