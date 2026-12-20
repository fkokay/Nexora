import type { PrintRectangle } from "./salesOrderDesign";

export const printCharacterCombSources = { documentNo: "Belge no", firstStockCode: "İlk stok kodu", text: "Sabit metin" } as const;
export type PrintCharacterCombSource = keyof typeof printCharacterCombSources;
export type PrintCharacterComb = { id: string; type: "characterComb"; position: PrintRectangle; source: PrintCharacterCombSource;
  columns: number; rows: number; gapXmm: number; gapYmm: number; fontPt: number; text?: string };
export const printCharacterCombTextLimit = 128;
export const printCharacterCombBounds = { columns: [4, 32], rows: [1, 4], gapXmm: [0, 4], gapYmm: [0, 4], fontPt: [6, 20] } as const;
export const isPrintCharacterCombSource = (source: unknown): source is PrintCharacterCombSource =>
  typeof source === "string" && Object.hasOwn(printCharacterCombSources, source);
export function validPrintCharacterComb(item: Record<string, unknown>) {
  return isPrintCharacterCombSource(item.source)
    && Object.entries(printCharacterCombBounds).every(([key, [min, max]]) =>
      typeof item[key] === "number" && Number.isInteger(item[key]) && item[key] >= min && item[key] <= max)
    && (item.source === "text" ? typeof item.text === "string" && item.text.length <= printCharacterCombTextLimit && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(item.text)
      : !Object.hasOwn(item, "text"));
}

type CombRecord = { code: string; lines: readonly { item: string }[] };
export const characterCombValue = (item: PrintCharacterComb, record: CombRecord) =>
  item.source === "documentNo" ? record.code : item.source === "firstStockCode" ? record.lines[0]?.item ?? "" : item.text ?? "";
const segmenter = new Intl.Segmenter("tr", { granularity: "grapheme" });
export function printCharacterCombCells(text: string, capacity: number) {
  const cells: string[] = [];
  for (const { segment } of segmenter.segment(text.normalize("NFC").replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " "))) {
    if (cells.length === capacity) return { cells: [...cells.slice(0, -1), "…"], overflow: true };
    cells.push(segment);
  }
  return { cells: [...cells, ...Array<string>(capacity - cells.length).fill("")], overflow: false };
}
const escaped = (text: string) => text.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
export function renderPrintCharacterComb(item: PrintCharacterComb, value: string, pageEditor: boolean) {
  if (!validPrintCharacterComb(item)) return "";
  const { columns, rows, gapXmm, gapYmm, fontPt } = item;
  const display = pageEditor && item.source !== "text" ? "[" + printCharacterCombSources[item.source] + "]" : value;
  const { cells, overflow } = printCharacterCombCells(display, columns * rows);
  // Cap gaps relative to box size so narrow manual resizing cannot invert the grid.
  const gap = (mm: number, count: number) => mm && count > 1 ? "min(" + mm + "mm," + 50 / (count - 1) + "%)" : "0";
  return '<div class="nx-print-character-comb"' + (!gapXmm ? ' data-join-x' : "") + (!gapYmm ? ' data-join-y' : "")
    + (overflow && (!pageEditor || item.source === "text") ? ' data-print-comb-overflow' : "")
    + ' style="grid-template-columns:repeat(' + columns + ',minmax(0,1fr));grid-template-rows:repeat(' + rows
    + ',minmax(0,1fr));column-gap:' + gap(gapXmm, columns) + ';row-gap:' + gap(gapYmm, rows) + ';font-size:' + fontPt + 'pt">'
    + cells.map((cell, index) => '<span data-comb-cell' + (index % columns === 0 ? ' data-first-col' : "")
      + (index < columns ? ' data-first-row' : "") + '>' + escaped(cell) + '</span>').join("") + '</div>';
}
