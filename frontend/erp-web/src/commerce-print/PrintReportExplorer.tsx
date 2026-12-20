import { useId, useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, CornerDownRight, ChevronRight, FileText, Layers, Rows3, Table2, Group, LockKeyhole, Minus, Search, Square, Trash2, Type } from "lucide-react";
import type { PrintLayerAction } from "./printLayerOrder";
import type { PrintHeightSection } from "./printSectionHeights";
import type { PrintSectionMove } from "./printSectionMove";
import { normalizePrintFieldSearch } from "./PrintFieldPicker";

export type PrintExplorerItem = {
  id: string;
  label: string;
  kind: "field" | "text" | "line" | "rectangle";
  positionLocked?: boolean;
  select: (extend: boolean) => void;
};

export type PrintExplorerNode = {
  id: string; label: string; icon?: "report" | "band" | "table" | "row" | "field";
  children?: readonly PrintExplorerNode[]; item?: PrintExplorerItem;
  selected?: boolean; select?: () => void;
};
export type PrintExplorerDrag = { id: string; band: string };
export type PrintExplorerDrop = { band: string; sibling?: string; edge?: "before" | "after" };
type ExplorerDragActions = {
  start: (event: DragEvent<HTMLElement>, source: PrintExplorerDrag) => void;
  end: () => void;
  enabled: (id: string) => boolean;
  over: (event: DragEvent<HTMLElement>, target: PrintExplorerDrop, id: string) => void;
  leave: (event: DragEvent<HTMLElement>, id: string) => void;
  drop: (event: DragEvent<HTMLElement>, target: PrintExplorerDrop) => void;
  mark: { id: string; edge: "before" | "after" | "band" } | null;
};
export function filterPrintExplorer(nodes: readonly PrintExplorerNode[], matches: (label: string) => boolean): PrintExplorerNode[] {
  return nodes.flatMap(node => {
    if (matches(node.label)) return [node];
    const children = node.children && filterPrintExplorer(node.children, matches);
    return children?.length ? [{ ...node, children }] : [];
  });
}

const layerButtons = [
  ["front", "En öne getir", ArrowUpToLine],
  ["forward", "Bir öne getir", ArrowUp],
  ["backward", "Bir arkaya gönder", ArrowDown],
  ["back", "En arkaya gönder", ArrowDownToLine],
] as const;

export function PrintReportExplorer({ items, savedGroups, selected, onRows, disabled, canMoveLayer, onMoveLayer, sectionMoves, onMoveSection, onDelete, hierarchy, canDragItem, canDropItem, onDropItem }: {
  items: readonly PrintExplorerItem[];
  hierarchy?: readonly PrintExplorerNode[];
  savedGroups?: readonly { label: string; title: string; size: number; active: boolean; select: () => void }[];
  selected: readonly string[];
  onRows: () => void;
  onDelete?: () => void;
  disabled: boolean;
  canMoveLayer?: (action: PrintLayerAction) => boolean;
  onMoveLayer?: (action: PrintLayerAction) => void;
  sectionMoves?: readonly { section: PrintHeightSection; label: string; state: PrintSectionMove["state"] }[];
  onMoveSection?: (section: PrintHeightSection) => void;
  canDragItem?: (id: string) => boolean;
  canDropItem?: (source: PrintExplorerDrag, target: PrintExplorerDrop) => boolean;
  onDropItem?: (source: PrintExplorerDrag, target: PrintExplorerDrop) => void;
}) {
  const [query, setQuery] = useState("");
  const dragging = useRef<PrintExplorerDrag | null>(null);
  const [mark, setMark] = useState<ExplorerDragActions["mark"]>(null);
  const finishDrag = () => { dragging.current = null; setMark(null); };
  const drag: ExplorerDragActions = {
    mark, end: finishDrag,
    enabled: id => !disabled && !!canDragItem?.(id),
    start: (event, source) => {
      if (disabled || !canDragItem?.(source.id)) { event.preventDefault(); return; }
      dragging.current = source;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-nexora-report-tree", source.id);
    },
    over: (event, target, id) => {
      const source = dragging.current;
      if (!source || disabled) return;
      if (!canDropItem?.(source, target)) { setMark(null); return; }
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const edge = source.band === target.band ? target.edge ?? "band" : "band";
      setMark(current => current?.id === id && current.edge === edge ? current : { id, edge });
    },
    leave: (event, id) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))
        setMark(current => current?.id === id ? null : current);
    },
    drop: (event, target) => {
      const source = dragging.current;
      if (!source || disabled) return;
      event.preventDefault();
      if (canDropItem?.(source, target)) onDropItem?.(source, target);
      finishDrag();
    },
  };
  const searchId = useId();
  const moveId = useId();
  const [section, setSection] = useState("");
  const destination = sectionMoves?.find(option => option.section === section && option.state === "moved");
  const words = normalizePrintFieldSearch(query).split(/\s+/).filter(Boolean);
  const matches = (label: string) => words.every(word => normalizePrintFieldSearch(label).includes(word));
  const groups = [
    { name: "Veri alanları", items: items.filter(item => item.kind === "field") },
    { name: "Serbest bileşenler", items: items.filter(item => item.kind !== "field") },
  ].map(group => ({ ...group, items: group.items.filter(item => matches(item.label)) })).filter(group => group.items.length);
  const visibleGroups = savedGroups?.filter(group => matches(group.label + " " + group.title)) ?? [];
  const showRows = !hierarchy && matches("Belge Satırları Tablo Satır Sütunları");
  const nodes = hierarchy ? filterPrintExplorer(hierarchy, matches) : [];
  return <nav aria-label="Rapor Gezgini" className="nx-print-rows-tree nx-print-report-explorer" onKeyDown={event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !(event.target instanceof HTMLElement)) return;
      const target = event.target;
      if (!target.closest(".nx-print-explorer-tree-list") || !target.matches("summary,button.nx-print-explorer-node")) return;
      const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>(".nx-print-explorer-tree-list :is(summary,button.nx-print-explorer-node:not(:disabled))")]
        .filter(entry => entry.getClientRects().length > 0);
      const index = focusable.indexOf(target);
      let next: HTMLElement | undefined | null;
      const own = target.tagName === "SUMMARY" && target.parentElement instanceof HTMLDetailsElement ? target.parentElement : null;
      if (event.key === "ArrowDown") next = focusable[index + 1];
      else if (event.key === "ArrowUp") next = focusable[index - 1];
      else if (event.key === "Home") next = focusable[0];
      else if (event.key === "End") next = focusable.at(-1);
      else if (event.key === "ArrowRight" && own) { if (!own.open) own.open = true; else next = focusable[index + 1]; }
      else if (event.key === "ArrowLeft") {
        if (own?.open) own.open = false;
        else next = target.closest("ul")?.closest("details")?.querySelector<HTMLElement>(":scope > summary");
      } else return;
      event.preventDefault(); event.stopPropagation(); next?.focus();
    }} onDragOver={event => {
      if (disabled || !dragging.current) return;
      const scroller = event.currentTarget.closest<HTMLElement>(".nx-print-inspector-navigation");
      if (!scroller || scroller.scrollHeight <= scroller.clientHeight) return;
      const bounds = scroller.getBoundingClientRect();
      const edge = Math.min(34, bounds.height / 5);
      if (event.clientY < bounds.top + edge && scroller.scrollTop > 0) scroller.scrollTop -= 16;
      else if (event.clientY > bounds.bottom - edge && scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight) scroller.scrollTop += 16;
    }}>
    <header className="nx-print-report-tree-heading"><ListTreeIcon /><strong>Rapor Gezgini</strong>{onDelete && <button type="button" aria-label="Seçili öğeyi sil" title="Seçili öğeyi sil"
      disabled={disabled} onClick={onDelete}><Trash2 size={14} aria-hidden="true" /></button>}</header>
    <label htmlFor={searchId} className="nx-print-explorer-search">
      <Search size={13} aria-hidden="true" />
      <input id={searchId} aria-label="Tuvalde bileşen ara" placeholder="Bileşen ara" type="search" value={query}
        onChange={event => setQuery(event.currentTarget.value)} />
    </label>
    {onMoveLayer && <div className="nx-print-layer-actions" role="group" aria-label="Katman sırası">
      {layerButtons.map(([action, label, Icon]) => <button key={action} type="button" title={label}
        aria-label={label} disabled={!canMoveLayer?.(action)} onClick={() => onMoveLayer(action)}><Icon size={14} aria-hidden="true" /></button>)}
    </div>}
    {!!sectionMoves?.length && onMoveSection && <div className="nx-print-explorer-section-move">
      <label htmlFor={moveId}>Bölüme taşı</label>
      <div>
        <select id={moveId} value={destination?.section ?? ""} disabled={disabled} onChange={event => setSection(event.currentTarget.value)}>
          <option value="">Bölüm seçin</option>
          {sectionMoves.map(option => <option key={option.section} value={option.section} disabled={option.state !== "moved"}>
            {option.label}{option.state === "no-room" ? " (yer yok)" : option.state === "already-there" ? " (mevcut)" : ""}
          </option>)}
        </select>
        <button type="button" aria-label="Bileşenleri bölüme taşı" title="Bileşenleri bölüme taşı"
          disabled={disabled || !destination} onClick={() => {
            if (!destination) return;
            onMoveSection(destination.section); setSection("");
          }}><CornerDownRight size={15} aria-hidden="true" /></button>
      </div>
    </div>}
    {showRows && <button type="button" onClick={onRows}>Belge Satırları</button>}
    {!!visibleGroups.length && <details className="nx-print-saved-groups" open>
      <summary>Kayıtlı gruplar ({visibleGroups.length})</summary>
      {visibleGroups.map(group => <button key={group.label} type="button" title={group.title} aria-label={group.label}
        aria-pressed={group.active} disabled={disabled} onClick={group.select}>
        <Group size={13} aria-hidden="true" /> <span>{group.label} · {group.size} bileşen</span>
      </button>)}
    </details>}
    {!(hierarchy ? nodes.length : groups.length) && !visibleGroups.length && !showRows && <p role="status">Eşleşen bileşen yok.</p>}
    {!!hierarchy && !!nodes.length && <PrintExplorerBranch nodes={[{ id:"report-root", label:"Rapor", icon:"report", children:nodes }]}
      selected={selected} disabled={disabled} drag={drag} />}
    {!hierarchy && groups.map(group => <details key={group.name} open>
      <summary>{group.name} ({group.items.length})</summary>
      {group.items.map(item => {
        const Icon = item.kind === "line" ? Minus : item.kind === "rectangle" ? Square : Type;
        return <button key={item.id} type="button" aria-pressed={selected.includes(item.id)} title={item.positionLocked ? item.label + " · Konum kilitli" : item.label} aria-description={item.positionLocked ? "Konum kilitli" : undefined}
          disabled={disabled} onClick={event => item.select(event.shiftKey || event.ctrlKey || event.metaKey)}>
          <Icon size={13} aria-hidden="true" /> <span>{item.label}</span>{item.positionLocked && <LockKeyhole size={12} aria-hidden="true" />}
        </button>;
      })}
    </details>)}
  </nav>;
}
function ListTreeIcon() { return <Layers size={17} aria-hidden="true" />; }

function PrintExplorerBranch({ nodes, selected, disabled, band, drag }: {
  nodes: readonly PrintExplorerNode[]; selected: readonly string[]; disabled: boolean; band?: string; drag: ExplorerDragActions;
}) {
  return <ul className="nx-print-explorer-tree-list">
    {nodes.map(node => {
      const icon = node.item?.kind === "line" ? Minus : node.item?.kind === "rectangle" ? Square
        : node.icon === "report" ? FileText : node.icon === "table" ? Table2 : node.icon === "row" ? Rows3
        : node.icon === "band" ? Layers : Type;
      const Icon = icon;
      const isSelected = node.selected || (node.item ? selected.includes(node.item.id) : false);
      const leaf = node.item, action = node.select;
      const childBand = node.icon === "band" ? node.id : band;
      const target = (event: DragEvent<HTMLElement>): PrintExplorerDrop => {
        if (!leaf) return { band: childBand ?? "" };
        const bounds = event.currentTarget.getBoundingClientRect();
        return { band: band ?? "", sibling: leaf.id, edge: event.clientY < bounds.top + bounds.height / 2 ? "before" : "after" };
      };
      const dropHandlers = {
        "data-explorer-drop": drag.mark?.id === node.id ? drag.mark.edge : undefined,
        onDragOver: (event: DragEvent<HTMLElement>) => drag.over(event, target(event), node.id),
        onDragLeave: (event: DragEvent<HTMLElement>) => drag.leave(event, node.id),
        onDrop: (event: DragEvent<HTMLElement>) => drag.drop(event, target(event)),
      };
      return <li key={node.id}>
        {node.children?.length ? <details open>
          <summary {...dropHandlers} draggable={!!leaf && drag.enabled(leaf.id)}
            onDragStart={leaf ? event => drag.start(event, { id: leaf.id, band: band ?? "" }) : undefined}
            onDragEnd={leaf ? drag.end : undefined}>
            <ChevronRight size={13} aria-hidden="true" /><Icon size={14} aria-hidden="true" /><span>{node.label}</span></summary>
          <PrintExplorerBranch nodes={node.children} selected={selected} disabled={disabled} band={childBand} drag={drag} />
        </details> : <button type="button" className="nx-print-explorer-node" aria-pressed={isSelected}
          {...dropHandlers} draggable={!!leaf && drag.enabled(leaf.id)}
          onDragStart={leaf ? event => drag.start(event, { id: leaf.id, band: band ?? "" }) : undefined}
          onDragEnd={leaf ? drag.end : undefined}
          disabled={disabled || !action && !leaf} title={leaf?.positionLocked ? node.label + " · Konum kilitli" : node.label}
          onClick={event => leaf ? leaf.select(event.shiftKey || event.ctrlKey || event.metaKey) : action?.()}>
          <Icon size={15} aria-hidden="true" /><span>{node.label}</span>
          {leaf?.positionLocked && <LockKeyhole size={12} aria-hidden="true" />}
        </button>}
      </li>;
    })}
  </ul>;
}
