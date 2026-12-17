import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  FileChartColumn,
  Search,
  Users,
  X,
} from "lucide-react";
import { ownsModalShortcut } from "./commands/modals";
import type { GlobalSearchResult, Locale } from "./WorkspaceComponents";

type Props = {
  open: boolean;
  id?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  initialShowAll?: boolean;
  locale: Locale;
  query: string;
  results: GlobalSearchResult[];
  allItems: GlobalSearchResult[];
  quickLinks: GlobalSearchResult[];
  activeIndex: number;
  inputRef: RefObject<HTMLInputElement | null>;
  editMode: boolean;
  quickMenuPageIds: string[];
  onQueryChange: (value: string) => void;
  onMoveActiveIndex: (delta: number, itemCount?: number) => void;
  onOpenResult: (result: GlobalSearchResult) => void;
  onClose: () => void;
  onToggleEditMode: () => void;
  onToggleQuickLink: (page: string) => void;
  onShowMarketplace: () => void;
};
export function WorkspaceSearchDialog({
  open,
  id,
  returnFocusRef,
  initialShowAll = false,
  locale,
  query,
  results,
  allItems,
  quickLinks,
  activeIndex,
  inputRef,
  editMode,
  quickMenuPageIds,
  onQueryChange,
  onMoveActiveIndex,
  onOpenResult,
  onClose,
  onToggleEditMode,
  onToggleQuickLink,
  onShowMarketplace,
}: Props) {
  const [showAll, setShowAll] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const dialogRef = useRef<HTMLElement>(null);
  const groupsRef = useRef<HTMLDivElement>(null);
  const english = locale === "en";
  const grouped = useMemo(() => {
    const map = new Map<string, GlobalSearchResult[]>();
    for (const item of allItems) {
      if (item.parentPage) continue;
      const group = item.description || (english ? "Other" : "Diğer");
      map.set(group, [...(map.get(group) || []), item]);
    }
    return [...map.entries()];
  }, [allItems, english]);
  // Initialize the view when the dialog opens. The module index can arrive asynchronously;
  // changing `grouped` must not reset a user's click from quick access to all modules.
  useEffect(() => {
    if (open) {
      setShowAll(initialShowAll);
      setExpandedGroups(
        initialShowAll ? new Set(grouped.map(([group]) => group)) : new Set(),
      );
    }
  }, [open, initialShowAll]);
  useEffect(() => {
    if (!open || activeIndex < 0 || (!query.trim() && !showAll)) return;
    const frame = window.requestAnimationFrame(() => {
      const results = query.trim() ? dialogRef.current : groupsRef.current;
      results?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')
        ?.scrollIntoView?.({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, showAll, query, activeIndex, expandedGroups, results.length]);
  useLayoutEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const before = document.activeElement;
    inputRef.current?.focus({ preventScroll: true });
    return () => {
      const current = document.activeElement;
      if (current !== document.body && !dialog?.contains(current)) return;
      const target = before instanceof HTMLElement && before !== document.body && before.isConnected
        && !dialog?.contains(before) ? before : returnFocusRef?.current;
      target?.focus({ preventScroll: true });
    };
  }, [open, inputRef, returnFocusRef]);
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ownsModalShortcut(dialogRef.current, event)) {
        // The workspace command registry may already have closed this dialog. Prevent
        // the same key from dismissing any page-level form beneath the search.
        const handled = event.defaultPrevented;
        event.preventDefault();
        event.stopPropagation();
        if (!handled) onClose();
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !dialogRef.current?.contains(event.target)
      ) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
      document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [open, onClose]);
  if (!open) return null;
  const visibleResults = query.trim()
    ? results
    : showAll
      ? allItems
      : quickLinks;
  const activate = () => {
    // The permission-filtered report catalog can arrive between keyboard events.
    // A typed search can use the first result before its active-index effect runs.
    const result = visibleResults[activeIndex] ?? (query.trim() ? visibleResults[0] : undefined);
    if (result) onOpenResult(result);
  };
  const renderResult = (result: GlobalSearchResult, index: number) => (
    <button
      type="button"
      className={result.parentPage ? "workspace-search-child-result" : undefined}
      role="option"
      aria-selected={index === activeIndex}
      key={`${result.kind || "page"}-${result.page || result.label}-${index}`}
      onMouseEnter={() =>
        onMoveActiveIndex(index - activeIndex, visibleResults.length)
      }
      onClick={() => onOpenResult(result)}
    >
      <span className="global-search-result-icon">
        {result.kind === "customer" ? (
          <Users size={16} />
        ) : result.kind === "report" ? (
          <FileChartColumn size={16} aria-hidden="true" />
        ) : (
          <ArrowRight size={16} />
        )}
      </span>
      <span>
        <b>{result.label}</b>
        <small>{result.description}</small>
      </span>
      <kbd>↵</kbd>
    </button>
  );
  return (
    <div
      className="modal-backdrop global-search-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        id={id}
        className="global-search-dialog"
        role="dialog"
        aria-modal="true"
        onKeyDown={(event) => {
          if (
            !showAll ||
            query.trim() ||
            event.target instanceof HTMLInputElement ||
            (event.key !== "ArrowDown" && event.key !== "ArrowUp")
          )
            return;
          event.preventDefault();
          onMoveActiveIndex(
            event.key === "ArrowDown" ? 1 : -1,
            allItems.length,
          );
          inputRef.current?.focus();
        }}
        aria-label={
          english ? "Module and screen search" : "Modül ve ekran arama"
        }
      >
        <div className="global-search-input-row">
          <Search size={19} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                onMoveActiveIndex(1, visibleResults.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                onMoveActiveIndex(-1, visibleResults.length);
              } else if (event.key === "Enter") {
                event.preventDefault();
                activate();
              }
            }}
            placeholder={
              english
                ? "Search modules, actions, reports or customers…"
                : "Modül, işlem, rapor veya cari ara…"
            }
            aria-label={
              english
                ? "Search modules, actions or customers"
                : "Modül, işlem veya cari ara"
            }
            autoComplete="off"
            aria-autocomplete="list"
          />
          <kbd>ESC</kbd>
          <button
            type="button"
            className="icon-button"
            aria-label={english ? "Close search" : "Aramayı kapat"}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        {!query.trim() && !showAll && (
          <div className="global-search-section-heading">
            <h3>{english ? "Quick access" : "Hızlı erişim"}</h3>
            <button
              type="button"
              className="global-search-edit-button"
              onClick={() => {
                onQueryChange("");
                setShowAll(true);
              }}
            >
              {english ? "All modules" : "Tüm modüller"}
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              className="global-search-edit-button"
              aria-expanded={editMode}
              onClick={onToggleEditMode}
            >
              {editMode
                ? english
                  ? "Done"
                  : "Tamam"
                : english
                  ? "Edit shortcuts"
                  : "Kısayolları düzenle"}
            </button>
          </div>
        )}
        {!query.trim() && !showAll && editMode && (
          <div
            className="global-quick-menu-editor"
            role="group"
            aria-label={
              english ? "Choose quick links" : "Hızlı erişim öğelerini seçin"
            }
          >
            {allItems.map((item) => (
              <label key={`${item.page}-${item.label}`}>
                <input
                  type="checkbox"
                  checked={quickMenuPageIds.includes(item.page || "")}
                  onChange={() => item.page && onToggleQuickLink(item.page)}
                />
                <span>
                  <b>{item.label}</b>
                  <small>{item.description}</small>
                </span>
              </label>
            ))}
          </div>
        )}
        {!query.trim() && showAll && (
          <div className="global-search-section-heading">
            <button
              type="button"
              className="global-search-edit-button"
              onClick={() => {
                onQueryChange("");
                setShowAll(false);
              }}
            >
              <ChevronRight className="back-chevron" size={14} />
              {english ? "Back to quick access" : "Hızlı erişime dön"}
            </button>
            <button
              type="button"
              className="global-search-edit-button"
              onClick={onShowMarketplace}
            >
              {english ? "Module marketplace" : "Modül pazaryeri"}
              <ArrowRight size={14} />
            </button>
          </div>
        )}
        {!query.trim() && showAll ? (
          <div className="workspace-search-groups" role="list" ref={groupsRef}>
            {grouped.map(([group, items]) => {
              const expanded = expandedGroups.has(group);
              return (
                <section key={group} className="workspace-search-group">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() =>
                      setExpandedGroups((current) => {
                        const next = new Set(current);
                        if (next.has(group)) next.delete(group);
                        else next.add(group);
                        return next;
                      })
                    }
                  >
                    <span>
                      {expanded ? (
                        <ChevronDown size={16} />
                      ) : (
                        <ChevronRight size={16} />
                      )}
                      <b>{group}</b>
                    </span>
                    <small>{items.length}</small>
                  </button>
                  {expanded && (
                    <div className="workspace-search-group-items">
                      {items.map((item) => (
                        <Fragment key={`${item.page}-${item.label}`}>
                          {renderResult(item, allItems.indexOf(item))}
                          {allItems
                            .filter((child) => child.parentPage === item.page)
                            .map((child) => renderResult(child, allItems.indexOf(child)))}
                        </Fragment>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div
            className={`global-search-results ${query.trim() ? "" : "is-quick-menu"}`}
            role="listbox"
            aria-label={english ? "Search results" : "Arama sonuçları"}
          >
            {(query.trim() ? results : quickLinks).map(renderResult)}
            {query.trim() && results.length === 0 && (
              <p className="global-search-empty">
                {english
                  ? "No matching modules or records."
                  : "Eşleşen modül veya kayıt bulunamadı."}
              </p>
            )}
          </div>
        )}
        <footer>
          {english
            ? "Search across authorized modules and customer records"
            : "Yetkili modüllerde ve cari kayıtlarında arayın"}{" "}
          <span>Ctrl K</span>
        </footer>
      </section>
    </div>
  );
}
