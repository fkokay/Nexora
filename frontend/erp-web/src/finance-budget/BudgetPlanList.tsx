import { initialOptionalListFiltersOpen } from "../list-page/listWorkspaceGeometry";
import { countActiveFilters } from "../list-page/FilterCountBadge";
import { useId, useRef, useState } from "react";
import AdvancedDataGrid, { type GridExportActions } from "../AdvancedDataGrid";
import ScreenViewGroupHeader from "../ScreenViewGroupHeader";
import { sessionPreferenceOwner } from "../authApi";
import type { BuiltInScreenLayoutField } from "../erp-types";
import { PageCommandsSlot } from "../commands/PageCommandsSlot";
import { csvExportCommand, focusedRecordId } from "../commands/gridCommands";
import type { PageCommands } from "../commands/types";
import { NativeListWorkspace } from "../list-page/NativeListWorkspace";
import { WorkspaceFilterSelect } from "../custom-page/WorkspaceFilterSelect";
import { screenViewGridDefaults } from "../screenViewGridLayout";
import { StatusTag } from "../list-page/StatusTag";
import "../custom-page/data-table-grid.css";
import type { Plan } from "./types";

type Props = {
  token: string;
  description: string;
  /** The list is the visible screen (no plan or editor over it). */
  active: boolean;
  plans: Plan[];
  /** "" (all), "Draft" or "Approved"; narrows the listed plans. */
  statusFilter?: string;
  onStatusFilterChange: (value: string) => void;
  loading: boolean;
  controlsLocked: boolean;
  /** A plan is being opened (its GET is running). */
  opening?: boolean;
  admin: boolean;
  baseCurrency: string;
  onOpen: (plan: Plan) => void;
  onNew: () => void;
  onRefresh: () => void;
  money: (amount: number, currency?: string) => string;
};

/** Actual as a share of the plan; null when there is nothing planned or the currencies differ. */
export function budgetUsage(plan: Plan, baseCurrency: string) {
  if (plan.plannedTotal <= 0 || plan.currencyCode !== baseCurrency) return null;
  return plan.actualTotal / plan.plannedTotal;
}

const FIELDS: BuiltInScreenLayoutField[] = [
  { key: "name", label: "Senaryo", visible: true, position: 0 },
  { key: "fiscalYear", label: "Mali yıl", visible: true, position: 1 },
  { key: "currencyCode", label: "Para birimi", visible: true, position: 2 },
  { key: "lineCount", label: "Satır", visible: true, position: 3 },
  { key: "plannedTotal", label: "Plan", visible: true, position: 4 },
  { key: "actualTotal", label: "Gerçekleşen", visible: true, position: 5 },
  { key: "usage", label: "Gerçekleşme", visible: true, position: 6 },
  { key: "status", label: "Durum", visible: true, position: 7 },
];
const NUMBER_FIELDS = new Set(["fiscalYear", "lineCount", "plannedTotal", "actualTotal", "usage"]);
const WIDTHS: Record<string, number> = { name: 260, fiscalYear: 90, currencyCode: 100, lineCount: 80, plannedTotal: 160, actualTotal: 160, usage: 110, status: 100 };

export default function BudgetPlanList({
  token,
  description,
  active,
  plans,
  statusFilter = "",
  onStatusFilterChange,
  loading,
  controlsLocked,
  opening = false,
  admin,
  baseCurrency,
  onOpen,
  onNew,
  onRefresh,
  money,
}: Props) {
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(initialOptionalListFiltersOpen);
  const [resetVersion, setResetVersion] = useState(0);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const gridExportRef = useRef<GridExportActions | null>(null);
  const visible = plans.filter(
    (plan) => !statusFilter || isApproved(plan.status) === (statusFilter === "Approved"),
  );
  const current = visible.find((plan) => plan.id === currentId) ?? null;
  const drafts = plans.filter((plan) => !isApproved(plan.status)).length;
  const commands: PageCommands = {
    new: admin
      ? {
          primary: true,
          disabledReason: controlsLocked
            ? "İşlem sürüyor…"
            : !baseCurrency
              ? "Firmanın baz para birimi alınamadı"
              : undefined,
          run: onNew,
        }
      : { disabledReason: "Bütçe taslağını yalnız firma yöneticisi oluşturur" },
    open: {
      disabledReason: current ? (controlsLocked ? "İşlem sürüyor…" : undefined) : "Önce bir kayıt seçin",
      run: () => {
        const id = focusedRecordId() ?? current?.id;
        const plan = visible.find((row) => row.id === id);
        if (plan) onOpen(plan);
      },
    },
    delete: { disabledReason: "Bütçe senaryosu silinemez" },
    export: { disabledReason: loading || !visible.length ? "Listede bütçe senaryosu yok" : undefined, run: () => gridExportRef.current?.exportExcel() },
    more: [csvExportCommand(gridExportRef)],
  };

  const renderCell = (field: BuiltInScreenLayoutField, plan: Plan) => {
    switch (field.key) {
      case "name":
        return (
          <button
            type="button"
            className="erp-link-button"
            aria-label={`${plan.name} bütçesini aç`}
            disabled={controlsLocked}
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
      case "lineCount":
        return plan.lineCount.toLocaleString("tr-TR");
      case "plannedTotal":
        return money(plan.plannedTotal, plan.currencyCode);
      case "actualTotal":
        return money(plan.actualTotal, baseCurrency || plan.currencyCode);
      case "usage": {
        const usage = budgetUsage(plan, baseCurrency);
        return usage === null ? "—" : `%${(usage * 100).toLocaleString("tr-TR", { maximumFractionDigits: 0 })}`;
      }
      case "status":
        return <StatusTag tone={isApproved(plan.status) ? "ok" : "warn"}>{planStatus(plan.status)}</StatusTag>;
      default:
        return null;
    }
  };

  const openRow = (plan: Plan) => { if (!controlsLocked) onOpen(plan); };

  return (
    <NativeListWorkspace title="Bütçe planı ve gerçekleşen" description={description}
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
      <section className="tenant-page-data-grid fin-budget-list" aria-label="Bütçe senaryoları">
        <div className="customer-table-wrap tenant-page-data-grid-wrap">
          <AdvancedDataGrid key={resetVersion} gridId="studio-finance-budget-plans-v2"
            {...screenViewGridDefaults(FIELDS, field => WIDTHS[field.key])}
            responsiveIdentityColumn={0}
            className="customer-table quote-table" aria-label="Bütçe senaryoları"
            settingsOwner={sessionPreferenceOwner(token)} workspaceSettings fillColumns
            hideSearch hideFilters hidePivot hideExport hideExportCommand
            enableRowSelection={false} selectable currentRowKey={currentId} onCurrentRowChange={setCurrentId}
            exportActionsRef={gridExportRef}
            bulkActions={active ? [{ id: "export-selected", label: "Excel (seçilenler)", run: () => void gridExportRef.current?.exportExcel() }] : undefined}
            clientWorkspaceFooter={{ loading,
              refresh: { id: "refresh", kind: "normal", label: "Yenile", run: onRefresh, disabled: loading || controlsLocked },
              meta: [
                { label: "Onay bekleyen", value: loading ? "—" : drafts.toLocaleString("tr-TR") },
                ...(opening ? [{ label: "Senaryo", value: "Açılıyor…" }] : []),
              ],
            }}>
            <thead>
              <ScreenViewGroupHeader fields={FIELDS} />
              <tr>{FIELDS.map(field => <th key={field.key} className={NUMBER_FIELDS.has(field.key) ? "nx-num" : undefined}>{field.label}</th>)}</tr>
            </thead>
            <tbody>
              {loading || !visible.length ? <tr><td className="table-empty" colSpan={Math.max(FIELDS.length, 1)}>
                {loading ? "Bütçeler yükleniyor…" : plans.length ? "Bu durumda bütçe yok." : "Henüz bütçe senaryosu yok."}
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
                  {FIELDS.map(field => <td key={field.key} className={NUMBER_FIELDS.has(field.key) ? "nx-num" : undefined}>{renderCell(field, plan)}</td>)}
                </tr>
              ))}
            </tbody>
          </AdvancedDataGrid>
        </div>
      </section>
    </NativeListWorkspace>
  );
}

export function isApproved(status: Plan["status"]) {
  return status === 2 || status === "Approved";
}
export function planStatus(status: Plan["status"]) {
  return isApproved(status) ? "Onaylı" : status === 1 || status === "Draft" ? "Taslak" : String(status);
}
