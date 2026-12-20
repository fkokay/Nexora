import { expect, it } from "vitest";
import { resizeFreeRowGroup } from "./printFreeRowGroupResize";
import { freeRowHeaderField, type FreeRowBand } from "./printRowsLayout";

const band: FreeRowBand = { heightMm: 14, fields: {
  item: { x: 0, y: 0, width: 32, height: 10, style: { font: "Georgia", fontPt: 11 } },
  quantity: { x: 32, y: 2, width: 18, height: 8 },
  price: { x: 50, y: 0, width: 20, height: 10 },
  total: { x: 70, y: 0, width: 30, height: 12 },
} };

it("shrinks selected body boxes by the same amount without moving them or their unselected headers", () => {
  const result = resizeFreeRowGroup(band, 8, [{ id: "item", header: false }, { id: "quantity", header: false }], -4, -2)!;
  expect(result.fields.item).toEqual({ ...band.fields.item, width: 28, height: 8 });
  expect(result.fields.quantity).toEqual({ ...band.fields.quantity, width: 14, height: 6 });
  expect(result.fields.price).toBe(band.fields.price);
  expect(result.fields.total).toBe(band.fields.total);
  expect(freeRowHeaderField(result, "item", 8)).toEqual(freeRowHeaderField(band, "item", 8));
  expect(freeRowHeaderField(result, "quantity", 8)).toEqual(freeRowHeaderField(band, "quantity", 8));
  expect(band.headerFields).toBeUndefined();
});

it("changes selected headers and cells independently and quantizes a common bounded delta", () => {
  const headed = { ...band, headerFields: { item: { x: 0, y: 0, width: 32, height: 8 } } };
  const result = resizeFreeRowGroup(headed, 8, [{ id: "item", header: true }, { id: "quantity", header: false }], -60, -10)!;
  expect(result.headerFields?.item).toEqual({ x: 0, y: 0, width: 15, height: 1 });
  expect(result.fields.quantity).toEqual({ x: 32, y: 2, width: 1, height: 1 });
  expect(result.fields.item).toBe(band.fields.item);
  const blocked = resizeFreeRowGroup(band, 8, [{ id: "item", header: false }, { id: "total", header: false }], 5, 0);
  expect(blocked).toBeNull();
});

it("rejects stale and nonfinite selections without moving a subset", () => {
  expect(resizeFreeRowGroup(band, 8, [{ id: "item", header: false }, { id: "description", header: true }], -3, -1)).toBeNull();
  expect(resizeFreeRowGroup(band, 8, [{ id: "item", header: false }, { id: "quantity", header: false }], NaN, -1)).toBeNull();
});
