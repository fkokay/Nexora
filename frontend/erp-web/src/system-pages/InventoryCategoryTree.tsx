import { type CSSProperties, type KeyboardEvent, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Folder, List, Network } from "lucide-react";
import type { RowAction } from "../TenantCustomPage";
import type { QueryState } from "../custom-page/usePageQueries";
import { RowActionsMenu } from "../page-templates/RowActionsMenu";
import "./inventory-category-tree.css";

type Row = Record<string, unknown>;
type Branch = { id: string; row: Row; parent: string | null; childIds: string[] };
const asId = (raw: unknown) => typeof raw === "string" && raw.length > 0 ? raw : null;

export function InventoryCategoryViews({ tree, onChange }: { tree: boolean; onChange: (tree: boolean) => void }) {
  return <span role="group" aria-label="Kategori görünümü" className="nx-category-views">
    <button type="button" title="Liste görünümü" aria-label="Liste görünümü" aria-pressed={!tree} onClick={() => onChange(false)}><List size={16} aria-hidden="true" /></button>
    <button type="button" title="Ağaç görünümü" aria-label="Ağaç görünümü" aria-pressed={tree} onClick={() => onChange(true)}><Network size={15} aria-hidden="true" /></button>
  </span>;
}

/** Retain matching categories and their ancestors. No category is matched by its name or inferred relationships. */
function visibleForest(rows: readonly Row[], matches: readonly Row[]) {
  const nodes = new Map<string, Branch>();
  for (const row of rows) {
    const id = asId(row.id);
    if (id && !nodes.has(id)) nodes.set(id, { id, row, parent: asId(row.parentCategoryId), childIds: [] });
  }
  // Tolerate imported/cached records with lost relationships without duplicating or hiding any node.
  for (const node of nodes.values()) {
    if (node.parent && !nodes.has(node.parent)) node.parent = null;
    const seen = new Set([node.id]);
    for (let parentId = node.parent; parentId; parentId = nodes.get(parentId)?.parent ?? null) {
      if (seen.has(parentId)) { node.parent = null; break; }
      seen.add(parentId);
    }
  }
  const shown = new Set<string>();
  const exact = new Set(matches.map((row) => asId(row.id)));
  for (const node of nodes.values()) {
    if (!exact.has(node.id)) continue;
    for (let id: string | null = node.id; id && !shown.has(id); id = nodes.get(id)?.parent ?? null) shown.add(id);
  }
  const roots: string[] = [];
  for (const node of nodes.values()) {
    if (!shown.has(node.id)) continue;
    const parent = node.parent ? nodes.get(node.parent) : undefined;
    if (parent) parent.childIds.push(node.id); else roots.push(node.id);
  }
  return { nodes, roots, exact };
}

export function useInventoryCategoryTreeState() {
  const [active, setActive] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [filteredClosed, setFilteredClosed] = useState<{ matches: readonly Row[]; ids: ReadonlySet<string> }>();
  return { active, setActive, expanded, setExpanded, filteredClosed, setFilteredClosed };
}

export type InventoryCategoryTreeState = ReturnType<typeof useInventoryCategoryTreeState>;

export function InventoryCategoryTree({ source, filtered, selection, select, actions, status, state }: {
  source: QueryState; filtered: QueryState; selection?: Row | null; select: (row: Row) => void;
  actions: RowAction[]; status?: { tone: string; text: string } | null; state: InventoryCategoryTreeState;
}) {
  const refs = useRef(new Map<string, HTMLDivElement>());
  const { active, setActive, expanded, setExpanded, filteredClosed, setFilteredClosed } = state;
  const { nodes, roots, exact } = useMemo(() => visibleForest(source.rows, filtered.rows), [source.rows, filtered.rows]);
  const searching = source.rows !== filtered.rows;
  const isOpen = (id: string) => searching ? !(filteredClosed?.matches === filtered.rows && filteredClosed.ids.has(id)) : expanded.has(id);
  const toggle = (node: Branch) => {
    if (searching) setFilteredClosed((previous) => {
      const ids = new Set(previous?.matches === filtered.rows ? previous.ids : []);
      if (ids.has(node.id)) ids.delete(node.id); else ids.add(node.id);
      return { matches: filtered.rows, ids };
    });
    else setExpanded((previous) => {
      const ids = new Set(previous);
      if (ids.has(node.id)) ids.delete(node.id); else ids.add(node.id);
      return ids;
    });
  };
  // Flat DOM with explicit ARIA levels avoids nested overflow and keeps very deep imports scrollable.
  const visible: { node: Branch; depth: number; pos: number; size: number }[] = [];
  const stack = roots.map((id, i) => ({ id, depth: 1, pos: i + 1, size: roots.length })).reverse();
  while (stack.length) {
    const next = stack.pop()!;
    const node = nodes.get(next.id)!;
    visible.push({ node, depth: next.depth, pos: next.pos, size: next.size });
    if (isOpen(node.id)) for (let i = node.childIds.length - 1; i >= 0; i--)
      stack.push({ id: node.childIds[i], depth: next.depth + 1, pos: i + 1, size: node.childIds.length });
  }
  const activeId = visible.some(({ node }) => node.id === active) ? active
    : visible.find(({ node }) => node.id === selection?.id)?.node.id ?? visible[0]?.node.id;
  const picked = visible.find(({ node }) => node.id === selection?.id)?.node;
  const pickedActions = picked && actions.filter((action) => action.visible(picked.row));
  const move = (id: string | undefined) => { if (id) { setActive(id); refs.current.get(id)?.focus(); } };
  function key(event: KeyboardEvent<HTMLDivElement>, node: Branch, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowDown": move(visible[index + 1]?.node.id); break;
      case "ArrowUp": move(visible[index - 1]?.node.id); break;
      case "Home": move(visible[0]?.node.id); break;
      case "End": move(visible.at(-1)?.node.id); break;
      case "ArrowRight":
        if (node.childIds.length) { if (isOpen(node.id)) move(node.childIds[0]); else toggle(node); }
        break;
      case "ArrowLeft": if (node.childIds.length && isOpen(node.id)) toggle(node); else move(node.parent ?? undefined); break;
      case "Enter": select(node.row); if (node.childIds.length) toggle(node); break;
      case " ": select(node.row); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  if (source.error) return <p className="nx-category-tree-message" role="alert">{source.error}</p>;
  return <section className="nx-category-tree-frame" aria-label="Kategori ağaç alanı" aria-busy={source.loading || undefined}>
    {status && <p className="nx-category-tree-message" role={status.tone === "error" ? "alert" : "status"}>{status.text}</p>}
    {picked && !!pickedActions?.length && <div className="nx-category-tree-command">
      <span>{String(picked.row.name ?? "")}</span><RowActionsMenu row={picked.row} actions={pickedActions} label="Seçili kategori işlemleri" />
    </div>}
    <div className="nx-category-tree" role="tree" aria-label="Kategori ağacı">
      {visible.map(({ node, depth, pos, size }, index) => <div key={node.id} role="treeitem" aria-level={depth}
        aria-posinset={pos} aria-setsize={size} aria-selected={node.id === selection?.id} aria-expanded={node.childIds.length ? isOpen(node.id) : undefined}
        tabIndex={node.id === activeId ? 0 : -1} className={!exact.has(node.id) ? "is-filter-context" : undefined}
        ref={(element) => { if (element) refs.current.set(node.id, element); else refs.current.delete(node.id); }}
        style={{ "--nx-category-depth": Math.min(10, depth - 1) } as CSSProperties}
        onFocus={() => setActive(node.id)} onKeyDown={(event) => key(event, node, index)}
        onClick={() => { move(node.id); select(node.row); }}>
        <span className="nx-category-tree-toggle" aria-hidden="true" onClick={(event) => {
          if (node.childIds.length) { event.stopPropagation(); move(node.id); toggle(node); }
        }}>{node.childIds.length ? isOpen(node.id) ? <ChevronDown size={15} /> : <ChevronRight size={15} /> : null}</span>
        <Folder size={15} aria-hidden="true" /><span className="nx-category-tree-name">{String(node.row.name ?? "")}</span>
        {node.childIds.length > 0 && <span className="nx-category-tree-count">({node.childIds.length})</span>}
        {node.row.isActive === false && <span className="nx-category-tree-passive">Pasif</span>}
      </div>)}
    </div>
    {!visible.length && <p role="status" className="nx-category-tree-message">
      {source.loading ? "Kategoriler yükleniyor…" : searching ? "Filtreye uygun kategori yok." : "Henüz kategori tanımlanmamış."}
    </p>}
  </section>;
}
