import type { PrintRectangle } from "./salesOrderDesign";

export const printGridSteps = [5, 10, 20] as const;
export type PrintGridStep = typeof printGridSteps[number];

export function printGridCell(step: PrintGridStep, area: { widthMm: number; heightMm: number }) {
  return { x: step * 100 / area.widthMm, y: step * 100 / area.heightMm };
}

/** Subdivisions and snap guides share the printable area's origin and exact millimeter scale. */
export function printGridPaths(step: PrintGridStep, { widthMm, heightMm }: { widthMm: number; heightMm: number }) {
  const minor: string[] = [], major: string[] = [];
  if (![widthMm, heightMm].every(dimension => Number.isFinite(dimension) && dimension > 0 && dimension <= 1000)) return { minor: "", major: "" };
  const majorInterval = Math.max(10, step);
  for (let x = 5; x < widthMm; x += 5) (x % majorInterval === 0 ? major : minor).push("M" + x + " 0V" + heightMm);
  for (let y = 5; y < heightMm; y += 5) (y % majorInterval === 0 ? major : minor).push("M0 " + y + "H" + widthMm);
  return { minor: minor.join(" "), major: major.join(" ") };
}

export function snapPrintGridPosition(rect: PrintRectangle, step: PrintGridStep, area: { widthMm: number; heightMm: number }) {
  const cell = printGridCell(step, area);
  const snap = (value: number, extent: number, interval: number) => {
    if (!Number.isFinite(interval) || interval <= 0 || extent <= 0 || extent > 100) return value;
    // The saved layout uses whole percentages. Round the selected guide, then retain the original size.
    const last = Math.floor((100 - extent + 0.499999) / interval);
    return Math.round(Math.max(0, Math.min(last, Math.round(value / interval))) * interval);
  };
  return { ...rect, x: snap(rect.x, rect.width, cell.x), y: snap(rect.y, rect.height, cell.y) };
}
