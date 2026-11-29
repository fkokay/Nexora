import { useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical } from "lucide-react";
import type { Entry, MenuItem, Selection } from "../types";
import { canMoveStep, groupItems, isChanged, isRenamed, shownLabel } from "../menuTreeModel";

type Props = {
  items: MenuItem[];
  entries: Entry[];
  query: string;
  selection: Selection | null;
  admin: boolean;
  busy: boolean;
  shortcutPages: ReadonlySet<string>;
  onSelect: (selection: Selection) => void;
  onToggleHidden: (page: string) => void;
  onRename: (page: string, value: string) => void;
  onResetItem: (page: string) => void;
  onMoveBefore: (page: string, target: string) => void;
  onMoveStep: (page: string, direction: -1 | 1) => void;
  onMoveEntry: (id: string, direction: -1 | 1) => void;
};

export function MenuTree({ items, entries, query, selection, admin, busy, shortcutPages, onSelect, onToggleHidden, onRename, onResetItem, onMoveBefore, onMoveStep, onMoveEntry }: Props) {
  const [dragging, setDragging] = useState("");
  const [over, setOver] = useState("");
  const [editing, setEditing] = useState("");
  const [draft, setDraft] = useState("");
  const q = query.trim().toLocaleLowerCase("tr");
  const matches = (item: MenuItem) => !q || [shownLabel(item), item.defaultLabel].some((text) => text.toLocaleLowerCase("tr").includes(q));
  const groups = groupItems(items)
    .map((group) => ({ ...group, rows: group.items.filter(matches) }))
    .filter((group) => group.rows.length > 0);
  const customRows = entries.filter((entry) => !q || entry.label.toLocaleLowerCase("tr").includes(q));
  const startEdit = (item: MenuItem) => { setEditing(item.page); setDraft(shownLabel(item)); };
  const finishEdit = (commit: boolean) => {
    if (commit && editing) onRename(editing, draft);
    setEditing("");
  };
  if (groups.length === 0 && customRows.length === 0) return <p className="menus-note" role="status">“{query}” ile eşleşen menü yok.</p>;
  return (
    <div className="menus-tree">
      {groups.map((group) => (
        <section key={group.group} className="menus-group" aria-label={group.group}>
          <h3>{group.group}<small>{group.items.length} sayfa</small></h3>
          <ul>
            {group.rows.map((item) => {
              const selected = selection?.kind === "standard" && selection.page === item.page;
              return (
                <li
                  key={item.page}
                  className={`menus-row${selected ? " selected" : ""}${item.hidden ? " hidden-row" : ""}${over === item.page ? " drag-over" : ""}`}
                  draggable={admin && !busy && editing !== item.page}
                  onDragStart={(event) => { setDragging(item.page); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", item.page); }}
                  onDragOver={(event) => { if (dragging && dragging !== item.page) { event.preventDefault(); setOver(item.page); } }}
                  onDragLeave={() => setOver("")}
                  onDrop={(event) => { event.preventDefault(); if (dragging) onMoveBefore(dragging, item.page); setDragging(""); setOver(""); }}
                  onDragEnd={() => { setDragging(""); setOver(""); }}
                >
                  {admin && <span className="menus-grip" aria-hidden="true"><GripVertical size={14} /></span>}
                  <button
                    type="button"
                    className="menus-eye"
                    disabled={!admin || busy}
                    aria-pressed={!item.hidden}
                    aria-label={item.hidden ? `${shownLabel(item)} sayfasını göster` : `${shownLabel(item)} sayfasını gizle`}
                    title={item.hidden ? "Menüde gizli" : "Menüde görünür"}
                    onClick={() => onToggleHidden(item.page)}
                  >
                    {item.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  {editing === item.page ? (
                    <input
                      className="menus-rename"
                      autoFocus
                      maxLength={80}
                      value={draft}
                      aria-label={`${item.defaultLabel} görünen adı`}
                      onChange={(event) => setDraft(event.target.value)}
                      onBlur={() => finishEdit(true)}
                      onKeyDown={(event) => { if (event.key === "Enter") finishEdit(true); if (event.key === "Escape") finishEdit(false); }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="menus-name"
                      aria-current={selected ? "true" : undefined}
                      title={admin ? "Adı değiştirmek için çift tıklayın veya F2'ye basın" : undefined}
                      onClick={() => onSelect({ kind: "standard", page: item.page })}
                      onDoubleClick={() => admin && !busy && startEdit(item)}
                      onKeyDown={(event) => {
                        if (!admin || busy) return;
                        if (event.key === "F2") startEdit(item);
                        if (event.altKey && event.key === "ArrowUp") { event.preventDefault(); onMoveStep(item.page, -1); }
                        if (event.altKey && event.key === "ArrowDown") { event.preventDefault(); onMoveStep(item.page, 1); }
                      }}
                    >
                      {shownLabel(item)}
                    </button>
                  )}
                  {item.hidden && <span className="menus-chip">Gizli</span>}
                  {shortcutPages.has(item.page) && <span className="menus-chip muted">Kısayol</span>}
                  {isRenamed(item) && <span className="menus-chip accent">Değiştirildi</span>}
                  {admin && isChanged(item) && (
                    <button type="button" className="menus-link" disabled={busy} onClick={() => onResetItem(item.page)} aria-label={`${item.defaultLabel} için standarda dön`}>
                      Standarda dön
                    </button>
                  )}
                  {admin && (
                    <span className="menus-steps">
                      <button type="button" disabled={busy || !canMoveStep(items, item.page, -1)} aria-label={`${shownLabel(item)} yukarı taşı`} onClick={() => onMoveStep(item.page, -1)}><ArrowUp size={14} /></button>
                      <button type="button" disabled={busy || !canMoveStep(items, item.page, 1)} aria-label={`${shownLabel(item)} aşağı taşı`} onClick={() => onMoveStep(item.page, 1)}><ArrowDown size={14} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {customRows.length > 0 && (
        <section className="menus-group" aria-label="Özel sayfalar">
          <h3>Özel sayfalar<small>{entries.length} kısayol</small></h3>
          <ul>
            {customRows.map((entry) => {
              const index = entries.findIndex((item) => item.id === entry.id);
              const selected = selection?.kind === "custom" && selection.id === entry.id;
              return (
                <li key={entry.id} className={`menus-row${selected ? " selected" : ""}`}>
                  <button type="button" className="menus-name" aria-current={selected ? "true" : undefined} onClick={() => onSelect({ kind: "custom", id: entry.id })}>{entry.label}</button>
                  <span className="menus-chip muted">{entry.targetLabel}</span>
                  {admin && (
                    <span className="menus-steps">
                      <button type="button" disabled={busy || index === 0} aria-label={`${entry.label} yukarı taşı`} onClick={() => onMoveEntry(entry.id, -1)}><ArrowUp size={14} /></button>
                      <button type="button" disabled={busy || index === entries.length - 1} aria-label={`${entry.label} aşağı taşı`} onClick={() => onMoveEntry(entry.id, 1)}><ArrowDown size={14} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
