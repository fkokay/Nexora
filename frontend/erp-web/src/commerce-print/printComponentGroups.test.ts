import { expect, it } from "vitest";
import { groupPrintComponents, prunePrintGroups, ungroupPrintComponents } from "./printComponentGroups";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";

const position = { x: 8, y: 10, width: 25, height: 8 };
const design: SalesOrderDesign = { ...newSalesOrderDesign(), pagePositions: { documentNo: position, copyStatus: position },
  textBoxes: [{ id: "text-1", position, text: "Örnek" }, { id: "text-2", position, text: "Örnek 2" }],
  shapes: [{ id: "shape-1", kind: "line", position }, { id: "shape-2", kind: "line", position, totalAnchor: "taxTotal" }],
  hideDefaultTotalRules: true, lockedComponents: ["text-1"], layerOrder: ["shape-1","text-1"] };

it("creates a reusable group without changing geometry, locks, or layers", () => {
  const next = groupPrintComponents(design, ["documentNo","text-1","shape-1"])!;
  expect(next.componentGroups).toEqual([["documentNo","text-1","shape-1"]]);
  expect(isSalesOrderDesign(next)).toBe(true);
  expect(next.pagePositions).toBe(design.pagePositions);
  expect(next.lockedComponents).toBe(design.lockedComponents);
  expect(next.layerOrder).toBe(design.layerOrder);
  expect(ungroupPrintComponents(next, ["text-1","documentNo"])).toBeNull();
  expect(ungroupPrintComponents(next, ["text-1","shape-1","documentNo"])).toEqual(design);
});
it("rejects overlaps, duplicates and protected components, and prunes references after deletion", () => {
  const next = groupPrintComponents(design, ["documentNo","text-1","shape-1"])!;
  expect(groupPrintComponents(next, ["documentNo","text-2"])).toBeNull();
  expect(groupPrintComponents(design, ["text-1","text-1"])).toBeNull();
  expect(groupPrintComponents(design, ["text-1","copyStatus"])).toBeNull();
  expect(groupPrintComponents(design, ["text-1","shape-2"])).toBeNull();
  expect(prunePrintGroups({ ...next, pagePositions: undefined }).componentGroups).toEqual([["text-1","shape-1"]]);
  expect(prunePrintGroups({ ...next, pagePositions: undefined, shapes: undefined }).componentGroups).toBeUndefined();
});
