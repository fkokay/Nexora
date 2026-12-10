import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./erpApi";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import "./list-page/list-page-v2.css";
import "./customer-reports/customer-reports-list-v2.css";

type BalanceRow = { customerId: string; code: string; name: string; type: string; currencyCode: string; debit: number; credit: number; balance: number; balanceDirection: string };
type AgingRow = { customerId: string; code: string; name: string; currencyCode: string; notDue: number; days1To30: number; days31To60: number; days61To90: number; over90: number; total: number };
type Invoice = { id: string; customerId: string; code: string; invoiceDate: string; dueDate: string; currencyCode: string; remaining: number };
type Result<T> = { rows: T[]; total: number; page: number; pageSize: number; totals: Record<string, Record<string, number>>; invoices?: Invoice[] };
const localToday = new Date();
const today = `${localToday.getFullYear()}-${String(localToday.getMonth() + 1).padStart(2, "0")}-${String(localToday.getDate()).padStart(2, "0")}`;
const money = (n: number, currency = "") => `${new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)}${currency ? ` ${currency}` : ""}`;
// Başlık hücreleri dizi olarak verilir: AdvancedDataGrid fragment içindeki <th> öğelerini sütun saymaz.
const agingColumns = ["Cari", "Vadesi gelmemiş", "1–30", "31–60", "61–90", "90+", "Toplam"];
const balanceColumns = ["Cari", "Tür", "Döviz", "Borç", "Alacak", "Bakiye (B/A)"];
const typeLabel = (type: string) => ({ Customer: "Müşteri", Supplier: "Tedarikçi", Both: "Her ikisi", Dealer: "Bayi", Employee: "Personel" }[type] ?? type);

export function CustomerReportsPage({ token, report }: { token: string; report: "balances" | "aging" }) {
  const [asOf, setAsOf] = useState(today), [currency, setCurrency] = useState(""), [type, setType] = useState("all"),
    [direction, setDirection] = useState("receivables"), [hideZero, setHideZero] = useState(true), [search, setSearch] = useState(""),
    [data, setData] = useState<Result<BalanceRow | AgingRow>>({ rows: [], total: 0, page: 1, pageSize: 50, totals: {} }),
    [loading, setLoading] = useState(false), [exporting, setExporting] = useState(false), [error, setError] = useState(""), [queryState, setQueryState] = useState({ page: 1, pageSize: 50 }),
    [selected, setSelected] = useState<string | null>(null), [reload, setReload] = useState(0);
  const aging = report === "aging";
  const resetPage = () => setQueryState((current) => ({ ...current, page: 1 }));
  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ asOfDate: asOf, page: String(queryState.page), pageSize: String(queryState.pageSize) });
    if (currency) params.set("currencyCode", currency);
    if (aging) { params.set("direction", direction); if (search) params.set("q", search); }
    else { params.set("type", type); params.set("hideZero", String(hideZero)); }
    try { setData(await api<Result<BalanceRow | AgingRow>>(`/api/customers/reports/${report}?${params}`, token)); setError(""); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [token, report, asOf, currency, type, direction, hideZero, search, queryState, reload, aging]);
  useEffect(() => { void load(); }, [load]);
  const titles = aging ? { title: "Vade Yaşlandırma", desc: "Açık satış alacaklarını veya tedarikçi borçlarını vade aralıklarına göre görüntüleyin." }
    : { title: "Cari Bakiye Listesi", desc: "Cari hesap bakiyelerini seçilen tarih ve döviz itibarıyla inceleyin." };
  async function exportExcel() {
    setExporting(true);
    try {
      const params = new URLSearchParams({ asOfDate: asOf, page: "1", pageSize: "200" });
      if (currency) params.set("currencyCode", currency);
      if (aging) { params.set("direction", direction); if (search) params.set("q", search); }
      else { params.set("type", type); params.set("hideZero", String(hideZero)); }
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
    } catch (e) { setError((e as Error).message); }
    finally { setExporting(false); }
  }
  const rows = data.rows as (BalanceRow | AgingRow)[];
  const visibleInvoices = useMemo(() => (data.invoices ?? []).filter(x => x.customerId === selected), [data.invoices, selected]);
  const query = { page: data.page, pageSize: data.pageSize, total: data.total, loading, maxPageSize: 200, onQueryChange: (q: { page: number; pageSize: number }) => setQueryState({ page: q.page, pageSize: q.pageSize }) };
  const totals = data.totals;
  return <main className="customer-reports-page list-v2">
    <PageCommandsSlot commands={{ refresh: { run: () => setReload(x => x + 1) }, export: { run: () => void exportExcel() } }} />
    <ListPageHeader title={titles.title} description={titles.desc} count={data.total} countLabel="cari">{exporting ? <span role="status">Excel hazırlanıyor…</span> : null}</ListPageHeader>
    <div className="customer-report-filters nx-filter-panel">
      <label>Tarih itibarıyla<input aria-label="Tarih itibarıyla" type="date" value={asOf} onChange={e => { setAsOf(e.target.value); setQueryState({ page: 1, pageSize: 50 }); }} /></label>
      {aging ? <><label>Yön<select aria-label="Alacaklar/Borçlar" value={direction} onChange={e => { setDirection(e.target.value); resetPage(); }}><option value="receivables">Alacaklar</option><option value="payables">Borçlar</option></select></label>
        <label>Cari ara<input aria-label="Cari ara" value={search} onChange={e => { setSearch(e.target.value); resetPage(); }} placeholder="Kod veya unvan" /></label></>
        : <><label>Cari türü<select aria-label="Cari türü" value={type} onChange={e => { setType(e.target.value); resetPage(); }}><option value="all">Tümü</option><option value="customer">Müşteri</option><option value="supplier">Tedarikçi</option><option value="both">Her ikisi</option></select></label>
          <label className="customer-report-check"><input type="checkbox" checked={hideZero} onChange={e => { setHideZero(e.target.checked); resetPage(); }} />Sıfır bakiyeleri gizle</label></>}
      <label>Döviz<input aria-label="Döviz" value={currency} onChange={e => { setCurrency(e.target.value.toUpperCase()); resetPage(); }} placeholder="Tümü" maxLength={3} /></label>
    </div>
    {error && <div role="alert" className="alert inline-alert">{error}</div>}
    {!aging && <section className="customer-report-metrics" aria-label="Bakiye toplamları">
      <div><span>Toplam borç bakiye</span><strong>{Object.entries(totals.debit ?? {}).map(([c, n]) => money(n, c)).join(" · ") || money(0, currency)}</strong></div><div><span>Toplam alacak bakiye</span><strong>{Object.entries(totals.credit ?? {}).map(([c, n]) => money(n, c)).join(" · ") || money(0, currency)}</strong></div><div><span>Net (B/A)</span><strong>{Object.entries(totals.net ?? {}).map(([c, n]) => `${money(Math.abs(n), c)} ${n < 0 ? "A" : "B"}`).join(" · ") || money(0, currency)}</strong></div>
    </section>}
    <AdvancedDataGrid gridId={`customer-report-${report}`} serverData={query} hideExport enableRowSelection={false}>
      <table className="customer-table">
      <thead><tr>{(aging ? agingColumns : balanceColumns).map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => aging ? (() => { const x = row as AgingRow; return <tr key={`${x.customerId}-${x.currencyCode}`} onClick={() => setSelected(selected === x.customerId ? null : x.customerId)} aria-label={`${x.code} ${x.name}`}>
        <td>{x.code} · {x.name}</td><td>{money(x.notDue, x.currencyCode)}</td><td>{money(x.days1To30, x.currencyCode)}</td><td>{money(x.days31To60, x.currencyCode)}</td><td>{money(x.days61To90, x.currencyCode)}</td><td>{money(x.over90, x.currencyCode)}</td><td>{money(x.total, x.currencyCode)}</td></tr>; })() : (() => { const x = row as BalanceRow; return <tr key={x.customerId}><td>{x.code} · {x.name}</td><td>{typeLabel(x.type)}</td><td>{x.currencyCode}</td><td>{money(x.debit, x.currencyCode)}</td><td>{money(x.credit, x.currencyCode)}</td><td>{money(x.balance, x.currencyCode)} {x.balanceDirection}</td></tr>; })())}</tbody>
      </table>
    </AdvancedDataGrid>
    {aging && <>{Object.entries(totals).map(([c, values]) => <div className="customer-aging-total" key={c}><strong>Toplam · {c}</strong>{["notDue", "days1To30", "days31To60", "days61To90", "over90", "total"].map(k => <span key={k}>{money(values[k] ?? 0, c)}</span>)}</div>)}
      {selected && <section className="customer-aging-invoices"><h2>Açık faturalar</h2>{visibleInvoices.length ? <ul>{visibleInvoices.map(x => <li key={x.id}>{x.code} · {x.invoiceDate} · Vade {x.dueDate} · {money(x.remaining, x.currencyCode)}</li>)}</ul> : <p>Bu cari için açık fatura yok.</p>}</section>}</>}
  </main>;
}
