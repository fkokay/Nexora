import { printPaperMargins, type PrintPaper } from "./salesOrderDesign";
import { runningHeaderHtml } from "./printRunningHeader";
import type { FulfillmentRow } from "./printFulfillmentDetail";

export const printPageBandKinds = ["header", "footer", "topMargin", "bottomMargin"] as const;
export type PrintPageBandKind = typeof printPageBandKinds[number];
export const printBandSources = { text: "Sabit metin", documentNo: "Belge numarası", documentDate: "Belge tarihi", customer: "Müşteri", company: "Firma unvanı" } as const;
type Source = keyof typeof printBandSources;
export type PrintBandCell = { source: Exclude<Source, "text"> } | { source: "text"; text: string };
export const printBandSlots = ["left", "center", "right"] as const;
type PageBandBody = { heightMm: number; cells: Partial<Record<typeof printBandSlots[number], PrintBandCell>> };
export const pageSubBandConditions = { always: "Her zaman", outstanding: "Kalan miktarı olan kalem varsa", fulfilled: "Tüm kalemlerin kalan miktarı sıfırsa" } as const;
export type PrintPageSubBand = PageBandBody & { when: keyof typeof pageSubBandConditions };
export const pageBandPrintOn = {
  withoutReportHeader: "Rapor başlığı bulunan sayfalar hariç",
  withoutReportFooter: "Rapor altlığı bulunan sayfalar hariç",
  withoutReportBands: "Rapor başlığı veya altlığı bulunan sayfalar hariç",
} as const;
type PageBandPrintOn = keyof typeof pageBandPrintOn;
export const isPageBandPrintOn = (value: unknown): value is PageBandPrintOn => typeof value === "string" && Object.hasOwn(pageBandPrintOn, value);
export type PrintPageBand = PageBandBody & { subBand?: PrintPageSubBand; printOn?: PageBandPrintOn };
export function pageBandPrintsOnPage(policy: string | null, sheet: Element) {
  if (!isPageBandPrintOn(policy)) return true;
  const hasBand = (key: "header" | "footer") =>
    sheet.querySelector(`:scope > [data-nx-report-band="${key}"], :scope > [data-nx-report-stack="${key}"]`) !== null;
  return !((policy !== "withoutReportFooter" && hasBand("header"))
    || (policy !== "withoutReportHeader" && hasBand("footer")));
}
export type PrintPageBands = Partial<Record<PrintPageBandKind, PrintPageBand>>;
export const printPageBandLabels: Record<PrintPageBandKind, string> = { header: "Sayfa başlığı", footer: "Sayfa altlığı", topMargin: "Üst kenar boşluğu", bottomMargin: "Alt kenar boşluğu" };
export const printPageBandCanvas = { header: "pageHeader", footer: "pageFooter", topMargin: "topMargin", bottomMargin: "bottomMargin" } as const;
export const printMarginBand = (kind: PrintPageBandKind) => kind === "topMargin" || kind === "bottomMargin";
export const minPageBandMm = 4;
export const maxPageBandMm = 16;
export const defaultPrintPageSubBand = (): PrintPageSubBand => ({ heightMm: minPageBandMm, when: "always", cells: { left: { source: "text", text: "Alt bant açıklaması" } } });
const pageBandHeight = (band?: PrintPageBand) => (band?.heightMm ?? 0) + (band?.subBand?.heightMm ?? 0);
export function pageSubBandVisible(band: PrintPageSubBand, rows?: readonly FulfillmentRow[]) {
  if (band.when === "always") return true;
  return !!rows?.length && (band.when === "outstanding" ? rows.some(row => row.remaining > 0) : rows.every(row => row.remaining === 0));
}
// Keep seven mm for any existing continuation mark or page counter, including if enabled later.
export const minimumPageBandMargins = (bands?: PrintPageBands) => {
  const top = pageBandHeight(bands?.header) + pageBandHeight(bands?.topMargin);
  const bottom = pageBandHeight(bands?.footer) + pageBandHeight(bands?.bottomMargin);
  return { topMm: top ? top + 8 : 0, bottomMm: bottom ? bottom + 8 : 0 };
};
function availablePageBandEdgeMm(kind: PrintPageBandKind, paper?: PrintPaper, bands?: PrintPageBands) {
  const margins = printPaperMargins(paper);
  const top = kind === "header" || kind === "topMargin";
  const neighbor = kind === "header" ? "topMargin" : kind === "topMargin" ? "header" : kind === "footer" ? "bottomMargin" : "footer";
  return (top ? margins.topMm : margins.bottomMm) - 8 - pageBandHeight(bands?.[neighbor]);
}
export function maxAvailablePageBandMm(kind: PrintPageBandKind, paper?: PrintPaper, bands?: PrintPageBands) {
  return Math.min(maxPageBandMm, availablePageBandEdgeMm(kind, paper, bands) - (bands?.[kind]?.subBand?.heightMm ?? 0));
}
export function maxAvailablePageSubBandMm(kind: PrintPageBandKind, paper?: PrintPaper, bands?: PrintPageBands) {
  return printMarginBand(kind) ? 0 : Math.min(maxPageBandMm, availablePageBandEdgeMm(kind, paper, bands) - (bands?.[kind]?.heightMm ?? 0));
}
export function samePageBands(a?: PrintPageBands, b?: PrintPageBands) {
  const body = (left?: PageBandBody, right?: PageBandBody) => left?.heightMm === right?.heightMm && printBandSlots.every(slot => {
    const c = left?.cells[slot], d = right?.cells[slot];
    return c?.source === d?.source && (c?.source !== "text" || d?.source === "text" && c.text === d.text);
  });
  return printPageBandKinds.every(kind => {
    const left = a?.[kind], right = b?.[kind];
    return body(left, right) && body(left?.subBand, right?.subBand) && left?.subBand?.when === right?.subBand?.when && left?.printOn === right?.printOn;
  });
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export const validPageBandText = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64 &&
  v === v.trim() && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u.test(v);
export function validPageBandCells(cells: unknown): cells is PrintPageBand["cells"] {
  return object(cells) && Object.keys(cells).length > 0 && Object.entries(cells).every(([slot, cell]) =>
    printBandSlots.includes(slot as typeof printBandSlots[number]) && object(cell) && typeof cell.source === "string"
    && Object.hasOwn(printBandSources, cell.source) && (cell.source === "text"
      ? Object.keys(cell).length === 2 && validPageBandText(cell.text) : Object.keys(cell).length === 1));
}
const validPageBandHeight = (height: unknown) => typeof height === "number" && Number.isInteger(height)
  && height >= minPageBandMm && height <= maxPageBandMm;
const validPageSubBand = (sub: unknown): sub is PrintPageSubBand => object(sub) && Object.keys(sub).length === 3
  && ["heightMm", "cells", "when"].every(key => Object.hasOwn(sub, key)) && validPageBandHeight(sub.heightMm)
  && validPageBandCells(sub.cells) && typeof sub.when === "string" && Object.hasOwn(pageSubBandConditions, sub.when);
export function validPageBands(value: unknown, paper?: PrintPaper): value is PrintPageBands {
  const validShape = object(value) && Object.keys(value).length > 0 && Object.entries(value).every(([key, band]) => {
    const kind = key as PrintPageBandKind;
    if (!printPageBandKinds.includes(kind) || !object(band) || !Object.hasOwn(band, "heightMm") || !Object.hasOwn(band, "cells")) return false;
    const hasSub = Object.hasOwn(band, "subBand");
    const hasPrintOn = Object.hasOwn(band, "printOn");
    return Object.keys(band).length === 2 + Number(hasSub) + Number(hasPrintOn) && validPageBandHeight(band.heightMm)
      && (!hasPrintOn || !printMarginBand(kind) && isPageBandPrintOn(band.printOn))
      && validPageBandCells(band.cells) && (!hasSub || !printMarginBand(kind) && validPageSubBand(band.subBand));
  });
  if (!validShape) return false;
  const required = minimumPageBandMargins(value as PrintPageBands), margins = printPaperMargins(paper);
  return required.topMm <= margins.topMm && required.bottomMm <= margins.bottomMm;
}
export function renderPageBands(bands: PrintPageBands | undefined, paper: PrintPaper | undefined,
  content: (source: Exclude<Source, "text">) => string | undefined, legacyHeader: boolean, legacyFooter: boolean, flush = false,
  fulfillmentRows?: readonly FulfillmentRow[], design = false) {
  if (!validPageBands(bands, paper)) return { css: "", markup: "" };
  const margins = printPaperMargins(paper);
  let css = "[data-nx-page-band]{position:absolute;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:2mm;overflow:hidden;pointer-events:none;font:8.5pt Arial,sans-serif;color:#0A192F;left:" + margins.leftMm + "mm;right:" + margins.rightMm + "mm}[data-nx-page-band]>span{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}[data-nx-page-band]>span:nth-child(2){text-align:center}[data-nx-page-band]>span:nth-child(3){text-align:right}";
  let markup = "";
  const cells = (band: PageBandBody) => printBandSlots.map(slot => {
    const cell = band.cells[slot];
    return "<span>" + runningHeaderHtml((cell?.source === "text" ? cell.text : cell ? content(cell.source) : "") ?? "") + "</span>";
  }).join("");
  for (const kind of printPageBandKinds) {
    const band = bands[kind];
    if (!band) continue;
    const outer = printMarginBand(kind);
    const top = kind === "header" || kind === "topMargin";
    const edge = top ? "top" : "bottom";
    const margin = top ? margins.topMm : margins.bottomMm;
    const inset = outer ? 7 : margin - band.heightMm - (flush ? 0 : 1);
    css += '[data-nx-page-band="' + kind + '"]{' + edge + ':' + inset + 'mm;height:' + band.heightMm + 'mm' + (outer ? '' : ';border-' + (top ? 'bottom' : 'top') + ':0.2mm solid #ccd3dc') + '}';
    const label = printPageBandLabels[kind], sub = band.subBand;
    const visible = sub && pageSubBandVisible(sub, fulfillmentRows);
    const printOn = band.printOn ? ' data-nx-page-band-print-on="' + band.printOn + '"' : "";
    markup += '<div data-nx-page-band="' + kind + '"' + printOn + ' aria-label="' + label + '">' + cells(band) + "</div>";
    if (sub && (visible || design)) {
      const key = kind + "Sub";
      css += '[data-nx-page-band="' + key + '"]{' + edge + ':' + (inset - sub.heightMm) + 'mm;height:' + sub.heightMm + 'mm' + (visible ? '' : ';opacity:.55') + '}';
      markup += '<div data-nx-page-band="' + key + '"' + printOn + ' aria-label="' + label + ' alt bandı"' + (visible ? "" : ' data-sub-band-inactive') + '>' + cells(sub) + "</div>";
    }
  }
  if ((bands.header || bands.topMargin) && legacyHeader) css += "[data-nx-preview-running-header]{height:7mm}";
  if ((bands.footer || bands.bottomMargin) && legacyFooter) css += "[data-nx-preview-page-number],[data-nx-preview-running-footer]{height:7mm}";
  return { css, markup };
}
