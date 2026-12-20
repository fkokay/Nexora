import { expect, it } from "vitest";
import { salesOrderPageFieldIds, clampPageRectangle, defaultPrintPaper, isSalesOrderDesign, newSalesOrderDesign, resizePrintRectangle } from "./salesOrderDesign";

it("moves just the selected edge of a component", () => {
  const rect = { x: 20, y: 25, width: 30, height: 20 };
  expect(resizePrintRectangle(rect, "left", 5, -12, clampPageRectangle)).toEqual({ ...rect, x: 25, width: 25 });
  expect(resizePrintRectangle(rect, "top", 12, -6, clampPageRectangle)).toEqual({ ...rect, y: 19, height: 26 });
  expect(resizePrintRectangle(rect, "right", 100, 12, clampPageRectangle)).toEqual({ ...rect, width: 80 });
  expect(resizePrintRectangle(rect, "bottom", 12, 100, clampPageRectangle)).toEqual({ ...rect, height: 75 });
  expect(resizePrintRectangle(rect, "top-left", -5, -6, clampPageRectangle)).toEqual({ x: 15, y: 19, width: 35, height: 26 });
  expect(resizePrintRectangle(rect, "top-right", 5, -6, clampPageRectangle)).toEqual({ x: 20, y: 19, width: 35, height: 26 });
  expect(resizePrintRectangle(rect, "bottom-left", -5, 6, clampPageRectangle)).toEqual({ x: 15, y: 25, width: 35, height: 26 });
  const limit = resizePrintRectangle(rect, "left", 60, 0, clampPageRectangle);
  expect(limit.width).toBe(6);
  expect(limit.x + limit.width).toBe(rect.x + rect.width);
});

it("keeps compact totals at their edited width and permits a smaller single-line height", () => {
  const rect = { x: 55, y: 50, width: 30, height: 8 };
  const subtotal = resizePrintRectangle(rect, "bottom", 0, -8, value => clampPageRectangle(value, defaultPrintPaper, "subtotal"));
  expect(subtotal).toEqual({ ...rect, height: 1 });
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), pagePositions: { subtotal } })).toBe(true);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), pagePositions: { subtotal: { ...subtotal, height: 0 } } })).toBe(false);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), pagePositions: { documentTitle: subtotal } })).toBe(true);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), pagePositions: { copyStatus: subtotal } })).toBe(false);
});

it("keeps the opposite edge fixed when a component imposes a larger minimum", () => {
  const rect = { x: 10, y: 10, width: 40, height: 20 };
  const clamp = (value: typeof rect) => clampPageRectangle({ ...value, width: Math.max(24, value.width) });
  const next = resizePrintRectangle(rect, "left", 30, 0, clamp);
  expect(next).toEqual({ ...rect, x: 26, width: 24 });
});

it("allows the same 1% minimum for all built-in labels but not the mandatory notice", () => {
  for (const field of salesOrderPageFieldIds) {
    const compact = { x: 99, y: 99, width: 1, height: 1 };
    const design = { ...newSalesOrderDesign(), pagePositions: { [field]: compact } };
    expect(isSalesOrderDesign(design), field).toBe(field !== "copyStatus");
  }
});
