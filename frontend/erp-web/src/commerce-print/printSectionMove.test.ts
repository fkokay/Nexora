import { expect, it } from "vitest";
import { canMovePrintComponents, movePrintComponentsToSection, printMoveTargets } from "./printSectionMove";
import { isSalesOrderDesign, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
const position = { x: 44, y: 60, width: 24, height: 4 };
const design: SalesOrderDesign = { ...newSalesOrderDesign(),
  pagePositions: { documentNo: position, copyStatus: position },
  shapes: [{ id: "shape-1", kind: "rectangle", position: { ...position, y: 63 } }, { id: "shape-2", kind: "line", totalAnchor: "taxTotal", position }],
  hideDefaultTotalRules: true, textBoxes: [{ id: "text-1", position, text: "Örnek" }],
  layerOrder: ["text-1", "shape-1", "documentNo"] };
const title = { section: "title", label: "Belge başlığı", top: 8, bottom: 20 } as const;

it("converts visible regions to printable coordinates at asymmetric margins and excludes repeating or clipped sections", () => {
  const paper = { widthMm: 200, heightMm: 200, margins: { topMm: 25, bottomMm: 15, leftMm: 10, rightMm: 20 } };
  const result = printMoveTargets(paper, [
    { section: "title", top: 20, height: 10, actualMm: 20 },
    { section: "freeRows", top: 50, height: 5, actualMm: 10 },
    { section: "totals", top: 90, height: 2.5, actualMm: 30 },
    { section: "footer", top: 88, height: 0 },
  ]);
  expect(result).toEqual([{ section: "title", label: "Belge başlığı", top: 10, bottom: 21 }]);
});

it("moves several controls in one change without changing their x, size, layer order, or relative y", () => {
  const result = movePrintComponentsToSection(design, ["text-1", "shape-1", "documentNo"], title);
  expect(result.state).toBe("moved");
  if (result.state !== "moved") return;
  expect(result.design.pagePositions?.documentNo).toEqual({ ...position, y: 10 });
  expect(result.design.textBoxes?.[0].position).toEqual({ ...position, y: 10 });
  expect(result.design.shapes?.[0].position).toEqual({ ...position, y: 13 });
  expect(result.design.layerOrder).toBe(design.layerOrder);
  expect(result.design.shapes?.[1]).toBe(design.shapes?.[1]);
  expect(design.pagePositions?.documentNo?.y).toBe(60);
  expect(isSalesOrderDesign(result.design)).toBe(true);
  expect(movePrintComponentsToSection(result.design, ["documentNo"], title)).toEqual({ state: "already-there" });
});

it("does not shrink or partially move a group; locks the mandatory notice and converted rule still anchored to totals", () => {
  expect(movePrintComponentsToSection(design, ["text-1", "shape-1"], { ...title, bottom: 12 })).toEqual({ state: "no-room" });
  expect(movePrintComponentsToSection(design, ["text-1", "copyStatus"], title)).toEqual({ state: "fixed" });
  expect(movePrintComponentsToSection(design, ["shape-2"], title)).toEqual({ state: "fixed" });
  expect(canMovePrintComponents(design, ["customerName"])).toBe(false);
});

it("moves a toolbox table between bands without altering its cells or dimensions", () => {
  const table = { id: "tool-1", type: "table" as const, position, cells: [["Veri"]] };
  const result = movePrintComponentsToSection({ ...design, toolbox: [table] }, ["tool-1"], title);
  expect(result.state).toBe("moved");
  if (result.state !== "moved") return;
  expect(result.design.toolbox?.[0]).toEqual({ ...table, position: { ...position, y: 12 } });
});
