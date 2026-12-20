import { describe, expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { defaultRowsLayout, newFreeRowBand } from "./printRowsLayout";
import { newSalesOrderDesign } from "./salesOrderDesign";

const data = {
  code: "NX-PROOF-137", customerName: "Kuzey Ege Örnek", status: "Draft", orderDate: "2026-12-19",
  currencyCode: "TRY", description: "Gerçek belge notu", subtotal: 150, grandTotal: 150,
  lines: [{ stockCode: "NX-012", stockName: "Gerçek stok açıklaması", quantity: 2, unitCode: "AD",
    unitPrice: 75, lineTotal: 150 }],
};
const record = preparePrintableDocument("sales-order", data)!;
const doc = (source: string) => new DOMParser().parseFromString(source, "text/html");

describe("design-only data field names", () => {
  const template = { ...standardPrintTemplate("sales-order"), title: "Özel belge başlığı" };
  it("shows bindings only in Design, and keeps static captions and the copy notice", () => {
    const design = doc(buildCommercePrintHtml(record, template, false, true));
    expect(design.querySelector('[data-editor-field="customerName"]')?.textContent).toBe("[Müşteri adı]");
    expect(design.querySelector('[data-editor-field="customerLabel"]')?.textContent).toBe("Müşteri");
    expect(design.querySelector('[data-editor-field="documentNo"]')?.textContent).toBe("[Belge no]");
    expect(design.querySelector("h1")?.textContent).toBe("Özel belge başlığı");
    expect(design.querySelector(".flag")?.textContent).toContain("Resmî belge değildir");
    expect(design.body.textContent).not.toContain("Kuzey Ege Örnek");
    expect(design.body.textContent).not.toContain("NX-PROOF-137");
    expect(design.querySelector("tbody tr td:nth-child(2)")?.textContent).toBe("[Stok / Hizmet]");

    for (const preview of [false, true]) {
      const text = doc(buildCommercePrintHtml(record, template, preview, false)).body.textContent;
      expect(text).toContain("Kuzey Ege Örnek");
      expect(text).toContain("NX-PROOF-137");
      expect(text).toContain("Gerçek stok açıklaması");
      expect(text).not.toContain("Müşteri adı");
    }
  });
  it("uses the bound source name in tables and keeps actual values in print", () => {
    const design = newSalesOrderDesign();
    const rows = { ...defaultRowsLayout, cells: { stockCode: { source: "stockName" as const } } };
    const cols = [...design.lineColumns, "stockCode" as const];
    const grid = { ...template, salesOrderDesign: { ...design, lineColumns: cols, rowsLayout: rows } };
    const canvas = doc(buildCommercePrintHtml(record, grid, true, true));
    expect(canvas.querySelector('tbody [data-print-cell="stockCode"]')?.textContent).toBe("[Stok adı]");
    const band = { ...grid, salesOrderDesign: { ...grid.salesOrderDesign,
      rowsLayout: { ...rows, freeBand: newFreeRowBand(cols, rows) } } };
    expect(doc(buildCommercePrintHtml(record, band, false, true)).querySelector('[data-editor-row-field="stockCode"]')?.textContent).toBe("[Stok adı]");
    expect(doc(buildCommercePrintHtml(record, band, false, false)).querySelector("tbody")?.textContent).toContain("Gerçek stok açıklaması");
  });
  it("leaves other print kinds and custom free text alone", () => {
    const invoice = preparePrintableDocument("sales-invoice", data)!;
    expect(doc(buildCommercePrintHtml(invoice, template, false, true)).body.textContent).toContain("Kuzey Ege Örnek");
    const design = newSalesOrderDesign();
    const own = { ...template, salesOrderDesign: { ...design, pagePositions: { customerName: { x: 10, y: 10, width: 28, height: 8 } },
      textBoxes: [{ id: "text-1", text: "Sabit örnek metin", position: { x: 15, y: 20, width: 30, height: 9 } }] } };
    const canvas = doc(buildCommercePrintHtml(record, own, false, true));
    expect(canvas.querySelector('[data-field="customerName"] p')?.textContent).toBe("[Müşteri adı]");
    expect(canvas.querySelector('[data-text-box="text-1"]')?.textContent).toBe("Sabit örnek metin");
  });
});