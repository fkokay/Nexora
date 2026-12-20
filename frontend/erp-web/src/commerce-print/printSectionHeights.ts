export const printHeightSections = {
  title: { label: "Belge başlığı", selector: "main>header:has(>div:not(:empty))" },
  identity: { label: "Belge bilgileri", selector: "main>.identity:not(:empty)" },
  totals: { label: "Toplamlar", selector: "main>.totals" },
  footer: { label: "Alt bilgi", selector: "main footer" },
} as const;
export type PrintHeightSection = keyof typeof printHeightSections;
export type PrintSectionHeights = Partial<Record<PrintHeightSection, number>>;
export const maxPrintSectionHeightMm = 100;
export const isPrintHeightSection = (key: string): key is PrintHeightSection => Object.hasOwn(printHeightSections, key);
export const clampPrintSectionHeight = (value: number) => Math.max(0, Math.min(maxPrintSectionHeightMm, Math.round(value)));

export function validPrintSectionHeights(value: unknown): value is PrintSectionHeights {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.every(([key, mm]) => isPrintHeightSection(key)
    && typeof mm === "number" && Number.isInteger(mm) && mm > 0 && mm <= maxPrintSectionHeightMm);
}

export function printSectionHeightCss(heights?: PrintSectionHeights) {
  if (!validPrintSectionHeights(heights)) return "";
  return (Object.keys(printHeightSections) as PrintHeightSection[]).flatMap(key => {
    const value = heights[key];
    return value ? [`${printHeightSections[key].selector}{min-height:${value}mm${key === "identity" ? ";align-content:start" : ""}}`] : [];
  }).join("");
}
