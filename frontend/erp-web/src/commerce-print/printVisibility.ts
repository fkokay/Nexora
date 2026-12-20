import type { PrintableDocument } from "./commercePrint";
import { isSharedPrintFormulaId, printFormulaResult, type SharedPrintFormulaId } from "./printCalculatedFields";
import type { SalesOrderDesign } from "./salesOrderDesign";

const optionalPlacedFields = ["project", "deliveryDate"] as const;
export const printVisibilityGroups = [
  { data: "project", label: "Proje", present: "Proje varsa", absent: "Proje yoksa" },
  { data: "sourceQuote", label: "Kaynak teklif", present: "Tekliften geldiyse", absent: "Tekliften gelmediyse" },
  { data: "due", label: "Teslim tarihi", present: "Teslim tarihi varsa", absent: "Teslim tarihi yoksa" },
  { data: "cancelled", label: "İptal durumu", present: "Sipariş iptal edildiyse", absent: "Sipariş iptal edilmediyse" },
  { data: "lines", label: "Belge satırları", present: "Satır varsa", absent: "Satır yoksa" },
  { data: "draft", label: "Taslak durumu", present: "Sipariş taslaksa", absent: "Sipariş taslak değilse" },
] as const;
type Source = typeof printVisibilityGroups[number]["data"];
export const printFormulaVisibilityOptions = { positive: "Pozitifse", zero: "Sıfırsa", negative: "Negatifse",
  available: "Sonuç varsa", unavailable: "Sonuç yoksa" } as const;
type FormulaCondition = keyof typeof printFormulaVisibilityOptions;
export const printFormulaThresholdOperators = { gt: "Büyük (>)", gte: "Büyük veya eşit (≥)", eq: "Eşit (=)", lte: "Küçük veya eşit (≤)", lt: "Küçük (<)" } as const;
export type PrintFormulaThresholdOperator = keyof typeof printFormulaThresholdOperators;
type FormulaVisibilityRule = `${SharedPrintFormulaId}:${FormulaCondition}` | `${SharedPrintFormulaId}:${PrintFormulaThresholdOperator}:${string}`;
export type PrintVisibilityRule = `${Source}:${"present" | "absent"}` | FormulaVisibilityRule;
export const isPrintFormulaThresholdOperator = (value: unknown): value is PrintFormulaThresholdOperator =>
  typeof value === "string" && Object.hasOwn(printFormulaThresholdOperators, value);
const canonicalThreshold = (value: string) => value !== "-0" && /^-?(?:0|[1-9][0-9]{0,10})(?:\.[0-9]{0,3}[1-9])?$/.test(value);
export function normalizePrintFormulaThreshold(input: string): string | undefined {
  const value = input.trim().replace(/^−/, "-").replace(",", ".");
  if (value.length > 21 || !/^-?[0-9]+(?:\.[0-9]{1,4})?$/.test(value)) return undefined;
  const [integer = "0", fraction = ""] = value.replace(/^-/, "").split(".");
  const digits = integer.replace(/^0+(?=[0-9])/, ""), decimals = fraction.replace(/0+$/, "");
  const normalized = (value.startsWith("-") && (digits !== "0" || decimals) ? "-" : "") + digits + (decimals ? "." + decimals : "");
  return canonicalThreshold(normalized) ? normalized : undefined;
}
export function printFormulaVisibilityParts(value: unknown):
  [SharedPrintFormulaId, FormulaCondition] | [SharedPrintFormulaId, PrintFormulaThresholdOperator, string] | undefined {
  if (typeof value !== "string" || value.length > 36) return undefined;
  const parts = value.split(":");
  const [id, condition, amount] = parts;
  if (!isSharedPrintFormulaId(id)) return undefined;
  if (parts.length === 3 && isPrintFormulaThresholdOperator(condition) && amount && canonicalThreshold(amount)) return [id, condition, amount];
  return parts.length === 2 && condition && Object.hasOwn(printFormulaVisibilityOptions, condition)
    ? [id, condition as FormulaCondition] : undefined;
}
function scaledThreshold(value: string) {
  const [integer = "0", fraction = ""] = value.replace(/^-/, "").split(".");
  const amount = BigInt(integer) * 10_000n + BigInt(fraction.padEnd(4, "0"));
  return value.startsWith("-") ? -amount : amount;
}
const rules = new Set(printVisibilityGroups.flatMap(({ data }) => [data + ":present", data + ":absent"]));
export function isPrintVisibilityRule(value: unknown): value is PrintVisibilityRule {
  return typeof value === "string" && (rules.has(value) || !!printFormulaVisibilityParts(value));
}
export function supportsPrintVisibility(design: SalesOrderDesign, id: string) {
  return design.textBoxes?.some(box => box.id === id) === true
    || optionalPlacedFields.some(field => id === field && Object.hasOwn(design.pagePositions ?? {}, field));
}
export function supportsPrintVisibilityRule(design: SalesOrderDesign, id: string, rule: unknown): rule is PrintVisibilityRule {
  if (!supportsPrintVisibility(design, id) || !isPrintVisibilityRule(rule)) return false;
  const formula = printFormulaVisibilityParts(rule);
  return !formula || (design.textBoxes?.some(box => box.id === id) === true &&
    design.sharedFormulas?.some(field => field.id === formula[0]) === true);
}

export function validPrintVisibility(design: SalesOrderDesign, value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.length <= 22
    && entries.every(([id, rule]) => supportsPrintVisibilityRule(design, id, rule));
}
export function prunePrintVisibility(design: SalesOrderDesign): SalesOrderDesign {
  if (!design.visibilityRules) return design;
  const entries = Object.entries(design.visibilityRules).filter(([id]) => supportsPrintVisibility(design, id));
  if (entries.length === Object.keys(design.visibilityRules).length) return design;
  const next = { ...design };
  if (entries.length) next.visibilityRules = Object.fromEntries(entries);
  else delete next.visibilityRules;
  return next;
}
export function samePrintVisibility(a: SalesOrderDesign["visibilityRules"], b: SalesOrderDesign["visibilityRules"]) {
  const entries = Object.entries(a ?? {});
  return entries.length === Object.keys(b ?? {}).length && entries.every(([id, rule]) => b?.[id] === rule);
}
export function printComponentVisible(record: PrintableDocument, rule?: PrintVisibilityRule, sharedFormulas?: SalesOrderDesign["sharedFormulas"]) {
  if (!rule) return true;
  const formulaRule = printFormulaVisibilityParts(rule);
  if (formulaRule) {
    const [id, condition] = formulaRule;
    const definition = sharedFormulas?.find(field => field.id === id);
    if (!definition) return false;
    const result = printFormulaResult(record, definition.formula);
    if (condition === "unavailable") return result === null;
    if (!result) return false;
    if (formulaRule.length === 3) {
      const [, operator, threshold] = formulaRule;
      const left = result.percent ? result.scaled * 100n : result.scaled;
      const right = scaledThreshold(threshold);
      switch (operator) {
        case "gt": return left > right;
        case "gte": return left >= right;
        case "eq": return left === right;
        case "lte": return left <= right;
        case "lt": return left < right;
      }
    }
    if (condition === "available") return true;
    return condition === "positive" ? result.scaled > 0n : condition === "negative" ? result.scaled < 0n : result.scaled === 0n;
  }
  if (!rules.has(rule)) return false;
  const [key, when] = rule.split(":") as [Source, "present" | "absent"];
  const value = key === "cancelled" ? record.status === "Cancelled" : key === "draft" ? record.status === "Draft" : record[key];
  const present = typeof value === "string" ? value.trim().length > 0 : Array.isArray(value) ? value.length > 0 : value === true;
  return when === "present" ? present : !present;
}
