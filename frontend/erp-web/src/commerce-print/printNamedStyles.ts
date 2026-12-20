import type { SalesOrderDesign } from "./salesOrderDesign";
import { validPrintDocumentStyle, type PrintDocumentStyle, type PrintDocumentFieldStyles } from "./printDocumentFieldStyle";

export type NamedPrintStyle = { id: string; name: string; style: PrintDocumentStyle };
export const maxNamedPrintStyles = 16;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
export const validPrintStyleName = (name: unknown): name is string =>
  typeof name === "string" && name.length >= 1 && name.length <= 48 && name === name.trim() && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(name);

export function validNamedPrintStyles(design: { namedStyles?: unknown; styleLinks?: unknown }, allowed: (id: string) => boolean) {
  const ids = new Set<string>(), names = new Set<string>();
  if (Object.hasOwn(design, "namedStyles")) {
    if (!Array.isArray(design.namedStyles) || !design.namedStyles.length || design.namedStyles.length > maxNamedPrintStyles) return false;
    for (const item of design.namedStyles) {
      if (!record(item) || Object.keys(item).length !== 3 || typeof item.id !== "string" || !/^style-(?:[1-9]|1[0-6])$/.test(item.id)
        || !validPrintStyleName(item.name) || ids.has(item.id) || names.has(item.name) || !validPrintDocumentStyle(item.style)) return false;
      ids.add(item.id); names.add(item.name);
    }
  }
  return !Object.hasOwn(design, "styleLinks") || record(design.styleLinks) && Object.keys(design.styleLinks).length > 0 &&
    Object.entries(design.styleLinks).every(([id, style]) => allowed(id) && typeof style === "string" && ids.has(style));
}

export function resolvedPrintFieldStyle(design: SalesOrderDesign, id: string): PrintDocumentStyle | undefined {
  const shared = design.namedStyles?.find(item => item.id === design.styleLinks?.[id])?.style;
  return shared ? { ...shared, ...design.fieldStyles?.[id] } : design.fieldStyles?.[id];
}
export function resolvedPrintFieldStyles(design?: SalesOrderDesign): PrintDocumentFieldStyles | undefined {
  if (!design?.styleLinks) return design?.fieldStyles;
  return { ...design.fieldStyles, ...Object.fromEntries(Object.keys(design.styleLinks).map(id => [id, resolvedPrintFieldStyle(design, id) ?? {}])) };
}
export function setLocalPrintStyle(design: SalesOrderDesign, id: string, style?: PrintDocumentStyle): SalesOrderDesign {
  const next = { ...design }, styles = { ...design.fieldStyles };
  if (style && Object.keys(style).length) styles[id] = style; else delete styles[id];
  if (Object.keys(styles).length) next.fieldStyles = styles; else delete next.fieldStyles;
  return next;
}
export function linkPrintStyle(design: SalesOrderDesign, id: string, styleId: string, preserveOnUnlink = true): SalesOrderDesign {
  const next = !styleId && design.styleLinks?.[id] && preserveOnUnlink
    ? setLocalPrintStyle(design, id, resolvedPrintFieldStyle(design, id)) : { ...design };
  const links = { ...design.styleLinks };
  if (styleId) links[id] = styleId; else delete links[id];
  if (Object.keys(links).length) next.styleLinks = links; else delete next.styleLinks;
  return next;
}
export function deleteNamedPrintStyle(design: SalesOrderDesign, styleId: string): SalesOrderDesign {
  let next = { ...design };
  for (const [id, linked] of Object.entries(design.styleLinks ?? {})) if (linked === styleId) next = linkPrintStyle(next, id, "");
  const styles = design.namedStyles?.filter(style => style.id !== styleId);
  if (styles?.length) next.namedStyles = styles; else delete next.namedStyles;
  return next;
}
export const sameNamedPrintStyles = (a: SalesOrderDesign, b: SalesOrderDesign) =>
  JSON.stringify(a.namedStyles ?? []) === JSON.stringify(b.namedStyles ?? []) &&
  JSON.stringify(Object.entries(a.styleLinks ?? {}).sort()) === JSON.stringify(Object.entries(b.styleLinks ?? {}).sort());
