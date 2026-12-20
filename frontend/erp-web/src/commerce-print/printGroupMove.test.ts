import { expect, it } from "vitest";
import { printGroupBounds, printGroupOffset } from "./printGroupMove";
import { translateFreePrintComponents } from "./printSectionMove";
import { newSalesOrderDesign, isSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";

const a = { x: 24, y: 21, width: 20, height: 8 };
const b = { x: 50, y: 61, width: 26, height: 10 };
it("clamps the entire group to the page and snaps only its bounding box", () => {
  const bounds = printGroupBounds([a, b]);
  expect(bounds).toEqual({ x: 24, y: 21, width: 52, height: 50 });
  expect(printGroupOffset(bounds, -35, 50)).toEqual({ dx: -24, dy: 29 });
  expect(printGroupOffset(bounds, 12, 14, { step: 10, area: { widthMm: 186, heightMm: 273 } })).toEqual({ dx: 14, dy: 16 });
});
it("translates mixed boxes together without changing styles, layer order or the source", () => {
  const design: SalesOrderDesign = { ...newSalesOrderDesign(), pagePositions: { documentNo: a },
    textBoxes: [{ id: "text-1", position: b, text: "Örnek" }], layerOrder: ["text-1", "documentNo"] };
  const changed = translateFreePrintComponents(design, ["documentNo", "text-1"], 12, -9);
  expect(changed.pagePositions?.documentNo).toEqual({ ...a, x: 36, y: 12 });
  expect(changed.textBoxes?.[0].position).toEqual({ ...b, x: 62, y: 52 });
  expect(changed.layerOrder).toBe(design.layerOrder);
  expect(design.pagePositions?.documentNo).toBe(a);
  expect(isSalesOrderDesign(changed)).toBe(true);
});
