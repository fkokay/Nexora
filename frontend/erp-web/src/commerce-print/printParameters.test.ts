import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { hasSubtitleParameter, invalidPrintThresholdInput, printThresholdParameters, withPrintParameters } from "./printParameters";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";

it("applies only an enabled sales-order parameter and leaves template defaults intact", () => {
  const legacy = standardPrintTemplate("sales-order");
  const design: SalesOrderDesign = { ...newSalesOrderDesign(), allowSubtitleParameter: true };
  const template = { ...legacy, subtitle: "Varsayılan", salesOrderDesign: design };
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(isSalesOrderDesign({ ...design, allowSubtitleParameter: false })).toBe(false);
  expect(hasSubtitleParameter(legacy)).toBe(false);
  expect(withPrintParameters(legacy, "sales-order", { subtitle: "X" })).toBe(legacy);
  expect(withPrintParameters(template, "sales-invoice", { subtitle: "X" })).toBe(template);
  expect(withPrintParameters(template, "sales-order", { subtitle: "" }).subtitle).toBe("");
  expect(withPrintParameters(template, "sales-order", { subtitle: " Yazdır " }).subtitle).toBe("Yazdır");
  expect(withPrintParameters(template, "sales-order", { subtitle: "Y\nZ" })).toBe(template);
  expect(withPrintParameters(template, "sales-order", { subtitle: "X".repeat(181) })).toBe(template);
  expect(withPrintParameters(template, "sales-order").subtitle).toBe("Varsayılan");
  expect(template.subtitle).toBe("Varsayılan");
  const hidden: typeof template = { ...template, salesOrderDesign: { ...design, hiddenFields: ["subtitle"] } };
  expect(hasSubtitleParameter(hidden)).toBe(false);
  expect(withPrintParameters(hidden, "sales-order", { subtitle: "X" })).toBe(hidden);
});

it("prints parameter values as literal text and does not change rows or totals", () => {
  const record = preparePrintableDocument("sales-order", { code: "QA1", currencyCode: "TRY", grandTotal: 60,
    lines: [{ stockCode: "ITEM-1", lineTotal: 60 }],
  })!;
  const base = standardPrintTemplate("sales-order");
  const draw = (positioned: boolean, subtitle: string) => {
    const template = { ...base, salesOrderDesign: {
      ...newSalesOrderDesign(), allowSubtitleParameter: true as const,
      ...(positioned && { pagePositions: { subtitle: { x: 5, y: 50, width: 40, height: 8 } } }),
    } };
    return new DOMParser().parseFromString(buildCommercePrintHtml(record, withPrintParameters(template, "sales-order", { subtitle })), "text/html");
  };
  for (const positioned of [false, true]) {
    const visible = draw(positioned, "<QA-SUBTITLE>"), hidden = draw(positioned, "");
    expect(visible.body.textContent).toContain("<QA-SUBTITLE>");
    expect(visible.querySelector("qa-subtitle")).toBeNull();
    expect(hidden.querySelector('[data-field="subtitle"]')).toBeNull();
    expect(hidden.querySelector("table")?.outerHTML).toBe(visible.querySelector("table")?.outerHTML);
    expect(hidden.querySelector(".totals")?.outerHTML).toBe(visible.querySelector(".totals")?.outerHTML);
  }
});

it("changes a grouped numeric threshold only on the rendered template and preserves all saved defaults", () => {
  const shared = { id: "calc-1", name: "Tutar", formula: { left: "subtotal", operation: "subtract", right: "taxTotal" } } as const;
  const design: SalesOrderDesign = { ...newSalesOrderDesign(), allowSubtitleParameter: true, sharedFormulas: [shared],
    textBoxes: ["ÜST", "ALT", "FARKLI"].map((text, i) => ({ id: "text-" + (i + 1), text, position: { x: 6, y: 15 + i * 8, width: 24, height: 5 } })),
    visibilityRules: { "text-1": "calc-1:gt:150.15", "text-2": "calc-1:lte:150.15", "text-3": "calc-1:eq:170" } };
  const template = { ...standardPrintTemplate("sales-order"), subtitle: "Varsayılan", salesOrderDesign: design };
  const fields = printThresholdParameters(template);
  expect(fields.map(({ key, labelCount }) => [key, labelCount])).toEqual([["calc-1:150.15", 2], ["calc-1:170", 1]]);
  const overrides = { "calc-1:150.15": "200,0100", "calc-9:170": "1", "calc-1:170": "170" };
  const applied = withPrintParameters(template, "sales-order", { subtitle: "Bir defalık", thresholdInputs: overrides });
  expect(applied.subtitle).toBe("Bir defalık");
  expect(applied.salesOrderDesign?.visibilityRules).toEqual({ "text-1": "calc-1:gt:200.01", "text-2": "calc-1:lte:200.01", "text-3": "calc-1:eq:170" });
  expect(template.salesOrderDesign.visibilityRules?.["text-1"]).toBe("calc-1:gt:150.15");
  expect(applied.salesOrderDesign?.sharedFormulas).toBe(design.sharedFormulas);
  expect(withPrintParameters(template, "sales-invoice", { thresholdInputs: overrides })).toBe(template);
  expect(invalidPrintThresholdInput(fields, { ...overrides, "calc-1:170": "1.700,00" })).toBe(true);
  expect(withPrintParameters(template, "sales-order", { thresholdInputs: { ...overrides, "calc-1:170": "1.700,00" } })).toBe(template);
  expect(withPrintParameters(template, "sales-order", { thresholdInputs: { "calc-1:150.15": "" } })).toBe(template);
  expect(printThresholdParameters({ ...template, salesOrderDesign: { ...design, invisibleComponents: ["text-1", "text-2"] } }).map(field => field.key)).toEqual(["calc-1:170"]);
  const record = preparePrintableDocument("sales-order", { code: "QA-PARAM", currencyCode: "TRY", subtotal: 225, taxTotal: 45, grandTotal: 270, lines: [] })!;
  const draw = (value: typeof template | typeof applied) => new DOMParser().parseFromString(buildCommercePrintHtml(record, value), "text/html");
  const defaults = draw(template), output = draw(applied);
  expect(defaults.querySelector("[data-text-box]")?.textContent).toBe("ÜST");
  expect(output.querySelector("[data-text-box]")?.textContent).toBe("ALT");
  expect(output.querySelector(".totals")?.outerHTML).toBe(defaults.querySelector(".totals")?.outerHTML);
});
