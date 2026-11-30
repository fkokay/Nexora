import type { PurchaseInvoiceDetail, PurchaseInvoiceSummary } from "../erp-types";
import { StatusTag } from "../list-page/StatusTag";
import { PanelFrame, type SalesPanelControls } from "../sales/components/SalesListPanels";
import {
  SalesListDetailEmpty,
  SalesPanelLines,
  SalesPanelLinesPreview,
  SalesPanelRows,
  SalesPanelSection,
  panelMoney,
} from "../sales/components/SalesListDetailPanel";
import { purchaseInvoiceStatus } from "../document-page/documentStatus";
import { purchaseInvoiceListTag, purchaseInvoiceOverdueDays } from "./purchaseInvoiceStatus";

const date = (value: string | null | undefined) => (value ? value.slice(0, 10).split("-").reverse().join(".") : "—");
const paymentMethods: Record<string, string> = { Cash: "Nakit", "Bank transfer": "Havale / EFT", Card: "Kart", Check: "Çek" };
const TABS = [
  { id: "summary", label: "Özet" },
  { id: "lines", label: "Satırlar" },
  { id: "payments", label: "Ödemeler" },
];

export function PurchaseInvoiceListPanelEmpty() {
  return <SalesListDetailEmpty label="Alış faturası özeti" text="Özetini görmek için listeden bir alış faturası seçin." />;
}

/**
 * Right-hand panel of Satınalma Faturaları (taslak 07 ".det"): the document status and, beside it, the payment state;
 * Özet (Genel toplam, Kalan, Ödenen, Vade), the chain sipariş → mal kabul → fatura from the row's codes, the first
 * lines; Satırlar and Ödemeler from the invoice detail.
 */
export function PurchaseInvoiceListPanel({
  row,
  today,
  ...controls
}: SalesPanelControls<PurchaseInvoiceDetail> & { row: PurchaseInvoiceSummary; today: string }) {
  const tag = purchaseInvoiceListTag(row, today);
  const overdue = purchaseInvoiceOverdueDays(row, today);
  return (
    <PanelFrame
      {...controls}
      label="Alış faturası özeti"
      code={row.code}
      title={row.supplierName}
      tags={
        tag.key === "voided" ? (
          <StatusTag tone="off">{tag.label}</StatusTag>
        ) : (
          <>
            <StatusTag tone="info">{purchaseInvoiceStatus(row.status).label}</StatusTag>
            {tag.key !== "posted" && (
              <>
                {" "}
                <StatusTag tone={tag.tone}>{tag.key === "overdue" ? `${tag.label} · ${overdue} gün` : tag.label}</StatusTag>
              </>
            )}
          </>
        )
      }
      tabs={TABS}
      kind="Alış faturası"
      panelSummary={(detail) => ({
        metrics: [
          { label: "Genel toplam", value: panelMoney(detail.grandTotal, detail.currencyCode) },
          { label: "Kalan", value: detail.status === "Posted" ? panelMoney(detail.outstandingAmount, detail.currencyCode) : "—", tone: overdue > 0 ? "bad" : "default" },
        ],
        facts: [
          { label: "Fatura tarihi", value: date(detail.invoiceDate) },
          { label: "Vade tarihi", value: date(detail.dueDate) },
          { label: "Ödenen", value: panelMoney(detail.paidAmount, detail.currencyCode) },
          { label: "KDV", value: panelMoney(detail.taxTotal, detail.currencyCode) },
        ],
        related: [
          ...(row.purchaseOrderCode ? [{ label: "Satınalma siparişi", code: row.purchaseOrderCode, disabled: true }] : []),
          ...(row.receiptCode ? [{ label: "Mal kabul", code: row.receiptCode, disabled: true }] : []),
          ...(Array.isArray(detail.payments) && detail.payments.length
            ? detail.payments.map((payment) => ({ label: "Ödeme", code: payment.code, disabled: true }))
            : [{ label: "Ödeme", code: "—", disabled: true }]),
        ],
      })}
      render={(tab, detail, showTab) => {
        const money = (value: number) => panelMoney(value, detail.currencyCode);
        const lines = (Array.isArray(detail.lines) ? detail.lines : []).map((line) => ({ key: line.id, ...line }));
        if (tab === "lines") return <SalesPanelLines currency={detail.currencyCode} lines={lines} />;
        if (tab === "payments") {
          const payments = Array.isArray(detail.payments) ? detail.payments : [];
          return (
            <>
              <SalesPanelSection title="Ödemeler">
                <SalesPanelRows
                  empty="Henüz ödeme yok."
                  rows={payments.map((payment) => ({
                    key: payment.id,
                    label: <span className="nx-code">{payment.code}</span>,
                    meta: (
                      <>
                        <span>{date(payment.paymentDate)}</span> · <span>{paymentMethods[payment.paymentMethod] ?? payment.paymentMethod}</span>
                        {payment.status !== "Posted" && (
                          <>
                            {" "}
                            · <span>İptal</span>
                          </>
                        )}
                      </>
                    ),
                    value: panelMoney(payment.amount, payment.currencyCode),
                  }))}
                />
              </SalesPanelSection>
            </>
          );
        }
        return (
          <>
            <SalesPanelLinesPreview lines={lines} currency={detail.currencyCode} onShowAll={() => showTab("lines")} />
          </>
        );
      }}
    />
  );
}
