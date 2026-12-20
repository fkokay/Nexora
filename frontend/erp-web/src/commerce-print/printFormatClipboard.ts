import { resolvedPrintFieldStyle } from "./printNamedStyles";
import { validPrintDocumentStyle, type PrintDocumentStyle } from "./printDocumentFieldStyle";
import { salesOrderPageFieldIds, type SalesOrderDesign, type SalesOrderPageField } from "./salesOrderDesign";

function copyable(design: SalesOrderDesign, id: string): boolean {
  const field = id as SalesOrderPageField;
  return id !== "copyStatus" && id !== "documentTitle"
    && (design.textBoxes?.some(box => box.id === id) || (salesOrderPageFieldIds.includes(field) && !design.hiddenFields?.some(hidden => hidden === field)));
}

const cloneStyle = (style: PrintDocumentStyle): PrintDocumentStyle => ({ ...style, ...(style.edges ? { edges: [...style.edges] } : {}) });
export function capturePrintFormat(design: SalesOrderDesign, id: string): PrintDocumentStyle | null {
  const style = resolvedPrintFieldStyle(design, id);
  return copyable(design, id) && style && Object.keys(style).length > 0 && validPrintDocumentStyle(style) ? cloneStyle(style) : null;
}

function sameStyle(a: PrintDocumentStyle | undefined, b: PrintDocumentStyle): boolean {
  if (!a) return false;
  const keys = Object.keys(b) as (keyof PrintDocumentStyle)[];
  return keys.length === Object.keys(a).length && keys.every(key => key === "edges"
    ? b.edges?.length === a.edges?.length && b.edges?.every(edge => a.edges?.includes(edge)) : a[key] === b[key]);
}

export function applyPrintFormat(design: SalesOrderDesign, ids: readonly string[], format: PrintDocumentStyle | null) {
  if (!format || !Object.keys(format).length || !validPrintDocumentStyle(format) || !ids.length
    || !ids.every(id => copyable(design, id))) return null;
  const changed = [...new Set(ids)].filter(id => !sameStyle(design.fieldStyles?.[id], format));
  if (!changed.length) return null;
  const fieldStyles = { ...design.fieldStyles };
  for (const id of changed) fieldStyles[id] = cloneStyle(format);
  return { design: { ...design, fieldStyles }, count: changed.length };
}
