import { describe, expect, it } from "vitest";
import { clampPrintMargin, printMarginMax, updatePrintMargin } from "./printPaperMargin";
import { defaultPrintPaper, isPrintPaper, printPaperMargins } from "./salesOrderDesign";

describe("print page margin measurements", () => {
  it("preserves at least 50 mm of printable area on small landscape paper", () => {
    const paper = { widthMm: 145, heightMm: 100, margins: { topMm: 18, rightMm: 56, bottomMm: 10, leftMm: 5 } };
    expect(printMarginMax(paper, "leftMm")).toBe(39);
    expect(clampPrintMargin(paper, "leftMm", 71)).toBe(39);
    expect(clampPrintMargin(paper, "bottomMm", -56)).toBe(0);
    expect(clampPrintMargin(paper, "topMm", 23.5)).toBe(24);
    const changed = updatePrintMargin(paper, "leftMm", 39);
    expect(isPrintPaper(changed)).toBe(true);
    expect(printPaperMargins(changed)).toEqual({ topMm: 18, rightMm: 56, bottomMm: 10, leftMm: 39 });
    expect(updatePrintMargin(paper, "leftMm", 40)).toEqual(paper);
  });

  it("stores no paper override when returning the final margin to the exact default", () => {
    const custom = updatePrintMargin(defaultPrintPaper, "rightMm", 26);
    expect(isPrintPaper(custom)).toBe(true);
    expect(updatePrintMargin(custom!, "rightMm", 12)).toBeUndefined();
  });
});
