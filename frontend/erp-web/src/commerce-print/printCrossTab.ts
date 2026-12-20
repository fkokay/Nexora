import { amountUnits, formatAmount, isPrintGroupField, printGroupFields, type PrintGroupField } from "./printRowGrouping";
import { isPrintChartMeasure, printChartMeasures, type PrintChartMeasure } from "./printChart";
import type { PrintRectangle } from "./salesOrderDesign";

export type PrintCrossTab = { id: string; type: "crossTab"; position: PrintRectangle; rowBy: PrintGroupField; measure: PrintChartMeasure;
  rowLimit: number; columnLimit: number; showTotals: boolean };
export function validPrintCrossTab(item: Record<string, unknown>) {
  return isPrintGroupField(item.rowBy) && isPrintChartMeasure(item.measure) && typeof item.showTotals === "boolean"
    && typeof item.rowLimit === "number" && Number.isInteger(item.rowLimit) && item.rowLimit >= 3 && item.rowLimit <= 10
    && typeof item.columnLimit === "number" && Number.isInteger(item.columnLimit) && item.columnLimit >= 2 && item.columnLimit <= 6;
}
type Row = { item: string; unit?: string; groupAmount?: number };
type CrossRecord = { lines: readonly Row[]; currency?: string; hasPrices?: boolean };
type Amount = { total: bigint; present: number; missing: number };
const zero = (): Amount => ({ total: 0n, present: 0, missing: 0 });
const add = (data: Amount, value: bigint | null) => {
  data.present++;
  if (value === null) data.missing++;
  else data.total += value;
};
const axis = (line: Row, field: PrintGroupField) => (field === "stockCode" ? line.item : line.unit ?? "").trim();
const opposite = (field: PrintGroupField): PrintGroupField => field === "stockCode" ? "unit" : "stockCode";
function chosenMembers(lines: readonly Row[], field: PrintGroupField, limit: number) {
  const keys = [...new Set(lines.map(line => axis(line, field)))].sort((a,b) => a.localeCompare(b,"tr",{ numeric:true }));
  const compressed = Math.max(0, keys.length - (limit - 1));
  const shown = keys.length > limit ? keys.slice(0, limit - 1) : keys;
  const order = new Map(shown.map((key,i) => [key,i]));
  const labels = shown.map(key => key || (field === "stockCode" ? "Stok kodu yok" : "Birimsiz"));
  if (keys.length > limit) labels.push("Diğer (" + compressed + ")");
  return { labels, index: (line: Row) => order.get(axis(line, field)) ?? shown.length };
}
export function printCrossTabData(item: PrintCrossTab, record: CrossRecord) {
  const row = chosenMembers(record.lines, item.rowBy, item.rowLimit);
  const column = chosenMembers(record.lines, opposite(item.rowBy), item.columnLimit);
  const cells = row.labels.map(() => column.labels.map(zero)), rowTotals = row.labels.map(zero), columnTotals = column.labels.map(zero);
  const grandTotal = zero();
  for (const line of record.lines) {
    const r = row.index(line), c = column.index(line);
    const value = item.measure === "lineCount" ? 1n : record.currency && record.hasPrices !== false ? amountUnits(line.groupAmount) : null;
    add(cells[r]![c]!, value); add(rowTotals[r]!, value); add(columnTotals[c]!, value); add(grandTotal, value);
  }
  return { rows:row.labels, columns:column.labels, cells, rowTotals, columnTotals, grandTotal };
}
const esc = (text: string) => text.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
export function renderPrintCrossTab(item: PrintCrossTab, record: CrossRecord, widthMm: number, heightMm?: number) {
  if (!validPrintCrossTab(item)) return "";
  const model = printCrossTabData(item, record);
  const currency = item.measure === "gross" && record.currency ? " · " + record.currency : "";
  const title = printGroupFields[item.rowBy] + " × " + printGroupFields[opposite(item.rowBy)] + " · " + printChartMeasures[item.measure] + currency;
  const start = '<div class="nx-print-cross-tab"';
  if (!record.lines.length) return start + ' data-cross-message><strong>' + esc(title) + '</strong><small>Çapraz tablo için sipariş satırı yok.</small></div>';
  const needsNote = model.grandTotal.missing > 0;
  const hasSpace = widthMm >= 17 + (model.columns.length + Number(item.showTotals)) * 9
    && (heightMm === undefined || heightMm >= 7 + (model.rows.length + 1 + Number(item.showTotals)) * 4 + (needsNote ? 4 : 0));
  if (!hasSpace) return start + ' data-cross-message><strong>' + esc(title) + '</strong><small>Çapraz tablo ayrılan alana sığmıyor. Bileşeni büyütün veya grup sınırını azaltın.</small></div>';
  const format = (value: Amount) => !value.present ? "—" : value.missing ? "…" :
    item.measure === "gross" ? formatAmount(value.total) : value.total.toLocaleString("tr-TR");
  const cell = (value: Amount, attributes = "") => '<td' + attributes + (value.missing ? ' data-cross-missing title="Değer eksik"' : "") + '>' + format(value) + '</td>';
  const headers = model.columns.map((label) => '<th scope="col" title="' + esc(label) + '">' + esc(label) + '</th>').join("");
  const rows = model.rows.map((label, i) => '<tr><th scope="row" title="' + esc(label) + '">' + esc(label) + '</th>'
    + model.cells[i]!.map(value => cell(value)).join("") + (item.showTotals ? cell(model.rowTotals[i]!, ' data-cross-row-total') : "") + '</tr>').join("");
  return start + '><strong>' + esc(title) + '</strong><table aria-label="Çapraz Tablo"><thead><tr><th scope="col">'
    + printGroupFields[item.rowBy] + '</th>' + headers + (item.showTotals ? '<th scope="col">Toplam</th>' : "") + '</tr></thead><tbody>'
    + rows + '</tbody>' + (item.showTotals ? '<tfoot><tr><th scope="row">Toplam</th>' + model.columnTotals.map(value => cell(value,' data-cross-column-total')).join("")
      + cell(model.grandTotal,' data-cross-grand') + '</tr></tfoot>' : '') + '</table>'
    + (needsNote ? '<small>… Değer eksik; etkilenen toplamlar hesaplanmadı.</small>' : '') + '</div>';
}
export const printCrossTabCss = '.nx-print-cross-tab{box-sizing:border-box;width:100%;height:100%;padding:2px;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:2px;background:white;color:#0a192f;overflow:hidden;font:8pt/1.15 Arial,sans-serif}'
  + '.nx-print-cross-tab>strong{font-size:9pt;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nx-print-cross-tab[data-cross-message]{display:flex;flex-direction:column;justify-content:center}'
  + '.nx-print-cross-tab table{width:100%;height:100%;margin:0;table-layout:fixed;border-collapse:collapse;font:inherit}.nx-print-cross-tab :is(th,td){border:.5pt solid #a2afbd;padding:1px 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nx-print-cross-tab th{text-align:left}.nx-print-cross-tab td{text-align:right}'
  + '.nx-print-cross-tab thead th:first-child{width:24%}.nx-print-cross-tab :is(th,[data-cross-row-total],tfoot td){background:#eef3f8;font-weight:600;print-color-adjust:exact;-webkit-print-color-adjust:exact}.nx-print-cross-tab td[data-cross-missing]{color:#8b3357}';
