import { approvedReportSources, type ApprovedReportId, type SourcePreview, type SourceSelection } from "./approvedReportSources";

export type SourceFilter = { field: string; operator: "equals" | "greaterThan" | "lessThan"; value: string | number };
export type SourceSort = { field: string; direction: "asc" | "desc" };
export type SourceRule = { filter?: SourceFilter; sort?: SourceSort };
export type SourceRules = Partial<Record<ApprovedReportId, SourceRule>>;
const numericFields = new Set(["grandTotal", "lineNumber", "orderedQuantity", "reservedQuantity", "fulfilledQuantity", "remainingQuantity", "totalQuantity", "paymentTermDays", "subtotal", "discountTotal", "taxTotal"]);
export const isNumericSourceField = (field: string) => numericFields.has(field);
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const exactKeys = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const validFilter = (value: unknown, fields: string[]) => {
  if (!isRecord(value) || !exactKeys(value, ["field", "operator", "value"]) || typeof value.field !== "string" || !fields.includes(value.field)) return false;
  if (isNumericSourceField(value.field)) return typeof value.operator === "string" && ["equals", "greaterThan", "lessThan"].includes(value.operator) && typeof value.value === "number" && Number.isFinite(value.value) && Math.abs(value.value) <= 1e15;
  return value.operator === "equals" && typeof value.value === "string" && value.value.length > 0 && value.value.length <= 128 && !/[\u0000-\u001f\u007f]/.test(value.value);
};
const validSort = (value: unknown, fields: string[]) => isRecord(value) && exactKeys(value, ["field", "direction"]) && typeof value.field === "string" && fields.includes(value.field) && (value.direction === "asc" || value.direction === "desc");
export function validSourceRules(value: unknown, selection?: SourceSelection): value is SourceRules {
  if (!isRecord(value) || !selection || !Object.keys(value).length || Object.keys(value).length > approvedReportSources.length) return false;
  return Object.entries(value).every(([id, rule]) => {
    const fields = approvedReportSources.some(source => source.id === id) ? selection[id as ApprovedReportId] : undefined;
    if (!fields || !isRecord(rule) || !Object.keys(rule).length || Object.keys(rule).some(key => key !== "filter" && key !== "sort")) return false;
    return (!Object.hasOwn(rule, "filter") || validFilter(rule.filter, fields)) && (!Object.hasOwn(rule, "sort") || validSort(rule.sort, fields));
  });
}
export function sourceRulesKey(rules?: SourceRules) {
  return JSON.stringify(approvedReportSources.flatMap(source => rules?.[source.id] ? [[source.id, rules[source.id]!.filter ?? null, rules[source.id]!.sort ?? null]] : []));
}
export const sameSourceRules = (left?: SourceRules, right?: SourceRules) => sourceRulesKey(left) === sourceRulesKey(right);
function typedValue(value: unknown, field: string): string | number | null {
  if (value === null) return null;
  if (isNumericSourceField(field) ? typeof value === "number" && Number.isFinite(value) : typeof value === "string") return value as string | number;
  throw new Error("Kaynak alanının veri türü doğrulanamadı. Baskı engellendi.");
}
function matchesFilter(row: Record<string, unknown>, filter: SourceFilter) {
  const value = typedValue(row[filter.field], filter.field);
  if (value === null) return false;
  if (filter.operator === "equals") return value === filter.value;
  return filter.operator === "greaterThan" ? Number(value) > Number(filter.value) : Number(value) < Number(filter.value);
}
function compareRows(left: Record<string, unknown>, right: Record<string, unknown>, sort: SourceSort) {
  const a = typedValue(left[sort.field], sort.field), b = typedValue(right[sort.field], sort.field);
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  const comparison = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "tr-TR");
  return sort.direction === "desc" ? -comparison : comparison;
}
export function applySourceRules(preview: SourcePreview, rule?: SourceRule): SourcePreview {
  if (!rule || preview.truncated || preview.totalCount !== preview.rows.length) return preview;
  if (!validSourceRules({ [preview.source]: rule }, { [preview.source]: preview.columns })) throw new Error("Geçersiz kaynak filtresi veya sıralaması.");
  const rows = rule.filter ? preview.rows.filter(row => matchesFilter(row, rule.filter!)) : [...preview.rows];
  if (rule.sort) { rows.forEach(row => typedValue(row[rule.sort!.field], rule.sort!.field)); rows.sort((left, right) => compareRows(left, right, rule.sort!)); }
  return { ...preview, rows, totalCount: rows.length };
}
