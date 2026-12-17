import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useVisibleContentTab } from "./design/useVisibleContentTab";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { api } from "./erpApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { statusLabel, directionLabel } from "./ForeignTradePage";
import "./list-page/list-page-v2.css";
import "./foreign-trade-reports.css";

type CaseRow = { id: string; referenceCode: string; direction: string; status: string; originCountryCode: string; destinationCountryCode: string; customsReference?: string; currencyCode: string; declaredValue: number; plannedShipDate?: string; actualShipDate?: string; plannedArrivalDate?: string; actualArrivalDate?: string };
type CostRow = { id: string; caseCode: string; invoiceNumber: string; invoiceDate: string; supplier: string; costType: string; currencyCode: string; amountTransaction: number; exchangeRate: number; amountBase: number };
const labels: Record<string, [string, string]> = { referenceCode: ["Dosya referansı", "Case reference"], direction: ["Yön", "Direction"], status: ["Durum", "Status"], originCountryCode: ["Çıkış ülkesi", "Origin"], destinationCountryCode: ["Varış ülkesi", "Destination"], customsReference: ["Gümrük referansı", "Customs reference"], currencyCode: ["Para birimi", "Currency"], declaredValue: ["Beyan değeri", "Declared value"], plannedShipDate: ["Planlanan sevk", "Planned shipment"], actualShipDate: ["Fiili sevk", "Actual shipment"], plannedArrivalDate: ["Planlanan varış", "Planned arrival"], actualArrivalDate: ["Fiili varış", "Actual arrival"], caseCode: ["Dosya", "Case"], invoiceNumber: ["Fatura", "Invoice"], invoiceDate: ["Fatura tarihi", "Invoice date"], supplier: ["Tedarikçi", "Supplier"], costType: ["Masraf türü", "Expense type"], amountTransaction: ["Döviz tutarı", "Transaction amount"], exchangeRate: ["Kur", "Exchange rate"], amountBase: ["Ana para birimi", "Base amount"] };
const initialWidths: Record<string, number> = {
  referenceCode: 166, direction: 82, status: 118, originCountryCode: 95, destinationCountryCode: 95,
  customsReference: 142, currencyCode: 87, declaredValue: 112,
  plannedShipDate: 116, actualShipDate: 98, plannedArrivalDate: 116, actualArrivalDate: 98,
  caseCode: 150, invoiceNumber: 130, invoiceDate: 110, supplier: 170, costType: 140,
  amountTransaction: 118, exchangeRate: 85, amountBase: 128, code: 160, id: 90,
};
const numericFields = new Set(["declaredValue", "amountTransaction", "exchangeRate", "amountBase"]);
const english = () => localStorage.getItem("aierp.locale") === "en";
export default function ForeignTradeReportsPage({ token, onNavigate }: { token: string; onNavigate: (page: string) => void }) {
  const tabs = ["cases", "costs", "types"] as const;
  type Tab = typeof tabs[number];
  type Row = CaseRow | CostRow | { id: number; code: string };
  const [tab, setTab] = useState<Tab>("cases");
  const [queries, setQueries] = useState({ cases: "", costs: "" });
  const [status, setStatus] = useState("");
  const [reload, setReload] = useState(0);
  const [report, setReport] = useState<{ key: string; rows: Row[]; error?: string }>();
  const strip = useRef<HTMLDivElement>(null);
  const ids = useId();
  const active = tabs.indexOf(tab);
  useVisibleContentTab(strip, active);
  const en = english();
  const tabNames = en ? ["Status report", "Expense distribution", "Expense types"] : ["Durum raporu", "Masraf dağılımı", "Masraf türleri"];
  const query = tab === "types" ? "" : queries[tab];
  const endpoint = tab === "cases" ? `/api/foreign-trade/reports/cases?q=${encodeURIComponent(query)}${status ? `&status=${status}` : ""}`
    : tab === "costs" ? `/api/foreign-trade/reports/import-costs?q=${encodeURIComponent(query)}`
    : "/api/foreign-trade/reports/cost-types";
  const key = JSON.stringify([token, endpoint, reload]);
  const activeReport = report?.key === key ? report : undefined;
  const rows = activeReport?.rows ?? [];
  const error = activeReport?.error;
  useEffect(() => {
    const controller = new AbortController();
    void api<Row[]>(endpoint, token, { signal: controller.signal }).then(
      rows => { if (!controller.signal.aborted) setReport({ key, rows }); },
      (cause: Error) => { if (!controller.signal.aborted) setReport({ key, rows: [], error: cause.message }); },
    );
    return () => controller.abort();
  }, [endpoint, key, token]);

  const navigateTabs = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = { ArrowLeft: (active + tabs.length - 1) % tabs.length, ArrowRight: (active + 1) % tabs.length,
      Home: 0, End: tabs.length - 1 }[event.key];
    if (next == null) return;
    event.preventDefault();
    setTab(tabs[next]);
    strip.current?.querySelectorAll<HTMLButtonElement>('button[role="tab"]')[next]?.focus();
  };
  const fields = tab === "cases" ? ["referenceCode", "direction", "status", "originCountryCode", "destinationCountryCode", "customsReference", "currencyCode", "declaredValue", "plannedShipDate", "actualShipDate", "plannedArrivalDate", "actualArrivalDate"] : tab === "costs" ? ["caseCode", "invoiceNumber", "invoiceDate", "supplier", "costType", "currencyCode", "amountTransaction", "exchangeRate", "amountBase"] : ["code", "id"];
  const title = tab === "cases" ? (en ? "Foreign trade case status" : "Dış ticaret dosya durumları") : tab === "costs" ? (en ? "Import expense distribution" : "İthalat masraf dağılımı") : (en ? "Expense type definitions" : "Masraf türü tanımları");
  const exportExcel = async () => { const XLSX = await import("xlsx"); const workbook = XLSX.utils.book_new(); const sheetRows = [fields.map(k => labels[k]?.[en ? 1 : 0] ?? k), ...rows.map((row) => fields.map(k => { const value = (row as Record<string, unknown>)[k]; if (k === "direction" && typeof value === "string") return directionLabel(value as "Import" | "Export"); if (k === "status" && typeof value === "string") return statusLabel(value as CaseRow["status"]); return value ?? ""; }))]; XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(sheetRows), "Rapor"); XLSX.writeFileXLSX(workbook, tab === "cases" ? "dis-ticaret-dosya-durumlari.xlsx" : tab === "costs" ? "ithalat-masraf-dagilimi.xlsx" : "masraf-turu-tanimlari.xlsx"); };
  const displayValue = (key: string, value: unknown) => key === "direction" && typeof value === "string" ? directionLabel(value as "Import" | "Export") : key === "status" && typeof value === "string" ? statusLabel(value as CaseRow["status"]) : fmt(value);
  const fmt = (value: unknown) => typeof value === "number" ? value.toLocaleString(en ? "en-US" : "tr-TR", { maximumFractionDigits: 2 }) : String(value ?? "—");
  return (
    <main className="list-v2 foreign-trade-reports-page">
      <PageCommandsSlot commands={{ export: { run: () => void exportExcel(), disabledReason: !activeReport || error ? (en ? "Report is not ready" : "Rapor hazır değil") : undefined } }} />
      <ListPageHeader listTitle={false}
        title={title}
        description={en ? "Review tenant foreign trade status and imported expense lines." : "Firma dış ticaret dosyalarını ve ithalat masraf satırlarını inceleyin."}
        count={rows.length}
        countLabel={en ? "rows" : "satır"}
      />
      <div className="foreign-trade-report-toolbar">
        <div className="foreign-trade-report-tablist" role="tablist" ref={strip} onKeyDown={navigateTabs} aria-label={en ? "Report type" : "Rapor türü"}>
          {tabs.map((item, index) => <button key={item} type="button" role="tab" id={ids + "-tab-" + item}
            aria-controls={ids + "-panel-" + item} aria-selected={tab === item} tabIndex={tab === item ? 0 : -1}
            onClick={() => setTab(item)}>{tabNames[index]}</button>)}
        </div>
        <div className="foreign-trade-report-buttons">
          <button type="button" className="secondary" onClick={() => onNavigate("foreign-trade")}>{en ? "Cases" : "Dosyalar"}</button>
          <button type="button" className="secondary" onClick={() => setReload(x => x + 1)}>{en ? "Refresh" : "Yenile"}</button>
        </div>
      </div>
      {tabs.map(item => <section key={item} role="tabpanel" id={ids + "-panel-" + item} aria-labelledby={ids + "-tab-" + item} hidden={item !== tab}>
      {item === tab && <>
      {tab !== "types" && <div className="foreign-trade-report-filters nx-filter-panel">
        <label>
          {en ? "Search" : "Ara"}
          <input value={query} onChange={event => { const value = event.currentTarget.value; setQueries(current => ({ ...current, [tab]: value })); }} />
        </label>
        {tab === "cases" && (
          <label>
            {en ? "Status" : "Durum"}
            <select value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">{en ? "All" : "Tümü"}</option>
              {["Draft", "Booked", "Shipped", "CustomsClearance", "Arrived", "Closed", "Cancelled"].map(x => (
                <option key={x} value={x}>{en ? x : statusLabel(x as CaseRow["status"])}</option>
              ))}
            </select>
          </label>
        )}
      </div>}
      {error && <div role="alert" className="alert inline-alert">{error}</div>}
      <div className="foreign-trade-report-grid" aria-busy={!activeReport}>
        <AdvancedDataGrid
          gridId={`foreign-trade-report-${tab}`}
          hideExport
          enableRowSelection={false}
          initialColumnWidths={fields.map(field => initialWidths[field] ?? 160)}
        >
          <table className="customer-table">
            <thead>
              <tr>{fields.map(k => <th key={k} className={numericFields.has(k) ? "foreign-trade-report-number" : undefined}>{labels[k]?.[en ? 1 : 0] ?? k}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={"id" in row ? String(row.id) : i}>
                  {fields.map(k => <td key={k} className={numericFields.has(k) ? "foreign-trade-report-number" : undefined}>{displayValue(k, (row as Record<string, unknown>)[k])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </AdvancedDataGrid>
      </div>
      </>}
      </section>)}
    </main>
  );
}
