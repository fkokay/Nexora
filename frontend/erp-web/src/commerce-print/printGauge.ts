import { amountUnits, formatAmount } from "./printRowGrouping";
import { normalizePrintFormulaThreshold } from "./printVisibility";
import type { PrintRectangle } from "./salesOrderDesign";

export const printGaugeMeasures = { grandTotal: "Genel toplam", subtotal: "Ara toplam" } as const;
export type PrintGaugeMeasure = keyof typeof printGaugeMeasures;
export type PrintGauge = { id: string; type: "gauge"; position: PrintRectangle; measure: PrintGaugeMeasure; target: string; currency: string; color?: string };
export const defaultPrintGaugeColor = "#317764";
export const isPrintGaugeMeasure = (value: unknown): value is PrintGaugeMeasure =>
  typeof value === "string" && Object.hasOwn(printGaugeMeasures, value);
export const isPrintGaugeCurrency = (value: unknown): value is string => typeof value === "string" && /^[A-Z]{3}$/.test(value);
export const isPrintGaugeColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
export function normalizePrintGaugeTarget(input: string) {
  const result = normalizePrintFormulaThreshold(input);
  return result && result !== "0" && !result.startsWith("-") ? result : undefined;
}
export function validPrintGauge(item: Record<string, unknown>) {
  return isPrintGaugeMeasure(item.measure) && isPrintGaugeCurrency(item.currency)
    && typeof item.target === "string" && normalizePrintGaugeTarget(item.target) === item.target
    && (!Object.hasOwn(item, "color") || isPrintGaugeColor(item.color));
}

type GaugeRecord = { currency?: string; hasPrices?: boolean; formulaAmounts?: Partial<Record<PrintGaugeMeasure, number>> };
function targetUnits(value: string) {
  const [whole = "0", fraction = ""] = value.split(".");
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, "0"));
}
export function printGaugeData(item: PrintGauge, record: GaugeRecord) {
  if (!validPrintGauge(item)) return { state: "invalid" as const };
  if (!record.currency || record.hasPrices === false) return { state: "unavailable" as const };
  if (record.currency !== item.currency) return { state: "currency" as const };
  const actual = amountUnits(record.formulaAmounts?.[item.measure]);
  if (actual === null) return { state: "unavailable" as const };
  const target = targetUnits(item.target);
  const magnitude = (actual < 0n ? -actual : actual) * 10_000n;
  const percentHundredths = (magnitude * 2n + target) / (target * 2n) * (actual < 0n ? -1n : 1n);
  const arc = Number(percentHundredths < 0n ? 0n : percentHundredths > 10_000n ? 10_000n : percentHundredths) / 100;
  return { state: "ready" as const, actual: formatAmount(actual), target: formatAmount(target),
    ratio: "%" + formatAmount(percentHundredths * 100n), arc,
    above: actual > target, negative: actual < 0n };
}

export function renderPrintGauge(item: PrintGauge, record: GaugeRecord) {
  const result = printGaugeData(item, record);
  if (result.state === "invalid") return "";
  const title = printGaugeMeasures[item.measure] + " · Hedef göstergesi";
  if (result.state !== "ready") return '<div class="nx-print-gauge" data-gauge-unavailable="' + result.state + '"><strong>' + title + '</strong><small>'
    + (result.state === "currency" ? "Belge para birimi hedefle eşleşmiyor." : "Karşılaştırma için belge tutarı veya para birimi yok.") + '</small></div>';
  const color = item.color ?? defaultPrintGaugeColor;
  const path = "M 18,96 A 82,82 0 0 1 182,96";
  const angle = Math.PI + result.arc * Math.PI / 100;
  const point = [100 + 63 * Math.cos(angle), 96 + 63 * Math.sin(angle)].map(n => n.toFixed(3)).join(",");
  return '<div class="nx-print-gauge" data-gauge-ratio="' + result.ratio + '" role="group" aria-label="' + title + '"><strong>' + title + '</strong>'
    + '<div class="nx-print-gauge-art"><svg viewBox="0 0 200 102" aria-hidden="true"><path d="' + path + '" fill="none" stroke="#e2e8f0" stroke-width="14"/>'
    + (result.arc ? '<path data-gauge-arc d="' + path + '" pathLength="100" fill="none" stroke="' + color + '" stroke-width="14" stroke-dasharray="' + result.arc + ' 100"/>' : '')
    + '<path data-gauge-needle d="M100,96 L' + point + '" stroke="#0a192f" stroke-width="3.5" stroke-linecap="round"/><circle cx="100" cy="96" r="5" fill="#0a192f"/></svg>'
    + '<b>' + result.ratio + '</b></div><div class="nx-print-gauge-values"><span>Tutar: ' + result.actual + ' ' + item.currency + '</span>'
    + '<span>Hedef: ' + result.target + ' ' + item.currency + '</span></div>'
    + (result.above ? '<small>Hedef aşıldı.</small>' : result.negative ? '<small>Tutar sıfırın altında.</small>' : '') + '</div>';
}

export const printGaugeCss = '.nx-print-gauge{display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;gap:3px;box-sizing:border-box;height:100%;width:100%;overflow:hidden;padding:3px;background:white;color:#0a192f;font:8pt/1.25 Arial,sans-serif;text-align:center}'
  + '.nx-print-gauge>strong{font-size:9pt}.nx-print-gauge[data-gauge-unavailable]{display:flex;flex-direction:column;justify-content:center}'
  + '.nx-print-gauge-art{display:grid;min-height:0;grid-template-rows:minmax(0,1fr) auto;justify-items:center}.nx-print-gauge-art svg{display:block;width:100%;height:100%;min-height:0}.nx-print-gauge-art>b{font-size:11pt}'
  + '.nx-print-gauge-values{display:flex;flex-wrap:wrap;gap:2px 10px;justify-content:center;text-align:center}.nx-print-gauge>small{justify-self:center}';
