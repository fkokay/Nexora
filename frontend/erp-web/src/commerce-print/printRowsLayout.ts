import type { SalesOrderColumn } from "./salesOrderDesign";

export const rowFonts = ["Arial", "Segoe UI", "Calibri", "Georgia", "Times New Roman", "Courier New"] as const;
export const rowAlignments = ["left", "center", "right"] as const;
export const rowVertical = ["top", "middle", "bottom"] as const;
export const rowEdges = ["top", "right", "bottom", "left"] as const;
export const rowFormats = ["auto", "number", "currency"] as const;
export const rowBorders = ["solid", "dashed", "dotted"] as const;
export type RowPart = "header" | "body";
export type RowStyle = {
  font?: typeof rowFonts[number]; fontPt?: number; color?: string; background?: string;
  align?: typeof rowAlignments[number]; vertical?: typeof rowVertical[number]; paddingMm?: number;
  edges?: (typeof rowEdges[number])[]; borderColor?: string; borderPt?: number; borderStyle?: typeof rowBorders[number]; wrap?: boolean;
};
export type CellStyle = RowStyle & { caption?: string; format?: typeof rowFormats[number]; source?: SalesOrderColumn };
export type FreeRowFieldId = SalesOrderColumn | "description";
export type FreeRowField = { x: number; y: number; width: number; height: number; style?: RowStyle };
export type FreeRowBand = { heightMm: number; returnToStandard?: true; fields: Partial<Record<FreeRowFieldId, FreeRowField>>;
  headerFields?: Partial<Record<FreeRowFieldId, FreeRowField>> };
export type PrintRowsLayout = {
  x: number; width: number; offsetMm: number; headerMm: number; bodyMm: number; repeatHeader: boolean;
  table?: RowStyle; header?: RowStyle; body?: RowStyle;
  weights?: Partial<Record<SalesOrderColumn, number>>;
  headers?: Partial<Record<SalesOrderColumn, CellStyle>>;
  cells?: Partial<Record<SalesOrderColumn, CellStyle>>;
  freeBand?: FreeRowBand;
};
export const defaultRowsLayout: Readonly<PrintRowsLayout> = { x: 0, width: 100, offsetMm: 0, headerMm: 8, bodyMm: 7, repeatHeader: true };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const integer = (v: unknown, min: number, max: number): boolean => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const color = (v: unknown): boolean => typeof v === "string" && v.length === 7 && /^#[0-9a-f]{6}$/i.test(v);
const pick = (list: readonly string[], v: unknown): boolean => typeof v === "string" && list.includes(v);
export const baseFreeBandHeight = 14;
export const minFreeRowBandHeight = 4;
const required = ["item", "quantity", "price", "total"];
const optional = ["stockCode", "stockName", "unit", "discountPercent", "vatPercent", "discountAmount", "taxAmount"];
export const freeRowFieldIds = [...required, ...optional, "description"] as FreeRowFieldId[];
const bound = (value: number, min: number, max: number) => Math.min(Math.max(Math.round(value), min), max);
export function clampFreeRowField(field: FreeRowField, bandHeight: number): FreeRowField {
  const width = bound(field.width, 1, 100);
  const height = bound(field.height, 1, bandHeight);
  return { ...field, x: bound(field.x, 0, 100 - width), y: bound(field.y, 0, bandHeight - height), width, height };
}
export function freeRowHeaderField(band: FreeRowBand, id: FreeRowFieldId, _headerMm?: number): FreeRowField | undefined {
  return band.headerFields?.[id];
}

export function addFreeRowHeader(layout: PrintRowsLayout, id: FreeRowFieldId): PrintRowsLayout | null {
  const band = layout.freeBand;
  const source = band?.fields[id];
  if (!band || !source || band.headerFields?.[id]) return null;
  const siblings = Object.values(band.headerFields ?? {});
  const height = Math.min(5, layout.headerMm);
  for (let y = 0; y + height <= 25; y++) {
    if (!siblings.some(other => source.x < other.x + other.width && other.x < source.x + source.width
      && y < other.y + other.height && other.y < y + height)) {
      return { ...layout, headerMm: Math.max(layout.headerMm, y + height), freeBand: {
        ...band, headerFields: { ...band.headerFields, [id]: { x: source.x, y, width: source.width, height } },
      } };
    }
  }
  return null;
}

// Old templates could save a user-written caption without saving its position.
export function preserveCustomizedFreeRowHeaders(layout: PrintRowsLayout): PrintRowsLayout {
  if (!layout.freeBand || !layout.headers) return layout;
  let next = layout;
  for (const [id, style] of Object.entries(layout.headers)) {
    if (style.caption) next = addFreeRowHeader(next, id as SalesOrderColumn) ?? next;
  }
  return next;
}
export function moveFreeRowHeaderField(field: FreeRowField, x: number, y: number, headerMm: number): FreeRowField {
  // An inherited header fills its entire band. Release its unused vertical
  // space on the first vertical move rather than moving the detail band.
  const height = y > field.y && field.height >= headerMm
    ? Math.max(1, Math.min(4, headerMm - 1)) : field.height;
  return clampFreeRowField({ ...field, x, y, height }, headerMm);
}
export function freeRowHeightBounds(band: FreeRowBand, part: RowPart) {
  const fields = part === "header" ? band.headerFields ?? {} : band.fields;
  return { min: Math.max(part === "header" ? 4 : minFreeRowBandHeight, ...Object.values(fields).map(field => field.y + field.height)),
    max: part === "header" ? 25 : 80 };
}
export function newFreeRowBand(columns: readonly SalesOrderColumn[], layout: PrintRowsLayout): FreeRowBand {
  const heightMm = Math.max(baseFreeBandHeight, layout.bodyMm);
  const sum = columns.reduce((n, id) => n + (layout.weights?.[id] ?? (id === "item" ? 40 : 15)), 0);
  let prior = 0;
  const fields: FreeRowBand["fields"] = {};
  columns.forEach((id, index) => {
    const x = index ? Object.values(fields).reduce((n, field) => Math.max(n, field.x + field.width), 0) : 0;
    prior += layout.weights?.[id] ?? (id === "item" ? 40 : 15);
    const end = index === columns.length - 1 ? 100 : Math.max(x + 1, Math.min(100 - (columns.length - index - 1), Math.round(100 * prior / sum)));
    fields[id] = { x, y: 0, width: end - x, height: heightMm };
  });
  return { heightMm, fields };
}
const style = (raw: unknown, cell: boolean, header: boolean, key?: string) => object(raw) && Object.entries(raw).every(([name, value]) => {
  switch (name) {
    case "font": return pick(rowFonts, value);
    case "fontPt": return integer(value, 6, 32);
    case "color": case "background": case "borderColor": return color(value);
    case "align": return pick(rowAlignments, value);
    case "vertical": return pick(rowVertical, value);
    case "paddingMm": return integer(value, 0, 12);
    case "edges": return Array.isArray(value) && value.length <= 4 && new Set(value).size === value.length && value.every(v => pick(rowEdges, v));
    case "borderPt": return integer(value, 1, 6);
    case "borderStyle": return pick(rowBorders, value);
    case "wrap": return typeof value === "boolean";
    case "caption": return cell && header && typeof value === "string" && value.trim() === value && value.length <= 64;
    case "format": return cell && !header && pick(rowFormats, value) && (value === "auto" || !!key && !["item", "stockCode", "stockName", "unit"].includes(key));
    case "source": return cell && !header && !!key && !required.includes(key) && pick(optional, value);
    default: return false;
  }
});
export const validStandaloneRowStyle = (value: unknown): value is RowStyle => style(value, false, false);

export function validRowsLayout(v: unknown, columns: readonly string[]): v is PrintRowsLayout {
  const map = (raw: unknown, check: (value: unknown, key: string) => boolean) =>
    object(raw) && Object.entries(raw).every(([key, value]) => columns.includes(key) && check(value, key));
  const freeField = (key: string, field: unknown, limit: number) => pick(freeRowFieldIds, key) && object(field)
    && Object.keys(field).every(key => ["x", "y", "width", "height", "style"].includes(key))
    && integer(field.x, 0, 99) && integer(field.width, 1, 100) && Number(field.x) + Number(field.width) <= 100
    && integer(field.y, 0, 79) && integer(field.height, 1, 80) && Number(field.y) + Number(field.height) <= limit
    && (!Object.hasOwn(field, "style") || style(field.style, false, false));
  const band = (value: unknown, headerHeight: number) => object(value)
    && Object.keys(value).every(key => ["heightMm", "fields", "returnToStandard", "headerFields"].includes(key))
    && (!Object.hasOwn(value, "returnToStandard") || value.returnToStandard === true)
    && integer(value.heightMm, minFreeRowBandHeight, 80) && object(value.fields)
    && Object.entries(value.fields).every(([key, field]) => freeField(key, field, Number(value.heightMm)))
    && (!Object.hasOwn(value, "headerFields") || object(value.headerFields) && Object.entries(value.headerFields).every(([key, field]) =>
      Object.hasOwn(value.fields as object, key) && freeField(key, field, headerHeight)));
  return object(v) && Object.keys(v).every(key => ["x", "width", "offsetMm", "headerMm", "bodyMm", "repeatHeader", "table", "header", "body", "weights", "headers", "cells", "freeBand"].includes(key))
    && integer(v.x, 0, 70) && integer(v.width, 30, 100) && Number(v.x) + Number(v.width) <= 100
    && integer(v.offsetMm, 0, 40) && integer(v.headerMm, 4, 25) && integer(v.bodyMm, 4, 25) && typeof v.repeatHeader === "boolean"
    && (!Object.hasOwn(v, "table") || style(v.table, false, false))
    && (!Object.hasOwn(v, "header") || style(v.header, false, true))
    && (!Object.hasOwn(v, "body") || style(v.body, false, false))
    && (!Object.hasOwn(v, "weights") || map(v.weights, n => integer(n, 1, 100)))
    && (!Object.hasOwn(v, "headers") || map(v.headers, (n, key) => style(n, true, true, key)))
    && (!Object.hasOwn(v, "cells") || map(v.cells, (n, key) => style(n, true, false, key)))
    && (!Object.hasOwn(v, "freeBand") || band(v.freeBand, Number(v.headerMm)));
}
export function printTableStyle(s: RowStyle): string {
  // Callers only render validated values; no user-defined CSS is accepted.
  const css: string[] = [];
  if (s.font) css.push("font-family:'" + s.font + "',sans-serif");
  if (s.fontPt) css.push("font-size:" + s.fontPt + "pt");
  if (s.color) css.push("color:" + s.color);
  if (s.background) css.push("background-color:" + s.background);
  if (s.align) css.push("text-align:" + s.align);
  if (s.vertical) css.push("vertical-align:" + s.vertical);
  if (s.paddingMm !== undefined) css.push("padding:" + s.paddingMm + "mm");
  if (s.wrap !== undefined) css.push("white-space:" + (s.wrap ? "normal" : "nowrap"), "overflow:hidden", "text-overflow:ellipsis");
  if (s.edges) for (const edge of rowEdges)
    css.push("border-" + edge + ":" + (s.edges.includes(edge) ? (s.borderPt ?? 1) + "pt " + (s.borderStyle ?? "solid") + " " + (s.borderColor ?? "#0a192f") : "0"));
  return css.join(";");
}
