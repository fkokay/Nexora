import type { PrintTemplate } from "./commercePrint";
import { normalizePrintFormulaThreshold, printFormulaVisibilityParts, supportsPrintVisibilityRule } from "./printVisibility";

export const maxPrintSubtitleLength = 180;
export type PrintParameters = { subtitle?: string; thresholdInputs?: Record<string, string> };
export type PrintThresholdParameter = { key: string; label: string; defaultValue: string; percent: boolean; labelCount: number };
const thresholdKey = (id: string, threshold: string) => id + ":" + threshold;

export function printThresholdParameters(template: PrintTemplate): PrintThresholdParameter[] {
  const design = template.salesOrderDesign;
  if (!design?.visibilityRules) return [];
  const items = new Map<string, PrintThresholdParameter>();
  const invisible = new Set(design.invisibleComponents);
  for (const [id, rule] of Object.entries(design.visibilityRules)) {
    if (invisible.has(id) || !supportsPrintVisibilityRule(design, id, rule)) continue;
    const parts = printFormulaVisibilityParts(rule);
    if (parts?.length !== 3) continue;
    const [formulaId, , threshold] = parts;
    const formula = design.sharedFormulas?.find(field => field.id === formulaId);
    if (!formula) continue;
    const key = thresholdKey(formulaId, threshold);
    const item = items.get(key);
    if (item) item.labelCount++;
    else items.set(key, { key, label: formula.name, defaultValue: threshold, percent: formula.formula.operation === "percent", labelCount: 1 });
  }
  return [...items.values()];
}

export function invalidPrintThresholdInput(definitions: readonly PrintThresholdParameter[], inputs?: PrintParameters["thresholdInputs"]) {
  return !!inputs && definitions.some(item => Object.hasOwn(inputs, item.key) && normalizePrintFormulaThreshold(inputs[item.key] ?? "") === undefined);
}

export const hasSubtitleParameter = (template: PrintTemplate): boolean =>
  template.salesOrderDesign?.allowSubtitleParameter === true
  && !template.salesOrderDesign.hiddenFields?.includes("subtitle");

// The preview uses a copy; typed parameter values are never sent to template storage.
export function withPrintParameters(template: PrintTemplate, kind: string, parameters?: PrintParameters): PrintTemplate {
  if (kind !== "sales-order" || !parameters) return template;
  const text = parameters.subtitle;
  const output = hasSubtitleParameter(template) && typeof text === "string"
    && text.length <= maxPrintSubtitleLength && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)
    ? { ...template, subtitle: text.trim() } : template;
  const inputs = parameters.thresholdInputs, design = template.salesOrderDesign;
  if (!design?.visibilityRules || !inputs) return output;
  const definitions = printThresholdParameters(template);
  if (invalidPrintThresholdInput(definitions, inputs)) return output;
  const applied = new Map<string, string>();
  for (const item of definitions) {
    if (!Object.hasOwn(inputs, item.key)) continue;
    const amount = normalizePrintFormulaThreshold(inputs[item.key] ?? "");
    if (amount !== undefined && amount !== item.defaultValue) applied.set(item.key, amount);
  }
  if (!applied.size) return output;
  const visibilityRules = { ...design.visibilityRules };
  for (const [id, saved] of Object.entries(design.visibilityRules)) {
    const parts = printFormulaVisibilityParts(saved);
    if (parts?.length !== 3) continue;
    const [formulaId, op, baseline] = parts;
    const amount = applied.get(thresholdKey(formulaId, baseline));
    if (amount !== undefined) visibilityRules[id] = `${formulaId}:${op}:${amount}`;
  }
  return { ...output, salesOrderDesign: { ...design, visibilityRules } };
}
