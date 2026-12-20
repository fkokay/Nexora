import { minToolboxBarcodeHeightMm, minToolboxBarcodeWidthMm } from "./printToolboxBarcode";
import { clampPageRectangle, printAreaMm, type PrintPaper, type PrintRectangle } from "./salesOrderDesign";

export function barcodeSizeLimits(value: string, paper?: PrintPaper) {
  const area = printAreaMm(paper);
  const widthMm = minToolboxBarcodeWidthMm(value) ?? minToolboxBarcodeWidthMm("A")!;
  const minWidth = Math.max(6, Math.ceil(widthMm * 100 / area.widthMm - 1e-9));
  const maxWidth = Math.min(100, Math.floor(area.heightMm / minToolboxBarcodeHeightMm(value, area.widthMm) * 100 + 1e-9));
  return { area, widthMm, minWidth, maxWidth };
}

export function clampBarcodeRectangle(position: PrintRectangle, value: string, paper?: PrintPaper): PrintRectangle | null {
  const { area, minWidth, maxWidth } = barcodeSizeLimits(value, paper);
  if (minWidth > maxWidth) return null;
  const rect = clampPageRectangle(position, paper);
  const width = Math.max(minWidth, Math.min(maxWidth, rect.width));
  const minHeight = Math.ceil(minToolboxBarcodeHeightMm(value, width * area.widthMm / 100) * 100 / area.heightMm - 1e-9);
  return clampPageRectangle({ ...position, width, height: Math.max(rect.height, minHeight) }, paper);
}
