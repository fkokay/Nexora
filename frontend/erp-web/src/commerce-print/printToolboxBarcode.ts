// Code 39 (ISO/IEC 16388), basic alphabet. Each mask is nine alternating bars/spaces,
// most significant bit first; the three set bits mark the wide elements.
const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";
const widths = [
  0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064,
  0x109, 0x049, 0x148, 0x019, 0x118, 0x058, 0x00d, 0x10c, 0x04c, 0x01c,
  0x103, 0x043, 0x142, 0x013, 0x112, 0x052, 0x007, 0x106, 0x046, 0x016,
  0x181, 0x0c1, 0x1c0, 0x091, 0x190, 0x0d0, 0x085, 0x184, 0x0c4, 0x0a8,
  0x0a2, 0x08a, 0x02a,
] as const;
const startStop = 0x094;
const quietZone = 10;
const barHeight = 40;
/** Deliberately bound symbol density/template output size. No case or whitespace conversion. */
export const maxToolboxBarcodeLength = 40;
export function isToolboxBarcodeValue(value: string): boolean {
  return value.length > 0 && value.length <= maxToolboxBarcodeLength
    && Array.from(value).every(character => alphabet.includes(character));
}
/** Designer hint for the width with a 0.25 mm narrow element; not a printer/scanner guarantee. */
export function minToolboxBarcodeWidthMm(value: string): number | null {
  if (!isToolboxBarcodeValue(value)) return null;
  const characters = value.length + 2;
  return (characters * 15 + (characters - 1) + quietZone * 2) * 0.25;
}
/** Code 39 manual-scan design target: at least 5 mm or 15% of bar width, excluding quiet zones. */
export function minToolboxBarcodeHeightMm(value: string, assignedWidthMm: number): number {
  const minWidth = minToolboxBarcodeWidthMm(value);
  const factor = minWidth === null ? 1 : (minWidth - quietZone * 2 * 0.25) / minWidth;
  return Math.max(5, assignedWidthMm * factor * .15);
}

/** Generate an inert, self-contained vector or a visible error; we never encode a different identifier. */
export function renderToolboxBarcode(value: string): string {
  if (!isToolboxBarcodeValue(value)) {
    return '<span data-print-barcode-error>Barkod basılamadı: Code 39 için 1–40 geçerli karakter gerekli.</span>';
  }
  const masks = [startStop, ...Array.from(value, character => widths[alphabet.indexOf(character)]!), startStop];
  let x = quietZone;
  let path = "";
  masks.forEach((mask, index) => {
    for (let element = 0; element < 9; element++) {
      const width = mask & (1 << (8 - element)) ? 3 : 1;
      if (element % 2 === 0) path += `M${x} 0h${width}v${barHeight}h-${width}z`;
      x += width;
    }
    if (index < masks.length - 1) x++;
  });
  const symbolWidth = x + quietZone;
  // All attributes below are numeric or fixed. The only interpolated text was validated against the basic alphabet.
  return `<svg xmlns="http://www.w3.org/2000/svg" data-print-barcode="code39" role="img" aria-label="Code 39: ${value}" width="100%" height="100%" viewBox="0 0 ${symbolWidth} ${barHeight}" preserveAspectRatio="none" shape-rendering="crispEdges"><rect width="${symbolWidth}" height="${barHeight}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
