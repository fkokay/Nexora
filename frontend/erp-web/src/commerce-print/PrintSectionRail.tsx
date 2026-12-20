import { useState } from "react";
import type { CompactPrintViewport } from "./printCompactViewport";
import { maxAvailablePageBandMm, minPageBandMm, type PrintPageBandKind, type PrintPageBands } from "./printPageBands";
import { PrintSectionHeightGrip } from "./PrintSectionHeightGrip";
import { isPrintHeightSection, type PrintHeightSection, type PrintSectionHeights } from "./printSectionHeights";
import { printPaperMargins, type PrintPaper } from "./salesOrderDesign";
import "./print-section-rail.css";

const labels = {
  top: ["Üst boşluk", "Üst", "Üst"],
  topMargin: ["Üst kenar boşluğu bandı", "Üst K.", "Ü.K."],
  bottomMargin: ["Alt kenar boşluğu bandı", "Alt K.", "A.K."],
  title: ["Belge başlığı", "Başlık", "Baş"],
  identity: ["Belge bilgileri", "Bilgi", "Blg"],
  defaultRows: ["Standart satırlar", "Satır", "Sat"],
  tableRows: ["Satır bölümü", "Satır", "Sat"],
  freeRows: ["Serbest satır bölümü", "Serbest", "Srb"],
  freeHeader: ["Sütun başlıkları", "Sütun", "Süt"],
  groupHeader: ["Grup Başlığı", "Grup B.", "G.B."],
  groupFooter: ["Grup Altı", "Grup A.", "G.A."],
  pageHeader: ["Sayfa başlığı", "Sayfa B.", "S.B."],
  pageFooter: ["Sayfa altlığı", "Sayfa A.", "S.A."],
  fulfillmentDetail: ["Sevk durumu alt raporu", "Sevk", "Svk"],
  reservationDetail: ["Stok rezervasyonları alt raporu", "Rezervasyon", "Rez"],
  reportHeader: ["Rapor başlığı", "Rapor B.", "R.B."],
  reportFooter: ["Rapor altlığı", "Rapor A.", "R.A."],
  reportHeaderSub: ["Rapor başlığı alt bandı", "Alt B.", "A.B."],
  templateAppendix: ["Şablon eki", "Ek", "Ek"],
  reportFooterSub: ["Rapor altlığı alt bandı", "Alt A.", "A.A."],
  vatDetail: ["KDV alt raporu", "KDV", "KDV"],
  vatSub: ["KDV alt bandı", "Alt bant", "A.B."],
  vertical: ["Dikey bantlar", "Dikey", "Dk."],
  totals: ["Toplamlar", "Toplam", "Tpl"],
  footer: ["Alt bilgi", "Alt bilgi", "A.B."],
  bottom: ["Alt boşluk", "Alt", "Alt"],
} as const;
export type PrintCanvasBand = "groupHeader" | "groupFooter" | "pageHeader" | "pageFooter" | "topMargin" | "bottomMargin" | "reportHeader" | "reportFooter" | "reportHeaderSub" | "reportFooterSub" | "templateAppendix" | "vatDetail" | "vatSub" | "fulfillmentDetail" | "reservationDetail" | "vertical";
type Section = keyof typeof labels;
const isCanvasBand = (value: Section): value is PrintCanvasBand =>
  value === "groupHeader" || value === "groupFooter" || value === "pageHeader" || value === "pageFooter" || value === "topMargin" || value === "bottomMargin" || value === "reportHeader" || value === "reportFooter" || value === "reportHeaderSub" || value === "reportFooterSub" || value === "templateAppendix" || value === "vatDetail" || value === "vatSub" || value === "fulfillmentDetail" || value === "reservationDetail" || value === "vertical";
type Region = { section: Section; top: number; height: number; actualMm?: number };
const asPercent = (mm: number, paper: PrintPaper) => mm * 100 / paper.heightMm;

export function readPrintSectionRail(doc: Document, paper: PrintPaper): Region[] {
  const main = doc.querySelector("main");
  if (!main) return [];
  const pxPerMm = 96 / 25.4;
  const pageHeightPx = paper.heightMm * pxPerMm;
  const margins = printPaperMargins(paper);
  const contentTop = margins.topMm * pxPerMm, contentBottom = pageHeightPx - margins.bottomMm * pxPerMm;
  const origin = main.getBoundingClientRect().top;
  const match = (selector: string) => main.querySelector(selector);
  const table = match(":scope > table[data-editor-table]") ?? match("[data-editor-columns]")?.closest("table");
  const header = match(":scope > header");
  // The mandatory copy stamp follows the heading in print flow. It still belongs
  // to the heading band on the canvas and in the report tree.
  const copyStamp = header?.nextElementSibling?.matches("p.flag") ? header.nextElementSibling : null;
  const appendix = Array.from(main.querySelectorAll(":scope > [data-nx-report-appendix]"));
  const vertical = Array.from(main.querySelectorAll(":scope > [data-nx-vertical-strip]"));
  const freeTable = table?.classList.contains("nx-free-rows") ? table : null;
  const measures: [Section, Element | null | undefined][] = [
    ["topMargin", match(':scope > [data-nx-page-band="topMargin"]')],
    ["bottomMargin", match(':scope > [data-nx-page-band="bottomMargin"]')],
    ["pageHeader", match(':scope > [data-nx-page-band="header"]')],
    ["pageFooter", match(':scope > [data-nx-page-band="footer"]')],
    ["vatDetail", match(":scope > [data-nx-vat-detail]")],
    ["vatSub", match(":scope > [data-nx-vat-sub-band]")],
    ["fulfillmentDetail", match(":scope > [data-nx-fulfillment-detail]")],
    ["reservationDetail", match(":scope > [data-nx-reservation-detail]")],
    ["vertical", vertical[0]],
    ["reportHeader", match(':scope > [data-nx-report-band="header"], :scope > [data-nx-report-stack] > [data-nx-report-band="header"]')],
    ["reportFooter", match(':scope > [data-nx-report-band="footer"], :scope > [data-nx-report-stack] > [data-nx-report-band="footer"]')],
    ["reportHeaderSub", match(':scope > [data-nx-report-stack] > [data-nx-report-sub-band="header"]')],
    ["templateAppendix", appendix[0]],
    ["reportFooterSub", match(':scope > [data-nx-report-stack] > [data-nx-report-sub-band="footer"]')],
    ["title", header?.textContent?.trim() ? header : copyStamp],
    ["identity", match(":scope > .identity")],
    ["freeHeader", freeTable?.querySelector("[data-editor-row-header-band]")],
    ["groupHeader", match("[data-editor-group-header],[data-nx-vertical-group-head]")],
    ["groupFooter", match("[data-editor-group-footer]")],
    [freeTable ? "freeRows" : table?.hasAttribute("data-editor-table") ? "tableRows" : "defaultRows", freeTable ? freeTable.querySelector("[data-editor-row-band]") : table],
    ["totals", match(":scope > .totals")],
    ["footer", match("footer")],
  ];
  return measures.flatMap(([section, node]) => {
    if (!node || (!node.textContent?.trim() && section !== "pageHeader" && section !== "pageFooter" && section !== "topMargin" && section !== "bottomMargin")) return [];
    const rect = node.getBoundingClientRect();
    const pageBand = section === "pageHeader" || section === "pageFooter" || section === "topMargin" || section === "bottomMargin";
    const from = Math.max(pageBand ? 0 : contentTop, rect.top - origin);
    const bottom = section === "vertical" ? vertical.at(-1)!.getBoundingClientRect().bottom
      : section === "templateAppendix" ? appendix.at(-1)!.getBoundingClientRect().bottom
      : section === "title" && copyStamp ? Math.max(rect.bottom, copyStamp.getBoundingClientRect().bottom) : rect.bottom;
    const to = Math.min(pageBand ? pageHeightPx : contentBottom, bottom - origin);
    if (!rect.height) return [];
    return [{ section, top: from * 100 / pageHeightPx, height: Math.max(0, to - from) * 100 / pageHeightPx, actualMm: rect.height / pxPerMm }];
  }).sort((a, b) => a.top - b.top);
}

export function sectionGuidePositions(paper: PrintPaper, regions: readonly Region[]): number[] {
  const margins = printPaperMargins(paper);
  const visible = regions.filter(region => region.height > 0 && region.top < 100);
  const last = visible.at(-1);
  const edges = [
    asPercent(margins.topMm, paper),
    ...visible.flatMap(region => isCanvasBand(region.section) || region.section === "freeHeader" || region.section === "freeRows" ? [region.top, region.top + region.height] : [region.top]),
    ...(last ? [last.top + last.height] : []),
    asPercent(paper.heightMm - margins.bottomMm, paper),
  ].filter(value => Number.isFinite(value) && value > 0 && value < 100).sort((a, b) => a - b);
  // Measured table and margin boundaries may land a fraction of a pixel apart.
  return edges.reduce<number[]>((unique, value) => {
    const previous = unique.at(-1);
    if (previous === undefined || value - previous > 0.15) unique.push(value);
    return unique;
  }, []);
}
export function PrintSectionGuides({ paper, regions }: { paper: PrintPaper; regions: readonly Region[] }) {
  return <div className="nx-print-section-guides" aria-hidden="true">
    {sectionGuidePositions(paper, regions).map(top => <span key={top} style={{ top: top + "%" }} />)}
  </div>;
}

// The unassigned space still belongs to the design rail, not to the paper's measured bands.
export function sectionRailFills(regions: readonly Region[]): Region[] {
  const ordered = regions.filter(region => region.height > 0).slice().sort((a,b) => a.top - b.top);
  let end = 0;
  let section: Section = "top";
  const fills: Region[] = [];
  for (const region of ordered) {
    const start = Math.min(100, Math.max(0, region.top));
    if (start - end > 0.04) fills.push({ section, top: end, height: start - end });
    const bottom = Math.min(100, start + region.height);
    if (bottom > end) { end = bottom; section = region.section; }
  }
  if (100 - end > 0.04) fills.push({ section, top: end, height: 100 - end });
  return fills;
}

export function PrintSectionRail({ paper: physicalPaper, regions: physicalRegions, compact, onRows, rowsSelected, heightSettings, onRowsHeader, headerSelected, bands, selectedBand, onBandSelect, onBandHeight, rowHeights }: {
  paper: PrintPaper; regions: Region[]; compact?: CompactPrintViewport; onRows?: () => void; rowsSelected: boolean;
  onRowsHeader?: () => void; headerSelected?: boolean;
  rowHeights?: Partial<Record<"freeHeader" | "freeRows", { value: number; min: number; max: number; onChange: (height: number) => void }>>;
  bands?: PrintPageBands; selectedBand?: PrintCanvasBand | null; onBandSelect?: (band: PrintCanvasBand) => void;
  onBandHeight?: (band: PrintPageBandKind, height: number) => void;
  heightSettings?: { heights?: PrintSectionHeights; disabled: boolean; onChange: (section: PrintHeightSection, height: number) => void;
    onSelect: (section: PrintHeightSection) => void };
}) {
  const paper = compact ? { ...physicalPaper, heightMm: compact.heightMm } : physicalPaper;
  const regions = compact ? physicalRegions.map(region => {
    const lift = region.section === "pageFooter" || region.section === "bottomMargin" ? compact.hiddenMm : 0;
    return { ...region, top: (region.top * physicalPaper.heightMm - lift * 100) / paper.heightMm,
      height: region.height * physicalPaper.heightMm / paper.heightMm };
  }).filter(region => region.top < 100) : physicalRegions;
  const margins = printPaperMargins(paper);
  const [guide, setGuide] = useState<{ top: number; height: number } | null>(null);
  const heading = regions.find(region => region.section === "topMargin" || region.section === "pageHeader");
  const footing = regions.filter(region => region.section === "pageFooter" || region.section === "bottomMargin").at(-1);
  const lower = footing ? footing.top + footing.height : asPercent(paper.heightMm - margins.bottomMm, paper);
  const segments: Region[] = [
    { section: "top", top: 0, height: heading?.top ?? asPercent(margins.topMm, paper) },
    ...regions,
    { section: "bottom", top: lower, height: 100 - lower },
  ];
  return <><aside className="nx-print-section-rail" aria-label="Sayfa bölümleri">
    <div className="nx-print-rail-fills" aria-hidden="true">
      {sectionRailFills(segments).map(fill => <span key={fill.top} data-print-section={fill.section}
        style={{ top: fill.top + "%", height: fill.height + "%" }} />)}
    </div>
    <ul role="list">
      {segments.filter(region => region.height > 0).map(({ section, top, height }) => {
        const [name, short, compact] = labels[section];
        const label = <><span className="nx-print-strip-long" aria-hidden="true">{name}</span>
          <span className="nx-print-strip-short" aria-hidden="true">{short}</span>
          <span className="nx-print-strip-compact" aria-hidden="true">{compact}</span>
          <span className="nx-print-strip-mark" aria-hidden="true">•</span></>;
        const rowSection = section === "defaultRows" || section === "tableRows" || section === "freeRows";
        const band = isCanvasBand(section) ? section : section === "top" && !bands?.topMargin ? "topMargin"
          : section === "bottom" && !bands?.bottomMargin ? "bottomMargin" : undefined;
        const selectHeader = section === "freeHeader" ? onRowsHeader : undefined;
        const adjustHeight = heightSettings && !heightSettings.disabled && isPrintHeightSection(section) ? section : undefined;
        return <li key={section} data-print-section={section} style={{ top: top + "%", height: height + "%" }}
          title={name} aria-label={rowSection && onRows || selectHeader || adjustHeight || band && onBandSelect ? undefined : name}>
          {rowSection && onRows ? <button type="button" className="nx-print-rail-select" aria-label={name + " ayarlarını aç"}
            aria-pressed={rowsSelected} onClick={onRows}>{label}</button>
            : selectHeader ? <button type="button" className="nx-print-rail-select" aria-label={name + " ayarlarını aç"}
              aria-pressed={!!headerSelected} onClick={selectHeader}>{label}</button>
            : band && onBandSelect ? <button type="button" className="nx-print-rail-select" aria-label={name + " ayarlarını aç"}
              aria-pressed={selectedBand === band} onClick={() => onBandSelect(band)}>{label}</button>
            : adjustHeight && heightSettings ? <button type="button" className="nx-print-rail-select"
              aria-label={name + " ayarlarını aç"} onClick={() => heightSettings.onSelect(adjustHeight)}>{label}</button> : label}
        </li>;
      })}
    </ul>
    </aside>
    <div className="nx-print-band-resize-lines">
      {segments.filter(region => region.height > 0).map(({ section, top, height, actualMm }) => {
        const [name] = labels[section];
        const band = isCanvasBand(section) ? section : undefined;
        const kind = section === "pageHeader" ? "header" : section === "pageFooter" ? "footer"
          : section === "topMargin" || section === "bottomMargin" ? section : undefined;
        const topGrip = kind === "header" || kind === "bottomMargin";
        const bandHeight = kind ? bands?.[kind]?.heightMm : undefined;
        const bandMax = kind ? maxAvailablePageBandMm(kind, paper, bands) : 0;
        const adjustableBand = kind && bandHeight && bandMax > minPageBandMm && onBandHeight && !heightSettings?.disabled;
        const adjustHeight = heightSettings && !heightSettings.disabled && isPrintHeightSection(section) ? section : undefined;
        const rowHeight = section === "freeHeader" || section === "freeRows" ? rowHeights?.[section] : undefined;
        if (!adjustableBand && !adjustHeight && !rowHeight) return null;
        const visualHeight = height * paper.heightMm / 100;
        const adjustableHeight = actualMm ?? visualHeight;
        const followingContentHeight = Math.max(0, visualHeight - adjustableHeight);
        return <div key={section} className="nx-print-band-resize-line" data-print-resize-section={section}
          style={{ top: (topGrip ? top : top + height) + "%" }}>
          {rowHeight && <PrintSectionHeightGrip bandLabel={name} paperHeightMm={paper.heightMm}
            disabled={rowHeight.min >= rowHeight.max} value={rowHeight.value} actual={rowHeight.value} min={rowHeight.min} max={rowHeight.max}
            onChange={rowHeight.onChange} onSelect={() => (section === "freeHeader" ? onRowsHeader : onRows)?.()}
            onGuide={value => setGuide(value === null ? null : { top: top + asPercent(value, paper), height: value })} />}
          {adjustableBand && <PrintSectionHeightGrip bandLabel={name} paperHeightMm={paper.heightMm}
            disabled={false} value={bandHeight} actual={bandHeight} min={minPageBandMm} max={bandMax}
            edge={topGrip ? "top" : "bottom"}
            onChange={value => onBandHeight(kind, value)}
            onSelect={() => band && onBandSelect?.(band)}
            onGuide={value => setGuide(value === null ? null : { top: topGrip
              ? top + height - asPercent(value, paper) : top + asPercent(value, paper), height: value })} />}
          {adjustHeight && heightSettings && <PrintSectionHeightGrip section={adjustHeight} paperHeightMm={paper.heightMm}
            disabled={heightSettings.disabled} value={heightSettings.heights?.[adjustHeight] ?? 0}
            actual={adjustableHeight}
            onChange={value => heightSettings.onChange(adjustHeight, value)}
            onSelect={() => heightSettings.onSelect(adjustHeight)}
            onGuide={value => setGuide(value === null ? null : { top: Math.min(100,
              top + asPercent(value + followingContentHeight, paper)), height: value })} />}
        </div>;
      })}
    {guide && <div className="nx-print-section-height-guide" aria-hidden="true" style={{ top: guide.top + "%" }}>
      <span>{guide.height ? guide.height + " mm" : "Otomatik"}</span>
    </div>}
    </div>
  </>;
}
