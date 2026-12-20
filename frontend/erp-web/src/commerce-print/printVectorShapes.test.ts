import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { printShapeMarkup, samePrintShapes, type PrintShape } from "./printShapes";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

const position = { x: 20, y: 22, width: 42, height: 11 };
const ellipse: PrintShape = { id: "shape-1", kind: "ellipse", position, stroke: "#173955", strokePt: 1.5, fill: "#d5e4fc" };
const triangle: PrintShape = { ...ellipse, id: "shape-2", kind: "triangle", position: { ...position, y: 36 } };
const diamond: PrintShape = { ...ellipse, id: "shape-3", kind: "diamond", position: { ...position, y: 50 } };
const design = { ...newSalesOrderDesign(), shapes: [ellipse, triangle, diamond] };

it("renders three distinct fixed vector paths without changing the chosen stroke and bounds", () => {
  const order = preparePrintableDocument("sales-order", { code: "QA-VECTOR", lines: [] })!;
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
  for (const editor of [true, false]) {
    const doc = new DOMParser().parseFromString(buildCommercePrintHtml(order, template, false, editor), "text/html");
    expect(doc.querySelector('[data-print-shape-kind="ellipse"] ellipse')?.getAttribute("rx")).toBe("49");
    expect(doc.querySelector('[data-print-shape-kind="triangle"] polygon')?.getAttribute("points")).toBe("50,1 99,99 1,99");
    expect(doc.querySelector('[data-print-shape-kind="diamond"] polygon')?.getAttribute("points")).toBe("50,1 99,50 50,99 1,50");
    expect([...doc.querySelectorAll('[data-print-shape-kind] [vector-effect]')].map(item => item.getAttribute("fill"))).toEqual(Array(3).fill("#d5e4fc"));
    expect(doc.querySelector('[data-print-shape-kind="ellipse"]')?.getAttribute("style")).toContain("width:42%;height:11%");
    expect(doc.querySelector('[data-print-shape-kind="ellipse"] ellipse')?.getAttribute("style")).toBe("stroke-width:1.5pt");
  }
  expect(printShapeMarkup({ ...ellipse, kind: "rectangle" })).not.toContain("<svg");
  expect(printShapeMarkup({ ...ellipse, kind: "line", totalAnchor:"subtotal" })).toContain('class="nx-anchored-print-rule"');
});

it("preserves valid legacy types and rejects unsupported SVG or anchor options", () => {
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(samePrintShapes([ellipse], [{ ...ellipse }])).toBe(true);
  expect(samePrintShapes([ellipse], [triangle])).toBe(false);
  expect(isSalesOrderDesign({ ...design, shapes: [{ id: "shape-1", kind: "line", position }] })).toBe(true);
  expect(isSalesOrderDesign({ ...design, shapes: [{ ...ellipse, kind: "rectangle" }] })).toBe(true);
  for (const shape of [{ ...ellipse, kind: "svg", path: "M0 0" }, { ...ellipse, path: "invalid" },
    { ...ellipse, kind: "line" }, { ...ellipse, totalAnchor: "subtotal" }, { ...ellipse, stroke: "#x;display:none" }]) {
    expect(isSalesOrderDesign({ ...design, hideDefaultTotalRules: true, shapes: [shape] })).toBe(false);
  }
});
