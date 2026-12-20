import { printPaperMargins, type PrintPaper } from "./salesOrderDesign";

export const pageNumberOptions = { left: "Alt sol", center: "Alt orta", right: "Alt sağ" } as const;
export type PrintPageNumbering = keyof typeof pageNumberOptions;
export const minPageNumberMarginMm = 7;
export const isPrintPageNumbering = (value: unknown): value is PrintPageNumbering =>
  typeof value === "string" && Object.hasOwn(pageNumberOptions, value);

export function printPageNumberCss(numbering: PrintPageNumbering | undefined, paper: PrintPaper | undefined) {
  if (!isPrintPageNumbering(numbering)) return "";
  const margins = printPaperMargins(paper);
  return `@page{@bottom-${numbering}{content:"Sayfa " counter(page) " / " counter(pages);font:9pt Arial,sans-serif;color:#0A192F;text-align:${numbering};vertical-align:middle}}` +
    `@media screen{[data-nx-preview-page-number]{position:absolute;left:${margins.leftMm}mm;right:${margins.rightMm}mm;bottom:0;height:${margins.bottomMm}mm;align-content:center;text-align:${numbering};font:9pt Arial,sans-serif;color:#0A192F}}` +
    `@media print{[data-nx-preview-page-number]{display:none}}`;
}


export const printPageInfoFormats = {
  page: "Sayfa numarası",
  pageTotal: "Sayfa numarası / toplam sayfa",
  total: "Toplam sayfa sayısı",
} as const;
export type PrintPageInfoFormat = keyof typeof printPageInfoFormats;
export const isPrintPageInfoFormat = (value: unknown): value is PrintPageInfoFormat =>
  typeof value === "string" && Object.hasOwn(printPageInfoFormats, value);

export function printPlacedPageInfo(format: PrintPageInfoFormat, page: number, total: number) {
  return format === "page" ? "Sayfa " + page : format === "total" ? "Toplam sayfa: " + total : "Sayfa " + page + " / " + total;
}
