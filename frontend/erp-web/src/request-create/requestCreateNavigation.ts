import { openWorkspacePage, openerOf, pageParamsOf, requestClosePage } from "../pageNavigation";
import { confirmDialog } from "../confirmDialog";

export const SALES_REQUEST_VIEW_PAGE = "sales-customer-request-view";
export const SALES_REQUEST_EDIT_PAGE = "sales-customer-request-edit";
export const PURCHASE_REQUEST_VIEW_PAGE = "purchase-request-view";
export const PURCHASE_REQUEST_EDIT_PAGE = "purchase-request-edit";

let purchaseRequestUpdate = 0;
let dirtyPurchaseRequestEdit = false;
export function setPurchaseRequestEditDirty(dirty: boolean) { dirtyPurchaseRequestEdit = dirty; }
export async function openPurchaseRequestRecord(id: string, mode: "view" | "edit" = "view", from = "sales-requests", notice?: string) {
  if (!id) return;
  if (mode === "edit" && dirtyPurchaseRequestEdit && pageParamsOf(PURCHASE_REQUEST_EDIT_PAGE).id !== id
    && !(await confirmDialog({ title: "Açık talep değiştirilsin mi?", message: "Kaydedilmemiş değişiklikler silinecek.", confirmLabel: "Devam" }))) return;
  openWorkspacePage({ page: mode === "edit" ? PURCHASE_REQUEST_EDIT_PAGE : PURCHASE_REQUEST_VIEW_PAGE, from,
    params: { id, ...(notice ? {updated:String(++purchaseRequestUpdate)} : {}) }, replace: false, notice, refresh: !!notice });
}

let salesRequestUpdate = 0;
let dirtySalesRequestEdit = false;
export function setSalesRequestEditDirty(dirty: boolean) { dirtySalesRequestEdit = dirty; }
export async function openSalesRequestRecord(id: string, mode: "view" | "edit" = "view", from = "sales-customer-requests", notice?: string) {
  if (!id) return;
  if (mode === "edit" && dirtySalesRequestEdit && pageParamsOf(SALES_REQUEST_EDIT_PAGE).id !== id
    && !(await confirmDialog({ title: "Açık talep değiştirilsin mi?", message: "Kaydedilmemiş değişiklikler silinecek.", confirmLabel: "Devam" }))) return;
  openWorkspacePage({ page: mode === "view" ? SALES_REQUEST_VIEW_PAGE : SALES_REQUEST_EDIT_PAGE,
    from, params: { id, ...(notice ? { updated: String(++salesRequestUpdate) } : {}) }, replace: false, notice, refresh: !!notice });
}

export const requestCreatePages = {
  sales: "sales-customer-request-create",
  purchase: "purchase-request-create",
  contract: "commercial-contract-create",
} as const;
export type RequestCreateKind = keyof typeof requestCreatePages;
export const requestListPages = {
  sales: "sales-customer-requests",
  purchase: "sales-requests",
  contract: "commercial-contracts",
} as const;

export function requestCreateKind(page: string): RequestCreateKind | undefined {
  return (Object.keys(requestCreatePages) as RequestCreateKind[]).find((key) => requestCreatePages[key] === page);
}

export function openRequestCreate(kind: RequestCreateKind, from = requestListPages[kind] as string) {
  openWorkspacePage({ page: requestCreatePages[kind], from, params: {}, replace: false });
}

/** Published system-page copies may still contain the old standard New button. Never replace custom actions or previews. */
export function standardRequestCreateKind(page: string | undefined, buttonId: string, dialogId: unknown): RequestCreateKind | undefined {
  if (page === requestListPages.sales && buttonId === "yeniDugmesi" && dialogId === "yeniPenceresi") return "sales";
  if (page === requestListPages.purchase && buttonId === "yeniTalepDugmesi" && dialogId === "yeniTalepPenceresi") return "purchase";
}

export function finishRequestCreate(kind: RequestCreateKind, notice?: string, recordId?: string) {
  const from = requestCreatePages[kind];
  const list = requestListPages[kind];
  const page = openerOf(from) ?? list;
  // Close first: if the originating list has been closed, reopening it must work at the tab limit.
  requestClosePage(from);
  openWorkspacePage({ page, from, params: {}, replace: false, keepParams: true, refresh: !!notice, notice });
  if (notice) notifyRequestCreated(kind, kind === "sales" ? undefined : recordId);
  if (kind === "sales" && recordId) openSalesRequestRecord(recordId, "view", page, notice);
}

export const REQUEST_CREATED_EVENT = "nexora:request-form-created";

export function notifyRequestCreated(kind: RequestCreateKind, recordId?: string) {
  window.dispatchEvent(new CustomEvent(REQUEST_CREATED_EVENT, { detail: { kind, recordId } }));
}
