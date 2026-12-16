import { FinanceStudioGrid } from "../../FinanceStudioGrid";
import type { GridExportActions } from "../../AdvancedDataGrid";
import type { MutableRefObject } from "react";
import { auditGridDefaults } from "../../financeCatalog";
import type { AuditEvent } from "../types";
import { auditActionLabel, auditResourceLabel } from "../auditLabels";

type Props = {
  token: string;
  items: AuditEvent[];
  selectedId: number | null;
  loading: boolean;
  /** Page-level toolbar element that hosts the grid's own tools. */
  toolbarContainer?: HTMLElement | null;
  settingsContainer?: HTMLElement | null;
  exportActionsRef?: MutableRefObject<GridExportActions | null>;
  onSelect: (id: number) => void;
};

export function AuditEventGrid({
  token,
  items,
  selectedId,
  loading,
  toolbarContainer,
  settingsContainer,
  exportActionsRef,
  onSelect,
}: Props) {
  return (
    <div className="customer-table-wrap">
      <FinanceStudioGrid
        token={token}
        screenKey="audit-events"
        defaults={auditGridDefaults}
        externalPagination
        workspaceSettingsContainer={settingsContainer}
        hideSearch
        hideExport
        exportActionsRef={exportActionsRef}
        toolbarContainer={toolbarContainer}
      >
        <table className="customer-table">
          <thead>
            <tr>
              {auditGridDefaults.map((field) => (
                <th key={field.key}>{field.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={auditGridDefaults.length} className="table-empty">
                  Kayıtlar yükleniyor…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={auditGridDefaults.length} className="table-empty">
                  Filtrelerle eşleşen işlem kaydı yok.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr
                  key={item.id}
                  className={selectedId === item.id ? "erp-selected-row" : ""}
                  onClick={() => onSelect(item.id)}
                  aria-selected={selectedId === item.id}
                >
                  <td>{new Date(item.occurredAt).toLocaleString("tr-TR")}</td>
                  <td>{item.userDisplayName || "Sistem"}</td>
                  <td>
                    <span className="customer-code" title={item.action}>{auditActionLabel(item.action)}</span>
                  </td>
                  <td title={item.resource ?? undefined}>{auditResourceLabel(item.resource)}</td>
                  <td>{item.id}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </FinanceStudioGrid>
    </div>
  );
}
