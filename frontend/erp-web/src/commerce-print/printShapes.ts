import type { PrintRectangle } from "./salesOrderDesign";

const totalKeys = ["subtotal", "discountTotal", "taxTotal", "grandTotal"] as const;
export type TotalRuleKey = typeof totalKeys[number];
export const isTotalRuleKey = (value: unknown): value is TotalRuleKey => (totalKeys as readonly unknown[]).includes(value);
export const printShapeKinds = ["line", "rectangle", "ellipse", "triangle", "diamond"] as const;
export type PrintShapeKind = typeof printShapeKinds[number];
export const isPrintShapeKind = (value: unknown): value is PrintShapeKind =>
  typeof value === "string" && (printShapeKinds as readonly string[]).includes(value);
export type PrintShape = {
  id: string;
  kind: PrintShapeKind;
  position: PrintRectangle;
  stroke?: string;
  strokePt?: number;
  fill?: string;
  /** Keep a converted rule precisely below its total until a geometry edit frees it. */
  totalAnchor?: TotalRuleKey;
};

export const maxPrintShapes = 20;
export const printShapeLabels: Record<PrintShapeKind, string> = { line: "Yatay çizgi", rectangle: "Dikdörtgen / çerçeve", ellipse: "Oval", triangle: "Üçgen", diamond: "Baklava" };
export const defaultShapeStroke = "#0A192F";
const color = /^#[a-f\d]{6}$/i;
const shapeId = /^shape-(?:[1-9]|1\d|20)$/;
const shapeKeys = new Set(["id", "kind", "position", "stroke", "strokePt", "fill", "totalAnchor"]);

export function validPrintShapes(value: unknown, validPosition: (value: unknown) => boolean): value is PrintShape[] {
  if (!Array.isArray(value) || value.length > maxPrintShapes) return false;
  const seen = new Set<string>();
  const anchors = new Set<TotalRuleKey>();
  return value.every(candidate => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return false;
    const shape = candidate as Record<string, unknown>;
    if (Object.keys(shape).some(key => !shapeKeys.has(key)) || typeof shape.id !== "string"
      || !shapeId.test(shape.id) || seen.has(shape.id) || !isPrintShapeKind(shape.kind)
      || !validPosition(shape.position)) return false;
    seen.add(shape.id);
    if (Object.hasOwn(shape, "totalAnchor")) {
      if (shape.kind !== "line" || !isTotalRuleKey(shape.totalAnchor) || anchors.has(shape.totalAnchor)) return false;
      anchors.add(shape.totalAnchor);
    }
    return (!Object.hasOwn(shape, "stroke") || typeof shape.stroke === "string" && color.test(shape.stroke))
      && (!Object.hasOwn(shape, "strokePt") || typeof shape.strokePt === "number" && Number.isInteger(shape.strokePt * 4) && shape.strokePt >= 0.25 && shape.strokePt <= 6)
      && (!Object.hasOwn(shape, "fill") || shape.kind !== "line" && typeof shape.fill === "string" && color.test(shape.fill));
  });
}

export function samePrintShapes(a?: PrintShape[], b?: PrintShape[]) {
  return (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((left, index) => {
    const right = b?.[index];
    return !!right && left.id === right.id && left.kind === right.kind && left.stroke === right.stroke && left.strokePt === right.strokePt
      && left.fill === right.fill && left.totalAnchor === right.totalAnchor && (["x", "y", "width", "height"] as const).every(key => left.position[key] === right.position[key]);
  });
}

export const printShapeCss = ".nx-free-print-shape{position:absolute;pointer-events:none}.nx-free-print-shape.is-line>i{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);display:block}.totals>.nx-anchored-rule-row{position:relative}.nx-anchored-print-rule{position:absolute;display:block;left:0;right:0;bottom:-1px;height:0;pointer-events:none}.nx-free-print-shape>svg{width:100%;height:100%;overflow:visible;display:block}";
export function printShapeMarkup(shape: PrintShape): string {
  const { x, y, width, height } = shape.position;
  const border = (shape.strokePt ?? 1) + "pt solid " + (shape.stroke ?? defaultShapeStroke);
  const geometry = `left:${x}%;top:${y}%;width:${width}%;height:${height}%`;
  const attrs = ' data-print-shape="' + shape.id + '" aria-hidden="true"';
  if (!shape.totalAnchor && shape.kind !== "line" && shape.kind !== "rectangle") {
    const points = shape.kind === "triangle" ? "50,1 99,99 1,99" : "50,1 99,50 50,99 1,50";
    const stroke = shape.stroke && color.test(shape.stroke) ? shape.stroke : defaultShapeStroke;
    const fill = shape.fill && color.test(shape.fill) ? shape.fill : "none";
    const pt = typeof shape.strokePt === "number" && shape.strokePt >= .25 && shape.strokePt <= 6 && Number.isInteger(shape.strokePt * 4) ? shape.strokePt : 1;
    const paint = `stroke="${stroke}" fill="${fill}" style="stroke-width:${pt}pt" vector-effect="non-scaling-stroke" stroke-linejoin="round"`;
    const vector = shape.kind === "ellipse" ? `<ellipse cx="50" cy="50" rx="49" ry="49" ${paint}/>`
      : `<polygon points="${points}" ${paint}/>`;
    return `<div class="nx-free-print-shape"${attrs} data-print-shape-kind="${shape.kind}" style="${geometry};box-sizing:border-box;padding:${pt / 2}pt"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${vector}</svg></div>`;
  }
  return shape.totalAnchor
    ? `<i class="nx-anchored-print-rule"${attrs} style="border-top:${border}"></i>`
    : shape.kind === "line"
    ? `<div class="nx-free-print-shape is-line"${attrs} style="${geometry}"><i style="border-top:${border}"></i></div>`
    : `<div class="nx-free-print-shape"${attrs} style="${geometry};border:${border}${shape.fill ? ";background-color:" + shape.fill : ""}"></div>`;
}
