import type { LucideIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { ChevronDown, Search, Settings } from "lucide-react";

export type SettingsNavigationItem = {
  id: string;
  label: string;
  en: string;
  icon: LucideIcon;
  route?: string;
  group?: string;
};

type Props = {
  items: SettingsNavigationItem[];
  category: string;
  english: boolean;
  onSelect: (item: SettingsNavigationItem) => void;
};

export function SettingsSidebar({ items, category, english, onSelect }: Props) {
  const navId = useId();
  const disclosure = useRef<HTMLButtonElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const selected = items.find(item => item.id === category);
  const currentLabel = selected ? (english ? selected.en : selected.label) : (english ? "Settings" : "Ayarlar");
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase(english ? "en-US" : "tr-TR");
  const filteredItems = items.filter((item) =>
    `${item.label} ${item.en}`.toLocaleLowerCase(english ? "en-US" : "tr-TR").includes(normalizedQuery),
  );
  const groups = ["workspace", "company", "operations", "system"].filter(group =>
    filteredItems.some(item => (item.group ?? "workspace") === group));
  return (
    <aside className="settings-sidebar">
      <button type="button" className="nx-settings-disclosure" ref={disclosure} aria-expanded={mobileOpen}
        aria-controls={navId} aria-label={`${currentLabel}: ${english ? "Choose category" : "Kategori seç"}`} onClick={() => setMobileOpen(open => !open)}>
        <Settings size={16} aria-hidden="true" />
        <span>{currentLabel}</span>
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      <div className="nx-settings-nav-content" data-open={mobileOpen} id={navId}
        onKeyDown={event => {
          if (!mobileOpen || event.key !== "Escape") return;
          event.stopPropagation(); setMobileOpen(false); disclosure.current?.focus();
        }}>
        <label className="settings-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={english ? "Search settings" : "Ayarlarda ara"}
            aria-label={english ? "Search settings" : "Ayarlarda ara"}
          />
        </label>
        <nav aria-label={english ? "Settings categories" : "Ayar kategorileri"}>
          {groups.map((group) => (
            <section className="settings-nav-group" key={group}>
              <h2>{groupLabel(group, english)}</h2>
              {filteredItems.filter((item) => (item.group ?? "workspace") === group).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    type="button"
                    key={item.id}
                    className={category === item.id && !item.route ? "active" : ""}
                    aria-current={category === item.id ? "page" : undefined}
                    onClick={() => {
                      onSelect(item);
                      if (mobileOpen && disclosure.current?.getClientRects().length) disclosure.current.focus();
                      setMobileOpen(false);
                    }}
                  >
                    <span className="nx-settings-item-icon"><Icon size={15} aria-hidden="true" /></span>
                    <span>{english ? item.en : item.label}</span>
                  </button>
                );
              })}
            </section>
          ))}
          {filteredItems.length === 0 && <p className="settings-search-empty">{english ? "No matching settings" : "Eşleşen ayar bulunamadı"}</p>}
        </nav>
      </div>
    </aside>
  );
}

function groupLabel(group: string, english: boolean) {
  const labels: Record<string, [string, string]> = {
    workspace: ["Çalışma alanı", "Workspace"],
    company: ["Şirket", "Company"],
    operations: ["İşlemler", "Operations"],
    system: ["Sistem", "System"],
  };
  return labels[group]?.[english ? 1 : 0] ?? group;
}
