import { initialOptionalListFiltersOpen } from "../../list-page/listWorkspaceGeometry";
import { countActiveFilters } from "../../list-page/FilterCountBadge";
import { useId, useRef, useState } from "react";
import AdvancedDataGrid, { type GridExportActions } from "../../AdvancedDataGrid";
import ScreenViewGroupHeader from "../../ScreenViewGroupHeader";
import { sessionPreferenceOwner } from "../../authApi";
import type { BuiltInScreenLayoutField } from "../../erp-types";
import { PageCommandsSlot } from "../../commands/PageCommandsSlot";
import { csvExportCommand, focusedRecordId } from "../../commands/gridCommands";
import type { PageCommands } from "../../commands/types";
import { NativeListWorkspace } from "../../list-page/NativeListWorkspace";
import { WorkspaceFilterSelect } from "../../custom-page/WorkspaceFilterSelect";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import { StatusTag } from "../../list-page/StatusTag";
import "../../custom-page/data-table-grid.css";
import { isApproved, type PlanScreenField, type PlanSummary } from "../types";

type Props = {
  token: string;
  description: string;
  /** The list is the visible screen (no plan or editor over it). */
  active: boolean;
  plans: PlanSummary[];
  /** "" (all), "Draft" or "Approved"; narrows the listed plans. */
  statusFilter?: string;
  onStatusFilterChange: (value: string) => void;
  /** The tenant's `direct-cash-budgets` screen view (columns, labels, order; `actions` labels the open link). */
  fields: PlanScreenField[];
  loading: boolean;
  busy: boolean;
  admin: boolean;
  onOpen: (plan: PlanSummary) => void;
  onNew: () => void;
  onRefresh: () => void;
};

const NUMBER_FIELDS = new Set(["fiscalYear", "lineCount", "revision"]);
const WIDTHS: Record<string, number> = { name: 300, fiscalYear: 100, currencyCode: 100, status: 110, lineCount: 90, revision: 90 };

/** Standard plan list. The approval editor and forecast are separate surfaces. */
export default function DirectCashBudgetPlanList({
  token,
  description,
  active,
  plans,
  statusFilter = "",
  onStatusFilterChange,
  fields,
  loading,
  busy,
  admin,
  onOpen,
  onNew,
  onRefresh,
}: Props) {
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(initialOptionalListFiltersOpen);
  const [resetVersion, setResetVersion] = useState(0);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const gridExportRef = useRef<GridExportActions | null>(null);
  const openLabel = fields.find((field) => field.key === "actions")?.label ?? "Aç";
  const columns: BuiltInScreenLayoutField[] = fields
    .filter((field) => field.visible && field.key !== "actions")
    .sort((a, b) => a.position - b.position)
    .map((field) => ({ ...field, fixed: field.fixed ?? false }));
  const visible = plans.filter(
    (plan) => !statusFilter || isApproved(plan.status) === (statusFilter === "Approved"),
  );
  const current = visible.find((plan) => plan.id === currentId) ?? null;
  const drafts = plans.filter((plan) => !isApproved(plan.status)).length;
  const commands: PageCommands = {
    new: admin
      ? { primary: true, disabledReason: busy ? "İşlem sürüyor…" : undefined, run: onNew }
      : { disabledReason: "Nakit bütçesi taslağını yalnız firma yöneticisi oluşturur" },
    open: {
      disabledReason: current ? (busy ? "İşlem sürüyor…" : undefined) : "Önce bir kayıt seçin",
      run: () => {
        const id = focusedRecordId() ?? current?.id;
        const plan = visible.find((row) => row.id === id);
        if (plan) onOpen(plan);
      },
    },
    delete: { disabledReason: "Nakit bütçesi silinemez" },
    export: { disabledReason: loading || !visible.length ? "Listede nakit bütçesi yok" : undefined, run: () => gridExportRef.current?.exportExcel() },
    more: [csvExportCommand(gridExportRef)],
  };

  const renderCell = (field: BuiltInScreenLayoutField, plan: PlanSummary) => {
    switch (field.key) {
      case "name":
        return (
          <button
            type="button"
            className="erp-link-button"
            aria-label={`${openLabel}: ${plan.name}`}
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              onOpen(plan);
            }}
          >
            {plan.name}
          </button>
        );
      case "fiscalYear":
        return String(plan.fiscalYear);
      case "currencyCode":
        return plan.currencyCode;
      case "status":
        return <StatusTag tone={isApproved(plan.status) ? "ok" : "warn"}>{isApproved(plan.status) ? "Onaylı" : "Taslak"}</StatusTag>;
      case "lineCount":
        return plan.lineCount.toLocaleString("tr-TR");
      case "revision":
        return String(plan.revision);
      default:
        return null;
    }
  };

  const openRow = (plan: PlanSummary) => { if (!busy) onOpen(plan); };
  const empty = plans.length === 0
    ? admin ? "Henüz plan yok. Bir taslak oluşturarak başlayın."
      : "Henüz plan yok. Firma yöneticisi bir nakit bütçesi oluşturduğunda burada görünür."
    : "Bu durumda nakit bütçesi yok.";

  return (
    <NativeListWorkspace title="Doğrudan Nakit Bütçesi" description={description}
      filters={{ count: countActiveFilters(Boolean(statusFilter)), id: filtersId, label: "Filtre", open: filtersOpen,
        leadingToggle: () => setFiltersOpen(value => !value),
        reset: { label: "Sıfırla", enabled: Boolean(statusFilter), run: () => {
          onStatusFilterChange("");
          setCurrentId(null);
          setResetVersion(version => version + 1);
        } },
        content: <WorkspaceFilterSelect id={filtersId + "-status"} label="Durum" value={statusFilter}
          placeholder="Tümü" choices={[{value: "Draft", label: "Taslak"}, {value: "Approved", label: "Onaylı"}]}
          onChange={onStatusFilterChange} />,
      }}>
      {active && <PageCommandsSlot commands={commands} />}
      <section className="tenant-page-data-grid fin-cash-budget-list" aria-label="Nakit bütçesi planları">
        <div className="customer-table-wrap tenant-page-data-grid-wrap">
          <AdvancedDataGrid key={resetVersion} gridId="studio-finance-direct-cash-budgets-v2"
            {...screenViewGridDefaults(columns, field => WIDTHS[field.key])}
            className="customer-table quote-table" aria-label="Nakit bütçesi planları"
            settingsOwner={sessionPreferenceOwner(token)} workspaceSettings fillColumns
            hideSearch hideFilters hidePivot hideExport hideExportCommand
            enableRowSelection={false} selectable currentRowKey={currentId} onCurrentRowChange={setCurrentId}
            exportActionsRef={gridExportRef}
            bulkActions={active ? [{ id: "export-selected", label: "Excel (seçilenler)", run: () => void gridExportRef.current?.exportExcel() }] : undefined}
            clientWorkspaceFooter={{ loading,
              refresh: { id: "refresh", kind: "normal", label: "Yenile", run: onRefresh, disabled: loading || busy },
              meta: [{label: "Onay bekleyen", value: loading ? "—" : drafts.toLocaleString("tr-TR")}],
            }}>
            <thead>
              <ScreenViewGroupHeader fields={columns} />
              <tr>{columns.map(field => <th key={field.key} className={NUMBER_FIELDS.has(field.key) ? "nx-num" : undefined}>{field.label}</th>)}</tr>
            </thead>
            <tbody>
              {loading || !visible.length ? <tr><td className="table-empty" colSpan={Math.max(columns.length, 1)}>
                {loading ? "Nakit bütçeleri yükleniyor…" : empty}
              </td></tr> : visible.map(plan => (
                <tr key={plan.id} data-record-id={plan.id} tabIndex={0}
                  onDoubleClick={event => {
                    if ((event.target as HTMLElement).closest("button,input,select,a,.advanced-grid-select-cell")) return;
                    event.preventDefault();
                    openRow(plan);
                  }}
                  onKeyDown={event => {
                    if (event.target !== event.currentTarget || event.defaultPrevented || event.key !== "Enter") return;
                    event.preventDefault();
                    openRow(plan);
                  }}>
                  {columns.map(field => <td key={field.key} className={NUMBER_FIELDS.has(field.key) ? "nx-num" : undefined}>{renderCell(field, plan)}</td>)}
                </tr>
              ))}
            </tbody>
          </AdvancedDataGrid>
        </div>
      </section>
    </NativeListWorkspace>
  );
}
