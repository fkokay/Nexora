import { FolderKanban, RotateCcw } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import AdvancedDataGrid, { type GridExportActions } from "../../AdvancedDataGrid";
import ScreenViewGroupHeader from "../../ScreenViewGroupHeader";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import type { ProjectPage, ProjectScreenField, ProjectSummary } from "../types";

type Props = {
  page: ProjectPage | null;
  pageNumber: number;
  search: string;
  loading: boolean;
  en: boolean;
  canManage: boolean;
  busy: boolean;
  hasFilters: boolean;
  fields: ProjectScreenField[];
  selectedId: string | null;
  /** The header owns export; do not render duplicate XLSX/CSV buttons in the grid. */
  exportActionsRef?: RefObject<GridExportActions | null>;
  renderValue: (project: ProjectSummary, key: string) => ReactNode;
  onQueryChange: (query: {
    search: string;
    page: number;
    sorts: { index: number; direction: "asc" | "desc" }[];
  }) => void;
  onSelect: (project: ProjectSummary) => void;
  onClearFilters: () => void;
  onImportRows?: (rows: Record<string, unknown>[]) => Promise<void>;
};

const projectColumnWidths: Record<string, number> = {
  code: 118, name: 260, status: 124, startDate: 104, endDate: 104, budgetAmount: 120, currencyCode: 76,
  taskCount: 78, completedTaskCount: 114, overdueTaskCount: 104, actualHours: 100, nextTaskDate: 112, actions: 92,
};

export function ProjectRegister({
  page,
  pageNumber,
  search,
  loading,
  en,
  canManage,
  busy,
  hasFilters,
  fields,
  selectedId,
  exportActionsRef,
  renderValue,
  onQueryChange,
  onSelect,
  onClearFilters,
  onImportRows,
}: Props) {
  return (
    <>
      <div className="op-project-register-wrap">
        {page === null ? (
          <div className="op-project-loading" role="status">
            {en ? "Loading projects…" : "Projeler yükleniyor…"}
          </div>
        ) : page.items.length === 0 ? (
          <div className="op-project-empty-list">
            <span className="op-project-empty-icon">
              <FolderKanban size={23} />
            </span>
            <strong>
              {hasFilters
                ? en
                  ? "No projects match these filters"
                  : "Bu filtrelerle eşleşen proje yok"
                : en
                  ? "No projects yet"
                  : "Henüz proje yok"}
            </strong>
            <p>
              {hasFilters
                ? en
                  ? "Clear or adjust filters to see more projects."
                  : "Daha fazla proje görmek için filtreleri temizleyin veya değiştirin."
                : canManage
                  ? en ? "Create your first project using the button above." : "İlk projenizi üstteki düğmeyle oluşturabilirsiniz."
                  : en ? "Projects will appear here when created." : "Oluşturulan projeler burada görünür."}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="secondary"
                onClick={onClearFilters}
              >
                <RotateCcw size={14} />
                {en ? "Clear filters" : "Filtreleri temizle"}
              </button>
            )}
          </div>
        ) : (
          <AdvancedDataGrid
            hideSearch
            hideExport
            selectable
            fixedPageSize={100}
            wrapToolbarTools
            exportActionsRef={exportActionsRef}
            className="op-project-grid-table"
            aria-label={en ? "Project register" : "Proje listesi"}
            gridId="operational-projects"
            {...screenViewGridDefaults(fields, (field) => projectColumnWidths[field.key])}
            serverData={{
              page: page.page ?? pageNumber,
              pageSize: page.pageSize ?? 100,
              total: page.total,
              search,
              loading: loading || busy,
              sortableColumns: fields
                .map((field, index) => (field.key === "actions" ? -1 : index))
                .filter((index) => index >= 0),
              supported: { filters: false, sorting: true },
              onQueryChange,
            }}
            onImportRows={onImportRows}
          >
            <thead>
              <ScreenViewGroupHeader
                fields={fields}
                generalLabel={en ? "Project" : "Proje"}
              />
              <tr>
                {fields.map((field) => (
                  <th key={field.key}>{field.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {page.items.map((project) => (
                <tr
                  key={project.id}
                  data-record-id={project.id}
                  className={selectedId === project.id ? "selected" : ""}
                  onClick={() => onSelect(project)}
                >
                  {fields.map((field) => (
                    <td key={field.key}>
                      {field.key === "actions" ? (
                        <button
                          className="op-project-open"
                          aria-label={
                            en
                              ? `Open ${project.code}`
                              : `${project.code} projesini aç`
                          }
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelect(project);
                          }}
                        >
                          {en ? "Open" : "Aç"}
                        </button>
                      ) : (
                        renderValue(project, field.key)
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </AdvancedDataGrid>
        )}
      </div>
    </>
  );
}
