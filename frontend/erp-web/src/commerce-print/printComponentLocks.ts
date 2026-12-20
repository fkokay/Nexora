import { defaultPrintLayerIds } from "./printLayerOrder";
import type { PrintRectangle, SalesOrderDesign, SalesOrderPageField } from "./salesOrderDesign";

function lockedPosition(design: SalesOrderDesign, id: string): PrintRectangle | undefined {
  return design.pagePositions?.[id as SalesOrderPageField]
    ?? design.textBoxes?.find(box => box.id === id)?.position
    ?? design.shapes?.find(shape => !shape.totalAnchor && shape.id === id)?.position;
}

export function changesLockedPrintGeometry(before: SalesOrderDesign, after: SalesOrderDesign): boolean {
  return (before.lockedComponents ?? []).some(id => {
    const previous = lockedPosition(before, id), next = lockedPosition(after, id);
    return !previous || !next || (["x", "y", "width", "height"] as const).some(key => previous[key] !== next[key]);
  });
}

export function setPrintComponentLocks(design: SalesOrderDesign, ids: readonly string[], locked: boolean): SalesOrderDesign {
  const allowed = defaultPrintLayerIds(design);
  if (!ids.length || !ids.every(id => allowed.includes(id))) return design;
  const set = new Set(design.lockedComponents);
  for (const id of ids) { if (locked) set.add(id); else set.delete(id); }
  const result = { ...design };
  if (set.size) result.lockedComponents = allowed.filter(id => set.has(id)); else delete result.lockedComponents;
  return result;
}
