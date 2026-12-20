import type { SalesOrderDesign } from "./salesOrderDesign";

export const printLayerActions = ["back", "backward", "forward", "front"] as const;
export type PrintLayerAction = typeof printLayerActions[number];
const safeId = /^[A-Za-z][A-Za-z0-9-]{0,39}$/;
export function defaultPrintLayerIds(design: SalesOrderDesign): string[] {
  return [
    ...(design.shapes ?? []).filter(shape => !shape.totalAnchor).map(shape => shape.id),
    ...Object.keys(design.pagePositions ?? {}).filter(id => id !== "copyStatus"),
    ...(design.textBoxes ?? []).map(box => box.id),
    ...(design.toolbox ?? []).map(item => item.id),
  ].filter(id => safeId.test(id));
}

export function readPrintLayers(design: SalesOrderDesign): string[] {
  const base = defaultPrintLayerIds(design);
  const custom = (design.layerOrder ?? []).filter(id => base.includes(id));
  return [...base.filter(id => !custom.includes(id)), ...custom];
}

export function prunePrintLayers(design: SalesOrderDesign): SalesOrderDesign {
  if (!design.layerOrder) return design;
  const base = defaultPrintLayerIds(design);
  const kept = design.layerOrder.filter(id => base.includes(id));
  if (kept.length === design.layerOrder.length) return design;
  const result = { ...design };
  if (kept.length > 1) result.layerOrder = kept; else delete result.layerOrder;
  return result;
}

export function movePrintLayers(order: readonly string[], ids: readonly string[], action: PrintLayerAction): string[] {
  const chosen = new Set(ids);
  const foreground = order.filter(id => chosen.has(id));
  const background = order.filter(id => !chosen.has(id));
  if (action === "front") return [...background, ...foreground];
  if (action === "back") return [...foreground, ...background];
  const next = [...order];
  const step = action === "forward" ? 1 : -1;
  for (let at = step > 0 ? next.length - 2 : 1; at >= 0 && at < next.length; at -= step) {
    if (chosen.has(next[at]) && next[at + step] !== undefined && !chosen.has(next[at + step])) {
      [next[at], next[at + step]] = [next[at + step], next[at]];
    }
  }
  return next;
}

// The tree shows the front-most layer first; persisted order is back-to-front.
export function reorderPrintLayerAt(order: readonly string[], source: string, sibling: string, edge: "before" | "after"): string[] {
  if (source === sibling || !order.includes(source) || !order.includes(sibling)) return [...order];
  const next = order.filter(id => id !== source);
  next.splice(next.indexOf(sibling) + (edge === "before" ? 1 : 0), 0, source);
  return next;
}

export function samePrintLayers(a?: readonly string[], b?: readonly string[]): boolean {
  return (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((id, index) => id === b?.[index]);
}

export function printLayerRanks(design?: SalesOrderDesign) {
  if (!design) return new Map<string, number>();
  const panels = new Set(design.toolbox?.filter(item => item.type === "panel").map(item => item.id));
  if (!panels.size && !design.layerOrder) return new Map<string, number>();
  const ordered = readPrintLayers(design);
  // A panel is a backing surface, never an opaque layer over its controls.
  return new Map([...ordered.filter(id => panels.has(id)), ...ordered.filter(id => !panels.has(id))].map((id, index) => [id, 10 + index]));
}

export function printLayerCss(design?: SalesOrderDesign): string {
  const ranks = printLayerRanks(design);
  if (!ranks.size) return "";
  return '.flag{position:relative;z-index:2}.free-print-page>[data-field="copyStatus"]{z-index:100}' +
    [...ranks].map(([id, rank]) =>
      id.startsWith("tool-")
        ? `.free-print-page>[data-toolbox-object="${id}"]{z-index:${rank}}`
        : `.free-print-page>:is([data-field="${id}"],[data-text-box="${id}"],[data-print-shape="${id}"]){z-index:${rank}}`).join("");
}
