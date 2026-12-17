import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCommandRegistry, ViewActiveContext, ViewKeyContext } from "./commands/CommandProvider";
import { Home, X } from "lucide-react";
import type { ModuleMenuSelection } from "./ModuleMarketplacePage";
export type Locale = "tr" | "en";
export type GlobalSearchResult = {
  kind?: "page" | "customer" | "custom-menu" | "report";
  label: string;
  description: string;
  /** Original names that remain searchable after a company rename. */
  searchTerms?: string[];
  page?: string;
  parentPage?: string;
  query?: string;
  selection?: ModuleMenuSelection;
};

export type WorkspaceTabsProps = {
  tabs: Array<{ id: string; label: string }>;
  activeId: string;
  locale: Locale;
  dirtyTabs: Set<string>;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onMove: (draggedId: string, targetId: string) => void;
};
export function WorkspaceTabs({
  tabs,
  activeId,
  locale,
  dirtyTabs,
  onSelect,
  onClose,
  onMove,
}: WorkspaceTabsProps) {
  const homeLabel = locale === "en" ? "Home" : "Ana Sayfa";
  const workspaceTabs = [
    { id: "dashboard", label: homeLabel },
    ...tabs.filter((tab) => tab.id !== "dashboard"),
  ];
  const homeActive = activeId === "launcher" || activeId === "dashboard";
  const [allTabsOpen, setAllTabsOpen] = useState(false);
  const [tabsOverflow, setTabsOverflow] = useState(false);
  useEffect(() => {
    if (!allTabsOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setAllTabsOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [allTabsOpen]);
  // The strip scrolls sideways inside the top bar; keep the active screen's tab in view.
  const stripRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>(".workspace-tab.active");
    if (!strip || !tab) return;
    const stripBox = strip.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    if (tabBox.left < stripBox.left) strip.scrollLeft -= stripBox.left - tabBox.left;
    else if (tabBox.right > stripBox.right) strip.scrollLeft += tabBox.right - stripBox.right;
  }, [activeId, tabs.length]);
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const measure = () => setTabsOverflow(strip.scrollWidth > strip.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    if (strip.firstElementChild) observer.observe(strip.firstElementChild);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [tabs.length]);
  return (
    <div className="workspace-tabs-wrap">
    <nav
      ref={stripRef}
      className="workspace-tabs"
      aria-label={locale === "en" ? "Open screens" : "Açık ekranlar"}
    >
      <div className="workspace-tab-list" role="tablist">
        {workspaceTabs.map((tab) => (
          <div
            className={`workspace-tab${tab.id === "dashboard" ? " workspace-tab-home" : ""}${(tab.id === "dashboard" ? homeActive : activeId === tab.id) ? " active" : ""}${dirtyTabs.has(tab.id) ? " is-dirty" : ""}`}
            key={tab.id}
            draggable={tab.id !== "dashboard"}
            role="presentation"
            onDragStart={(event) => {
              event.dataTransfer.setData("text/plain", tab.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const dragged = event.dataTransfer.getData("text/plain");
              if (dragged) onMove(dragged, tab.id);
            }}
          >
            <button
              type="button"
              role="tab"
              aria-label={
                tab.id === "dashboard"
                  ? locale === "en"
                    ? "Home"
                    : "Ana sayfa"
                  : undefined
              }
              title={
                tab.id === "dashboard"
                  ? locale === "en"
                    ? "Home"
                    : "Ana sayfa"
                  : undefined
              }
              aria-selected={
                tab.id === "dashboard" ? homeActive : activeId === tab.id
              }
              className="workspace-tab-select"
              onClick={() =>
                onSelect(tab.id === "dashboard" ? "launcher" : tab.id)
              }
            >
              {tab.id === "dashboard" ? (
                <Home size={17} aria-hidden="true" />
              ) : (
                <>
                  <span>{tab.label}</span>
                  {dirtyTabs.has(tab.id) && (
                    <i
                      aria-label={
                        locale === "en"
                          ? "Unsaved changes"
                          : "Kaydedilmemiş değişiklikler"
                      }
                    />
                  )}
                </>
              )}
            </button>
            {tab.id !== "dashboard" && (
              <button
                type="button"
                className="workspace-tab-close"
                aria-label={`${locale === "en" ? "Close" : "Kapat"} ${tab.label}`}
                onClick={() => onClose(tab.id)}
              >
                <X size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
    </nav>
    {tabsOverflow && <div className="workspace-tabs-overflow">
      <button type="button" aria-label={locale === "en" ? "Show all open screens" : "Tüm açık ekranları göster"}
        title={locale === "en" ? "Show all open screens" : "Tüm açık ekranları göster"}
        aria-expanded={allTabsOpen} onClick={() => setAllTabsOpen((open) => !open)}>⋯</button>
      {allTabsOpen && <div className="workspace-tabs-menu" role="menu" aria-label={locale === "en" ? "All open screens" : "Tüm açık ekranlar"}>
        {workspaceTabs.map((tab) => {
          const selected = tab.id === "dashboard" ? homeActive : activeId === tab.id;
          return <button type="button" role="menuitemradio" aria-checked={selected} className={selected ? "active" : ""} key={tab.id}
            onClick={() => { onSelect(tab.id === "dashboard" ? "launcher" : tab.id); setAllTabsOpen(false); }}>
            <span>{tab.label}</span>{dirtyTabs.has(tab.id) && <i aria-label={locale === "en" ? "Unsaved changes" : "Kaydedilmemiş değişiklikler"} />}
          </button>;
        })}
      </div>}
    </div>}
    </div>
  );
}

export function KeepAliveViews({
  activeKey,
  openKeys,
  children,
}: {
  activeKey: string;
  openKeys: string[];
  children: ReactNode;
}) {
  const registry = useCommandRegistry();
  useEffect(() => registry.setActiveView(activeKey), [registry, activeKey]);
  // Leaving the shell (launcher, platform admin, logout) leaves no active view.
  useEffect(() => () => registry.setActiveView(undefined), [registry]);
  const cache = useRef(new Map<string, ReactNode>());
  const allowed = new Set([...openKeys, activeKey]);
  for (const key of cache.current.keys())
    if (!allowed.has(key)) cache.current.delete(key);
  cache.current.set(activeKey, children);
  return (
    <div className="workspace-keepalive">
      {Array.from(cache.current.entries()).map(([key, view]) => (
        <div className="workspace-view" key={key} data-nx-view={key} hidden={key !== activeKey}>
          <ViewKeyContext.Provider value={key}><ViewActiveContext.Provider value={key === activeKey}>{view}</ViewActiveContext.Provider></ViewKeyContext.Provider>
        </div>
      ))}
    </div>
  );
}
