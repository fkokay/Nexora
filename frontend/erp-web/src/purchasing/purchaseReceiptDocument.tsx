import AdvancedDataGrid from "../AdvancedDataGrid";
import { useState } from "react";
import type * as AppTypes from "../erp-types";
import { DocumentSurface } from "../document-page/DocumentSurface";
import { DocumentStatusFlow } from "../document-page/DocumentStatusFlow";
import { purchaseOrderStatus, purchaseReceiptStatus, purchaseInvoiceStatus } from "../document-page/documentStatus";
import {
  DetailChain,
  DetailContext,
  DetailKeyValues,
  DetailTiles,
  DetailInfoGrid,
  DetailLinesHead,
  formatDate,
  formatQuantity,
  type DetailChainItem,
} from "../document-detail/DocumentDetailLayout";
import { StatusTag } from "../list-page/StatusTag";
import {
  SalesListDetailEmpty,
  SalesListDetailPanel,
  SalesPanelRows,
} from "../sales/components/SalesListDetailPanel";
import { SALES_DETAIL_HINTS, SalesFooterStatus, SalesLinesMeta } from "../sales/salesDocumentDetail";
import { headerTotals, priceDraftFrom, type DeliveryHeaderPricing } from "../delivery-pricing/deliveryPricing";
import { FreeTag, priceHeadCells, priceReadCells, PricingStateTag, PricingTotalsCards, ReceiptCostTag } from "../delivery-pricing/DeliveryPricingCells";

/*
 * Mal kabulleri (taslak 07 / 02): listenin sağ paneli ve kayıtlı mal kabulün belge ekranı. Liste satırında satır ve
 * fatura bilgisi yoktur; ikisi de bugünkü gibi bağlı siparişin ayrıntısından (`/api/purchasing/orders/{id}`, mal kabul
 * satırları ve faturası dahil) okunur.
 */

/** A row of `GET /api/purchasing/receipts/` (no lines, no invoice). */
export type PurchaseReceiptRow = {
  id: string;
  code: string;
  purchaseOrderId: string;
  purchaseOrderCode: string;
  warehouseId: string;
  warehouseName: string;
  receiptDate: string;
  status: "Posted" | "Voided";
  lineCount: number;
  createdAt: string;
} & DeliveryHeaderPricing;

type OrderDetail = AppTypes.PurchaseOrderDetail;
type Receipt = AppTypes.PurchaseReceipt;

/** The receipt inside its order's detail answer. */
export const receiptOfOrder = (order: OrderDetail | null, id: string): Receipt | null =>
  order?.receipts?.find((receipt) => receipt.id === id) ?? null;

/** List / panel tag: Kabul edildi ok, İptal off. */
export function purchaseReceiptTag(status: string) {
  return <StatusTag tone={status === "Posted" ? "ok" : "off"}>{purchaseReceiptStatus(status).label}</StatusTag>;
}

/** Mal kabul: Kabul edildi; İptal akış dışı son durum (mal kabulün Taslak durumu yoktur). */
export function PurchaseReceiptFlow({ status }: { status: string }) {
  return (
    <DocumentStatusFlow
      steps={[{ key: "Posted", label: purchaseReceiptStatus("Posted").label }]}
      current={status}
      terminal={{ key: "Voided", label: purchaseReceiptStatus("Voided").label }}
    />
  );
}

const quantityOf = (line: { quantity: number; unitCode: string }) => `${formatQuantity(line.quantity)} ${line.unitCode}`;

const PANEL_TABS = [
  { id: "summary", label: "Özet" },
  { id: "lines", label: "Satırlar" },
];

/** Right-hand panel of the receipt list: order, warehouse, invoice link, chain and lines. */
export function PurchaseReceiptListPanel({
  row,
  order,
  error,
  onOpen,
  openDisabled,
  onClose,
  takeFocus,
}: {
  row: PurchaseReceiptRow;
  /** Detail of the row's order (null while loading). */
  order: OrderDetail | null;
  error: string;
  onOpen: () => void;
  openDisabled?: boolean;
  onClose: () => void;
  takeFocus: () => boolean;
}) {
  const [tab, setTab] = useState("summary");
  const receipt = receiptOfOrder(order, row.id);
  const invoice = receipt?.invoice ?? null;
  const lines = receipt?.lines ?? [];
  const units = new Set(lines.map((line) => line.unitCode));
  const sameUnit = lines.length > 0 && units.size === 1;
  return (
    <SalesListDetailPanel
      label="Mal kabul özeti"
      kind="Mal kabul"
      code={row.code}
      title={order?.supplierName ?? ""}
      tags={purchaseReceiptTag(row.status)}
      tabs={PANEL_TABS}
      tab={tab}
      onTabChange={setTab}
      onOpen={onOpen}
      openDisabled={openDisabled}
      onClose={onClose}
      takeFocus={takeFocus}
      loading={!order && !error}
      error={error}
      metrics={[
        { label: "Satır", value: row.lineCount, unit: "kalem" },
        ...(sameUnit ? [{ label: "Miktar", value: formatQuantity(lines.reduce((sum, line) => sum + line.quantity, 0)), unit: lines[0].unitCode }] : []),
      ]}
      facts={[
        { label: "Kabul tarihi", value: formatDate(row.receiptDate) },
        { label: "Depo", value: row.warehouseName },
      ]}
      relatedLabel="Belge zinciri"
      related={[
        { label: "Satınalma siparişi", code: row.purchaseOrderCode, disabled: true },
        ...(invoice ? [{ label: "Alış faturası", code: invoice.code, disabled: true }] : [{ label: "Alış faturası", code: "—", disabled: true }]),
      ]}
    >
      {order &&
        (tab === "lines" ? (
          <SalesPanelRows
            empty="Satır yok."
            rows={(receipt?.lines ?? []).map((line, index) => ({
              key: `${line.orderLineNumber}-${index}`,
              label: line.isFreeOfCharge ? <>{line.stockName} <FreeTag /></> : line.stockName,
              meta: <span className="nx-code">{line.stockCode}</span>,
              value: quantityOf(line),
            }))}
          />
        ) : (
          <>
          </>
        ))}
    </SalesListDetailPanel>
  );
}

export function PurchaseReceiptListPanelEmpty() {
  return <SalesListDetailEmpty label="Mal kabul özeti" text="Özetini görmek için listeden bir mal kabul seçin." />;
}

/**
 * Kayıtlı mal kabulün belge ekranı (taslak 02): Kabul edildi / İptal akışı, üst bilgiler, satırlar ve bağlam
 * panelinde sipariş → mal kabul → alış faturası zinciri. "Alış faturasını aç" İşlemler menüsündedir (sayfa bağlar).
 */
export function PurchaseReceiptDocument({
  order,
  receipt,
  onClose,
  onOpenInvoice,
}: {
  order: OrderDetail;
  receipt: Receipt;
  onClose: () => void;
  onOpenInvoice: (invoiceId: string) => void;
}) {
  const lines = receipt.lines ?? [];
  const invoice = receipt.invoice;
  // Taslak 20: price columns once the server sends line prices (or a line is Bedelsiz).
  const showPrices = lines.some((line) => line.unitPrice !== undefined || line.isFreeOfCharge);
  const chain: DetailChainItem[] = [
    { key: "order", code: order.code, label: "Satınalma siparişi", status: purchaseOrderStatus(order.status) },
    { key: "self", code: receipt.code, label: "Bu mal kabul", kind: "Mal kabul", current: true, status: purchaseReceiptStatus(receipt.status) },
    ...(invoice
      ? [{ key: "invoice", code: invoice.code, label: "Alış faturası", status: purchaseInvoiceStatus(invoice.status), onOpen: () => onOpenInvoice(invoice.id) }]
      : []),
  ];
  return (
    <DocumentSurface
      variant="detail"
      title="Mal kabul"
      code={receipt.code}
      subtitle={order.supplierName}
      status={purchaseReceiptStatus(receipt.status)}
      meta={<span>{formatDate(receipt.receiptDate)}</span>}
      statusFlow={<PurchaseReceiptFlow status={receipt.status} />}
      onClose={onClose}
      aside={
        <>
          <DetailContext title="Belge zinciri">
            <DetailChain items={chain} />
          </DetailContext>
          <DetailContext title="Tedarikçi ve depo özeti">
            <DetailTiles items={[
              { label: "Satır", value: lines.length },
              ...(receipt.pricedGrandTotal != null ? [{ label: "Fiyatlı toplam", value: `${receipt.pricedGrandTotal.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${receipt.currencyCode ?? ""}`.trim() }] : []),
            ]} />
            <DetailKeyValues items={[{ label: "Tedarikçi", value: order.supplierName }, { label: "Depo", value: receipt.warehouseName }]} />
          </DetailContext>
        </>
      }
      hints={SALES_DETAIL_HINTS}
      footerStatus={<SalesFooterStatus lines={lines.length} />}
    >
      <div className="dd-box">
        <DetailInfoGrid
          label="Mal kabul bilgileri"
          items={[
            { label: "Tedarikçi", value: order.supplierName },
            { label: "Kabul tarihi", value: formatDate(receipt.receiptDate) },
            ...(receipt.currencyCode ? [{ label: "Döviz", value: receipt.currencyCode }] : []),
            { label: "Satınalma siparişi", value: order.code },
            { label: "Depo", value: receipt.warehouseName },
            {
              label: "Alış faturası",
              value: invoice ? invoice.code : receipt.status === "Posted" ? "Henüz faturalanmadı" : "—",
            },
            ...(receipt.pricingState && receipt.pricingState !== "Priced"
              ? [{ label: "Fiyat durumu", value: <PricingStateTag state={receipt.pricingState} /> }]
              : []),
          ]}
        />
      </div>
      <div className="dd-box">
        <DetailLinesHead title="Satırlar" meta={<SalesLinesMeta lines={lines.length} extra={receipt.warehouseName} />} />
        <div className="dd-lines-wrap nx-record-grid-frame tenant-page-embedded-grid">
          <AdvancedDataGrid className="dd-lines" embedded stretchDocumentColumns workspaceSettings clientWorkspaceFooter={{}} hideExport hideExportCommand hidePivot enableRowSelection={false} gridId={showPrices ? "purchase-receipt-detail-lines-priced" : "purchase-receipt-detail-lines"} key={receipt.id} aria-label="Mal kabul satırları">
            <thead>
              <tr>
                <th className="dd-ix">#</th>
                <th>Stok kartı</th>
                <th className="dd-num">Sipariş satırı</th>
                <th className="dd-num">Kabul miktarı</th>
                {showPrices && [...priceHeadCells(), <th key="cost">Stok maliyeti</th>]}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr key={`${line.orderLineNumber}-${index}`} className={line.isFreeOfCharge ? "dp-free-row" : undefined}>
                  <td className="dd-ix">{index + 1}</td>
                  <td className="dd-stock">
                    <b>{line.stockCode}{line.isFreeOfCharge && <> <FreeTag /></>}</b>
                    <small>{line.stockName}</small>
                  </td>
                  <td className="dd-num">{line.orderLineNumber}</td>
                  <td className="dd-num">{quantityOf(line)}</td>
                  {showPrices && [...priceReadCells({ line }), <td key="cost">
                        {/* A free / unpriced line carries a provisional cost until its purchase invoice is posted (server CostPending). */}
                        <ReceiptCostTag price={priceDraftFrom(line)} unitCode={line.enteredUnitCode ?? line.unitCode} pending={line.costPending ?? (!!line.isFreeOfCharge && !invoice)} />
                      </td>]}
                </tr>
              ))}
              {lines.length === 0 && (
                <tr>
                  <td colSpan={showPrices ? 10 : 4} className="dd-empty">Satır yok.</td>
                </tr>
              )}
            </tbody>
          </AdvancedDataGrid>
        </div>
        {showPrices && receipt.pricingState && (
          <PricingTotalsCards totals={headerTotals(receipt)} currency={receipt.currencyCode ?? order.currencyCode} label="Mal kabul fiyat toplamları" />
        )}
      </div>
    </DocumentSurface>
  );
}
