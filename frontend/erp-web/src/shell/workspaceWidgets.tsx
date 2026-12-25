import { PRINT_DESIGN_PAGE } from "../commerce-print/printDesignRoute";
import { settingsCategoryForRoute } from "../workspace-settings/settingsRoutes";
import { createContext, useContext, useLayoutEffect } from "react";
import { ViewKeyContext } from "../commands/CommandProvider";
import { VIEW_MODE_PARAM, VIEW_MODE_VALUE } from "../custom-page/pageActions";
import { projectIdFromPage } from "../operational-projects/projectWorkspace";
import type { PageParams } from "../pageNavigation";
import { requestCreateKind } from "../request-create/requestCreateNavigation";

// Full-page record templates and their legacy routes. Read-only card routes (customer-card,
// inventory-stock-card, hr-employee-view, …) are intentionally not in this set.
const recordEditors = new Set([
  "customer-create", "customer-edit", "inventory-stock-create", "crm-opportunity-create",
  "fixed-asset-create", "foreign-trade-case", "hr-employee-create", "finance-account-create",
  "manufacturing-order-create",
]);

const nativeEditors = new Set([
  PRINT_DESIGN_PAGE,
  "customer-free-receipt",
  "supplier-free-payment",
  "customer-account-closing",
  "manufacturing-recipe-create", "manufacturing-recipe-document", "manufacturing-work-center-create", "manufacturing-work-center-view",
  "sales-order-create", "sales-quote-create", "sales-delivery-create", "sales-invoice-create", "sales-purchase-order-create",
  "finance-instrument-create", "finance-journal-vouchers", "finance-credit-facility-create", "finance-credit-schedule-create",
  "finance-credit-movement-create", "finance-credit-repayment-create", "finance-credit-security-create",
]);

// A document route can show a draft editor or a read-only posted record. Don't mount the widgets
// until the document model confirms the current record is read-only.
const documentRoutes = new Set(["inventory-transfer-document", "finance-journal-voucher-document"]);

// Keep the workspace rail on commerce lists, but never mount it on a document tab.
const commerceDocumentRoutes = new Set([
  "sales-order-document", "sales-quote-document", "sales-delivery-document", "sales-invoice-document",
  "purchase-order-document", "purchase-invoice-document", "purchase-invoice-view", "sales-invoice-view",
  "sales-customer-request-view", "sales-customer-request-edit", "purchase-request-view", "purchase-request-edit", "purchase-quote-create", "purchase-request-quote-create", "purchase-delivery-create", "purchase-receipt-create", "purchase-return-create", "purchase-request-order-create", "purchase-quote-order-create", "purchase-order-receipt-create", "purchase-invoice-payment-create", "purchase-receipt-view", "supplier-payment-view",
]);

// These built-in list dialogs open the whole record, not a row preview or an auxiliary command.
const commerceDocumentDialogs: Readonly<Record<string, readonly string[]>> = {
  "sales-customer-requests": ["detayPenceresi", "duzenlePenceresi", "yeniPenceresi"],
  "sales-requests": ["talepDetayPenceresi", "teklifPenceresi", "yeniTalepPenceresi", "siparisPenceresi", "teklifSiparisPenceresi"],
  "sales-purchase-quotes": ["teklifPenceresi", "yeniTeklifPenceresi"],
  "sales-orders": ["siparisPenceresi"],
  "sales-purchasing": ["siparisDetayPenceresi"],
  "sales-deliveries": ["irsaliyePenceresi"],
  "sales-purchase-delivery-notes": ["irsaliyeDetayPenceresi", "yeniIrsaliyePenceresi"],
  "sales-invoices": ["faturaPenceresi"],
  "sales-purchase-invoices": ["belgePenceresi"],
  "sales-returns": ["belgePenceresi"],
  "sales-purchase-returns": ["belgePenceresi", "iadePenceresi"],
};

export function commerceDocumentDialogOpen(page: string | undefined, dialogs: Readonly<Record<string, boolean>>): boolean {
  return !!page && Object.hasOwn(commerceDocumentDialogs, page) && commerceDocumentDialogs[page].some((id) => dialogs[id] === true);
}

export type WorkspaceWidgetSignal = { kind: "read-only-document"; id: string }
  | { kind: "customer-overview"; id: string }
  | { kind: "employee-overview"; id: string }
  | { kind: "purchase-invoice-detail"; id: string }
  | { kind: "sales-invoice-detail"; id: string }
  | { kind: "published-page" }
  | { kind: "commerce-document" };

export function workspacePageUsesWidgets(page: string, params: PageParams, signal?: WorkspaceWidgetSignal): boolean {
  // Settings categories (including old direct links) own their entire workspace.
  if (settingsCategoryForRoute(page) || page === "inventory-stock-card" || page === "manufacturing-work-centers" || commerceDocumentRoutes.has(page) || signal?.kind === "commerce-document") return false;
  if (page === "fixed-asset-depreciation-run" || page === "foreign-trade" || page === "manufacturing-oee") return false;
  if (page === "manufacturing-quality" || page === "address-definitions") return false;
  if (page === "sales-purchase-invoices" && signal?.kind === "purchase-invoice-detail") return false;
  if (page === "sales-invoices" && signal?.kind === "sales-invoice-detail") return false;
  if (page === "fixed-asset-depreciation-report" || page === "reports") return false;
  if (page === "finance-ledger") return false;
  if (page === "finance-cash-flow") return false;
  if (page === "customer-create" && params[VIEW_MODE_PARAM] === VIEW_MODE_VALUE
    && signal?.kind === "customer-overview" && params.customerId === signal.id) return false;
  if (page === "hr-employee-view" && params[VIEW_MODE_PARAM] === VIEW_MODE_VALUE
    && signal?.kind === "employee-overview" && params.employeeId === signal.id) return false;
  if (recordEditors.has(page)) return params[VIEW_MODE_PARAM] === VIEW_MODE_VALUE;
  if (nativeEditors.has(page) || requestCreateKind(page) || projectIdFromPage(page)) return false;
  const readOnlyDocument = !!params.id && signal?.kind === "read-only-document" && params.id === signal.id;
  if (documentRoutes.has(page)) return readOnlyDocument;
  // An arbitrary published page has no route-level template information.
  if (page.startsWith("custom-page:")) return signal?.kind === "published-page" || readOnlyDocument;
  return true;
}

export const WorkspaceWidgetSignalContext =
  createContext<((viewKey: string, signal: WorkspaceWidgetSignal) => () => void) | null>(null);

/** Hide the rail for a document hosted within a list tab, and restore it on close. */
export function useCommerceDocumentWidgetsHidden(open: boolean) {
  const register = useContext(WorkspaceWidgetSignalContext);
  const viewKey = useContext(ViewKeyContext);
  useLayoutEffect(() => open && register ? register(viewKey, { kind: "commerce-document" }) : undefined,
    [open, register, viewKey]);
}

/** Only the standard overview suppresses widgets; customized read-only cards keep their shell. */
export function useCustomerOverviewWidgetsHidden(customerId: string | null) {
  const register = useContext(WorkspaceWidgetSignalContext);
  const viewKey = useContext(ViewKeyContext);
  useLayoutEffect(() => customerId && register ? register(viewKey, { kind: "customer-overview", id: customerId }) : undefined,
    [customerId, register, viewKey]);
}

export function useEmployeeOverviewWidgetsHidden(employeeId: string) {
  const register = useContext(WorkspaceWidgetSignalContext);
  const viewKey = useContext(ViewKeyContext);
  useLayoutEffect(() => employeeId && register ? register(viewKey, { kind: "employee-overview", id: employeeId }) : undefined,
    [employeeId, register, viewKey]);
}

export function useSalesInvoiceDetailWidgetsHidden(invoiceId: string) {
  const register = useContext(WorkspaceWidgetSignalContext);
  const viewKey = useContext(ViewKeyContext);
  useLayoutEffect(() => invoiceId && register
    ? register(viewKey, { kind: "sales-invoice-detail", id: invoiceId }) : undefined, [invoiceId, register, viewKey]);
}

export function usePurchaseInvoiceDetailWidgetsHidden(invoiceId: string) {
  const register = useContext(WorkspaceWidgetSignalContext);
  const viewKey = useContext(ViewKeyContext);
  useLayoutEffect(() => invoiceId && register
    ? register(viewKey, { kind: "purchase-invoice-detail", id: invoiceId }) : undefined, [invoiceId, register, viewKey]);
}

export function useReadOnlyWorkspaceDocument(id: string | null) {
  const register = useContext(WorkspaceWidgetSignalContext);
  const viewKey = useContext(ViewKeyContext);
  useLayoutEffect(() => id && register ? register(viewKey, { kind: "read-only-document", id }) : undefined, [id, register, viewKey]);
}

/** A loaded tenant-published page restores the rail only when it isn't a dedicated writer. */
export function WorkspaceCustomPageWidgets() {
  const register = useContext(WorkspaceWidgetSignalContext);
  const viewKey = useContext(ViewKeyContext);
  useLayoutEffect(() => register?.(viewKey, { kind: "published-page" }), [register, viewKey]);
  return null;
}
