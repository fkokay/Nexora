import { initialOptionalListFiltersOpen } from "./list-page/listWorkspaceGeometry";
import { countActiveFilters } from "./list-page/FilterCountBadge";
import { DateInput } from "./custom-page/DateInput";
import { useEffect, useId, useState } from "react";
import { sessionPreferenceOwner } from "./authApi";
import { api } from "./erpApi";
import { localDateString } from "./dateUtils";
import AdvancedDataGrid from "./AdvancedDataGrid";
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
  transfer: [["stockCode", "Stok kodu"], ["stockName", "Stok adı"], ["quantity", "Miktar"], ["unitCode", "Birim"],
    ["enteredQuantity", "Girilen miktar"], ["enteredUnitCode", "Girilen birim"],
    ["code", "Transfer no"], ["transferDate", "Tarih"], ["sourceWarehouseName", "Çıkış deposu"], ["targetWarehouseName", "Varış deposu"]],
};
const titles: Record<Kind, [string, string]> = {
  balance: ["Depo Bazlı Stok Bakiyesi", "Warehouse Stock Balances"], movement: ["Stok Hareket Özeti", "Stock Movement Summary"],
  location: ["Raf ve Konum Bazında Stok", "Stock by Shelf and Location"], transfer: ["Depolar Arası Transfer Raporu", "Inter-warehouse Transfer Report"],
};
const englishLabels: Record<string, string> = {
  "Stok kodu": "Stock code", "Stok adı": "Stock name", Depo: "Warehouse", Miktar: "Quantity", Birim: "Unit",
  "Birim maliyet": "Unit cost", Değer: "Value", Stok: "Stock", Açılış: "Opening", Giriş: "In", Çıkış: "Out",
  Kapanış: "Closing", "Raf / konum": "Shelf / location", "Transfer no": "Transfer no", Tarih: "Date",
  "Girilen miktar": "Entered quantity", "Girilen birim": "Entered unit",
  "Çıkış deposu": "Source warehouse", "Varış deposu": "Target warehouse",
};
const stockName = (row: Row) => typeof row.stockName === "string" ? row.stockName.trim() : "";
// Preserve existing Excel columns and their positions, especially raw code and numeric values.
const movementExportName: [string, string] = ["stockName", "Stok adı"];
const numberFields = new Set(["quantity", "enteredQuantity", "unitCost", "value", "opening", "inQuantity", "outQuantity", "closing"]);
const money = (value: number) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

export function InventoryReportsPage({ token, kind, locale = "tr" }: { token: string; kind: Kind; locale?: "tr" | "en" }) {
  const today = localDateString();
  const yearStart = today.slice(0, 4) + "-01-01";
  const [from, setFrom] = useState(yearStart), [to, setTo] = useState(today), [asOf, setAsOf] = useState(today);
  const [warehouse, setWarehouse] = useState(""), [source, setSource] = useState(""), [target, setTarget] = useState("");
  const [category, setCategory] = useState(""), [search, setSearch] = useState(""), [hideZero, setHideZero] = useState(true);
  const [response, setResponse] = useState<{ key: string; token: string; data: Result; error?: string } | null>(null);
  const [reload, setReload] = useState(0), [filtersOpen, setFiltersOpen] = useState(initialOptionalListFiltersOpen), [exportError, setExportError] = useState("");
  const [lookups, setLookups] = useState<{ token: string; warehouses: Warehouse[]; categories: Category[] }>();
  const filtersId = useId();
  const [resetRevision, setResetRevision] = useState(0);
  const asOfReport = kind === "balance" || kind === "location";
  const requiredDatesPresent = asOfReport ? Boolean(asOf) : Boolean(from && to);
  const english = locale === "en";
  const t = (tr: string, en: string) => english ? en : tr;
  const title = titles[kind][english ? 1 : 0];
  const description = kind === "transfer"
    ? t("Tamamlanan transferleri stok satırı, miktar ve depo bazında inceleyin.", "Review posted transfers by stock line, quantity and warehouse.")
    : t("Stok ve depo hareketlerini seçilen ölçütlere göre inceleyin.", "Review tenant stock and warehouse activity.");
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
      const exportColumns = kind === "movement" ? [...labels, movementExportName] : labels;
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
        exportColumns.map(([, label]) => label),
        ...rows.map(row => exportColumns.map(([key]) => kind === "movement" && key === "stockName" ? stockName(row) : row[key] ?? "")),
      ]), "Rapor");
      XLSX.writeFileXLSX(workbook, kind + "-raporu.xlsx");
    } catch (cause) { setExportError((cause as Error).message); }
  };
  const heading = (label: string) => english ? englishLabels[label] ?? label : label;
  const renderTable = () => [
    <thead key="head"><tr>{labels.map(([key, label]) => <th key={key} className={numberFields.has(key) ? "nx-num" : undefined}>{heading(label)}</th>)}</tr></thead>,
    <tbody key="body">{rows.map((row, i) => <tr key={String(row.lineId ?? row.id ?? ((row.stockItemId ?? row.stockCode) + "-" + (kind === "location" ? [row.warehouseId, row.locationCode ?? i].join("-") : row.warehouseId ?? i)))}>{labels.map(([key]) => {
      const value = row[key];
      if (kind === "movement" && key === "stockCode") {
        const name = stockName(row);
        return <td key={key} data-grid-sort-value={value} className="inventory-report-stock-identity">
          <span className="inventory-report-stock-code">{value}</span>
          {name && <span className="inventory-report-stock-name">{name}</span>}
        </td>;
      }
      if (kind === "transfer" && (key === "quantity" || key === "enteredQuantity") && typeof value === "number")
        return <td key={key} className="nx-num" data-grid-sort-value={value}>{value.toLocaleString(english ? "en-US" : "tr-TR", { maximumFractionDigits: 6 })}</td>;
      return <td key={key} className={typeof value === "number" ? "nx-num" : undefined} data-grid-sort-value={typeof value === "number" ? value : undefined}>{cellText(value)}</td>;
    })}</tr>)}</tbody>
  ];

  const dateAltered = asOfReport ? asOf !== today : from !== yearStart || to !== today;
  const filtersAltered = dateAltered || Boolean(warehouse || source || target || category || search) || (kind === "balance" && !hideZero);
  const resetFilters = () => {
    setAsOf(today); setFrom(yearStart); setTo(today);
    setWarehouse(""); setSource(""); setTarget(""); setCategory(""); setSearch(""); setHideZero(true);
    setExportError("");
    setResetRevision((revision) => revision + 1);
  };

  const startLabel = t("Başlangıç", "From"), endLabel = t("Bitiş", "To"), asOfLabel = t("Tarih itibarıyla", "As of");
  const stockValue = data.totalValue == null ? null : term ? rows.reduce((sum, row) => sum + Number(row.value ?? 0), 0) : data.totalValue;
  const warehouseChoices = warehouses.map(row => ({ value: row.id, label: row.code + " · " + row.name }));
  const searchLabel = kind === "transfer" ? t("Stok veya transfer ara", "Search stock or transfers") : t("Stok ara", "Search stock");
  const widths = { balance: [106, 212, 158, 91, 66, 117, 126], movement: [152, 110, 110, 110, 110, 125],
    location: [106, 212, 158, 120, 91, 66, 117, 126], transfer: [120, 200, 100, 78, 114, 102, 146, 110, 165, 165] }[kind];
  const notice = error || exportError || (!requiredDatesPresent ? t("Rapor için tarih alanlarını doldurun.", "Enter the dates for the report.") : "");
  return <main className="inventory-reports-page inventory-reports-page--workspace">
    <PageCommandsSlot commands={{ export: { run: exportExcel, disabledReason: !current || !!error ? t("Excel hazır değil", "Excel is not ready") : undefined } }} />
    <NativeListWorkspace compactToolbarFirst title={title} description={description}
      search={kind !== "location" && <NativeListSearch label={searchLabel} placeholder={kind === "balance" ? t("Rapor satırlarında ara", "Search report rows") : kind === "transfer" ? t("Stok kodu, stok adı, transfer no veya depo", "Stock code, stock name, transfer number or warehouse") : t("Stok kodu veya adıyla ara", "Search by stock code or name")} value={search} onChange={setSearch} />}
      notices={notice && <div role="alert" className="alert inline-alert">{notice}</div>}
      footer={(kind === "balance" || kind === "location") && stockValue != null && <dl className="list-workspace-report-totals" aria-live="polite">
        <div><dt>{t("Toplam stok değeri", "Total stock value")}</dt><dd>{numericText(stockValue)}</dd></div>
      </dl>}
      filters={{ count: countActiveFilters(dateAltered, Boolean(warehouse), Boolean(source), Boolean(target), Boolean(category), kind === "balance" && !hideZero), locale: locale === "en" ? "en" : "tr",
        id: filtersId, label: t("Filtre", "Filter"), open: filtersOpen, leadingToggle: () => setFiltersOpen(value => !value),
        reset: { label: t("Sıfırla", "Reset"), enabled: filtersAltered, run: resetFilters },
        content: <div className="inventory-report-docked-filters">
          {asOfReport ? <label>{asOfLabel}<DateInput aria-label={asOfLabel} required value={asOf} locale={locale} onChange={setAsOf} /></label> :
            <><label>{startLabel}<DateInput aria-label={t("Başlangıç tarihi", "From date")} required value={from} locale={locale} onChange={setFrom} /></label>
            <label>{endLabel}<DateInput aria-label={t("Bitiş tarihi", "To date")} required value={to} locale={locale} onChange={setTo} /></label></>}
          {kind === "transfer" ? <>
            <WorkspaceFilterSelect id={filtersId + "-source"} label={t("Çıkış deposu", "Source warehouse")} value={source}
              choices={warehouseChoices} placeholder={t("Tüm depolar", "All warehouses")} onChange={setSource} />
            <WorkspaceFilterSelect id={filtersId + "-target"} label={t("Varış deposu", "Target warehouse")} value={target}
              choices={warehouseChoices} placeholder={t("Tüm depolar", "All warehouses")} onChange={setTarget} />
          </> : <WorkspaceFilterSelect id={filtersId + "-warehouse"} label={t("Depo", "Warehouse")} value={warehouse}
            choices={warehouseChoices} placeholder={t("Tüm depolar", "All warehouses")} onChange={setWarehouse} />}
          {(kind === "balance" || kind === "movement") && <WorkspaceFilterSelect id={filtersId + "-category"} label={t("Kategori", "Category")} value={category}
            choices={categories.map(row => ({ value: row.name, label: row.name }))} placeholder={t("Tüm kategoriler", "All categories")} onChange={setCategory} />}
          {kind === "balance" && <label className="inventory-report-docked-check"><input type="checkbox" checked={hideZero} onChange={event => setHideZero(event.target.checked)} /> {t("Sıfır bakiyeleri gizle", "Hide zero balances")}</label>}
        </div>,
      }}>
      <section className="tenant-page-data-grid" aria-label={title}>
        {loading && <span className="page-shell-sr-title" role="status">{t("Rapor yükleniyor…", "Loading report…")}</span>}
        <div className="list-workspace-data-surface" aria-busy={loading}>
          <div className="customer-table-wrap tenant-page-data-grid-wrap" inert={loading || undefined}>
            <AdvancedDataGrid key={resetRevision} gridId={"inventory-report-" + kind} settingsOwner={sessionPreferenceOwner(token)}
              className="customer-table tenant-page-grid-table" aria-label={t("Rapor kayıtları", "Report records")}
              initialColumnWidths={widths} responsiveIdentityColumn={kind === "transfer" ? 0 : undefined}
              enableRowSelection={false} fillColumns workspaceSettings hideSearch hideFilters hidePivot hideExport hideExportCommand
              clientWorkspaceFooter={{ loading,
                refresh: { id: "refresh", kind: "normal", label: t("Yenile", "Refresh"), run: refresh, disabled: !requiredDatesPresent },
              }}>
              {renderTable()}
            </AdvancedDataGrid>
          </div>
          {loading && <div className="list-workspace-grid-blocker" data-initial="true" aria-hidden="true"><span className="list-workspace-grid-spinner" /></div>}
        </div>
      </section>
    </NativeListWorkspace>
  </main>;
}
