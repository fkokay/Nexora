import { defaultPrintLayerIds, samePrintLayers } from "./printLayerOrder";
import type { SalesOrderDesign } from "./salesOrderDesign";

export const maxComponentGroups = 40;
export const exactPrintGroup = (group: readonly string[], selection: readonly string[]) =>
  group.length === selection.length && group.every(id => selection.includes(id));

export const samePrintGroups = (a?: readonly string[][], b?: readonly string[][]) =>
  (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((group, index) => samePrintLayers(group, b?.[index]));

export function validPrintGroups(design: SalesOrderDesign): boolean {
  const groups = design.componentGroups;
  if (!Array.isArray(groups) || !groups.length || groups.length > maxComponentGroups) return false;
  const eligible = new Set(defaultPrintLayerIds(design));
  const used = new Set<string>();
  return groups.every(group => Array.isArray(group) && group.length >= 2 && group.length <= eligible.size
    && group.every(id => typeof id === "string" && eligible.has(id) && !used.has(id) && !!used.add(id)));
}

function withGroups(design: SalesOrderDesign, groups: string[][]): SalesOrderDesign {
  const next = { ...design };
  if (groups.length) next.componentGroups = groups; else delete next.componentGroups;
  return next;
}

export function prunePrintGroups(design: SalesOrderDesign): SalesOrderDesign {
  if (!design.componentGroups) return design;
  const eligible = new Set(defaultPrintLayerIds(design));
  const groups = design.componentGroups.map(group => group.filter(id => eligible.has(id))).filter(group => group.length >= 2);
  return samePrintGroups(groups, design.componentGroups) ? design : withGroups(design, groups);
}

export function groupPrintComponents(design: SalesOrderDesign, selected: readonly string[]): SalesOrderDesign | null {
  const groups = [...(design.componentGroups ?? []), [...selected]];
  const next = withGroups(design, groups);
  return validPrintGroups(next) ? next : null;
}

export function ungroupPrintComponents(design: SalesOrderDesign, selected: readonly string[]): SalesOrderDesign | null {
  const groups = design.componentGroups ?? [];
  const next = groups.filter(group => !exactPrintGroup(group, selected));
  return next.length === groups.length ? null : withGroups(design, next);
}
