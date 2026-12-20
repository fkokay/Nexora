import { printTableStyle, validStandaloneRowStyle, type RowStyle } from "./printRowsLayout";

export const printPaddingSides = ["Top", "Right", "Bottom", "Left"] as const;
export type PrintPaddingKey = `padding${typeof printPaddingSides[number]}Mm`;
export type PrintDocumentStyle = RowStyle & Partial<Record<PrintPaddingKey, number>>;
export type PrintDocumentFieldStyles = Record<string, PrintDocumentStyle>;
export const validPrintDocumentStyle = (raw: unknown): raw is PrintDocumentStyle => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const base = Object.fromEntries(Object.entries(raw).filter(([key]) =>
    !["fontPt", ...printPaddingSides.map(side => "padding" + side + "Mm")].includes(key)));
  return validStandaloneRowStyle(base) && Object.entries(raw).every(([key, value]) => {
    const font = key === "fontPt";
    if (!font && Object.hasOwn(base, key)) return true;
    return typeof value === "number" && Number.isFinite(value) && value >= (font ? 6 : 0)
      && value <= (font ? 32 : 12) && Number.isInteger(value * 4);
  });
};
export const hasVisiblePrintBox = (style?: RowStyle) => Boolean(style?.background || style?.edges?.length);

// The stylesheet is emitted only for validated field IDs and safe, typed styles.
export function printDocumentFieldStyleCss(styles?: PrintDocumentFieldStyles): string {
  if (!styles) return "";
  return Object.entries(styles).map(([id, style]) => {
    if (!/^[A-Za-z0-9-]+$/.test(id) || !validPrintDocumentStyle(style)) return "";
    const declarations = [printTableStyle(style), ...printPaddingSides.map(side => {
      const value = style[`padding${side}Mm`];
      return value === undefined ? "" : "padding-" + side.toLowerCase() + ":" + value + "mm";
    })].filter(Boolean).join(";");
    if (!declarations) return "";
    const attribute = '[data-print-field-style="' + id + '"]';
    // The extra selector specificity overrides the built-in document title size and accent.
    const selector = attribute + attribute + attribute;
    const vertical = style.vertical === "middle" ? "center" : style.vertical === "bottom" ? "end" : "start";
    const box = (style.vertical ? ";align-content:" + vertical + ";align-self:stretch" : "")
      + (hasVisiblePrintBox(style) ? ";print-color-adjust:exact;-webkit-print-color-adjust:exact" : "");
    const text = declarations.split(";").filter(value => /^(font-family|font-size|color|text-align|white-space):/.test(value)).join(";");
    return selector + "{" + declarations + box + "}" + (text ? selector + " > :is(p,small,span,b){" + text + "}" : "");
  }).join("");
}
