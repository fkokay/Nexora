import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { authenticatedFetch } from "../authApi";
import { confirmDialog } from "../confirmDialog";
import { DocumentTemplate } from "./DocumentTemplate";
import TenantCustomPage from "../TenantCustomPage";
import { CommandProvider } from "../commands/CommandProvider";
import { setPageParams } from "../pageNavigation";
import { layoutDocumentTemplate, type BelgeComponent } from "./documentTemplateModel";

// Belge kalıbı (belge kuralları PR 2, §7 kabul): §2 ayarlarından hiçbirini taşımayan bir `template: belge` sipariş sayfası var olan
// satırları yükler (G-S7), miktar değişince sunucu tutarlarını ve KDV dökümünü gösterir (G-S8), stok seçilince alanları doldurur (G-S9).

vi.mock("../erpApi", () => ({ api: vi.fn() }));
vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn() }));
vi.mock("../confirmDialog", () => ({ confirmDialog: vi.fn(async () => true), promptDialog: vi.fn(async () => "Müşteri vazgeçti") }));
const mockedApi = vi.mocked(api);
const mockedFetch = vi.mocked(authenticatedFetch);
const T = { timeout: 4000 };

export const belgeComponents: BelgeComponent[] = [
  { id: "baslik", type: "documentFields", props: { slot: "fields", fields: ["code", "customerId", "orderDate", "requestedDeliveryDate", "projectId"], labels: { customerId: "Cari" } } },
  { id: "satirlar", type: "documentLines", props: { slot: "lines", columns: ["stockItemId", "quantity", "unitCode", "unitPrice", "discountPercent", "vatPercent", "availableQuantity", "lineTotal", "deliveredQuantity"], labels: {}, density: "normal" } },
  { id: "toplamlar", type: "documentSummary", props: { slot: "summary", vatBreakdown: true, activity: true } },
];

const model = {
  code: "satis.siparis", label: "Satış siparişi",
  fields: [
    { code: "code", label: "Sipariş no", type: "text", required: false, optionsOperation: null, readOnly: true },
    { code: "customerId", label: "Müşteri", type: "lookup", required: true, optionsOperation: "cari.listele", readOnly: false, linkPage: "customer-create", linkIdField: "customerId" },
    { code: "orderDate", label: "Sipariş tarihi", type: "date", required: true, optionsOperation: null, readOnly: false },
    { code: "requestedDeliveryDate", label: "İstenen teslim tarihi", type: "date", required: false, optionsOperation: null, readOnly: false },
  ],
  lineColumns: [
    { code: "stockItemId", label: "Stok", type: "lookup", required: true, calculated: false, optionsOperation: "stok.kart.listele", visibleFrom: null },
    { code: "quantity", label: "Miktar", type: "number", required: true, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "unitCode", label: "Birim", type: "lookup", required: false, calculated: false, optionsOperation: "stok.kart.birimleri", visibleFrom: null },
    { code: "unitPrice", label: "Birim fiyat", type: "number", required: true, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "discountPercent", label: "İsk. %", type: "number", required: false, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "vatPercent", label: "KDV %", type: "number", required: false, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "availableQuantity", label: "Kullanılabilir", type: "number", required: false, calculated: true, optionsOperation: null, visibleFrom: null },
    { code: "lineTotal", label: "Tutar", type: "money", required: false, calculated: true, optionsOperation: null, visibleFrom: null },
    { code: "deliveredQuantity", label: "Sevk edilen", type: "number", required: false, calculated: true, optionsOperation: null, visibleFrom: "Open" },
  ],
  states: [
    { code: "Draft", label: "Taslak", terminal: false }, { code: "PendingApproval", label: "Onay bekliyor", terminal: false },
    { code: "Open", label: "Onaylı", terminal: false }, { code: "Fulfilled", label: "Sevk edildi", terminal: false },
    { code: "Invoiced", label: "Faturalandı", terminal: false }, { code: "Cancelled", label: "İptal", terminal: true },
  ],
  transitions: [
    { code: "onayla", label: "Onayla", from: ["Draft"], to: "Open", operation: "satis.siparis.onayla", requiresReason: false },
    { code: "onayiGeriAl", label: "Onayı geri al", from: ["Open"], to: "Draft", operation: "satis.siparis.onayiGeriAl", requiresReason: false },
    { code: "iptal", label: "İptal et", from: ["Draft", "Open"], to: "Cancelled", operation: "satis.siparis.iptal", requiresReason: true },
  ],
  fills: { stockItemId: ["unitCode", "unitPrice", "vatPercent", "discountPercent", "currencyCode", "availableQuantity"] },
};

const ORDER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const STOCK = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const CUSTOMER = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const STOCK2 = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";

const line = (n: number, code: string, quantity: number, price: number, vat: number, total: number, delivered = 0) => ({
  lineNumber: n, stockItemId: `0000000${n}-0000-0000-0000-000000000000`, stockCode: code, stockName: `${code} adı`, unitCode: "ADET",
  quantity, unitPrice: price, discountPercent: 0, vatPercent: vat, lineSubtotal: quantity * price, discountAmount: 0,
  taxAmount: total - quantity * price, lineTotal: total, deliveredQuantity: delivered, enteredCurrencyCode: "TRY", enteredUnitPrice: price,
  enteredUnitCode: "KOLİ", isVatIncluded: false,
});

function document(status: string, transitions: string[]) {
  return {
    order: { id: ORDER, code: "SO-7", customerId: CUSTOMER, customerName: "Akdeniz Gıda", orderDate: "2026-11-26", currencyCode: "TRY", status,
      subtotal: 300, discountTotal: 0, taxTotal: 30, grandTotal: 330, requestedDeliveryDate: null, customFields: [],
      lines: [line(1, "ZYT-01", 2, 100, 20, 240, 1), line(2, "BAL-03", 1, 100, 10, 110)] },
    amounts: { currencyCode: "TRY", subtotal: 300, discountTotal: 0, taxTotal: 30, grandTotal: 330,
      vat: [{ rate: 10, taxableAmount: 100, amount: 10 }, { rate: 20, taxableAmount: 200, amount: 40 }] },
    allowedTransitions: transitions, activity: [], activityStartedLate: false,
  };
}

type Call = { url: string; method: string; body: unknown };
let calls: Call[];
let current: ReturnType<typeof document>;
/** Hesap yanıtları: sırayla çözülen sözler (sıradan çıkan yanıt testi için elle çözülür). */
let previewReplies: ((body: { lines: { rowKey: string; quantity: number }[] }) => Promise<unknown>) | null;
/** Özel alan tanımları ucu hata verirse true. */
let definitionsFail: boolean;
let customerCurrency: string;
let stockLookup: ((url: URL) => Promise<unknown>) | null;
/** Stok doldurma yanıtları (stok kimliği → elle çözülen söz); yoksa hemen yanıtlanır. */
let fillReplies: Map<string, Promise<unknown>> | null;
/** Onayla yanıtı; verilirse sunucunun kural yanıtını taklit eder. */
let approveReply: ((body: { acknowledgeWarnings?: boolean }) => unknown) | null;

const previewOf = (body: { lines: { rowKey: string; quantity: number }[] }, perUnit = 100) => {
  const lines = body.lines.map((l) => ({ rowKey: l.rowKey, lineSubtotal: l.quantity * perUnit, discountAmount: 0, taxAmount: l.quantity * perUnit * 0.2, lineTotal: l.quantity * perUnit * 1.2 }));
  const subtotal = lines.reduce((s, l) => s + l.lineSubtotal, 0);
  return { currencyCode: "TRY", subtotal, discountTotal: 0, taxTotal: subtotal * 0.2, grandTotal: subtotal * 1.2, lines,
    taxes: [{ code: "VAT", name: "KDV", rate: 20, treatment: "Additive", taxableAmount: subtotal, amount: subtotal * 0.2 }] };
};

beforeEach(() => {
  calls = [];
  current = document("Draft", ["onayla", "iptal"]);
  previewReplies = null;
  definitionsFail = false;
  customerCurrency = "TRY";
  stockLookup = null;
  fillReplies = null;
  approveReply = null;
  const handler = async (url: string, _token?: string, init?: RequestInit): Promise<unknown> => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    if (url.includes("/published")) return { id: "p", code: "siparis-belgesi", name: "Satış siparişi", revision: 1, forms: [], rights: {},
      definitionJson: JSON.stringify({ schemaVersion: 2, template: { name: "belge", document: "satis.siparis" }, components: belgeComponents }) };
    if (url === "/api/custom-pages/erp-operations") return { operations: [] };
    if (url === "/api/document-models/satis.siparis") return model;
    if (url === `/api/sales/orders/${ORDER}/document`) return current;
    if (url.startsWith("/api/document-models/satis.siparis/sample")) return document(new URL(url, "http://x").searchParams.get("state") ?? "Draft", []);
    if (url === "/api/sales/orders/custom-fields") { if (definitionsFail) throw Object.assign(new Error("tanımlar okunamadı"), { status: 500 }); return []; }
    if (url === "/api/sales/orders/preview") return previewReplies ? previewReplies(body) : previewOf(body);
    if (url === "/api/document-models/satis.siparis/fill" && fillReplies?.has(body.value)) return fillReplies.get(body.value);
    if (url === "/api/document-models/satis.siparis/fill")
      return { values: { unitCode: "KG", unitPrice: 92.4, vatPercent: 10, discountPercent: 5, currencyCode: "TRY", availableQuantity: 310 } };
    if (url.startsWith("/api/stock/items") && stockLookup) return stockLookup(new URL(url, "http://x"));
    if (url.startsWith("/api/stock/items")) return { items: [{ id: STOCK, code: "UN-07", name: "Tam buğday unu" }, { id: STOCK2, code: "SKR-02", name: "Toz şeker" }] };
    if (url.startsWith("/api/customers")) return { items: [{ id: CUSTOMER, code: "C-1", name: "Akdeniz Gıda", currencyCode: customerCurrency }] };
    if (url === `/api/sales/orders/${ORDER}/approve`) {
      if (approveReply) return approveReply(body as { acknowledgeWarnings?: boolean });
      current = document("Open", ["onayiGeriAl", "iptal"]); return { status: "Open", warnings: [] };
    }
    if (url.startsWith("/api/workflows/instances/") && url.endsWith("/decision")) {
      current = document((body as { decision: string }).decision === "Approved" ? "Open" : "Draft", []); return {};
    }
    if (url === `/api/sales/orders/${ORDER}/cancel`) { current = document("Cancelled", []); return {}; }
    if (url === `/api/sales/orders/${ORDER}` && method === "PUT") return { id: ORDER };
    if (url === "/api/sales/orders" && method === "POST") return { id: ORDER };
    throw Object.assign(new Error(`beklenmeyen istek ${method} ${url}`), { status: 404 });
  };
  mockedApi.mockImplementation(handler as never);
  mockedFetch.mockImplementation(async (url: string, token?: string, init?: RequestInit) => {
    try { return new Response(JSON.stringify((await handler(url, token, init)) ?? {}), { status: 200 }); }
    catch (failure) {
      const error = failure as Error & { status?: number; body?: unknown };
      return new Response(JSON.stringify(error.body ?? { error: error.message }), { status: error.status ?? 500 });
    }
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const show = (props: Partial<Parameters<typeof DocumentTemplate>[0]> = {}) =>
  render(<DocumentTemplate document="satis.siparis" layout={layoutDocumentTemplate(belgeComponents)} orderId={ORDER} isPreview={false} title="Sipariş" {...props} />);

const grid = () => screen.getByRole("table");
const pickFromPopup = async (label: string, text: string, name: RegExp) => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  const popup = screen.getByRole("dialog");
  if (text) fireEvent.change(within(popup).getByRole("searchbox"), { target: { value: text } });
  fireEvent.click(await within(popup).findByRole("option", { name }, T));
};

describe("Belge kalıbı (G-S7/8/9)", () => {
  it("kaydedilmiş belgedeki cari bağlantısı hedef sayfa ve id ile açılır", async () => {
    const onOpenDocument = vi.fn();
    current = document("Open", []);
    show({ onOpenDocument });
    await screen.findByRole("button", { name: "Akdeniz Gıda" }, T);
    fireEvent.click(screen.getByRole("button", { name: "Akdeniz Gıda" }));
    expect(onOpenDocument).toHaveBeenCalledWith("customer-create", CUSTOMER);
  });

  it("keeps a draft sales order read-only from the view lane, including save and workflow commands", async () => {
    const onOpenDocument = vi.fn();
    show({ readOnly: true, onOpenDocument });
    await screen.findByRole("table", { name: "Belge satırları" }, T);
    expect(screen.getByRole("button", { name: "Satır ekle" })).toHaveProperty("disabled", true);
    expect(screen.queryByRole("button", { name: "Kaydet" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Onayla" })).toBeNull();
    expect(screen.queryByRole("button", { name: "İptal et" })).toBeNull();
    expect(screen.getByLabelText("Sipariş tarihi")).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Akdeniz Gıda" }));
    expect(onOpenDocument).toHaveBeenCalledWith("customer-create", CUSTOMER);
    expect(calls.filter((call) => call.method !== "GET")).toHaveLength(0);
  });

  it("the native sales-order-document route honors the view parameter for a Draft record", async () => {
    const route = "sales-order-document";
    setPageParams(route, { id: ORDER, mode: "view" });
    const rendered = render(<TenantCustomPage systemScreenKey={route} token="t" />, { wrapper: CommandProvider });
    try {
      await screen.findByRole("table", { name: "Belge satırları" }, { timeout: 10000 });
      expect(calls.some((call) => call.url === `/api/sales/orders/${ORDER}/document`)).toBe(true);
      expect(screen.queryByRole("button", { name: "Kaydet" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Onayla" })).toBeNull();
      expect(screen.getByLabelText("Sipariş tarihi")).toHaveProperty("disabled", true);
      expect(screen.queryByRole("dialog")).toBeNull();
    } finally {
      rendered.unmount();
      setPageParams(route, {});
    }
  });

  it("var olan siparişin satırlarını Taslak'ta düzenlenebilir yükler (G-S7)", async () => {
    show();
    await screen.findByText(/SO-7/, undefined, T);
    expect((screen.getByLabelText("Miktar (satır 1)") as HTMLInputElement).value).toBe("2");
    expect((screen.getByLabelText("Birim fiyat (satır 1)") as HTMLInputElement).value).toBe("100");
    expect((screen.getByLabelText("Miktar (satır 1)") as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Stok (satır 1)" }).textContent).toBe("ZYT-01 · ZYT-01 adı");
    expect(screen.getByRole("button", { name: "Kaydet" })).toBeTruthy();
    // Arama alanının etiketi yalnız bir kez çizilir (dış etiket); iç denetim erişilebilir adı aria-label ile alır.
    expect(screen.getAllByText(/^Müşteri Ünvanı/)).toHaveLength(1);
    expect(screen.getByLabelText("Müşteri Ünvanı")).toBeTruthy();
    expect(within(grid()).queryByText("Sevk edilen")).toBeNull();
  });

  it("cari ve stok seçimlerini ayrı pencerelerde açar; Escape kaydetmeden odağı geri taşır", async () => {
    show();
    await screen.findByText(/SO-7/, undefined, T);
    const customer = screen.getByRole("button", { name: "Müşteri Ünvanı" });
    expect(customer.getAttribute("aria-haspopup")).toBe("dialog");
    fireEvent.click(customer);
    const popup = screen.getByRole("dialog", { name: "Cari seç" });
    const search = within(popup).getByRole("searchbox", { name: "Cari kodu veya unvanıyla ara" });
    expect(window.document.activeElement).toBe(search);
    const option = await within(popup).findByRole("option", { name: /Akdeniz Gıda/ }, T);
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(window.document.activeElement).toBe(option);
    fireEvent.keyDown(option, { key: "Tab" });
    expect(window.document.activeElement).toBe(within(popup).getByRole("button", { name: "Seçim penceresini kapat" }));
    fireEvent.keyDown(window.document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.document.activeElement).toBe(customer);
    expect(customer.textContent).toBe("C-1 · Akdeniz Gıda");
    expect(calls.every(({ method }) => method === "GET")).toBe(true);
  });

  it("stok araması son yanıtı kullanır, aynı sorgunun sonraki sayfasından doğru stoğu seçer", async () => {
    let finishInitial: (data: unknown) => void = () => {};
    stockLookup = (url) => {
      if (url.searchParams.get("q") === "") return new Promise((resolve) => { finishInitial = resolve; });
      return Promise.resolve(url.searchParams.get("page") === "2"
        ? { items: [{ id: STOCK2, code: "SKR-02", name: "Toz şeker" }], totalCount: 21 }
        : { items: [{ id: STOCK, code: "UN-07", name: "Tam buğday unu" }], totalCount: 21 });
    };
    show({ orderId: null });
    await screen.findByText("Yeni sipariş", undefined, T);
    const add = screen.getByRole("button", { name: "Satır ekle" });
    const header = add.closest(".nx-document-lines-header");
    expect(header?.textContent).toContain("Satırlar");
    expect((header!.compareDocumentPosition(screen.getByRole("table")) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
    fireEvent.click(add);
    const price = screen.getByRole("spinbutton", { name: "Birim fiyat (satır 1)" });
    const hint = window.document.getElementById(price.getAttribute("aria-describedby")!);
    expect(hint?.textContent).toBe("Satır para birimi henüz belirlenmedi");
    expect(hint?.classList.contains("sr-only")).toBe(true);
    expect(price.parentElement?.querySelector(".tenant-page-grid-unit")).toBeNull();
    const stock = screen.getByRole("button", { name: "Stok (satır 1)" });
    fireEvent.click(stock);
    const popup = within(screen.getByRole("dialog", { name: "Stok seç" }));
    expect(popup.getByText("Aranıyor…")).toBeTruthy();
    fireEvent.change(popup.getByRole("searchbox"), { target: { value: "ürün" } });
    await popup.findByRole("option", { name: /UN-07/ }, T);
    await act(async () => { finishInitial({ items: [{ id: "old", code: "ESKİ", name: "Eski yanıt" }] }); });
    expect(popup.queryByRole("option", { name: /Eski yanıt/ })).toBeNull();
    fireEvent.click(popup.getByRole("button", { name: "Sonraki" }));
    expect(await popup.findByText("Sayfa 2 / 2", undefined, T)).toBeTruthy();
    fireEvent.click(await popup.findByRole("option", { name: /SKR-02/ }, T));
    expect(stock.textContent).toBe("SKR-02 · Toz şeker");
    expect(window.document.activeElement).toBe(stock);
    await waitFor(() => expect(calls.find((c) => c.url.endsWith("/fill"))?.body).toEqual({ field: "stockItemId", value: STOCK2 }), T);
    expect(calls.some(({ url }) => url.includes("q=%C3%BCr%C3%BCn&page=2&pageSize=20"))).toBe(true);
  });

  it("ilk satırın geç arama yanıtı ikinci satırı etkilemez; klavyeyle yalnız ikinci satır değişir", async () => {
    const user = userEvent.setup();
    let finishRowOne: (data: unknown) => void = () => {};
    stockLookup = (url) => url.searchParams.get("q") === "geç"
      ? new Promise((resolve) => { finishRowOne = resolve; })
      : Promise.resolve({ items: [{ id: STOCK2, code: "SKR-02", name: "Toz şeker" }], totalCount: 1 });
    show();
    await screen.findByText(/SO-7/, undefined, T);
    const first = screen.getByRole("button", { name: "Stok (satır 1)" });
    const second = screen.getByRole("button", { name: "Stok (satır 2)" });
    fireEvent.change(screen.getByLabelText("Miktar (satır 2)"), { target: { value: "4" } });
    await user.click(first);
    const firstSearch = within(screen.getByRole("dialog", { name: "Stok seç" })).getByRole("searchbox");
    fireEvent.change(firstSearch, { target: { value: "geç" } });
    await user.keyboard("{Escape}");
    expect(window.document.activeElement).toBe(first);
    await user.click(second);
    const popup = within(screen.getByRole("dialog", { name: "Stok seç" }));
    await popup.findByRole("option", { name: /SKR-02/ }, T);
    await act(async () => { finishRowOne({ items: [{ id: STOCK, code: "UN-07", name: "Geç sonuç" }], totalCount: 1 }); });
    expect(popup.queryByText("Geç sonuç")).toBeNull();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.document.activeElement).toBe(second);
    expect(first.textContent).toBe("ZYT-01 · ZYT-01 adı");
    expect(second.textContent).toBe("SKR-02 · Toz şeker");
    expect(screen.getByLabelText<HTMLInputElement>("Miktar (satır 2)").value).toBe("4");
    expect(screen.getByLabelText<HTMLInputElement>("Birim fiyat (satır 1)").value).toBe("100");
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Birim fiyat (satır 2)").value).toBe("92.4"), T);
    expect(calls.filter((c) => c.url.endsWith("/fill")).map((c) => c.body)).toEqual([{ field: "stockItemId", value: STOCK2 }]);
    expect(calls.some((c) => c.method !== "GET" && /^\/api\/sales\/orders(?:\/[^/]+)?$/.test(c.url) && !c.url.endsWith("/preview"))).toBe(false);
  });

  it("miktar değişince sunucunun tutarlarını ve KDV dökümünü gösterir (G-S8)", async () => {
    show();
    await screen.findByText(/SO-7/, undefined, T);
    expect(screen.getByTestId("belge-genel-toplam").textContent).toContain("330,00");
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "5" } });
    await waitFor(() => expect(screen.getByTestId("belge-genel-toplam").textContent).toContain("720,00"), T);
    const previews = calls.filter((c) => c.url === "/api/sales/orders/preview");
    expect(previews).toHaveLength(1);
    expect((previews[0].body as { lines: { quantity: number }[] }).lines.map((l) => l.quantity)).toEqual([5, 1]);
    expect(screen.getByText(/KDV %20 \(matrah 600,00/)).toBeTruthy();
  });

  it("stok seçilince birim, fiyat, KDV, iskonto, döviz ve kullanılabilir miktarı doldurur (G-S9)", async () => {
    show({ orderId: null });
    await screen.findByText("Yeni sipariş", undefined, T);
    fireEvent.click(screen.getByRole("button", { name: /Satır ekle/ }));
    await pickFromPopup("Stok (satır 1)", "UN", /UN-07/);
    await waitFor(() => expect((screen.getByLabelText("Birim fiyat (satır 1)") as HTMLInputElement).value).toBe("92.4"), T);
    expect((screen.getByLabelText("KDV % (satır 1)") as HTMLInputElement).value).toBe("10");
    expect((screen.getByLabelText("İsk. % (satır 1)") as HTMLInputElement).value).toBe("5");
    expect(within(grid()).getByText("310")).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith("/fill"))?.body).toEqual({ field: "stockItemId", value: STOCK });
  });

  it("yeni EUR siparişinde TRY stok fiyatını ve hesaplanan kur yönünü gösterir, TL girdisini dönüştürmeden kayda yollar", async () => {
    customerCurrency = "EUR";
    let lastRate = 1 / 49.25;
    fillReplies = new Map([[STOCK, Promise.resolve({ values: {
      unitCode: "ADET", unitPrice: 1226325, vatPercent: 0, discountPercent: 0, currencyCode: "TRY", availableQuantity: 1,
    } })]]);
    previewReplies = async (body) => ({ currencyCode: "EUR", subtotal: 24900, discountTotal: 0, taxTotal: 0, grandTotal: 24900,
      taxes: [], lines: body.lines.map((l) => ({ rowKey: l.rowKey, lineSubtotal: 24900, discountAmount: 0, taxAmount: 0, lineTotal: 24900,
        enteredCurrencyCode: "TRY", exchangeRate: lastRate })) });
    show({ orderId: null });
    await screen.findByText("Yeni sipariş", undefined, T);
    await pickFromPopup("Müşteri Ünvanı", "Akdeniz", /Akdeniz Gıda/);
    expect(screen.getByText(/Sipariş para birimi: EUR/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Satır ekle/ }));
    await pickFromPopup("Stok (satır 1)", "UN", /UN-07/);
    const price = screen.getByLabelText<HTMLInputElement>("Birim fiyat (satır 1)");
    await waitFor(() => expect(price.value).toBe("1226325"), T);
    const priceHint = () => window.document.getElementById(price.getAttribute("aria-describedby") ?? "")?.textContent;
    expect(priceHint()).toBe("TRY → EUR");
    const suffix = price.parentElement!.querySelector(".tenant-page-grid-unit");
    expect(suffix?.textContent).toBe("TRY→EUR");
    expect(suffix?.getAttribute("aria-hidden")).toBe("true");
    await waitFor(() => expect(priceHint()).toBe("1 TRY ≈ 0,020304568528 EUR"), T);
    expect(suffix?.getAttribute("title")).toBe("1 TRY ≈ 0,020304568528 EUR");
    expect(screen.getByTestId("belge-genel-toplam").textContent).toBe("24.900,00 EUR");
    expect(calls.find((c) => c.url === "/api/sales/orders/preview")?.body).toMatchObject({
      currencyCode: "EUR", lines: [{ currencyCode: "TRY", unitPrice: 1226325 }],
    });
    lastRate = 1 / 50;
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "2" } });
    expect(priceHint()).toBe("TRY → EUR");
    await waitFor(() => expect(priceHint()).toBe("1 TRY ≈ 0,02 EUR"), T);
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/api/sales/orders" && c.method === "POST")).toBe(true), T);
    const save = calls.find((c) => c.url === "/api/sales/orders" && c.method === "POST");
    expect(save?.body).toMatchObject({ currencyCode: "EUR", lines: [{ currencyCode: "TRY", quantity: 1, unitPrice: 1226325 }] });
    expect((save?.body as { lines: Record<string, unknown>[] }).lines[0]).not.toHaveProperty("exchangeRateToQuoteCurrency");
  });

  it("shows a stock-currency estimate before customer selection, then switches to the server total", async () => {
    customerCurrency = "EUR";
    show({ orderId: null });
    await screen.findByText("Yeni sipariş", undefined, T);
    fireEvent.click(screen.getByRole("button", { name: /Satır ekle/ }));
    await pickFromPopup("Stok (satır 1)", "UN", /UN-07/);
    const price = screen.getByLabelText<HTMLInputElement>("Birim fiyat (satır 1)");
    await waitFor(() => expect(price.value).toBe("92.4"), T);
    fireEvent.change(price, { target: { value: "252" } });
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("İsk. % (satır 1)"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("KDV % (satır 1)"), { target: { value: "20" } });
    expect(screen.getByTestId("belge-ara-toplam").textContent).toContain("504,00");
    expect(screen.getByTestId("belge-genel-toplam").textContent).toContain("604,80");
    expect(screen.getByText(/Stok döviziyle ön hesap \(TRY\)/)).toBeTruthy();
    expect(calls.some((call) => call.url === "/api/sales/orders/preview")).toBe(false);
    previewReplies = async (body) => ({ ...previewOf(body, 50), currencyCode: "EUR" });
    await pickFromPopup("Müşteri Ünvanı", "Akdeniz", /Akdeniz Gıda/);
    await waitFor(() => expect(screen.getByTestId("belge-genel-toplam").textContent).toBe("120,00 EUR"), T);
    expect(screen.queryByText(/Stok döviziyle ön hesap/)).toBeNull();
    expect(calls.some((call) => call.url === "/api/sales/orders" && call.method === "POST")).toBe(false);
  });

  it("eski hesap yanıtı yenisinin üstüne yazılmaz", async () => {
    const pending: ((value: unknown) => void)[] = [];
    previewReplies = (body) => new Promise((resolve) => pending.push(() => resolve(previewOf(body))));
    show();
    await screen.findByText(/SO-7/, undefined, T);
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "5" } });
    await waitFor(() => expect(pending).toHaveLength(1), T);
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "7" } });
    await waitFor(() => expect(pending).toHaveLength(2), T);
    pending[1](undefined);
    await waitFor(() => expect(screen.getByTestId("belge-genel-toplam").textContent).toContain("960,00"), T);
    pending[0](undefined);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId("belge-genel-toplam").textContent).toContain("960,00");
  });
});

describe("Belge kalıbı durumlar", () => {
  it("Onaylı belge salt okunurdur, Sevk kolonu görünür, geçişler sunucudan gelir", async () => {
    current = document("Open", ["onayiGeriAl", "iptal"]);
    show();
    await screen.findByText(/SO-7/, undefined, T);
    expect(screen.queryByRole("button", { name: "Kaydet" })).toBeNull();
    expect(screen.getByRole("button", { name: "Onayı geri al" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "İptal et" })).toBeTruthy();
    expect(within(grid()).getByText("Sevk edilen")).toBeTruthy();
    expect(within(grid()).getByText("1 / 2")).toBeTruthy();
    expect(screen.getByTestId("belge-durum").textContent).toBe("Onaylı");
    expect((screen.getByRole("button", { name: "Satır ekle" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Onayla geçişi gönderilir ve belge yeniden okunur", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Onayla" }, T));
    await waitFor(() => expect(screen.getByTestId("belge-durum").textContent).toBe("Onaylı"), T);
    expect(calls.some((c) => c.url.endsWith("/approve") && c.method === "POST")).toBe(true);
  });

  it("İptal et sebep ister ve gönderir", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "İptal et" }, T));
    await waitFor(() => expect(screen.getByTestId("belge-durum").textContent).toBe("İptal"), T);
    expect(calls.find((c) => c.url.endsWith("/cancel"))?.body).toMatchObject({ reason: "Müşteri vazgeçti" });
  });

  it("önizlemede kayıt ve geçiş gönderilmez", async () => {
    show({ isPreview: true });
    fireEvent.click(await screen.findByRole("button", { name: "Onayla" }, T));
    await screen.findByText("Önizlemede belge kaydedilmez ve durumu değişmez.");
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(calls.some((c) => c.method !== "GET" && !c.url.endsWith("/preview"))).toBe(false);
  });

  it("başka firmanın siparişi bulunamadı gösterir", async () => {
    show({ orderId: "dddddddd-dddd-dddd-dddd-dddddddddddd" });
    expect((await screen.findByRole("alert", undefined, T)).textContent).toContain("Belge bulunamadı.");
  });

  it("tuvalde örnek belge istenen durumla çizilir", async () => {
    show({ orderId: null, isPreview: true, previewState: "Open" });
    await waitFor(() => expect(screen.getByTestId("belge-durum").textContent).toBe("Onaylı"), T);
    expect(calls.some((c) => c.url === "/api/document-models/satis.siparis/sample?state=Open")).toBe(true);
  });
});

describe("Belge kalıbı sayfada", () => {
  it("template: belge sayfası id parametresiyle belgeyi çizer; §2 ayarı yoktur", async () => {
    setPageParams("custom-page:siparis-belgesi", { id: ORDER });
    render(<TenantCustomPage code="siparis-belgesi" token="t" />, { wrapper: CommandProvider });
    await screen.findByText(/SO-7/, undefined, T);
    expect((screen.getByLabelText("Miktar (satır 2)") as HTMLInputElement).value).toBe("1");
    const definition = JSON.stringify(belgeComponents);
    for (const setting of ["fillQuery", "fillColumns", "lookupFills", "formulas", "editableGrid", "calc:"]) expect(definition).not.toContain(setting);
  });
});

describe("Belge kalıbı son inceleme düzeltmeleri", () => {
  it("kaydedilmiş belgede satır tutarları kayıttan görünür", async () => {
    current = document("Open", ["onayiGeriAl", "iptal"]);
    show();
    await screen.findByText(/SO-7/, undefined, T);
    expect(within(grid()).getByText("240,00 ₺")).toBeTruthy();
    expect(within(grid()).getByText("110,00 ₺")).toBeTruthy();
  });

  it("dövizli satırın kur bilgisi hesap ve kayıtta korunur", async () => {
    const foreign = document("Draft", ["onayla", "iptal"]);
    Object.assign(foreign.order.lines[0], { enteredCurrencyCode: "USD", exchangeRateToOrderCurrency: 35 });
    current = foreign;
    show();
    await screen.findByText(/SO-7/, undefined, T);
    fireEvent.change(screen.getByLabelText("Miktar (satır 2)"), { target: { value: "3" } });
    await waitFor(() => expect(calls.some((c) => c.url === "/api/sales/orders/preview")).toBe(true), T);
    const sent = calls.find((c) => c.url === "/api/sales/orders/preview")!.body as { lines: Record<string, unknown>[] };
    expect(sent.lines[0]).toMatchObject({ currencyCode: "USD", exchangeRateToQuoteCurrency: 35 });
    expect(sent.lines[1].exchangeRateToQuoteCurrency).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true), T);
    expect((calls.find((c) => c.method === "PUT")!.body as { lines: Record<string, unknown>[] }).lines[0]).toMatchObject({ exchangeRateToQuoteCurrency: 35 });
  });

  it("özel alan tanımları okunamazsa kayıt engellenir; değerler silinmez", async () => {
    definitionsFail = true;
    show();
    await screen.findByText(/SO-7/, undefined, T);
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await screen.findByText(/Özel alanlar okunamadı/, undefined, T);
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("geç gelen stok doldurma yanıtı yeni seçimin üstüne yazılmaz", async () => {
    let releaseFirst: (v: unknown) => void = () => {};
    fillReplies = new Map<string, Promise<unknown>>([
      [STOCK, new Promise((resolve) => { releaseFirst = resolve; })],
      [STOCK2, Promise.resolve({ values: { unitCode: "KOLİ", unitPrice: 55, vatPercent: 1, discountPercent: 0, currencyCode: "TRY", availableQuantity: 9 } })],
    ]);
    show({ orderId: null });
    await screen.findByText("Yeni sipariş", undefined, T);
    fireEvent.click(screen.getByRole("button", { name: /Satır ekle/ }));
    const pick = (name: RegExp) => pickFromPopup("Stok (satır 1)", "", name);
    await pick(/UN-07/);
    await pick(/SKR-02/);
    await waitFor(() => expect((screen.getByLabelText("Birim fiyat (satır 1)") as HTMLInputElement).value).toBe("55"), T);
    releaseFirst({ values: { unitCode: "KG", unitPrice: 92.4, vatPercent: 10, discountPercent: 5, currencyCode: "TRY", availableQuantity: 310 } });
    await new Promise((r) => setTimeout(r, 50));
    expect((screen.getByLabelText("Birim fiyat (satır 1)") as HTMLInputElement).value).toBe("55");
  });

  it("değişiklikten sonra hesap gelene kadar eski kayıtlı toplam gösterilmez", async () => {
    previewReplies = () => new Promise(() => {});
    show();
    await screen.findByText(/SO-7/, undefined, T);
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "5" } });
    await waitFor(() => expect(screen.getByTestId("belge-genel-toplam").textContent).toBe("—"), T);
  });
});

describe("Belge kalıbı kurallar (PR 3)", () => {
  const pending = (canDecide: boolean) => ({ ...document("PendingApproval", ["iptal"]),
    approval: { instanceId: "11111111-2222-3333-4444-555555555555", step: "Onay: buyukTutar", approvers: ["Mehmet Demir", "Ayşe Kaya"], canDecide } });

  it("onay bekleyen sipariş kimin karar vereceğini gösterir; kuraldaki kişi onaylar", async () => {
    current = pending(true);
    show();
    expect((await screen.findByTestId("belge-onay", undefined, T)).textContent).toContain("karar: Mehmet Demir veya Ayşe Kaya");
    expect(screen.getByTestId("belge-durum").textContent).toBe("Onay bekliyor");
    fireEvent.click(screen.getByRole("button", { name: "Onayla" }));
    await waitFor(() => expect(screen.getByTestId("belge-durum").textContent).toBe("Onaylı"), T);
    expect(calls.find((c) => c.url.endsWith("/decision"))?.body).toEqual({ decision: "Approved", comment: null });
  });

  it("Reddet gerekçe ister; karar veremeyen kişi düğme görmez", async () => {
    current = pending(true);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Reddet" }, T));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith("/decision"))?.body).toEqual({ decision: "Rejected", comment: "Müşteri vazgeçti" }), T);
    cleanup();
    current = pending(false);
    show();
    await screen.findByTestId("belge-onay", undefined, T);
    expect(screen.queryByRole("button", { name: "Reddet" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Onayla" })).toBeNull();
  });

  it("kural uyarısı onay ister; onaylanınca istek uyarılar görüldü diye yinelenir", async () => {
    approveReply = (body) => {
      if (!body.acknowledgeWarnings) throw Object.assign(new Error("uyarı"), { status: 409, body: { error: "Kurallar uyarı veriyor.", code: "needsConfirmation", warnings: ["İskonto yüksek."] } });
      current = document("Open", []);
      return { status: "Open", warnings: [] };
    };
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Onayla" }, T));
    await waitFor(() => expect(screen.getByTestId("belge-durum").textContent).toBe("Onaylı"), T);
    expect(vi.mocked(confirmDialog)).toHaveBeenCalledWith(expect.objectContaining({ message: "• İskonto yüksek." }));
    expect(calls.filter((c) => c.url.endsWith("/approve")).map((c) => (c.body as { acknowledgeWarnings: boolean }).acknowledgeWarnings)).toEqual([false, true]);
  });

  it("engelleyen kuralın mesajı gösterilir", async () => {
    approveReply = () => { throw Object.assign(new Error("engel"), { status: 409, body: { error: "Bu cari grubuna sipariş onaylanamaz.", code: "blocked" } }); };
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Onayla" }, T));
    expect((await screen.findByRole("alert", undefined, T)).textContent).toContain("Bu cari grubuna sipariş onaylanamaz.");
  });
});

describe("Belge başlığı ve işlem çubuğu (K15, K16)", () => {
  it("başlık tek yerde: H1 belge kodu + durum rozeti; '(belge)' eki ve ikinci başlık yok", async () => {
    show({ title: "Satış siparişi (belge)" });
    await screen.findByText(/SO-7/, undefined, T);
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent).toContain("SO-7");
    expect(screen.queryByText(/\(belge\)/)).toBeNull();
    expect(globalThis.document.querySelector(".belge-title")).toBeNull();
    expect(screen.getAllByTestId("belge-durum")).toHaveLength(1);
  });

  it("yeni belgede H1 'Yeni sipariş'; Kaydet işlem çubuğunda, durum çiplerinden önce gelir", async () => {
    show({ orderId: null, title: "Satış siparişi (belge)" });
    await screen.findByRole("heading", { level: 1, name: /Yeni sipariş/ }, T);
    const toolbar = screen.getByRole("toolbar", { name: "İşlemler" });
    expect(within(toolbar).getByRole("button", { name: "Kaydet" })).toBeTruthy();
    const chain = screen.getByRole("list", { name: "Durum" });
    expect(toolbar.compareDocumentPosition(chain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
