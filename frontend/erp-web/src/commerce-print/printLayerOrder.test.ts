import { describe, expect, it } from "vitest";
import { movePrintLayers, printLayerCss, prunePrintLayers, readPrintLayers, reorderPrintLayerAt } from "./printLayerOrder";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
const position = { x: 4, y: 6, width: 25, height: 10 };
const design: SalesOrderDesign = { ...newSalesOrderDesign(),
  pagePositions: { documentNo: position, copyStatus: position },
  shapes: [{ id: "shape-1", kind: "rectangle", position }, { id: "shape-2", kind: "line", totalAnchor: "taxTotal", position }],
  hideDefaultTotalRules: true, textBoxes: [{ id: "text-1", position, text: "Örnek" }] };
describe("print layer order", () => {
  it("preserves legacy output without an explicit order; skips fixed and anchored controls", () => {
    expect(readPrintLayers(design)).toEqual(["shape-1", "documentNo", "text-1"]);
    expect(printLayerCss(design)).toBe("");
  });
  it("moves a selection as a unit relative to other layers, without changing its internal order", () => {
    const base = ["a", "b", "c", "d", "e"];
    expect(movePrintLayers(base, ["b", "d"], "front")).toEqual(["a", "c", "e", "b", "d"]);
    expect(movePrintLayers(base, ["b", "c"], "forward")).toEqual(["a", "d", "b", "c", "e"]);
    expect(movePrintLayers(base, ["b", "c"], "backward")).toEqual(["b", "c", "a", "d", "e"]);
    expect(movePrintLayers(base, ["d", "b"], "back")).toEqual(["b", "d", "a", "c", "e"]);
    expect(base).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("validates layer keys, preserves the warning in front, and removes deleted references", () => {
    const layered = { ...design, layerOrder: ["documentNo", "shape-1"] };
    expect(isSalesOrderDesign(layered)).toBe(true);
    expect(printLayerCss(layered)).toContain('[data-print-shape="shape-1"]){z-index:12}');
    expect(printLayerCss(layered)).toContain('[data-field="copyStatus"]{z-index:100}');
    for (const id of ["shape-2", "shape-3", "copyStatus", "documentNo", 'bad"]{x:1}'])
      expect(isSalesOrderDesign({ ...layered, layerOrder: ["documentNo", id] })).toBe(false);
    expect(prunePrintLayers({ ...layered, shapes: undefined }).layerOrder).toBeUndefined();
  });
});

it("reorders items around a visible tree sibling without changing other layers", () => {
  const layers = ["back", "item-a", "unrelated", "item-b", "front"];
  expect(reorderPrintLayerAt(layers, "item-a", "item-b", "before")).toEqual(["back", "unrelated", "item-b", "item-a", "front"]);
  expect(reorderPrintLayerAt(layers, "item-b", "item-a", "after")).toEqual(["back", "item-b", "item-a", "unrelated", "front"]);
  expect(reorderPrintLayerAt(layers, "fixed", "item-a", "before")).toEqual(layers);
});
