import { snapPrintGridPosition, type PrintGridStep } from "./printMillimeterGrid";
import type { PrintRectangle } from "./salesOrderDesign";

export function printGroupBounds(rectangles: readonly PrintRectangle[]): PrintRectangle {
  const x = Math.min(...rectangles.map(rect => rect.x));
  const y = Math.min(...rectangles.map(rect => rect.y));
  return { x, y, width: Math.max(...rectangles.map(rect => rect.x + rect.width)) - x,
    height: Math.max(...rectangles.map(rect => rect.y + rect.height)) - y };
}
export type PrintGroupOffset = { dx: number; dy: number };
export function printGroupOffset(bounds: PrintRectangle, dx: number, dy: number,
  grid?: { step: PrintGridStep; area: { widthMm: number; heightMm: number } }): PrintGroupOffset {
  const next = { ...bounds,
    x: Math.max(0, Math.min(100 - bounds.width, Math.round(bounds.x + dx))),
    y: Math.max(0, Math.min(100 - bounds.height, Math.round(bounds.y + dy))),
  };
  const target = grid ? snapPrintGridPosition(next, grid.step, grid.area) : next;
  return { dx: target.x - bounds.x, dy: target.y - bounds.y };
}
