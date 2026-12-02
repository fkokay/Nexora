import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import { Search, Settings } from "lucide-react";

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
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase(english ? "en-US" : "tr-TR");
  const filteredItems = items.filter((item) =>
    `${item.label} ${item.en}`.toLocaleLowerCase(english ? "en-US" : "tr-TR").includes(normalizedQuery),
  );
  const groups = [...new Set(filteredItems.map((item) => item.group ?? "workspace"))];
  return (
    <aside className="settings-sidebar">
      <div className="settings-sidebar-title">
        <Settings size={24} />
        <span>
          <b>{english ? "Settings" : "Ayarlar"}</b>
          <small>
            {english
              ? "System and application configuration"
              : "Sistem ve uygulama yapılandırması"}
          </small>
        </span>
      </div>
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
                  onClick={() => onSelect(item)}
                >
                  <Icon size={18} />
                  <span>{english ? item.en : item.label}</span>
                </button>
              );
            })}
          </section>
        ))}
        {filteredItems.length === 0 && <p className="settings-search-empty">{english ? "No matching settings" : "Eşleşen ayar bulunamadı"}</p>}
      </nav>
    </aside>
  );
}

function groupLabel(group: string, english: boolean) {
  const labels: Record<string, [string, string]> = {
    workspace: ["Çalışma alanı", "Workspace"],
    company: ["Firma ve erişim", "Company & access"],
    operations: ["İşlemler", "Operations"],
    system: ["Sistem", "System"],
  };
  return labels[group]?.[english ? 1 : 0] ?? group;
}
