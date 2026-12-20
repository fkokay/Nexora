import { expect, it } from "vitest";
import { barcodeSizeLimits, clampBarcodeRectangle } from "./printBarcodeGeometry";
import { minToolboxBarcodeHeightMm, minToolboxBarcodeWidthMm } from "./printToolboxBarcode";
import { renderPrintToolboxItem } from "./printToolbox";
import { printAreaMm } from "./salesOrderDesign";

const code = "NXR2026000003";
const position = { x: 92, y: 97, width: 2, height: 1 };
it("rounds upward in physical space and relocates a minimum-size barcode inside all margins", () => {
  const rect = clampBarcodeRectangle(position, code)!;
  const area = printAreaMm();
  expect(Math.ceil(minToolboxBarcodeWidthMm(code)!)).toBe(65);
  expect(rect.width * area.widthMm / 100).toBeGreaterThanOrEqual(64.75);
  expect(rect.height * area.heightMm / 100).toBeGreaterThanOrEqual(minToolboxBarcodeHeightMm(code, rect.width * area.widthMm / 100));
  expect(rect.x + rect.width).toBe(100);
  expect(rect.y + rect.height).toBe(100);
  expect(clampBarcodeRectangle(rect, code)).toEqual(rect);
  expect(barcodeSizeLimits("MM.320.061").minWidth).toBeLessThan(rect.width);
});
it("grows the minimum height as the width grows and rejects a paper that cannot fit it", () => {
  const narrow = clampBarcodeRectangle(position, code)!;
  const wide = clampBarcodeRectangle({ ...position, width: 80 }, code)!;
  expect(wide.height).toBeGreaterThan(narrow.height);
  expect(clampBarcodeRectangle(position, code, { widthMm: 100, heightMm: 100, margins: { leftMm: 25, rightMm: 25, topMm: 25, bottomMm: 25 } })).toBeNull();
});
it("warns on an undersized legacy printed box and preserves the exact barcode value after repair", () => {
  const item = { id: "tool-1", type: "barcode" as const, source: "documentNo" as const, position };
  const record = { code, status: "Open", lines: [], project: "" };
  const repaired = clampBarcodeRectangle(position, code)!;
  expect(renderPrintToolboxItem(item, record, false, 186, 273)).toContain("Barkod alanı dar");
  expect(renderPrintToolboxItem({ ...item, position: { ...repaired, height: 1 } }, record, false, 186, 273)).toContain("Barkod alanı kısa");
  expect(renderPrintToolboxItem({ ...item, position: repaired }, record, false, 186, 273)).toContain("Code 39: " + code);
});