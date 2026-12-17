import { useEffect, useState } from "react";
import AdvancedDataGrid from "../AdvancedDataGrid";
import { formatCell } from "../custom-page/cellFormat";
import { DetailSection } from "../document-detail/DocumentDetailLayout";
import { DocumentSurface } from "../document-page/DocumentSurface";
import { purchaseReceiptStatus } from "../document-page/documentStatus";
import { api } from "../erpApi";
import { openWorkspacePage, requestClosePage, usePageParams } from "../pageNavigation";
import { PurchaseReceiptDetailFacts } from "./PurchaseReceiptDetailPresentation";

export const PURCHASE_RECEIPT_VIEW_PAGE = "purchase-receipt-view";
type Row = Record<string, unknown>;
type ReceiptDetail = Row & { id: string; code: string; status: string; lines?: Row[] };
type Result = { receipt: ReceiptDetail } | { error: string };

const noValue = "—";
const receiptLineWidths = [105, 98, 230, 112, 112, 78, 68, 68, 108, 170];
const quantity = (amount: unknown, unit: unknown) => amount == null ? noValue
  : [formatCell(amount, "number"), typeof unit === "string" ? unit : ""].filter(Boolean).join(" ");
const text = (value: unknown) => value == null || value === "" ? noValue : formatCell(value, "text");

/** Posted receipt readback uses the existing receipt detail API, not the linked order. */
export default function PurchaseReceiptViewPage({ token }: { token: string }) {
  const { id } = usePageParams(PURCHASE_RECEIPT_VIEW_PAGE);
  return <ReceiptRecord key={token + ":" + id} id={id} token={token} />;
}

function ReceiptRecord({ id, token }: { id?: string; token: string }) {
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void api<ReceiptDetail>("/api/purchasing/receipts/" + encodeURIComponent(id), token, { signal: controller.signal })
      .then((receipt) => {
        if (!controller.signal.aborted) setResult(receipt?.id?.toLowerCase() === id.toLowerCase()
          ? { receipt } : { error: "Mal kabul bulunamadı." });
      }, (failure: unknown) => {
        if (!controller.signal.aborted) setResult({ error: failure instanceof Error ? failure.message : "Mal kabul yüklenemedi." });
      });
    return () => controller.abort();
  }, [id, token]);
  const receipt = result && "receipt" in result ? result.receipt : undefined;
  const error = result && "error" in result ? result.error : undefined;
  const invoice = receipt?.invoice as { id?: string; code?: string } | null | undefined;
  const orderId = typeof receipt?.purchaseOrderId === "string" ? receipt.purchaseOrderId : "";
  const related = (page: string, recordId: string) => openWorkspacePage({
    page, params: { id: recordId }, replace: false, from: PURCHASE_RECEIPT_VIEW_PAGE,
  });
  const lines = receipt?.lines ?? [];

  return <DocumentSurface variant="detail" compactHeading className="purchase-receipt-page" title="Mal kabul" code={receipt?.code}
    status={receipt ? purchaseReceiptStatus(receipt.status) : undefined}
    onClose={() => requestClosePage(PURCHASE_RECEIPT_VIEW_PAGE)}>
    {!id ? <p role="status">Görüntülemek için Mal Kabulleri listesinden bir belge seçin.</p> : <>
      <PurchaseReceiptDetailFacts receipt={receipt} pending={!result} error={error}
        onOrder={orderId ? () => related("purchase-order-document", orderId) : undefined}
        onInvoice={invoice?.id ? () => related("purchase-invoice-view", invoice.id!) : undefined} />
      {receipt && <DetailSection title="Satırlar" count={lines.length}>
        <div className="dd-lines-wrap nx-record-grid-frame tenant-page-embedded-grid">
          <AdvancedDataGrid gridId="purchase-receipt-document-lines" className="dd-lines" aria-label="Mal kabul satırları"
            embedded stretchDocumentColumns initialColumnWidths={receiptLineWidths} fixedPageSize={Math.max(1, lines.length)} hideFooter
            hideExport hideExportCommand hidePivot enableRowSelection={false}>
            <thead><tr>
              <th className="dd-num">Sipariş satırı</th><th>Stok kodu</th><th>Stok adı</th><th className="dd-num">Kabul miktarı</th>
              <th className="dd-num">Girilen miktar</th><th>Bedelsiz</th><th className="dd-num">İsk. %</th>
              <th className="dd-num">KDV %</th><th className="dd-num">Tutar</th><th>Maliyet</th>
            </tr></thead>
            <tbody>
              {lines.map((line, index) => <tr key={String(line.orderLineNumber ?? index)}>
                <td className="dd-num">{text(line.orderLineNumber)}</td><td>{text(line.stockCode)}</td><td title={text(line.stockName)}>{text(line.stockName)}</td>
                <td className="dd-num">{quantity(line.quantity, line.unitCode)}</td>
                <td className="dd-num">{quantity(line.enteredQuantity, line.enteredUnitCode)}</td>
                <td>{line.isFreeOfCharge === true ? "Bedelsiz" : noValue}</td>
                <td className="dd-num">{line.discountPercent == null ? noValue : formatCell(line.discountPercent, "number")}</td>
                <td className="dd-num">{line.vatPercent == null ? noValue : formatCell(line.vatPercent, "number")}</td>
                <td className="dd-num">{line.lineNetAmount == null ? noValue : formatCell(line.lineNetAmount, "money")}</td>
                <td title={line.costPending === true ? "Fatura bekliyor (geçici maliyet)" : undefined}>{line.costPending === true ? "Fatura bekliyor (geçici maliyet)" : noValue}</td>
              </tr>)}
              {!lines.length && <tr><td colSpan={10} className="dd-empty">Satır yok.</td></tr>}
            </tbody>
          </AdvancedDataGrid>
        </div>
      </DetailSection>}
    </>}
  </DocumentSurface>;
}
