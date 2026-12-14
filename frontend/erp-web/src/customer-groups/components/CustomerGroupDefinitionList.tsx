import type { ReactNode } from "react";
import { Users } from "lucide-react";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import type { CustomerGroupItem } from "../../erp-types";
import { RowActionsMenu } from "../../page-templates/RowActionsMenu";
import { activeBooleanCell } from "../../list-page/BooleanCell";

const COLUMNS = ["Kod", "Ad", "Durum"] as const;

type Props = {
  groups: CustomerGroupItem[];
  visible: CustomerGroupItem[];
  loading: boolean;
  loaded: boolean;
  currentId: string | null;
  settingsOwner: string | null;
  onRefresh: () => void;
  onCurrentRowChange: (key: string | null) => void;
  onSelectionChange: (keys: string[]) => void;
  onOpen: (group: CustomerGroupItem, opener?: HTMLElement | null) => void;
  onDelete: (group: CustomerGroupItem) => void;
  actionDisabledReason: string | null;
  emptyAction?: ReactNode;
};

export function CustomerGroupDefinitionList(p: Props) {
  const starting = p.loading && !p.loaded;
  return <>
    {p.loading && <span className="page-shell-sr-title" role="status">Gruplar yükleniyor…</span>}
    <div className="list-workspace-data-surface" aria-busy={p.loading}>
      <div className="customer-table-wrap tenant-page-data-grid-wrap" inert={p.loading || undefined}>
        <AdvancedDataGrid
          className="customer-table tenant-page-grid-table"
          key={p.settingsOwner ?? "customer-groups"}
          gridId="customer-groups"
          settingsOwner={p.settingsOwner}
          initialColumnWidths={[110, 220, 90, 56]}
          minimumColumnWidths={[0, 0, 0, 56]}
          initialPinned={{ 3: "right" }}
          fillColumns
          hideSearch hideFilters hideExport hidePivot enableRowSelection={false}
          selectable currentRowKey={p.currentId} onCurrentRowChange={p.onCurrentRowChange} onSelectionChange={p.onSelectionChange}
          workspaceSettings
          clientWorkspaceFooter={{
            loading: p.loading,
            refresh: { id: "refresh", label: "Grupları yenile", kind: "normal", run: p.onRefresh },
            meta: [{ label: "Aktif", value: String(p.groups.filter((group) => group.isActive).length) }],
          }}
          aria-label="Cari grubu listesi"
        >
          <thead><tr>{COLUMNS.map((label) => <th key={label}>{label}</th>)}<th data-grid-utility="menu" aria-label="İşlemler" /></tr></thead>
          <tbody>
            {!p.loading && p.loaded && !p.visible.length && <tr className="cgr-empty-row"><td colSpan={5} className="table-empty">
              <div className="cgr-empty cgr-empty--stacked">
                <div className="cgr-empty-message">
                  <span className="cgr-empty-icon"><Users size={19} aria-hidden="true" /></span>
                  <div>
                    <b>{p.groups.length ? "Aramayla eşleşen grup yok" : "Henüz grup tanımı yok"}</b>
                    <p>{p.groups.length ? "Arama ifadesini değiştirip yeniden deneyin." : "Yeni grup ekleyerek başlayın."}</p>
                  </div>
                </div>
                {!p.groups.length && p.emptyAction}
              </div>
            </td></tr>}
            {p.visible.map((group) => <tr key={group.id} onDoubleClick={(event) => {
              if (!(event.target instanceof Element) || event.target.closest(".advanced-grid-select-cell, .tenant-page-row-actions, button, input")) return;
              p.onOpen(group, event.currentTarget.querySelector<HTMLButtonElement>(".list-row-menu-trigger"));
            }} onKeyDown={(event) => {
              if (event.key !== "Enter" || event.defaultPrevented || (event.target instanceof Element && event.target.closest("input, button"))) return;
              event.preventDefault();
              p.onOpen(group, event.currentTarget.querySelector<HTMLButtonElement>(".list-row-menu-trigger"));
            }}>
              <td><span className="nx-code">{group.code}</span></td>
              <td>{group.name}</td>
              <td>{activeBooleanCell(group.isActive)}</td>
              <td className="tenant-page-row-actions" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
                <RowActionsMenu row={group} actions={[
                  { id: "edit", label: "Düzenle", visible: () => true, disabled: () => p.actionDisabledReason, run: (_row, opener) => p.onOpen(group, opener) },
                  { id: "delete", label: "Sil", visible: () => true, disabled: () => p.actionDisabledReason, run: () => p.onDelete(group) },
                ]} />
              </td>
            </tr>)}
          </tbody>
        </AdvancedDataGrid>
      </div>
      {p.loading && <div className="list-workspace-grid-blocker" data-initial={starting || undefined} aria-hidden="true">
        {starting && <span className="list-workspace-grid-spinner" />}
      </div>}
    </div>
  </>;
}
