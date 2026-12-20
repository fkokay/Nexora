import { expect, it } from "vitest";
import { printGridPaths, printGridCell, snapPrintGridPosition } from "./printMillimeterGrid";
const original = { x: 32, y: 39, width: 20, height: 11 };
it("uses physical grid spacing on each axis independently, then fits stored whole percentages", () => {
  const area = { widthMm: 180, heightMm: 260 };
  expect(printGridCell(10, area)).toEqual({ x: 1000 / 180, y: 1000 / 260 });
  expect(snapPrintGridPosition(original, 10, area)).toEqual({ ...original, x: 33, y: 38 });
  expect(snapPrintGridPosition(original, 5, { widthMm: 260, heightMm: 180 })).toEqual({ ...original, x: 33, y: 39 });
});
it("chooses the last usable intersection instead of shrinking or overhanging the page", () => {
  const area = { widthMm: 180, heightMm: 260 };
  const rect = { x: 79, y: 88, width: 21, height: 12 };
  const snapped = snapPrintGridPosition(rect, 20, area);
  expect(snapped).toEqual({ ...rect, x: 78, y: 85 });
  expect(snapPrintGridPosition(original, 20, { widthMm: 0, heightMm: 0 })).toEqual(original);
});


it("keeps the graph paper subdivisions and snap guides tied to printable millimeters", () => {
  const area = { widthMm: 19, heightMm: 24 };
  expect(printGridPaths(5,area)).toEqual({ minor:"M5 0V24 M15 0V24 M0 5H19 M0 15H19", major:"M10 0V24 M0 10H19 M0 20H19" });
  expect(printGridPaths(20,area)).toEqual({ minor:"M5 0V24 M10 0V24 M15 0V24 M0 5H19 M0 10H19 M0 15H19", major:"M0 20H19" });
});
