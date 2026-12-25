import { useEffect, useState } from "react";
import AdvancedDataGrid from "../AdvancedDataGrid";
import { DetailSection } from "../document-detail/DocumentDetailLayout";
import { salesDeliveryStatus, salesInvoiceStatus, salesQuoteStatus } from "../document-page/documentStatus";
import { api } from "../erpApi";
import type { SalesDeliverySummary, SalesQuoteRevisionSummary } from "../erp-types";
import { PurchaseOrderRelatedDocuments } from "../purchasing/PurchaseOrderRelatedDocuments";
import type { BelgeDocument } from "./documentApi";
import "../custom-page/data-table-grid.css";

export const DETAIL_DOCUMENT_LABELS = {
  "satis.teklif": "Teklif Bilgileri",
  "satis.siparis": "Sipariş Bilgileri",
  "satis.irsaliye": "İrsaliye Bilgileri",
  "satinalma.siparis": "Sipariş Bilgileri",
} as const;
export type DetailDocumentCode = keyof typeof DETAIL_DOCUMENT_LABELS;

type Row = {
  id?: string | null; page: string; code: string; type: string;
  date?: string; status?: string; amount?: number; currency?: string; current?: boolean;
};

const currencyText = (amount: number, currency = "TRY") =>
  `${amount.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${currency === "TRY" ? "₺" : `\u00a0${currency}`}`;
const dateText = (value: string) => value.slice(0, 10).split("-").reverse().join(".");

export function DocumentRelatedPanel({ documentCode, document, token, onOpenDocument }: {
  documentCode: DetailDocumentCode; document: BelgeDocument; token?: string;
  onOpenDocument?: (page: string, id: string) => void;
}) {
  if (documentCode === "satinalma.siparis") {
    return token
      ? <PurchaseOrderRelatedDocuments orderId={document.doc.id} token={token} receipts={document.purchaseReceipts} />
      : <p className="dd-empty">İlgili belgeleri görmek için oturum açın.</p>;
  }
  return <SalesRelatedPanel documentCode={documentCode} document={document} token={token} onOpenDocument={onOpenDocument} />;
}

function SalesRelatedPanel({ documentCode, document, token, onOpenDocument }: {
  documentCode: Exclude<DetailDocumentCode, "satinalma.siparis">; document: BelgeDocument; token?: string;
  onOpenDocument?: (page: string, id: string) => void;
}) {
  const id = document.doc.id;
  const [remoteRows, setRemoteRows] = useState<Row[] | null>(null);
  const [error, setError] = useState(false);
  const info = document.salesRelations;
  const known: Row[] = [];
  if (documentCode === "satis.teklif") {
    if (info?.requestCode) known.push({ id: info.requestId, page: "sales-customer-requests", code: info.requestCode, type: "Kaynak talep" });
    if (info?.orderCode) known.push({ id: info.orderId, page: "sales-order-document", code: info.orderCode, type: "Satış siparişi" });
  } else if (documentCode === "satis.siparis") {
    if (info?.quoteId && info.quoteCode) known.push({ id: info.quoteId, page: "sales-quote-document", code: info.quoteCode, type: "Kaynak teklif" });
  }
  useEffect(() => {
    let active = true;
    setRemoteRows(null); setError(false);
    const getRows = async (): Promise<Row[]> => {
      if (documentCode === "satis.teklif") {
        const revisions = await api<SalesQuoteRevisionSummary[]>(`/api/sales/quotes/${encodeURIComponent(id)}/revisions`, token);
        return revisions.map((entry) => ({
          id: entry.id, code: entry.code, page: "sales-quote-document", type: `Teklif · Revizyon ${entry.revisionNumber}`,
          date: entry.quoteDate, status: salesQuoteStatus(entry.status).label,
          amount: entry.grandTotal, currency: entry.currencyCode, current: entry.id === id,
        }));
      }
      if (documentCode === "satis.irsaliye") {
        const delivery = await api<SalesDeliverySummary>(`/api/sales/deliveries/${encodeURIComponent(id)}`, token);
        const rows: Row[] = [];
        if (delivery.orderCode) rows.push({ id: delivery.orderId, page: "sales-order-document", code: delivery.orderCode, type: "Satış siparişi" });
        if (delivery.invoiceCode) rows.push({ id: delivery.invoiceId, page: "sales-invoice-view", code: delivery.invoiceCode, type: "Satış faturası",
          status: delivery.invoiceStatus ? salesInvoiceStatus(delivery.invoiceStatus).label : undefined });
        return rows;
      }
      const rows: Row[] = [];
      const invoices = new Set<string>();
      for (let page = 1; active; page++) {
        const { items, totalCount } = await api<{ items: SalesDeliverySummary[]; totalCount: number }>(
          `/api/sales/deliveries/?orderId=${encodeURIComponent(id)}&page=${page}&pageSize=100`, token);
        for (const entry of items) {
          if (entry.orderId !== id) continue;
          rows.push({ id: entry.id, page: "sales-delivery-document", code: entry.code, type: "Satış irsaliyesi", date: entry.deliveryDate,
            status: salesDeliveryStatus(entry.status).label });
          if (entry.invoiceId && entry.invoiceCode && !invoices.has(entry.invoiceId)) {
            invoices.add(entry.invoiceId);
            rows.push({ id: entry.invoiceId, page: "sales-invoice-view", code: entry.invoiceCode, type: "Satış faturası",
              status: entry.invoiceStatus ? salesInvoiceStatus(entry.invoiceStatus).label : undefined });
          }
        }
        if (items.length < 100 || page * 100 >= totalCount) break;
      }
      return rows;
    };
    void getRows().then((rows) => { if (active) setRemoteRows(rows); })
      .catch(() => { if (active) { setError(true); setRemoteRows([]); } });
    return () => { active = false; };
  }, [documentCode, id, token]);

  const rows = [...known, ...(remoteRows ?? [])];
  return <div className="belge-related-documents"><DetailSection title="Belge bağlantıları" count={remoteRows ? rows.length : undefined}>
    {remoteRows === null && <p className="dd-muted" role="status">İlgili belgeler yükleniyor…</p>}
    {error && <p className="dd-empty" role="alert">Belge bağlantılarının tamamı yüklenemedi.</p>}
    {rows.length === 0 && remoteRows && !error && <p className="dd-empty">Bu kayda bağlı belge yok.</p>}
    {rows.length > 0 && <div className="dd-lines-wrap nx-record-grid-frame tenant-page-embedded-grid">
      <AdvancedDataGrid className="dd-lines" embedded workspaceSettings clientWorkspaceFooter={{}} hideExport hideExportCommand hidePivot
        enableRowSelection={false} hideSearch hideFilters initialColumnWidths={[224, 200, 130, 150, 170]} minimumColumnWidths={[150, 150, 110, 110, 130]} gridId={`document-related-${documentCode}`} aria-label="İlgili belgeler">
        <thead><tr><th>Belge türü</th><th>Belge no</th><th>Tarih</th><th>Durum</th><th className="dd-num">Tutar</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={`${row.page}-${row.id ?? row.code}`}>
          <td>{row.type}</td>
          <td>{row.id && !row.current && onOpenDocument
            ? <button type="button" className="dd-link nx-code" onClick={() => onOpenDocument(row.page, row.id!)}>{row.code}</button>
            : <span className="nx-code">{row.code}</span>}</td>
          <td data-grid-sort-value={row.date ? Number(row.date.slice(0, 10).replaceAll("-", "")) : undefined}>{row.date ? dateText(row.date) : "—"}</td>
          <td>{row.current ? `${row.status ?? ""} · Açık sürüm` : row.status ?? "—"}</td>
          <td className="dd-num" data-grid-sort-value={row.amount}>{row.amount == null ? "—" : currencyText(row.amount, row.currency)}</td>
        </tr>)}</tbody>
      </AdvancedDataGrid>
    </div>}
  </DetailSection></div>;
}
