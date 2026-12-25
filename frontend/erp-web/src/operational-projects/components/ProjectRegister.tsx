import { FolderKanban, RotateCcw } from "lucide-react";
import { useState, type ReactNode, type RefObject } from "react";
import AdvancedDataGrid, { type GridExportActions } from "../../AdvancedDataGrid";
import { PagedTableFooter } from "../../custom-page/PagedTableFooter";
import { RowActionsMenu } from "../../page-templates/RowActionsMenu";
import type { ShellAction } from "../../page-templates/PageShell";
import ScreenViewGroupHeader from "../../ScreenViewGroupHeader";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import type { ProjectPage, ProjectScreenField, ProjectSummary } from "../types";

type Props = {
  page: ProjectPage | null; pageNumber: number; search: string; loading: boolean; en: boolean;
  canManage: boolean; busy: boolean; hasFilters: boolean; fields: ProjectScreenField[]; selectedId: string | null;
  settingsOwner?: string | null;
  refresh?: ShellAction;
  exportActionsRef?: RefObject<GridExportActions | null>;
  pivotToggleRef?: RefObject<(() => void) | null>;
  renderValue: (project: ProjectSummary, key: string) => ReactNode;
  onQueryChange: (query: { search: string; page: number; sorts: { index: number; direction: "asc" | "desc" }[] }) => void;
  onPageChange: (page: number) => void;
  onSelect: (project: ProjectSummary, focusTarget?: HTMLElement | null) => void;
  onClearFilters: () => void;
  onImportRows?: (rows: Record<string, unknown>[]) => Promise<void>;
};

const projectColumnWidths: Record<string, number> = {
  code: 118, name: 260, status: 124, startDate: 104, endDate: 104, budgetAmount: 120, currencyCode: 76,
  taskCount: 78, completedTaskCount: 114, overdueTaskCount: 104, actualHours: 100, nextTaskDate: 112, actions: 72,
};

export function ProjectRegister(p: Props) {
  const [settingsHost, setSettingsHost] = useState<HTMLDivElement | null>(null);
  const tr = (turkish: string, english: string) => p.en ? english : turkish;
  const items = p.page?.items ?? [];
  const working = p.loading || p.busy;
  const initial = p.loading && !p.page;
  const current = p.page?.page ?? p.pageNumber;
  const pageSize = p.page?.pageSize ?? 100;
  const tableLabel = tr("Proje listesi", "Project register");
  return <section className="tenant-page-data-grid">
    {working && <span className="page-shell-sr-title" role="status">{tr("Projeler yükleniyor…", "Loading projects…")}</span>}
    <div className="list-workspace-data-surface" aria-busy={working}>
      <div className="customer-table-wrap tenant-page-data-grid-wrap" inert={working || undefined}>
        <AdvancedDataGrid
          hideSearch hideFilters hideExport hideExportCommand={working} selectable fixedPageSize={100} hideFooter workspaceSettings
          settingsContainer={settingsHost} settingsOwner={p.settingsOwner}
          exportActionsRef={p.exportActionsRef} pivotToggleRef={p.pivotToggleRef}
          className="op-project-grid-table tenant-page-grid-table"
          aria-label={tableLabel}
          gridId={"operational-projects/" + p.fields.map((field) => field.key).join(",")}
          {...screenViewGridDefaults(p.fields, (field) => projectColumnWidths[field.key])}
          responsiveIdentityColumn={p.fields.findIndex(field => field.key === "code")}
          serverData={{
            page: current, pageSize, total: p.page?.total ?? 0,
            search: p.search, loading: working,
            sortableColumns: p.fields.map((field, index) => field.key === "actions" ? -1 : index).filter((index) => index >= 0),
            supported: { filters: false, sorting: true }, onQueryChange: p.onQueryChange,
          }}
          onImportRows={p.onImportRows}
        >
          <thead>
            <ScreenViewGroupHeader fields={p.fields} generalLabel={tr("Proje", "Project")} />
            <tr>{p.fields.map((field) => field.key === "actions"
              ? <th key={field.key} data-grid-utility="menu" aria-label={tr("İşlemler", "Actions")} />
              : <th key={field.key}>{field.label}</th>)}</tr>
          </thead>
          <tbody>
            {!!p.page && !working && items.length === 0 && <tr><td colSpan={Math.max(2, p.fields.length + 1)} className="table-empty">
              {p.hasFilters ? <div className="op-project-empty-list">
                <span className="op-project-empty-icon"><FolderKanban size={23} aria-hidden /></span>
                <strong>{p.hasFilters ? tr("Bu filtrelerle eşleşen proje yok", "No projects match these filters")
                  : tr("Henüz proje yok", "No projects yet")}</strong>
                <p>{p.hasFilters ? tr("Daha fazla proje görmek için filtreleri temizleyin veya değiştirin.", "Clear or adjust filters to see more projects.")
                  : p.canManage ? tr("İlk projenizi üstteki düğmeyle oluşturabilirsiniz.", "Create your first project using the button above.")
                    : tr("Oluşturulan projeler burada görünür.", "Projects will appear here when created.")}</p>
                {p.hasFilters && <button type="button" className="secondary" onClick={p.onClearFilters}>
                  <RotateCcw size={14} aria-hidden />{tr("Filtreleri temizle", "Clear filters")}</button>}
              </div> : tr("Veri yok", "No data")}
            </td></tr>}
            {items.map((project) => <tr key={project.id} data-record-id={project.id}
              className={p.selectedId === project.id ? "selected" : ""}
              onClick={(event) => p.onSelect(project, event.currentTarget.querySelector<HTMLButtonElement>(".list-row-menu-trigger"))}
              tabIndex={0} onKeyDown={(event) => {
                if (event.key !== "Enter" || event.target !== event.currentTarget || event.defaultPrevented) return;
                event.preventDefault();
                p.onSelect(project, event.currentTarget);
              }}>
              {p.fields.map((field) => field.key === "actions"
                ? <td key={field.key} className="tenant-page-row-actions" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
                  <RowActionsMenu row={project} label={tr("Satır işlemleri", "Row actions")} actions={[{
                    id: "open", label: tr("Aç", "Open"), visible: () => true, disabled: () => null,
                    run: (_row, trigger) => p.onSelect(project, trigger),
                  }]} />
                </td>
                : <td key={field.key}>{p.renderValue(project, field.key)}</td>)}
            </tr>)}
          </tbody>
        </AdvancedDataGrid>
      </div>
      {working && <div className="list-workspace-grid-blocker" data-initial={initial || undefined} aria-hidden="true">
        {initial && <span className="list-workspace-grid-spinner" />}
      </div>}
    </div>
    <PagedTableFooter workspace locale={p.en ? "en" : "tr"} page={current} pageSize={pageSize}
      total={p.page?.total ?? 0} meta={[]} loading={working} unavailable={!p.page}
      onPage={p.onPageChange} refresh={p.refresh} settings={<div className="list-workspace-settings" ref={setSettingsHost} />} />
  </section>;
}
