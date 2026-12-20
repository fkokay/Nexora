export type PrintMeasureUnit = "mm" | "px";
export const cssPixelsPerMm = 96 / 25.4;
export const roundPrintPercent = (value: number) => Math.round(value * 10000) / 10000;

export function printMeasureDisplay(percent: number, axisMm: number, unit: PrintMeasureUnit): number {
  return Number((percent * axisMm * (unit === "px" ? cssPixelsPerMm : 1) / 100).toFixed(2));
}
export function printMeasurePercent(value: number, axisMm: number, unit: PrintMeasureUnit): number {
  return roundPrintPercent(value * 100 / (axisMm * (unit === "px" ? cssPixelsPerMm : 1)));
}
