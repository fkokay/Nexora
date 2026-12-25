import { projectIdFromPage } from "../operational-projects/projectWorkspace";
import { financePageTitles } from "../financeCatalog";
import {
  inventoryPageTitles,
  manufacturingPageTitles,
  purchasingNavigationPages,
  salesNavigationPages,
} from "../workspace-navigation";

/** One rail module and the screens listed in its sub-menu. `railId` is a `workbenchRailItems` id. */
export type ModuleMenu = { railId: string; title: [tr: string, en: string]; pages: string[] };

/** Create/edit screens that belong to a module but are not sub-menu rows; the parent row stays highlighted. */
export const SUBROUTE_PARENTS: Record<string, string> = {
  "customer-create": "customers",
  "customer-edit": "customers",
  "customer-card": "customers",
  "crm-opportunity-create": "crm-opportunities",
  "hr-employee-create": "hr-employees",
  "hr-employee-view": "hr-employees",
  "foreign-trade-case": "foreign-trade",
  "inventory-stock-create": "inventory-stock",
  "inventory-stock-card": "inventory-stock",
  "sales-quote-create": "sales-quotes",
  "sales-customer-request-create": "sales-customer-requests",
  "sales-customer-request-view": "sales-customer-requests",
  "sales-customer-request-edit": "sales-customer-requests",
  "purchase-request-create": "sales-requests",
  "purchase-request-view": "sales-requests",
  "purchase-request-edit": "sales-requests",
  "purchase-quote-create": "sales-purchase-quotes",
  "purchase-request-quote-create": "sales-requests",
  "purchase-delivery-create": "sales-purchase-delivery-notes",
  "purchase-receipt-create": "sales-purchase-receipts",
  "purchase-return-create": "sales-purchase-returns",
  "purchase-request-order-create": "sales-requests",
  "purchase-quote-order-create": "sales-requests",
  "purchase-order-receipt-create": "sales-purchasing",
  "purchase-invoice-payment-create": "sales-purchase-invoices",
  "commercial-contract-create": "commercial-contracts",
  "sales-order-create": "sales-orders",
  "sales-order-document": "sales-orders",
  "finance-journal-voucher-document": "finance-journal-ledger",
  "sales-quote-document": "sales-quotes",
  "sales-campaign-performance": "sales-promotions",
  'purchase-order-document': 'sales-purchasing',
  'purchase-invoice-document': 'sales-purchase-invoices',
  'sales-purchase-invoice-entry': 'sales-purchase-invoices',
  "inventory-transfer-document": "inventory-transfers",
  "sales-invoice-document": "sales-invoices",
  "sales-delivery-document": "sales-deliveries",
  "sales-delivery-create": "sales-deliveries",
  "finance-instrument-create": "finance-instruments",
  "finance-account-create": "finance-accounts",
  "finance-credit-facility-create": "finance-credit-facilities",
  "finance-credit-institutions": "finance-credit-facilities",
  "finance-credit-schedule-create": "finance-credit-facilities",
  "finance-credit-movement-create": "finance-credit-facilities",
  "finance-credit-repayment-create": "finance-credit-facilities",
  "finance-credit-security-create": "finance-credit-facilities",
  "manufacturing-recipe-document": "manufacturing-recipes",
  "manufacturing-work-center-create": "manufacturing-work-centers",
  "manufacturing-work-center-view": "manufacturing-work-centers",
  "manufacturing-order-create": "manufacturing-orders",
  "fixed-asset-create": "fixed-assets",
  "fixed-asset-card": "fixed-assets",
};

/** Screens outside every module: home, assistant, settings and platform/customization tools. */
export const STANDALONE_PAGES: string[] = [
  // Eski oluşturma sayfaları: Belge ekranına yönlendirir, menüde yer almaz.
  "sales-invoice-create",
  "finance-journal-vouchers",
  "manufacturing-recipe-create",
  "launcher",
  "dashboard",
  "erp-assistant",
  "settings",
  "ai-settings",
  "settings-members",
  "settings-e-transactions",
  "settings-notifications",
  "settings-storage",
  "settings-system",
  "company-settings",
  "license-settings",
  "modules",
  "audit",
  "access",
  "integrations",
  "projects",
  "workflows",
  "custom-forms",
  "custom-lists",
  "custom-menus",
  "business-rules",
  "screen-views",
  "sales-purchase-order-create",
];

const warehousePages = ["inventory-warehouses", "inventory-stock-count", "inventory-transfers", "inventory-transfer-document", "inventory-locations", "warehouse-location-report", "warehouse-transfer-report"];

export const moduleMenus: ModuleMenu[] = [
  {
    railId: "customers",
    title: ["Cari Hesaplar", "Customer accounts"],
    pages: ["customers", "customer-create", "customer-edit", "customer-ledger", "customer-card", "customer-balance-report", "customer-aging-report", "customer-groups", "customer-payment-terms", "crm-opportunities", "crm-opportunity-create"],
  },
  {
    railId: "inventory",
    title: ["Stok", "Inventory"],
    pages: Object.keys(inventoryPageTitles).filter((page) => !warehousePages.includes(page)),
  },
  {
    railId: "warehouse",
    title: ["Depo", "Warehousing"],
    pages: warehousePages,
  },
  {
    railId: "sales",
    title: ["Satış", "Sales"],
    pages: [...salesNavigationPages, "sales-customer-request-create", "sales-customer-request-view", "sales-customer-request-edit", "sales-quote-create", "sales-order-create", "sales-order-document", "sales-quote-document", "sales-invoice-document", "sales-delivery-document", "sales-delivery-create", "sales-campaign-performance"],
  },
  {
    railId: "purchasing",
    title: ["Satın Alma", "Purchasing"],
    pages: [...purchasingNavigationPages, "purchase-request-create", "purchase-request-view", "purchase-request-edit", "purchase-quote-create", "purchase-request-quote-create", "purchase-delivery-create", "purchase-receipt-create", "purchase-return-create", "purchase-request-order-create", "purchase-quote-order-create", "purchase-order-receipt-create", "purchase-invoice-payment-create", "commercial-contract-create"],
  },
  {
    railId: "finance",
    title: ["Finans", "Finance"],
    pages: [...Object.keys(financePageTitles), "finance-account-create", "finance-journal-voucher-document", "finance-instrument-create", "finance-credit-institutions"],
  },
  {
    railId: "manufacturing",
    title: ["Üretim", "Production"],
    pages: Object.keys(manufacturingPageTitles),
  },
  {
    railId: "human-resources",
    title: ["İnsan Kaynakları", "Human resources"],
    pages: ["hr-employees", "hr-employee-create", "hr-employee-view", "hr-leave-requests", "hr-attendance", "hr-workplace-calendar", "hr-period-summary", "human-resources", "hr-payroll-rule-sets"],
  },
  { railId: "fixed-assets", title: ["Duran Varlıklar", "Fixed assets"], pages: ["fixed-assets", "fixed-asset-create", "fixed-asset-card", "fixed-asset-depreciation-run", "fixed-asset-assignments", "fixed-asset-depreciation-report", "fixed-asset-categories"] },
  { railId: "foreign-trade", title: ["Dış Ticaret", "Foreign trade"], pages: ["foreign-trade", "foreign-trade-case", "foreign-trade-reports"] },
  { railId: "reports", title: ["Raporlar", "Reports"], pages: ["reports", "ready-reports"] },
  { railId: "modules", title: ["Tanımlar", "Definitions"], pages: ["address-definitions", "customer-groups", "customer-payment-terms", "inventory-categories", "inventory-units", "inventory-vat-rates", "fixed-asset-categories", "manufacturing-work-centers", "manufacturing-setup-families", "hr-workplace-calendar"] },
];

/**
 * Sub-menu rows of a module: create/edit screens are never rows, and pages the tenant hid in
 * Studio (Menüler) are left out. Hiding is presentation only; the page stays reachable by route and permissions.
 */
export function subNavRows(menu: ModuleMenu, hiddenPages?: ReadonlySet<string>): string[] {
  return menu.pages.filter((key) => !(key in SUBROUTE_PARENTS) && !hiddenPages?.has(key));
}

const menuByPage = new Map(moduleMenus.flatMap((menu) => menu.pages.map((page) => [page, menu] as const)));

export type WorkCenterRail = "manufacturing" | "modules";
export type SharedDefinitionRail = "customers" | "inventory" | "fixed-assets" | "human-resources" | "manufacturing" | "modules";
export type WorkspaceMenuRail = WorkCenterRail | SharedDefinitionRail;

export function isWorkCenterPage(page: string): boolean {
  return page === "manufacturing-work-centers" || page === "manufacturing-work-center-create" || page === "manufacturing-work-center-view";
}

export function workCenterRailForPage(page: string, rail?: string): WorkCenterRail | undefined {
  return isWorkCenterPage(page) && (rail === "manufacturing" || rail === "modules") ? rail : undefined;
}

const sharedDefinitionSources = new Map<string, Exclude<SharedDefinitionRail, "modules">>([
  ["customer-groups", "customers"],
  ["customer-payment-terms", "customers"],
  ["inventory-categories", "inventory"],
  ["inventory-units", "inventory"],
  ["inventory-vat-rates", "inventory"],
  ["fixed-asset-categories", "fixed-assets"],
  ["hr-workplace-calendar", "human-resources"],
  ["manufacturing-setup-families", "manufacturing"],
]);

export function sharedDefinitionRailForPage(page: string, rail?: string): SharedDefinitionRail | undefined {
  const source = sharedDefinitionSources.get(page);
  return source && (rail === source || rail === "modules") ? rail : undefined;
}

/** Only these explicitly shared routes can inherit a standard submenu's origin. */
export function workspaceMenuRailForPage(page: string, rail?: string): WorkspaceMenuRail | undefined {
  return workCenterRailForPage(page, rail) ?? sharedDefinitionRailForPage(page, rail);
}

export function moduleForPage(page: string, sourceRail?: WorkspaceMenuRail): ModuleMenu | undefined {
  // Both menus open the exact same route. Unscoped links and bookmarks keep their existing default.
  const rail = workspaceMenuRailForPage(page, sourceRail) ?? (isWorkCenterPage(page) ? "manufacturing" : undefined);
  return rail ? moduleMenus.find((menu) => menu.railId === rail) : menuByPage.get(page);
}

/** The sub-menu row that represents `page` (its parent for create/edit screens). */
export function subNavRowForPage(page: string): string {
  return projectIdFromPage(page) ? "projects" : SUBROUTE_PARENTS[page] ?? page;
}
