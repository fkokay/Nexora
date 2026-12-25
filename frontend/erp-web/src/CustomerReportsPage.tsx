import { initialOptionalListFiltersOpen } from "./list-page/listWorkspaceGeometry";
import { countActiveFilters } from "./list-page/FilterCountBadge";
import { DateInput } from "./custom-page/DateInput";
import { useEffect, useId, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { api } from "./erpApi";
import { sessionPreferenceOwner } from "./authApi";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { ReportGridSummary } from "./list-page/ReportGridSummary";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { WorkspaceFilterSelect } from "./custom-page/WorkspaceFilterSelect";
import { PagedTableFooter } from "./custom-page/PagedTableFooter";
import { PageDialog } from "./custom-page/PageDialog";
import { recordIdOf, setPageParams, usePageParams } from "./pageNavigation";
import "./custom-page/data-table-grid.css";
import "./customer-reports/customer-reports-list-v2.css";

type BalanceRow = { customerId: string; code: string; name: string; type: string; currencyCode: string; debit: number; credit: number; balance: number; balanceDirection: string };
type AgingRow = { customerId: string; code: string; name: string; currencyCode: string; notDue: number; days1To30: number; days31To60: number; days61To90: number; over90: number; total: number };
type Invoice = { id: string; customerId: string; code: string; invoiceDate: string; dueDate: string; currencyCode: string; remaining: number };
type CurrencyOption = { code: string; label: string };
type Result<T> = { rows: T[]; total: number; page: number; pageSize: number; totals: Record<string, Record<string, number>>; invoices?: Invoice[] };
const localToday = new Date();
const today = `${localToday.getFullYear()}-${String(localToday.getMonth() + 1).padStart(2, "0")}-${String(localToday.getDate()).padStart(2, "0")}`;
const money = (n: number, currency = "") => `${new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}${currency ? ` ${currency}` : ""}`;
// Başlık hücreleri dizi olarak verilir: AdvancedDataGrid fragment içindeki <th> öğelerini sütun saymaz.
const agingColumns = ["Cari", "Vadesi gelmemiş", "1–30", "31–60", "61–90", "90+", "Toplam"];
const agingBuckets = [
  ["notDue", agingColumns[1]], ["days1To30", agingColumns[2]], ["days31To60", agingColumns[3]],
  ["days61To90", agingColumns[4]], ["over90", agingColumns[5]], ["total", agingColumns[6]],
] as const;
const balanceColumnWidths = [126, 336];
const balanceGridId = "customer-report-balances-v2";
const balanceColumns = ["Cari kodu", "Cari", "Tür", "Döviz", "Borç", "Alacak", "Bakiye (B/A)"];
// Saved grid layout fields are positional. Move the old six columns one slot
// over; the new code starts visible and does not inherit a former column's width.
function migrateBalanceLayout(owner: string) {
  const storageKey = (gridId: string) => `nexora.grid.user.v1:${JSON.stringify([owner, gridId])}`;
  try {
    const current = storageKey(balanceGridId);
    if (localStorage.getItem(current) !== null) return;
    const previous = localStorage.getItem(storageKey("customer-report-balances"));
    if (!previous) return;
    const settings = JSON.parse(previous);
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return;
    const valid = (index: unknown): index is number => typeof index === "number" && Number.isInteger(index) && index >= 0 && index < 6;
    const indices = (value: unknown) => Array.isArray(value) ? value.filter(valid).map((index) => index + 1) : [];
    const record = (value: unknown) => Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {})
      .filter(([key]) => /^[0-5]$/.test(key)).map(([key, setting]) => [Number(key) + 1, setting]));
    localStorage.setItem(current, JSON.stringify({
      ...settings, order: [0, ...indices(settings.order)], hidden: indices(settings.hidden),
      widths: record(settings.widths), pinned: record(settings.pinned),
    }));
  } catch { /* Private browsing, inaccessible storage or a corrupt layout should not prevent reading the report. */ }
}
const typeLabel = (type: string) => ({ Customer: "Müşteri", Supplier: "Tedarikçi", Both: "Her ikisi", Dealer: "Bayi", Employee: "Personel" }[type] ?? type);
const directionChoices = [{ value: "receivables", label: "Alacaklar" }, { value: "payables", label: "Borçlar" }];
const typeChoices = [{ value: "all", label: "Tümü" }, { value: "customer", label: "Müşteri" }, { value: "supplier", label: "Tedarikçi" }, { value: "both", label: "Her ikisi" }];
const hideZeroChoices = [{ value: "true", label: "Evet" }, { value: "false", label: "Hayır" }];
const blank: Result<BalanceRow | AgingRow> = { rows: [], total: 0, page: 1, pageSize: 50, totals: {} };

export function CustomerReportsPage({ token, tenantId, report }: { token: string; tenantId?: string; report: "balances" | "aging" }) {
  const aging = report === "aging";
  const reportPage = aging ? "customer-aging-report" : "customer-balance-report";
  const route = usePageParams(reportPage);
  const customerId = route.customerTenant && route.customerTenant !== tenantId ? null : recordIdOf(route.customerId);
  const customerScope = customerId ?? "";
  const [asOf, setAsOf] = useState(today), [currencyFilter, setCurrencyFilter] = useState({ session: token, value: "" }), [type, setType] = useState("all"),
    [directionFilter, setDirectionFilter] = useState<{ customerScope: string; value: string } | null>(null), [hideZero, setHideZero] = useState(true), [search, setSearch] = useState(""),
    [queryState, setQueryState] = useState({ page: 1, pageSize: 50, customerScope }), [reload, setReload] = useState(0),
    [response, setResponse] = useState<{ key: string; session: string; data: Result<BalanceRow | AgingRow> | null; error?: string } | null>(null),
    [exporting, setExporting] = useState(false), [exportError, setExportError] = useState(""), [filtersOpen, setFiltersOpen] = useState(initialOptionalListFiltersOpen),
    [selected, setSelected] = useState<(AgingRow & { opener: HTMLElement; requestKey: string; session: string }) | null>(null),
    [settingsHost, setSettingsHost] = useState<HTMLDivElement | null>(null);
  const [currencies, setCurrencies] = useState<{ session: string; options: CurrencyOption[]; failed?: boolean } | null>(null);
  const filtersId = useId();
  const direction = directionFilter?.customerScope === customerScope ? directionFilter.value : customerId && route.direction === "payables" ? "payables" : "receivables";
  const setDirection = (value: string) => setDirectionFilter({ customerScope, value });
  const settingsOwner = sessionPreferenceOwner(token);
  const [balanceLayoutOwner, setBalanceLayoutOwner] = useState<string | null>(null);
  useEffect(() => {
    if (aging || settingsOwner === null) return;
    migrateBalanceLayout(settingsOwner);
    setBalanceLayoutOwner(settingsOwner);
  }, [aging, settingsOwner]);
  const currency = currencyFilter.session === token ? currencyFilter.value : "";
  const setCurrency = (value: string) => setCurrencyFilter({ session: token, value });
  const currencyOptions = currencies?.session === token ? currencies : null;
  const resetPage = () => setQueryState((current) => ({ ...current, page: 1, customerScope }));
  const page = queryState.customerScope === customerScope ? queryState.page : 1;
  const filterParams = new URLSearchParams({ asOfDate: asOf });
  if (customerId) filterParams.set("customerId", customerId);
  if (currency.trim()) filterParams.set("currencyCode", currency.trim());
  if (aging) { filterParams.set("direction", direction); if (search.trim()) filterParams.set("q", search.trim()); }
  else { filterParams.set("type", type); filterParams.set("hideZero", String(hideZero)); }
  const listParams = new URLSearchParams(filterParams);
  listParams.set("page", String(page)); listParams.set("pageSize", String(queryState.pageSize));
  const endpoint = "/api/customers/reports/" + report + "?" + listParams;
  const requestKey = endpoint + "#" + reload;
  const current = asOf && response?.key === requestKey && response.session === token ? response : null;
  const loading = Boolean(asOf) && !current;
  const data = current?.data ?? blank;
  const error = current?.error;
  useEffect(() => {
    if (aging) return;
    const abort = new AbortController();
    void api<CurrencyOption[]>("/api/customers/currency-options", token, { signal: abort.signal }).then((options) => {
      if (!abort.signal.aborted) setCurrencies({ session: token, options: Array.isArray(options) ? options : [] });
    }, () => {
      if (!abort.signal.aborted) setCurrencies({ session: token, options: [], failed: true });
    });
    return () => abort.abort();
  }, [aging, reload, token]);
  useEffect(() => {
    if (!asOf) return;
    const abort = new AbortController();
    void api<Result<BalanceRow | AgingRow>>(endpoint, token, { signal: abort.signal }).then((result) => {
      if (!abort.signal.aborted) setResponse({ key: requestKey, session: token, data: result });
    }, (cause: unknown) => {
      if (!abort.signal.aborted) setResponse({ key: requestKey, session: token, data: null, error: (cause as Error).message });
    });
    return () => abort.abort();
  }, [asOf, endpoint, requestKey, token]);
  const titles = aging ? { title: "Vade Yaşlandırma", desc: "Açık satış alacaklarını veya tedarikçi borçlarını vade aralıklarına göre görüntüleyin." }
    : { title: "Cari Bakiye Listesi", desc: "Cari hesap bakiyelerini seçilen tarih ve döviz itibarıyla inceleyin." };
  async function exportExcel() {
    if (!asOf || exporting) return;
    setExporting(true); setExportError("");
    try {
      const params = new URLSearchParams(filterParams); params.set("pageSize", "200");
      const all: (BalanceRow | AgingRow)[] = [];
      let total = 0;
      for (let page = 1; page <= Math.max(1, Math.ceil(total / 200)); page++) {
        params.set("page", String(page));
        const result = await api<Result<BalanceRow | AgingRow>>(`/api/customers/reports/${report}?${params}`, token);
        all.push(...result.rows); total = result.total;
      }
      const XLSX = await import("xlsx");
      const body = aging
        ? all.map((r) => { const x = r as AgingRow; return [x.code, x.name, x.currencyCode, x.notDue, x.days1To30, x.days31To60, x.days61To90, x.over90, x.total]; })
        : all.map((r) => { const x = r as BalanceRow; return [x.code, x.name, typeLabel(x.type), x.currencyCode, x.debit, x.credit, `${x.balance} ${x.balanceDirection}`]; });
      const headings = aging ? ["Cari kodu", "Cari", "Döviz", "Vadesi gelmemiş", "1–30", "31–60", "61–90", "90+", "Toplam"] : ["Cari kodu", "Cari", "Tür", "Döviz", "Borç", "Alacak", "Bakiye (B/A)"];
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headings, ...body]), "Cari Raporu");
      XLSX.writeFileXLSX(workbook, `${aging ? "vade-yaslandirma" : "cari-bakiye-listesi"}.xlsx`);
    } catch (cause) { setExportError((cause as Error).message); }
    finally { setExporting(false); }
  }
  const refresh = () => setReload((n) => n + 1);
  const activeDetail = selected?.requestKey === requestKey && selected.session === token && !loading && !error ? selected : null;
  const visibleInvoices = activeDetail ? (data.invoices ?? []).filter((invoice) =>
    invoice.customerId === activeDetail.customerId && invoice.currencyCode === activeDetail.currencyCode) : [];
  const clearScopedCustomer = () => { setPageParams(reportPage, {}); setDirectionFilter(null); resetPage(); };
  const reset = () => { setAsOf(today); setType("all"); setCurrency(""); setDirectionFilter(null); setHideZero(true); setSearch(""); clearScopedCustomer(); };
  const sortColumns = aging ? [...agingColumns, ""] : balanceColumns;
  const totals = Object.entries(data.totals);
  const agingSummary = aging && <ReportGridSummary label="Döviz bazında toplamlar" groups={totals.map(([currencyCode, values]) => ({
    key: currencyCode,
    title: "Toplam · " + currencyCode,
    entries: agingBuckets.map(([bucket, label]) => [label, money(values[bucket] ?? 0, currencyCode), bucket === "total" ? "primary" : undefined] as const),
  }))} />;
  const balanceSummary = !aging && <ReportGridSummary label="Bakiye toplamları" groups={[{
    key: "balance",
    entries: ([["debit", "Toplam borç bakiye"], ["credit", "Toplam alacak bakiye"], ["net", "Net (B/A)"]] as const).map(([key, label]) => {
      const values = Object.entries(data.totals[key] ?? {});
      return [label, values.length > 0 ? values.map(([c, n]) => key === "net" ? money(Math.abs(n), c) + (n < 0 ? " A" : " B") : money(n, c)).join(" · ") : null, key === "net" ? "primary" : undefined] as const;
    }),
  }]} />;
  const select = (setter: (value: string) => void) => (value: string) => { setter(value); resetPage(); };
  return <main className={"customer-reports-page customer-reports-page--" + report}>
    <PageCommandsSlot commands={{ export: { run: exportExcel, disabledReason: !asOf || exporting ? "Excel hazır değil" : undefined } }} />
    <NativeListWorkspace compactToolbarFirst title={titles.title} description={titles.desc}
      search={aging ? <NativeListSearch label="Cari ara" placeholder="Kod veya unvan" value={search} onChange={select(setSearch)} /> : undefined}
      notices={<>{(error || exportError || !asOf) && <div role="alert" className="alert inline-alert">{error || exportError || "Rapor için tarih alanını doldurun."}</div>}{exporting && <span role="status">Excel hazırlanıyor…</span>}
        {customerId && <div className="customer-report-scope"><span>Cari: {route.customerLabel || customerId}</span>
          <button type="button" className="secondary" onClick={clearScopedCustomer}>Cari filtresini kaldır</button></div>}</>}
      filters={{ count: countActiveFilters(asOf !== today, Boolean(currency), !!customerId, aging ? direction !== "receivables" : type !== "all", !aging && !hideZero), id: filtersId, label: "Filtre", open: filtersOpen, leadingToggle: () => setFiltersOpen((value) => !value),
        reset: { label: "Sıfırla", enabled: asOf !== today || Boolean(currency || search || customerId) || type !== "all" || direction !== "receivables" || !hideZero, run: reset },
        content: <div className="customer-report-docked-filters">
          <label>Tarih itibarıyla<DateInput aria-label="Tarih itibarıyla" required value={asOf} onChange={(iso) => select(setAsOf)(iso)} /></label>
          <WorkspaceFilterSelect id={filtersId + "-scope"} label={aging ? "Yön" : "Cari türü"} value={aging ? direction : type}
            choices={aging ? directionChoices : typeChoices} placeholder="Tümü" clearable={false} onChange={select(aging ? setDirection : setType)} />
          {aging ? <label>Döviz<input aria-label="Döviz" value={currency} onChange={(event) => select(setCurrency)(event.target.value.toUpperCase())} placeholder="Tümü" maxLength={3} /></label>
            : <>
              <WorkspaceFilterSelect id={filtersId + "-currency"} label="Döviz" value={currency}
                choices={(currencyOptions?.options ?? []).map(({ code, label }) => ({ value: code, label }))}
                placeholder="Tümü" onChange={select(setCurrency)} />
              {currencyOptions?.failed && <small role="status">Döviz seçenekleri yüklenemedi.</small>}
              <WorkspaceFilterSelect id={filtersId + "-hide-zero"} label="Sıfır bakiyeleri gizle" value={String(hideZero)}
                choices={hideZeroChoices} placeholder="Evet" clearable={false} onChange={select((value) => setHideZero(value === "true"))} />
            </>}
        </div> }} footer={<>
        <PagedTableFooter workspace page={data.page} pageSize={queryState.pageSize} total={data.total} meta={[]} loading={loading}
          unavailable={!asOf || !!error || loading} onPage={(page) => setQueryState((previous) => ({ ...previous, page, customerScope }))}
          onPageSize={(pageSize) => setQueryState({ page: 1, pageSize, customerScope })}
          refresh={{ id: "refresh", label: "Yenile", kind: "normal", run: refresh, disabled: !asOf }} settings={<div className="list-workspace-settings" ref={setSettingsHost} />} />
      </>}>
      <div className="customer-report-workspace-grid tenant-page-data-grid" aria-busy={loading} inert={loading || undefined}>
        {(aging || settingsOwner === balanceLayoutOwner) && <AdvancedDataGrid key={aging ? "aging" : balanceGridId} gridId={aging ? "customer-report-aging" : balanceGridId} settingsOwner={settingsOwner} workspaceSettings settingsContainer={settingsHost}
          serverData={{ page: data.page, pageSize: data.pageSize, total: data.total, loading, hideFooter: true, ...(aging ? {} : { sortableColumns: [] }), onQueryChange: ({ page, pageSize }) => setQueryState({ page, pageSize, customerScope }) }}
          rowsSummary={aging ? agingSummary : balanceSummary}
          initialColumnWidths={aging ? [300, 140, 100, 100, 100, 100, 130, 50] : balanceColumnWidths} hideSearch hideFilters hideExport hideExportCommand hideFooter enableRowSelection={false}>
          <table className="customer-table tenant-page-grid-table">
            <thead><tr>{sortColumns.map((label, index) => label ? <th key={index}>{label}</th> : <th key={index} data-grid-utility="menu" aria-label="İşlemler" />)}</tr></thead>
            <tbody>{data.rows.map((row) => {
              const identity = row.customerId + "-" + row.currencyCode;
              const name = row.code + " · " + row.name;
              if (aging) {
                const entry = row as AgingRow;
                return <tr key={identity}><td>{name}</td>{agingBuckets.map(([bucket]) => <td key={bucket} className="nx-num">{money(entry[bucket], entry.currencyCode)}</td>)}
                  <td className="customer-report-row-action"><button className="list-row-menu-trigger" type="button" aria-label={"Açık faturalar: " + name + " (" + entry.currencyCode + ")"}
                    title="Açık faturalar" onDoubleClick={(event) => event.stopPropagation()}
                    onClick={(event) => setSelected({ ...entry, opener: event.currentTarget, requestKey, session: token })}><FileSpreadsheet size={15} aria-hidden="true" /></button></td></tr>;
              }
              const entry = row as BalanceRow;
              return <tr key={identity}><td className="customer-balance-grid-code">{entry.code}</td><td><span className="customer-balance-grid-customer">{entry.name}</span></td><td>{typeLabel(entry.type)}</td>
                <td>{entry.currencyCode}</td><td className="nx-num">{money(entry.debit, entry.currencyCode)}</td><td className="nx-num">{money(entry.credit, entry.currencyCode)}</td>
                <td className="nx-num">{money(entry.balance, entry.currencyCode)} {entry.balanceDirection}</td></tr>;
            })}</tbody>
          </table>
        </AdvancedDataGrid>}
      </div>
    </NativeListWorkspace>
    <PageDialog id={filtersId + "-invoices"} presentation="dialog" title={activeDetail ? "Açık faturalar · " + activeDetail.name : "Açık faturalar"}
      open={!!activeDetail} trapFocus size="lg" status={null} returnFocus={activeDetail?.opener ?? null} onClose={() => setSelected(null)}
      ids={["invoice-list"]} renderOwned={() => visibleInvoices.length ? <ul className="customer-aging-invoices">{visibleInvoices.map((invoice) =>
        <li key={invoice.id}>{invoice.code} · {invoice.invoiceDate} · Vade {invoice.dueDate} · {money(invoice.remaining, invoice.currencyCode)}</li>)}</ul> : <p>Bu cari için açık fatura yok.</p>} />
  </main>;
}
