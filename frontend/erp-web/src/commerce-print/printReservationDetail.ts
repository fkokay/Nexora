import { pageBreakAttribute } from "./printPageBreaks";
import { runningHeaderHtml } from "./printRunningHeader";
import { validVatDetailText } from "./printVatDetail";

export type ReservationDetail = { title: string; newPage: boolean; scope: "all" | "reserved" };
export type ReservationRow = { number: number; code: string; unit: string; warehouse: string; ordered: number; reserved: number };
export const defaultReservationDetail = (): ReservationDetail => ({ title: "Stok Rezervasyonları", newPage: false, scope: "reserved" });
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
export function validReservationDetail(value: unknown): value is ReservationDetail {
  return object(value) && Object.keys(value).length === 3 && ["title", "newPage", "scope"].every(k => Object.hasOwn(value, k))
    && validVatDetailText(value.title) && typeof value.newPage === "boolean" && (value.scope === "all" || value.scope === "reserved");
}
const quantity = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const label = (value: unknown, max: number): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= max;
// Read only the supplied, authorized SalesOrderReads projection; fail rather than truncating a report.
export function readReservationRows(source: unknown[]): ReservationRow[] | undefined {
  if (source.length > 500) return undefined;
  const used = new Set<number>();
  const result: ReservationRow[] = [];
  for (const raw of source) {
    if (!object(raw)) return undefined;
    const { lineNumber, stockCode, unitCode, quantity: ordered, reservedQuantity: reserved, reservationWarehouseName: warehouse } = raw;
    if (typeof lineNumber !== "number" || !Number.isSafeInteger(lineNumber) || lineNumber <= 0 || used.has(lineNumber)
      || !label(stockCode, 120) || !label(unitCode, 80) || !quantity(ordered) || !quantity(reserved)
      || (warehouse != null && !label(warehouse, 200)) || (reserved > 0 && !label(warehouse, 200))) return undefined;
    used.add(lineNumber);
    result.push({ number: lineNumber, code: stockCode.trim(), unit: unitCode.trim(), warehouse: typeof warehouse === "string" ? warehouse.trim() : "", ordered, reserved });
  }
  return result;
}
export const hasReservationRows = (detail: ReservationDetail | undefined, rows?: readonly ReservationRow[]) =>
  !!detail && !!rows?.some(row => detail.scope === "all" || row.reserved > 0);
const formatted = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 6 });

export function renderReservationDetail(detail: ReservationDetail | undefined, rows?: readonly ReservationRow[], design = false): string {
  if (!validReservationDetail(detail) || !rows?.length) return "";
  const visible = detail.scope === "reserved" ? rows.filter(row => row.reserved > 0) : rows;
  if (!visible.length) return "";
  const marker = detail.newPage ? " " + pageBreakAttribute : "";
  const headers = ["Satır", "Stok", "Birim", "Depo", "Sipariş", "Rezerve"];
  return '<table class="nx-print-vat-detail" data-nx-reservation-detail' + marker +
    '><thead><tr><th colspan="6" scope="colgroup" data-vat-caption>' + runningHeaderHtml(detail.title) + '</th></tr><tr>' +
    headers.map((title, index) => '<th scope="col"' + (index === 0 || index >= 4 ? ' class="num"' : '') + '>' + title + '</th>').join("") +
    '</tr></thead><tbody>' + (design ? visible.slice(0, 1) : visible).map(row =>
      '<tr data-reservation-line="' + row.number + '"><td class="num">' + row.number + '</td>' +
      [row.code, row.unit, row.warehouse || "—"].map(value => "<td>" + runningHeaderHtml(value) + "</td>").join("") +
      [row.ordered, row.reserved].map(value => '<td class="num">' + formatted.format(value) + '</td>').join("") + '</tr>'
    ).join("") + '</tbody></table>';
}
