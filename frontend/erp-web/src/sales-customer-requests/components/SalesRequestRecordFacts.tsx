import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { salesQuoteStatus } from "../../document-page/documentStatus";
import { formatRequestAmount, formatRequestQuantity } from "../types";
import "./SalesRequestRecordFacts.css";

type Row = Record<string, unknown>;
export type FactsQuery = { rows: Row[]; state: "ready" | "loading" | "error" | "forbidden" };
const empty = "—";
const string = (value: unknown) => typeof value === "string" && value.trim() ? value : empty;
const number = (value: unknown, format = formatRequestQuantity) => typeof value === "number" && Number.isFinite(value) ? format(value) : empty;
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)
  ? value.slice(0, 10).split("-").reverse().join(".") : empty;
const istanbulTime = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const createdTime = (value: unknown) => {
  const timestamp = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(timestamp)) return empty;
  const parts = istanbulTime.formatToParts(timestamp);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${get("day")}.${get("month")}.${get("year")} ${get("hour")}:${get("minute")}`;
};
const statuses: Record<string, string> = { Open: "Açık", PartiallyQuoted: "Kısmen teklif verildi", Quoted: "Teklif verildi", Cancelled: "İptal" };
const status = (row: Row) => typeof row.status === "string" ? statuses[row.status] ?? empty : empty;
const lineStatus = (line: Row, request: Row) => request.status === "Cancelled" ? "İptal"
  : Array.isArray(line.quoteCodes) && line.quoteCodes.length ? "Teklif verildi"
  : request.status === "Open" || request.status === "PartiallyQuoted" ? "Açık" : status(request);

function Meta({ label, value }: { label: string; value: ReactNode }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function QueryMessage({ query, emptyMessage }: { query: FactsQuery; emptyMessage: string }) {
  return <p className="sales-record-facts__message" role={query.state === "error" || query.state === "forbidden" ? "alert" : "status"}>
    {query.state === "loading" ? "Kayıt bilgileri yükleniyor…" : query.state === "error" ? "Kayıt bilgileri yüklenemedi."
      : query.state === "forbidden" ? "Bu bilgileri görüntüleme yetkiniz yok." : emptyMessage}
  </p>;
}

export function SalesRequestRecordFacts({ header, lines, quotes }: { header: FactsQuery; lines: FactsQuery; quotes: FactsQuery }) {
  const id = useId();
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const [active, setActive] = useState(0);
  const row = header.rows[0];
  if (header.state !== "ready" || !row) return <QueryMessage query={header} emptyMessage="Talep bulunamadı." />;
  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - active;
    setActive(next);
    tabButtons.current[next]?.focus();
  }
  const labels = ["Talep satırları", `İlgili teklifler (${number(row.quoteCount)})`];
  return <div className="sales-record-facts">
    <div className="sales-record-facts__summary"><strong>{string(row.code)}</strong><span>{string(row.customerName)}</span>
      <span className="sales-record-facts__status">{status(row)}</span></div>
    <dl className="sales-record-facts__meta">
      <Meta label="Talep tarihi" value={date(row.requestDate)} />
      <Meta label="İhtiyaç tarihi" value={date(row.neededByDate)} />
      <Meta label="Satır" value={number(row.lineCount)} />
      <Meta label="Teklif" value={number(row.quoteCount)} />
    </dl>
    <dl className="sales-record-facts__meta sales-record-facts__meta--audit">
      <Meta label="Kayıt tarihi" value={createdTime(row.createdAt)} />
      <Meta label="Kaydeden" value={string(row.createdByDisplayName)} />
      <Meta label="Açıklama" value={string(row.description)} />
    </dl>
    <div className="sales-record-facts__tabs" role="tablist" aria-label="Kayıt bilgileri bölümleri" onKeyDown={onTabKey}>
      {labels.map((label, index) => <button type="button" role="tab" key={index} id={id + "-tab-" + index}
        ref={(button) => { tabButtons.current[index] = button; }} aria-controls={id + "-panel-" + index}
        aria-selected={active === index} tabIndex={active === index ? 0 : -1} onClick={() => setActive(index)}>{label}</button>)}
    </div>
    <section role="tabpanel" aria-labelledby={id + "-tab-0"} id={id + "-panel-0"} tabIndex={0} hidden={active !== 0}>
      {lines.state === "ready" && lines.rows.length ? <div className="sales-record-facts__table-scroll">
        <table aria-label="Talep satırları"><thead><tr><th scope="col">Stok kodu</th><th scope="col">Stok / Hizmet</th>
          <th scope="col">Miktar</th><th scope="col">Birim</th><th scope="col">Durum</th></tr></thead>
          <tbody>{lines.rows.map((line, index) => <tr key={String(line.lineNumber ?? index)}>
            <td>{string(line.stockCode)}</td><td>{string(line.stockName)}</td>
            <td>{number(line.enteredQuantity ?? line.quantity)}</td>
            <td>{string(line.enteredUnitCode ?? line.unitCode)}</td><td>{lineStatus(line, row)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <QueryMessage query={lines} emptyMessage="Talep satırı yok." />}
    </section>
    <section role="tabpanel" aria-labelledby={id + "-tab-1"} id={id + "-panel-1"} tabIndex={0} hidden={active !== 1}>
      {quotes.state === "ready" && quotes.rows.length ? <div className="sales-record-facts__table-scroll">
        <table aria-label="İlgili teklifler"><thead><tr><th scope="col">Teklif no</th><th scope="col">Teklif tarihi</th>
          <th scope="col">Tutar</th><th scope="col">Para birimi</th><th scope="col">Durum</th></tr></thead>
          <tbody>{quotes.rows.map((quote, index) => <tr key={String(quote.id ?? index)}>
            <td>{string(quote.code)}</td><td>{date(quote.quoteDate)}</td>
            <td>{number(quote.grandTotal, formatRequestAmount)}</td><td>{string(quote.currencyCode)}</td>
            <td>{typeof quote.status === "string" ? salesQuoteStatus(quote.status).label : empty}</td>
          </tr>)}</tbody>
        </table>
      </div> : <QueryMessage query={quotes} emptyMessage="İlgili teklif yok." />}
    </section>
  </div>;
}
