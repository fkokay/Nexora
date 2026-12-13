import { Check, CircleSlash } from "lucide-react";
import { formatCell } from "../custom-page/cellFormat";
import "./purchase-receipt-detail.css";

type ReceiptRow = Record<string, unknown>;

/** Readable initial columns for the existing shared grid; stored user widths still win. */
export const PURCHASE_RECEIPT_LINE_WIDTHS: Record<string, number> = {
  orderLineNumber: 98, stockCode: 112, stockName: 228, quantity: 118, enteredQuantity: 118,
  isFreeOfCharge: 85, discountPercent: 74, vatPercent: 74, lineNetAmount: 100, costPending: 112,
};

const presentText = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : "";

export function PurchaseReceiptDetailTitle({ code }: { code: unknown }) {
  const label = presentText(code);
  return <>Mal kabul{label && <><span className="receipt-detail-title-separator"> · </span><span className="receipt-detail-code">{label}</span></>}</>;
}

export function PurchaseReceiptDetailStatus({ status }: { status: unknown }) {
  if (status !== "Posted" && status !== "Voided") return null;
  const Icon = status === "Posted" ? Check : CircleSlash;
  return <span className="receipt-detail-status" data-voided={status === "Voided" || undefined}>
    <Icon size={14} aria-hidden="true" />{status === "Posted" ? "Kabul edildi" : "İptal"}
  </span>;
}

/** No repeat of the receipt identity or status, and absent relations are not drawn as a document chain. */
export function PurchaseReceiptDetailFacts({ receipt, pending, error }: { receipt?: ReceiptRow; pending: boolean; error?: string }) {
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
    <div><dt>Sipariş</dt><dd className={orderCode ? undefined : "receipt-detail-muted"}>{orderCode || (hasOrder ? "Bağlı siparişin numarası yok" : "Bağlı sipariş yok")}</dd></div>
    <div><dt>Alış faturası</dt><dd className={invoiceCode ? undefined : "receipt-detail-muted"}>
      {invoiceCode || (receipt.status === "Posted" ? "Henüz faturalanmadı." : "—")}
    </dd></div>
    <div className="receipt-detail-amount"><dt>Fatura tutarı</dt><dd>{money !== "—" && currency ? money + " " + currency : money}</dd></div>
  </dl>;
}
