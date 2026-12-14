import { lazy, Suspense } from "react";
import type { GlobalSearchResult, Locale } from "../WorkspaceComponents";
import type { ModuleMenuSelection } from "../ModuleMarketplacePage";
import { TenantCustomMenuNavigation } from "../TenantCustomMenuNavigation";
import { standalonePageTitle } from "../workspace-navigation";
import type { ActiveModuleMenuItem } from "../useWorkspaceMenuData";
import { moduleForPage, subNavRowForPage, subNavRows, workspaceMenuRailForPage, type WorkspaceMenuRail } from "./moduleMenus";

const TenantModuleNavigation = lazy(() =>
  import("../ModuleMarketplacePage").then((module) => ({
    default: module.TenantModuleNavigation,
  })),
);

type Props = {
  page: string;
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
export function WorkspaceSubNav({ page, locale, token, pageLabels, hiddenPages, sourceRail, onNavigate, onSelectModule, activatedModuleMenuItems }: Props) {
  const english = locale === "en";
  const menu = moduleForPage(page, sourceRail);
  const activeRow = subNavRowForPage(page);
  const title = menu ? menu.title[english ? 1 : 0] : "";
  const labelFor = (key: string) =>
    pageLabels.find((item) => item.page === key)?.label ?? standalonePageTitle(key, locale) ?? key.replace(/[-_]/g, " ");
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
    [english ? "Company" : "Firma", ["address-definitions", "settings-series"]],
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
  const renderRow = (key: string) => (
    <button type="button" key={key} className={`workspace-subnav-item${key === activeRow ? " active" : ""}`}
      aria-current={key === activeRow ? "page" : undefined} onClick={() => navigate(key)}>{labelFor(key)}</button>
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
