import { describe, expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate, type PrintTemplate } from "./commercePrint";
import { defaultRowsLayout, type PrintRowsLayout } from "./printRowsLayout";
import { newSalesOrderDesign } from "./salesOrderDesign";

const data = {
  code: "SAT-0001", status: "Draft", customerName: "Nexora", orderDate: "2026-12-19", currencyCode: "TRY",
  lines: [
    { stockCode: "ST-01", stockName: "Parça & <script>1</script>", quantity: 2.5, unitCode: "ADET", unitPrice: 125.25, vatPercent: 20, lineTotal: 313.125 },
    { stockCode: "ST-02", stockName: "İkinci açıklama", quantity: 4, unitCode: "KOLİ", unitPrice: 250, vatPercent: 10, lineTotal: 1000 },
  ],
  subtotal: 1313.125, grandTotal: 1313.125,
};
const rows: PrintRowsLayout = {
  ...defaultRowsLayout, x: 3, width: 94,
  body: { font: "Arial", edges: ["bottom"], borderPt: 1 },
  headers: { item: { caption: "Stok kodu" } },
  cells: { price: { format: "currency" }, vatPercent: { format: "number" } },
  freeBand: { heightMm: 16, fields: {
    item: { x: 0, y: 1, width: 19, height: 7 },
    description: { x: 20, y: 8, width: 35, height: 8, style: { color: "#203040", align: "right", wrap: true, vertical: "bottom", edges: ["top"], borderColor: "#334455", borderPt: 2 } },
    price: { x: 56, y: 2, width: 22, height: 7 },
    vatPercent: { x: 79, y: 2, width: 20, height: 7 },
  } },
};
const template: PrintTemplate = { ...standardPrintTemplate("sales-order"), salesOrderDesign: {
  ...newSalesOrderDesign(), lineColumns: [...newSalesOrderDesign().lineColumns, "vatPercent"], rowsLayout: rows,
} };
const record = preparePrintableDocument("sales-order", data)!;
const documentOf = (html: string) => new DOMParser().parseFromString(html, "text/html");

describe("free sales order row print bands", () => {
  it("repeats only positioned fields using canonical values and escapes the description", () => {
    const html = buildCommercePrintHtml(record, template);
    const doc = documentOf(html);
    const bands = [...doc.querySelectorAll("tbody .nx-free-row-band")];
    expect(bands).toHaveLength(2);
    expect(bands.map(band => Array.from(band.children, field => field.textContent))).toEqual([
      ["ST-01", "Parça & <script>1</script>", "125,25 TRY", "20"],
      ["ST-02", "İkinci açıklama", "250 TRY", "10"],
    ]);
    expect(doc.querySelector(".nx-free-rows thead")?.textContent).toBe("Stok kodu");
    expect(doc.querySelectorAll("script")).toHaveLength(0);
    expect(doc.querySelector("section.totals")?.textContent?.match(/Genel toplam/g)).toHaveLength(1);
    expect(doc.querySelector(".flag")?.textContent).toContain("Resmî belge değildir");
  });

  it("marks only the first design band and uses the same coordinates and style in print", () => {
    const design = documentOf(buildCommercePrintHtml(record, template, true, true));
    const printed = documentOf(buildCommercePrintHtml(record, template));
    expect(printed.querySelectorAll("[data-editor-row-band], [data-editor-row-field]")).toHaveLength(0);
    expect(design.querySelectorAll("[data-editor-row-band]")).toHaveLength(1);
    expect(design.querySelectorAll("[data-editor-row-field]")).toHaveLength(4);
    const name = design.querySelector<HTMLElement>('[data-editor-row-field="description"]')!;
    const actual = printed.querySelector<HTMLElement>("tbody tr:first-child .nx-free-row-field:nth-child(2)")!;
    expect(name.getAttribute("style")).toBe(actual.getAttribute("style"));
    expect(name.style.left).toBe("20%");
    expect(name.style.top).toBe("8mm");
    expect(name.style.height).toBe("8mm");
    expect(name.style.justifyContent).toBe("flex-end");
    expect(name.style.borderTopWidth).toBe("2pt");
    expect(design.querySelectorAll("[data-editor-columns] .nx-free-row-field")).toHaveLength(1);
  });

  it("provides one designer-only placement surface for a document without lines", () => {
    const empty = { ...record, lines: [] };
    const design = documentOf(buildCommercePrintHtml(empty, template, true, true));
    const body = design.querySelector("[data-editor-row-band]")!;
    expect(body.querySelector('[data-editor-row-field="description"]')?.textContent).toBe("[Açıklama]");
    expect(design.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(documentOf(buildCommercePrintHtml(empty, template)).querySelectorAll("tbody tr")).toHaveLength(0);
    const noFields = { ...template, salesOrderDesign: { ...template.salesOrderDesign!, rowsLayout: { ...rows, freeBand: { heightMm: 16, fields: {} } } } };
    expect(documentOf(buildCommercePrintHtml(record, noFields)).querySelector("tbody")).toBeNull();
  });

  it("keeps a single non-repeating header when repeatHeader is turned off", () => {
    const noRepeat = { ...template, salesOrderDesign: { ...template.salesOrderDesign!, rowsLayout: { ...rows, repeatHeader: false } } };
    const doc = documentOf(buildCommercePrintHtml(record, noRepeat));
    expect(doc.querySelectorAll("thead")).toHaveLength(1);
    expect(doc.querySelector("thead")?.getAttribute("style")).toBe("display:table-row-group");
    expect(doc.querySelectorAll("tbody tr")).toHaveLength(2);
  });

  it("preserves the old grid when a free band is absent and never applies bands to another document kind", () => {
    const noBand = { ...template, salesOrderDesign: { ...template.salesOrderDesign!, rowsLayout: { ...rows } } };
    delete noBand.salesOrderDesign.rowsLayout.freeBand;
    const html = buildCommercePrintHtml(record, noBand, true, true);
    expect(html).not.toContain("nx-free-row");
    expect(html).toContain('class="nx-designed-rows" data-editor-table');
    expect(html).toContain('data-print-cell="item" data-print-part="body"');
    const invoice = preparePrintableDocument("sales-invoice", data)!;
    expect(buildCommercePrintHtml(invoice, template, true, true)).toBe(buildCommercePrintHtml(invoice, noBand, true, true));
  });

  it("draws exactly one stroke for equal neighboring borders", () => {
    const candidate = { ...template, salesOrderDesign: { ...template.salesOrderDesign!, rowsLayout: {
      ...rows, freeBand: { heightMm: 14, fields: {
        item: { x: 0, y: 0, width: 40, height: 8, style: { edges: ["right" as const], borderPt: 2 } },
        quantity: { x: 40, y: 0, width: 30, height: 8, style: { edges: ["left" as const], borderPt: 2 } },
      } },
    } } };
    const doc = documentOf(buildCommercePrintHtml(record, candidate, true, true));
    expect(doc.querySelector('[data-editor-row-field="item"]')?.getAttribute("style")).toContain("border-right:2pt");
    expect(doc.querySelector('[data-editor-row-field="quantity"]')?.getAttribute("style")).toContain("border-left:0");
  });

});
