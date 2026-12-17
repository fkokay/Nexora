import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../commands/CommandProvider";
import { api } from "../erpApi";
import WorkspaceRecord from "./SalesRequestRecordPage";
import { OPEN_PAGE_EVENT, setPageParams, type WorkspaceOpenRequest } from "../pageNavigation";
import { SALES_REQUEST_EDIT_PAGE, SALES_REQUEST_VIEW_PAGE } from "../request-create/requestCreateNavigation";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
const id = "891be16d-05b7-44c1-a796-08125faa38ee";
const customer = { id: "dfccd56d-fa3c-42f8-b388-99935d976584", code: "120-01", name: "Rota Makine", currencyCode: "TRY" };
const stock = { id: "28bedd4a-5af1-4cd9-b5fd-6e30e678f87f", code: "KM-01", name: "Kumaş", unitCode: "M", isActive: true };
const quote = { id: "8c84f90a-f485-4628-9726-1f8dc5034e12", code: "TE-01", quoteDate: "2026-12-17", status: "Open", currencyCode: "TRY", grandTotal: 1200 };
const detail = { id, code: "ST-01", customerId: customer.id, customerCode: customer.code, customerName: customer.name,
  currencyCode: "TRY", requestDate: "2026-12-17", neededByDate: null, description: "Deneme", createdAt: "2026-12-17T10:00:00Z",
  status: "Open", cancelReason: null, quotes: [], lines: [{ lineNumber: 1, stockItemId: stock.id, stockCode: stock.code,
    stockName: stock.name, unitCode: "M", quantity: 500, enteredUnitCode: "TOP", enteredQuantity: 5, quoteCodes: [] }] };
const writes: { url: string; method?: string; body: unknown }[] = [];
const opened: WorkspaceOpenRequest[] = [];
const onOpen = (event: Event) => opened.push((event as CustomEvent<WorkspaceOpenRequest>).detail);
const enabled = ["satis.talep.getir", "satis.talep.guncelle", "satis.talep.iptalEt", "satis.teklif.olustur"];
let record: typeof detail | (Omit<typeof detail, "quotes"> & { quotes: typeof quote[] });
let operations: { name: string; allowed: boolean }[];
const show = (mode: "edit" | "view") => {
  setPageParams(mode === "edit" ? SALES_REQUEST_EDIT_PAGE : SALES_REQUEST_VIEW_PAGE, { id });
  return render(<CommandProvider><div className="workspace-view"><WorkspaceRecord mode={mode} locale="tr"
    token="fixture" tenantId="tenant" onDirty={vi.fn()} /></div></CommandProvider>);
};
beforeEach(() => {
  record = detail;
  operations = enabled.map(name => ({ name, allowed: true }));
  writes.length = 0;
  opened.length = 0;
  window.addEventListener(OPEN_PAGE_EVENT, onOpen);
  vi.mocked(api).mockImplementation(async (url, _token, init) => {
    if (url === "/api/settings/request-entry-policy") return { salesCustomerRequired: true, salesEstimatedUnitPriceRequired: false, purchaseSupplierRequired: false, purchaseEstimatedUnitPriceRequired: false, purchaseProjectRequired: false } as never;
    if (init?.method && init.method !== "GET") {
      writes.push({ url, method: init.method, body: JSON.parse(String(init.body)) });
      return record as never;
    }
    if (url === "/api/settings/document-print-templates/sales-request") return { kind: "sales-request", defaultTemplateId: null, templates: [] } as never;
    if (url === "/api/tenant-company-profile/") return { legalName: "Rota Makine Sanayi" } as never;
    if (url === "/api/custom-pages/erp-operations") return { operations } as never;
    if (url.startsWith("/api/sales/requests/")) return record as never;
    if (url.startsWith("/api/customers/")) return { items: [customer] } as never;
    if (url.endsWith("/units")) return { conversions: [{ id: "conv", unitCode: "TOP", factorToBase: 100, isActive: true }] } as never;
    if (url.startsWith("/api/stock/items/")) return { items: [stock] } as never;
    throw new Error("Unexpected request: " + url);
  });
});
afterEach(() => {
  cleanup();
  window.removeEventListener(OPEN_PAGE_EVENT, onOpen);
  setPageParams(SALES_REQUEST_VIEW_PAGE, {});
  setPageParams(SALES_REQUEST_EDIT_PAGE, {});
});
describe("sales request workspace pages", () => {
  it("shows a read-only page with related documents and opens edit in another tab", async () => {
    show("view");
    expect(await screen.findByRole("table", { name: "Talep satırları" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /^İlgili Belgeler/ }));
    expect(screen.queryByRole("table", { name: "Talep satırları" })).toBeNull();
    expect(await screen.findByText("Bu talep için henüz teklif hazırlanmadı.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Düzenle" }));
    expect(opened.at(-1)).toMatchObject({ page: SALES_REQUEST_EDIT_PAGE, params: { id }, from: SALES_REQUEST_VIEW_PAGE });
    expect(writes).toEqual([]);
  });

  it("prints the saved request from its normal workspace detail without writes", async () => {
    show("view");
    fireEvent.click(await screen.findByRole("button", { name: /^Yazdır$/ }));
    const preview = screen.getByTitle("Belge baskı önizlemesi");
    await waitFor(() => expect(preview.getAttribute("srcdoc") ?? screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("ST-01"));
    await waitFor(() => expect(screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("Rota Makine Sanayi"));
    const output = screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc");
    expect(output).toContain("Satış talebi");
    expect(output).toContain("5 TOP");
    expect(writes).toEqual([]);
  });

  it("keeps original alternate units in the edit page and returns to view after a single PUT", async () => {
    show("edit");
    const quantity = await screen.findByRole("spinbutton", { name: "Satır 1: Miktar" }) as HTMLInputElement;
    expect(quantity.value).toBe("5");
    expect((screen.getByRole("combobox", { name: "Satır 1: Birim" }) as HTMLSelectElement).value).toBe("TOP");
    const save = screen.getByRole("button", { name: "Talebi kaydet" }) as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ url: "/api/sales/requests/" + id, method: "PUT", body: {
      code: detail.code, customerId: customer.id, lines: [{ stockItemId: stock.id, quantity: 5, unitCode: "TOP" }],
    } });
    expect(opened.at(-1)).toMatchObject({ page: SALES_REQUEST_VIEW_PAGE, params: { id }, notice: "Talep güncellendi." });
  });

  it("keeps the icon-only edit action accessible and does not remove the last line or write immediately", async () => {
    record = { ...detail, lines: [...detail.lines, { ...detail.lines[0], lineNumber: 2, enteredQuantity: 7 }] };
    show("edit");
    const remove = await screen.findByRole<HTMLButtonElement>("button", { name: "Satır 1 sil" });
    expect(remove.parentElement?.classList.contains("nx-sales-request-remove-cell")).toBe(true);
    expect(remove.title).toBe("Satır 1 sil");
    expect(remove.type).toBe("button");
    expect(remove.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(remove.textContent).toBe("");
    fireEvent.click(remove);
    expect(screen.queryByRole("button", { name: "Satır 2 sil" })).toBeNull();
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: "Satır 1: Miktar" }).value).toBe("7");
    const remaining = screen.getByRole<HTMLButtonElement>("button", { name: "Satır 1 sil" });
    expect(remaining.disabled).toBe(true);
    fireEvent.click(remaining);
    expect(screen.getByRole<HTMLInputElement>("spinbutton", { name: "Satır 1: Miktar" }).value).toBe("7");
    expect(writes).toEqual([]);
  });

  it("does not render edit controls when a request already has a quote", async () => {
    record = { ...detail, status: "Quoted", quotes: [quote] };
    show("edit");
    expect((await screen.findByRole("alert")).textContent).toMatch(/teklif hazırlanmamış açık/);
    expect(screen.queryByRole("button", { name: "Talebi kaydet" })).toBeNull();
    expect(writes).toEqual([]);
  });

  it("does not expose edit or cancellation to readers without grants", async () => {
    operations = [{ name: "satis.talep.getir", allowed: true }];
    show("view");
    await screen.findByRole("table", { name: "Talep satırları" });
    expect(screen.queryByRole("button", { name: "Düzenle" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Talebi iptal et" })).toBeNull();
  });
});
