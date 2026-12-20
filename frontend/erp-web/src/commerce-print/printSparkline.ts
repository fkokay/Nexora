import { amountUnits, formatAmount } from "./printRowGrouping";
import type { PrintRectangle } from "./salesOrderDesign";

export const printSparklineMeasures = { gross: "Satır tutarı (KDV dahil)", tax: "Satır KDV tutarı" } as const;
export type PrintSparklineMeasure = keyof typeof printSparklineMeasures;
export type PrintSparkline = { id: string; type: "sparkline"; position: PrintRectangle; measure: PrintSparklineMeasure;
  pointLimit: number; highlights: boolean; color?: string };
export const defaultPrintSparklineColor = "#315b80";
export const isPrintSparklineMeasure = (value: unknown): value is PrintSparklineMeasure =>
  typeof value === "string" && Object.hasOwn(printSparklineMeasures, value);
export const isPrintSparklineColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
export function validPrintSparkline(item: Record<string, unknown>) {
  return isPrintSparklineMeasure(item.measure) && typeof item.pointLimit === "number" && Number.isInteger(item.pointLimit)
    && item.pointLimit >= 5 && item.pointLimit <= 60 && typeof item.highlights === "boolean"
    && (!Object.hasOwn(item, "color") || isPrintSparklineColor(item.color));
}

type SparklineRecord = { currency?: string; hasPrices?: boolean; lines: readonly { groupAmount?: number; lineTaxAmount?: number }[] };
export function printSparklineData(item: PrintSparkline, record: SparklineRecord) {
  const total = record.lines.length;
  const values = !record.currency || record.hasPrices === false ? [] : record.lines.slice(-item.pointLimit)
    .map(line => amountUnits(item.measure === "tax" ? line.lineTaxAmount : line.groupAmount));
  const available = values.filter((value): value is bigint => value !== null);
  const first = available[0];
  const min = first === undefined ? null : available.reduce((low, value) => value < low ? value : low, first);
  const max = first === undefined ? null : available.reduce((high, value) => value > high ? value : high, first);
  return { values, min, max, total, missing: values.length - available.length };
}
const esc = (value: string) => value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
export function renderPrintSparkline(item: PrintSparkline, record: SparklineRecord) {
  if (!validPrintSparkline(item)) return "";
  const data = printSparklineData(item, record);
  const title = printSparklineMeasures[item.measure] + " · Satır sırası" + (record.currency ? " · " + record.currency : "");
  const { min, max, values } = data;
  if (min === null || max === null) return '<div class="nx-print-sparkline" data-sparkline-unavailable><strong>' + esc(title) + '</strong><small>'
    + (data.total ? "Çizilecek sayısal değer yok." : "Gösterilecek sipariş satırı yok.") + '</small></div>';
  const y = (value: bigint) => min === max ? 22 : 5 + Number((max - value) * 340_000n / (max - min)) / 10_000;
  const x = (i: number) => values.length === 1 ? 120 : 7 + i * 226 / (values.length - 1);
  const path = values.map((value, i) => value === null ? "" : (i > 0 && values[i - 1] !== null ? "L" : "M")
    + x(i).toFixed(3) + "," + y(value).toFixed(3)).filter(Boolean).join(" ");
  const color = item.color ?? defaultPrintSparklineColor;
  const zero = min <= 0n && max >= 0n ? '<path data-spark-zero d="M7,' + y(0n) + ' H233" stroke="#9caabd" stroke-width=".65" vector-effect="non-scaling-stroke"/>' : "";
  const marked = values.map((value, i) => {
    if (value === null) return "";
    const isolated = (i === 0 || values[i - 1] === null) && (i === values.length - 1 || values[i + 1] === null);
    const role = item.highlights ? value === min && value === max ? "both" : value === min ? "min" : value === max ? "max" : "" : "";
    return role || isolated ? '<circle data-spark-marker="' + (role || "isolated") + '" cx="' + x(i).toFixed(3) + '" cy="' + y(value).toFixed(3)
      + '" r="2.5" fill="' + (role === "min" ? "#9a3551" : role === "max" ? "#1c775c" : color) + '"/>' : "";
  }).join("");
  const last = values.at(-1);
  return '<div class="nx-print-sparkline" role="group" aria-label="' + esc(title) + '"><strong>' + esc(title) + '</strong>'
    + '<svg viewBox="0 0 240 44" preserveAspectRatio="none" aria-hidden="true">' + zero
    + '<path data-spark-path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' + marked + '</svg>'
    + '<small>Son satır: ' + (last === undefined || last === null ? "—" : formatAmount(last)) + (item.highlights ? ' · En düşük: ' + formatAmount(min) + ' · En yüksek: ' + formatAmount(max) : '')
    + '</small>' + (data.total > values.length || data.missing ? '<small>' + (data.total > values.length ? 'Son ' + values.length + ' / ' + data.total + ' satır.' : '')
      + (data.missing ? ' ' + data.missing + ' satırda değer yok.' : '') + '</small>' : '') + '</div>';
}

export const printSparklineCss = '.nx-print-sparkline{display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;box-sizing:border-box;gap:3px;height:100%;width:100%;padding:3px;overflow:hidden;font:8pt/1.2 Arial,sans-serif;color:#0a192f;background:white}'
  + '.nx-print-sparkline>strong,.nx-print-sparkline>small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nx-print-sparkline>strong{font-size:9pt}'
  + '.nx-print-sparkline svg{display:block;width:100%;height:100%;min-height:0}.nx-print-sparkline[data-sparkline-unavailable]{display:flex;flex-direction:column;justify-content:center}';
