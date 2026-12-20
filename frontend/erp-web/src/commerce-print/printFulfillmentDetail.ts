import { pageBreakAttribute } from "./printPageBreaks";
import { runningHeaderHtml } from "./printRunningHeader";
import { validVatDetailText } from "./printVatDetail";

export type FulfillmentDetail = { title: string; newPage: boolean; scope: "all" | "outstanding" };
export type FulfillmentRow = { number: number; code: string; unit: string; ordered: number; delivered: number; remaining: number };
export const defaultFulfillmentDetail = (): FulfillmentDetail => ({ title: "Sipariş sevk durumu", newPage: false, scope: "all" });
export const fulfillmentDetailAttribute = "data-nx-fulfillment-detail";
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
export function validFulfillmentDetail(value: unknown): value is FulfillmentDetail {
  return object(value) && Object.keys(value).length === 3 && ["title", "newPage", "scope"].every(key => Object.hasOwn(value, key))
    && validVatDetailText(value.title) && typeof value.newPage === "boolean" && (value.scope === "all" || value.scope === "outstanding");
}
const validQuantity = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;

// Consume the existing tenant-scoped sales document line projection only. These are base units,
// never the entered sales unit. Incomplete data cannot be silently treated as zero or partly printed.
export function readFulfillmentRows(source: unknown[]): FulfillmentRow[] | undefined {
  const seen = new Set<number>();
  const result: FulfillmentRow[] = [];
  for (const raw of source) {
    if (!object(raw)) return undefined;
    const { lineNumber, stockCode, unitCode, quantity, deliveredQuantity, remainingQuantity } = raw;
    if (typeof lineNumber !== "number" || !Number.isSafeInteger(lineNumber) || lineNumber <= 0 || seen.has(lineNumber)
      || typeof stockCode !== "string" || !stockCode.trim() || typeof unitCode !== "string" || !unitCode.trim()
      || !validQuantity(quantity) || !validQuantity(deliveredQuantity) || !validQuantity(remainingQuantity)) return undefined;
    seen.add(lineNumber);
    result.push({ number: lineNumber, code: stockCode.trim(), unit: unitCode.trim(),
      ordered: quantity, delivered: deliveredQuantity, remaining: remainingQuantity });
  }
  return result;
}
const formatter = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 6 });
export function renderFulfillmentDetail(detail: FulfillmentDetail | undefined, rows: FulfillmentRow[] | undefined, design = false): string {
  if (!validFulfillmentDetail(detail) || !rows?.length) return "";
  const visible = detail.scope === "outstanding" ? rows.filter(row => row.remaining > 0) : rows;
  if (!visible.length) return "";
  const marker = detail.newPage ? " " + pageBreakAttribute : "";
  const headers = ["Satır", "Stok / Hizmet", "Birim", "Sipariş", "Sevk edilen", "Kalan"];
  return `<table class="nx-print-vat-detail" ${fulfillmentDetailAttribute}${marker}><thead><tr><th colspan="6" scope="colgroup" data-vat-caption>${runningHeaderHtml(detail.title)}</th></tr>
    <tr>${headers.map((title, index) => `<th scope="col"${index !== 1 && index !== 2 ? ' class="num"' : ""}>${title}</th>`).join("")}</tr></thead><tbody>
    ${(design ? visible.slice(0, 1) : visible).map(row => `<tr data-fulfillment-line="${row.number}"><td class="num">${row.number}</td><td>${runningHeaderHtml(row.code)}</td><td>${runningHeaderHtml(row.unit)}</td>${[row.ordered, row.delivered, row.remaining].map(value => `<td class="num">${formatter.format(value)}</td>`).join("")}</tr>`).join("")}
    </tbody></table>`;
}
