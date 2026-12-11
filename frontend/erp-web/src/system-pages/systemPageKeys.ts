/**
 * Screen keys that have a standard system page definition (`src/Hosts/AIERP.Api/SystemPages/Standards/<key>.json`).
 * The runtime map only ever lists these keys, so any other built-in screen renders its legacy page without waiting for
 * the map. `systemPageKeys.test.ts` keeps this list in sync with the API's standards folder.
 */
export const systemPageScreenKeys: ReadonlySet<string> = new Set(["crm-opportunities", "crm-opportunity-create", "customer-card", "customer-create", "customer-ledger", "customer-payment-terms", "customers", "finance-account-create", "finance-accounts", "finance-banks", "finance-journal-ledger", "finance-journal-voucher-document", "finance-ledger-chart", "finance-trial-balance", "fixed-asset-assignments", "fixed-asset-card", "fixed-asset-categories", "fixed-asset-create", "fixed-asset-depreciation-report", "fixed-asset-depreciation-run", "fixed-assets", "foreign-trade", "foreign-trade-case", "hr-attendance", "hr-employee-create", "hr-employees", "hr-leave-requests", "hr-period-summary", "hr-workplace-calendar", "inventory-categories", "inventory-cost", "inventory-locations", "inventory-stock", "inventory-stock-card", "inventory-stock-create", "inventory-stock-movements", "inventory-tracking", "inventory-transfer-document", "inventory-transfers", "inventory-units", "inventory-vat-rates", "inventory-warehouses", "manufacturing-cost-variance", "manufacturing-order-create", "manufacturing-orders", "manufacturing-recipe-document", "manufacturing-recipes", "purchase-invoice-document", "purchase-order-document", "sales-campaign-performance", "sales-customer-requests", "sales-deliveries", "sales-delivery-document", "sales-distribution", "sales-invoice-document", "sales-invoices", "sales-order-document", "sales-orders", "sales-promotions", "sales-purchase-delivery-notes", "sales-purchase-invoice-drafts", "sales-purchase-invoices", "sales-purchase-quotes", "sales-purchase-receipts", "sales-purchase-returns", "sales-purchasing", "sales-quote-document", "sales-quotes", "sales-requests", "sales-returns"]);

/**
 * Built-in keys a standard declares as `aliases` (e.g. `customer-edit` opens `customer-create` with `customerId`). They
 * wait for the runtime map like system-page keys; `systemPageKeys.test.ts` keeps this list in sync with the standards.
 */
export const HR_EMPLOYEE_VIEW_TAB = "hr-employee-view";
export const systemPageAliasKeys: ReadonlySet<string> = new Set(["customer-edit", HR_EMPLOYEE_VIEW_TAB]);

export const canBeSystemPage = (key: string) => systemPageScreenKeys.has(key);
export const canBeSystemPageAlias = (key: string) => systemPageAliasKeys.has(key);
