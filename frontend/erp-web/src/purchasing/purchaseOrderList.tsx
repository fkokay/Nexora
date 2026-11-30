import { useState, type ReactNode } from "react";
import { AlertTriangle, CircleDollarSign, Truck } from "lucide-react";
import type { PurchaseOrderDetail, PurchaseOrderSummary } from "../erp-types";
import { DocumentStatusFlow, type DocumentFlowStep } from "../document-page/DocumentStatusFlow";
import { purchaseOrderStatus } from "../document-page/documentStatus";
import { StatusTag, type StatusTagTone } from "../list-page/StatusTag";
import type { SummaryCard } from "../list-page/ListSummaryCards";
import { pageAmount, pageAmountHint } from "../sales/components/SalesListFooter";
import "./purchaseRequestList.css";
import {
  SalesListDetailEmpty,
  SalesListDetailPanel,
  SalesPanelRows,
  panelMoney,
} from "../sales/components/SalesListDetailPanel";

/*
 * Satınalma siparişleri (Faz 4, taslak 07): liste durum etiketi (Gecikmiş beklenen teslim tarihinden türetilir),
 * sipariş belgesinin durum akışı ve liste sağ paneli. Panel, sayfanın zaten getirdiği sipariş detayını kullanır.
 */

const tones: Record<string, StatusTagTone> = {
  PendingApproval: "warn",
  Open: "info",
  PartiallyReceived: "warn",
  Received: "ok",
  Cancelled: "off",
  Rejected: "off",
};

/** Mal bekleyen (açık / kısmen alınmış) sipariş, beklenen teslim tarihi bugünden önceyse gecikmiştir. */
export function isPurchaseOrderOverdue(order: { status: string; expectedReceiptDate: string | null }, today: string) {
  return (order.status === "Open" || order.status === "PartiallyReceived") && !!order.expectedReceiptDate && order.expectedReceiptDate < today;
}

/**
 * Sipariş listesi etiketi, tek etiket: Gecikmiş (kırmızı) önce gelir; sonra Onay bekliyor (turuncu), Açık (mavi),
 * Kısmen alındı (turuncu), Tam alındı (yeşil), İptal / Reddedildi (gri).
 */
export function purchaseOrderListTag(status: string, overdue = false): { tone: StatusTagTone; label: string } {
  if (overdue) return { tone: "bad", label: "Gecikmiş" };
  return { tone: tones[status] ?? "off", label: purchaseOrderStatus(status).label };
}

/** Status cell of the order list. */
export function PurchaseOrderTag({ status, overdue }: { status: string; overdue: boolean }) {
  const tag = purchaseOrderListTag(status, overdue);
  return <StatusTag tone={tag.tone}>{tag.label}</StatusTag>;
}

const step = (key: string): DocumentFlowStep => ({ key, label: purchaseOrderStatus(key).label });

/** Sipariş: Onay bekliyor → Açık → Kısmen alındı → Tam alındı; İptal ya da Reddedildi akış dışı son durum. */
export function PurchaseOrderFlow({ status }: { status?: string }) {
  return (
    <DocumentStatusFlow
      steps={["PendingApproval", "Open", "PartiallyReceived", "Received"].map(step)}
      current={status}
      terminal={status === "Rejected" ? step("Rejected") : step("Cancelled")}
    />
  );
}

/**
 * Varsayılan sütun genişlikleri (kiracı genişliği olmayan alanlar): onay kutusu ve satır menüsüyle 1440'ta panel
 * kapalıyken, 1720'de panel açıkken yatay kaydırma olmadan sığar.
 */
export const PURCHASE_ORDER_LIST_WIDTHS: Record<string, number> = {
  code: 170, supplierName: 250, receivedProgress: 140, grandTotal: 140, status: 120, orderDate: 100,
  expectedReceiptDate: 110, targetWarehouseCode: 100, lineCount: 60, currencyCode: 70, actions: 56,
};

/**
 * Özet kartları, görünen sayfadan ("bu sayfa"): sipariş tutarı (iptal / ret hariç; farklı para birimleri toplanmaz),
 * mal bekleyen (Açık + Kısmen alındı) ve gecikmiş. Gecikmiş kartı mevcut Gecikmiş çipiyle süzer.
 */
export function purchaseOrderSummaryCards(
  rows: Array<{ status: string; grandTotal: number; currencyCode: string; expectedReceiptDate: string | null }>,
  today: string,
  loading: boolean,
  overdueFilter: boolean,
  onOverdueFilter: () => void,
): SummaryCard[] {
  const count = (value: number) => (loading ? "—" : value.toLocaleString("tr-TR"));
  const counted = rows.filter((row) => row.status !== "Cancelled" && row.status !== "Rejected");
  const pageHint: ReactNode = <span>bu sayfa</span>;
  return [
    {
      id: "order-total",
      label: "Sipariş tutarı",
      value: loading ? "—" : (pageAmount(counted) ?? "—"),
      icon: CircleDollarSign,
      hint: pageAmountHint(counted, <span>bu sayfa · iptaller hariç</span>),
    },
    {
      id: "order-waiting",
      label: "Mal bekleyen",
      value: count(rows.filter((row) => row.status === "Open" || row.status === "PartiallyReceived").length),
      icon: Truck,
      tone: "warn",
      hint: pageHint,
    },
    {
      id: "order-overdue",
      label: "Gecikmiş",
      value: count(rows.filter((row) => isPurchaseOrderOverdue(row, today)).length),
      icon: AlertTriangle,
      tone: "bad",
      hint: pageHint,
      filterActive: overdueFilter,
      onFilter: onOverdueFilter,
    },
  ];
}

/** Right-aligned `tabular-nums` columns of the order list. */
export const PURCHASE_ORDER_NUMBER_FIELDS: ReadonlySet<string> = new Set(["grandTotal", "lineCount", "receivedProgress"]);

/** Monospace document number columns (`nx-code`), as in the other Satış / Satınalma lists. */
export const PURCHASE_ORDER_CODE_FIELDS: ReadonlySet<string> = new Set(["code"]);

const date = (value: string | null | undefined) => (value ? value.slice(0, 10).split("-").reverse().join(".") : "—");
const quantity = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
type PanelProps = {
  row: PurchaseOrderSummary;
  /** The order's detail (the page's order cache); null while loading or after an error. */
  detail: PurchaseOrderDetail | null;
  error: string;
  overdue: boolean;
  warehouseName?: string;
  onOpen: () => void;
  openDisabled?: boolean;
  onClose: () => void;
  takeFocus: () => boolean;
};

/** Sağ panel: tutarlar, tarihler, hedef depo, mal kabul ve fatura sayıları, belge zinciri ve satırların alınan miktarı. */
export function PurchaseOrderListPanel({ row, detail, error, overdue, warehouseName, onOpen, openDisabled, onClose, takeFocus }: PanelProps) {
  const [tab, setTab] = useState("summary");
  const tag = purchaseOrderListTag(row.status, overdue);
  const receipts = Array.isArray(detail?.receipts) ? detail.receipts : [];
  const lines = Array.isArray(detail?.lines) ? detail.lines : [];
  const sameUnit = lines.length > 0 && new Set(lines.map((line) => line.unitCode)).size === 1;
  const totalQuantity = sameUnit ? lines.reduce((sum, line) => sum + line.quantity, 0) : 0;
  const receivedQuantity = sameUnit ? lines.reduce((sum, line) => sum + line.receivedQuantity, 0) : 0;
  const receivedPercent = totalQuantity > 0 ? Math.round((receivedQuantity / totalQuantity) * 100) : null;
  return (
    <SalesListDetailPanel
      label="Satınalma siparişi özeti"
      kind="Satınalma siparişi"
      code={row.code}
      title={row.supplierName}
      tags={<StatusTag tone={tag.tone}>{tag.label}</StatusTag>}
      tabs={[
        { id: "summary", label: "Özet" },
        { id: "lines", label: "Satırlar" },
      ]}
      tab={tab}
      onTabChange={setTab}
      onOpen={onOpen}
      openDisabled={openDisabled}
      onClose={onClose}
      takeFocus={takeFocus}
      loading={!detail}
      error={error}
      metrics={detail ? [
        { label: "Genel toplam", value: panelMoney(detail.grandTotal, detail.currencyCode) },
        ...(receivedPercent == null ? [] : [{ label: "Teslim alınan", value: `${receivedPercent}%` }]),
      ] : []}
      facts={detail ? [
        { label: "Sipariş tarihi", value: date(row.orderDate) },
        { label: "İstenen teslim", value: date(row.expectedReceiptDate) },
        { label: "Depo", value: warehouseName || "—" },
        { label: "KDV", value: panelMoney(detail.taxTotal, detail.currencyCode) },
      ] : []}
      relatedLabel="Belge zinciri"
      related={[
        ...receipts.flatMap((receipt) => [
          { label: "Mal kabul", code: receipt.code, disabled: true },
          ...(receipt.invoice ? [{ label: "Alış faturası", code: receipt.invoice.code, disabled: true }] : []),
        ]),
        ...(receipts.some((receipt) => receipt.status === "Posted" && !receipt.invoice) ? [{ label: "Alış faturası", code: "—", disabled: true }] : []),
      ]}
    >
      {detail &&
        (tab === "lines" ? (
          <SalesPanelRows
            empty="Satır yok."
            rows={(Array.isArray(detail.lines) ? detail.lines : []).map((line) => ({
              key: String(line.lineNumber),
              label: line.stockName,
              meta: <span className="nx-code">{line.stockCode}</span>,
              value: (
                <>
                  <span>{quantity(line.receivedQuantity)}</span> / <span>{quantity(line.quantity)}</span> <span>{line.unitCode}</span>
                </>
              ),
            }))}
          />
        ) : (
          <>
          </>
        ))}
    </SalesListDetailPanel>
  );
}

export function PurchaseOrderListEmpty() {
  return <SalesListDetailEmpty label="Satınalma siparişi özeti" text="Özetini görmek için listeden bir sipariş seçin." />;
}
