import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PrintRuler, printRulerDensity, printRulerTicks } from "./PrintRuler";

describe("physical paper rulers", () => {
  it("marks one millimeter, half centimeters, and whole centimeters from the paper origin", () => {
    const ticks = printRulerTicks(210);
    expect(ticks).toHaveLength(211);
    expect(ticks[0]).toMatchObject({ ratio: 0, origin: true, size: "cm" });
    expect(ticks[1]).toMatchObject({ size: "mm" });
    expect(ticks[5]).toMatchObject({ size: "half" });
    expect(ticks[10]).toMatchObject({ size: "cm" });
    expect(ticks[105]?.ratio).toBe(50);
    expect(ticks.at(-1)).toMatchObject({ ratio: 100, edge: true, mm: 210 });
  });

  it("does not turn custom paper edges into false centimeter measurements", () => {
    const ticks = printRulerTicks(297);
    expect(ticks[100]?.ratio).toBeCloseTo(33.6700, 3);
    expect(ticks.at(-1)).toMatchObject({ ratio: 100, edge: true, mm: 297, size: "mm" });
    expect(printRulerTicks(NaN)).toEqual([]);
  });

  it("thins ticking and labels only when the physical span is too narrow", () => {
    expect(printRulerDensity(0, 210)).toEqual({ minTickMm: 5, labelStepCm: 1 });
    expect(printRulerDensity(567, 210)).toEqual({ minTickMm: 1, labelStepCm: 1 });
    expect(printRulerDensity(250, 297)).toEqual({ minTickMm: 5, labelStepCm: 2 });
    expect(printRulerDensity(100, 400)).toEqual({ minTickMm: 10, labelStepCm: 10 });
  });

  it("orients the same coordinates along either physical edge", () => {
    const { container } = render(<>
      <PrintRuler direction="horizontal" dimensionMm={180} />
      <PrintRuler direction="vertical" dimensionMm={230} />
    </>);
    const h = container.querySelector(".is-horizontal");
    const v = container.querySelector(".is-vertical");
    expect(h?.querySelector<HTMLElement>(".is-origin")?.style.left).toBe("0%");
    expect(v?.querySelector<HTMLElement>(".is-origin")?.style.top).toBe("0%");
    expect(h?.querySelector<HTMLElement>(".is-edge")?.style.left).toBe("100%");
    expect(v?.querySelector<HTMLElement>(".is-edge")?.style.top).toBe("100%");
    expect(h?.querySelector(".is-edge")?.textContent).toBe("18");
    expect(v?.querySelector(".is-edge")?.textContent).toBe("23");
  });
});
