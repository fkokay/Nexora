import { alignPrintRectangles, distributePrintRectangles, isPrintPaper as validPaper, printAreaMm } from "./salesOrderDesign";
import { describe, expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { clampPrintRectangle, isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";

const data = {
  code: "SIP-37", orderDate: "2026-12-18", customerName: "Örnek Alıcı", currencyCode: "TRY",
  subtotal: 300, discountTotal: 30, taxTotal: 54, grandTotal: 324,
  lines: [{ stockCode: "M-01", stockName: "Parça", quantity: 3, unitCode: "ADET", unitPrice: 100, vatPercent: 20, lineTotal: 324 }],
};

describe("free sales order print design", () => {
  it("renders exact saved geometry, size, total and detail fields for the same print artifact", () => {
    const config: SalesOrderDesign = {
      ...newSalesOrderDesign(),
      paper: { widthMm: 230, heightMm: 160 }, companyTitle: "Örnek & <Firma>",
      headerFields: ["companyName", "documentNo"], footerFields: ["grandTotal"],
      lineColumns: ["item", "vatPercent", "quantity", "price", "total"],
      positions: {
        companyName: { x: 2, y: 8, width: 50, height: 18 },
        documentNo: { x: 64, y: 38, width: 35, height: 28 },
        grandTotal: { x: 65, y: 77, width: 30, height: 20 },
      },
    };
    expect(isSalesOrderDesign(config)).toBe(true);
    const printable = preparePrintableDocument("sales-order", data)!;
    const html = buildCommercePrintHtml(printable, { ...standardPrintTemplate("sales-order"), salesOrderDesign: config });
    const rendered = new DOMParser().parseFromString(html, "text/html");
    expect(rendered.querySelector("style")?.textContent).toContain("@page{size:230mm 160mm;");
    expect(rendered.querySelector('[data-field="documentNo"]')?.getAttribute("style")).toBe("left:64%;top:38%;width:35%;height:28%");
    expect(rendered.querySelector('[data-field="companyName"] p')?.textContent).toBe("Örnek & <Firma>");
    expect(rendered.querySelector("header")?.textContent).not.toContain("Örnek & <Firma>");
    expect(rendered.querySelector("header")?.textContent).not.toContain("SIP-37");
    expect(rendered.querySelector("body")?.textContent?.match(/SIP-37/g)).toHaveLength(1);
    expect(rendered.querySelector('[data-field="grandTotal"] p')?.textContent).toBe("324 TRY");
    expect(rendered.querySelector(".totals")?.textContent).not.toContain("Genel toplam");
    expect([...rendered.querySelectorAll("th")].map(el => el.textContent)).toEqual(["#", "Stok / Hizmet", "KDV (%)", "Miktar / Birim", "Birim fiyat", "Tutar"]);
    expect(rendered.querySelector("tbody tr")?.children[2].textContent).toBe("%20");
  });

  it("uses the entire printable page for free fields without changing the table or duplicating moved values", () => {
    const printable = preparePrintableDocument("sales-order", data)!;
    const template = standardPrintTemplate("sales-order");
    const design = { ...newSalesOrderDesign(), paper: { widthMm: 230, heightMm: 160 }, pagePositions: {
      documentNo: { x: 1, y: 47, width: 30, height: 10 },
      grandTotal: { x: 65, y: 94, width: 35, height: 6 },
    }};
    expect(isSalesOrderDesign(design)).toBe(true);
    expect(isSalesOrderDesign({ ...design, pagePositions: { grandTotal: { x: 65, y: 97, width: 35, height: 3 } } })).toBe(false);
    expect(isSalesOrderDesign({ ...design, headerFields: ["documentNo"] })).toBe(false);
    expect(isSalesOrderDesign({ ...design, pagePositions: { unknown: design.pagePositions.documentNo } })).toBe(false);
    const rendered = new DOMParser().parseFromString(buildCommercePrintHtml(printable, { ...template, salesOrderDesign: design }), "text/html");
    expect(rendered.querySelector("style")?.textContent).toContain("width:206mm;height:136mm");
    expect(rendered.querySelector("header")?.textContent).not.toContain("SIP-37");
    expect(rendered.querySelectorAll(".free-print-page [data-field]")).toHaveLength(2);
    expect(rendered.querySelector('[data-field="grandTotal"]')?.getAttribute("style")).toBe("left:65%;top:94%;width:35%;height:6%");
    expect(rendered.querySelector('[data-field="grandTotal"] p')?.textContent).toBe("324 TRY");
    expect(rendered.querySelector(".totals")?.textContent).not.toContain("Genel toplam");
    expect(rendered.querySelector("tbody")?.textContent).toContain("M-01");
  });

  it("marks the original canvas fields and keeps draft warnings at their mandatory default location", () => {
    const order = preparePrintableDocument("sales-order", { ...data, status: "Open" })!;
    const template = standardPrintTemplate("sales-order");
    const read = (html: string) => new DOMParser().parseFromString(html, "text/html");
    const backdrop = read(buildCommercePrintHtml(order, template, false, true));
    expect(backdrop.querySelector('[data-editor-field="documentTitle"]')?.textContent).toBe("Satış siparişi");
    expect(backdrop.querySelector('[data-editor-field="copyStatus"]')?.textContent).toBe("Bilgi amaçlı nüsha");
    expect(backdrop.querySelector('[data-editor-field="grandTotal"]')?.textContent).toContain("324 TRY");
    expect(backdrop.querySelector("thead[data-editor-columns]")).not.toBeNull();
    expect(read(buildCommercePrintHtml(order, template)).querySelector("[data-editor-field]")).toBeNull();
    const design = { ...newSalesOrderDesign(), pagePositions: {
      documentTitle: { x: 10, y: 12, width: 40, height: 6 },
      copyStatus: { x: 30, y: 45, width: 48, height: 6 },
    }};
    expect(isSalesOrderDesign(design)).toBe(true);
    expect(isSalesOrderDesign({ ...design, headerFields: ["documentTitle"] })).toBe(false);
    const configured = { ...template, salesOrderDesign: design };
    const printed = read(buildCommercePrintHtml(order, configured));
    expect(printed.querySelector("main h1")).toBeNull();
    expect(printed.querySelector("main .flag")).toBeNull();
    expect(printed.querySelector('main [data-field="documentTitle"]')?.textContent).toBe("Satış siparişi");
    expect(printed.querySelector('main [data-field="copyStatus"]')?.textContent).toBe("Bilgi amaçlı nüsha");
    const draft = read(buildCommercePrintHtml({ ...order, status: "Draft" }, configured, false, true));
    expect(draft.querySelector("main .flag")?.textContent).toContain("TASLAK");
    expect(draft.querySelector('main [data-field="copyStatus"], main [data-editor-field="copyStatus"]')).toBeNull();
  });

  it("constrains rectangular placements, papers and selected columns", () => {
    const design = newSalesOrderDesign();
    expect(clampPrintRectangle({x: 110, y: -1, width: 40, height: 3})).toEqual({x: 60, y: 0, width: 40, height: 10});
    expect(isSalesOrderDesign({ ...design, positions: { project: { x: 1, y: 2, width: 20, height: 10 } } })).toBe(false);
    expect(isSalesOrderDesign({ ...design, paper: { widthMm: 595, heightMm: 100 } })).toBe(false);
    expect(isSalesOrderDesign({ ...design, paper: { widthMm: 100, heightMm: 594 } })).toBe(true);
    expect(isSalesOrderDesign({ ...design, lineColumns: ["item", "unit", "price", "total"] })).toBe(false);
    expect(isSalesOrderDesign({ ...design, lineColumns: [...design.lineColumns, "taxAmount", "taxAmount"] })).toBe(false);
  });
});


it("validates four asymmetric margins and keeps a printable area", () => {
  const paper = { widthMm: 210, heightMm: 297, margins: { topMm: 17, rightMm: 8, bottomMm: 21, leftMm: 0 } };
  expect(validPaper(paper)).toBe(true);
  expect(printAreaMm(paper)).toEqual({ topMm: 17, leftMm: 0, widthMm: 202, heightMm: 259 });
  expect(validPaper({ ...paper, widthMm: 100, margins: { ...paper.margins, leftMm: 43 } })).toBe(false);
  expect(validPaper({ ...paper, margins: { ...paper.margins, topMm: 4.5 } })).toBe(false);
  expect(validPaper({ ...paper, margins: { ...paper.margins, leftMm: -1 } })).toBe(false);
  expect(validPaper({ ...paper, margins: { topMm: 17 } })).toBe(false);
  expect(printAreaMm()).toEqual({ topMm: 12, leftMm: 12, widthMm: 186, heightMm: 273 });
});

it("aligns selected rectangles without resizing them or moving the other axis", () => {
  const first = { x: 11, y: 7, width: 25, height: 9 };
  const second = { x: 65, y: 43, width: 30, height: 6 };
  expect(alignPrintRectangles([first, second], "left")).toEqual([first, { ...second, x: 11 }]);
  expect(alignPrintRectangles([first, second], "right")).toEqual([{ ...first, x: 70 }, second]);
  expect(alignPrintRectangles([first, second], "hcenter").map(box => box.x)).toEqual([41, 38]);
  expect(alignPrintRectangles([first, second], "top")).toEqual([first, { ...second, y: 7 }]);
  expect(alignPrintRectangles([first, second], "bottom")).toEqual([{ ...first, y: 40 }, second]);
  expect(alignPrintRectangles([first, second], "vcenter").map(box => box.y)).toEqual([24, 25]);
});

describe("equal spacing in print layout", () => {
  const a = { x: 5, y: 7, width: 10, height: 6 };
  const b = { x: 17, y: 20, width: 14, height: 8 };
  const c = { x: 43, y: 45, width: 12, height: 5 };
  const d = { x: 76, y: 76, width: 16, height: 10 };
  it("preserves both endpoints, sizes, input order and the orthogonal axis", () => {
    expect(distributePrintRectangles([d, b, a, c], "horizontal"))
      .toEqual([d, { ...b, x: 27 }, a, { ...c, x: 52 }]);
    expect(distributePrintRectangles([c, a, d, b], "vertical"))
      .toEqual([{ ...c, y: 54 }, a, d, { ...b, y: 30 }]);
  });
  it("does not overlap areas when the selected span is too small", () => {
    expect(distributePrintRectangles([a, b], "horizontal")).toBeNull();
    expect(distributePrintRectangles([a, { ...b, x: 8 }, { ...c, x: 13 }], "horizontal")).toBeNull();
  });
  it("balances rounding across unequal widths within one percentage point", () => {
    const input = [a, b, c, { ...d, x: 77 }];
    const placed = distributePrintRectangles(input, "horizontal")!;
    const gaps = placed.slice(1).map((item, index) => item.x - placed[index].x - placed[index].width);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
  });
});

it("selects the default currency caption and amount independently and never duplicates the moved caption", () => {
  const record = preparePrintableDocument("sales-order", data)!;
  const template = standardPrintTemplate("sales-order");
  const standard = buildCommercePrintHtml(record, template, false, true);
  expect(standard).toContain('<small data-editor-field="currencyLabel">Para birimi</small><p data-editor-field="currency">TRY</p>');
  const label = { x: 8, y: 26, width: 20, height: 5 };
  const value = { x: 65, y: 30, width: 15, height: 5 };
  const change = { ...newSalesOrderDesign(), pagePositions: { currencyLabel: label, currency: value }, valueOnlyFields: ["currency"] as const };
  const salesOrderDesign: SalesOrderDesign = { ...change, valueOnlyFields: [...change.valueOnlyFields] };
  expect(isSalesOrderDesign(salesOrderDesign)).toBe(true);
  const placed = buildCommercePrintHtml(record, { ...template, salesOrderDesign });
  expect(placed).toContain('data-field="currencyLabel" style="left:8%;top:26%;width:20%;height:5%"><p>Para birimi</p>');
  expect(placed).toContain('data-field="currency" style="left:65%;top:30%;width:15%;height:5%"><p>TRY</p>');
  expect(placed.match(/Para birimi/g)).toHaveLength(1);
  const hidden: SalesOrderDesign = { ...salesOrderDesign, pagePositions: { currency: value }, hiddenFields: ["currencyLabel"] };
  expect(isSalesOrderDesign(hidden)).toBe(true);
  expect(buildCommercePrintHtml(record, { ...template, salesOrderDesign: hidden })).not.toContain("Para birimi");
});
