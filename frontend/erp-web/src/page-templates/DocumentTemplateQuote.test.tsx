import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { ViewActiveContext } from "../commands/CommandProvider";
import { DocumentTemplate } from "./DocumentTemplate";
import { layoutDocumentTemplate, type BelgeComponent } from "./documentTemplateModel";
import { isoToDisplay, parseDisplayDate } from '../custom-page/dateInputModel';

// Belge kalıbıyla satış teklifi (satis.teklif): aynı kalıp, teklif bağı. Sipariş davranışı DocumentTemplate.test.tsx'te korunur;
// burada teklife özgü olanlar: tarih/metin alanları, geçişlerin teklif uçlarına gitmesi ve kayıtta silinebilecek verinin geri gönderilmesi.

vi.mock("../erpApi", () => ({ api: vi.fn() }));
vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn() }));
vi.mock("../confirmDialog", () => ({ confirmDialog: vi.fn(async () => true), promptDialog: vi.fn(async () => "gerekçe") }));
const mockedApi = vi.mocked(api);
const T = { timeout: 4000 };

const components: BelgeComponent[] = [
  { id: "baslik", type: "documentFields", props: { slot: "fields", fields: ["code", "customerId", "quoteDate", "validUntil", "salespersonEmployeeId", "deliveryTerms", "notes", "projectId"], labels: {} } },
  { id: "satirlar", type: "documentLines", props: { slot: "lines", columns: ["stockItemId", "quantity", "unitCode", "unitPrice", "discountPercent", "vatPercent", "lineTotal"], labels: {}, density: "normal" } },
  { id: "toplamlar", type: "documentSummary", props: { slot: "summary", vatBreakdown: true, activity: true } },
];

const QUOTE = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CUSTOMER = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const REQUEST = "dddddddd-dddd-dddd-dddd-dddddddddddd";

const model = {
  code: "satis.teklif", label: "Satış teklifi",
  fields: [
    { code: "code", label: "Teklif no", type: "text", required: false, optionsOperation: null, readOnly: true },
    { code: "customerId", label: "Müşteri", type: "lookup", required: true, optionsOperation: "cari.listele", readOnly: false },
    { code: "quoteDate", label: "Teklif tarihi", type: "date", required: true, optionsOperation: null, readOnly: false },
    { code: "validUntil", label: "Geçerlilik", type: "date", required: true, optionsOperation: null, readOnly: false },
    { code: "salespersonEmployeeId", label: "Plasiyer", type: "lookup", required: false, optionsOperation: "ik.personel.listele", readOnly: false },
    { code: "deliveryTerms", label: "Teslimat koşulları", type: "text", required: false, optionsOperation: null, readOnly: false },
    { code: "notes", label: "Notlar", type: "text", required: false, optionsOperation: null, readOnly: false },
  ],
  lineColumns: [
    { code: "stockItemId", label: "Stok", type: "lookup", required: true, calculated: false, optionsOperation: "stok.kart.listele", visibleFrom: null },
    { code: "quantity", label: "Miktar", type: "number", required: true, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "unitCode", label: "Birim", type: "lookup", required: false, calculated: false, optionsOperation: "stok.kart.birimleri", visibleFrom: null },
    { code: "unitPrice", label: "Birim fiyat", type: "number", required: true, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "discountPercent", label: "İsk. %", type: "number", required: false, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "vatPercent", label: "KDV %", type: "number", required: false, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "lineTotal", label: "Tutar", type: "money", required: false, calculated: true, optionsOperation: null, visibleFrom: null },
  ],
  states: [
    { code: "Draft", label: "Taslak", terminal: false }, { code: "Sent", label: "İletildi", terminal: false },
    { code: "Accepted", label: "Kabul edildi", terminal: false }, { code: "Rejected", label: "Reddedildi", terminal: true },
  ],
  transitions: [
    { code: "ilet", label: "İlet", from: ["Draft"], to: "Sent", operation: "satis.teklif.ilet", requiresReason: false },
    { code: "kabulEt", label: "Kabul et", from: ["Sent", "Rejected"], to: "Accepted", operation: "satis.teklif.kabulEt", requiresReason: false },
    { code: "reddet", label: "Reddet", from: ["Sent"], to: "Rejected", operation: "satis.teklif.reddet", requiresReason: false },
  ],
  fills: { stockItemId: ["unitCode", "unitPrice", "vatPercent", "discountPercent", "currencyCode", "availableQuantity"] },
  creations: [{ code: "siparisOlustur", label: "Siparişe dönüştür", from: ["Accepted"], operation: "satis.teklif.siparisOlustur", target: "satis.siparis" }],
};

const quoteDocument = (status: string, transitions: string[], over: Record<string, unknown> = {}) => ({
  quote: { id: QUOTE, code: "TKL-7", customerId: CUSTOMER, customerName: "Akdeniz Gıda", quoteDate: "2026-11-26", validUntil: "2026-12-26", currencyCode: "TRY",
    status, notes: "Fiyatlar KDV hariçtir", deliveryTerms: "Depoda teslim", prospectCustomerName: null, salespersonEmployeeId: null,
    subtotal: 200, discountTotal: 0, taxTotal: 40, grandTotal: 240, customFields: [{ code: "KANAL", label: "Kanal", dataType: "Text", maxLength: 20, isRequired: false, value: "Bayi" }],
    lines: [{ lineNumber: 1, stockItemId: "00000001-0000-0000-0000-000000000000", stockCode: "ZYT-01", stockName: "Zeytinyağı", unitCode: "ADET", quantity: 2,
      unitPrice: 100, discountPercent: 0, vatPercent: 20, lineSubtotal: 200, discountAmount: 0, taxAmount: 40, lineTotal: 240, enteredCurrencyCode: "USD",
      enteredUnitPrice: 100, enteredUnitCode: "KOLİ", exchangeRateToQuoteCurrency: 35, isVatIncluded: false, salesRequestLineNumber: 4 }],
    ...over },
  amounts: { currencyCode: "TRY", subtotal: 200, discountTotal: 0, taxTotal: 40, grandTotal: 240, vat: [{ rate: 20, taxableAmount: 200, amount: 40 }] },
  allowedTransitions: transitions, activity: [], activityStartedLate: false,
});

type Call = { url: string; method: string; body: Record<string, unknown> | undefined };
let calls: Call[];
let current: ReturnType<typeof quoteDocument>;
let unitLookupFails: boolean;

beforeEach(() => {
  calls = [];
  current = quoteDocument("Draft", ["ilet"]);
  unitLookupFails = false;
  mockedApi.mockImplementation((async (url: string, _token?: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method, body });
    if (url === "/api/document-models/satis.teklif") return model;
    if (url === `/api/sales/quotes/${QUOTE}/document`) return current;
    if (url.startsWith("/api/document-models/satis.teklif/sample")) return quoteDocument(new URL(url, "http://x").searchParams.get("state") ?? "Draft", []);
    if (url === "/api/sales/quotes/custom-fields") return [{ code: "KANAL", label: "Kanal", dataType: "Text", maxLength: 20, isRequired: false }];
    if (url === "/api/sales/quotes/preview") return { currencyCode: "TRY", subtotal: 1, discountTotal: 0, taxTotal: 0, grandTotal: 1, lines: [], taxes: [] };
    if (url === `/api/sales/quotes/${QUOTE}` && method === "PUT") return { id: QUOTE };
    if (url === "/api/sales/quotes" && method === "POST") return { id: QUOTE };
    if (url === `/api/sales/quotes/${QUOTE}/convert-to-order`) return { id: "oooooooo-oooo-oooo-oooo-oooooooooooo" };
    if (/\/api\/sales\/quotes\/.+\/(send|accept|reject)$/.test(url)) { current = quoteDocument("Sent", ["kabulEt", "reddet"]); return {}; }
    if (url === `/api/sales/requests/${REQUEST}`) return { id: REQUEST, code: "ST-9", customerId: CUSTOMER, customerName: "Akdeniz Gıda", currencyCode: "TRY", description: "Numune sonrası", status: "PartiallyQuoted",
      lines: [
        { lineNumber: 1, stockItemId: "00000001-0000-0000-0000-000000000000", stockCode: "ZYT-01", stockName: "Zeytinyağı", unitCode: "ADET", quantity: 24, enteredQuantity: 2, enteredUnitCode: "KOLİ", quoteCodes: [] },
        { lineNumber: 2, stockItemId: "00000002-0000-0000-0000-000000000000", stockCode: "SAB-02", stockName: "Sabun", unitCode: "ADET", quantity: 5, quoteCodes: ["TKL-7"] },
      ] };
    if (url === "/api/stock/items/00000001-0000-0000-0000-000000000000/units") {
      if (unitLookupFails) throw Object.assign(new Error("İstek başarısız (502)."), { status: 502 });
      return { baseUnitCode: "ADET", conversions: [
        { unitCode: "PALET-KORUYUCU-1500", isActive: true }, { unitCode: "KAPALI-BIRIM", isActive: false },
      ] };
    }
    if (url === "/api/document-models/satis.teklif/fill") return { values: { unitCode: "KG", unitPrice: 100, vatPercent: 20, discountPercent: 5, currencyCode: "TRY" } };
    throw Object.assign(new Error(`beklenmeyen istek ${method} ${url}`), { status: 404 });
  }) as never);
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const show = (props: Partial<Parameters<typeof DocumentTemplate>[0]> = {}) =>
  render(<DocumentTemplate document="satis.teklif" layout={layoutDocumentTemplate(components)} orderId={QUOTE} isPreview={false} title="Teklif" {...props} />);

describe("Belge kalıbı · satış teklifi", () => {
  it("teklifin tarih ve metin alanlarını, satırlarını ve toplamlarını yükler", async () => {
    show();
    await screen.findByText(/^TKL-7/, undefined, T);
    expect((screen.getByLabelText("Teklif tarihi *") as HTMLInputElement).value).toBe(isoToDisplay("2026-11-26"));
    expect((screen.getByLabelText("Geçerlilik *") as HTMLInputElement).value).toBe(isoToDisplay("2026-12-26"));
    expect((screen.getByLabelText("Teslimat koşulları") as HTMLInputElement).value).toBe("Depoda teslim");
    expect((screen.getByLabelText("Notlar") as HTMLInputElement).value).toBe("Fiyatlar KDV hariçtir");
    expect((screen.getByLabelText("Miktar (satır 1)") as HTMLInputElement).value).toBe("2");
    expect(screen.getByTestId("belge-durum").textContent).toBe("Taslak");
    expect(screen.getByTestId("belge-genel-toplam").textContent).toContain("240,00");
    expect(within(screen.getByRole("table")).queryByText("Sevk edilen")).toBeNull();
    expect(screen.getByRole("button", { name: "İlet" })).toBeTruthy();
  });

  it("keeps the prefilled quote unit in a wider cell and shows unit errors only inside its accessible popup", async () => {
    unitLookupFails = true;
    show({ orderId: null, salesRequestId: REQUEST });
    const unit = await screen.findByRole("combobox", { name: "Birim (satır 1)" }, T) as HTMLInputElement;
    const price = screen.getByLabelText("Birim fiyat (satır 1)") as HTMLInputElement;
    expect(unit.value).toBe("ADET");
    expect(unit.title).toBe("ADET");
    const currentWidth = unit.closest("table")!.querySelectorAll("col")[2].style.width;
    expect(parseFloat(currentWidth)).toBeGreaterThanOrEqual(156);
    const priceBeforeError = price.value;
    fireEvent.click(unit);
    const chooser = screen.getByRole("listbox", { name: "Birim (satır 1)" });
    const error = await within(chooser).findByRole("alert", {}, T);
    expect(error.textContent).toBe("İstek başarısız (502).");
    expect(unit.getAttribute("aria-describedby")).toBe(error.id);
    expect(unit.value).toBe("ADET");
    expect(price.value).toBe(priceBeforeError);
    expect(within(chooser).queryByText("Sonuç bulunamadı.")).toBeNull();
    fireEvent.keyDown(unit, { key: "Escape" });
    expect(screen.queryByRole("listbox", { name: "Birim (satır 1)" })).toBeNull();
    expect(unit.getAttribute("aria-describedby")).toBeNull();

    unitLookupFails = false;
    fireEvent.click(unit);
    expect(await screen.findByRole("option", { name: "PALET-KORUYUCU-1500" }, T)).toBeTruthy();
    expect(screen.queryByRole("option", { name: "KAPALI-BIRIM" })).toBeNull();
    fireEvent.change(unit, { target: { value: "koruyucu" } });
    fireEvent.keyDown(unit, { key: "Enter" });
    expect(unit.value).toBe("PALET-KORUYUCU-1500");
    expect(calls.filter((call) => call.method !== "GET" && call.url !== "/api/sales/quotes/preview"
      && call.url !== "/api/document-models/satis.teklif/fill")).toEqual([]);
  });

  it("kayıt, göstermediği veriyi de geri gönderir: notlar, teslimat koşulları, kur, talep satırı ve özel alanlar", async () => {
    show();
    await screen.findByText(/^TKL-7/, undefined, T);
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true), T);
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.url).toBe(`/api/sales/quotes/${QUOTE}`);
    expect(put.body).toMatchObject({
      code: "TKL-7", customerId: CUSTOMER, prospectCustomerName: null, quoteDate: "2026-11-26", validUntil: "2026-12-26", currencyCode: "TRY",
      notes: "Fiyatlar KDV hariçtir", deliveryTerms: "Depoda teslim", customFields: { KANAL: "Bayi" },
    });
    expect((put.body!.lines as Record<string, unknown>[])[0]).toMatchObject({ quantity: 3, currencyCode: "USD", exchangeRateToQuoteCurrency: 35, salesRequestLineNumber: 4 });
    expect(put.body).not.toHaveProperty("orderDate");
  });

  it("satış talebinden dolan yeni teklif talep ve satır bağıyla, talebin birimiyle oluşturulur", async () => {
    const saved = vi.fn();
    show({ orderId: null, salesRequestId: REQUEST, onSaved: saved });
    await screen.findByText(/ST-9 talebinden dolduruldu/, undefined, T);
    expect(screen.getByText(/1 satır eklenmedi \(TKL-7\)/)).toBeTruthy();
    expect((screen.getByLabelText("Miktar (satır 1)") as HTMLInputElement).value).toBe("24");
    expect((screen.getByLabelText("Notlar") as HTMLInputElement).value).toBe("Numune sonrası");
    expect(screen.queryByLabelText("Miktar (satır 2)")).toBeNull();
    await waitFor(() => expect(calls.some((c) => c.url === "/api/sales/quotes/preview")).toBe(true), T);
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(QUOTE), T);
    const post = calls.find((c) => c.method === "POST" && c.url === "/api/sales/quotes")!;
    expect(post.body).toMatchObject({ salesRequestId: REQUEST, customerId: CUSTOMER, notes: "Numune sonrası" });
    expect(post.body!.lines).toEqual([expect.objectContaining({ salesRequestLineNumber: 1, quantity: 24, unitCode: "ADET", unitPrice: 100, discountPercent: 5, vatPercent: 20 })]);
  });

  it("kayıtlı teklifin güncellemesi talep kimliği göndermez", async () => {
    show({ salesRequestId: REQUEST });
    await screen.findByText(/^TKL-7/, undefined, T);
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true), T);
    expect(calls.find((c) => c.method === "PUT")!.body).not.toHaveProperty("salesRequestId");
    expect(calls.some((c) => c.url.startsWith("/api/sales/requests/"))).toBe(false);
  });

  it("kayıtsız alıcılı teklif müşteri seçilmeden kaydedilir ve alıcı adı korunur", async () => {
    current = quoteDocument("Draft", ["ilet"], { customerId: null, customerName: "Kayıtsız Alıcı", prospectCustomerName: "Kayıtsız Alıcı" });
    show();
    await screen.findByText(/^TKL-7/, undefined, T);
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true), T);
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({ customerId: null, prospectCustomerName: "Kayıtsız Alıcı" });
  });

  it("hesap teklif ucuna tarihler ve dövizle gider", async () => {
    show();
    await screen.findByText(/^TKL-7/, undefined, T);
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "5" } });
    await waitFor(() => expect(calls.some((c) => c.url === "/api/sales/quotes/preview")).toBe(true), T);
    expect(calls.find((c) => c.url === "/api/sales/quotes/preview")!.body).toMatchObject({
      customerId: CUSTOMER, quoteDate: "2026-11-26", validUntil: "2026-12-26", currencyCode: "TRY" });
    expect(calls.some((c) => c.url === "/api/sales/orders/preview")).toBe(false);
  });

  it("hesap reddedilirse satırlar yerinde kalır: hata üstte görünür ve değer düzeltilebilir", async () => {
    const base = mockedApi.getMockImplementation()!;
    mockedApi.mockImplementation((async (url: string, token?: string, init?: RequestInit) => {
      if (url === "/api/sales/quotes/preview") throw Object.assign(new Error("İskonto oranı 0 ile 100 arasında olmalıdır."), { status: 400 });
      return base(url, token, init);
    }) as never);
    show();
    await screen.findByText(/^TKL-7/, undefined, T);
    fireEvent.change(screen.getByLabelText("İsk. % (satır 1)"), { target: { value: "3333" } });
    expect((await screen.findByRole("alert", undefined, T)).textContent).toContain("İskonto oranı");
    expect((screen.getByLabelText("İsk. % (satır 1)") as HTMLInputElement).value).toBe("3333");
  });

  it("gizli sekmeye geri dönünce kayıtlı belge yeniden okunur; kaydedilmemiş değişiklik ezilmez", async () => {
    const view = (active: boolean) => <ViewActiveContext.Provider value={active}>
      <DocumentTemplate document="satis.teklif" layout={layoutDocumentTemplate(components)} orderId={QUOTE} isPreview={false} title="Teklif" />
    </ViewActiveContext.Provider>;
    const { rerender } = render(view(true));
    await screen.findByText(/^TKL-7/, undefined, T);
    current = quoteDocument("Draft", ["ilet"], { notes: "Kampanya sonrası" });
    rerender(view(false)); rerender(view(true));
    await waitFor(() => expect((screen.getByLabelText("Notlar") as HTMLInputElement).value).toBe("Kampanya sonrası"), T);
    fireEvent.change(screen.getByLabelText("Notlar"), { target: { value: "elle yazılan" } });
    rerender(view(false)); rerender(view(true));
    expect((screen.getByLabelText("Notlar") as HTMLInputElement).value).toBe("elle yazılan");
  });

  it("İlet teklifin send ucunu çağırır ve belge yenilenir", async () => {
    show();
    await screen.findByText(/^TKL-7/, undefined, T);
    fireEvent.click(screen.getByRole("button", { name: "İlet" }));
    await waitFor(() => expect(calls.some((c) => c.url === `/api/sales/quotes/${QUOTE}/send`)).toBe(true), T);
    await waitFor(() => expect(screen.getByTestId("belge-durum").textContent).toBe("İletildi"), T);
    expect(screen.getByRole("button", { name: "Kabul et" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Kaydet" })).toBeNull();
  });

  it("Studio örneği teklif örnek ucundan gelir ve kayıt gönderilmez", async () => {
    show({ orderId: null, isPreview: true, previewState: "Sent" });
    await screen.findByText(/^TKL-7/, undefined, T);
    expect(calls.some((c) => c.url === "/api/document-models/satis.teklif/sample?state=Sent")).toBe(true);
    expect(calls.some((c) => c.method !== "GET" && c.url.includes("/api/sales/quotes"))).toBe(false);
  });

  it("yeni teklif bugünden 30 gün geçerlilikle açılır", async () => {
    show({ orderId: null });
    await screen.findByText("Yeni teklif", undefined, T);
    const from = (screen.getByLabelText("Teklif tarihi *") as HTMLInputElement).value;
    const until = (screen.getByLabelText("Geçerlilik *") as HTMLInputElement).value;
    expect((new Date(parseDisplayDate(until)!).getTime() - new Date(parseDisplayDate(from)!).getTime()) / 86400000).toBe(30);
  });

  it("belgeden belge: kabul edilmiş teklifte eylem görünür, var olan işlemi çağırır ve yeni belgeyi sipariş sayfasında açtırır", async () => {
    current = { ...quoteDocument("Accepted", []), allowedCreations: ["siparisOlustur"] } as never;
    const open = vi.fn();
    show({ onOpenDocument: open });
    await screen.findByText(/^TKL-7/, undefined, T);
    fireEvent.click(screen.getByRole("button", { name: "Siparişe dönüştür" }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("sales-order-document", "oooooooo-oooo-oooo-oooo-oooooooooooo"), T);
    expect(calls.find((c) => c.url.endsWith("/convert-to-order"))!.method).toBe("POST");
  });

  it("belgeden belge: şartı olmayan belgede eylem görünmez", async () => {
    show();
    await screen.findByText(/^TKL-7/, undefined, T);
    expect(screen.queryByRole("button", { name: "Siparişe dönüştür" })).toBeNull();
  });
});
