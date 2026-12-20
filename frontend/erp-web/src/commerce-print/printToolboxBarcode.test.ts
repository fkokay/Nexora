import { describe, expect, it } from "vitest";
import { isToolboxBarcodeValue, maxToolboxBarcodeLength, minToolboxBarcodeWidthMm, renderToolboxBarcode } from "./printToolboxBarcode";

function geometry(value: string) {
  const doc = new DOMParser().parseFromString(renderToolboxBarcode(value), "text/html");
  const svg = doc.querySelector("svg")!;
  const segments = [...svg.querySelector("path")!.getAttribute("d")!.matchAll(/M(\d+) 0h(\d+)v40h-\d+z/g)]
    .map(result => [Number(result[1]), Number(result[2])] as const);
  return { svg, segments };
}

describe("print toolbox Code 39", () => {
  it("keeps only the exact supported string and does not silently normalize data", () => {
    for (const value of ["NXR2026000003", "HM.100-001", "A $/+% B", "00009"]) {
      expect(isToolboxBarcodeValue(value)).toBe(true);
      expect(geometry(value).svg.getAttribute("aria-label")).toBe("Code 39: " + value);
    }
    expect(isToolboxBarcodeValue("0".repeat(maxToolboxBarcodeLength))).toBe(true);
    for (const value of ["", "a-1", "AĞ-1", "A*1", "A\n1", "A\t1", '"><script>alert(1)</script>', "0".repeat(maxToolboxBarcodeLength + 1)]) {
      expect(isToolboxBarcodeValue(value)).toBe(false);
      expect(minToolboxBarcodeWidthMm(value)).toBeNull();
      expect(renderToolboxBarcode(value)).toContain("data-print-barcode-error");
      expect(renderToolboxBarcode(value)).not.toMatch(/<script|<svg/);
    }
  });

  it("writes matching sentinel patterns, narrow inter-character gaps and ten-module quiet zones", () => {
    const { svg, segments } = geometry("A");
    expect(svg.getAttribute("viewBox")).toBe("0 0 67 40");
    expect(minToolboxBarcodeWidthMm("A")).toBe(16.75);
    expect(segments.slice(0, 5)).toEqual([[10, 1], [14, 1], [16, 3], [20, 3], [24, 1]]);
    expect(segments.slice(5, 10)).toEqual([[26, 3], [30, 1], [32, 1], [36, 1], [38, 3]]);
    expect(segments.slice(10)).toEqual(segments.slice(0, 5).map(([x, width]) => [x + 32, width]));
    const last = segments.at(-1)!;
    expect(67 - last[0] - last[1]).toBe(10);
  });

  it("encodes each basic alphabet value distinctly", () => {
    const patterns = Array.from("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%", value =>
      geometry(value).segments.slice(5, 10).map(([x, width]) => x + ":" + width).join(","));
    expect(new Set(patterns).size).toBe(43);
  });
});
