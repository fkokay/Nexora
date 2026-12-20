import { runningHeaderHtml } from "./printRunningHeader";
import { isPrintPageNumbering, type PrintPageNumbering } from "./printPageNumbering";
import { printAreaMm, printPaperMargins, type PrintPaper } from "./salesOrderDesign";

export const minRunningFooterMarginMm = 7;
export const maxRunningFooterLength = 80;
export const validRunningFooter = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= maxRunningFooterLength
    && value === value.trim() && !/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/u.test(value);

export function runningFooterLayout(value: unknown, paper: PrintPaper | undefined, numbering?: PrintPageNumbering) {
  const margins = printPaperMargins(paper);
  if (!validRunningFooter(value) || margins.bottomMm < minRunningFooterMarginMm) return undefined;
  const side = numbering === "left" ? "right" : "left";
  const widthMm = Math.floor(printAreaMm(paper).widthMm * (numbering === "center" ? 0.34 : isPrintPageNumbering(numbering) ? 0.52 : 1));
  // One line in a reserved margin box: allow for wide glyphs and leave room for the page counter.
  const maxPoints = Math.max(1, Math.floor(widthMm / 3.2));
  const points = Array.from(value);
  const label = points.length > maxPoints ? points.slice(0, maxPoints - 1).join("").trimEnd() + "…" : value;
  return { side, widthMm, margins, label } as const;
}

export function runningFooterCss(layout: ReturnType<typeof runningFooterLayout>) {
  if (!layout) return "";
  const { side, widthMm, margins, label } = layout;
  const content = Array.from(label).map(char => "\\" + char.codePointAt(0)!.toString(16) + " ").join("");
  const style = "font:8.5pt Arial,sans-serif;color:#0A192F;white-space:nowrap;overflow:hidden;text-align:" + side;
  return '@page{@bottom-' + side + '{content:"' + content + '";max-width:' + widthMm + 'mm;vertical-align:middle;' + style + '}}'
    + '@media screen{[data-nx-preview-running-footer]{position:absolute;pointer-events:none;bottom:0;width:' + widthMm
    + 'mm;' + side + ':' + margins[side === "left" ? "leftMm" : "rightMm"] + 'mm;height:' + margins.bottomMm
    + 'mm;align-content:center;' + style + '}}'
    + '@media print{[data-nx-preview-running-footer]{display:none}}';
}

export const runningFooterMarkup = (label: string) =>
  '<div data-nx-preview-running-footer>' + runningHeaderHtml(label) + '</div>';
