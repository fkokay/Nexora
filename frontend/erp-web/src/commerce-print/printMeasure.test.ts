import { expect, it } from "vitest";
import { printMeasureDisplay, printMeasurePercent } from "./printMeasure";
import { clampPageRectangle, isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

it("converts physical dimensions without depending on the viewport or zoom", () => {
  expect(printMeasureDisplay(25, 120, "mm")).toBe(30);
  expect(printMeasurePercent(96, 120, "px")).toBeCloseTo(21.1667, 4);
  const width = printMeasurePercent(125, 186, "px");
  expect(printMeasureDisplay(width, 186, "px")).toBe(125);
  expect(printMeasureDisplay(width, 186, "mm")).toBe(33.07);
  const box = clampPageRectangle({ x: 14.0312, y: 5, width, height: 2 }, undefined, "documentDate");
  expect(box).toEqual({ x: 14.0312, y: 5, width, height: 2 });
  const design = { ...newSalesOrderDesign(), pagePositions: { documentDate: box } };
  expect(isSalesOrderDesign({ ...design, measureUnit: "px" })).toBe(true);
  expect(isSalesOrderDesign({ ...design, measureUnit: "pt" })).toBe(false);
  expect(isSalesOrderDesign({ ...design, pagePositions: { documentDate: { ...box, x: 98 } } })).toBe(false);
});
