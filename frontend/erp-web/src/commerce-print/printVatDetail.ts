import { pageBreakAttribute } from "./printPageBreaks";
import { runningHeaderHtml } from "./printRunningHeader";

export type PrintVatRow = { rate: number; taxableAmount: number; amount: number };
export type VatPrintSubBand = { text: string; when: "always" | "hasTax" | "zeroTax"; newPage: boolean };
export type VatPrintDetail = { title: string; newPage: boolean; subBand?: VatPrintSubBand };

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
export const validVatDetailText = (value: unknown): value is string => typeof value === "string" && value.length > 0
  && value.length <= 100 && value.trim() === value && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);
const validSubBand = (value: unknown): value is VatPrintSubBand => object(value) && Object.keys(value).length === 3
  && validVatDetailText(value.text) && (value.when === "always" || value.when === "hasTax" || value.when === "zeroTax")
  && typeof value.newPage === "boolean";
export const validVatPrintDetail = (value: unknown): value is VatPrintDetail => object(value)
  && validVatDetailText(value.title) && typeof value.newPage === "boolean" && (Object.hasOwn(value, "subBand")
    ? Object.keys(value).length === 3 && validSubBand(value.subBand) : Object.keys(value).length === 2);

// DocumentAmounts.vat is already authorized and rounded on the order document endpoint.
// Never backfill from order lines or emit a partial breakdown if the projection is invalid.
export function readPrintVatRows(value: unknown): PrintVatRow[] {
  if (!Array.isArray(value)) return [];
  const rates = new Set<number>();
  const rows: PrintVatRow[] = [];
  for (const row of value) {
    if (!object(row) || typeof row.rate !== "number" || !Number.isFinite(row.rate) || row.rate < 0 || row.rate > 100
      || rates.has(row.rate) || typeof row.taxableAmount !== "number" || !Number.isFinite(row.taxableAmount)
      || typeof row.amount !== "number" || !Number.isFinite(row.amount)) return [];
    rates.add(row.rate);
    rows.push({ rate: row.rate, taxableAmount: row.taxableAmount, amount: row.amount });
  }
  return rows;
}

const formatRate = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 4 });
const formatAmount = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const marker = (enabled: boolean) => enabled ? " " + pageBreakAttribute + '="true"' : "";
export function renderVatPrintDetail(detail: VatPrintDetail | undefined, rows: PrintVatRow[] | undefined, currency: string): string {
  if (!validVatPrintDetail(detail) || !rows?.length) return "";
  const esc = runningHeaderHtml, ccy = currency ? " " + esc(currency) : "";
  const table = '<table class="nx-print-vat-detail" data-nx-vat-detail' + marker(detail.newPage)
    + '><thead><tr><th data-vat-caption colspan="3" scope="colgroup">' + esc(detail.title)
    + '</th></tr><tr><th scope="col">KDV oranı</th><th class="num" scope="col">KDV matrahı</th><th class="num" scope="col">KDV tutarı</th></tr></thead><tbody>'
    + rows.map(row => '<tr data-vat-row><td>%' + formatRate.format(row.rate) + '</td><td class="num">' + formatAmount.format(row.taxableAmount)
      + ccy + '</td><td class="num">' + formatAmount.format(row.amount) + ccy + '</td></tr>').join("") + '</tbody></table>';
  const sub = detail.subBand;
  const taxed = rows.some(row => row.amount !== 0);
  // Resolve visibility before emitting any DOM node or page-break attribute.
  return table + (sub && (sub.when === "always" || (sub.when === "hasTax" ? taxed : !taxed))
    ? '<div class="nx-print-vat-sub-band" data-nx-vat-sub-band' + marker(sub.newPage) + '>' + esc(sub.text) + '</div>' : "");
}
