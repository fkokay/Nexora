import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
import { normalizePrintFormulaThreshold, printComponentVisible, printFormulaVisibilityParts, prunePrintVisibility, samePrintVisibility } from "./printVisibility";

const position = { x: 8, y: 12, width: 40, height: 8 };
const design: SalesOrderDesign = {
  ...newSalesOrderDesign(),
  pagePositions: { project: position, documentNo: { ...position, y: 1 } },
  textBoxes: [{ id: "text-1", text: "Proje notu", position: { ...position, y: 25 } }],
  visibilityRules: { "text-1": "sourceQuote:present", project: "project:present" },
};

it("evaluates rules from the document while keeping fields selectable in design", () => {
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
  const record = preparePrintableDocument("sales-order", { code: "QA-45", lines: [], grandTotal: 0 })!;
  const blank = { ...record, project: "", sourceQuote: "  " };
  const filled = { ...record, project: "P-42", sourceQuote: "Q-45" };
  for (const html of [buildCommercePrintHtml(blank, template), buildCommercePrintHtml(blank, template, false, false, true)]) {
    expect(html).not.toContain('data-text-box="text-1"');
    expect(html).not.toContain('data-field="project"');
    expect(html).toContain('data-field="documentNo"');
    expect(html).toContain("QA-45");
  }
  const editor = buildCommercePrintHtml(blank, template, false, true);
  expect(editor).toContain('data-text-box="text-1"');
  expect(editor).toContain('data-field="project"');
  const printed = buildCommercePrintHtml(filled, template);
  expect(printed).toContain("Proje notu");
  expect(printed).toContain("P-42");
  expect(printComponentVisible({ ...blank, status: "Cancelled" }, "cancelled:present")).toBe(true);
  expect(printComponentVisible(blank, "lines:absent")).toBe(true);
  expect(printComponentVisible(filled, "sourceQuote:absent")).toBe(false);
});

it("rejects conditions on required or orphaned components and prunes deleted rules", () => {
  expect(isSalesOrderDesign(design)).toBe(true);
  for (const rules of [{}, { copyStatus: "sourceQuote:present" }, { documentNo: "sourceQuote:present" },
    { "text-2": "sourceQuote:present" }, { notes: "sourceQuote:present" }, { "text-1": "1 < 2" }]) {
    expect(isSalesOrderDesign({ ...design, visibilityRules: rules })).toBe(false);
  }
  const removed = prunePrintVisibility({ ...design, textBoxes: [], pagePositions: {} });
  expect(removed.visibilityRules).toBeUndefined();
  expect(samePrintVisibility(design.visibilityRules, { project: "project:present", "text-1": "sourceQuote:present" })).toBe(true);
  expect(samePrintVisibility(design.visibilityRules, { project: "project:absent", "text-1": "sourceQuote:present" })).toBe(false);
});

it("checks the same rounded calculation in design, preview, and print without changing required fields", () => {
  const amount = { id: "calc-1", name: "Tutar farkı", formula: { left: "subtotal", operation: "subtract", right: "taxTotal" } } as const;
  const percent = { id: "calc-2", name: "Oran", formula: { left: "taxTotal", operation: "percent", right: "subtotal" } } as const;
  const textBoxes = ["POZİTİF", "SIFIR", "NEGATİF", "SONUÇ YOK"].map((text, i) => ({
    id: "text-" + (i + 1), text, position: { ...position, y: 24 + i * 12 },
  }));
  const testDesign: SalesOrderDesign = { ...design, textBoxes, sharedFormulas: [amount, percent], visibilityRules: {
    "text-1": "calc-1:positive", "text-2": "calc-1:zero", "text-3": "calc-1:negative", "text-4": "calc-1:unavailable",
  } };
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: testDesign };
  const base = preparePrintableDocument("sales-order", { code: "QA-FORM-COND", currencyCode: "TRY", lines: [], subtotal: 100, taxTotal: 0 })!;
  const boxIds = (taxTotal: number | undefined, editor: boolean, print = false) => {
    const result = buildCommercePrintHtml({ ...base, formulaAmounts: { subtotal: 100, taxTotal } }, template, false, editor, print);
    expect(result).toContain('data-field="documentNo"');
    return [...result.matchAll(/data-text-box="(text-[1-4])"/g)].map(match => match[1]);
  };
  for (const print of [false, true]) {
    expect(boxIds(99.9999, false, print)).toEqual(["text-1"]);
    expect(boxIds(100, false, print)).toEqual(["text-2"]);
    expect(boxIds(100.0001, false, print)).toEqual(["text-3"]);
    expect(boxIds(undefined, false, print)).toEqual(["text-4"]);
  }
  expect(boxIds(undefined, true)).toEqual(["text-1", "text-2", "text-3", "text-4"]);
  const tiny = { ...base, formulaAmounts: { subtotal: 100000, taxTotal: -0.01 } };
  expect(printComponentVisible(tiny, "calc-2:zero", [percent])).toBe(true);
  expect(printComponentVisible(tiny, "calc-2:negative", [percent])).toBe(false);
  expect(printComponentVisible(tiny, "calc-2:available", [percent])).toBe(true);
  const divideByZero = { ...base, formulaAmounts: { subtotal: 0, taxTotal: 20 } };
  expect(printComponentVisible(divideByZero, "calc-2:zero", [percent])).toBe(false);
  expect(printComponentVisible(divideByZero, "calc-2:unavailable", [percent])).toBe(true);
  expect(printComponentVisible(tiny, "calc-1:unavailable", [percent])).toBe(false);
  expect(isSalesOrderDesign(testDesign)).toBe(true);
  expect(isSalesOrderDesign({ ...testDesign, sharedFormulas: [percent] })).toBe(false);
  expect(isSalesOrderDesign({ ...testDesign, visibilityRules: { project: "calc-1:positive" } })).toBe(false);
  expect(isSalesOrderDesign({ ...testDesign, visibilityRules: { "text-1": "calc-1:positive:extra" } })).toBe(false);
});

it("uses exact, canonical decimal thresholds for money and displayed percentage values", () => {
  const money = { id: "calc-1", name: "Para", formula: { left: "subtotal", operation: "add", right: "taxTotal" } } as const;
  const percent = { id: "calc-2", name: "Yüzde", formula: { left: "taxTotal", operation: "percent", right: "subtotal" } } as const;
  const base = preparePrintableDocument("sales-order", { code: "QA-THRESHOLD", currencyCode: "TRY", lines: [], subtotal: 150.15, taxTotal: 25.02 })!;
  expect(normalizePrintFormulaThreshold(" 000175,1700 ")).toBe("175.17");
  expect(normalizePrintFormulaThreshold("−0,0000")).toBe("0");
  expect(normalizePrintFormulaThreshold("-99999999999,9999")).toBe("-99999999999.9999");
  for (const invalid of ["1.234,56", "1e2", "+5", "0,00001", "100000000000", "1 000", "10,", "١٢", "NaN"]) {
    expect(normalizePrintFormulaThreshold(invalid)).toBeUndefined();
  }
  const visible = (rule: Parameters<typeof printComponentVisible>[1]) => printComponentVisible(base, rule, [money, percent]);
  expect(visible("calc-1:gt:175.1699")).toBe(true);
  expect(visible("calc-1:gte:175.17")).toBe(true);
  expect(visible("calc-1:eq:175.17")).toBe(true);
  expect(visible("calc-1:lte:175.17")).toBe(true);
  expect(visible("calc-1:lt:175.17")).toBe(false);
  expect(visible("calc-2:eq:16.66")).toBe(true);
  expect(visible("calc-2:lt:16.6601")).toBe(true);
  expect(printComponentVisible({ ...base, formulaAmounts: { subtotal: 0, taxTotal: 25.02 } }, "calc-2:lte:1", [percent])).toBe(false);
  const thresholdDesign: SalesOrderDesign = { ...design, sharedFormulas: [money], visibilityRules: { "text-1": "calc-1:lte:175.17" } };
  expect(isSalesOrderDesign(thresholdDesign)).toBe(true);
  const suppressed = { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...thresholdDesign, invisibleComponents: ["text-1"] } };
  const node = (editor: boolean) => new DOMParser().parseFromString(buildCommercePrintHtml(base, suppressed, false, editor), "text/html")
    .querySelector('[data-text-box="text-1"]');
  expect(node(false)?.hasAttribute("data-print-invisible")).toBe(true);
  expect(node(true)?.hasAttribute("data-print-invisible")).toBe(false);
  for (const invalid of ["calc-1:lt:0.0", "calc-1:lt:-0", "calc-1:lt:001", "calc-1:lt:1,1", "calc-1:lt:1\n", "calc-1:LT:1", "calc-1:lt:1:"]) {
    expect(printFormulaVisibilityParts(invalid)).toBeUndefined();
  }
});
