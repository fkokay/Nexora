import { pageBreakAttribute } from "./printPageBreaks";
import { amountUnits, formatAmount, printGroups, printGroupFields, printSummaryFields, printSummaryOperations, printSummaryValue, type PrintGroupField, type PrintSummary } from "./printRowGrouping";
import { runningHeaderHtml } from "./printRunningHeader";
import { printAreaMm, type PrintPaper, type SalesOrderColumn } from "./salesOrderDesign";

export const verticalPrintFields = ["item", "quantity", "price", "total", "stockCode", "stockName", "unit", "discountPercent", "vatPercent", "taxAmount", "discountAmount"] as const satisfies readonly SalesOrderColumn[];
export type VerticalPrintField = typeof verticalPrintFields[number];
export const verticalTotalOptions = { none: "Kapalı", count: "Kalem sayısı", distinct: "Farklı stok sayısı",
  grandTotal: "Genel toplam", taxTotal: "KDV toplamı", discountTotal: "İskonto toplamı" } as const;
export type VerticalMoneySummary = "grandTotal" | "taxTotal" | "discountTotal";
export type VerticalPrint = {
  enabled: boolean; flow: "acrossOnly" | "acrossThenDown"; headerMm: number; detailMm: number;
  fields: VerticalPrintField[]; total: keyof typeof verticalTotalOptions; totalMm?: number;
};
export const defaultVerticalPrint: VerticalPrint = { enabled: true, flow: "acrossThenDown", headerMm: 30, detailMm: 35,
  fields: ["item", "quantity", "price", "total"], total: "count" };
export const verticalTotalWidthMm = 24;
export const minVerticalTotalWidthMm = 18;
export const maxVerticalTotalWidthMm = 80;
export const verticalSummaryWidthMm = (config: VerticalPrint) => config.total === "none" ? 0 : config.totalMm ?? verticalTotalWidthMm;
export function sameVerticalPrint(a?: VerticalPrint, b?: VerticalPrint) {
  if (!a || !b) return a === b;
  return a.enabled === b.enabled && a.flow === b.flow && a.headerMm === b.headerMm && a.detailMm === b.detailMm && a.total === b.total
    && a.totalMm === b.totalMm && a.fields.length === b.fields.length && a.fields.every((field, index) => field === b.fields[index]);
}
export const maxVerticalFields = 8;
const integer = (v: unknown, low: number, high: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= low && v <= high;
export function validVerticalPrint(v: unknown, paper?: PrintPaper): v is VerticalPrint {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const sized = Object.hasOwn(v, "totalMm");
  if (Object.keys(v).length !== 6 + Number(sized) || !["enabled","flow","headerMm","detailMm","fields","total"].every(k => Object.hasOwn(v, k))) return false;
  const row = v as VerticalPrint;
  return typeof row.enabled === "boolean" && (row.flow === "acrossOnly" || row.flow === "acrossThenDown")
    && integer(row.headerMm, 20, 80) && integer(row.detailMm, 24, 120) && typeof row.total === "string" && Object.hasOwn(verticalTotalOptions, row.total)
    && Array.isArray(row.fields) && row.fields.length >= 1 && row.fields.length <= maxVerticalFields && row.fields.includes("item")
    && row.fields.every(field => verticalPrintFields.includes(field)) && new Set(row.fields).size === row.fields.length
    && (!sized || integer(row.totalMm, minVerticalTotalWidthMm, maxVerticalTotalWidthMm))
    && (!row.enabled || row.headerMm + row.detailMm + verticalSummaryWidthMm(row) <= printAreaMm(paper).widthMm);
}
const esc = (value: string) => runningHeaderHtml(value);
type Line = { item: string; unit: string; groupAmount?: number };
export function renderVerticalPrint<T extends Line>({ config, paper, lines, currency, label, value, design, firstBreak,
  grouping, innerGrouping, summary, repeatGroupHeader, startGroupsOnNewPage, groupFooterHidden, amounts }: {
    config?: VerticalPrint; paper?: PrintPaper; lines: T[]; currency: string;
    label: (id: VerticalPrintField) => string; value: (line: T, id: VerticalPrintField) => string;
    design: boolean; firstBreak: boolean; grouping?: PrintGroupField; innerGrouping?: PrintGroupField; summary?: PrintSummary;
    repeatGroupHeader?: boolean; startGroupsOnNewPage?: boolean; groupFooterHidden?: boolean;
    amounts?: Partial<Record<VerticalMoneySummary, number>>;
  }): string {
  if (!config?.enabled || !validVerticalPrint(config, paper) || !lines.length) return "";
  const width = printAreaMm(paper).widthMm - config.headerMm;
  const capacity = Math.max(1, Math.floor(width / config.detailMm));
  const summaryWidth = verticalSummaryWidthMm(config);
  const finalCapacity = Math.max(1, Math.floor((width - summaryWidth) / config.detailMm));
  const groups = grouping ? printGroups(lines, grouping) : [{ label: "", lines: lines.map((line, index) => ({ line, index })), subtotal: null }];
  const nested = !!grouping && !!innerGrouping && grouping !== innerGrouping;
  const leaves = groups.flatMap((group, groupIndex) => {
    const subGroups = nested && innerGrouping ? printGroups(group.lines.map(row => row.line), innerGrouping) : [];
    if (!subGroups.length) return [{ group, groupIndex, inner: undefined as typeof subGroups[number] | undefined,
      leaf: group.lines, firstInner: true, lastInner: true }];
    return subGroups.map((inner, index) => ({ group, groupIndex, inner,
      leaf: inner.lines.map(row => group.lines[row.index]!), firstInner: index === 0, lastInner: index === subGroups.length - 1 }));
  });
  const money = config.total === "grandTotal" || config.total === "taxTotal" || config.total === "discountTotal";
  const total = config.total === "distinct" ? new Set(lines.map(line => line.item.trim()).filter(Boolean)).size : lines.length;
  const amount = money ? amountUnits(amounts?.[config.total as VerticalMoneySummary]) : null;
  const shownTotal = money ? amount === null || !currency ? "—" : `${formatAmount(amount)} ${currency}` : String(total);
  let result = "";
  for (const [leafIndex, { group, groupIndex, inner, leaf, firstInner, lastInner }] of leaves.entries()) {
    let start = 0;
    const finalGroup = leafIndex === leaves.length - 1;
    while (start < leaf.length) {
      const remaining = leaf.length - start;
      const take = finalGroup && config.total !== "none" && remaining > finalCapacity
        ? Math.min(capacity, remaining - 1) : Math.min(remaining, capacity);
      const columns = leaf.slice(start, start + take);
      const leafEnd = start + take === leaf.length;
      const groupEnd = lastInner && leafEnd;
      const showTotal = finalGroup && leafEnd && config.total !== "none";
      const newSheet = (!leafIndex && !start && firstBreak) || (!!result && config.flow === "acrossOnly")
        || (groupIndex > 0 && firstInner && start === 0 && startGroupsOnNewPage);
      const groupLabel = grouping && ((!start && firstInner) || repeatGroupHeader) ? esc(printGroupFields[grouping] + ": " + (group.label || "Belirtilmemiş")) : "";
      const innerLabel = inner && innerGrouping && (!start || repeatGroupHeader)
        ? esc(printGroupFields[innerGrouping] + ": " + (inner.label || "Belirtilmemiş")) : "";
      const innerTotal = inner && leafEnd && !groupFooterHidden ? '<div class="nx-print-vertical-group-total" data-nx-vertical-inner-total>Alt grup toplamı (KDV dahil): <strong>'
        + esc(inner.subtotal === null ? "-" : inner.subtotal + (currency ? " " + currency : "")) + "</strong></div>" : "";
      const totals = grouping && groupEnd && !groupFooterHidden ? '<div class="nx-print-vertical-group-total"' + (design ? ' data-editor-group-footer' : '') + '>Grup toplamı (KDV dahil): ' +
        esc(group.subtotal === null ? "—" : group.subtotal + (currency ? " " + currency : "")) +
        (summary ? '<span>' + esc(printSummaryOperations[summary.operation] + " · " + printSummaryFields[summary.field] + ": " +
          printSummaryValue(summary, group.lines.map(x => x.line), currency)) + '</span>' : "") + '</div>' : "";
      result += '<section data-nx-vertical-strip' + (newSheet ? ' ' + pageBreakAttribute + '="true"' : "") + '>'
        + (groupLabel ? '<div data-nx-vertical-group-head>' + groupLabel + '</div>' : "")
        + (innerLabel ? '<div data-nx-vertical-inner-head>' + innerLabel + '</div>' : "")
        + '<table style="width:' + (config.headerMm + columns.length * config.detailMm + (showTotal ? summaryWidth : 0)) + 'mm" aria-label="Dikey sipariş kalemleri">'
        + '<colgroup><col style="width:' + config.headerMm + 'mm">' + columns.map(() => '<col style="width:' + config.detailMm + 'mm">').join("")
        + (showTotal ? '<col style="width:' + summaryWidth + 'mm">' : "") + '</colgroup>'
        + '<thead><tr><th scope="col" data-nx-vertical-header>Alan</th>' + columns.map(({index}) =>
          '<th scope="col" data-nx-vertical-detail="' + (index + 1) + '">Kalem ' + (index + 1) + '</th>').join("")
        + (showTotal ? '<th scope="col" data-nx-vertical-total>Rapor özeti</th>' : "") + '</tr></thead><tbody>'
        + config.fields.map((id, n) => '<tr><th scope="row">' + esc(label(id)) + '</th>' + columns.map(({line}) =>
          '<td>' + esc(design ? "[" + label(id) + "]" : value(line, id) || "—") + '</td>').join("")
          + (showTotal && n === 0 ? '<td rowspan="' + config.fields.length + '" data-nx-vertical-summary' + (money ? ' data-nx-vertical-money' : '') + '><small>' +
            esc(verticalTotalOptions[config.total]) + '</small><strong>' + esc(shownTotal) + '</strong></td>' : "") + '</tr>').join("")
        + '</tbody></table>' + innerTotal + totals + '</section>';
      start += take;
    }
  }
  return result;
}
export const verticalPrintCss = `
[data-nx-vertical-strip]{break-inside:avoid;margin:0 0 3mm}
[data-nx-vertical-strip] table{table-layout:fixed;margin-top:0}
[data-nx-vertical-strip] :is(th,td){padding:1.2mm;line-height:1.24;vertical-align:top;font-size:9pt;border:1px solid #ccd3dc;overflow-wrap:anywhere}
[data-nx-vertical-strip] :is(thead,tbody th,[data-nx-vertical-summary]){background:#f8f9fa}
[data-nx-vertical-strip] [data-nx-vertical-summary] strong{display:block;margin-top:1mm}
[data-nx-vertical-group-head],[data-nx-vertical-inner-head],.nx-print-vertical-group-total{padding:1mm 1.2mm;color:var(--accent);font-weight:bold}
[data-nx-vertical-inner-head],[data-nx-vertical-inner-total]{padding-inline-start:3mm;background:#f8fafd}
.nx-print-vertical-group-total span{display:block;font-weight:normal}
`;
