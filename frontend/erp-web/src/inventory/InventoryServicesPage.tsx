import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import AdvancedDataGrid from "../AdvancedDataGrid";
import { sessionPreferenceOwner } from "../authApi";
import { api } from "../erpApi";
import type { StockItem } from "../erp-types";
import { NativeListSearch, NativeListWorkspace } from "../list-page/NativeListWorkspace";
import { StatusTag } from "../list-page/StatusTag";
import { setPageParams } from "../pageNavigation";
import "./inventory-services-search.css";

type ServicePage = { items: StockItem[]; totalCount: number };
const BATCH_SIZE = 100;

async function loadServices(token: string, signal: AbortSignal) {
  const request = (page: number) => api<ServicePage>("/api/stock/items/?kind=Service&page=" + page + "&pageSize=" + BATCH_SIZE, token, { signal });
  const first = await request(1);
  const rows = new Map(first.items.map((row) => [row.id, row]));
  // Fetch the complete service catalogue so client-side sorts and counts apply across pages.
  const pages = Math.ceil(first.totalCount / BATCH_SIZE);
  for (let page = 2; page <= pages && !signal.aborted; page++) {
    const next = await request(page);
    for (const row of next.items) rows.set(row.id, row);
    if (next.items.length < BATCH_SIZE) break;
  }
  return [...rows.values()];
}

/** The service-only catalogue uses the same height, heading and footer as the stock list. */
export default function InventoryServicesPage({ token, onNavigate }: { token: string; onNavigate: (page: string) => void }) {
  const owner = sessionPreferenceOwner(token);
  return <ServiceWorkspace key={owner ?? token} token={token} owner={owner} onNavigate={onNavigate} />;
}

function ServiceWorkspace({ token, owner, onNavigate }: { token: string; owner: string | null; onNavigate: (page: string) => void }) {
  const [items, setItems] = useState<StockItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void loadServices(token, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setItems(rows);
    }).catch((failure: Error) => {
      if (controller.signal.aborted) return;
      setItems(null);
      setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, refresh]);

  const open = (item?: StockItem) => {
    setPageParams("inventory-stock-create", item ? { id: item.id } : {});
    onNavigate("inventory-stock-create");
  };
  const initial = loading && items === null;
  const term = search.trim().toLocaleLowerCase("tr-TR");
  const visible = items?.filter((item) => [item.code, item.name, item.barcode].some((field) => field?.toLocaleLowerCase("tr-TR").includes(term))) ?? [];
  return <NativeListWorkspace className="inventory-services-page" title="Hizmet Kartları"
    search={<NativeListSearch label="Hizmet ara" placeholder="Kod veya hizmet adıyla ara" value={search} onChange={setSearch} />}
    notices={error && <p className="alert inline-alert" role="alert">{error}</p>}
    commands={<div className="page-shell-bar"><button type="button" className="page-shell-action page-shell-action--primary primary" onClick={() => open()}>
      <Plus size={15} className="page-shell-action-icon" aria-hidden="true" /> Yeni stok kartı
    </button></div>}>
    <section className="tenant-page-data-grid" aria-label="Hizmet kartları">
      {loading && <span className="page-shell-sr-title" role="status">Hizmet kartları yükleniyor…</span>}
      <div className="list-workspace-data-surface" aria-busy={loading}>
        <div className="customer-table-wrap tenant-page-data-grid-wrap" inert={loading || undefined}>
          <AdvancedDataGrid className="customer-table tenant-page-grid-table" gridId="service-item-cards" settingsOwner={owner}
            aria-label="Hizmet kartı kayıtları" initialColumnWidths={[120, 250, 78, 130, 84]}
            hideSearch hideFilters hideExport hideExportCommand hidePivot enableRowSelection={false} fillColumns workspaceSettings
            clientWorkspaceFooter={{ loading, refresh: { id: "refresh", label: "Hizmet kartlarını yenile", kind: "normal", run: () => setRefresh((key) => key + 1) } }}>
            <thead><tr><th>Kod</th><th>Ad</th><th>Birim</th><th className="nx-num">Satış fiyatı</th><th>Durum</th></tr></thead>
            <tbody>
              {!loading && !error && !visible.length && <tr><td colSpan={5} className="table-empty tenant-report-state">
                {term ? "Aramayla eşleşen hizmet kartı yok." : <>Henüz hizmet kartı yok. Yeni stok kartı formunda <b>Hizmet</b> türünü seçin.</>}
              </td></tr>}
              {visible.map((item) => <tr key={item.id} className="tenant-page-row-selectable" tabIndex={0}
                onClick={() => open(item)} onKeyDown={(event) => {
                  if (event.key === "Enter" && event.target === event.currentTarget) { event.preventDefault(); open(item); }
                }}>
                <td><button type="button" className="tenant-page-code-open" onClick={(event) => { event.stopPropagation(); open(item); }}>{item.code}</button></td>
                <td>{item.name}</td>
                <td>{item.unitCode}</td>
                <td className="nx-num">{item.salesListPrice == null ? "—" : item.salesListPrice.toLocaleString("tr-TR") + (item.priceCurrencyCode ? " " + item.priceCurrencyCode : "")}</td>
                <td><StatusTag tone={item.isActive ? "ok" : "off"}>{item.isActive ? "Aktif" : "Pasif"}</StatusTag></td>
              </tr>)}
            </tbody>
          </AdvancedDataGrid>
        </div>
        {loading && <div className="list-workspace-grid-blocker" data-initial={initial || undefined} aria-hidden="true">
          {initial && <span className="list-workspace-grid-spinner" />}
        </div>}
      </div>
    </section>
  </NativeListWorkspace>;
}
