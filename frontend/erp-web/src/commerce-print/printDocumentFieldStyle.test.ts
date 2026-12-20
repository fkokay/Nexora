import { describe, expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
import { printDocumentFieldStyleCss } from "./printDocumentFieldStyle";

const data = { id: "fixture", code: "SIP-STYLE-19", orderDate: "2026-12-19", status: "Posted", customerName: "Örnek Cari",
  currencyCode: "TRY", subtotal: 1000, discountTotal: 100, taxTotal: 180, grandTotal: 1080,
  lines: [{ stockCode: "M-01", stockName: "Parça", quantity: 2, unitCode: "EA", unitPrice: 500, lineTotal: 1080 }] };
const standard = standardPrintTemplate("sales-order");
const record = preparePrintableDocument("sales-order", data)!;
const position = { x: 5, y: 25, width: 30, height: 8 };
const style = { font: "Georgia", fontPt: 17, color: "#084E63", background: "#FFF7D5",
  align: "right", vertical: "bottom", borderPt: 2, borderStyle: "dashed", borderColor: "#123456" } as const;

describe("individual sales order field appearance", () => {
  it("prints the same typed appearance in design, preview and PDF while preserving value text", () => {
    const design: SalesOrderDesign = { ...newSalesOrderDesign(),
      pagePositions: { customerLabel: position, customerName: { ...position, x: 38 }, grandTotal: { ...position, y: 35 } },
      valueOnlyFields: ["customerName"], hiddenFields: ["grandTotalLabel"],
      textBoxes: [{ id: "text-1", text: "", position: { ...position, y: 55 } }],
      fieldStyles: { customerName: { ...style, edges: ["top", "right"] }, customerLabel: { color: "#223344" },
        grandTotal: { align: "center" }, "text-1": { background: "#FFFFFF", edges: ["bottom"] } } };
    const template = { ...standard, salesOrderDesign: design };
    expect(isSalesOrderDesign(design)).toBe(true);
    const expectedCss = printDocumentFieldStyleCss(design.fieldStyles);
    expect(expectedCss).toContain("border-top:2pt dashed #123456");
    expect(expectedCss).toContain("border-bottom:0");
    expect(expectedCss).toContain("align-content:end");
    expect(expectedCss).toContain("print-color-adjust:exact");
    for (const flags of [[false,true],[true,false],[false,false]] as const) {
      const html = buildCommercePrintHtml(record, template, ...flags);
      const doc = new DOMParser().parseFromString(html, "text/html");
      expect(doc.querySelector("style")?.textContent).toContain(expectedCss);
      expect(doc.querySelector('[data-field="customerName"]')?.getAttribute("data-print-field-style")).toBe("customerName");
      expect(doc.querySelector('[data-field="customerLabel"]')?.getAttribute("data-print-field-style")).toBe("customerLabel");
      expect(doc.querySelector('[data-text-box="text-1"]')?.getAttribute("data-print-field-style")).toBe("text-1");
      expect(doc.querySelectorAll('[data-print-field-style="customerName"]:not([data-print-flow-slot])')).toHaveLength(1);
      expect(doc.querySelector('[data-field="customerName"] p')?.textContent).toBe(flags[1] ? "[Müşteri adı]" : "Örnek Cari");
      expect(doc.querySelector('[data-field="grandTotal"] p')?.textContent).toBe(flags[1] ? "[Genel toplam tutarı]" : "1.080 TRY");
    }
    expect(buildCommercePrintHtml(record, standard)).not.toContain("data-print-field-style");
  });

  it("styles only the value of a legacy combined pair and rejects unsafe types or locked IDs", () => {
    const base = { ...newSalesOrderDesign(), pagePositions: { customerName: position } };
    const legacy = { ...base, fieldStyles: { customerName: { color: "#123456" } } };
    const html = buildCommercePrintHtml(record, { ...standard, salesOrderDesign: legacy });
    expect(html).toContain('<small>Müşteri</small><p data-print-field-style="customerName">Örnek Cari</p>');
    for (const fieldStyles of [
      { copyStatus: { background: "#FFFFFF" } }, { "text-2": { fontPt: 12 } }, { badField: { color: "#123456" } },
      { customerName: { color: "#123456\n" } }, { customerName: { color: "#123456;display:none" } },
      { customerName: { font: "Arial;url(x)" } }, { customerName: { align: "justify" } },
      { subtotalLabel: { edges: ["right", "right"] } }, { taxTotalLabel: { borderStyle: "double", borderPt: 20 } },
      { grandTotal: { caption: "untrusted", format: "number", source: "taxAmount" } },
    ]) expect(isSalesOrderDesign({ ...base, fieldStyles })).toBe(false);
  });
});
