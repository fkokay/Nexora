import { ListSearchShortcutHint, LIST_SEARCH_SHORTCUT } from "./ListSearchShortcut";
import { useRef, type ReactNode } from "react";
import { Search } from "lucide-react";
import { filterCountDescription } from "./FilterCountBadge";
import { FilterResetButton } from "./FilterResetButton";
import { ListPageHeader } from "./ListPageHeader";
import { WorkspaceFilterGlyph } from "./WorkspaceFilterGlyph";
import { useCompactListViewport, workspaceLeadingLaneStyle } from "./listWorkspaceGeometry";
import { useListWorkspaceHeight } from "../page-templates/useListWorkspaceHeight";
import "../page-templates/page-templates.css";
import "../page-templates/list-workspace.css";
import "./report-grid-summary.css";

/** Use the same list surface for code-owned pages without introducing a Studio layout. */
export function NativeListWorkspace({ title, description, search, notices, commands, commandTools, filters, footer, children, className, embedded = false, compactToolbarFirst = false }: {
  title: string; description?: string; className?: string; search?: ReactNode; notices?: ReactNode; commands?: ReactNode; commandTools?: ReactNode; children: ReactNode;
  footer?: ReactNode;
  /** A tab with an existing shell heading uses just the shared list surface. */
  embedded?: boolean;
  compactToolbarFirst?: boolean;
  filters?: { id: string; label: string; open: boolean; content: ReactNode; count?: number; locale?: "tr" | "en"; leadingToggle?: () => void; reset: { label: string; enabled: boolean; run: () => void } };
}) {
  const workspace = useRef<HTMLDivElement>(null);
  useListWorkspaceHeight(workspace, true);
  const compactViewport = useCompactListViewport();
  const spanToolbar = compactToolbarFirst && compactViewport && !!filters;
  const toolbar = (slot?: ReactNode) => (!embedded || slot || commands || commandTools || filters?.leadingToggle) && <div className="list-workspace-commands">
    {filters?.leadingToggle && <span className="list-workspace-filter-lane" role="group" aria-label="Filtre"><button type="button" className="list-workspace-filter-toggle" aria-label="Filtre paneli" title="Filtre paneli" aria-expanded={filters.open} aria-controls={filters.id} aria-description={filterCountDescription(filters.count, filters.locale)} onClick={filters.leadingToggle}><WorkspaceFilterGlyph count={filters.count} /></button></span>}
    {commands ?? slot}
    {commandTools}
  </div>;
  const body = (slot?: ReactNode) =>
        <div className={embedded ? undefined : "page-shell-body"}>
          {notices}
          <div className="list-workspace" style={workspaceLeadingLaneStyle} data-filters-open={filters?.open ?? false} data-full-width-toolbar={spanToolbar || undefined} ref={workspace}>
            {spanToolbar && toolbar(slot)}
            {filters && <aside id={filters.id} className="list-workspace-filters" aria-label={filters.label} hidden={!filters.open}>
              <div className="list-workspace-filter-header"><h2>{filters.label}</h2><FilterResetButton {...filters.reset} /></div>
              <div className="list-workspace-extra-filters">{filters.content}</div>
            </aside>}
            <div className="list-workspace-results">
              {!spanToolbar && toolbar(slot)}
              <div className="list-template-main is-stacked">
                <div className="list-template-list is-full-width">{children}</div>
              </div>
              {footer}
            </div>
          </div>
        </div>;
  return <div className={className ? "native-list-page " + className : "native-list-page"} data-flat-standard-list="standard-list"><div className="list-template" data-list-workspace>
    {embedded ? body(search) : <div className="page-shell">
      <ListPageHeader title={title} description={description} renderBelowHeading={body}>{search}</ListPageHeader>
    </div>}
  </div></div>;
}

export function NativeListSearch({ label, placeholder, value, onChange, onApply }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void; onApply?: () => void;
}) {
  const control = <><Search size={16} aria-hidden="true" />
    <input type="search" aria-label={label} aria-keyshortcuts={LIST_SEARCH_SHORTCUT} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} /><ListSearchShortcutHint /></>;
  return onApply ? <form className="list-workspace-search" role="search" onSubmit={(event) => { event.preventDefault(); onApply(); }}>{control}</form>
    : <label className="list-workspace-search">{control}</label>;
}
