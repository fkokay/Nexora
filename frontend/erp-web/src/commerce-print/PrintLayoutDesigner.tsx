import { ArrowDown, ArrowUp, GripVertical, RotateCcw } from "lucide-react";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { printableCompanyTitle, type PrintTemplate, type PrintableDocument } from "./commercePrint";
import { PrintStudio } from "./PrintStudio";
import { movePrintBlock, nudgePrintBlock, printBlockBoundary, printBlocks, readPrintBlock, standardPrintBlockOrder, validPrintOrder, type PrintBlock, type PrintOrderItem } from "./printBlockOrder";
import type { SalesOrderDesign } from "./salesOrderDesign";

const MIME = "application/x-nexora-print-block";
const labels = Object.fromEntries(printBlocks.map(({ id, label }) => [id, label])) as Record<PrintBlock, string>;

export function PrintLayoutDesigner({ template, record, disabled, onChange, selected, onSelect: select, onDesignChange, properties, actions, children }: {
  template: PrintTemplate; record: PrintableDocument; disabled: boolean; onChange: (order: PrintOrderItem[] | null) => void;
  selected: PrintBlock; onSelect: (block: PrintBlock) => void; onDesignChange: (design: SalesOrderDesign | null) => void;
  properties: ReactNode; actions: ReactNode; children: ReactNode;
}) {
  const order = validPrintOrder(template.blockOrder) ? template.blockOrder : standardPrintBlockOrder;
  const canvas = useRef<HTMLElement>(null);
  const [dragged, setDragged] = useState<PrintBlock | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const boundary = order.indexOf(printBlockBoundary);
  const unavailable: Record<PrintBlock, string> = {
    company: !template.showLogo ? "Gizli" : printableCompanyTitle(record, template) ? "" : "Boş",
    subtitle: template.subtitle.trim() ? "" : "Boş",
    notes: !template.showNotes ? "Gizli" : record.notes ? "" : "Boş",
    footer: template.footer.trim() ? "" : "Boş",
  };
  const update = (next: PrintOrderItem[], block: PrintBlock) => {
    if (disabled) return;
    select(block);
    if (next.every((item, i) => item === order[i])) return;
    onChange(next);
    setStatus(`${labels[block]}: ${next.indexOf(block) < next.indexOf(printBlockBoundary) ? "üst alan" : "alt alan"}, sıra güncellendi.`);
  };
  const endDrag = () => { setDragged(null); setOver(null); };
  const start = (event: DragEvent, block: PrintBlock) => {
    if (disabled) { event.preventDefault(); return; }
    select(block);
    event.dataTransfer.setData(MIME, block);
    event.dataTransfer.effectAllowed = "move";
    setDragged(block);
  };
  const dropAt = (event: DragEvent, before: PrintOrderItem | null) => {
    if (!disabled && event.dataTransfer.types.includes(MIME)) {
      event.preventDefault();
      const block = readPrintBlock(event.dataTransfer.getData(MIME));
      if (block && dragged === block) update(movePrintBlock(order, block, before), block);
      endDrag();
    }
  };
  const target = (before: PrintOrderItem | null, key: string) => ({
    onDragOver: (event: DragEvent) => {
      if (disabled || !dragged || !event.dataTransfer.types.includes(MIME)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setOver(key);
    },
    onDrop: (event: DragEvent) => dropAt(event, before),
  });
  const nudge = (block: PrintBlock, delta: -1 | 1) => update(nudgePrintBlock(order, block, delta), block);
  const blockButton = (id: PrintBlock, atCanvas: boolean) => <button type="button" key={id} aria-pressed={selected === id}
    className="nx-print-design-block" data-print-layer={atCanvas ? id : undefined} disabled={disabled} draggable={!disabled}
    onClick={() => select(id)} onDragStart={(event) => start(event, id)} onDragEnd={endDrag}
    onKeyDown={(event) => {
      if (!atCanvas || !(event.key === "ArrowUp" || event.key === "ArrowDown")) return;
      event.preventDefault();
      nudge(id, event.key === "ArrowUp" ? -1 : 1);
      requestAnimationFrame(() => canvas.current?.querySelector<HTMLButtonElement>(`[data-print-layer="${id}"]`)?.focus());
    }}>
    <GripVertical aria-hidden="true" size={15} /><span>{labels[id]}</span>{atCanvas && unavailable[id] && <small>{unavailable[id]}</small>}
  </button>;
  const zone = (top: boolean) => {
    const items = (top ? order.slice(0, boundary) : order.slice(boundary + 1)).filter((item): item is PrintBlock => item !== printBlockBoundary);
    const key = top ? "top" : "bottom";
    return <>
      <div className="nx-print-design-layers">
        {items.map((id) => <div key={id} data-drop-active={over === id || undefined} {...target(id, id)}>{blockButton(id, true)}</div>)}
        <div aria-hidden="true" className="nx-print-design-drop" data-drop-active={over === key || undefined} {...target(top ? printBlockBoundary : null, key)}>
          {items.length === 0 ? "Bileşen bırakın" : "+"}
        </div>
      </div>
    </>;
  };
  const blocks = <>
      <h3>Bileşenler</h3>
      <p>Tuvale sürükleyin veya bir bileşen seçip taşıma düğmelerini kullanın.</p>
      {printBlocks.map(({ id }) => blockButton(id, false))}
      <div className="nx-print-design-nudges" aria-label={`${labels[selected]} konumu`}>
        <button type="button" className="secondary" disabled={disabled || order[0] === selected} onClick={() => nudge(selected, -1)}><ArrowUp size={14} aria-hidden="true" /> Yukarı</button>
        <button type="button" className="secondary" disabled={disabled || order.at(-1) === selected} onClick={() => nudge(selected, 1)}><ArrowDown size={14} aria-hidden="true" /> Aşağı</button>
      </div>
      <button type="button" className="secondary nx-print-design-reset" disabled={disabled || template.blockOrder == null}
        onClick={() => { onChange(null); setStatus("Standart bileşen sırası geri yüklendi."); }}><RotateCcw size={14} aria-hidden="true" /> Standart sıra</button>
      <p role="status">{status}</p>
  </>;
  return <PrintStudio template={template} record={record} disabled={disabled} onChange={onDesignChange}
    canvasRef={canvas} blocks={blocks} topBlocks={zone(true)} bottomBlocks={zone(false)} properties={properties} actions={actions}>
    {children}
  </PrintStudio>;
}
