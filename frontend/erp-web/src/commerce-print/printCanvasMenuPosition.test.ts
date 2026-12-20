import { describe, expect, it } from "vitest";
import { printCanvasMenuPosition } from "./printCanvasMenuPosition";

describe("print canvas context menu placement", () => {
  const menu = { width: 186, height: 518 };
  const viewport = { x: 0, y: 0, width: 1440, height: 900 };

  it("opens below a high click and above a low click", () => {
    expect(printCanvasMenuPosition({ x: 180, y: 45 }, menu, viewport)).toEqual({ left: 184, top: 49, maxHeight: 845 });
    expect(printCanvasMenuPosition({ x: 180, y: 850 }, menu, viewport)).toEqual({ left: 184, top: 328, maxHeight: 840 });
  });

  it("uses the roomier side and stays horizontally inside a shifted short viewport", () => {
    const short = { x: 25, y: 70, width: 390, height: 315 };
    expect(printCanvasMenuPosition({ x: 412, y: 253 }, menu, short)).toEqual({ left: 219, top: 76, maxHeight: 173 });
    expect(printCanvasMenuPosition({ x: 60, y: 100 }, menu, short)).toEqual({ left: 64, top: 104, maxHeight: 275 });
  });

  it("stays inside either edge when there is little room for the menu", () => {
    const narrow = { x: 0, y: 0, width: 120, height: 100 };
    for (const x of [-20, 1, 120, 200, NaN]) for (const y of [-20, 1, 100, 200, NaN]) {
      const pos = printCanvasMenuPosition({ x, y }, menu, narrow);
      expect(pos.left).toBe(6);
      expect(pos.top).toBeGreaterThanOrEqual(6);
      expect(pos.top + pos.maxHeight).toBeLessThanOrEqual(94);
    }
  });
});
