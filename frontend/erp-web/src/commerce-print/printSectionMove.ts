import { roundPrintPercent } from "./printMeasure";
import { isPrintHeightSection, printHeightSections, type PrintHeightSection } from "./printSectionHeights";
import { printAreaMm, type PrintPaper, type PrintRectangle, type SalesOrderDesign } from "./salesOrderDesign";

type MeasuredRegion = { section: string; top: number; height: number; actualMm?: number };
export type PrintMoveTarget = { section: PrintHeightSection; label: string; top: number; bottom: number };

export function printMoveTargets(paper: PrintPaper, regions: readonly MeasuredRegion[]): PrintMoveTarget[] {
  const area = printAreaMm(paper);
  const result: PrintMoveTarget[] = [];
  for (const region of regions) {
    if (!isPrintHeightSection(region.section) || !(region.height > 0)) continue;
    // Do not expose a section partially outside the current design page.
    if (region.actualMm !== undefined && region.actualMm > region.height * paper.heightMm / 100 + 0.5) continue;
    const toContent = (percent: number) => (percent * paper.heightMm / 100 - area.topMm) * 100 / area.heightMm;
    const top = Math.max(0, Math.ceil(toContent(region.top) - 1e-6));
    const bottom = Math.min(100, Math.floor(toContent(region.top + region.height) + 1e-6));
    if (Number.isFinite(top) && Number.isFinite(bottom) && bottom > top)
      result.push({ section: region.section, label: printHeightSections[region.section].label, top, bottom });
  }
  return result;
}

function freeComponentRect(design: SalesOrderDesign, id: string): PrintRectangle | undefined {
  if (id === "copyStatus") return;
  return design.textBoxes?.find(box => box.id === id)?.position
    ?? design.shapes?.find(shape => shape.id === id && !shape.totalAnchor)?.position
    ?? design.toolbox?.find(item => item.id === id)?.position
    ?? design.pagePositions?.[id as keyof NonNullable<SalesOrderDesign["pagePositions"]>];
}

export function canMovePrintComponents(design: SalesOrderDesign, ids: readonly string[]): boolean {
  return ids.length > 0 && ids.every(id => !!freeComponentRect(design, id));
}

export type PrintSectionMove = { state: "moved"; design: SalesOrderDesign } | { state: "fixed" | "no-room" | "already-there" };
export function movePrintComponentsToSection(design: SalesOrderDesign, ids: readonly string[], target: PrintMoveTarget): PrintSectionMove {
  if (!canMovePrintComponents(design, ids)) return { state: "fixed" };
  const positions = ids.map(id => freeComponentRect(design, id)!);
  const groupTop = Math.min(...positions.map(rect => rect.y));
  const groupBottom = Math.max(...positions.map(rect => rect.y + rect.height));
  const lastStart = target.bottom - (groupBottom - groupTop);
  if (lastStart < target.top) return { state: "no-room" };
  if (groupTop >= target.top && groupBottom <= target.bottom) return { state: "already-there" };

  const dy = Math.floor((target.top + lastStart) / 2) - groupTop;
  return { state: "moved", design: translateFreePrintComponents(design, ids, 0, dy) };
}

export function translateFreePrintComponents(design: SalesOrderDesign, ids: readonly string[], dx: number, dy: number): SalesOrderDesign {
  const chosen = new Set(ids);
  const move = (rect: PrintRectangle) => ({ ...rect, x: roundPrintPercent(rect.x + dx), y: roundPrintPercent(rect.y + dy) });
  const next = { ...design };
  if (design.pagePositions) {
    next.pagePositions = { ...design.pagePositions };
    for (const key of Object.keys(design.pagePositions) as (keyof NonNullable<SalesOrderDesign["pagePositions"]>)[]) {
      const rect = design.pagePositions[key];
      if (rect && chosen.has(key)) next.pagePositions[key] = move(rect);
    }
  }
  if (design.textBoxes) next.textBoxes = design.textBoxes.map(box => chosen.has(box.id) ? { ...box, position: move(box.position) } : box);
  if (design.shapes) next.shapes = design.shapes.map(shape => chosen.has(shape.id) ? { ...shape, position: move(shape.position) } : shape);
  if (design.toolbox) next.toolbox = design.toolbox.map(item => chosen.has(item.id) ? { ...item, position: move(item.position) } : item);
  return next;
}
