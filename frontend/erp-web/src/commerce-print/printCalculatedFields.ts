import { printSummaryValue, type PrintSummary } from "./printRowGrouping";
import type { PrintableDocument } from "./commercePrint";

export const printCalculations = {
  lineCount: "Satır sayısı",
  uniqueStockCount: "Farklı stok kodu sayısı",
  grossLineSum: "Satır toplamı (KDV dahil)",
  grossLineAverage: "Belge ortalaması (KDV dahil)",
} as const;
export type PrintCalculation = keyof typeof printCalculations;
export const isPrintCalculation = (value: unknown): value is PrintCalculation =>
  typeof value === "string" && Object.hasOwn(printCalculations, value);

const documentSummaries = {
  lineCount: { field: "rows", operation: "count" },
  uniqueStockCount: { field: "stockCode", operation: "distinctCount" },
  grossLineSum: { field: "gross", operation: "sum" },
  grossLineAverage: { field: "gross", operation: "average" },
} as const satisfies Record<PrintCalculation, PrintSummary>;

export function printCalculatedValue(record: PrintableDocument, calculation: PrintCalculation): string {
  const summary = documentSummaries[calculation];
  // Keep the existing empty-document sum; an empty average has no defined value.
  if (calculation === "grossLineSum" && record.hasPrices && record.currency && !record.lines.length) return "0 " + record.currency;
  return printSummaryValue(summary, record.lines, record.hasPrices ? record.currency : "");
}


export const printFormulaFields = { subtotal: "Ara toplam", discountTotal: "İskonto", taxTotal: "KDV", grandTotal: "Genel toplam" } as const;
export const printFormulaOperations = { add: "Topla (+)", subtract: "Çıkar (−)", percent: "Yüzde (ilk değer ÷ ikinci değer × 100)" } as const;
export type PrintFormulaField = keyof typeof printFormulaFields;
export type PrintFormulaOperation = keyof typeof printFormulaOperations;
export type PrintFormula = { left: PrintFormulaField; operation: PrintFormulaOperation; right: PrintFormulaField };
export const defaultPrintFormula: Readonly<PrintFormula> = { left: "subtotal", operation: "add", right: "taxTotal" };
export const isPrintFormulaField = (value: unknown): value is PrintFormulaField =>
  typeof value === "string" && Object.hasOwn(printFormulaFields, value);
export const isPrintFormulaOperation = (value: unknown): value is PrintFormulaOperation =>
  typeof value === "string" && Object.hasOwn(printFormulaOperations, value);
export function isPrintFormula(value: unknown): value is PrintFormula {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return Object.keys(item).length === 3 && ["left", "right", "operation"].every(key => Object.hasOwn(item, key))
    && isPrintFormulaField(item.left) && isPrintFormulaField(item.right) && isPrintFormulaOperation(item.operation);
}
export const printFormulaCaption = (text: string) => text.trim() || "Özel hesaplanan alan";
const fixed = new Intl.NumberFormat("en-US", { useGrouping: false, minimumFractionDigits: 4, maximumFractionDigits: 4 });
const precise = (input: number | undefined): bigint | null =>
  typeof input === "number" && Number.isFinite(input) && Math.abs(input) < 100_000_000_000
    ? BigInt(fixed.format(input).replace(".", "")) : null;
const abs = (value: bigint) => value < 0n ? -value : value;
function formatted(value: bigint, scale: bigint, digits: number) {
  const magnitude = abs(value);
  const fraction = String(magnitude % scale).padStart(digits, "0").replace(/0+$/, "");
  return (value < 0n ? "-" : "") + (magnitude / scale).toLocaleString("tr-TR") + (fraction ? "," + fraction : "");
}

// Visibility and formatting consume the same rounded value. Never interpret the display string.
export function printFormulaResult(record: PrintableDocument, formula: PrintFormula): { scaled: bigint; percent: boolean } | null {
  if (record.kind !== "sales-order" || !record.hasPrices || !isPrintFormula(formula)) return null;
  const left = precise(record.formulaAmounts?.[formula.left]), right = precise(record.formulaAmounts?.[formula.right]);
  if (left === null || right === null) return null;
  if (formula.operation === "percent") {
    if (!right) return null;
    const base = abs(right);
    const rounded = (abs(left) * 10_000n * 2n + base) / (base * 2n);
    return { scaled: (left < 0n) !== (right < 0n) ? -rounded : rounded, percent: true };
  }
  if (!record.currency) return null;
  return { scaled: formula.operation === "add" ? left + right : left - right, percent: false };
}

export function printFormulaValue(record: PrintableDocument, formula: PrintFormula): string {
  const result = printFormulaResult(record, formula);
  if (!result) return "—";
  return result.percent ? "%" + formatted(result.scaled, 100n, 2)
    : formatted(result.scaled, 10_000n, 4) + " " + record.currency;
}

export type SharedPrintFormulaId = `calc-${number}`;
export type SharedPrintFormula = { id: SharedPrintFormulaId; name: string; formula: PrintFormula };
export const maxSharedPrintFormulas = 24;
export const maxSharedPrintFormulaName = 80;
export const isSharedPrintFormulaId = (value: unknown): value is SharedPrintFormulaId =>
  typeof value === "string" && /^calc-[1-9][0-9]{0,5}$/.test(value);
export const validSharedPrintFormulaName = (value: unknown): value is string =>
  typeof value === "string" && !!value && value.trim() === value && value.length <= maxSharedPrintFormulaName && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
export function sharedPrintFormulaNameKey(value: string) {
  return Array.from(value, char => {
    if (char === "ı" || char === "ſ") return char;
    const upper = char.toUpperCase();
    return Array.from(upper).length === 1 ? upper : char;
  }).join("");
}
export function validSharedPrintFormulas(value: unknown): value is SharedPrintFormula[] {
  if (!Array.isArray(value) || value.length > maxSharedPrintFormulas) return false;
  const ids = new Set<string>(), names = new Set<string>();
  for (const field of value) {
    if (!field || typeof field !== "object" || Array.isArray(field)
      || Object.keys(field).length !== 3 || !["id", "name", "formula"].every(key => Object.hasOwn(field, key))
      || !isSharedPrintFormulaId(field.id) || !validSharedPrintFormulaName(field.name) || !isPrintFormula(field.formula)) return false;
    const name = sharedPrintFormulaNameKey(field.name);
    if (ids.has(field.id) || names.has(name)) return false;
    ids.add(field.id); names.add(name);
  }
  return true;
}

export function sameSharedPrintFormulas(left: readonly SharedPrintFormula[] = [], right: readonly SharedPrintFormula[] = []) {
  return left.length === right.length && left.every((field, i) => {
    const other = right[i];
    return !!other && field.id === other.id && field.name === other.name && samePrintFormula(field.formula, other.formula);
  });
}

export const samePrintFormula = (left?: PrintFormula, right?: PrintFormula) =>
  left?.left === right?.left && left?.right === right?.right && left?.operation === right?.operation;
