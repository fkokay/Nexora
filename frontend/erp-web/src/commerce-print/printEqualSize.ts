import { clampPageRectangle, type PrintPaper, type PrintRectangle, type SalesOrderPageField } from "./salesOrderDesign";

/** First picked rectangle is the reference. Avoid shifting a field to force a size to fit. */
export function equalizePrintFieldSize(rectangles: readonly PrintRectangle[], dimension: "width" | "height", paper?: PrintPaper,
  fields: readonly (SalesOrderPageField | undefined)[] = []): PrintRectangle[] | null {
  if (rectangles.length < 2) return rectangles.map(rect => ({ ...rect }));
  return resizePrintFieldSizes(rectangles, dimension, rectangles[0][dimension], (rect, index) =>
    clampPageRectangle(rect, paper, fields[index]));
}

/** Apply an exact dimension to every selected object, or leave the group untouched. */
export function resizePrintFieldSizes(rectangles: readonly PrintRectangle[], dimension: "width" | "height", size: number | ((rect: PrintRectangle) => number),
  constrain: (rect: PrintRectangle, index: number) => PrintRectangle | null): PrintRectangle[] | null {
  const next: PrintRectangle[] = [];
  for (const [index, rect] of rectangles.entries()) {
    const target = typeof size === "number" ? size : size(rect);
    if (!Number.isFinite(target) || target <= 0 || target > 100) return null;
    const other = dimension === "width" ? "height" : "width";
    const resized = constrain({ ...rect, [dimension]: target }, index);
    if (!resized || resized.x !== rect.x || resized.y !== rect.y || resized[dimension] !== target
      || resized[other] !== rect[other]) return null;
    next.push(resized);
  }
  return next;
}
