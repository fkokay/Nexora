import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { CommandProvider } from "../commands/CommandProvider";
import { OPEN_PAGE_EVENT, pageParamsOf, setPageParams } from "../pageNavigation";
import RequestCreatePage from "../request-create/RequestCreatePage";
import { DocumentTemplate } from "./DocumentTemplate";
import { layoutDocumentTemplate, type BelgeComponent } from "./documentTemplateModel";
import { COUNTER_PURCHASE_ORDER_PAGE as ORDER, COUNTER_PURCHASE_REQUEST_PAGE as REQUEST,
  COUNTER_PURCHASE_SOURCE_PARAM as PARAM, counterPurchaseSeed, openCounterPurchaseDraft } from "./counterPurchaseDraft";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn() }));
vi.mock("../request-create/requestEntryPolicy", () => ({
  useRequestEntryPolicy: () => ({ policy: {}, failed: false, loading: false, reload: vi.fn() }),
}));
const mockedApi = vi.mocked(api);
const ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ITEM = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const TENANT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const TOKEN = "x." + btoa(JSON.stringify({ sub: "synthetic-user", tenant_id: TENANT, role: "TenantAdmin" })).replace(/=+$/, "") + ".x";
const SOURCE = "sales-order-document";
const sourcePath = "/api/sales/orders/" + ID;
const line = { lineNumber: 1, stockItemId: ITEM, stockCode: "TST-POMPA", stockName: "Sentetik Sanayi Pompası", unitCode: "EA",
  enteredUnitCode: "KOLI", quantity: 24, deliveredQuantity: 11.75, remainingQuantity: 12.25, unitPrice: 25, enteredUnitPrice: 300, vatPercent: 8 };
const sales = { id: ID, code: "QA-SS-2026-002", status: "Open", customerId: OTHER, customerName: "Sentetik satış müşterisi", currencyCode: "EUR",
  orderDate: "2026-12-10", lines: [line, { ...line, lineNumber: 2, quantity: 6, remainingQuantity: 0 }] };
const totals = { currencyCode: "EUR", subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0, vat: [] };
const catalog = (po = true, pr = true) => [
  { name: "satis.siparis.getir", allowed: true }, { name: "satinalma.siparis.olustur", allowed: po }, { name: "satinalma.talep.olustur", allowed: pr },
];
const fields = [
  { code: "supplierId", label: "Tedarikçi", type: "lookup", required: true, optionsOperation: "satin.satici" },
  { code: "notes", label: "Not", type: "text" },
];
const lineColumns = [
  { code: "stockItemId", label: "Stok", type: "lookup", required: true, optionsOperation: "stok.kart.listele" },
  { code: "quantity", label: "Miktar", type: "number", required: true },
  { code: "unitCode", label: "Birim", type: "text", required: true },
  { code: "unitPrice", label: "Birim fiyat", type: "number", required: true },
  { code: "vatPercent", label: "KDV %", type: "number", required: false },
];
function arrange({ status = "Open", po = true, pr = true, source = sales }: {
  status?: string; po?: boolean; pr?: boolean; source?: typeof sales;
} = {}) {
  mockedApi.mockImplementation(async (url, _token, init) => {
    if (/^(POST|PUT|PATCH|DELETE)$/.test(init?.method ?? "GET")) throw new Error("Mutation blocked: " + url);
    if (url === "/api/custom-pages/erp-operations") return { operations: catalog(po, pr) } as never;
    if (url === sourcePath) return { ...source, status } as never;
    if (url === "/api/stock/items/" + ITEM) return { id: ITEM, unitCode: "EA", isActive: true, purchaseVatPercent: 10 } as never;
    if (url === sourcePath + "/document") return { order: { ...source, status }, amounts: totals, allowedTransitions: [], activity: [] } as never;
    if (url.startsWith("/api/document-models/")) return { fields, lineColumns, states: [], transitions: [], fills: {} } as never;
    if (url.startsWith("/api/customers/") || url.startsWith("/api/stock/items/?")) return { items: [] } as never;
    if (url.endsWith("/units")) return { conversions: [] } as never;
    return [] as never;
  });
}
function layout(key: string) {
  const raw = JSON.parse(readFileSync(resolve(process.cwd(), "../../src/Hosts/AIERP.Api/SystemPages/Standards", key + ".json"), "utf8"));
  return layoutDocumentTemplate(raw.definition.components as BelgeComponent[]);
}
function purchase(sourceId?: string) {
  return <DocumentTemplate document="satinalma.siparis" layout={layout(ORDER)} token={TOKEN} orderId={null} isPreview={false} title="Satınalma siparişi"
    counterPurchaseSourceId={sourceId} counterPurchaseTab={ORDER} />;
}
function request() {
  return <CommandProvider><RequestCreatePage token={TOKEN} tenantId={TENANT} kind="purchase" locale="tr" onDirty={vi.fn()} /></CommandProvider>;
}
function writes() {
  return mockedApi.mock.calls.filter(([, , init]) => !!init?.method && init.method !== "GET");
}
afterEach(() => { cleanup(); vi.resetAllMocks(); sessionStorage.clear(); setPageParams(ORDER, {}); setPageParams(REQUEST, {}); });

describe("sales order to purchase draft handoff", () => {
  it("uses server posted-delivery remainder in persisted base units and only carries stock/quantity", () => {
    expect(counterPurchaseSeed(sales, ID, 100)).toEqual({
      sourceCode: sales.code, note: "Kaynak satış siparişi: " + sales.code, usesBaseUnits: true,
      lines: [{ stockItemId: ITEM, stockCode: line.stockCode, stockName: line.stockName, unitCode: "EA", quantity: 12.25 }],
    });
    expect(() => counterPurchaseSeed(sales, OTHER, 100)).toThrow();
    expect(() => counterPurchaseSeed({ ...sales, status: "Cancelled" }, ID, 100)).toThrow();
    expect(() => counterPurchaseSeed(sales, ID, 0)).toThrow(/Hiçbir satır/);
    expect(() => counterPurchaseSeed({ ...sales, lines: [{ ...line, remainingQuantity: 0 }] }, ID, 100)).toThrow(/satır kalmadı/);
  });

  it("offers only authorized destination draft actions on a saved, open source with a remainder", async () => {
    arrange({ po: false });
    const listen = vi.fn();
    window.addEventListener(OPEN_PAGE_EVENT, listen);
    try {
      render(<DocumentTemplate document="satis.siparis" layout={layout(SOURCE)} orderId={ID} token={TOKEN} isPreview={false} title="Satış siparişi"
        counterPurchaseTab={SOURCE} readOnly />);
      fireEvent.click(await screen.findByRole("button", { name: "Satınalma talebi aç" }));
      expect(screen.queryByRole("button", { name: "Satınalma siparişi aç" })).toBeNull();
      expect(listen.mock.calls[0][0].detail).toMatchObject({ page: REQUEST, params: { [PARAM]: ID }, replace: false, from: SOURCE });
      expect(writes()).toEqual([]);
    } finally { window.removeEventListener(OPEN_PAGE_EVENT, listen); }
  });

  it("keeps the existing purchase record instead of opening a replacement", () => {
    const listener = vi.fn();
    window.addEventListener(OPEN_PAGE_EVENT, listener);
    try {
      setPageParams(ORDER, { id: OTHER });
      openCounterPurchaseDraft("order", ID, SOURCE);
      expect(pageParamsOf(ORDER)).toEqual({ id: OTHER });
      expect(listener.mock.calls[0][0].detail).toMatchObject({ page: ORDER, keepParams: true });
      expect(writes()).toEqual([]);
    } finally { window.removeEventListener(OPEN_PAGE_EVENT, listener); }
  });

  it("prefills purchase request, without supplier or price or create request", async () => {
    arrange();
    setPageParams(REQUEST, { [PARAM]: ID });
    render(request());
    await screen.findByDisplayValue("12.25");
    expect((screen.getByRole("combobox", { name: "Satır 1: Birim" }) as HTMLSelectElement).value).toBe("EA");
    expect((screen.getByRole("spinbutton", { name: "Satır 1: Tahmini birim fiyat" }) as HTMLInputElement).value).toBe("");
    expect(screen.queryByText(sales.customerName)).toBeNull();
    expect(screen.getByDisplayValue("Kaynak satış siparişi: " + sales.code)).toBeTruthy();
    expect(pageParamsOf(REQUEST)).toEqual({});
    expect(writes()).toEqual([]);
  });

  it("keeps an edited purchase request draft unchanged", async () => {
    arrange();
    render(request());
    const input = await screen.findByRole("textbox", { name: "Talep no" });
    fireEvent.change(input, { target: { value: "AÇIK-TASLAK" } });
    await act(async () => { setPageParams(REQUEST, { [PARAM]: ID }); });
    expect(await screen.findByText(/Açık taslak korundu/)).toBeTruthy();
    expect(screen.getByDisplayValue("AÇIK-TASLAK")).toBeTruthy();
    expect(mockedApi.mock.calls.some(([path]) => path === sourcePath)).toBe(false);
  });

  it("prefills purchase order with blank commercial inputs and does not call calculation or create", async () => {
    arrange();
    setPageParams(ORDER, { [PARAM]: ID });
    render(purchase(ID));
    expect(await screen.findByDisplayValue("12.25")).toBeTruthy();
    expect(screen.getByDisplayValue("Kaynak satış siparişi: " + sales.code)).toBeTruthy();
    expect(screen.queryByText(sales.customerName)).toBeNull();
    expect(screen.queryByDisplayValue("300")).toBeNull();
    expect(screen.getByDisplayValue("10")).toBeTruthy();
    expect(pageParamsOf(ORDER)).toEqual({});
    expect(writes()).toEqual([]);
  });
});
