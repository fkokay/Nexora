import { defaultPrintMargins, defaultPrintPaper, isPrintPaper, maximumPrintMarginMm, minimumPrintableMm, printMarginKeys, printPaperMargins, type PrintMargins, type PrintPaper } from "./salesOrderDesign";

export type PrintMarginSide = keyof PrintMargins;
export const printMarginAxes = {
  topMm: { axis: "y", sign: 1, opposite: "bottomMm" },
  rightMm: { axis: "x", sign: -1, opposite: "leftMm" },
  bottomMm: { axis: "y", sign: -1, opposite: "topMm" },
  leftMm: { axis: "x", sign: 1, opposite: "rightMm" },
} as const;

export function printMarginMax(paper: PrintPaper, side: PrintMarginSide) {
  const { axis, opposite } = printMarginAxes[side];
  const span = axis === "x" ? paper.widthMm : paper.heightMm;
  return Math.min(maximumPrintMarginMm, span - printPaperMargins(paper)[opposite] - minimumPrintableMm);
}

export function clampPrintMargin(paper: PrintPaper, side: PrintMarginSide, value: number) {
  return Math.max(0, Math.min(printMarginMax(paper, side), Math.round(value)));
}

export function normalizePrintPaper(paper: PrintPaper): PrintPaper | undefined {
  const normalized = { ...paper };
  if (normalized.margins && printMarginKeys.every(key => normalized.margins?.[key] === defaultPrintMargins[key])) delete normalized.margins;
  return !normalized.margins && normalized.widthMm === defaultPrintPaper.widthMm && normalized.heightMm === defaultPrintPaper.heightMm ? undefined : normalized;
}

export function updatePrintMargin(paper: PrintPaper, side: PrintMarginSide, value: number): PrintPaper | undefined {
  const next = { ...paper, margins: { ...printPaperMargins(paper), [side]: value } };
  // Fallback to the unchanged paper rather than clearing it if given an invalid measurement.
  return normalizePrintPaper(isPrintPaper(next) ? next : paper);
}
