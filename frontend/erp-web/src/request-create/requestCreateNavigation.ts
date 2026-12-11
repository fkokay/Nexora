import { openWorkspacePage, openerOf, requestClosePage } from "../pageNavigation";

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
  if (notice) notifyRequestCreated(kind, recordId);
}

export const REQUEST_CREATED_EVENT = "nexora:request-form-created";

export function notifyRequestCreated(kind: RequestCreateKind, recordId?: string) {
  window.dispatchEvent(new CustomEvent(REQUEST_CREATED_EVENT, { detail: { kind, recordId } }));
}
