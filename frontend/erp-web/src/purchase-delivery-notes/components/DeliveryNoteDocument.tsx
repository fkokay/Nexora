import { CommercePrintButton } from "../../commerce-print/CommercePrintButton";
import { useState } from "react";
import { openWorkspacePage } from "../../pageNavigation";
import "../../purchasing/purchase-document-tabs.css";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import ScreenViewGroupHeader from "../../ScreenViewGroupHeader";
import { DocumentSurface } from "../../document-page/DocumentSurface";
import {
  DetailChain,
  DetailContext,
  DetailKeyValues,
  DetailInfoGrid,
  DetailTiles,
  DetailTabs,
  DetailLinesHead,
  formatDate,
  formatQuantity,
} from "../../document-detail/DocumentDetailLayout";
import { SALES_DETAIL_HINTS, SalesFooterStatus, SalesLinesMeta } from "../../sales/salesDocumentDetail";
import { deliveryNoteLinkStatus } from "../../purchasing/purchaseDeliveryNotePanel";
import type { Note, ScreenField } from "../types";
import { headerTotals } from "../../delivery-pricing/deliveryPricing";
import { FreeTag, PricingStateTag, PricingTotalsCards, priceHeadCells, priceReadCells } from "../../delivery-pricing/DeliveryPricingCells";

/**
 * Kayıtlı tedarikçi irsaliyesinin belge ekranı (taslak 02). İrsaliyenin durumu yoktur: durum akışı çizilmez, başlıktaki
 * etiket mal kabul bağlantısından türetilir. Satırlar kiracının `purchase-delivery-note-lines` düzeniyle çizilir.
 */
export function DeliveryNoteDocument({
  token,
  note,
  loading,
  fields,
  onClose,
}: {
  token?: string;
  note: Note;
  loading: boolean;
  fields: ScreenField[];
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"information" | "related">("information");
  const lines = note.lines ?? [];
  const openOrder = () => openWorkspacePage({ page: "purchase-order-document", params: { id: note.purchaseOrderId }, replace: false, from: "sales-purchase-delivery-notes" });
  const openReceipt = (id: string) => openWorkspacePage({ page: "sales-purchase-receipts", params: { receiptId: id }, legacy: true, replace: false, from: "sales-purchase-delivery-notes" });
  const numberFields = new Set(["orderLineNumber", "quantity"]);
  // Taslak 20: price columns once the server sends line prices (or a line is Bedelsiz).
  const showPrices = lines.some((line) => line.unitPrice !== undefined || line.isFreeOfCharge);
  return (
    <DocumentSurface compactHeading
      variant="detail"
      title="Tedarikçi irsaliyesi"
      code={note.documentNumber}
      subtitle={note.supplierName}
      status={deliveryNoteLinkStatus(note)}
      headerActions={!loading && token && <CommercePrintButton token={token} kind="purchase-delivery" data={note} />}
      meta={<span>{formatDate(note.documentDate)}</span>}
      onClose={onClose}
      aside={
        <>
          <DetailContext title="Belge zinciri">
            <DetailChain
              items={[
              { key: "order", code: note.purchaseOrderCode, label: "Satınalma siparişi" },
              { key: "self", code: note.documentNumber, label: "Bu irsaliye", kind: "Tedarikçi irsaliyesi", current: true, status: deliveryNoteLinkStatus(note) },
              ...(note.purchaseReceiptCode ? [{ key: "receipt", code: note.purchaseReceiptCode, label: "Mal kabul" }] : []),
              ]}
            />
          </DetailContext>
          <DetailContext title="Tedarikçi ve tutar özeti">
            <DetailTiles items={[
              { label: "Satır", value: loading ? note.lineCount : lines.length },
              ...(note.pricedGrandTotal != null ? [{ label: "Fiyatlı toplam", value: `${note.pricedGrandTotal.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${note.currencyCode ?? ""}`.trim() }] : []),
            ]} />
            <DetailKeyValues items={[{ label: "Tedarikçi", value: note.supplierName }]} />
          </DetailContext>
        </>
      }
      hints={SALES_DETAIL_HINTS}
      footerStatus={<SalesFooterStatus lines={loading ? note.lineCount : lines.length} />}
    >
      <DetailTabs label="İrsaliye ayrıntıları" value={tab} onChange={setTab}
        tabs={[{ key: "information", label: "İrsaliye Bilgileri" }, { key: "related", label: "İlgili Belgeler", count: note.purchaseReceiptId ? 2 : 1 }]} />
      <div className="purchase-document-tab-panel" role="tabpanel" aria-label="İrsaliye Bilgileri" hidden={tab !== "information"}>
      <div className="dd-box">
        <DetailInfoGrid
          label="İrsaliye bilgileri"
          items={[
            { label: "Tedarikçi", value: note.supplierName },
            { label: "Belge tarihi", value: formatDate(note.documentDate) },
            ...(note.currencyCode ? [{ label: "Döviz", value: note.currencyCode }] : []),
            { label: "Satınalma siparişi", value: note.purchaseOrderCode },
            { label: "Mal kabul", value: note.purchaseReceiptCode ?? "Bağlantısı yok" },
            ...(note.pricingState && note.pricingState !== "Priced"
              ? [{ label: "Fiyat durumu", value: <PricingStateTag state={note.pricingState} /> }]
              : []),
          ]}
        />
      </div>
      <div className="dd-box">
        <DetailLinesHead title="Satırlar" meta={<SalesLinesMeta lines={loading ? note.lineCount : lines.length} />} />
        {loading ? (
          <p className="dd-empty">İrsaliye ayrıntısı yükleniyor…</p>
        ) : (
          <div className="dd-grid nx-record-grid-frame">
            <AdvancedDataGrid
              className="customer-table"
              gridId="purchase-delivery-note-lines" hideSearch hideFilters hideExport hideExportCommand hidePivot clientWorkspaceFooter={{}}
              embedded workspaceSettings
              {...screenViewGridDefaults(fields)}
              enableRowSelection={false}
            >
              <thead>
                <ScreenViewGroupHeader fields={fields} />
                <tr>
                  {fields.map((field) => (
                    <th key={field.key} className={numberFields.has(field.key) ? "dd-num" : undefined}>
                      {field.label}
                    </th>
                  ))}
                  {showPrices && priceHeadCells()}
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.orderLineNumber} className={line.isFreeOfCharge ? "dp-free-row" : undefined}>
                    {fields.map((field, index) => (
                      <td key={field.key} className={numberFields.has(field.key) ? "dd-num" : undefined}>
                        {field.key === "orderLineNumber"
                          ? line.orderLineNumber
                          : `${formatQuantity(line.quantity)} ${line.unitCode}`}
                        {index === 0 && line.isFreeOfCharge && <> <FreeTag /></>}
                      </td>
                    ))}
                    {showPrices && priceReadCells({ line })}
                  </tr>
                ))}
                {lines.length === 0 && (
                  <tr>
                    <td colSpan={fields.length + (showPrices ? 5 : 0)} className="table-empty">
                      Satır ayrıntısı bulunamadı.
                    </td>
                  </tr>
                )}
              </tbody>
            </AdvancedDataGrid>
          </div>
        )}
        {!loading && showPrices && note.pricingState && (
          <PricingTotalsCards totals={headerTotals(note)} currency={note.currencyCode} />
        )}
        <p className="muted purchase-note-effect">
          İrsaliye kaydı stok hareketi oluşturmaz. Stok girişi bağlı mal kabulde kaydedilir; irsaliye durumu ayrıca
          yönetilmez.
        </p>
      </div>
      </div>
      <div className="purchase-document-tab-panel" role="tabpanel" aria-label="İlgili Belgeler" hidden={tab !== "related"}>
        <div className="dd-box">
          <DetailInfoGrid label="Bağlı belgeler" items={[
            { label: "Satınalma siparişi", value: <button type="button" className="dd-link" onClick={openOrder}>{note.purchaseOrderCode}</button> },
            { label: "Mal kabul", value: note.purchaseReceiptId && note.purchaseReceiptCode
              ? <button type="button" className="dd-link" onClick={() => openReceipt(note.purchaseReceiptId!)}>{note.purchaseReceiptCode}</button>
              : "Bağlantısı yok" },
          ]} />
        </div>
      </div>
    </DocumentSurface>
  );
}
