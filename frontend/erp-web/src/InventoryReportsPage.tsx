import { countActiveFilters } from "./list-page/FilterCountBadge";
import { DateInput } from "./custom-page/DateInput";
import { useEffect, useId, useState } from "react";
import { sessionPreferenceOwner } from "./authApi";
import { FilterResetButton } from "./list-page/FilterResetButton";
import { api } from "./erpApi";
import { localDateString } from "./dateUtils";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { WorkspaceFilterSelect } from "./custom-page/WorkspaceFilterSelect";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import "./list-page/list-page-v2.css";
import "./list-page/action-bar-list-pages.css";
import "./custom-page/data-table-grid.css";
import "./inventory-reports.css";

type Kind = "balance" | "movement" | "location" | "transfer";
type Row = Record<string, string | number>;
type Result = { rows: Row[]; total: number; totalQuantity?: number; totalValue?: number };
type Warehouse = { id: string; code: string; name: string; isActive?: boolean };
type Category = { id: string; name: string; isActive?: boolean };
const blankReport: Result = { rows: [], total: 0 };
const reportPaths: Record<Kind, string> = {
  balance: "/api/stock/reports/balances", movement: "/api/stock/reports/movements",
  location: "/api/warehouses/reports/locations", transfer: "/api/warehouses/reports/transfers",
};
const columns: Record<Kind, [string, string][]> = {
  balance: [["stockCode", "Stok kodu"], ["stockName", "Stok adı"], ["warehouseName", "Depo"], ["quantity", "Miktar"], ["unitCode", "Birim"], ["unitCost", "Birim maliyet"], ["value", "Değer"]],
  movement: [["stockCode", "Stok"], ["opening", "Açılış"], ["inQuantity", "Giriş"], ["outQuantity", "Çıkış"], ["closing", "Kapanış"], ["value", "Değer"]],
  location: [["stockCode", "Stok kodu"], ["stockName", "Stok adı"], ["warehouseName", "Depo"], ["locationCode", "Raf / konum"], ["quantity", "Miktar"], ["unitCode", "Birim"], ["unitCost", "Birim maliyet"], ["value", "Değer"]],
  transfer: [["code", "Transfer no"], ["transferDate", "Tarih"], ["sourceWarehouseName", "Çıkış deposu"], ["targetWarehouseName", "Varış deposu"]],
};
const titles: Record<Kind, [string, string]> = {
  balance: ["Depo Bazlı Stok Bakiyesi", "Warehouse Stock Balances"], movement: ["Stok Hareket Özeti", "Stock Movement Summary"],
  location: ["Raf ve Konum Bazında Stok", "Stock by Shelf and Location"], transfer: ["Depolar Arası Transfer Raporu", "Inter-warehouse Transfer Report"],
};
const englishLabels: Record<string, string> = {
  "Stok kodu": "Stock code", "Stok adı": "Stock name", Depo: "Warehouse", Miktar: "Quantity", Birim: "Unit",
  "Birim maliyet": "Unit cost", Değer: "Value", Stok: "Stock", Açılış: "Opening", Giriş: "In", Çıkış: "Out",
  Kapanış: "Closing", "Raf / konum": "Shelf / location", "Transfer no": "Transfer no", Tarih: "Date",
  "Çıkış deposu": "Source warehouse", "Varış deposu": "Target warehouse",
};
const numberFields = new Set(["quantity", "unitCost", "value", "opening", "inQuantity", "outQuantity", "closing"]);
const money = (value: number) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

export function InventoryReportsPage({ token, kind, locale = "tr" }: { token: string; kind: Kind; locale?: "tr" | "en" }) {
  const today = localDateString();
  const yearStart = today.slice(0, 4) + "-01-01";
  const [from, setFrom] = useState(yearStart), [to, setTo] = useState(today), [asOf, setAsOf] = useState(today);
  const [warehouse, setWarehouse] = useState(""), [source, setSource] = useState(""), [target, setTarget] = useState("");
  const [category, setCategory] = useState(""), [search, setSearch] = useState(""), [hideZero, setHideZero] = useState(true);
  const [response, setResponse] = useState<{ key: string; token: string; data: Result; error?: string } | null>(null);
  const [reload, setReload] = useState(0), [filtersOpen, setFiltersOpen] = useState(true), [exportError, setExportError] = useState("");
  const [lookups, setLookups] = useState<{ token: string; warehouses: Warehouse[]; categories: Category[] }>();
  const filtersId = useId();
  const [resetRevision, setResetRevision] = useState(0);
  const docked = kind === "balance" || kind === "movement";
  const asOfReport = kind === "balance" || kind === "location";
  const requiredDatesPresent = !docked || (asOfReport ? Boolean(asOf) : Boolean(from && to));
  const english = locale === "en";
  const t = (tr: string, en: string) => english ? en : tr;
  const title = titles[kind][english ? 1 : 0];
  const description = t("Stok ve depo hareketlerini seçilen ölçütlere göre inceleyin.", "Review tenant stock and warehouse activity.");
  const warehouses = lookups?.token === token ? lookups.warehouses : [];
  const categories = lookups?.token === token ? lookups.categories : [];

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      api<Warehouse[]>("/api/warehouses/", token, options).catch(() => []),
      api<Category[]>("/api/stock/categories/", token, options).catch(() => []),
    ]).then(([warehouseRows, categoryRows]) => {
      if (!controller.signal.aborted) setLookups({ token, warehouses: warehouseRows.filter(row => row.isActive !== false), categories: categoryRows.filter(row => row.isActive !== false) });
    });
    return () => controller.abort();
  }, [token]);

  const params = new URLSearchParams();
  if (asOfReport) params.set("asOfDate", asOf);
  else { params.set("fromDate", from); params.set("toDate", to); }
  if (warehouse) params.set("warehouseId", warehouse);
  if (source) params.set("sourceWarehouseId", source);
  if (target) params.set("targetWarehouseId", target);
  if (category) params.set("category", category);
  // The balance endpoint returns the complete filtered report and has no q parameter.
  if (kind !== "balance" && search.trim()) params.set("q", search.trim());
  if (kind === "balance") params.set("hideZero", String(hideZero));
  const endpoint = reportPaths[kind] + "?" + params;
  const requestKey = endpoint + "#" + reload;
  const current = requiredDatesPresent && response?.key === requestKey && response.token === token ? response : null;
  const data = current?.data ?? blankReport;
  const loading = requiredDatesPresent && !current;
  const error = current?.error;
  useEffect(() => {
    if (!requiredDatesPresent) return;
    const controller = new AbortController();
    void api<Result>(endpoint, token, { signal: controller.signal }).then((report) => {
      if (!controller.signal.aborted) setResponse({ key: requestKey, token, data: report });
    }, (cause: Error) => {
      if (!controller.signal.aborted) setResponse({ key: requestKey, token, data: blankReport, error: cause.message });
    });
    return () => controller.abort();
  }, [endpoint, requestKey, requiredDatesPresent, token]);

  const numericText = (value: number) => english
    ? value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : money(value);
  const cellText = (value: string | number) => typeof value === "number" ? numericText(value) : value;
  const labels = columns[kind];
  const term = kind === "balance" ? search.trim().toLocaleLowerCase(english ? "en-US" : "tr-TR") : "";
  const rows = term ? data.rows.filter(row => labels.some(([key]) => String(cellText(row[key]) ?? "").toLocaleLowerCase(english ? "en-US" : "tr-TR").includes(term))) : data.rows;
  const refresh = () => setReload(x => x + 1);
  const exportExcel = async () => {
    setExportError("");
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([labels.map(x => x[1]), ...rows.map(row => labels.map(([key]) => row[key] ?? ""))]), "Rapor");
      XLSX.writeFileXLSX(workbook, kind + "-raporu.xlsx");
    } catch (cause) { setExportError((cause as Error).message); }
  };
  const heading = (label: string) => english ? englishLabels[label] ?? label : label;
  const renderTable = (flat: boolean) => [
    <thead key="head"><tr>{labels.map(([key, label]) => <th key={key} className={flat && numberFields.has(key) ? "nx-num" : undefined}>{heading(label)}</th>)}</tr></thead>,
    <tbody key="body">{rows.map((row, i) => <tr key={String(row.id ?? ((row.stockItemId ?? row.stockCode) + "-" + (row.warehouseId ?? row.locationCode ?? i)))}>{labels.map(([key]) =>
      <td key={key} className={flat && typeof row[key] === "number" ? "nx-num" : undefined} data-grid-sort-value={flat && typeof row[key] === "number" ? row[key] : undefined}>{flat ? cellText(row[key]) : typeof row[key] === "number" ? money(row[key] as number) : row[key]}</td>
    )}</tr>)}</tbody>
  ];

  const dateAltered = asOfReport ? asOf !== today : from !== yearStart || to !== today;
  const filtersAltered = dateAltered || Boolean(warehouse || source || target || category || search) || (kind === "balance" && !hideZero);
  const resetFilters = () => {
    setAsOf(today); setFrom(yearStart); setTo(today);
    setWarehouse(""); setSource(""); setTarget(""); setCategory(""); setSearch(""); setHideZero(true);
    setExportError("");
    setResetRevision((revision) => revision + 1);
  };

  if (docked) {
    const startLabel = t("Başlangıç", "From"), endLabel = t("Bitiş", "To"), asOfLabel = t("Tarih itibarıyla", "As of");
    const stockValue = data.totalValue == null ? null : term ? rows.reduce((sum, row) => sum + Number(row.value ?? 0), 0) : data.totalValue;
    const notice = error || exportError || (!requiredDatesPresent ? t("Rapor için tarih alanlarını doldurun.", "Enter the dates for the report.") : "");
    return <main className="inventory-reports-page inventory-reports-page--workspace">
      <PageCommandsSlot commands={{ export: { run: exportExcel, disabledReason: !current || !!error ? t("Excel hazır değil", "Excel is not ready") : undefined } }} />
      <NativeListWorkspace title={title} description={description}
        search={<NativeListSearch label={t("Stok ara", "Search stock")} placeholder={kind === "balance" ? t("Rapor satırlarında ara", "Search report rows") : t("Stok kodu veya adıyla ara", "Search by stock code or name")} value={search} onChange={setSearch} />}
        notices={notice && <div role="alert" className="alert inline-alert">{notice}</div>}
        footer={kind === "balance" && stockValue != null && <dl className="list-workspace-report-totals" aria-live="polite">
          <div><dt>{t("Toplam stok değeri", "Total stock value")}</dt><dd>{numericText(stockValue)}</dd></div>
        </dl>}
        filters={{ count: countActiveFilters(dateAltered, Boolean(warehouse), Boolean(category), kind === "balance" && !hideZero), locale: locale === "en" ? "en" : "tr",
          id: filtersId, label: t("Filtre", "Filter"), open: filtersOpen, leadingToggle: () => setFiltersOpen(value => !value),
          reset: { label: t("Sıfırla", "Reset"), enabled: filtersAltered, run: resetFilters },
          content: <div className="inventory-report-docked-filters">
            {asOfReport ? <label>{asOfLabel}<DateInput aria-label={asOfLabel} required value={asOf} locale={locale} onChange={setAsOf} /></label> :
              <><label>{startLabel}<DateInput aria-label={t("Başlangıç tarihi", "From date")} required value={from} locale={locale} onChange={setFrom} /></label>
              <label>{endLabel}<DateInput aria-label={t("Bitiş tarihi", "To date")} required value={to} locale={locale} onChange={setTo} /></label></>}
            <WorkspaceFilterSelect id={filtersId + "-warehouse"} label={t("Depo", "Warehouse")} value={warehouse}
              choices={warehouses.map(row => ({ value: row.id, label: row.code + " · " + row.name }))} placeholder={t("Tüm depolar", "All warehouses")} onChange={setWarehouse} />
            <WorkspaceFilterSelect id={filtersId + "-category"} label={t("Kategori", "Category")} value={category}
              choices={categories.map(row => ({ value: row.name, label: row.name }))} placeholder={t("Tüm kategoriler", "All categories")} onChange={setCategory} />
            {kind === "balance" && <label className="inventory-report-docked-check"><input type="checkbox" checked={hideZero} onChange={event => setHideZero(event.target.checked)} /> {t("Sıfır bakiyeleri gizle", "Hide zero balances")}</label>}
          </div>,
        }}>
        <section className="tenant-page-data-grid" aria-label={title}>
          {loading && <span className="page-shell-sr-title" role="status">{t("Rapor yükleniyor…", "Loading report…")}</span>}
          <div className="list-workspace-data-surface" aria-busy={loading}>
            <div className="customer-table-wrap tenant-page-data-grid-wrap" inert={loading || undefined}>
              <AdvancedDataGrid key={resetRevision} gridId={"inventory-report-" + kind} settingsOwner={sessionPreferenceOwner(token)}
                className="customer-table tenant-page-grid-table" aria-label={t("Rapor kayıtları", "Report records")}
                initialColumnWidths={kind === "balance" ? [106, 212, 158, 91, 66, 117, 126] : [152, 110, 110, 110, 110, 125]}
                enableRowSelection={false} fillColumns workspaceSettings hideSearch hideFilters hidePivot hideExport hideExportCommand
                clientWorkspaceFooter={{ loading,
                  refresh: { id: "refresh", kind: "normal", label: t("Yenile", "Refresh"), run: refresh, disabled: !requiredDatesPresent },
                }}>
                {renderTable(true)}
              </AdvancedDataGrid>
            </div>
            {loading && <div className="list-workspace-grid-blocker" data-initial="true" aria-hidden="true"><span className="list-workspace-grid-spinner" /></div>}
          </div>
        </section>
      </NativeListWorkspace>
    </main>;
  }

  return <main className="list-v2 inventory-reports-page">
    <PageCommandsSlot commands={{ refresh: { run: refresh }, export: { run: exportExcel } }} />
    <ListPageHeader title={title} description={description} count={data.total} countLabel={t("satır", "rows")} />
    <div className="inventory-report-filters">
      {kind === "location" ? <label>{t("Tarih itibarıyla", "As of")}<DateInput aria-label={t("Tarih itibarıyla", "As of date")} value={asOf} locale={locale} onChange={setAsOf} /></label> : <><label>{t("Başlangıç", "From")}<DateInput aria-label={t("Başlangıç tarihi", "From date")} value={from} locale={locale} onChange={setFrom} /></label><label>{t("Bitiş", "To")}<DateInput aria-label={t("Bitiş tarihi", "To date")} value={to} locale={locale} onChange={setTo} /></label></>}
      {kind === "location" ? <label>{t("Depo", "Warehouse")}<select aria-label={t("Depo", "Warehouse")} value={warehouse} onChange={e => setWarehouse(e.target.value)}><option value="">{t("Tüm depolar", "All warehouses")}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></label> :
        <><label>{t("Çıkış deposu", "Source warehouse")}<select aria-label={t("Çıkış deposu", "Source warehouse")} value={source} onChange={e => setSource(e.target.value)}><option value="">{t("Tümü", "All")}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></label>
        <label>{t("Varış deposu", "Target warehouse")}<select aria-label={t("Varış deposu", "Target warehouse")} value={target} onChange={e => setTarget(e.target.value)}><option value="">{t("Tümü", "All")}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></label>
        <label>{t("Ara", "Search")}<input aria-label={t("Ara", "Search")} value={search} onChange={e => setSearch(e.target.value)} /></label></>}
      <FilterResetButton label={t("Sıfırla", "Reset")} enabled={filtersAltered} run={resetFilters} />
    </div>
    {(error || exportError) && <div role="alert" className="alert inline-alert">{error || exportError}</div>}
    <AdvancedDataGrid key={resetRevision} gridId={"inventory-report-" + kind} hideExport enableRowSelection={false}><table className="customer-table">{renderTable(false)}</table></AdvancedDataGrid>
    {kind === "location" && <section className="inventory-report-totals"><strong>{t("Toplamlar", "Totals")}</strong><span>{t("Değer", "Value")}: {money(data.totalValue ?? 0)}</span></section>}
  </main>;
}
