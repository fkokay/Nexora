import type { PrintRectangle } from "./salesOrderDesign";

export type PrintRichMark = "bold" | "italic" | "underline";
export type PrintRichRun = { text: string; bold?: true; italic?: true; underline?: true; color?: string };
export type PrintRichText = { id: string; type: "richText"; position: PrintRectangle; runs: PrintRichRun[] };
export const maxPrintRichRuns = 24;
export const maxPrintRichRunLength = 240;
export const maxPrintRichLength = 2000;
const marks = ["bold", "italic", "underline"] as const;
const keys = ["text", ...marks, "color"];
const disallowed = (text: string) => /[\p{Cc}\p{Zl}\p{Zp}]/u.test(text.replaceAll("\n", ""));
export const isPrintRichColor = (value: unknown): value is string => typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value);
export function sanitizePrintRichInput(input: string) {
  return input.replace(/\r\n?/g, "\n").replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, char => char === "\n" ? "\n" : "");
}

export function validPrintRichRuns(input: unknown): input is PrintRichRun[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > maxPrintRichRuns) return false;
  let length = 0;
  for (const run of input) {
    if (!run || typeof run !== "object" || Array.isArray(run) || !Object.hasOwn(run, "text")
      || Object.keys(run).some(key => !keys.includes(key))
      || typeof run.text !== "string" || run.text.length > maxPrintRichRunLength || disallowed(run.text)
      || marks.some(mark => Object.hasOwn(run, mark) && run[mark] !== true)
      || (Object.hasOwn(run, "color") && !isPrintRichColor(run.color))) return false;
    length += run.text.length;
    if (length > maxPrintRichLength) return false;
  }
  return true;
}
export function samePrintRichRuns(a: readonly PrintRichRun[], b: readonly PrintRichRun[]) {
  return a.length === b.length && a.every((run, i) => keys.every(key => run[key as keyof PrintRichRun] === b[i]?.[key as keyof PrintRichRun]));
}

type RichStyleChange = { toggle: PrintRichMark } | { color: string | undefined } | { split: true };
const segmenter = new Intl.Segmenter("tr", { granularity: "grapheme" });
// Offsets come from a textarea. Expand selected edges to grapheme boundaries.
export function changePrintRichRange(runs: readonly PrintRichRun[], index: number, start: number, end: number, change: RichStyleChange) {
  const run = runs[index];
  if (!run) return null;
  let lower = 0, upper = run.text.length;
  if (start < end) {
    const bounds = Array.from(segmenter.segment(run.text), item => item.index).concat(run.text.length);
    lower = bounds.filter(bound => bound <= start).at(-1) ?? 0;
    upper = bounds.find(bound => bound >= end) ?? run.text.length;
  }
  const selected = { ...run, text: run.text.slice(lower, upper) };
  if ("toggle" in change) {
    if (selected[change.toggle]) delete selected[change.toggle]; else selected[change.toggle] = true;
  } else if ("color" in change) {
    if (isPrintRichColor(change.color)) selected.color = change.color; else delete selected.color;
  }
  const before = lower > 0 ? [{ ...run, text: run.text.slice(0, lower) }] : [];
  const after = upper < run.text.length ? [{ ...run, text: run.text.slice(upper) }] : [];
  if ("split" in change && !before.length && !after.length) return null;
  const next = [...runs.slice(0, index), ...before, selected, ...after, ...runs.slice(index + 1)];
  return validPrintRichRuns(next) ? { runs: next, active: index + before.length } : null;
}
const esc = (text: string) => text.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
export function renderPrintRichText(runs: PrintRichRun[], pageEditor: boolean) {
  if (!validPrintRichRuns(runs)) return "";
  if (!runs.some(run => run.text)) return pageEditor ? '<div class="nx-print-rich-text"><span data-rich-placeholder>Zengin metin yazın</span></div>' : "";
  return '<div class="nx-print-rich-text">' + runs.map(run => {
    let text = esc(run.text);
    if (run.bold) text = "<b>" + text + "</b>";
    if (run.italic) text = "<i>" + text + "</i>";
    if (run.underline) text = "<u>" + text + "</u>";
    return '<span data-rich-run' + (run.color ? ' style="color:' + run.color + '"' : "") + '>' + text + '</span>';
  }).join("") + '</div>';
}
