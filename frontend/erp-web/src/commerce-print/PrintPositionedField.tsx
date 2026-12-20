import { LockKeyhole } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { clampPrintRectangle, printRectangleStyle, printResizeAxes, resizePrintRectangle, salesOrderPageFields, type PrintRectangle, type PrintResizeEdge, type SalesOrderPageField } from "./salesOrderDesign";

const resizeEdges = [["left", "sol kenarından"], ["right", "sağ kenarından"], ["top", "üst kenarından"], ["bottom", "alt kenarından"],
  ["top-left", "sol üst köşesinden"], ["top-right", "sağ üst köşesinden"], ["bottom-left", "sol alt köşesinden"], ["corner", ""]] as const;
type DragArtwork = {
  source: HTMLElement | SVGElement; frame: HTMLIFrameElement; html: string; translate: string;
  xPixels: number; yPixels: number; size?: { left: string; top: string; width: string; height: string; compact?: boolean };
};
function restorePrintArtwork(artwork?: DragArtwork) {
  if (!artwork) return;
  const { source, translate, size } = artwork;
  if (!size) { source.style.translate = translate; return; }
  const { compact, ...position } = size;
  Object.assign(source.style, position);
  if (compact !== undefined) source.toggleAttribute("data-compact-label", compact);
}
function previewPrintArtwork(artwork: DragArtwork, start: PrintRectangle, next: PrintRectangle) {
  const { source, size } = artwork;
  if (size) {
    Object.assign(source.style, printRectangleStyle(next));
    if (size.compact !== undefined) source.toggleAttribute("data-compact-label", next.width < 6 || next.height < 3);
  } else source.style.translate = `${(next.x - start.x) * artwork.xPixels}px ${(next.y - start.y) * artwork.yPixels}px`;
}
type PointerSample = Pick<PointerEvent<HTMLButtonElement>, "clientX" | "clientY" | "pointerId" | "altKey">;
type Pin = { artwork?: DragArtwork; start: PrintRectangle; mode: "move" | "group" | "group-width" | PrintResizeEdge; pointer: number; clientX: number; clientY: number; width: number; height: number; dragged?: boolean };
export function PrintPositionedField({ id, rect, gestureRect, value, selected, disabled, clamp = clampPrintRectangle, fromBackdrop = false, canvasOverlay = false, textBoxId, shapeId, shapeLabel, layerRank, positionLocked = false, groupGesture, groupWidth, showLabel = true, multiMode = false, onToggleSelect, onSelect, onClickAt, onExtendSelection, onEdit, onEditAt, onDelete, onChange, snapMove, onMoveEnd, children }: {
  id: SalesOrderPageField; rect: PrintRectangle; gestureRect?: PrintRectangle; value: string; selected: boolean; disabled: boolean;
  children?: ReactNode;
  fromBackdrop?: boolean; layerRank?: number; positionLocked?: boolean;
  canvasOverlay?: boolean; textBoxId?: string; shapeId?: string; shapeLabel?: string; showLabel?: boolean; multiMode?: boolean; onToggleSelect?: () => void;
  snapMove?: (rect: PrintRectangle, width: number, height: number, bypass: boolean) => PrintRectangle;
  onMoveEnd?: () => void;
  groupWidth?: { delta: number; change: (delta: number, commit: boolean) => void; end: () => void };
  groupGesture?: { change: (dx: number, dy: number, bypass: boolean, commit: boolean) => void; end: () => void };
  onClickAt?: (x: number, y: number, extend?: boolean) => void; onExtendSelection?: (dx: number, dy: number) => boolean; onEditAt?: (x: number, y: number) => void;
  clamp?: (rect: PrintRectangle) => PrintRectangle; onSelect: () => void; onEdit?: () => void; onDelete?: () => void; onChange: (rect: PrintRectangle, operation: "move" | "resize") => void;
}) {
  const label = shapeLabel ?? (textBoxId ? "Serbest metin" : salesOrderPageFields[id]);
  const artworkRect = gestureRect ?? rect;
  const [visual, setVisual] = useState<PrintRectangle | null>(null);
  const drag = useRef<Pin | null>(null);
  const suppressClick = useRef(false);
  const previewFrame = useRef<number | null>(null);
  const pendingPointer = useRef<PointerSample | null>(null);
  useEffect(() => () => {
    if (previewFrame.current !== null) cancelAnimationFrame(previewFrame.current);
    restorePrintArtwork(drag.current?.artwork);
  }, []);
  const readArtwork = (control: HTMLButtonElement, plane: DOMRect, resize: boolean): DragArtwork | undefined => {
    const frame = control.closest(".nx-print-whole-sheet")?.querySelector<HTMLIFrameElement>("iframe");
    const doc = frame?.contentDocument;
    if (!frame || !doc) return;
    const key = CSS.escape(shapeId ?? textBoxId ?? id);
    const source = shapeId
      ? doc.querySelector<HTMLElement | SVGElement>(`[data-print-shape="${key}"], [data-toolbox-object="${key}"]`)
      : textBoxId
        ? doc.querySelector<HTMLElement>(`[data-text-box="${key}"]`)
        : doc.querySelector<HTMLElement>(`.free-print-field[data-field="${key}"]`)
          ?? doc.querySelector<HTMLElement>(`[data-editor-field="${key}"]`);
    const frameBounds = frame.getBoundingClientRect();
    if (!source || !frameBounds.width || !frameBounds.height) return;
    // Reflow the real print artwork instead of laying out a second copy with
    // different defaults. Leave unpositioned legacy elements in their flow.
    if (resize && !source.matches(".free-print-page > *")) return;
    const { left, top, width, height, translate } = source.style;
    const compact = source.matches(".free-print-field:not([data-field='copyStatus'])")
      ? source.hasAttribute("data-compact-label") : undefined;
    return { source, frame, html: frame.srcdoc, translate,
      size: resize ? { left, top, width, height, compact } : undefined,
      xPixels: plane.width * frame.offsetWidth / frameBounds.width / 100,
      yPixels: plane.height * frame.offsetHeight / frameBounds.height / 100 };
  };
  const queuePreview = ({ clientX, clientY, pointerId, altKey }: PointerSample) => {
    pendingPointer.current = { clientX, clientY, pointerId, altKey };
    if (previewFrame.current !== null) return;
    previewFrame.current = requestAnimationFrame(() => {
      previewFrame.current = null;
      const operation = drag.current, sample = pendingPointer.current;
      if (!operation || !sample) return;
      const rect = fromPointer(sample);
      if (operation.artwork) {
        if (rect) previewPrintArtwork(operation.artwork, operation.start, rect);
        else restorePrintArtwork(operation.artwork);
      }
      setVisual(rect);
    });
  };
  const begin = (event: PointerEvent<HTMLButtonElement>, mode: Pin["mode"]) => {
    suppressClick.current = false;
    if (disabled || event.button !== 0 || (multiMode && !groupGesture && mode !== "group-width") || (onToggleSelect && (event.shiftKey || event.ctrlKey || event.metaKey))) return;
    if (positionLocked) {
      // Keep pointer-up on the locked control rather than clearing the selection on the canvas.
      event.currentTarget.setPointerCapture(event.pointerId);
      onSelect();
      return;
    }
    const plane = event.currentTarget.closest(".nx-print-free-plane")?.getBoundingClientRect();
    if (!plane || !plane.width || !plane.height) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, start: multiMode ? rect : artworkRect, mode: multiMode && mode !== "group-width" ? "group" : mode,
      artwork: canvasOverlay && !multiMode && mode !== "group-width" ? readArtwork(event.currentTarget, plane, mode !== "move") : undefined, clientX: event.clientX, clientY: event.clientY, width: plane.width, height: plane.height };
    if (!multiMode) onSelect();
  };
  const fromPointer = (event: PointerSample) => {
    const operation = drag.current;
    if (!operation || operation.pointer !== event.pointerId || (operation.mode === "group" || operation.mode === "group-width")) return null;
    // A click selects the object; it must not clamp legacy geometry or create an undo step.
    if (Math.hypot(event.clientX - operation.clientX, event.clientY - operation.clientY) < 3) return null;
    const { start } = operation, dx = (event.clientX - operation.clientX) / operation.width * 100, dy = (event.clientY - operation.clientY) / operation.height * 100;
    const result = operation.mode === "move" ? clamp({ ...start, x: start.x + dx, y: start.y + dy })
      : resizePrintRectangle(start, operation.mode, dx, dy, clamp);
    return operation.mode === "move" && snapMove ? snapMove(result, operation.width, operation.height, event.altKey) : result;
  };
  const moveGroup = (event: PointerEvent<HTMLButtonElement>, commit: boolean) => {
    const operation = drag.current;
    if (!operation || operation.mode !== "group" || operation.pointer !== event.pointerId) return false;
    const x = event.clientX - operation.clientX, y = event.clientY - operation.clientY;
    if (Math.hypot(x, y) >= 3) {
      groupGesture?.change(x * 100 / operation.width, y * 100 / operation.height, event.altKey, commit);
      operation.dragged = true;
    } else if (!commit && operation.dragged) groupGesture?.end();
    if (commit && operation.dragged) suppressClick.current = true;
    return true;
  };
  const sizeGroup = (event: PointerEvent<HTMLButtonElement>, commit: boolean) => {
    const operation = drag.current;
    if (operation?.mode !== "group-width" || operation.pointer !== event.pointerId) return false;
    const dx = event.clientX - operation.clientX;
    if (Math.abs(dx) >= 3) groupWidth?.change(100 * dx / operation.width, commit);
    else if (!commit) groupWidth?.end();
    return true;
  };
  const stopGesture = (committed?: PrintRectangle) => {
    const operation = drag.current;
    if (operation?.mode === "group-width") groupWidth?.end();
    if (operation?.mode === "group") groupGesture?.end();
    if (previewFrame.current !== null) cancelAnimationFrame(previewFrame.current);
    previewFrame.current = null; pendingPointer.current = null;
    if (operation?.artwork && committed) {
      const artwork = operation.artwork;
      previewPrintArtwork(artwork, operation.start, committed);
      // Keep the final paint in the old iframe until React supplies the new
      // markup. If a no-op/guard rejects the update, restore the original.
      requestAnimationFrame(() => {
        if (!drag.current && artwork.frame.srcdoc === artwork.html) restorePrintArtwork(artwork);
      });
    } else restorePrintArtwork(operation?.artwork);
    drag.current = null; setVisual(null); onMoveEnd?.();
  };
  const pointer = (mode: Pin["mode"]) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => begin(event, mode),
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (sizeGroup(event, false) || moveGroup(event, false)) return;
      if (drag.current?.pointer === event.pointerId) queuePreview(event);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      if (sizeGroup(event, true) || moveGroup(event, true)) { stopGesture(); return; }
      const next = fromPointer(event);
      if (next) {
        if (onClickAt) suppressClick.current = true;
        onChange(next, drag.current?.mode === "move" ? "move" : "resize");
      }
      stopGesture(next ?? undefined);
    },
    onPointerCancel: () => stopGesture(),
    onLostPointerCapture: () => stopGesture(),
  });
  const resizeKeys = (event: import("react").KeyboardEvent<HTMLButtonElement>, edge: PrintResizeEdge) => {
    if (event.key === "Escape" && drag.current) { event.preventDefault(); event.stopPropagation(); stopGesture(); return; }
    const step = event.shiftKey ? 5 : 1;
    const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    const { left, right, top, bottom } = printResizeAxes(edge);
    if (!((left || right) && dx) && !((top || bottom) && dy)) return;
    event.preventDefault(); event.stopPropagation();
    if (!disabled && !drag.current) onChange(resizePrintRectangle(artworkRect, edge, dx, dy, clamp), "resize");
  };
  const edges = groupWidth ? resizeEdges.filter(([edge]) => edge === "right") : !multiMode ? resizeEdges : [];
  // A saved legacy value may have a caption in the same printed box. Keep the
  // label clickable, but let the value's selected outline and grips edit its whole box.
  const useArtworkRect = !!gestureRect && selected && !multiMode;
  const presentation = groupWidth?.delta ? { ...rect, width: rect.width + groupWidth.delta } : (visual ?? (useArtworkRect ? artworkRect : rect));
  const relativeHit = useArtworkRect && {
    x: (rect.x - artworkRect.x) * 100 / artworkRect.width,
    y: (rect.y - artworkRect.y) * 100 / artworkRect.height,
    width: rect.width * 100 / artworkRect.width, height: rect.height * 100 / artworkRect.height,
  };
  return <div className="nx-print-free-field" data-explorer-component={shapeId ?? textBoxId ?? id} data-position-locked={positionLocked || undefined} data-text-box={textBoxId} data-shape-object={shapeId} data-placed-field={fromBackdrop || textBoxId || shapeId ? undefined : id} data-backdrop-field={fromBackdrop && !visual ? id : undefined} data-canvas-overlay={canvasOverlay || undefined} data-field-selected={selected || undefined} data-group-width={!!groupWidth || undefined} data-resize-active={selected && edges.length > 0 && !positionLocked || undefined} style={{ ...printRectangleStyle(presentation), zIndex: layerRank, pointerEvents: useArtworkRect ? "none" : undefined }}>
    <button type="button" className="nx-print-free-move" disabled={disabled} aria-pressed={selected} style={relativeHit ? { ...printRectangleStyle(relativeHit), position: "absolute", pointerEvents: "auto" } : undefined} aria-description={positionLocked ? "Konum kilitli" : undefined} aria-label={fromBackdrop ? label + " konumunu düzenle" : (textBoxId || !showLabel) ? label + (value ? ": " + value : "") : undefined} onClick={event => {
      if (suppressClick.current) { suppressClick.current = false; return; }
      if (onClickAt && !multiMode && event.shiftKey && !event.ctrlKey && !event.metaKey && event.detail > 0) {
        onClickAt(event.clientX, event.clientY, true); return;
      }
      if (onToggleSelect && (multiMode || event.shiftKey || event.ctrlKey || event.metaKey)) onToggleSelect();
      else {
        onSelect();
        if (event.detail > 0) onClickAt?.(event.clientX, event.clientY);
      }
    }} onDoubleClick={multiMode ? undefined : event => {
      if (onEditAt && event.shiftKey) return;
      if (onEditAt) onEditAt(event.clientX, event.clientY);
      else onEdit?.();
    }}
      {...pointer("move")} onKeyDown={event => {
        const key = event.key;
        if (key === "Escape" && drag.current?.mode === "group") {
          event.preventDefault(); event.stopPropagation(); suppressClick.current = true; stopGesture(); return;
        }
        if (!multiMode && event.shiftKey && !event.ctrlKey && !event.metaKey && onExtendSelection?.(
          key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0,
          key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0)) {
          event.preventDefault(); event.stopPropagation(); return;
        }
        if (positionLocked || (multiMode && !groupGesture)) return;
        if (key === "Delete" && onDelete && !disabled && !multiMode) { event.preventDefault(); onDelete(); return; }
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
        event.preventDefault(); const step = event.shiftKey ? 5 : 1;
        const dx = key === "ArrowLeft" ? -step : key === "ArrowRight" ? step : 0;
        const dy = key === "ArrowUp" ? -step : key === "ArrowDown" ? step : 0;
        if (multiMode) groupGesture?.change(dx, dy, true, true);
        else onChange(clamp({ ...artworkRect, x: artworkRect.x + dx, y: artworkRect.y + dy }), "move");
      }}>
      {showLabel && <small>{label}</small>}<span>{value || (textBoxId ? "Serbest metin" : "-")}</span>
    </button>
    {selected && positionLocked && <span className="nx-print-component-lock" aria-hidden="true"><LockKeyhole size={11} /></span>}
    {selected && !positionLocked && edges.map(([edge, side]) =>
      <button key={edge} type="button" className="nx-print-free-resize-edge" data-edge={edge}
        aria-label={groupWidth ? label + " üzerinden ortak genişliği değiştir" : label + (side ? " " + side : "") + " boyutlandır"}
        disabled={disabled} style={useArtworkRect ? { pointerEvents: "auto" } : undefined} {...pointer(groupWidth ? "group-width" : edge)}
        onKeyDown={event => {
          if (groupWidth && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
            event.preventDefault(); event.stopPropagation();
            if (!drag.current) groupWidth.change((event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 5 : 1), true);
          } else resizeKeys(event, edge);
        }} />)}
    {children}
  </div>;
}
