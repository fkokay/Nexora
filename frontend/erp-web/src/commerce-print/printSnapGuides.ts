import type { PrintRectangle } from "./salesOrderDesign";

export type PrintSnapGuides = { x?: number; y?: number };
const edges = (start: number, size: number) => [start, start + size / 2, start + size];

/** Preview snapping is screen-distance based. Returned document coordinates remain valid whole percentages. */
export function snapPrintPosition(rect: PrintRectangle, neighbors: readonly PrintRectangle[],
  planeWidth: number, planeHeight: number, pixels = 6): { rect: PrintRectangle; guides: PrintSnapGuides } {
  const axis = (start: number, size: number, others: number[], planeSize: number): { start: number; guide?: number } => {
    if (planeSize <= 0 || size <= 0 || size > 100 || pixels < 0) return { start };
    const tolerance = pixels * 100 / planeSize;
    let match: { start: number; guide?: number; distance: number } = { start, distance: Infinity };
    for (const other of others) {
      if (other < 0 || other > 100) continue;
      for (const edge of edges(start, size)) {
        const distance = Math.abs(other - edge);
        // Match only if the rounded stored position still falls inside the paper.
        const next = Math.round(start + (other - edge));
        if (distance <= tolerance && distance < match.distance && next >= 0 && next + size <= 100)
          match = { start: next, guide: other, distance };
      }
    }
    return match;
  };
  const x = axis(rect.x, rect.width, [0, 50, 100, ...neighbors.flatMap(r => edges(r.x, r.width))], planeWidth);
  const y = axis(rect.y, rect.height, [0, 50, 100, ...neighbors.flatMap(r => edges(r.y, r.height))], planeHeight);
  return { rect: { ...rect, x: x.start, y: y.start }, guides: { ...(x.guide === undefined ? {} : { x: x.guide }), ...(y.guide === undefined ? {} : { y: y.guide }) } };
}