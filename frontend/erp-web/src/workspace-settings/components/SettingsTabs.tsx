import { useRef, type KeyboardEvent } from "react";
import { useVisibleContentTab } from "../../design/useVisibleContentTab";

export type SettingsTabDefinition = { id: string; label: string; en: string };

export function SettingsTabs({ id, tabs, activeTab, english, onSelect }: {
  id: string;
  tabs: SettingsTabDefinition[];
  activeTab: string;
  english: boolean;
  onSelect: (tab: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useVisibleContentTab(strip, activeTab);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(tab => tab.id === activeTab);
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length
      : event.key === "ArrowRight" ? (index + 1) % tabs.length : -1;
    if (!tabs[next]) return;
    event.preventDefault();
    onSelect(tabs[next].id);
    document.getElementById(`${id}-tab-${tabs[next].id}`)?.focus();
  }

  return (
    <div className="settings-tabs" role="tablist" onKeyDown={onKeyDown} ref={strip}
      aria-label={english ? "Settings sections" : "Ayar bölümleri"}>
      {tabs.map(item => (
        <button type="button" key={item.id} id={`${id}-tab-${item.id}`}
          role="tab" aria-selected={activeTab === item.id} aria-controls={`${id}-panel-${item.id}`}
          tabIndex={activeTab === item.id ? 0 : -1} onClick={() => onSelect(item.id)}>
          {english ? item.en : item.label}
        </button>
      ))}
    </div>
  );
}
