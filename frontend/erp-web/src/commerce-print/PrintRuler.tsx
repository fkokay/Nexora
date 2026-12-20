import { useEffect, useRef, useState, type ReactNode } from "react";
import { printGridPaths, type PrintGridStep } from "./printMillimeterGrid";
import "./print-ruler.css";

type Direction = "horizontal" | "vertical";
type Tick = { mm: number; ratio: number; size: "cm" | "half" | "mm"; origin: boolean; edge: boolean };

export function printRulerTicks(dimensionMm: number): Tick[] {
  if (!Number.isFinite(dimensionMm) || dimensionMm < 1 || dimensionMm > 1000) return [];
  return Array.from({ length: Math.floor(dimensionMm) + 1 }, (_, mm) => ({
    mm, ratio: (mm / dimensionMm) * 100, size: mm % 10 === 0 ? "cm" : mm % 5 === 0 ? "half" : "mm",
    origin: mm === 0, edge: mm === dimensionMm,
  }));
}

export function printRulerDensity(spanPx: number, dimensionMm: number) {
  const pxPerMm = spanPx / dimensionMm;
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) return { minTickMm: 5, labelStepCm: 1 };
  const minTickMm = pxPerMm >= 1.05 ? 1 : pxPerMm >= 0.33 ? 5 : 10;
  const cmPx = pxPerMm * 10;
  const labelStepCm = cmPx >= 16 ? 1 : cmPx >= 8 ? 2 : cmPx >= 3.2 ? 5 : 10;
  return { minTickMm, labelStepCm };
}

export function PrintRuler({ direction, dimensionMm, startMm = 0, endMm = 0, children }: {
  direction: Direction; dimensionMm: number; startMm?: number; endMm?: number; children?: ReactNode;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [spanPx, setSpanPx] = useState(0);
  useEffect(() => {
    const ruler = element.current;
    if (!ruler) return;
    const measure = () => setSpanPx(direction === "horizontal" ? ruler.clientWidth : ruler.clientHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(ruler);
    return () => observer.disconnect();
  }, [direction]);
  const { minTickMm, labelStepCm } = printRulerDensity(spanPx, dimensionMm);
  const axis = direction === "horizontal" ? "left" : "top";
  const printable = dimensionMm - startMm - endMm;
  return <div ref={element} className={"nx-print-ruler nx-print-physical-ruler is-" + direction} aria-hidden={children ? undefined : true}>
    {printRulerTicks(printable).filter(tick => tick.mm % minTickMm === 0 || tick.edge).map(tick => (
      <span key={tick.mm} className={"nx-print-physical-tick is-" + tick.size + (tick.origin ? " is-origin" : "") + (tick.edge ? " is-edge" : "")}
        aria-hidden="true" style={{ [axis]: ((startMm + tick.mm) / dimensionMm * 100) + "%" }}>
        {tick.mm % (labelStepCm * 10) === 0 && <b>{tick.mm / 10}</b>}
      </span>
    ))}
    {children}
  </div>;
}


export function PrintGrid({step, area}: {step: PrintGridStep; area: { widthMm: number; heightMm: number }}) {
  const paths = printGridPaths(step, area);
  return <svg className="nx-print-mm-grid" data-print-grid={step} aria-hidden="true" focusable="false"
    viewBox={"0 0 " + area.widthMm + " " + area.heightMm} preserveAspectRatio="none" fill="none" stroke="currentColor">
    <path className="is-minor" d={paths.minor} vectorEffect="non-scaling-stroke" />
    <path className="is-major" d={paths.major} vectorEffect="non-scaling-stroke" />
  </svg>;
}
