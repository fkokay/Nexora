import { useRef, useState, type PointerEvent } from "react";
import { clampPrintRectangle, printRectangleStyle, salesOrderPageFields, type PrintRectangle, type SalesOrderPageField } from "./salesOrderDesign";

type Pin = { start: PrintRectangle; mode: "move" | "resize"; pointer: number; clientX: number; clientY: number; width: number; height: number };
export function PrintPositionedField({ id, rect, value, selected, disabled, clamp = clampPrintRectangle, fromBackdrop = false, canvasOverlay = false, textBoxId, showLabel = true, multiMode = false, onToggleSelect, onSelect, onEdit, onChange }: {
  id: SalesOrderPageField; rect: PrintRectangle; value: string; selected: boolean; disabled: boolean;
  fromBackdrop?: boolean;
  canvasOverlay?: boolean; textBoxId?: string; showLabel?: boolean; multiMode?: boolean; onToggleSelect?: () => void;
  clamp?: (rect: PrintRectangle) => PrintRectangle; onSelect: () => void; onEdit?: () => void; onChange: (rect: PrintRectangle) => void;
}) {
  const label = textBoxId ? "Serbest metin" : salesOrderPageFields[id];
  const [visual, setVisual] = useState<PrintRectangle | null>(null);
  const drag = useRef<Pin | null>(null);
  const begin = (event: PointerEvent<HTMLButtonElement>, mode: Pin["mode"]) => {
    if (disabled || event.button !== 0 || multiMode || (onToggleSelect && (event.shiftKey || event.ctrlKey || event.metaKey))) return;
    const plane = event.currentTarget.closest(".nx-print-free-plane")?.getBoundingClientRect();
    if (!plane || !plane.width || !plane.height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, start: rect, mode, clientX: event.clientX, clientY: event.clientY, width: plane.width, height: plane.height };
    onSelect();
  };
  const fromPointer = (event: PointerEvent<HTMLButtonElement>) => {
    const operation = drag.current;
    if (!operation || operation.pointer !== event.pointerId) return null;
    if (fromBackdrop && operation.mode === "move" && Math.hypot(event.clientX - operation.clientX, event.clientY - operation.clientY) < 3) return null;
    const { start } = operation, dx = (event.clientX - operation.clientX) / operation.width * 100, dy = (event.clientY - operation.clientY) / operation.height * 100;
    return clamp(operation.mode === "move" ? { ...start, x: start.x + dx, y: start.y + dy } : {
      ...start, width: Math.min(100 - start.x, start.width + dx), height: Math.min(100 - start.y, start.height + dy),
    });
  };
  const pointer = (mode: Pin["mode"]) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => begin(event, mode),
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => { const next = fromPointer(event); if (next) setVisual(next); },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const next = fromPointer(event);
      if (next) onChange(next);
      drag.current = null; setVisual(null);
    },
    onPointerCancel: () => { drag.current = null; setVisual(null); },
    onLostPointerCapture: () => { drag.current = null; setVisual(null); },
  });
  return <div className="nx-print-free-field" data-text-box={textBoxId} data-placed-field={fromBackdrop || textBoxId ? undefined : id} data-backdrop-field={fromBackdrop && !visual ? id : undefined} data-canvas-overlay={canvasOverlay && !visual || undefined} data-field-selected={selected || undefined} style={printRectangleStyle(visual ?? rect)}>
    <button type="button" className="nx-print-free-move" disabled={disabled} aria-pressed={selected} aria-label={fromBackdrop ? label + " konumunu düzenle" : (textBoxId || !showLabel) ? label + (value ? ": " + value : "") : undefined} onClick={event => {
      if (onToggleSelect && (multiMode || event.shiftKey || event.ctrlKey || event.metaKey)) onToggleSelect();
      else onSelect();
    }} onDoubleClick={multiMode ? undefined : onEdit}
      {...pointer("move")} onKeyDown={event => {
        if (multiMode) return;
        const key = event.key;
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
        event.preventDefault(); const step = event.shiftKey ? 5 : 1;
        const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
        const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
        onChange(clamp({ ...rect, x: rect.x + dx, y: rect.y + dy }));
      }}>
      {showLabel && <small>{label}</small>}<span>{value || (textBoxId ? "Serbest metin" : "-")}</span>
    </button>
    {selected && !multiMode && <button className="nx-print-free-resize" type="button" disabled={disabled} aria-label={label + " boyutlandır"} {...pointer("resize")}
      onKeyDown={event => {
        const key = event.key;
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
        event.preventDefault();
        const width = Math.min(100 - rect.x, rect.width + (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0));
        const height = Math.min(100 - rect.y, rect.height + (key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0));
        onChange(clamp({ ...rect, width, height }));
      }} />}
  </div>;
}
