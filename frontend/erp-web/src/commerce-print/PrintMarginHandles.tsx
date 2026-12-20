import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { clampPrintMargin, printMarginAxes, printMarginMax, updatePrintMargin, type PrintMarginSide } from "./printPaperMargin";
import { printMarginKeys, printPaperMargins, type PrintPaper } from "./salesOrderDesign";
import "./print-margin-handles.css";

const labels = { topMm: "Üst kenar boşluğu", rightMm: "Sağ kenar boşluğu", bottomMm: "Alt kenar boşluğu", leftMm: "Sol kenar boşluğu" };
export type PrintMarginDragPreview = { side: PrintMarginSide; value: number };
type Drag = { id: number; side: PrintMarginSide; origin: number; start: number; mmPerPixel: number };

export function PrintMarginCanvasGuide({ paper, pending }: { paper: PrintPaper; pending: PrintMarginDragPreview }) {
  const side = pending.side;
  const span = printMarginAxes[side].axis === "x" ? paper.widthMm : paper.heightMm;
  return <div className="nx-print-margin-tools" aria-hidden="true">
    <div className="nx-print-margin-guide" data-margin-side={side} style={{ "--nx-margin-offset": pending.value * 100 / span + "%" } as CSSProperties}>
      <span className="nx-print-margin-line" />
      <span className="nx-print-margin-canvas-readout">{pending.value} mm</span>
    </div>
  </div>;
}

export function PrintMarginHandles({ paper, disabled, onChange, ruler, minimum, onPending, rulerSpanMm }: {
  paper: PrintPaper; disabled: boolean; onChange: (paper: PrintPaper | undefined) => void;
  ruler?: "horizontal" | "vertical"; rulerSpanMm?: number; minimum?: Partial<Record<PrintMarginSide, number>>; onPending?: (value: PrintMarginDragPreview | null) => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [pending, setPending] = useState<{ side: PrintMarginSide; value: number } | null>(null);
  const margins = printPaperMargins(paper);
  const setPreview = (value: PrintMarginDragPreview | null) => { setPending(value); onPending?.(value); };
  const clamp = (side: PrintMarginSide, value: number) => Math.max(minimum?.[side] ?? 0, clampPrintMargin(paper, side, value));
  const moveValue = (event: PointerEvent<HTMLButtonElement>, start: Drag) => {
    const { axis, sign } = printMarginAxes[start.side];
    const position = axis === "x" ? event.clientX : event.clientY;
    return clamp(start.side, start.start + (position - start.origin) * start.mmPerPixel * sign);
  };
  const end = () => { drag.current = null; setPreview(null); };
  const commit = (side: PrintMarginSide, value: number) => {
    if (!disabled && value !== margins[side]) onChange(updatePrintMargin(paper, side, value));
  };
  return <div ref={overlayRef} className={"nx-print-margin-tools" + (ruler ? " is-ruler" : "")}>
    {printMarginKeys.filter(side => !ruler || printMarginAxes[side].axis === (ruler === "horizontal" ? "x" : "y")).map(side => {
      const { axis } = printMarginAxes[side];
      const spanMm = rulerSpanMm ?? (axis === "x" ? paper.widthMm : paper.heightMm);
      const moving = pending?.side === side && !disabled;
      const value = moving ? pending.value : margins[side];
      const style = { "--nx-margin-offset": (value / spanMm * 100) + "%" } as CSSProperties;
      return <div key={side} data-margin-side={side} className="nx-print-margin-guide" data-dragging={moving || undefined} style={style}>
        {ruler && <span className="nx-print-margin-shade" aria-hidden="true" />}
        {moving && !ruler && <span className="nx-print-margin-line" aria-hidden="true" />}
        <button type="button" role="slider" aria-orientation={axis === "x" ? "horizontal" : "vertical"}
          aria-label={labels[side]} aria-valuemin={minimum?.[side] ?? 0} aria-valuemax={printMarginMax(paper, side)}
          aria-valuenow={value} aria-valuetext={value + " mm"}
          title={labels[side] + " · " + value + " mm"} disabled={disabled} className="nx-print-margin-grip"
          onClick={event => event.stopPropagation()}
          onPointerDown={event => {
            event.stopPropagation();
            if (disabled || event.button !== 0 || !event.isPrimary || drag.current) return;
            const bounds = overlayRef.current?.getBoundingClientRect();
            const spanPx = axis === "x" ? bounds?.width : bounds?.height;
            if (!spanPx) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, side, origin: axis === "x" ? event.clientX : event.clientY,
              start: margins[side], mmPerPixel: spanMm / spanPx };
            setPreview({ side, value: margins[side] });
          }}
          onPointerMove={event => {
            const start = drag.current;
            if (start?.id !== event.pointerId || start.side !== side) return;
            event.stopPropagation();
            setPreview({ side, value: moveValue(event, start) });
          }}
          onPointerUp={event => {
            const start = drag.current;
            if (start?.id !== event.pointerId || start.side !== side) return;
            event.stopPropagation();
            const value = moveValue(event, start);
            end();
            commit(side, value);
          }}
          onPointerCancel={event => {
            if (drag.current?.id === event.pointerId) { event.stopPropagation(); end(); }
          }}
          onLostPointerCapture={event => {
            if (drag.current?.id === event.pointerId) { event.stopPropagation(); end(); }
          }}
          onKeyDown={event => {
            if (event.key === "Escape" && drag.current?.side === side) {
              const id = drag.current.id;
              event.preventDefault(); event.stopPropagation(); end();
              if (event.currentTarget.hasPointerCapture(id)) event.currentTarget.releasePointerCapture(id);
              return;
            }
            const step = event.shiftKey ? 5 : 1;
            const next = ({
              ArrowUp: value + step, ArrowRight: value + step, ArrowDown: value - step, ArrowLeft: value - step,
              PageUp: value + 5, PageDown: value - 5, Home: minimum?.[side] ?? 0, End: printMarginMax(paper, side),
            } as Record<string, number>)[event.key];
            if (next === undefined) return;
            event.preventDefault(); event.stopPropagation();
            if (!drag.current) commit(side, clamp(side, next));
          }}>
          {moving && <span className="nx-print-margin-readout" aria-hidden="true">{value} mm</span>}
        </button>
      </div>;
    })}
  </div>;
}
