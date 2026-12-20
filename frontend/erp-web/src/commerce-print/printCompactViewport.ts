import { printPaperMargins, type PrintPaper } from "./salesOrderDesign";

const pixelsPerMm = 96 / 25.4;
export type CompactPrintViewport = { paperWidthMm: number; paperHeightMm: number; contentMm: number; heightMm: number; hiddenMm: number };

export function compactPrintViewport(bottomMm: number, paper: PrintPaper): CompactPrintViewport | null {
  if (!Number.isFinite(bottomMm) || bottomMm <= 0) return null;
  const margins = printPaperMargins(paper);
  const contentMm = Math.min(paper.heightMm - margins.bottomMm,
    Math.max(margins.topMm + 12, Math.ceil(bottomMm * 10) / 10));
  const heightMm = contentMm + margins.bottomMm;
  const hiddenMm = paper.heightMm - heightMm;
  // Keep the normal page surface if content already occupies nearly all of it.
  return hiddenMm < 2 ? null : { paperWidthMm: paper.widthMm, paperHeightMm: paper.heightMm, contentMm, heightMm, hiddenMm };
}

export function measureCompactPrintViewport(doc: Document, paper: PrintPaper): CompactPrintViewport | null {
  const main = doc.querySelector("main");
  if (!main) return null;
  const origin = main.getBoundingClientRect().top;
  let bottom = 0;
  const candidates = [
    ...Array.from(main.children).filter(node =>
      !node.matches(".free-print-page,[data-nx-page-band],[data-nx-preview-running-footer],[data-nx-preview-page-number]")),
    ...Array.from(main.querySelectorAll(".free-print-page > *")),
  ];
  for (const node of candidates) {
    const rect = node.getBoundingClientRect();
    if (rect.height && rect.width) bottom = Math.max(bottom, (rect.bottom - origin) / pixelsPerMm);
  }
  return compactPrintViewport(bottom, paper);
}
