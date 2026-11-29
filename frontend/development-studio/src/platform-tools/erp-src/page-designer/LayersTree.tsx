import { Fragment, useEffect, useMemo, useRef, type DragEvent } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2, type LucideIcon } from "lucide-react";
import { buildLayerTree, filterLayerTree, matchesTerm, type ChildGroup } from "./leftPanelModel";

/** Katmanlar bölümünün bir bileşeni; `children` sekme/pencere sahipliğidir (sekme etiketiyle). */
export type LayerItem = { id: string; name?: string; label: string; typeLabel: string; /** Izgara genişliği; kalıplı sayfada verilmez (danışmana gösterilmez). */ span?: number; hidden?: boolean; icon: LucideIcon; children: ChildGroup[];
  /** Tür adının yerine gösterilen alt satır (ör. "3 alan", "Eylem alanı"); verilmezse tür adı, ad ile aynıysa hiç. */
  detail?: string;
  /** Aynı bölümü paylaşan ardışık kök katmanlar tek başlık altında toplanır (ör. "Göstergeler", "Pencereler"). */
  section?: string };

/** Katmanın alt satırı: ad ile aynı olan tür adı tekrarlanmaz; ızgara genişliği yalnız kalıpsız sayfada gelir. */
export function layerSubtitle(item: Pick<LayerItem, "label" | "typeLabel" | "detail" | "span">, group?: string): string {
  const kind = item.detail ?? item.typeLabel;
  const same = kind.trim().toLocaleLowerCase("tr-TR") === item.label.trim().toLocaleLowerCase("tr-TR");
  return [group, same ? "" : kind, item.span === undefined ? "" : `${item.span}/12`].filter(Boolean).join(" · ");
}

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
  const sectionOf = (id: string) => (byId.get(id)?.section && tree.find((node) => node.id === id)?.depth === 0 ? byId.get(id)?.section : undefined);
  const shownCount = items.filter((item) => !item.hidden).length;
  return <><p className="pd-layer-summary">{shownCount} bileşen · tüm sayfa</p><ol className="pd-layers pd-layer-tree" ref={listRef}>{visible.map((node, at) => {
    const item = byId.get(node.id);
    if (!item) return null;
    const Icon = item.icon;
    const root = node.depth === 0;
    const index = node.index;
    const dragRoot = root && reorderable;
    const movable = (delta: -1 | 1) => canEdit && (canMove ? canMove(index, node.id, delta) : delta < 0 ? index > 0 : index < last);
    const drop = dragRoot && dropTarget?.index === index ? `drop-${dropTarget.edge}-v` : "";
    const section = sectionOf(node.id);
    const startsSection = !!section && (at === 0 || sectionOf(visible[at - 1].id) !== section);
    const sectionSize = startsSection ? visible.filter((other) => sectionOf(other.id) === section).length : 0;
    const row = <li key={node.id} data-layer-id={node.id} className={`${selectedId === node.id ? "is-selected" : ""}${item.hidden ? " is-hidden" : ""} ${drop}`} style={{ paddingLeft: 2 + (node.depth + (section ? 1 : 0)) * 14 }}
      draggable={canEdit && dragRoot}
      onDragStart={dragRoot ? (event) => onDragStart(index, node.id, event) : undefined}
      onDragEnd={dragRoot ? onDragEnd : undefined}
      onDragOver={dragRoot ? (event) => { event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); onDragOver(index, event.clientY < rect.top + rect.height / 2 ? "before" : "after"); } : undefined}
      onDrop={dragRoot ? (event) => onDrop(dropTarget?.index === index && dropTarget.edge === "after" ? index + 1 : index, event) : undefined}>
      <button type="button" className="pd-layer-open" aria-current={selectedId === node.id ? "true" : undefined} onClick={() => onSelect(node.id)}><Icon size={14}/>
        <span><b>{item.label}</b>{layerSubtitle(item, node.group) && <small>{layerSubtitle(item, node.group)}</small>}</span></button>
      {onVisibility && <button type="button" className="pd-layer-action" title={item.hidden ? "Gizli · göstermek için tıklayın" : "Görünür · gizlemek için tıklayın"} aria-label={`${item.label} görünürlüğü`} data-hidden={item.hidden ? "true" : undefined} onClick={() => onVisibility(node.id)}>{item.hidden ? <EyeOff size={13}/> : <Eye size={13}/>}</button>}
      {root && <span className="pd-layer-actions">
        <button type="button" title="Yukarı taşı" aria-label="Yukarı taşı" disabled={!movable(-1)} onClick={() => onMove(index, -1)}><ArrowUp size={13}/></button>
        <button type="button" title="Aşağı taşı" aria-label="Aşağı taşı" disabled={!movable(1)} onClick={() => onMove(index, 1)}><ArrowDown size={13}/></button>
      </span>}
      {onDelete && <button type="button" className="pd-layer-delete" title={deleteBlocked?.(node.id) ?? "Sil"} aria-label={`${item.label} sil`} disabled={!canEdit || !!deleteBlocked?.(node.id)} onClick={() => onDelete(node.id)}><Trash2 size={13}/></button>}
    </li>;
    return startsSection ? <Fragment key={node.id}><li className="pd-layer-section" role="presentation"><b>{section}</b><small>{sectionSize} bileşen</small></li>{row}</Fragment> : row;
  })}</ol></>;
}
