import { roundPrintPercent } from "./printMeasure";
import type { PrintRectangle, SalesOrderDesign } from "./salesOrderDesign";
import type { PrintToolboxItem } from "./printToolbox";

export type PrintPanel = { id: string; type: "panel"; position: PrintRectangle; members: string[]; border: boolean; fill?: string };
export const maxPanelMembers = 12;
export const isPrintPanelFill = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const isPrintPanelMemberId = (id: unknown): id is string => typeof id === "string" && /^(?:text-(?:[1-9]|1[0-9]|20)|tool-(?:[1-9]|1[0-2]))$/.test(id);
export function validPrintPanelOptions(panel: Record<string, unknown>) {
  return typeof panel.border === "boolean" && Array.isArray(panel.members) && panel.members.length <= maxPanelMembers
    && panel.members.every(isPrintPanelMemberId) && new Set(panel.members).size === panel.members.length
    && (!Object.hasOwn(panel, "fill") || isPrintPanelFill(panel.fill));
}
const epsilon = 0.00001;
export function panelContains(outer: PrintRectangle, inner: PrintRectangle) {
  return inner.x >= outer.x - epsilon && inner.y >= outer.y - epsilon
    && inner.x + inner.width <= outer.x + outer.width + epsilon && inner.y + inner.height <= outer.y + outer.height + epsilon;
}
export function panelMemberRects(design: SalesOrderDesign) {
  return new Map([
    ...(design.textBoxes ?? []).map(box => [box.id, box.position] as const),
    ...(design.toolbox ?? []).filter(item => item.type !== "panel" && item.type !== "pageInfo" && item.type !== "crossTab").map(item => [item.id, item.position] as const),
  ]);
}
export function validPrintPanelMembers(design: SalesOrderDesign) {
  const panels = design.toolbox?.filter(item => item.type === "panel") ?? [];
  if (!panels.length) return true;
  const used = new Set<string>(), rects = panelMemberRects(design);
  for (const panel of panels) for (const id of panel.members) {
    const rect = rects.get(id);
    if (!rect || used.has(id) || !panelContains(panel.position, rect)) return false;
    used.add(id);
  }
  return true;
}
export function prunePrintPanelMembers(design: SalesOrderDesign): SalesOrderDesign {
  if (!design.toolbox?.some(item => item.type === "panel")) return design;
  const rects = panelMemberRects(design);
  let changed = false;
  const toolbox = design.toolbox.map(item => {
    if (item.type !== "panel") return item;
    const members = item.members.filter(id => rects.has(id));
    if (members.length === item.members.length) return item;
    changed = true;
    return { ...item, members };
  });
  return changed ? { ...design, toolbox } : design;
}
export function changePrintPanel(design: SalesOrderDesign, panel: PrintPanel, requestedMove: boolean): SalesOrderDesign | null {
  const current = design.toolbox?.find(item => item.id === panel.id);
  if (!current || current.type !== "panel") return null;
  const moved = requestedMove && (panel.position.x !== current.position.x || panel.position.y !== current.position.y);
  if (moved && panel.members.some(id => design.lockedComponents?.includes(id))) return null;
  const dx = panel.position.x - current.position.x, dy = panel.position.y - current.position.y;
  const members = new Set(panel.members);
  const translate = <T extends { id: string; position: PrintRectangle }>(item: T): T =>
    moved && members.has(item.id) ? { ...item, position: { ...item.position, x: roundPrintPercent(item.position.x + dx), y: roundPrintPercent(item.position.y + dy) } } : item;
  const next = { ...design, toolbox: design.toolbox?.map((item): PrintToolboxItem => item.id === panel.id ? panel : translate(item)) };
  if (moved && design.textBoxes) next.textBoxes = design.textBoxes.map(translate);
  return validPrintPanelMembers(next) ? next : null;
}
