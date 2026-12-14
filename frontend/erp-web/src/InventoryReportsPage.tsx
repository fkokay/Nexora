import { useCallback, useEffect, useState } from "react";
import { CircleDollarSign } from "lucide-react";
import { FilterResetButton } from "./list-page/FilterResetButton";
import { api } from "./erpApi";
import { localDateString } from "./dateUtils";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import "./list-page/list-page-v2.css";
import "./list-page/action-bar-list-pages.css";
import "./inventory-reports.css";

type Kind = "balance" | "movement" | "location" | "transfer";
type Row = Record<string, string | number>;
type Result = { rows: Row[]; total: number; totalQuantity?: number; totalValue?: number };
type Warehouse = { id: string; code: string; name: string; isActive?: boolean };
type Category = { id: string; name: string; isActive?: boolean };
const today = localDateString();
const yearStart = today.slice(0, 4) + "-01-01";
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
const money = (value: number) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

export function InventoryReportsPage({ token, kind, locale = "tr" }: { token: string; kind: Kind; locale?: "tr" | "en" }) {
  const [from, setFrom] = useState(yearStart), [to, setTo] = useState(today), [asOf, setAsOf] = useState(today);
  const [resetRevision, setResetRevision] = useState(0);
  const [warehouse, setWarehouse] = useState(""), [source, setSource] = useState(""), [target, setTarget] = useState("");
  const [category, setCategory] = useState(""), [search, setSearch] = useState(""), [hideZero, setHideZero] = useState(true);
  const [data, setData] = useState<Result>({ rows: [], total: 0 }), [error, setError] = useState(""), [reload, setReload] = useState(0);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]), [categories, setCategories] = useState<Category[]>([]);
  useEffect(() => {
    let alive = true;
    void Promise.all([
      api<Warehouse[]>("/api/warehouses/", token).catch(() => []),
      api<Category[]>("/api/stock/categories/", token).catch(() => []),
    ]).then(([warehouseRows, categoryRows]) => {
      if (alive) { setWarehouses(warehouseRows.filter(row => row.isActive !== false)); setCategories(categoryRows.filter(row => row.isActive !== false)); }
    });
    return () => { alive = false; };
  }, [token]);
  const load = useCallback(async (signal: AbortSignal) => {
    const params = new URLSearchParams();
    if (kind === "balance" || kind === "location") params.set("asOfDate", asOf);
    else { params.set("fromDate", from); params.set("toDate", to); }
    if (warehouse) params.set("warehouseId", warehouse);
    if (source) params.set("sourceWarehouseId", source);
    if (target) params.set("targetWarehouseId", target);
    if (category) params.set("category", category);
    if (search) params.set("q", search);
    if (kind === "balance") params.set("hideZero", String(hideZero));
    const base = kind === "balance" ? "/api/stock/reports/balances" : kind === "movement" ? "/api/stock/reports/movements" : kind === "location" ? "/api/warehouses/reports/locations" : "/api/warehouses/reports/transfers";
    try {
      const result = await api<Result>(base + "?" + params, token, { signal });
      if (!signal.aborted) { setData(result); setError(""); }
    } catch (e) {
      if (!signal.aborted) setError((e as Error).message);
    }
  }, [token, kind, asOf, from, to, warehouse, source, target, category, search, hideZero, reload]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  const exportExcel = async () => {
    const XLSX = await import("xlsx");
    const labels = columns[kind], workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([labels.map(x => x[1]), ...data.rows.map(row => labels.map(([key]) => row[key] ?? ""))]), "Rapor");
    XLSX.writeFileXLSX(workbook, kind + "-raporu.xlsx");
  };
  const english = locale === "en";
  const filtersChanged = (kind === "balance" || kind === "location" ? asOf !== today : from !== yearStart || to !== today)
    || !!(warehouse || source || target || category || search) || (kind === "balance" && !hideZero);
  const resetFilters = () => {
    setFrom(yearStart); setTo(today); setAsOf(today);
    setWarehouse(""); setSource(""); setTarget(""); setCategory(""); setSearch(""); setHideZero(true);
    setResetRevision((value) => value + 1);
  };
  return <main className="list-v2 inventory-reports-page">
    <PageCommandsSlot commands={{ refresh: { run: () => setReload(x => x + 1) }, export: { run: () => void exportExcel() } }} />
    <ListPageHeader title={titles[kind][english ? 1 : 0]} description={english ? "Review tenant stock and warehouse activity." : "Stok ve depo hareketlerini seçilen ölçütlere göre inceleyin."} count={data.total} countLabel={english ? "rows" : "satır"} />
    {kind === "balance" && <ListSummaryCards cards={[{
      id: "stock-value",
      label: english ? "Total stock value" : "Toplam stok değeri",
      value: data.totalValue == null ? "—" : money(data.totalValue),
      hint: english ? "Entire last report result" : "Son rapor sonucunun tamamı",
      icon: CircleDollarSign,
    }]} />}
    <div className={`inventory-report-filters${kind === "balance" ? " nx-filter-panel" : ""}`} role={kind === "balance" ? "group" : undefined} aria-label={kind === "balance" ? (english ? "Stock balance filters" : "Stok bakiyesi süzgeçleri") : undefined}>
      {kind === "balance" || kind === "location" ? <label>{english ? "As of" : "Tarih itibarıyla"}<input aria-label={english ? "As of date" : "Tarih itibarıyla"} type="date" value={asOf} onChange={e => setAsOf(e.target.value)} /></label> : <><label>{english ? "From" : "Başlangıç"}<input aria-label={english ? "From date" : "Başlangıç tarihi"} type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>{english ? "To" : "Bitiş"}<input aria-label={english ? "To date" : "Bitiş tarihi"} type="date" value={to} onChange={e => setTo(e.target.value)} /></label></>}
      {kind !== "transfer" && <label>{english ? "Warehouse" : "Depo"}<select aria-label={english ? "Warehouse" : "Depo"} value={warehouse} onChange={e => setWarehouse(e.target.value)}><option value="">{english ? "All warehouses" : "Tüm depolar"}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></label>}
      {kind === "transfer" && <><label>{english ? "Source warehouse" : "Çıkış deposu"}<select aria-label={english ? "Source warehouse" : "Çıkış deposu"} value={source} onChange={e => setSource(e.target.value)}><option value="">{english ? "All" : "Tümü"}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></label><label>{english ? "Target warehouse" : "Varış deposu"}<select aria-label={english ? "Target warehouse" : "Varış deposu"} value={target} onChange={e => setTarget(e.target.value)}><option value="">{english ? "All" : "Tümü"}</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}</select></label><label>{english ? "Search" : "Ara"}<input aria-label={english ? "Search" : "Ara"} value={search} onChange={e => setSearch(e.target.value)} /></label></>}
      {(kind === "balance" || kind === "movement") && <><label>{english ? "Category" : "Kategori"}<select aria-label={english ? "Category" : "Kategori"} value={category} onChange={e => setCategory(e.target.value)}><option value="">{english ? "All categories" : "Tüm kategoriler"}</option>{categories.map(row => <option key={row.id} value={row.name}>{row.name}</option>)}</select></label>{kind === "movement" && <label>{english ? "Search stock" : "Stok ara"}<input aria-label={english ? "Search stock" : "Stok ara"} value={search} onChange={e => setSearch(e.target.value)} /></label>}</>}
      {kind === "balance" && <label className="inventory-report-check"><input aria-label={english ? "Hide zero" : "Sıfır bakiyeleri gizle"} type="checkbox" checked={hideZero} onChange={e => setHideZero(e.target.checked)} />{english ? "Hide zero" : "Sıfır bakiyeleri gizle"}</label>}
      <FilterResetButton label={english ? "Reset" : "Sıfırla"} enabled={filtersChanged} run={resetFilters} />
    </div>
    {error && <div role="alert" className="alert inline-alert">{error}</div>}
    <AdvancedDataGrid key={resetRevision} gridId={"inventory-report-" + kind} hideExport enableRowSelection={false}><table className="customer-table"><thead><tr>{columns[kind].map(([key, label]) => <th key={key}>{english ? englishLabels[label] ?? label : label}</th>)}</tr></thead><tbody>{data.rows.map((row, i) => <tr key={String(row.id ?? `${row.stockItemId ?? row.stockCode}-${row.warehouseId ?? row.locationCode ?? i}`)}>{columns[kind].map(([key]) => <td key={key}>{typeof row[key] === "number" ? money(row[key] as number) : row[key]}</td>)}</tr>)}</tbody></table></AdvancedDataGrid>
    {kind === "location" && <section className="inventory-report-totals"><strong>{english ? "Totals" : "Toplamlar"}</strong><span>{english ? "Value" : "Değer"}: {money(data.totalValue ?? 0)}</span></section>}
  </main>;
}
