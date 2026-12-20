import { describe, expect, it } from "vitest";
import { snapPrintPosition } from "./printSnapGuides";

describe("design canvas snapping", () => {
  const source = { x: 24, y: 38, width: 20, height: 10 };
  it("aligns nearby edges to a field and an independent page center", () => {
    const next = snapPrintPosition(source, [{ x: 25, y: 66, width: 5, height: 5 }], 350, 300);
    expect(next.rect).toEqual({ ...source, x: 25, y: 40 });
    expect(next.guides).toEqual({ x: 25, y: 50 });
  });
  it("does not snap the same physical gap on a zoomed canvas", () => {
    const next = snapPrintPosition(source, [{ x: 25, y: 66, width: 5, height: 5 }], 1200, 1000);
    expect(next).toEqual({ rect: source, guides: {} });
  });
  it("keeps size and avoids moving outside the content area", () => {
    const next = snapPrintPosition({ x: 1, y: 88, width: 27, height: 12 },
      [{ x: 4, y: 99, width: 3, height: 1 }], 300, 500);
    expect(next.rect).toEqual({ x: 0, y: 88, width: 27, height: 12 });
    expect(next.guides).toEqual({ x: 0, y: 100 });
  });
});