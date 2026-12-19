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
export type PrintRowsLayout = {
  x: number; width: number; offsetMm: number; headerMm: number; bodyMm: number; repeatHeader: boolean;
  table?: RowStyle; header?: RowStyle; body?: RowStyle;
  weights?: Partial<Record<SalesOrderColumn, number>>;
  headers?: Partial<Record<SalesOrderColumn, CellStyle>>;
  cells?: Partial<Record<SalesOrderColumn, CellStyle>>;
};
export const defaultRowsLayout: Readonly<PrintRowsLayout> = { x: 0, width: 100, offsetMm: 3, headerMm: 8, bodyMm: 7, repeatHeader: true };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const integer = (v: unknown, min: number, max: number): boolean => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const color = (v: unknown): boolean => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const pick = (list: readonly string[], v: unknown): boolean => typeof v === "string" && list.includes(v);
const required = ["item", "quantity", "price", "total"];
const optional = ["stockCode", "stockName", "unit", "discountPercent", "vatPercent", "discountAmount", "taxAmount"];
export function validRowsLayout(v: unknown, columns: readonly string[]): v is PrintRowsLayout {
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
  const map = (raw: unknown, check: (value: unknown, key: string) => boolean) =>
    object(raw) && Object.entries(raw).every(([key, value]) => columns.includes(key) && check(value, key));
  return object(v) && Object.keys(v).every(key => ["x", "width", "offsetMm", "headerMm", "bodyMm", "repeatHeader", "table", "header", "body", "weights", "headers", "cells"].includes(key))
    && integer(v.x, 0, 70) && integer(v.width, 30, 100) && Number(v.x) + Number(v.width) <= 100
    && integer(v.offsetMm, 0, 40) && integer(v.headerMm, 4, 25) && integer(v.bodyMm, 4, 25) && typeof v.repeatHeader === "boolean"
    && (!Object.hasOwn(v, "table") || style(v.table, false, false))
    && (!Object.hasOwn(v, "header") || style(v.header, false, true))
    && (!Object.hasOwn(v, "body") || style(v.body, false, false))
    && (!Object.hasOwn(v, "weights") || map(v.weights, n => integer(n, 1, 100)))
    && (!Object.hasOwn(v, "headers") || map(v.headers, (n, key) => style(n, true, true, key)))
    && (!Object.hasOwn(v, "cells") || map(v.cells, (n, key) => style(n, true, false, key)));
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
