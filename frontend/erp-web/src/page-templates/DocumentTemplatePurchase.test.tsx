import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../erpApi";
import { DocumentTemplate } from "./DocumentTemplate";
import { layoutDocumentTemplate, type BelgeComponent } from "./documentTemplateModel";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn() }));
vi.mock("../confirmDialog", () => ({ confirmDialog: vi.fn(async () => true), promptDialog: vi.fn(async () => "gerekçe") }));
const mockedApi = vi.mocked(api);
const DRAFT = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const SUP = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const SECOND = "abc00000-0000-0000-a000-000000000001";
const components: BelgeComponent[] = [
  { id: "baslik", type: "documentFields", props: { slot: "fields", fields: ["invoiceNumber", "supplierId", "invoiceDate", "dueDate", "currencyCode", "notes", "projectId"], labels: {} } },
  { id: "satirlar", type: "documentLines", props: { slot: "lines", columns: ["description", "quantity", "unitCode", "unitPrice", "vatRate", "total"], labels: {}, density: "normal" } },
  { id: "toplamlar", type: "documentSummary", props: { slot: "summary", vatBreakdown: true, activity: true } },
];
const model = { code: "satinalma.fatura", label: "Satınalma faturası", fields: [
  ...[ ["invoiceNumber", "Tedarikçi fatura no", "text", true], ["supplierId", "Tedarikçi", "lookup", true], ["invoiceDate", "Fatura tarihi", "date", true],
    ["dueDate", "Vade", "date", false], ["currencyCode", "Para birimi", "text", true], ["notes", "Notlar", "text", false] ]
    .map(([code, label, type, required]) => ({ code, label, type, required, optionsOperation: code === "supplierId" ? "satinalma.faturaTaslagi.tedarikciler" : null, readOnly: false })),
  ], lineColumns: [ ["description", "Açıklama", "text", true, false], ["quantity", "Miktar", "number", false, false], ["unitCode", "Birim", "text", false, false],
    ["unitPrice", "Birim fiyat", "number", false, false], ["vatRate", "KDV %", "number", false, false], ["total", "Satır toplamı", "number", false, true] ]
    .map(([code, label, type, required, calculated]) => ({ code, label, type, required, calculated, optionsOperation: null, visibleFrom: null })),
  states: [{ code: "Draft", label: "Taslak", terminal: false }, { code: "Posted", label: "Muhasebeleşti", terminal: true }], transitions: [], fills: {} };
const doc = { invoice: { id: DRAFT, code: "GF-77", invoiceNumber: "GF-77", supplierId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", supplierName: "Örnek Tedarikçi",
  invoiceDate: "2026-11-27", dueDate: "2026-12-27", currencyCode: "TRY", status: "Draft", rowVersion: "AQID", notes: "Korunacak not",
  lines: [{ lineNumber: 1, description: "Kargo", quantity: 2, unitCode: "ADET", unitPrice: 100, subtotal: 200, discountAmount: 0, taxAmount: 40, total: 240,
    expenseAccountId: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", vatRate: 20 }] },
  amounts: { currencyCode: "TRY", subtotal: 200, discountTotal: 0, taxTotal: 40, grandTotal: 240, vat: [{ rate: 20, taxableAmount: 200, amount: 40 }] },
  allowedTransitions: [], activity: [], activityStartedLate: false };

describe("Satınalma belge modeli", () => {
  beforeEach(() => mockedApi.mockImplementation((async (url: string, _token?: string, init?: RequestInit) => {
    if (!url) return {};
    if (url === "/api/document-models/satinalma.fatura") return model;
    if (url === "/api/document-models/satis.siparis" || url === "/api/document-models/satis.fatura") {
      return { ...model, code: url.split("/").at(-1), fields: model.fields.map((field) => field.code === "supplierId"
        ? { ...field, code: "customerId", label: "Müşteri", optionsOperation: "cari.listele" } : field) };
    }
    if (url === "/api/document-models/satinalma.siparis") return { ...model, code: "satinalma.siparis" };
    if (url === "/api/purchasing/orders/custom-fields") return [];
    if (url === `/api/customers/${SUP}`) return { id: SUP, code: "320.01.78", name: "Elbhafen", currencyCode: "EUR", isActive: true, type: "Both" };
    if (url === `/api/customers/${SECOND}`) return { id: SECOND, code: "120.08.01", name: "Yalnız müşteri", currencyCode: "TRY", isActive: true, type: "Customer" };
    if (url.startsWith("/api/purchasing/standalone-invoices/suppliers?")) {
      return { items: [{ id: "ffffffff-ffff-ffff-ffff-ffffffffffff", code: "320.01.78", name: "Örnek Makine Ltd.", currencyCode: "EUR" }], totalCount: 1 };
    }
    if (url === `/api/purchasing/standalone-invoices/${DRAFT}/document`) return doc;
    if (url === "/api/document-models/satinalma.fatura/calculate") return { currencyCode: "TRY", subtotal: 300, discountTotal: 0, taxTotal: 60, grandTotal: 360, vat: [{ rate: 20, taxableAmount: 300, amount: 60 }] };
    if (url === `/api/purchasing/standalone-invoices/${DRAFT}` && init?.method === "PUT") return { id: DRAFT };
    throw Object.assign(new Error(`beklenmeyen istek ${String(url)} ${String(init?.method)}`), { status: 404 });
  }) as never));
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it.each(["satinalma.siparis", "satinalma.fatura"])("prefills the validated supplier and EUR without saving (%s)", async (document) => {
    render(<DocumentTemplate document={document} layout={layoutDocumentTemplate(components)} orderId={null} createSupplierId={SUP} isPreview={false} title="Satınalma belgesi" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Tedarikçi" }).textContent).toContain("Elbhafen"));
    expect((screen.getByLabelText(/Para birimi/) as HTMLInputElement).value).toBe("EUR");
    expect(mockedApi.mock.calls.some(([, , init]) => init?.method && init.method !== "GET")).toBe(false);
  });

  it.each(["satis.siparis", "satis.fatura"])("prefills the validated sales customer and EUR without saving (%s)", async (document) => {
    const salesComponents = components.map((c) => c.type === "documentFields" ? { ...c, props: { ...c.props,
      fields: ["invoiceNumber", "customerId", "invoiceDate", "dueDate", "currencyCode", "notes", "projectId"] } } : c);
    render(<DocumentTemplate document={document} layout={layoutDocumentTemplate(salesComponents)} orderId={null} createCustomerId={SUP} isPreview={false} title="Satış belgesi" />);
    await waitFor(() => expect(screen.getByRole("button", { name: document === "satis.siparis" ? "Müşteri Ünvanı" : "Müşteri" }).textContent).toContain("Elbhafen"));
    expect((screen.getByLabelText(/Para birimi/) as HTMLInputElement).value).toBe("EUR");
    expect(mockedApi.mock.calls.some(([, , init]) => init?.method && init.method !== "GET")).toBe(false);
  });

  it("waits for currency before the price editor is available", async () => {
    const original = mockedApi.getMockImplementation()!;
    let release!: (row: unknown) => void;
    mockedApi.mockImplementation(((url: string, token?: string, init?: RequestInit) => url === `/api/customers/${SUP}`
      ? new Promise((resolve) => { release = resolve; }) : original(url, token, init)) as never);
    render(<DocumentTemplate document="satinalma.siparis" layout={layoutDocumentTemplate(components)} orderId={null} createSupplierId={SUP} isPreview={false} title="Satınalma siparişi" />);
    await waitFor(() => expect(release).toBeTypeOf("function"));
    expect(screen.queryByRole("button", { name: "Kaydet" })).toBeNull();
    await act(async () => release({ id: SUP, code: "320.01.78", name: "Elbhafen", currencyCode: "EUR", isActive: true, type: "Supplier" }));
    expect(await screen.findByRole("button", { name: "Kaydet" })).toBeTruthy();
    expect((screen.getByLabelText(/Para birimi/) as HTMLInputElement).value).toBe("EUR");
  });
  it("does not apply a requester-only account or overwrite a saved/locally edited draft", async () => {
    const props = { document: "satinalma.fatura", layout: layoutDocumentTemplate(components), isPreview: false, title: "Satınalma faturası" };
    const view = render(<DocumentTemplate {...props} orderId={null} createSupplierId={SECOND} />);
    await screen.findByText(/Tedarikçi otomatik seçilemedi/);
    expect(screen.getByRole("button", { name: "Tedarikçi" }).textContent).not.toContain("Yalnız müşteri");
    fireEvent.change(screen.getByLabelText("Tedarikçi fatura no *"), { target: { value: "KORU-77" } });
    view.rerender(<DocumentTemplate {...props} orderId={null} createSupplierId={SUP} />);
    await screen.findByText(/Açık taslak korunuyor/);
    expect((screen.getByLabelText("Tedarikçi fatura no *") as HTMLInputElement).value).toBe("KORU-77");
    view.rerender(<DocumentTemplate {...props} orderId={DRAFT} createSupplierId={SUP} />);
    await screen.findByText(/^GF-77/);
    expect(mockedApi.mock.calls.some(([path]) => path === `/api/customers/${SUP}`)).toBe(false);
  });
  it("tedarikçiyi kod veya unvan ile aranan ayrı pencereden seçer", async () => {
    render(<DocumentTemplate document="satinalma.fatura" layout={layoutDocumentTemplate(components)} orderId={DRAFT} isPreview={false} title="Satınalma faturası" />);
    await screen.findByText(/^GF-77/);
    const supplier = screen.getByRole("button", { name: "Tedarikçi" });
    fireEvent.click(supplier);
    const popup = within(screen.getByRole("dialog", { name: "Tedarikçi seç" }));
    fireEvent.change(popup.getByRole("searchbox"), { target: { value: "320.01" } });
    fireEvent.click(await popup.findByRole("option", { name: /Örnek Makine/ }));
    expect(supplier.textContent).toBe("320.01.78 · Örnek Makine Ltd.");
    expect(window.document.activeElement).toBe(supplier);
    expect(mockedApi.mock.calls.some(([url]) => url.includes("q=320.01&page=1&pageSize=20"))).toBe(true);
    expect(mockedApi.mock.calls.some(([, , init]) => init?.method === "PUT")).toBe(false);
  });

  it("shows stock identity separately from description and keeps the status out of the secondary header", async () => {
    const original = mockedApi.getMockImplementation()!;
    mockedApi.mockImplementation(((url: string, token?: string, init?: RequestInit) => {
      if (url === `/api/purchasing/standalone-invoices/${DRAFT}/document`)
        throw Object.assign(new Error("not a standalone draft"), { status: 404 });
      if (url === `/api/purchasing/invoices/${DRAFT}/document`) {
        return { ...doc, invoice: { ...doc.invoice, status: "Posted", receiptCode: "GR-92",
          lines: [{ ...doc.invoice.lines[0], description: "Özel kalem açıklaması", stockCode: "HM.320.061", stockName: "Paslanmaz dolum nozulu" }] } };
      }
      return original(url, token, init);
    }) as never);
    const { container } = render(<DocumentTemplate document="satinalma.fatura" layout={layoutDocumentTemplate(components)}
      orderId={DRAFT} isPreview={false} title="Satınalma faturası" />);
    await screen.findByText(/^GF-77/);
    const table = within(screen.getByRole("table", { name: "Belge satırları" }));
    expect(table.getByRole("columnheader", { name: "Stok Kodu" })).toBeTruthy();
    expect(table.getByRole("columnheader", { name: "Stok Adı" })).toBeTruthy();
    expect(table.getByRole("cell", { name: "HM.320.061" })).toBeTruthy();
    expect(table.getByRole("cell", { name: "Paslanmaz dolum nozulu" })).toBeTruthy();
    expect(table.getByRole("cell", { name: "Özel kalem açıklaması" })).toBeTruthy();
    expect(container.querySelector(".belge-head .belge-chain")).toBeNull();
    expect(screen.queryByTestId("belge-durum")).toBeNull();
    expect(container.querySelector('.belge-template-page[data-belge-status="Posted"]')).not.toBeNull();
    expect(container.querySelector('.belge-fields--typed [data-field-size="short"] input')).toBe(screen.getByLabelText("Para birimi"));
  });

  it("opens the canonical posted purchase invoice print preview with persisted totals only", async () => {
    const original = mockedApi.getMockImplementation()!;
    mockedApi.mockImplementation((async (url: string, token?: string, init?: RequestInit) => {
      if (url === `/api/purchasing/standalone-invoices/${DRAFT}/document`)
        throw Object.assign(new Error("not a standalone draft"), { status: 404 });
      if (url === `/api/purchasing/invoices/${DRAFT}/document`) return { ...doc, invoice: { ...doc.invoice, status: "Posted" } };
      if (url === "/api/settings/document-print-templates/purchase-invoice") return { kind: "purchase-invoice", defaultTemplateId: null, templates: [] };
      if (url === "/api/tenant-company-profile/") return { legalName: "Anadolu Rulman" };
      return original(url, token, init);
    }) as never);
    render(<DocumentTemplate document="satinalma.fatura" layout={layoutDocumentTemplate(components)}
      orderId={DRAFT} token="fixture" isPreview={false} title="Satınalma faturası" />);
    fireEvent.click(await screen.findByRole("button", { name: /^Yazdır$/ }));
    await waitFor(() => expect(screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("Anadolu Rulman"));
    const output = screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc");
    expect(output).toContain("GF-77");
    expect(output).toContain("Genel toplam");
    expect(output).toContain("240 TRY");
    expect(output).toContain("e-Fatura / e-Arşiv belgesi değildir");
    expect(mockedApi.mock.calls.some(([, , init]) => init?.method && init.method !== "GET")).toBe(false);
  });

  it("selects a supplier receipt by stock, preserves its link and sends reconciled invoice totals", async () => {
    const original = mockedApi.getMockImplementation()!;
    mockedApi.mockImplementation(((url: string, token?: string, init?: RequestInit) => {
      if (url?.startsWith("/api/purchasing/standalone-invoices/receipts?"))
        return Promise.resolve([{ lineId: "receipt-stock-1", receiptId: "receipt-1", receiptCode: "GR-042", receiptDate: "2026-12-10",
          stockCode: "HM.320.061", stockName: "Paslanmaz nozül", quantity: 4, unitCode: "EA", unitCostBase: 410 }]);
      return original(url, token, init);
    }) as never);
    render(<DocumentTemplate document="satinalma.fatura" layout={layoutDocumentTemplate(components)}
      orderId={DRAFT} isPreview={false} title="Satınalma faturası" />);
    await screen.findByText(/^GF-77/);
    fireEvent.click(screen.getByRole("button", { name: "Stok Seçimi (satır 1)" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Mal kabulden stok seç" }));
    fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "HM.320" } });
    fireEvent.click(await dialog.findByRole("option", { name: /HM.320.061/ }));
    expect(screen.getByRole("cell", { name: "HM.320.061" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Paslanmaz nozül" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/kalan miktar/);
    expect(mockedApi.mock.calls.some(([, , init]) => init?.method === "PUT")).toBe(false);
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(mockedApi.mock.calls.some(([, , init]) => init?.method === "PUT")).toBe(true));
    const write = mockedApi.mock.calls.find(([, , init]) => init?.method === "PUT")?.[2];
    expect(JSON.parse(String(write?.body))).toMatchObject({ subtotal: 300, taxTotal: 60, discountTotal: 0, grandTotal: 360,
      lines: [{ description: "Kargo", quantity: 3, unitCode: "EA", unitPrice: 100, expenseAccountId: null,
        standalonePurchaseReceiptLineId: "receipt-stock-1", subtotal: 300, taxAmount: 60, total: 360 }] });
  });

  it("does not silently replace amounts in an existing manually entered draft", async () => {
    const original = mockedApi.getMockImplementation()!;
    mockedApi.mockImplementation(((url: string, token?: string, init?: RequestInit) =>
      url === `/api/purchasing/standalone-invoices/${DRAFT}/document`
        ? Promise.resolve({ ...doc, invoice: { ...doc.invoice, lines: [{ ...doc.invoice.lines[0], discountAmount: 10, taxAmount: 38, total: 228 }] } })
        : original(url, token, init)) as never);
    render(<DocumentTemplate document="satinalma.fatura" layout={layoutDocumentTemplate(components)}
      orderId={DRAFT} isPreview={false} title="Satınalma faturası" />);
    await screen.findByText(/^GF-77/);
    const price = screen.getByLabelText("Birim fiyat (satır 1)");
    fireEvent.change(price, { target: { value: "125" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect((await screen.findByRole("alert")).textContent).toContain("elle girilmiş tutar veya iskonto");
    expect(mockedApi.mock.calls.some(([, , init]) => init?.method === "PUT")).toBe(false);
    fireEvent.change(price, { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Notlar"), { target: { value: "Not güncellendi" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(mockedApi.mock.calls.some(([, , init]) => init?.method === "PUT")).toBe(true));
    const write = mockedApi.mock.calls.find(([, , init]) => init?.method === "PUT")?.[2];
    expect(JSON.parse(String(write?.body))).toMatchObject({ subtotal: 200, discountTotal: 10, taxTotal: 38, grandTotal: 228,
      lines: [{ subtotal: 200, discountAmount: 10, taxAmount: 38, total: 228 }] });
  });

  it("taslak faturayı çizer, değişikliği hesap ucuna gönderir ve PUT ile kaydeder", async () => {
    const recordTitle = vi.fn();
    render(<DocumentTemplate document="satinalma.fatura" layout={layoutDocumentTemplate(components)} orderId={DRAFT} isPreview={false} title="Satınalma faturası" onRecordTitle={recordTitle} />);
    expect(await screen.findByText(/^GF-77/)).toBeTruthy();
    await waitFor(() => expect(recordTitle).toHaveBeenLastCalledWith("GF-77"));
    expect((screen.getByLabelText("Tedarikçi fatura no *") as HTMLInputElement).value).toBe("GF-77");
    expect((screen.getByLabelText("Açıklama (satır 1)") as HTMLInputElement).value).toBe("Kargo");
    fireEvent.change(screen.getByLabelText("Miktar (satır 1)"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(mockedApi.mock.calls.some(([url, , init]) => url === `/api/purchasing/standalone-invoices/${DRAFT}` && init?.method === "PUT")).toBe(true));
    const request = mockedApi.mock.calls.find(([url, , init]) => url === `/api/purchasing/standalone-invoices/${DRAFT}` && init?.method === "PUT")?.[2];
    expect(JSON.parse(String(request?.body))).toMatchObject({ expectedRowVersion: "AQID", supplierId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", invoiceNumber: "GF-77",
      notes: "Korunacak not", lines: [{ lineNumber: 1, description: "Kargo", quantity: 3, vatRate: 20 }] });
  });
});
