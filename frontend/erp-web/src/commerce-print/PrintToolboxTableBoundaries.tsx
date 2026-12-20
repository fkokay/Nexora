import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { printTableWidths, printTableWidthUnits, resizePrintTableBoundary, type PrintToolboxTable } from "./printToolbox";

type Boundary = { row: number; left: number; x: number; top: number; height: number };
type Drag = { pointer: number; startX: number; tableWidth: number; row: number; left: number };

function defaultBoundaries(table: PrintToolboxTable): Boundary[] {
  const rowHeight = 100 / table.cells.length;
  return table.cells.flatMap((cells, row) => {
    const widths = printTableWidths(table, row);
    let x = 0;
    return cells.slice(1).map((_, left) => {
      x += widths[left] * 100 / printTableWidthUnits;
      return { row, left, x, top: row * rowHeight, height: rowHeight };
    });
  });
}

/** Independent row boundaries. Pointer capture keeps the outer table gesture out of this drag. */
export function PrintToolboxTableBoundaries({ table, frame, onChange }: {
  table: PrintToolboxTable;
  frame: RefObject<HTMLIFrameElement | null>;
  onChange: (next: PrintToolboxTable) => void;
}) {
  const [measured, setMeasured] = useState<Boundary[]>();
  const [draft, setDraft] = useState<{ row: number; left: number; dx: number }>();
  const drag = useRef<Drag | undefined>(undefined);
  useLayoutEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;
    const measure = () => {
      const container = iframe.contentDocument?.querySelector<HTMLElement>(`[data-toolbox-object="${CSS.escape(table.id)}"]`);
      const grid = container?.querySelector("table");
      const bounds = container?.getBoundingClientRect();
      if (!grid || !bounds?.width || !bounds.height || grid.rows.length !== table.cells.length
        || Array.from(grid.rows).some((row, i) => row.cells.length !== table.cells[i].length)) {
        setMeasured(undefined);
        return;
      }
      setMeasured(Array.from(grid.rows).flatMap((row, rowIndex) => Array.from(row.cells).slice(0, -1).map((cell, left) => {
        const box = cell.getBoundingClientRect();
        return { row: rowIndex, left, x: (box.right - bounds.left) * 100 / bounds.width,
          top: (box.top - bounds.top) * 100 / bounds.height, height: Math.min(box.height, bounds.bottom - box.top) * 100 / bounds.height };
      })));
    };
    measure(); iframe.addEventListener("load", measure);
    return () => iframe.removeEventListener("load", measure);
  }, [frame, table]);

  const reset = () => { drag.current = undefined; setDraft(undefined); };
  const previewDelta = (next: PrintToolboxTable, row: number, left: number) =>
    (printTableWidths(next, row)[left] - printTableWidths(table, row)[left]) * 100 / printTableWidthUnits;
  return <>{(measured ?? defaultBoundaries(table)).filter(at => at.height > 0).map(at => {
    const moving = draft?.row === at.row && draft.left === at.left;
    const dx = moving ? draft.dx : 0;
    return <button key={at.row + ":" + at.left} type="button" className="nx-print-table-inner-boundary"
      data-table-boundary={`${at.row}:${at.left}`} data-active={moving || undefined}
      aria-label={`Tablo hücre sınırı: satır ${at.row + 1}, ${at.left + 1}–${at.left + 2}. sütun`}
      title="Komşu hücrelerin genişliğini değiştir"
      style={{ left: (at.x + dx) + "%", top: at.top + "%", height: at.height + "%" }}
      onPointerDown={event => {
        if (event.button !== 0) return;
        const width = event.currentTarget.parentElement?.getBoundingClientRect().width;
        if (!width) return;
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, startX: event.clientX, tableWidth: width, row: at.row, left: at.left };
        setDraft({ row: at.row, left: at.left, dx: 0 });
      }}
      onPointerMove={event => {
        const operation = drag.current;
        if (!operation || operation.pointer !== event.pointerId) return;
        const next = resizePrintTableBoundary(table, operation.row, operation.left,
          (event.clientX - operation.startX) * printTableWidthUnits / operation.tableWidth);
        setDraft({ row: operation.row, left: operation.left, dx: previewDelta(next, operation.row, operation.left) });
      }}
      onPointerUp={event => {
        const operation = drag.current;
        if (!operation || operation.pointer !== event.pointerId) return;
        event.stopPropagation();
        const next = resizePrintTableBoundary(table, operation.row, operation.left,
          (event.clientX - operation.startX) * printTableWidthUnits / operation.tableWidth);
        if (next !== table) onChange(next);
        reset();
      }}
      onPointerCancel={reset} onLostPointerCapture={reset}
      onClick={event => event.stopPropagation()}
      onKeyDown={event => {
        if (event.key === "Escape" && drag.current) { event.preventDefault(); event.stopPropagation(); reset(); }
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault(); event.stopPropagation();
        if (drag.current) return;
        const next = resizePrintTableBoundary(table, at.row, at.left, (event.shiftKey ? 50 : 10) * (event.key === "ArrowRight" ? 1 : -1));
        if (next !== table) onChange(next);
      }} />;
  })}</>;
}
