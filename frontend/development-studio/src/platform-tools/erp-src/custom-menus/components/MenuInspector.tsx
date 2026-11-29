import { useEffect, useState } from "react";
import type { Entry, MenuItem, Selection, Target } from "../types";
import { MAX_CUSTOM_ENTRIES, isChanged, shownLabel } from "../menuTreeModel";

type Props = {
  selection: Selection | null;
  item: MenuItem | null;
  entry: Entry | null;
  entries: Entry[];
  targets: Target[];
  admin: boolean;
  busy: boolean;
  onRename: (page: string, value: string) => void;
  onResetItem: (page: string) => void;
  onToggleShortcut: (item: MenuItem) => void;
  onUpdateEntry: (entry: Entry, patch: { label?: string; targetPage?: string }) => void;
  onRemoveEntry: (entry: Entry) => void;
};

export function MenuInspector({ selection, item, entry, entries, targets, admin, busy, onRename, onResetItem, onToggleShortcut, onUpdateEntry, onRemoveEntry }: Props) {
  const current = item ? (item.label ?? "") : entry?.label ?? "";
  const [draft, setDraft] = useState(current);
  const key = selection ? (selection.kind === "standard" ? selection.page : selection.id) : "";
  useEffect(() => setDraft(current), [key, current]);
  if (!selection || (!item && !entry)) {
    return (
      <section className="menus-panel menus-inspector" aria-label="Sayfa ayarları">
        <header className="menus-panel-head"><h2>Sayfa ayarları</h2></header>
        <p className="menus-note">Ayarlarını görmek için ağaçtan bir sayfa seçin.</p>
      </section>
    );
  }
  const linked = item ? entries.find((candidate) => candidate.targetPage === item.page) : undefined;
  const full = entries.length >= MAX_CUSTOM_ENTRIES;
  return (
    <section className="menus-panel menus-inspector" aria-label="Sayfa ayarları">
      <header className="menus-panel-head">
        <h2>Sayfa ayarları</h2>
        <p>{item ? shownLabel(item) : entry!.label}</p>
      </header>
      <div className="menus-fields">
        <div className="menus-field">
          <label htmlFor="menu-item-label">Görünen ad</label>
          <input
            id="menu-item-label"
            value={draft}
            maxLength={80}
            disabled={!admin || busy}
            placeholder={item?.defaultLabel}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => {
              if (draft.trim() === current) return;
              if (item) onRename(item.page, draft);
              else if (entry && draft.trim()) onUpdateEntry(entry, { label: draft.trim() });
              else setDraft(current);
            }}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          />
        </div>
        <div className="menus-field">
          <label htmlFor="menu-item-target">Hedef sayfa</label>
          {item ? (
            <p id="menu-item-target" className="menus-static">{item.defaultLabel}</p>
          ) : (
            <select id="menu-item-target" value={entry!.targetPage} disabled={!admin || busy} onChange={(event) => onUpdateEntry(entry!, { targetPage: event.target.value })}>
              {!targets.some((target) => target.page === entry!.targetPage) && <option value={entry!.targetPage}>{entry!.targetLabel}</option>}
              {targets.map((target) => <option key={target.page} value={target.page}>{target.label}</option>)}
            </select>
          )}
          <small>Menüde gizlemek sayfa yetkisini değiştirmez; yetkili kullanıcılar sayfayı yine açabilir.</small>
        </div>
        {item && (
          <div className="menus-field">
            <label className="menus-check">
              <input type="checkbox" checked={Boolean(linked)} disabled={!admin || busy || (!linked && full)} onChange={() => onToggleShortcut(item)} />
              <span><b>Kısayol olarak ekle</b><small>{entries.length} / {MAX_CUSTOM_ENTRIES} özel kısayol kullanılıyor.</small></span>
            </label>
          </div>
        )}
      </div>
      {admin && (
        <footer className="menus-foot">
          {item && <button type="button" className="secondary" disabled={busy || !isChanged(item)} onClick={() => onResetItem(item.page)}>Standarda dön</button>}
          {entry && <button type="button" className="secondary danger" disabled={busy} onClick={() => onRemoveEntry(entry)}>Kısayolu kaldır</button>}
        </footer>
      )}
    </section>
  );
}
