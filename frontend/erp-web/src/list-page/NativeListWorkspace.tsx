import { useRef, type ReactNode } from "react";
import { FilterX, Search } from "lucide-react";
import { ListPageHeader } from "./ListPageHeader";
import { WorkspaceFilterGlyph } from "./WorkspaceFilterGlyph";
import { workspaceLeadingLaneStyle } from "./listWorkspaceGeometry";
import { useListWorkspaceHeight } from "../page-templates/useListWorkspaceHeight";
import "../page-templates/page-templates.css";
import "../page-templates/list-workspace.css";

/** Use the same list surface for code-owned pages without introducing a Studio layout. */
export function NativeListWorkspace({ title, description, search, notices, commands, filters, footer, children }: {
  title: string; description?: string; search?: ReactNode; notices?: ReactNode; commands?: ReactNode; children: ReactNode;
  footer?: ReactNode;
  filters?: { id: string; label: string; open: boolean; content: ReactNode; leadingToggle?: () => void; reset?: { label: string; enabled: boolean; run: () => void } };
}) {
  const workspace = useRef<HTMLDivElement>(null);
  useListWorkspaceHeight(workspace, true);
  return <div className="native-list-page" data-flat-standard-list="standard-list"><div className="list-template" data-list-workspace>
    <div className="page-shell">
      <ListPageHeader title={title} description={description} renderBelowHeading={(slot) =>
        <div className="page-shell-body">
          {notices}
          <div className="list-workspace" style={workspaceLeadingLaneStyle} data-filters-open={filters?.open ?? false} data-full-width-toolbar={filters?.leadingToggle ? true : undefined} ref={workspace}>
            {filters?.leadingToggle && <div className="list-workspace-commands"><span className="list-workspace-filter-lane"><button type="button" className="list-workspace-filter-toggle" aria-label="Filtre paneli" title="Filtre paneli" aria-expanded={filters.open} aria-controls={filters.id} onClick={filters.leadingToggle}><WorkspaceFilterGlyph /></button></span>{commands ?? slot}</div>}
            {filters && <aside id={filters.id} className="list-workspace-filters" aria-label={filters.label} hidden={!filters.open}>
              <div className="list-workspace-filter-header"><h2>{filters.label}</h2>{filters.reset && <button className="list-workspace-filter-reset" type="button" disabled={!filters.reset.enabled} onClick={filters.reset.run}><FilterX size={14} aria-hidden /> {filters.reset.label}</button>}</div>
              <div className="list-workspace-extra-filters">{filters.content}</div>
            </aside>}
            <div className="list-workspace-results">
              {!filters?.leadingToggle && <div className="list-workspace-commands">{commands ?? slot}</div>}
              <div className="list-template-main is-stacked">
                <div className="list-template-list is-full-width">{children}</div>
              </div>
              {footer}
            </div>
          </div>
        </div>}>{search}</ListPageHeader>
    </div>
  </div></div>;
}

export function NativeListSearch({ label, placeholder, value, onChange, onApply }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void; onApply?: () => void;
}) {
  const control = <><Search size={16} aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} /></>;
  return onApply ? <form className="list-workspace-search" role="search" onSubmit={(event) => { event.preventDefault(); onApply(); }}>{control}</form>
    : <label className="list-workspace-search">{control}</label>;
}
