import { amountUnits, formatAmount, isPrintGroupField, type PrintGroupField } from "./printRowGrouping";
import type { PrintRectangle } from "./salesOrderDesign";

export const printChartMeasures = { gross: "Satır tutarı (KDV dahil)", lineCount: "Satır sayısı" } as const;
export type PrintChartMeasure = keyof typeof printChartMeasures;
export type PrintChart = { id: string; type: "chart"; position: PrintRectangle; groupBy: PrintGroupField; measure: PrintChartMeasure;
  maxCategories: number; color?: string };
export const isPrintChartMeasure = (value: unknown): value is PrintChartMeasure =>
  typeof value === "string" && Object.hasOwn(printChartMeasures, value);
export const isPrintChartColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
export const printDefaultChartColor = "#315b80";
export function validPrintChart(item: Record<string, unknown>) {
  return isPrintGroupField(item.groupBy) && isPrintChartMeasure(item.measure)
    && typeof item.maxCategories === "number" && Number.isInteger(item.maxCategories) && item.maxCategories >= 3 && item.maxCategories <= 8
    && (!Object.hasOwn(item, "color") || isPrintChartColor(item.color));
}
type ChartRecord = { lines: readonly { item: string; unit?: string; groupAmount?: number }[]; currency?: string; hasPrices?: boolean };
type Point = { label: string; amount: bigint };
type ChartData = { points: Point[]; omitted: number; unavailable?: "empty" | "amount" };
const magnitude = (amount: bigint) => amount < 0n ? -amount : amount;
export function printChartData(item: PrintChart, record: ChartRecord): ChartData {
  if (!record.lines.length) return { points: [], omitted: 0, unavailable: "empty" };
  if (item.measure === "gross" && (!record.currency || record.hasPrices === false)) return { points: [], omitted: 0, unavailable: "amount" };
  const groups = new Map<string, bigint>();
  for (const line of record.lines) {
    const label = (item.groupBy === "unit" ? line.unit ?? "" : line.item).trim();
    const amount = item.measure === "gross" ? amountUnits(line.groupAmount) : 1n;
    if (amount === null) return { points: [], omitted: 0, unavailable: "amount" };
    groups.set(label, (groups.get(label) ?? 0n) + amount);
  }
  const points = [...groups].map(([key, amount]) => ({ label: key || (item.groupBy === "unit" ? "Birimsiz" : "Stok kodu yok"), amount }));
  points.sort((a, b) => magnitude(a.amount) === magnitude(b.amount) ? a.label.localeCompare(b.label, "tr") : magnitude(a.amount) > magnitude(b.amount) ? -1 : 1);
  return { points: points.slice(0, item.maxCategories), omitted: Math.max(0, points.length - item.maxCategories) };
}
const esc = (value: string) => value.replace(/[&<>"']/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[x]!);
export function renderPrintChart(item: PrintChart, record: ChartRecord) {
  if (!validPrintChart(item)) return "";
  const data = printChartData(item, record);
  const title = (item.groupBy === "unit" ? "Birime göre" : "Stok koduna göre") + " · " + printChartMeasures[item.measure]
    + (item.measure === "gross" && record.currency ? " · " + record.currency : "");
  if (data.unavailable) return '<div class="nx-print-column-chart" data-chart-unavailable><strong>' + esc(title) + '</strong><small>'
    + (data.unavailable === "empty" ? "Grafik için sipariş satırı yok." : "Satır tutarı veya para birimi eksik; grafik çizilmedi.") + '</small></div>';
  const low = data.points.reduce((min, pt) => pt.amount < min ? pt.amount : min, 0n);
  const high = data.points.reduce((max, pt) => pt.amount > max ? pt.amount : max, 0n);
  const range = high - low || 1n;
  const percent = (value: bigint) => Number((high - value) * 1_000_000n / range) / 10_000;
  const zero = high === low ? 100 : percent(0n);
  const format = item.measure === "gross" ? formatAmount : (amount: bigint) => amount.toLocaleString("tr-TR");
  const shade = item.color ?? printDefaultChartColor;
  return '<div class="nx-print-column-chart" role="group" aria-label="' + esc(title) + '" style="--chart-color:' + shade + ';--chart-columns:' + data.points.length + ';--chart-zero:' + zero + '%">'
    + '<strong>' + esc(title) + '</strong><div class="nx-print-chart-columns">' + data.points.map(point => {
      const edge = high === low ? 100 : percent(point.amount);
      const label = esc(point.label), value = esc(format(point.amount));
      return '<div class="nx-print-chart-col" data-chart-label="' + label + '" data-chart-value="' + value + '">'
        + '<div class="nx-print-chart-plot" aria-hidden="true"><i class="nx-print-chart-zero"></i>'
        + '<i class="nx-print-chart-bar" style="top:' + Math.min(edge, zero) + '%;height:' + Math.abs(edge - zero) + '%"></i></div>'
        + '<b title="' + value + '">' + value + '</b><small title="' + label + '">' + label + '</small></div>';
    }).join("") + '</div>' + (data.omitted ? '<small>' + data.omitted + ' grup gösterilmedi.</small>' : '') + '</div>';
}

export const printChartCss = '.nx-print-column-chart{box-sizing:border-box;width:100%;height:100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:3px;padding:3px;font:8pt/1.2 Arial,sans-serif;color:#0a192f;background:white;overflow:hidden}'
  + '.nx-print-column-chart>strong{font-size:9pt;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nx-print-column-chart[data-chart-unavailable]{display:flex;flex-direction:column;justify-content:center}'
  + '.nx-print-chart-columns{min-height:0;display:grid;grid-template-columns:repeat(var(--chart-columns),minmax(0,1fr))}.nx-print-chart-col{min-width:0;display:grid;grid-template-rows:minmax(0,1fr) auto auto;text-align:center}'
  + '.nx-print-chart-plot{position:relative;min-height:0}.nx-print-chart-zero{position:absolute;left:0;right:0;top:min(var(--chart-zero),calc(100% - .5pt));border-top:.5pt solid #516077}'
  + '.nx-print-chart-bar{position:absolute;left:17%;right:17%;background:var(--chart-color);print-color-adjust:exact;-webkit-print-color-adjust:exact}'
  + '.nx-print-chart-col>:is(b,small){min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;padding:1px 2px}.nx-print-chart-col>small{font-size:7.5pt}';
