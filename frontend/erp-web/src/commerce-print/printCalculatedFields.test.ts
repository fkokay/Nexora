import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
import { isPrintFormula, printFormulaValue, printCalculatedValue, sameSharedPrintFormulas } from "./printCalculatedFields";
import { copyPrintTextBox, insertPrintTextCopy } from "./printTextReuse";

it("uses canonical gross values and does not sum missing amounts or mixed unit quantities", () => {
  const order = preparePrintableDocument("sales-order", { code: "QA1", currencyCode: "TRY", lines: [
    { stockCode: "A", unitCode: "KOLI", lineTotal: 0.1 },
    { stockCode: "A", unitCode: "EA", lineTotal: 0.2 },
    { stockCode: "B", unitCode: "EA", grossTotal: -0.0499 },
  ] })!;
  expect(printCalculatedValue(order, "lineCount")).toBe("3");
  expect(printCalculatedValue(order, "uniqueStockCount")).toBe("2");
  expect(printCalculatedValue(order, "grossLineSum")).toBe("0,2501 TRY");
  expect(printCalculatedValue({ ...order, currency: "" }, "grossLineSum")).toBe("—");
  expect(printCalculatedValue({ ...order, lines: [...order.lines, { ...order.lines[0]!, groupAmount: undefined, total: "99" }] }, "grossLineSum")).toBe("—");
});

it("compares a free document average to separate group averages without changing document totals", () => {
  const record = preparePrintableDocument("sales-order", { code: "QA-SCOPE", currencyCode: "TRY", grandTotal: 2390.25,
    lines: [{ stockCode: "A", unitCode: "EA", lineTotal: 2250.5 }, { stockCode: "A", unitCode: "EA", lineTotal: 49.75 },
      { stockCode: "B", unitCode: "EA", lineTotal: 0 }, { stockCode: "C", unitCode: "BOX", lineTotal: 90 }],
  })!;
  const box = { id: "text-1", text: "", calculation: "grossLineAverage" as const, position: { x: 4, y: 4, width: 45, height: 6 } };
  const design: SalesOrderDesign = { ...newSalesOrderDesign(), textBoxes: [box], rowGrouping: "unit", startGroupsOnNewPage: true,
    groupSummary: { field: "gross", operation: "average" } };
  expect(isSalesOrderDesign(design)).toBe(true);
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
  const render = (editor: boolean) => new DOMParser().parseFromString(buildCommercePrintHtml(record, template, false, editor), "text/html");
  const preview = render(false);
  expect(preview.querySelector("[data-text-box]")?.textContent).toBe("597,5625 TRY");
  expect([...preview.querySelectorAll("[data-print-summary] strong")].map(box => box.textContent)).toEqual(["766,75 TRY", "90 TRY"]);
  expect(preview.querySelector(".totals")?.textContent).toContain("2.390,25");
  expect(render(true).querySelector("[data-text-box]")?.textContent).toBe("[Belge ortalaması (KDV dahil)]");
  expect(printCalculatedValue({ ...record, lines: [] }, "grossLineAverage")).toBe("—");
  expect(printCalculatedValue({ ...record, hasPrices: false }, "grossLineAverage")).toBe("—");
  expect(copyPrintTextBox(design, box.id)?.calculation).toBe("grossLineAverage");
});

it("round trips copied bindings and prints current document values while naming fields in the editor", () => {
  const box = { id: "text-1", text: "Sabit etiket", calculation: "lineCount" as const, position: { x: 4, y: 4, width: 20, height: 6 } };
  const design: SalesOrderDesign = { ...newSalesOrderDesign(), textBoxes: [box] };
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(isSalesOrderDesign({ ...design, textBoxes: [{ ...box, calculation: "unknown" }] })).toBe(false);
  expect(isSalesOrderDesign({ ...design, textBoxes: [{ ...box, calculation: null }] })).toBe(false);
  const duplicated = insertPrintTextCopy(design, copyPrintTextBox(design, box.id)!)!.design;
  expect(duplicated.textBoxes?.map(item => item.calculation)).toEqual(["lineCount", "lineCount"]);
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: duplicated };
  const render = (count: number, editor: boolean) => {
    const record = preparePrintableDocument("sales-order", { code: "QA2", lines: Array.from({ length: count }, () => ({ stockCode: "X" })) })!;
    const html = buildCommercePrintHtml(record, template, false, editor);
    const doc = new DOMParser().parseFromString(html, "text/html");
    return [...doc.querySelectorAll("[data-text-box]")].map(box => box.textContent);
  };
  expect(render(1, true)).toEqual(["[Satır sayısı]", "[Satır sayısı]"]);
  expect(render(1, false)).toEqual(["1", "1"]);
  expect(render(2, false)).toEqual(["2", "2"]);
});


it("evaluates only whitelisted document arithmetic at four-decimal precision", () => {
  const doc = preparePrintableDocument("sales-order", { code: "QA", currencyCode: "TRY", lines: [],
    subtotal: 0.1, taxTotal: 0.2, discountTotal: 0, grandTotal: 0.3001 })!;
  expect(printFormulaValue(doc, { left: "subtotal", operation: "add", right: "taxTotal" })).toBe("0,3 TRY");
  expect(printFormulaValue(doc, { left: "subtotal", operation: "subtract", right: "grandTotal" })).toBe("-0,2001 TRY");
  expect(printFormulaValue(doc, { left: "subtotal", operation: "percent", right: "grandTotal" })).toBe("%33,32");
  expect(printFormulaValue(doc, { left: "subtotal", operation: "percent", right: "discountTotal" })).toBe("—");
  expect(printFormulaValue({ ...doc, formulaAmounts: {} }, { left: "subtotal", operation: "add", right: "taxTotal" })).toBe("—");
  expect(isPrintFormula({ left: "subtotal", operation: "add", right: "taxTotal", script: true })).toBe(false);
  expect(isPrintFormula({ left: "currency", operation: "add", right: "taxTotal" })).toBe(false);
});

it("uses the name only in design and prints the computed amount, not a script or a replacement for the original total", () => {
  const doc = preparePrintableDocument("sales-order", { code: "QA", currencyCode: "TRY", lines: [],
    subtotal: 200, taxTotal: 40, grandTotal: 240 })!;
  const base = newSalesOrderDesign();
  const formula = { left: "taxTotal", operation: "percent", right: "subtotal" } as const;
  const box = { id: "text-1", text: "Özel KDV <Oranı>", formula, position: { x: 10, y: 40, width: 25, height: 5 } };
  const design = { ...base, textBoxes: [box] };
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(isSalesOrderDesign({ ...base, textBoxes: [{ ...box, calculation: "lineCount" }] })).toBe(false);
  expect(isSalesOrderDesign({ ...base, textBoxes: [{ ...box, binding: "documentNo" }] })).toBe(false);
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
  const parse = (editing: boolean) => new DOMParser().parseFromString(buildCommercePrintHtml(doc, template, false, editing), "text/html");
  expect(parse(true).querySelector('[data-text-box="text-1"]')?.textContent).toBe("[Özel KDV <Oranı>]");
  expect(parse(false).querySelector('[data-text-box="text-1"]')?.textContent).toBe("%20");
  expect(parse(false).querySelector(".totals")?.textContent).toContain("Genel toplam240 TRY");
});

it("shares a single definition across distinct labels, preserves inline formulas, and re-evaluates for new data", () => {
  const field = { id: "calc-1", name: "KDV oranı", formula: { left: "taxTotal", operation: "percent", right: "subtotal" } } as const;
  const position = { x: 10, y: 40, width: 25, height: 5 };
  const design: SalesOrderDesign = { ...newSalesOrderDesign(), sharedFormulas: [field], textBoxes: [
    { id: "text-1", text: "", formulaId: field.id, position },
    { id: "text-2", text: "", formulaId: field.id, position: { ...position, x: 38 } },
    { id: "text-3", text: "Eski sabit hesap", formula: field.formula, position: { ...position, y: 52 } },
  ] };
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
  const read = (tax: number, pageEditor: boolean) => {
    const order = preparePrintableDocument("sales-order", { code: "QA-SHARED", currencyCode: "TRY", subtotal: 200, taxTotal: tax, lines: [] })!;
    return [...new DOMParser().parseFromString(buildCommercePrintHtml(order, template, false, pageEditor), "text/html")
      .querySelectorAll("[data-text-box]")].map(box => box.textContent);
  };
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(read(40, true)).toEqual(["[KDV oranı]", "[KDV oranı]", "[Eski sabit hesap]"]);
  expect(read(40, false)).toEqual(["%20", "%20", "%20"]);
  design.sharedFormulas = [{ ...field, name: "Tutar farkı", formula: { left: "subtotal", operation: "subtract", right: "taxTotal" } }];
  expect(read(25.06, true)).toEqual(["[Tutar farkı]", "[Tutar farkı]", "[Eski sabit hesap]"]);
  expect(read(25.06, false)).toEqual(["174,94 TRY", "174,94 TRY", "%12,53"]);
  expect(sameSharedPrintFormulas([field], design.sharedFormulas)).toBe(false);
  expect(sameSharedPrintFormulas(design.sharedFormulas, JSON.parse(JSON.stringify(design.sharedFormulas)))).toBe(true);
  const copy = copyPrintTextBox(design, "text-1")!;
  expect(insertPrintTextCopy(design, copy)?.design.textBoxes?.at(-1)?.formulaId).toBe("calc-1");
  const elsewhere = insertPrintTextCopy(newSalesOrderDesign(), copy)?.design;
  expect(elsewhere?.textBoxes?.at(-1)?.formula).toEqual(design.sharedFormulas[0]?.formula);
  expect(isSalesOrderDesign(elsewhere)).toBe(true);
  expect(isSalesOrderDesign({ ...design, sharedFormulas: [] })).toBe(false);
  expect(isSalesOrderDesign({ ...design, sharedFormulas: [field, { ...field, id: "calc-2", name: "kdv oranı" }] })).toBe(false);
  expect(isSalesOrderDesign({ ...design, textBoxes: [{ ...design.textBoxes![0], binding: "documentNo" }] })).toBe(false);
});
