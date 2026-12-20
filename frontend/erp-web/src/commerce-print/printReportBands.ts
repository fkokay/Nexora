import type { FulfillmentRow } from "./printFulfillmentDetail";
import { pageBreakAttribute } from "./printPageBreaks";
import { printBandSlots, validPageBandCells, type PrintPageBand, type PrintBandCell } from "./printPageBands";
import { runningHeaderHtml } from "./printRunningHeader";

export type PrintReportBandKind = "header" | "footer";
export const reportSubBandConditions = { always: "Her zaman", outstanding: "Kalan miktarı olan kalem varsa", fulfilled: "Tüm kalemlerin kalan miktarı sıfırsa" } as const;
export type PrintReportSubBand = PrintPageBand & { when: keyof typeof reportSubBandConditions };
export type PrintReportBand = PrintPageBand & { newPage?: true; printAtBottom?: true; subBand?: PrintReportSubBand };
export type PrintReportBands = Partial<Record<PrintReportBandKind, PrintReportBand>>;
export const printReportBandKinds = ["header", "footer"] as const;
export const printReportBandLabels = { header: "Rapor başlığı", footer: "Rapor altlığı" } as const;
export const printReportSubBandCanvas = { header: "reportHeaderSub", footer: "reportFooterSub" } as const;
export const printReportBandCanvas = { header: "reportHeader", footer: "reportFooter" } as const;
export const printReportBandMin = 4;
export const printReportBandMax = 28;

export const defaultReportSubBand = (): PrintReportSubBand => ({ heightMm: 6, cells: { left: { source: "text", text: "Alt bant açıklaması" } }, when: "always" });
const validHeight = (height: unknown) => typeof height === "number" && Number.isInteger(height) && height >= printReportBandMin && height <= printReportBandMax;
export function validReportSubBand(value: unknown): value is PrintReportSubBand {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 3
    || !["heightMm", "cells", "when"].every(key => Object.hasOwn(value, key))) return false;
  const item = value as PrintReportSubBand;
  return validHeight(item.heightMm) && validPageBandCells(item.cells) && typeof item.when === "string" && Object.hasOwn(reportSubBandConditions, item.when);
}
export function reportSubBandVisible(band: PrintReportSubBand, fulfillmentRows?: FulfillmentRow[]) {
  if (band.when === "always") return true;
  return !!fulfillmentRows?.length && (band.when === "outstanding"
    ? fulfillmentRows.some(row => row.remaining > 0) : fulfillmentRows.every(row => row.remaining === 0));
}

export function validReportBands(value: unknown): value is PrintReportBands {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length === 0) return false;
  return Object.entries(value).every(([key, item]) => {
    if ((key !== "header" && key !== "footer") || !item || typeof item !== "object" || Array.isArray(item)
      || !Object.hasOwn(item, "heightMm") || !Object.hasOwn(item, "cells")) return false;
    const hasBreak = Object.hasOwn(item, "newPage"), hasSub = Object.hasOwn(item, "subBand"), hasBottom = Object.hasOwn(item, "printAtBottom");
    return Object.keys(item).length === 2 + Number(hasBreak) + Number(hasSub) + Number(hasBottom)
      && (!hasBreak || key === "footer" && item.newPage === true)
      && (!hasBottom || key === "footer" && item.printAtBottom === true)
      && (!hasSub || validReportSubBand(item.subBand)) && validHeight(item.heightMm)
      && validPageBandCells(item.cells);
  });
}

export function sameReportBands(a?: PrintReportBands, b?: PrintReportBands) {
  const cellsEqual = (left?: PrintPageBand, right?: PrintPageBand) => left?.heightMm === right?.heightMm && printBandSlots.every(slot => {
    const c = left?.cells[slot], d = right?.cells[slot];
    return c?.source === d?.source && (c?.source !== "text" || d?.source === "text" && c.text === d.text);
  });
  return printReportBandKinds.every(key => {
    const l = a?.[key], r = b?.[key];
    return cellsEqual(l, r) && l?.newPage === r?.newPage && l?.printAtBottom === r?.printAtBottom && cellsEqual(l?.subBand, r?.subBand)
      && l?.subBand?.when === r?.subBand?.when;
  });
}

export function renderReportBands(bands: PrintReportBands | undefined, content: (source: Exclude<PrintBandCell["source"], "text">) => string | undefined,
  fulfillmentRows?: FulfillmentRow[], design = false) {
  const resolve = (band: PrintPageBand) => printBandSlots.map(slot => {
    const cell = band.cells[slot];
    return cell?.source === "text" ? cell.text : cell ? content(cell.source) ?? "" : "";
  });
  const fragment = (cells: string[]) => cells.map(value => "<span>" + runningHeaderHtml(value) + "</span>").join("");
  const render = (key: PrintReportBandKind) => {
    const band = bands?.[key];
    if (!band) return "";
    const cells = resolve(band);
    const sub = band.subBand;
    const eligible = !!sub && reportSubBandVisible(sub, fulfillmentRows);
    const childCells = sub && (eligible || design) ? resolve(sub) : [];
    const hasParent = cells.some(text => text.trim());
    const hasChild = !!sub && (childCells.some(text => text.trim()) || design);
    if (!hasParent && !hasChild) return "";
    const marker = (band.newPage ? " " + pageBreakAttribute : "") + (band.printAtBottom ? " data-nx-report-at-bottom" : "");
    const parent = hasParent || design
      ? `<section data-nx-report-band="${key}"${hasChild ? "" : marker} aria-label="${printReportBandLabels[key]}" style="height:${band.heightMm}mm">${fragment(cells)}</section>` : "";
    if (!hasChild || !sub) return parent;
    const child = `<section data-nx-report-sub-band="${key}"${design && !eligible ? ' data-sub-band-inactive' : ""} aria-label="${printReportBandLabels[key]} alt bandı" style="height:${sub.heightMm}mm">${fragment(childCells)}</section>`;
    return `<section data-nx-report-stack="${key}"${marker}>${parent}${child}</section>`;
  };
  return validReportBands(bands) ? { header: render("header"), footer: render("footer") } : { header: "", footer: "" };
}
export const reportBandCss = '[data-nx-report-stack]{break-inside:avoid}:is([data-nx-report-band],[data-nx-report-sub-band]){display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;gap:2mm;break-inside:avoid;font:9pt Arial,sans-serif;color:#0a192f;overflow:hidden}'
  + ':is([data-nx-report-band],[data-nx-report-sub-band])>span{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}'
  + ':is([data-nx-report-band],[data-nx-report-sub-band])>span:nth-child(2){text-align:center}:is([data-nx-report-band],[data-nx-report-sub-band])>span:nth-child(3){text-align:right}'
  + '[data-sub-band-inactive]{opacity:.55}';
