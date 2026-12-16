import { useEffect, useState } from "react";
import AdvancedDataGrid from "../AdvancedDataGrid";
import { DetailSection, formatDate } from "../document-detail/DocumentDetailLayout";
import { purchaseInvoiceStatus, purchaseReceiptStatus } from "../document-page/documentStatus";
import { api } from "../erpApi";
import type { PurchaseOrderDetail, PurchaseReceipt } from "../erp-types";
import { openWorkspacePage } from "../pageNavigation";
import { DocumentStatusBadge } from "../document-page/DocumentStatusBadge";

function isReceipt(value: unknown): value is PurchaseReceipt {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<PurchaseReceipt>;
  return typeof entry.id === "string" && typeof entry.code === "string" && typeof entry.receiptDate === "string";
}

/** Standard sipariş belgesinin sunucuda doğrulanmış mal kabulleri ve alış faturaları. */
export function PurchaseOrderRelatedDocuments({ orderId, token, receipts }: {
  orderId: string;
  token: string;
  receipts?: unknown[];
}) {
  const [remote, setRemote] = useState<{ orderId: string; receipts?: PurchaseReceipt[]; error?: string } | null>(null);
  useEffect(() => {
    if (receipts !== undefined) return;
    const controller = new AbortController();
    void api<PurchaseOrderDetail>("/api/purchasing/orders/" + encodeURIComponent(orderId), token, { signal: controller.signal })
      .then((order) => {
        if (!controller.signal.aborted) setRemote({ orderId, receipts: order.receipts ?? [] });
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setRemote({ orderId, error: cause instanceof Error ? cause.message : "Bağlı belgeler yüklenemedi." });
      });
    return () => controller.abort();
  }, [orderId, receipts, token]);

  const actual = remote?.orderId === orderId ? remote : null;
  const rows = receipts?.filter(isReceipt) ?? actual?.receipts ?? [];
  if (receipts === undefined && !actual) return <p role="status" className="dd-empty">Bağlı belgeler yükleniyor…</p>;
  if (receipts === undefined && actual?.error) return <p role="alert" className="alert inline-alert">{actual.error}</p>;
  const open = (type: "receipt" | "invoice", id: string) => {
    if (type === "receipt") {
      openWorkspacePage({ page: "sales-purchase-receipts", params: { receiptId: id }, legacy: true, replace: false, from: "purchase-order-document" });
    } else {
      openWorkspacePage({ page: "purchase-invoice-view", params: { id }, replace: false, from: "purchase-order-document" });
    }
  };
  return (
    <DetailSection title="Mal kabuller ve alış faturaları" count={rows.length}>
      <div className="nx-record-grid-frame dd-lines-wrap">
        <AdvancedDataGrid gridId="purchase-order-related-documents" className="dd-lines" aria-label="Mal kabuller ve alış faturaları"
          key={orderId} embedded workspaceSettings clientWorkspaceFooter={{}}
          hideExport hideExportCommand hidePivot enableRowSelection={false}>
          <thead><tr><th>Mal kabul no</th><th>Tarih</th><th>Depo</th><th>Durum</th><th>Alış faturası</th></tr></thead>
          <tbody>
            {rows.map((receipt) => {
              const status = purchaseReceiptStatus(receipt.status);
              return <tr key={receipt.id}>
                <td><button type="button" className="link-button" onClick={() => open("receipt", receipt.id)}>{receipt.code}</button></td>
                <td>{formatDate(receipt.receiptDate)}</td>
                <td>{receipt.warehouseName || "—"}</td>
                <td><DocumentStatusBadge status={status} /></td>
                <td>{receipt.invoice?.id ? <>
                  <button type="button" className="link-button" onClick={() => open("invoice", receipt.invoice!.id)}>{receipt.invoice.code}</button>
                  {" "}<DocumentStatusBadge status={purchaseInvoiceStatus(receipt.invoice.status)} />
                </> : "—"}</td>
              </tr>;
            })}
            {rows.length === 0 && <tr><td className="table-empty" colSpan={5}>Henüz mal kabul yok.</td></tr>}
          </tbody>
        </AdvancedDataGrid>
      </div>
    </DetailSection>
  );
}
