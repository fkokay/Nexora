import type { ReactNode } from "react";
import { Users } from "lucide-react";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import type { CustomerGroupItem } from "../../erp-types";
import { StatusTag } from "../../list-page/StatusTag";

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
          initialColumnWidths={[110, 220, 90]}
          fillColumns
          hideSearch hideFilters hideExport hidePivot enableRowSelection={false}
          selectable currentRowKey={p.currentId} onCurrentRowChange={p.onCurrentRowChange}
          workspaceSettings
          clientWorkspaceFooter={{
            loading: p.loading,
            refresh: { id: "refresh", label: "Grupları yenile", kind: "normal", run: p.onRefresh },
            meta: [{ label: "Aktif", value: String(p.groups.filter((group) => group.isActive).length) }],
          }}
          aria-label="Cari grubu listesi"
        >
          <thead><tr>{COLUMNS.map((label) => <th key={label}>{label}</th>)}</tr></thead>
          <tbody>
            {!p.loading && p.loaded && !p.visible.length && <tr className="cgr-empty-row"><td colSpan={4} className="table-empty">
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
            {p.visible.map((group) => <tr key={group.id}>
              <td><span className="nx-code">{group.code}</span></td>
              <td>{group.name}</td>
              <td><StatusTag tone={group.isActive ? "ok" : "off"}>{group.isActive ? "Aktif" : "Pasif"}</StatusTag></td>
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
