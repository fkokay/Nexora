
import { formatCell } from "../custom-page/cellFormat";
import "./purchase-receipt-detail.css";

type ReceiptRow = Record<string, unknown>;

const presentText = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : "";

/** No repeat of the receipt identity or status, and absent relations are not drawn as a document chain. */
export function PurchaseReceiptDetailFacts({ receipt, pending, error, onOrder, onInvoice }: { receipt?: ReceiptRow; pending: boolean; error?: string; onOrder?: () => void; onInvoice?: () => void }) {
  if (!receipt) return <p className="receipt-detail-message" role={error ? "alert" : "status"}>
    {error || (pending ? "Mal kabul yükleniyor…" : "Mal kabul bulunamadı.")}
  </p>;
  const invoice = receipt.invoice && typeof receipt.invoice === "object" && !Array.isArray(receipt.invoice)
    ? receipt.invoice as ReceiptRow : undefined;
  const orderCode = presentText(receipt.purchaseOrderCode);
  const hasOrder = !!presentText(receipt.purchaseOrderId);
  const invoiceCode = presentText(invoice?.code);
  const currency = presentText(invoice?.currencyCode);
  const money = formatCell(invoice?.grandTotal, "money");
  return <dl className="receipt-detail-facts">
    <div><dt>Tedarikçi</dt><dd>{formatCell(receipt.supplierName, "text")}</dd></div>
    <div><dt>Depo</dt><dd>{formatCell(receipt.warehouseName, "text")}</dd></div>
    <div><dt>Kabul tarihi</dt><dd>{formatCell(receipt.receiptDate, "date")}</dd></div>
    <div><dt>Sipariş</dt><dd className={orderCode ? undefined : "receipt-detail-muted"}>{orderCode && onOrder ? <button type="button" className="link-button" onClick={onOrder}>{orderCode}</button> : orderCode || (hasOrder ? "Bağlı siparişin numarası yok" : "Bağlı sipariş yok")}</dd></div>
    <div><dt>Alış faturası</dt><dd className={invoiceCode ? undefined : "receipt-detail-muted"}>
      {invoiceCode && onInvoice ? <button type="button" className="link-button" onClick={onInvoice}>{invoiceCode}</button> : invoiceCode || (receipt.status === "Posted" ? "Henüz faturalanmadı." : "—")}
    </dd></div>
    <div className="receipt-detail-amount"><dt>Fatura tutarı</dt><dd>{money !== "—" && currency ? money + " " + currency : money}</dd></div>
  </dl>;
}
