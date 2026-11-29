import { useEffect, useMemo, useRef, type DragEvent } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2, type LucideIcon } from "lucide-react";
import { buildLayerTree, filterLayerTree, matchesTerm, type ChildGroup } from "./leftPanelModel";

/** Katmanlar bölümünün bir bileşeni; `children` sekme/pencere sahipliğidir (sekme etiketiyle). */
export type LayerItem = { id: string; name?: string; label: string; typeLabel: string; /** Izgara genişliği; kalıplı sayfada verilmez (danışmana gösterilmez). */ span?: number; hidden?: boolean; icon: LucideIcon; children: ChildGroup[] };

type Props = {
  items: LayerItem[];
  search: string;
  canEdit: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  dropTarget: { index: number; edge: "before" | "after" } | null;
  onDragStart: (index: number, id: string, event: DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (index: number, edge: "before" | "after") => void;
  onDrop: (index: number, event: DragEvent) => void;
  onMove: (index: number, delta: number) => void;
  onDelete?: (id: string) => void;
  onVisibility?: (id: string) => void;
  deleteBlocked?: (id: string) => string | undefined;
  /** Kök (üst düzey) bileşen sayısı: `items` bunlardan sonra kartların çocuklarını da taşıyabilir. */
  rootCount?: number;
  /** false: kök katmanlar sürüklenmez, bırakma yeri gösterilmez (serbest gövdede sıra bölüm ve `members` sırasıdır). */
  reorderable?: boolean;
  /** Verilirse ↑ / ↓ düğmesinin açık olup olmadığını bu belirler (varsayılan: dizideki yer). */
  canMove?: (index: number, id: string, delta: -1 | 1) => boolean;
};

/**
 * Katman ağacı: sekme ve pencere içindeki bileşenler sahibinin altında girintili. Kök katmanlar sürüklenerek ya da oklarla
 * taşınır; iç katmanların yeri sahibinin ayarlarından değişir. Tuvalde seçilen bileşen burada vurgulanır ve görünür kaydırılır.
 */
export default function LayersTree({ items, search, canEdit, selectedId, onSelect, dropTarget, onDragStart, onDragEnd, onDragOver, onDrop, onMove, rootCount, reorderable = true, canMove, onDelete, onVisibility, deleteBlocked }: Props) {
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const tree = useMemo(() => buildLayerTree(items, (item) => item.children), [items]);
  const visible = useMemo(() => filterLayerTree(tree, (id) => {
    const item = byId.get(id);
    return !!item && matchesTerm(search, item.label, item.typeLabel, item.name, item.id);
  }), [tree, byId, search]);
  const listRef = useRef<HTMLOListElement | null>(null);
  useEffect(() => {
    if (!selectedId || !listRef.current) return;
    const element = listRef.current.querySelector<HTMLElement>(`[data-layer-id="${CSS.escape(selectedId)}"]`);
    element?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  if (items.length === 0) return <p className="pd-empty-note">Sayfada henüz bileşen yok.</p>;
  if (visible.length === 0) return <p className="pd-empty-note">“{search.trim()}” ile eşleşen katman yok.</p>;
  const last = (rootCount ?? items.length) - 1;
  return <ol className="pd-layers pd-layer-tree" ref={listRef}>{visible.map((node) => {
    const item = byId.get(node.id);
    if (!item) return null;
    const Icon = item.icon;
    const root = node.depth === 0;
    const index = node.index;
    const dragRoot = root && reorderable;
    const movable = (delta: -1 | 1) => canEdit && (canMove ? canMove(index, node.id, delta) : delta < 0 ? index > 0 : index < last);
    const drop = dragRoot && dropTarget?.index === index ? `drop-${dropTarget.edge}-v` : "";
    return <li key={node.id} data-layer-id={node.id} className={`${selectedId === node.id ? "is-selected" : ""} ${drop}`} style={{ paddingLeft: 2 + node.depth * 14 }}
      draggable={canEdit && dragRoot}
      onDragStart={dragRoot ? (event) => onDragStart(index, node.id, event) : undefined}
      onDragEnd={dragRoot ? onDragEnd : undefined}
      onDragOver={dragRoot ? (event) => { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); onDragOver(index, event.clientY < rect.top + rect.height / 2 ? "before" : "after"); } : undefined}
      onDrop={dragRoot ? (event) => onDrop(dropTarget?.index === index && dropTarget.edge === "after" ? index + 1 : index, event) : undefined}>
      <button type="button" className="pd-layer-open" aria-current={selectedId === node.id ? "true" : undefined} onClick={() => onSelect(node.id)}><Icon size={14}/>
        <span><b>{item.label}</b><small>{node.group ? `${node.group} · ` : ""}{item.typeLabel}{item.span === undefined ? "" : ` · ${item.span}/12`}</small></span></button>
      {onVisibility && <button type="button" className="pd-layer-action" title="Görünürlüğü değiştir" aria-label={`${item.label} görünürlüğü`} onClick={() => onVisibility(node.id)}>{item.hidden ? <EyeOff size={13}/> : <Eye size={13}/>}</button>}
      {root && <span className="pd-layer-actions">
        <button type="button" title="Yukarı taşı" aria-label="Yukarı taşı" disabled={!movable(-1)} onClick={() => onMove(index, -1)}><ArrowUp size={13}/></button>
        <button type="button" title="Aşağı taşı" aria-label="Aşağı taşı" disabled={!movable(1)} onClick={() => onMove(index, 1)}><ArrowDown size={13}/></button>
      </span>}
      {onDelete && <button type="button" className="pd-layer-delete" title={deleteBlocked?.(node.id) ?? "Sil"} aria-label={`${item.label} sil`} disabled={!canEdit || !!deleteBlocked?.(node.id)} onClick={() => onDelete(node.id)}><Trash2 size={13}/></button>}
    </li>;
  })}</ol>;
}
