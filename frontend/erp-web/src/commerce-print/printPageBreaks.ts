export const printPageBreakSections = ["rows", "totals", "footer"] as const;
export type PrintPageBreakSection = typeof printPageBreakSections[number];
export const printPageBreakLabels: Record<PrintPageBreakSection, string> = { rows: "Belge satırları", totals: "Toplamlar", footer: "Alt bilgi" };
export const isPrintPageBreakSection = (value: unknown): value is PrintPageBreakSection =>
  typeof value === "string" && Object.hasOwn(printPageBreakLabels, value);

export function updatePrintPageBreaks(current: readonly PrintPageBreakSection[] = [], remove?: PrintPageBreakSection, add?: PrintPageBreakSection) {
  const next = new Set(current);
  if (remove) next.delete(remove);
  if (add) next.add(add);
  return printPageBreakSections.filter(section => next.has(section));
}
const rowSections = new Set(["defaultRows", "tableRows", "freeRows", "freeHeader", "groupHeader", "vertical"]);
export function measurePrintPageBreakTargets(regions: readonly { section: string; top: number; height: number }[]) {
  const measured = new Map<PrintPageBreakSection, { section: PrintPageBreakSection; top: number; bottom: number }>();
  for (const region of regions) {
    if (!(region.height > 0) || region.top < 0 || region.top >= 100) continue;
    const section = rowSections.has(region.section) ? "rows" : region.section === "totals" || region.section === "footer" ? region.section : undefined;
    if (!section) continue;
    const old = measured.get(section);
    measured.set(section, {
      section, top: Math.min(old?.top ?? region.top, region.top),
      bottom: Math.max(old?.bottom ?? region.top, Math.min(100, region.top + region.height)),
    });
  }
  return [...measured.values()].sort((a, b) => a.top - b.top);
}
export const pageBreakAttribute = "data-nx-print-break-before";
export const printPageBreakCss = `@media print{main>[${pageBreakAttribute}]{break-before:page}}`;

export function validPrintPageBreaks(value: unknown): value is PrintPageBreakSection[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= printPageBreakSections.length
    && new Set(value).size === value.length && value.every(id => printPageBreakSections.includes(id));
}
