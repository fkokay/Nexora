import { DocumentInputGrid } from "../AdvancedDataGrid";
import { Fragment, useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatCell } from "../custom-page/cellFormat";
import { PagedTableFooter } from "../custom-page/PagedTableFooter";
import type { QueryState } from "../custom-page/usePageQueries";
import { DEFAULT_CLIENT_PAGE_SIZE } from "../page-templates/listResponsive";
import "./sales-invoice-detail.css";

type Row = Record<string, unknown>;

const present = (value: unknown): boolean => value !== null && value !== undefined && value !== "";
const money = (value: unknown, currency: unknown): string => {
  const text = formatCell(value, "money");
  return text !== "—" && typeof currency === "string" && currency.trim() ? `${text} ${currency}` : text;
};
const percent = (value: unknown): string => present(value) ? `%${formatCell(value, "number")}` : "—";
const value = (item: unknown) => formatCell(item, "text");

/** Render only the canonical sales invoice detail; all write controls are supplied by the page runtime. */
export function SalesInvoiceDetailHeader({ invoice, pending, error, extra, returnAction, cancelAction }: {
  invoice?: Row; pending: boolean; error?: string; extra: ReactNode; returnAction: ReactNode; cancelAction: ReactNode;
}) {
  if (!invoice) return <p className="invoice-detail-message" role={error ? "alert" : "status"}>{error || (pending ? "Fatura yükleniyor…" : "Fatura bulunamadı.")}</p>;
  const currency = invoice.currencyCode;
  const status = invoice.status === "Posted" ? "Kesildi" : invoice.status === "Voided" ? "İptal" : null;
  return <div className="invoice-detail-overview">
    <div className="invoice-detail-heading">
      <div className="invoice-detail-record">
        <div className="invoice-detail-identity">
          <strong>{value(invoice.code)}</strong>
          {status && <span className="invoice-detail-badge" data-voided={invoice.status === "Voided" || undefined}>{status}</span>}
        </div>
        <p>{[present(invoice.customerName) ? value(invoice.customerName) : "", present(invoice.invoiceDate) ? formatCell(invoice.invoiceDate, "date") : ""].filter(Boolean).join(" · ")}</p>
      </div>
      {(returnAction || cancelAction) && <div className="invoice-detail-actions">
        {returnAction}
        {cancelAction && <details className="invoice-detail-action-menu">
          <summary>İşlemler <ChevronDown size={16} aria-hidden="true" /></summary>
          <div className="invoice-detail-action-menu-content">{cancelAction}</div>
        </details>}
      </div>}
    </div>
    <details className="invoice-detail-summary">
      <summary>
        <span className="invoice-detail-amount"><span>Genel toplam</span><strong>{money(invoice.grandTotal, currency)}</strong></span>
        <span className="invoice-detail-amount"><span>Açık bakiye</span><strong>{money(invoice.outstandingAmount, currency)}</strong></span>
        <span className="invoice-detail-disclosure">Fatura özeti <ChevronRight size={16} aria-hidden="true" /></span>
      </summary>
      <div className="invoice-detail-summary-extra">
        <dl>
          <div><dt>Ara toplam</dt><dd>{money(invoice.subtotal, currency)}</dd></div>
          <div><dt>KDV</dt><dd>{money(invoice.taxTotal, currency)}</dd></div>
          <div><dt>Tahsil edilen</dt><dd>{money(invoice.paidAmount, currency)}</dd></div>
          <div><dt>İade edilen</dt><dd>{money(invoice.returnedAmount, currency)}</dd></div>
          {present(invoice.deliveryCode) && <div><dt>İrsaliye</dt><dd>{value(invoice.deliveryCode)}</dd></div>}
          {present(invoice.orderCode) && <div><dt>Sipariş</dt><dd>{value(invoice.orderCode)}</dd></div>}
        </dl>
        {extra}
      </div>
    </details>
  </div>;
}

export function SalesInvoiceDetailLines({ state, currency, stale }: { state?: QueryState; currency: unknown; stale: boolean }) {
  const idPrefix = useId();
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set());
  const rows = state?.rows ?? [];
  const size = DEFAULT_CLIENT_PAGE_SIZE;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / size)));
  const start = (currentPage - 1) * size;
  const toggle = (index: number) => setExpanded((previous) => {
    const next = new Set(previous);
    if (next.has(index)) next.delete(index); else next.add(index);
    return next;
  });
  if (stale || !state?.ran || state.loading) return <p className="invoice-detail-message" role="status">Fatura satırları yükleniyor…</p>;
  if (state.error) return <p className="invoice-detail-message" role="alert">{state.error}</p>;
  if (!rows.length) return <p className="invoice-detail-message">Fatura satırı yok.</p>;
  return <div className="invoice-detail-lines nx-record-grid-frame">
    {state.truncated && <p className="invoice-detail-message" role="status">Bazı fatura satırları gösterilemiyor.</p>}
    <DocumentInputGrid aria-label="Fatura satırları" columnWidths={[119, 224, 98, 124, 130, 100]}>
      <thead><tr><th scope="col">Stok Kodu</th><th scope="col">Stok Adı</th><th scope="col" className="nx-num">Miktar</th><th scope="col" className="nx-num">Birim fiyat</th><th scope="col" className="nx-num">Toplam</th><th scope="col"><span className="invoice-detail-sr-only">Satır işlemleri</span></th></tr></thead>
      <tbody>
        {rows.slice(start, start + size).map((row, i) => {
          const index = start + i;
          const open = expanded.has(index);
          const detailsId = `${idPrefix}-invoice-detail-line-${index}`;
          return <Fragment key={index}>
            <tr>
              <td className="nx-code">{value(row.stockCode)}</td>
              <td>{value(row.stockName)}</td>
              <td className="nx-num">{[formatCell(row.quantity, "number"), typeof row.unitCode === "string" ? row.unitCode : ""].filter(Boolean).join(" ")}</td>
              <td className="nx-num">{money(row.unitPrice, currency)}</td>
              <td className="nx-num">{money(row.lineTotal, currency)}</td>
              <td><button type="button" aria-expanded={open} aria-controls={detailsId} aria-label={`${value(row.stockName)} · Detaylar`} onClick={() => toggle(index)}>Detaylar <ChevronRight size={15} aria-hidden="true" /></button></td>
            </tr>
            <tr className="invoice-detail-line-extra" id={detailsId} hidden={!open}>
              <td colSpan={6}><dl>
                <div><dt>Satır no</dt><dd>{formatCell(row.orderLineNumber, "number")}</dd></div>
                <div><dt>İskonto</dt><dd>{money(row.discountAmount, currency)} <span>({percent(row.discountPercent)})</span></dd></div>
                <div><dt>KDV</dt><dd>{money(row.taxAmount, currency)} <span>({percent(row.vatPercent)})</span></dd></div>
              </dl></td>
            </tr>
          </Fragment>;
        })}
      </tbody>
    </DocumentInputGrid>
    {rows.length > size && <PagedTableFooter page={currentPage} pageSize={size} total={rows.length} meta={[]} onPage={setPage} />}
  </div>;
}
