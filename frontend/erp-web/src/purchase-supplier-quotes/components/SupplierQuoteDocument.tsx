import { useState } from "react";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import { DetailInfoGrid, DetailLinesHead, DetailNotes, DetailTabs, formatAmount, formatDate, formatQuantity } from "../../document-detail/DocumentDetailLayout";
import { DocumentSurface } from "../../document-page/DocumentSurface";
import { supplierQuoteStatus } from "../../document-page/documentStatus";
import { openWorkspacePage } from "../../pageNavigation";
import { SalesFooterStatus, SalesLinesMeta } from "../../sales/salesDocumentDetail";
import "../../purchasing/purchase-document-tabs.css";
import type { Quote, QuoteDetail } from "../types";

export function SupplierQuoteDocument({ row, detail, error, onClose, onOpenRequest }: {
  row: Quote;
  detail: QuoteDetail | null;
  error: string;
  onClose: () => void;
  onOpenRequest: (requestId: string) => void;
}) {
  const [tab, setTab] = useState<"information" | "related">("information");
  const quote = detail ?? row;
  const requestId = detail?.purchaseRequestId === undefined ? row.purchaseRequestId : detail.purchaseRequestId;
  const requestCode = detail ? detail.requestCode : row.requestCode;
  const orderId = detail?.purchaseOrderId;
  const orderCode = detail?.purchaseOrderCode;
  const lineCount = detail?.lines.length ?? row.lineCount;
  const openOrder = (id: string) => openWorkspacePage({ page: "purchase-order-document", params: { id },
    replace: false, from: "sales-purchase-quotes" });
  return (
    <DocumentSurface compactHeading variant="detail" title="Tedarikçi teklifi" code={quote.code} subtitle={quote.supplierName}
      status={supplierQuoteStatus(quote.status)} meta={formatDate(quote.quoteDate)} onClose={onClose}
      footerStatus={<SalesFooterStatus lines={lineCount} total={formatAmount(quote.grandTotal, quote.currencyCode)} />}>
      {error && <p role="alert" className="alert inline-alert">{error}</p>}
      <DetailTabs label="Teklif ayrıntıları" value={tab} onChange={setTab} tabs={[
        { key: "information", label: "Teklif Bilgileri" },
        { key: "related", label: "İlgili Belgeler", count: Number(Boolean(requestCode)) + Number(Boolean(orderCode)) },
      ]} />
      <div className="purchase-document-tab-panel" role="tabpanel" aria-label="Teklif Bilgileri" hidden={tab !== "information"}>
        <div className="dd-box"><DetailInfoGrid label="Teklif üst bilgileri" items={[
          { label: "Tedarikçi", value: quote.supplierName },
          { label: "Teklif tarihi", value: formatDate(quote.quoteDate) },
          { label: "Geçerlilik sonu", value: formatDate(quote.validUntil) },
          { label: "Döviz", value: quote.currencyCode },
          { label: "Genel toplam", value: <span className="purchase-document-amount">{formatAmount(quote.grandTotal, quote.currencyCode)}</span> },
        ]} /></div>
        <div className="dd-box">
          <DetailLinesHead title="Satırlar" meta={<SalesLinesMeta lines={lineCount} />} />
          {!detail ? !error && <p className="dd-empty" role="status">Teklif ayrıntısı yükleniyor…</p> :
            <div className="nx-record-grid-frame dd-lines-wrap">
              <AdvancedDataGrid gridId="purchase-supplier-quote-detail-lines" className="dd-lines" hideSearch hideFilters aria-label="Teklif satırları"
                embedded workspaceSettings clientWorkspaceFooter={{}} hideExport hideExportCommand hidePivot enableRowSelection={false}>
                <thead><tr><th>#</th><th>Stok</th><th className="dd-num">Miktar</th><th className="dd-num">Birim fiyat</th><th className="dd-num">Tutar</th></tr></thead>
                <tbody>
                  {detail.lines.map((line) => <tr key={line.requestLineNumber}>
                    <td>{line.requestLineNumber}</td><td className="dd-stock"><b>{line.stockCode}</b><small>{line.stockName}</small></td>
                    <td className="dd-num" data-grid-sort-value={line.quantity}>{formatQuantity(line.quantity)} {line.unitCode}</td>
                    <td className="dd-num" data-grid-sort-value={line.unitPrice}>{formatAmount(line.unitPrice, quote.currencyCode)}</td>
                    <td className="dd-num" data-grid-sort-value={line.lineTotal}>{formatAmount(line.lineTotal, quote.currencyCode)}</td>
                  </tr>)}
                  {detail.lines.length === 0 && <tr><td className="table-empty" colSpan={5}>Teklifte satır yok.</td></tr>}
                </tbody>
              </AdvancedDataGrid>
            </div>
          }
        </div>
        {detail?.notes && <div className="dd-box"><DetailNotes items={[{ label: "Teklif notu", value: detail.notes }]} /></div>}
      </div>
      <div className="purchase-document-tab-panel" role="tabpanel" aria-label="İlgili Belgeler" hidden={tab !== "related"}>
        <div className="dd-box"><DetailInfoGrid label="Bağlı belgeler" items={[
          { label: "Satınalma talebi", value: requestId
            ? <button type="button" className="dd-link" onClick={() => onOpenRequest(requestId)}>{requestCode || "Talebi aç"}</button>
            : requestCode || (!detail && !error ? "Yükleniyor…" : "Bağlantısı yok") },
          { label: "Satınalma siparişi", value: orderId
            ? <button type="button" className="dd-link" onClick={() => openOrder(orderId)}>{orderCode || "Siparişi aç"}</button>
            : orderCode || (!detail && !error ? "Yükleniyor…" : error ? "Doğrulanamadı" : "Bağlantısı yok") },
        ]} /></div>
      </div>
    </DocumentSurface>
  );
}
