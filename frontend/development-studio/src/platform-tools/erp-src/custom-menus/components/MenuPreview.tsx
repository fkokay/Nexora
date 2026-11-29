import type { Entry, MenuItem } from "../types";
import { groupItems, shownLabel } from "../menuTreeModel";
import { moduleIconOf } from "../moduleIcons";

type Props = { items: MenuItem[]; entries: Entry[]; activeGroup: string; activePage: string; onPickGroup: (group: string) => void };

/** Firma kullanıcısının ERP'de göreceği ray ve modül alt menüsünün canlı önizlemesi. */
export function MenuPreview({ items, entries, activeGroup, activePage, onPickGroup }: Props) {
  const groups = groupItems(items);
  const current = groups.find((group) => group.group === activeGroup) ?? groups[0];
  const visible = current?.items.filter((item) => !item.hidden) ?? [];
  return (
    <section className="menus-panel menus-preview" aria-label="ERP menüsü önizlemesi">
      <header className="menus-panel-head">
        <h2>ERP menüsü</h2>
        <p>Firma kullanıcısının göreceği görünüm</p>
      </header>
      <div className="menus-erp">
        <nav className="menus-rail" aria-label="Modüller">
          {groups.map((group) => {
            const Icon = moduleIconOf(group.group);
            return (
            <button
              key={group.group}
              type="button"
              className={group.group === current?.group ? "active" : ""}
              aria-pressed={group.group === current?.group}
              title={group.group}
              aria-label={group.group}
              onClick={() => onPickGroup(group.group)}
            >
              <Icon size={16} aria-hidden="true" />
            </button>
            );
          })}
        </nav>
        <div className="menus-sub">
          {current && <div className="menus-sub-title">{current.group}</div>}
          {visible.length === 0 && <p className="menus-sub-empty">Bu modülde görünen sayfa yok.</p>}
          <ul aria-label="Alt menü">
            {visible.map((item) => (
              <li key={item.page} className={item.page === activePage ? "active" : ""}>
                {shownLabel(item)}
              </li>
            ))}
          </ul>
          {entries.length > 0 && (
            <>
              <div className="menus-sub-caption">ÖZEL SAYFALAR</div>
              <ul aria-label="Özel sayfalar">
                {entries.map((entry) => (
                  <li key={entry.id}>{entry.label}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
