import { printAreaMm, printPaperMargins, type PrintPaper } from "./salesOrderDesign";
export const minRunningHeaderMarginMm = 7;
export const maxRunningHeaderLength = 80;
const alignments = ["left", "center", "right"] as const;
export type RunningHeaderAlignment = typeof alignments[number];
export type PrintContinuationHeader = { text: string; align: RunningHeaderAlignment };
export const validRunningHeaderText = (text: unknown): text is string =>
  typeof text === "string" && !!text.length && text.length <= maxRunningHeaderLength
    && text === text.trim() && !/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/u.test(text);
export function validPrintContinuationHeader(value: unknown): value is PrintContinuationHeader {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2) return false;
  const header = value as Partial<PrintContinuationHeader>;
  return Object.hasOwn(value, "text") && Object.hasOwn(value, "align")
    && validRunningHeaderText(header.text) && alignments.includes(header.align!);
}
export function continuationHeaderLabel(header: PrintContinuationHeader | undefined, code: string, paper?: PrintPaper) {
  const documentLabel = runningDocumentLabel(code, paper);
  if (!header) return documentLabel;
  const maxPoints = Math.max(1, Math.floor(printAreaMm(paper).widthMm / 3.3));
  const budget = maxPoints - (documentLabel ? Array.from(documentLabel).length + 3 : 0);
  if (budget < 1) return documentLabel;
  const points = Array.from(header.text);
  const title = points.length > budget ? points.slice(0, budget - 1).join("").trimEnd() + "…" : header.text;
  return documentLabel ? title + " · " + documentLabel : title;
}
export function runningDocumentLabel(code: string, paper?: PrintPaper): string {
  const safe = code.replace(/[\p{C}\s]+/gu, " ").trim();
  if (!safe) return "";
  const points = Array.from("Belge No: " + safe);
  const limit = Math.min(80, Math.floor(printAreaMm(paper).widthMm / 3.3));
  return points.length > limit ? points.slice(0, limit - 1).join("") + "…" : points.join("");
}
// Encode every codepoint rather than placing the document's text in markup or CSS.
export const runningHeaderHtml = (label: string) => Array.from(label).map(char => "&#" + char.codePointAt(0) + ";").join("");
export function runningHeaderCss(label: string, paper: PrintPaper | undefined, align: RunningHeaderAlignment = "right"): string {
  if (!label) return "";
  const margin = printPaperMargins(paper);
  const content = Array.from(label).map(char => "\\" + char.codePointAt(0)!.toString(16) + " ").join("");
  return '@page{@top-' + align + '{content:"' + content + '";font:9pt Arial,sans-serif;color:#0A192F;vertical-align:middle;text-align:' + align + '}}' +
    '@page:first{@top-' + align + '{content:none}}' +
    '@media screen{[data-nx-preview-running-header]{position:absolute;top:0;left:' + margin.leftMm + 'mm;right:' + margin.rightMm
    + 'mm;height:' + margin.topMm + 'mm;align-content:center;text-align:' + align + ';white-space:nowrap;overflow:hidden;font:9pt Arial,sans-serif;color:#0A192F}}' +
    '@media print{[data-nx-preview-running-header]{display:none}}';
}
