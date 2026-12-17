import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommercePrintButton, CommercePrintByIdButton } from "./CommercePrintButton";
import { buildCommercePrintHtml, preparePrintableDocument, printKinds, printLabels, printStatus, standardPrintTemplate } from "./commercePrint";

const api = vi.hoisted(() => vi.fn());
vi.mock("../erpApi", () => ({ api }));
afterEach(() => { cleanup(); api.mockReset(); });

const sample = { id: "fixture", code: "NXR-17", invoiceDate: "2026-12-17", requestDate: "2026-12-17", status: "Posted", customerName: "Kuzey Ege", currencyCode: "TRY", grandTotal: 120,
  notes: '<script>alert("bad")</script>', lines: [{ stockCode: "MM-10", stockName: '<img src="bad">', quantity: 2, unitCode: "ADET", estimatedUnitPrice: 50, unitPrice: 50, lineTotal: 120 }] };

describe("commercial print", () => {
  it.each(printKinds)("renders the correct read-only standard and information-only marking for %s", (kind) => {
    const doc = preparePrintableDocument(kind, sample)!;
    const html = buildCommercePrintHtml(doc, standardPrintTemplate(kind));
    expect(html).toContain(printLabels[kind]);
    expect(html).toContain("NXR-17");
    expect(html).toContain("Kuzey Ege");
    expect(html).toContain("MM-10");
    expect(html).toContain(kind.endsWith("-request") ? "Tahmini birim fiyat" : kind.endsWith("-delivery") ? "Miktar / Birim" : "Genel toplam");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("default-src 'none'");
  });

  it("uses alternate document numbering, entered unit, gross totals and draft markings", () => {
    const doc = preparePrintableDocument("purchase-invoice", { documentNumber: "F-04", supplierName: "Anadolu Rulman", values: { invoiceDate: "2027-01-01" }, status: "Draft", lines: [{ quantity: 36, enteredQuantity: 3, unitCode: "ADET", enteredUnitCode: "PAK", enteredUnitPrice: 120, unitPrice: 10, stockName: "Bilye" }], totals: {grandTotal: 120} })!;
    expect(doc.code).toBe("F-04");
    expect(doc.party).toBe("Anadolu Rulman");
    expect(doc.date).toBe("01.01.2027");
    expect(doc.lines[0]).toMatchObject({ quantity: "3", unit: "PAK" });
    expect(doc.totals).toEqual([["Genel toplam", "120"]]);
    expect(printStatus(doc.kind, doc.status)).toContain("TASLAK");
  });

  it("matches purchase order, posted invoice, and supplier delivery endpoint DTOs", () => {
    const line = { stockCode: "RM.12", stockName: "Paslanmaz nozul", quantity: 4, unitCode: "ADET", unitPrice: 25, lineTotal: 120 };
    const order = preparePrintableDocument("purchase-order", { code: "AS-01", supplierName: "Rota Makine", orderDate: "2026-12-17", expectedReceiptDate: "2026-12-20", currencyCode: "TRY", subtotal: 100, taxTotal: 20, grandTotal: 120, lines: [line] })!;
    expect(order).toMatchObject({ code: "AS-01", party: "Rota Makine", date: "17.12.2026", due: "20.12.2026", lines: [{ quantity: "4", unit: "ADET", total: "120" }] });
    expect(order.totals).toContainEqual(["Genel toplam", "120"]);
    const invoice = preparePrintableDocument("purchase-invoice", { code: "AF-02", supplierName: "Rota Makine", invoiceDate: "2026-12-17", dueDate: "2026-12-27", currencyCode: "TRY", subtotal: 100, taxTotal: 20, grandTotal: 120, lines: [line] })!;
    expect(invoice.due).toBe("27.12.2026");
    expect(invoice.totals).toContainEqual(["Genel toplam", "120"]);
    const note = preparePrintableDocument("purchase-delivery", { documentNumber: "AI-03", documentDate: "2026-12-17", supplierName: "Rota Makine", purchaseOrderCode: "AS-01", currencyCode: "TRY", pricedNetTotal: 100, pricedVatTotal: 20, pricedGrandTotal: 120,
      lines: [{ orderLineNumber: 7, unitCode: "ADET", quantity: 4, unitPrice: 25, lineTotal: 120 }, { orderLineNumber: 8, quantity: 1, unitCode: "ADET", unitPrice: null, lineTotal: 0 }] })!;
    expect(note).toMatchObject({ code: "AI-03", date: "17.12.2026", orderCode: "AS-01", lines: [{ description: "Sipariş satırı 7", quantity: "4", price: "25", total: "120" }, { description: "Sipariş satırı 8", price: "", total: "" }] });
    expect(note.totals).toContainEqual(["Fiyatlı toplam", "120"]);
  });

  it("uses the selected firm default, restricts design controls and never changes a document", async () => {
    const template = { ...standardPrintTemplate("sales-invoice"), id: "company-1", name: "Firma özel tasarım", title: "Şirkete özel çıktı" };
    api.mockResolvedValue({ kind: "sales-invoice", defaultTemplateId: template.id, templates: [template] });
    render(<CommercePrintButton token="fixture" kind="sales-invoice" data={sample} canManage={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Yazdır", exact: true }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    await waitFor(() => expect((within(dialog).getByLabelText("Tasarım") as HTMLSelectElement).value).toBe("company-1"));
    expect(within(dialog).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("Şirkete özel çıktı");
    expect(within(dialog).queryByText("Firma tasarımı oluştur")).toBeNull();
    expect(api.mock.calls.every((call) => !call[2]?.method)).toBe(true);
  });

  it("loads standalone sales deliveries from the unified read and rejects an unexpected record ID", async () => {
    api.mockImplementation(async (path: string) => {
      if (path.endsWith("/document")) return { delivery: { ...sample, id: "other", code: "UNEXPECTED" } };
      return { kind: "sales-delivery", defaultTemplateId: null, templates: [] };
    });
    render(<CommercePrintByIdButton token="fixture" kind="sales-delivery" recordId="expected" />);
    fireEvent.click(screen.getByRole("button", { name: "Yazdır", exact: true }));
    await screen.findByText("Belge baskı bilgileri okunamadı.");
    expect(api.mock.calls[0][0]).toBe("/api/sales/deliveries/expected/document");
    expect(screen.queryByRole("dialog", { hidden: true })).toBeNull();
  });

  it("never retains old content, pending state or errors across a record and token change", async () => {
    let resolveOld: (value: unknown) => void = () => undefined;
    let oldSignal: AbortSignal | undefined;
    api.mockImplementation(async (path: string, token: string, options?: RequestInit) => {
      if (path === "/api/sales/requests/old") {
        oldSignal = options?.signal ?? undefined;
        return new Promise((resolve) => { resolveOld = resolve; });
      }
      if (path === "/api/sales/requests/new" && token === "firm-new") return { ...sample, id: "new", code: "YENİ-KAYIT" };
      if (path === "/api/tenant-company-profile/") return {};
      return { kind: "sales-request", defaultTemplateId: null, templates: [] };
    });
    const view = render(<CommercePrintByIdButton kind="sales-request" recordId="old" token="firm-old" />);
    fireEvent.click(screen.getByRole("button", { name: "Yazdır", exact: true }));
    expect((screen.getByText("Belge yükleniyor…") as HTMLButtonElement).disabled).toBe(true);
    view.rerender(<CommercePrintByIdButton kind="sales-request" recordId="new" token="firm-new" />);
    expect(oldSignal?.aborted).toBe(true);
    const next = screen.getByRole("button", { name: "Yazdır", exact: true }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    await waitFor(() => expect(screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("YENİ-KAYIT"));
    await act(async () => { resolveOld({ ...sample, id: "old", code: "ESKİ-GİZLİ" }); });
    expect(screen.getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).not.toContain("ESKİ-GİZLİ");
    view.rerender(<CommercePrintByIdButton kind="sales-request" recordId="new" token="firm-third" />);
    expect(screen.queryByTitle("Belge baskı önizlemesi")).toBeNull();
  });

  it("requires the current iframe to finish loading before invoking print", async () => {
    api.mockImplementation(async (path: string) => path.includes("document-print-templates")
      ? { kind: "sales-request", defaultTemplateId: null, templates: [{ ...standardPrintTemplate("sales-request"), id: "company", name: "Firma tasarımı", title: "Yeni başlık" }] }
      : {});
    render(<CommercePrintButton token="fixture" kind="sales-request" data={sample} />);
    fireEvent.click(screen.getByRole("button", { name: "Yazdır", exact: true }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    const selector = within(dialog).getByLabelText("Tasarım") as HTMLSelectElement;
    await waitFor(() => expect(selector.disabled).toBe(false));
    const print = within(dialog).getByText("Yazdır / PDF kaydet") as HTMLButtonElement;
    fireEvent.load(within(dialog).getByTitle("Belge baskı önizlemesi"));
    expect(print.disabled).toBe(false);
    fireEvent.change(selector, { target: { value: "company" } });
    expect(print.disabled).toBe(true);
    expect(within(dialog).getByTitle("Belge baskı önizlemesi").getAttribute("srcdoc")).toContain("Yeni başlık");
    fireEvent.load(within(dialog).getByTitle("Belge baskı önizlemesi"));
    expect(print.disabled).toBe(false);
  });

  it("creates a company copy without mutating the shared standard", async () => {
    api.mockImplementation(async (url: string, _token: string, options?: RequestInit) => {
      if (url === "/api/tenant-company-profile/") return { legalName: "Anadolu Rulman" };
      if (options?.method === "POST") return { ...standardPrintTemplate("purchase-request"), id: "tenant-copy", name: "Montaj talebi" };
      return { kind: "purchase-request", defaultTemplateId: null, templates: [] };
    });
    render(<CommercePrintButton token="fixture" kind="purchase-request" data={sample} canManage />);
    fireEvent.click(screen.getByRole("button", { name: "Yazdır", exact: true }));
    const dialog = screen.getByRole("dialog", { hidden: true });
    await waitFor(() => expect(within(dialog).getByText("Firma tasarımı oluştur")).toBeTruthy());
    fireEvent.click(within(dialog).getByText("Firma tasarımı oluştur"));
    fireEvent.change(within(dialog).getByLabelText("Firma tasarımı adı"), { target: { value: "Montaj talebi" } });
    fireEvent.click(within(dialog).getByText("Tasarımı kaydet"));
    await waitFor(() => expect((within(dialog).getByLabelText("Tasarım") as HTMLSelectElement).value).toBe("tenant-copy"));
    const write = api.mock.calls.find((call) => call[2]?.method === "POST")!;
    expect(write[0]).toBe("/api/settings/document-print-templates/purchase-request");
    expect(JSON.parse(write[2].body)).not.toHaveProperty("id");
  });
});
