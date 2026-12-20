import { describe, expect, it } from "vitest";
import { equalizePrintFieldSize, resizePrintFieldSizes } from "./printEqualSize";

describe("equal print field widths and heights", () => {
  const reference = { x: 8, y: 14, width: 28, height: 9 };
  const second = { x: 40, y: 28, width: 12, height: 6 };
  it("equalizes only widths from the first selected field, preserving positions", () => {
    expect(equalizePrintFieldSize([reference, second], "width")).toEqual([reference, { ...second, width: 28 }]);
  });
  it("equalizes only heights, including when selection order is reversed", () => {
    expect(equalizePrintFieldSize([second, reference], "height")).toEqual([second, { ...reference, height: 6 }]);
  });
  it("rejects a size that would force a field out of printable bounds", () => {
    expect(equalizePrintFieldSize([reference, { ...second, x: 88 }], "width")).toBeNull();
    expect(equalizePrintFieldSize([reference, { ...second, y: 94 }], "height")).toBeNull();
  });
});
it("applies a shared exact width atomically, preserving top, left and height", () => {
  const inputs = [{ x: 12, y: 22, width: 17, height: 7 }, { x: 35, y: 10, width: 21, height: 11 }];
  expect(resizePrintFieldSizes(inputs, "width", 25, rect => rect)).toEqual(inputs.map(rect => ({ ...rect, width: 25 })));
  expect(resizePrintFieldSizes(inputs, "width", 25, (rect, index) => index ? { ...rect, x: 28 } : rect)).toBeNull();
  expect(resizePrintFieldSizes(inputs, "width", 25, (rect, index) => index ? null : rect)).toBeNull();
  expect(inputs.map(rect => rect.width)).toEqual([17, 21]);
});
