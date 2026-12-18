import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ClipboardCheck, FileSpreadsheet, Maximize2, PackageCheck, Percent, Printer, RefreshCw, TriangleAlert } from "lucide-react";
import AdvancedDataGrid, { type GridExportActions, type GridPageTools } from "./AdvancedDataGrid";
import { authenticatedFetch } from "./authApi";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { DateInput } from "./custom-page/DateInput";
import { PagedTableFooter } from "./custom-page/PagedTableFooter";
import { ListFooter } from "./list-page/ListFooter";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import "./custom-page/data-table-grid.css";
import "./manufacturing-completions-workspace.css";

type Row = {
  id: string; orderCode: string; completedAt: string; productCode: string; productName: string; warehouseName: string;
  plannedQuantity: number; actualGoodQuantity: number; scrapQuantity: number; scrapRatePercent: number; scrapReason: string | null; unitCostBase: number | null;
};
type Payload = {
  items: Row[]; page: number; pageSize: number; totalCount: number; orderCount: number; totalGoodQuantity: number;
  totalScrapQuantity: number; scrapRatePercent: number; scrapReasons: { reason: string; orderCount: number; scrapQuantity: number }[];
};
type Props = { token: string; onNavigate: (page: "manufacturing-orders") => void };
type View = "reports" | "reasons";
const VIEWS: { key: View; label: string }[] = [{ key: "reports", label: "Bildirimler" }, { key: "reasons", label: "Fire nedenleri" }];
const PAGE_SIZE = 25;
const NUMBER = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
const DATE = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short" });
const day = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const defaults = () => {
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - 29);
  return { from: day(start), to: day(today) };
};
const amount = (value: number | null) => value == null ? "—" : NUMBER.format(value);
const keepPageQuery = () => {};

export default function ManufacturingCompletionsPage({ token, onNavigate }: Props) {
  const [dates, setDates] = useState(defaults);
  const [q, setQ] = useState("");
  const [reasonQuery, setReasonQuery] = useState("");
  const [onlyScrap, setOnlyScrap] = useState(false);
  const [view, setView] = useState<View>("reports");
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ token: string; scope: string; key: string; data: Payload | null; error?: string } | null>(null);
  const [settings, setSettings] = useState<HTMLDivElement | null>(null);
  const gridExport = useRef<GridExportActions | null>(null);
  const gridTools = useRef<GridPageTools | null>(null);
  const id = useId();
  const params = new URLSearchParams(dates);
  if (q.trim()) params.set("q", q.trim());
  if (onlyScrap) params.set("onlyScrap", "true");
  const scope = params.toString();
  params.set("page", String(page));
  params.set("pageSize", String(PAGE_SIZE));
  const url = "/api/manufacturing/completions?" + params;
  const key = url + "#" + revision;
  const invalidDates = !dates.from || !dates.to ? "Başlangıç ve bitiş tarihini girin."
    : dates.from > dates.to ? "Bitiş tarihi başlangıçtan önce olamaz." : "";
  const inScope = !invalidDates && result?.token === token && result.scope === scope ? result : null;
  const current = inScope?.key === key ? inScope : null;
  const loading = !invalidDates && !current;
  const error = invalidDates || current?.error;
  const totals = inScope?.data;
  const reasons = (totals?.scrapReasons ?? []).filter(row => row.reason.toLocaleLowerCase("tr-TR").includes(reasonQuery.trim().toLocaleLowerCase("tr-TR")));
  const reports = view === "reports";
  const canExport = !loading && !error && (reports ? (current?.data?.items.length ?? 0) > 0 : reasons.length > 0);
  const today = defaults();
  const filterCount = Number(dates.from !== today.from) + Number(dates.to !== today.to) + Number(onlyScrap);
  const refresh = () => setRevision(value => value + 1);

  useEffect(() => {
    if (invalidDates) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await authenticatedFetch(url, token, { signal: controller.signal });
        if (!response.ok) {
          const detail = await response.json().catch(() => null);
          throw new Error(detail?.errors?.to?.[0] || detail?.error || `Bildirimler alınamadı (${response.status}).`);
        }
        const data = await response.json() as Payload;
        if (!controller.signal.aborted) setResult({ token, scope, key, data });
      } catch (cause) {
        if (!controller.signal.aborted) setResult({ token, scope, key, data: null, error: (cause as Error).message });
      }
    })();
    return () => controller.abort();
  }, [invalidDates, key, scope, token, url]);

  const searchReports = (text: string) => { setPage(1); setQ(text); };
  const resetFilters = () => {
    setDates(defaults()); setPage(1); setOnlyScrap(false); setQ(""); setReasonQuery("");
  };
  function switchByKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = VIEWS.findIndex(tab => tab.key === view);
    const next = event.key === "Home" ? 0 : event.key === "End" ? VIEWS.length - 1
      : event.key === "ArrowLeft" ? (index + VIEWS.length - 1) % VIEWS.length
      : event.key === "ArrowRight" ? (index + 1) % VIEWS.length : -1;
    if (next < 0) return;
    event.preventDefault();
    setView(VIEWS[next].key);
    document.getElementById(id + "-" + VIEWS[next].key)?.focus();
  }

  const metrics = [
    { label: "Tamamlanan emir", icon: ClipboardCheck, value: totals?.orderCount ?? 0 },
    { label: "İyi miktar", icon: PackageCheck, value: totals?.totalGoodQuantity ?? 0 },
    { label: "Fire miktarı", icon: TriangleAlert, value: totals?.totalScrapQuantity ?? 0 },
    { label: "Fire oranı", icon: Percent, value: totals?.scrapRatePercent ?? 0, percent: true },
  ];

  const gridCommon = {
    className: "customer-table tenant-page-grid-table",
    fillColumns: true, workspaceSettings: true, settingsContainer: settings, pageToolsRef: gridTools,
    hideSearch: true, hideFilters: true, hidePivot: true, hideExport: true, hideExportCommand: true, enableRowSelection: false, hideFooter: true,
    exportActionsRef: gridExport,
    workspaceAppearanceActions: <div className="production-completions-appearance">
      <button type="button" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); window.print(); }}>
        <Printer size={14} aria-hidden="true" />Yazdır
      </button>
      <button type="button" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); gridTools.current?.toggleFullscreen(); }}>
        <Maximize2 size={14} aria-hidden="true" />Tam ekran
      </button>
    </div>,
  };
  return <div className="page-shell production-completions-page">
    <PageCommandsSlot commands={{ refresh: { hidden: true, run: refresh, disabledReason: loading || invalidDates ? invalidDates || "Yükleniyor" : undefined },
      export: { hidden: true, disabledReason: !canExport ? "Dışa aktarılacak kayıt yok." : undefined, run: () => { void gridExport.current?.exportExcel(); } } }} />
    <ListPageHeader title="Üretim bildirimleri" renderBelowHeading={commandBar => <>
      <dl className="production-completions-metrics" aria-label="Üretim bildirimi özeti" aria-busy={loading}>
        {metrics.map(({ label, icon: Icon, value, percent }) => <div key={label}>
          <Icon aria-hidden="true" size={18} />
          <dt>{label}</dt>
          <dd>{error || (loading && !totals) ? "—" : (percent ? "%" : "") + amount(value)}</dd>
        </div>)}
      </dl>
      <div className="production-completions-tabs" role="tablist" aria-label="Üretim bildirimi görünümleri" onKeyDown={switchByKey}>
        {VIEWS.map(tab => <button key={tab.key} type="button" id={id + "-" + tab.key} role="tab"
          aria-selected={view === tab.key} aria-controls={id + "-" + tab.key + "-panel"} tabIndex={view === tab.key ? 0 : -1} onClick={() => setView(tab.key)}>{tab.label}</button>)}
      </div>
      {VIEWS.map(tab => tab.key !== view && <div key={tab.key} id={id + "-" + tab.key + "-panel"} role="tabpanel" aria-labelledby={id + "-" + tab.key} hidden />)}
      <div className="production-completions-panel" id={id + "-" + view + "-panel"} role="tabpanel" aria-labelledby={id + "-" + view}>
        <NativeListWorkspace embedded title="Üretim bildirimleri" className="production-completions-workspace"
          notices={error && <div className="alert inline-alert" role="alert">{error}</div>}
          commands={<>
            {commandBar}
            <div className="production-completions-tools">
              <button type="button" className="secondary production-completions-refresh" aria-label="Yenile" title="Yenile" onClick={refresh} disabled={loading || Boolean(invalidDates)}>
                <RefreshCw size={15} aria-hidden="true" /><span>Yenile</span>
              </button>
              <button type="button" className="secondary production-completions-excel" aria-label="Excel" title="Excel" aria-keyshortcuts="Ctrl+E"
                disabled={!canExport} onClick={() => { void gridExport.current?.exportExcel(); }}>
                <FileSpreadsheet size={15} aria-hidden="true" /><span>Excel</span>
              </button>
            </div>
          </>}
          filters={{
            id: id + "-filters", label: "Filtre", open: filtersOpen, count: filterCount,
            leadingToggle: () => setFiltersOpen(open => !open),
            reset: { label: "Sıfırla", enabled: Boolean(filterCount || q || reasonQuery), run: resetFilters },
            content: <div className="production-completions-filters">
              <label>Başlangıç<DateInput aria-label="Başlangıç tarihi" required value={dates.from} onChange={from => { setPage(1); setDates(value => ({ ...value, from })); }} /></label>
              <label>Bitiş<DateInput aria-label="Bitiş tarihi" required value={dates.to} onChange={to => { setPage(1); setDates(value => ({ ...value, to })); }} /></label>
              <label className="production-completions-check"><input type="checkbox" checked={onlyScrap} onChange={event => { setPage(1); setOnlyScrap(event.target.checked); }} /> Yalnız fireli</label>
              {!reports && q.trim() && <p className="production-completions-applied">Emir / mamul filtresi: <strong>{q.trim()}</strong></p>}
            </div>,
          }}
          footer={reports ? <PagedTableFooter workspace page={page} total={totals?.totalCount ?? 0} pageSize={PAGE_SIZE}
            meta={[]} loading={loading} unavailable={Boolean(error)} onPage={setPage}
            settings={<div className="list-workspace-settings" ref={setSettings} />} />
            : <ListFooter><span>{amount(reasons.length)} neden</span><div className="list-workspace-settings" ref={setSettings} /></ListFooter>}
        >
          <section className="tenant-page-data-grid" aria-label={reports ? "Bildirim listesi" : "Fire nedenleri"}>
            <div className="list-workspace-data-surface" aria-busy={loading}>
              <div className="customer-table-wrap tenant-page-data-grid-wrap">
                {reports ? <AdvancedDataGrid key="reports" {...gridCommon} gridId="manufacturing-completions" aria-label="Üretim bildirimi kayıtları"
                  initialColumnWidths={[137, 103, 151, 108, 84, 57, 60, 65, 113, 108]}
                  serverData={{ page, pageSize: PAGE_SIZE, total: totals?.totalCount ?? 0, loading, hideFooter: true, supported: { filters: false, sorting: false }, onQueryChange: keepPageQuery }}
                >
                  <thead><tr><th>Tamamlanma</th><th>Emir kodu</th><th>Mamul</th><th>Depo</th><th className="nx-num">Planlanan</th><th className="nx-num">İyi</th><th className="nx-num">Fire</th><th className="nx-num">Fire %</th><th>Neden</th><th className="nx-num">Birim maliyet</th></tr></thead>
                  <tbody>{(current?.data?.items ?? []).map(row => <tr key={row.id}>
                    <td>{DATE.format(new Date(row.completedAt))}</td>
                    <td><button type="button" className="production-completions-order" onClick={() => onNavigate("manufacturing-orders")}>{row.orderCode}</button></td>
                    <td><strong className="production-completions-product-code">{row.productCode}</strong><small className="production-completions-product-name">{row.productName}</small></td><td>{row.warehouseName}</td>
                    <td className="nx-num">{amount(row.plannedQuantity)}</td><td className="nx-num">{amount(row.actualGoodQuantity)}</td><td className="nx-num">{amount(row.scrapQuantity)}</td>
                    <td className="nx-num">%{amount(row.scrapRatePercent)}</td><td>{row.scrapReason ?? "—"}</td><td className="nx-num">{amount(row.unitCostBase)}</td>
                  </tr>)}</tbody>
                </AdvancedDataGrid> : <AdvancedDataGrid key="reasons" {...gridCommon} gridId="manufacturing-completion-scrap-reasons" aria-label="Fire nedenleri tablosu"
                  initialColumnWidths={[280, 120, 145]} fixedPageSize={Math.max(PAGE_SIZE, reasons.length)} clientWorkspaceFooter={{ loading }}>
                  <thead><tr><th>Neden</th><th className="nx-num">Emir sayısı</th><th className="nx-num">Toplam fire</th></tr></thead>
                  <tbody>{reasons.map(row => <tr key={row.reason}><td>{row.reason}</td>
                    <td className="nx-num" data-grid-sort-value={row.orderCount}>{NUMBER.format(row.orderCount)}</td>
                    <td className="nx-num" data-grid-sort-value={row.scrapQuantity}>{amount(row.scrapQuantity)}</td>
                  </tr>)}</tbody>
                </AdvancedDataGrid>}
              </div>
            </div>
          </section>
        </NativeListWorkspace>
      </div>
    </>}>
      <div className="list-template production-completions-heading-search" data-list-workspace>
        {reports
          ? <NativeListSearch label="Emir veya mamul ara" placeholder="Emir kodu, mamul kodu veya adı" value={q} onChange={searchReports} />
          : <NativeListSearch label="Fire nedeni ara" placeholder="Fire nedeni ara" value={reasonQuery} onChange={setReasonQuery} />}
      </div>
    </ListPageHeader>
  </div>;
}
