import { describe, expect, it } from "vitest";
import { clampFreeRowField, defaultRowsLayout, newFreeRowBand, validRowsLayout } from "./printRowsLayout";
import { newSalesOrderDesign, isSalesOrderDesign, salesOrderColumnIds } from "./salesOrderDesign";
describe("free row band model", () => {
  it("starts opt-in and seeds compatible geometry from existing columns without changing legacy layout", () => {
    const old = { ...defaultRowsLayout, weights: { item: 70, quantity: 10, price: 10, total: 10 } };
    expect(validRowsLayout(old, salesOrderColumnIds)).toBe(true);
    expect(old).not.toHaveProperty("freeBand");
    const band = newFreeRowBand(salesOrderColumnIds, old);
    expect(band.fields.item).toEqual({ x: 0, y: 0, width: 70, height: 14 });
    expect(band.fields.total).toEqual({ x: 90, y: 0, width: 10, height: 14 });
    expect(validRowsLayout({ ...old, freeBand: band }, salesOrderColumnIds)).toBe(true);
  });
  it("accepts description only as a band field and preserves old behavior when opt-in is absent", () => {
    const design = newSalesOrderDesign();
    const band = newFreeRowBand(design.lineColumns, defaultRowsLayout);
    const freeBand = { ...band, returnToStandard: true, fields: { ...band.fields, description: { x: 12, y: 0, width: 20, height: 3 } } };
    expect(isSalesOrderDesign({ ...design, rowsLayout: { ...defaultRowsLayout, freeBand } })).toBe(true);
    expect(isSalesOrderDesign({ ...design, lineColumns: [...design.lineColumns, "description"] })).toBe(false);
    expect(isSalesOrderDesign(design)).toBe(true);
  });
  it.each([{ x: 99, width: 2 }, { y: 13, height: 2 }, { width: 0 }, { height: 1.5 }, { style: { color: "red" } }, { style: { caption: "not a style" } }, { geometry: {} }])
    ("rejects out-of-bounds/free CSS/unknown keys: %j", invalid => {
      const freeBand = newFreeRowBand(salesOrderColumnIds, defaultRowsLayout);
      const rows = { ...defaultRowsLayout, freeBand: { ...freeBand, fields: { item: { ...freeBand.fields.item, ...invalid } } } };
      expect(validRowsLayout(rows, salesOrderColumnIds)).toBe(false);
    });
  it("clamps pointer edits without changing styles or dimensions", () => {
    const f = { x: 92, y: -4, width: 28, height: 7, style: { borderPt: 2 } };
    expect(clampFreeRowField(f, 14)).toEqual({ ...f, x: 72, y: 0 });
  });
});