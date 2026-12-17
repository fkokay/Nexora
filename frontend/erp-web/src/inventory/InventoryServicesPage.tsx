import { useEffect, useId, useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import AdvancedDataGrid from "../AdvancedDataGrid";
import { sessionPreferenceOwner } from "../authApi";
import { api } from "../erpApi";
import type { StockItem } from "../erp-types";
import { NativeListSearch, NativeListWorkspace } from "../list-page/NativeListWorkspace";
import { activeBooleanCell } from "../list-page/BooleanCell";
import { countActiveFilters } from "../list-page/FilterCountBadge";
import { WorkspaceFilterSelect } from "../custom-page/WorkspaceFilterSelect";
import { RowActionsMenu } from "../page-templates/RowActionsMenu";
import { OPEN_PAGE_EVENT, setPageParams, type WorkspaceOpenRequest } from "../pageNavigation";
import { SERVICE_CATALOG_REFRESH, STOCK_CARD_ORIGIN_PARAM } from "./stockCardKind";
import "./inventory-services-search.css";

type ServicePage = { items: StockItem[]; totalCount: number };
const BATCH_SIZE = 100;
const uncategorized = "category-missing";
const statuses = [{ value: "active", label: "Aktif" }, { value: "inactive", label: "Pasif" }];
const fold = (value: string) => value.trim().toLocaleLowerCase("tr-TR");
const categoryKey = (item: StockItem) => item.category?.trim() ? "category:" + fold(item.category) : uncategorized;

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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const filtersId = useId();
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
  useEffect(() => {
    const opened = (event: Event) => {
      const request = (event as CustomEvent<WorkspaceOpenRequest>).detail;
      if (request?.page === "inventory-services" && request.refresh) setRefresh((previous) => previous + 1);
    };
    const refreshList = () => setRefresh((previous) => previous + 1);
    window.addEventListener(OPEN_PAGE_EVENT, opened);
    window.addEventListener(SERVICE_CATALOG_REFRESH, refreshList);
    return () => {
      window.removeEventListener(OPEN_PAGE_EVENT, opened);
      window.removeEventListener(SERVICE_CATALOG_REFRESH, refreshList);
    };
  }, []);

  const open = (item?: StockItem) => {
    setPageParams("inventory-stock-create", { [STOCK_CARD_ORIGIN_PARAM]: "inventory-services", ...(item ? { id: item.id } : {}) });
    onNavigate("inventory-stock-create");
  };
  const initial = loading && items === null;
  const term = fold(search);
  const filterCount = countActiveFilters(!!status, !!category, !!unit);
  const { categories, units } = useMemo(() => {
    const categoryLabels = new Map<string, string>();
    const unitCodes = new Set<string>();
    for (const item of items ?? []) {
      const key = categoryKey(item);
      if (!categoryLabels.has(key)) categoryLabels.set(key, item.category?.trim() || "Kategorisiz");
      if (item.unitCode) unitCodes.add(item.unitCode);
    }
    return {
      categories: [...categoryLabels].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "tr-TR")),
      units: [...unitCodes].sort((a, b) => a.localeCompare(b, "tr-TR")).map((code) => ({ value: code, label: code })),
    };
  }, [items]);
  const visible = items?.filter((item) =>
    (!status || item.isActive === (status === "active")) &&
    (!category || categoryKey(item) === category) && (!unit || item.unitCode === unit) &&
    (!term || [item.code, item.name, item.barcode].some((field) => field && fold(field).includes(term))),
  ) ?? [];
  const change = (set: (value: string) => void) => (value: string) => { set(value); setResetKey((previous) => previous + 1); };
  const reset = () => { setStatus(""); setCategory(""); setUnit(""); setSearch(""); setResetKey((previous) => previous + 1); };
  return <NativeListWorkspace className="inventory-services-page" title="Hizmet Kartları"
    search={<NativeListSearch label="Hizmet ara" placeholder="Kod veya hizmet adıyla ara" value={search} onChange={change(setSearch)} />}
    notices={error && <p className="alert inline-alert" role="alert">{error}</p>}
    filters={{ id: filtersId, label: "Filtre", open: filtersOpen, count: filterCount,
      leadingToggle: () => setFiltersOpen((previous) => !previous),
      reset: { label: "Sıfırla", enabled: Boolean(search || filterCount), run: reset },
      content: <>
        <WorkspaceFilterSelect id={filtersId + "-status"} label="Durum" value={status} choices={statuses}
          placeholder="Tümü" onChange={change(setStatus)} />
        <WorkspaceFilterSelect id={filtersId + "-category"} label="Kategori" value={category} choices={categories}
          placeholder="Tümü" onChange={change(setCategory)} />
        <WorkspaceFilterSelect id={filtersId + "-unit"} label="Birim" value={unit} choices={units}
          placeholder="Tümü" onChange={change(setUnit)} />
      </>,
    }}
    commands={<div className="page-shell-bar"><button type="button" className="page-shell-action page-shell-action--primary primary" onClick={() => open()}>
      <Plus size={15} className="page-shell-action-icon" aria-hidden="true" /> Yeni stok kartı
    </button></div>}>
    <section className="tenant-page-data-grid" aria-label="Hizmet kartları">
      {loading && <span className="page-shell-sr-title" role="status">Hizmet kartları yükleniyor…</span>}
      <div className="list-workspace-data-surface" aria-busy={loading}>
        <div className="customer-table-wrap tenant-page-data-grid-wrap" inert={loading || undefined}>
          <AdvancedDataGrid className="customer-table tenant-page-grid-table" gridId="service-item-cards" settingsOwner={owner}
            aria-label="Hizmet kartı kayıtları" initialColumnWidths={[120, 250, 78, 130, 84, 140, 72]} initialPinned={{ 6: "right" }}
            selectionResetKey={resetKey}
            hideSearch hideFilters hideExport hideExportCommand hidePivot enableRowSelection={false} fillColumns workspaceSettings
            clientWorkspaceFooter={{ loading, refresh: { id: "refresh", label: "Hizmet kartlarını yenile", kind: "normal", run: () => setRefresh((key) => key + 1) } }}>
            <thead><tr><th>Kod</th><th>Ad</th><th>Birim</th><th className="nx-num">Satış fiyatı</th><th>Durum</th><th>Kategori</th><th data-grid-utility="menu" aria-label="İşlemler">İşlemler</th></tr></thead>
            <tbody>
              {!loading && !error && !visible.length && <tr><td colSpan={7} className="table-empty tenant-report-state">
                {term || filterCount ? "Arama ve filtrelerle eşleşen hizmet kartı yok." : <>Henüz hizmet kartı yok. Yeni stok kartı formunda <b>Hizmet</b> türünü seçin.</>}
              </td></tr>}
              {visible.map((item) => <tr key={item.id} className="tenant-page-row-selectable" tabIndex={0}
                onClick={() => open(item)} onKeyDown={(event) => {
                  if (event.key === "Enter" && event.target === event.currentTarget) { event.preventDefault(); open(item); }
                }}>
                <td><button type="button" className="tenant-page-code-open" onClick={(event) => { event.stopPropagation(); open(item); }}>{item.code}</button></td>
                <td>{item.name}</td>
                <td>{item.unitCode}</td>
                <td className="nx-num">{item.salesListPrice == null ? "—" : item.salesListPrice.toLocaleString("tr-TR") + (item.priceCurrencyCode ? " " + item.priceCurrencyCode : "")}</td>
                <td>{activeBooleanCell(item.isActive)}</td>
                <td>{item.category?.trim() || "—"}</td>
                <td className="tenant-page-row-actions">
                  <RowActionsMenu row={{ id: item.id }} label={`${item.name}: İşlemler`} actions={[
                    { id: "edit", label: "Düzenle", icon: Pencil, visible: () => true, disabled: () => null, run: () => open(item) },
                  ]} />
                </td>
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
