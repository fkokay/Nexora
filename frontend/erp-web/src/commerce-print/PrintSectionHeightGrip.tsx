import { useRef, type PointerEvent } from "react";
import { clampPrintSectionHeight, maxPrintSectionHeightMm, printHeightSections, type PrintHeightSection } from "./printSectionHeights";

export function PrintSectionHeightGrip({ section, bandLabel, value, actual, paperHeightMm, disabled,
  min = 0, max = maxPrintSectionHeightMm, edge = "bottom", onChange, onSelect, onGuide }: {
  section?: PrintHeightSection; bandLabel?: string; value: number; actual: number; paperHeightMm: number; disabled: boolean;
  min?: number; max?: number; edge?: "top" | "bottom";
  onChange: (height: number) => void; onSelect: () => void; onGuide: (height: number | null) => void;
}) {
  const drag = useRef<{ id: number; start: number; baseline: number; mmPerPx: number; moved: boolean } | null>(null);
  const label = (bandLabel ?? (section ? printHeightSections[section].label : "Bant")) + " yüksekliği";
  const limit = (value: number) => Math.max(min, Math.min(max, clampPrintSectionHeight(value)));
  const valueText = value ? value + (min ? " mm" : " mm asgari") : "Otomatik";
  const stop = () => { drag.current = null; onGuide(null); };
  const target = (event: PointerEvent<HTMLButtonElement>, gesture: NonNullable<typeof drag.current>) =>
    limit(gesture.baseline + (event.clientY - gesture.start) * gesture.mmPerPx * (edge === "top" ? -1 : 1));
  return <button type="button" role="slider" aria-orientation="vertical" className="nx-print-section-height-grip"
    aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} data-grip-edge={edge}
    aria-valuetext={valueText} disabled={disabled}
    title={label + " · " + valueText + (edge === "top" ? " · Üst kenarı sürükle" : " · Alt kenarı sürükle")}
    onClick={event => { event.stopPropagation(); if (event.detail === 0) onSelect(); }}
    onPointerDown={event => {
      event.stopPropagation();
      if (disabled || event.button !== 0 || !event.isPrimary || drag.current) return;
      const railHeightPx = event.currentTarget.closest(".nx-print-band-resize-lines,.nx-print-section-rail")?.getBoundingClientRect().height;
      const ratio = railHeightPx ? paperHeightMm / railHeightPx : 0;
      if (!ratio) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { id: event.pointerId, start: event.clientY, baseline: limit(actual), mmPerPx: ratio, moved: false };
    }}
    onPointerMove={event => {
      const gesture = drag.current;
      if (gesture?.id !== event.pointerId) return;
      event.stopPropagation();
      if (!gesture.moved && Math.abs(event.clientY - gesture.start) < 3) return;
      gesture.moved = true;
      onGuide(target(event, gesture));
    }}
    onPointerUp={event => {
      const gesture = drag.current;
      if (gesture?.id !== event.pointerId) return;
      event.stopPropagation();
      const height = target(event, gesture);
      stop();
      if (!gesture.moved) onSelect();
      else if (Math.abs(event.clientY - gesture.start) >= 3) onChange(height);
    }}
    onPointerCancel={event => { if (drag.current?.id === event.pointerId) { event.stopPropagation(); stop(); } }}
    onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) { event.stopPropagation(); stop(); } }}
    onKeyDown={event => {
      if (event.key === "Escape" && drag.current) {
        const id = drag.current.id; stop();
        if (event.currentTarget.hasPointerCapture(id)) event.currentTarget.releasePointerCapture(id);
        event.stopPropagation(); event.preventDefault(); return;
      }
      const basis = value || limit(actual);
      const step = event.shiftKey ? 5 : 1;
      const values: Record<string, number> = { ArrowUp: basis + step, ArrowRight: basis + step, ArrowDown: basis - step, ArrowLeft: basis - step,
        PageUp: basis + 5, PageDown: basis - 5, Home: min, End: max };
      if (!Object.hasOwn(values, event.key)) return;
      event.stopPropagation(); event.preventDefault();
      if (!drag.current) onChange(limit(values[event.key]));
    }} />;
}
