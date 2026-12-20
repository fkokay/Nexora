import { expect, it } from "vitest";
import { changesLockedPrintGeometry, setPrintComponentLocks } from "./printComponentLocks";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
const position = { x: 4, y: 6, width: 25, height: 10 };
const design: SalesOrderDesign = { ...newSalesOrderDesign(),
  pagePositions: { documentNo: position, copyStatus: position },
  shapes: [{ id: "shape-1", kind: "rectangle", position }, { id: "shape-2", kind: "line", totalAnchor: "taxTotal", position }],
  hideDefaultTotalRules: true, textBoxes: [{ id: "text-1", position, text: "Örnek" }] };

it("protects position, size and removal without restricting content, style or layers", () => {
  const locked = setPrintComponentLocks(design, ["documentNo", "text-1", "shape-1"], true);
  expect(isSalesOrderDesign(locked)).toBe(true);
  expect(changesLockedPrintGeometry(locked, { ...locked, pagePositions: { documentNo: { ...position, x: 5 } } })).toBe(true);
  expect(changesLockedPrintGeometry(locked, { ...locked, shapes: [{ ...locked.shapes![0], position: { ...position, height: 12 } }] })).toBe(true);
  expect(changesLockedPrintGeometry(locked, { ...locked, textBoxes: [] })).toBe(true);
  expect(changesLockedPrintGeometry(locked, { ...locked, textBoxes: [{ ...locked.textBoxes![0], text: "Yeni" }],
    fieldStyles: { documentNo: { font: "Georgia" } }, layerOrder: ["text-1", "documentNo"] })).toBe(false);
  const unlocked = setPrintComponentLocks(locked, ["documentNo", "shape-1", "text-1"], false);
  expect(unlocked.lockedComponents).toBeUndefined();
  expect(changesLockedPrintGeometry(unlocked, { ...unlocked, textBoxes: [] })).toBe(false);
});

it("does not partially lock unavailable, anchored or protected items", () => {
  for (const id of ["copyStatus", "shape-2", "text-2", "customerName"]) {
    expect(setPrintComponentLocks(design, ["text-1", id], true)).toBe(design);
    expect(isSalesOrderDesign({ ...design, lockedComponents: [id] })).toBe(false);
  }
  expect(isSalesOrderDesign({ ...design, lockedComponents: ["text-1", "text-1"] })).toBe(false);
});
