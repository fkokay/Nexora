import { useState, type ReactNode } from "react";
import type {
  SalesDeliverySummary,
} from "../../erp-types";
import { StatusTag } from "../../list-page/StatusTag";
import type { RecordDetailFact, RecordDetailMetric, RecordDetailRelated } from "../../list-page/RecordDetailPanel";
import type { ReturnDetail, ReturnListItem, ReturnSideConfig } from "../../document-returns/types";
import { formatRequestQuantity, type SalesRequestDetail, type SalesRequestSummary } from "../../sales-customer-requests/types";
import { salesListTag, type SalesListKind } from "../salesListStatus";
import {
  SalesListDetailEmpty,
  SalesListDetailPanel,
  SalesPanelChain,
  SalesPanelFacts,
  SalesPanelLines,
  SalesPanelLinesPreview,
  SalesPanelRows,
  SalesPanelStats,
  panelMoney,
  type SalesChainItem,
} from "./SalesListDetailPanel";

/** What every sales list hands its panel: the hook's state and the page's Aç. */
export type SalesPanelControls<D> = {
  detail: D | null;
  error: string;
  onOpen: () => void;
  openDisabled?: boolean;
  onClose: () => void;
  takeFocus: () => boolean;
};

const date = (value: string | null | undefined) => (value ? value.slice(0, 10).split("-").reverse().join(".") : "—");
/** Lines of a detail answer; a partial answer without `lines` shows none. */
const linesOf = <L,>(detail: { lines?: L[] } | null) => (Array.isArray(detail?.lines) ? detail.lines : []);

function Tag({ kind, status }: { kind: SalesListKind; status: string }) {
  const tag = salesListTag(kind, status);
  return <StatusTag tone={tag.tone}>{tag.label}</StatusTag>;
}

type FrameProps<D> = SalesPanelControls<D> & {
  label: string;
  kind?: ReactNode;
  code: string;
  title: string;
  tags: ReactNode;
  tabs: Array<{ id: string; label: string }>;
  render: (tab: string, detail: D, showTab: (tab: string) => void) => ReactNode;
  panelSummary?: (detail: D) => { metrics?: RecordDetailMetric[]; facts?: RecordDetailFact[]; related?: RecordDetailRelated[] };
};

/** Panel with its tab state; the list passes the tabs and renders each tab from the loaded detail (also Satınalma). */
export function PanelFrame<D>({ label, kind, code, title, tags, tabs, render, panelSummary, detail, error, onOpen, openDisabled, onClose, takeFocus }: FrameProps<D>) {
  // Kept while the current row changes (the panel stays mounted), like the Stok Kartları panel.
  const [tab, setTab] = useState("summary");
  const active = tabs.some((item) => item.id === tab) ? tab : tabs[0].id;
  return (
    <SalesListDetailPanel
      label={label}
      kind={kind ?? (label.includes("teklifi") ? "Satış teklifi" : label.includes("siparişi") ? "Satış siparişi" : label.includes("faturası") ? "Satış faturası" : label.includes("irsaliyesi") ? "Satış irsaliyesi" : label.includes("talebi") ? "Satış talebi" : "Satış iadesi")}
      code={code}
      title={title}
      tags={tags}
      tabs={tabs}
      tab={active}
      onTabChange={setTab}
      onOpen={onOpen}
      openDisabled={openDisabled}
      onClose={onClose}
      takeFocus={takeFocus}
      loading={!detail}
      error={error}
      relatedLabel="Belge zinciri"
      {...(detail ? panelSummary?.(detail) : {})}
    >
      {detail && render(active, detail, setTab)}
    </SalesListDetailPanel>
  );
}

const SUMMARY_TABS = [
  { id: "summary", label: "Özet" },
  { id: "lines", label: "Satırlar" },
];

/** The empty panel of each list (no row chosen). */
export function SalesListPanelEmpty({ kind }: { kind: "quote" | "order" | "invoice" | "delivery" | "request" | "return" }) {
  const texts = {
    quote: ["Satış teklifi özeti", "Özetini görmek için listeden bir teklif seçin."],
    order: ["Satış siparişi özeti", "Özetini görmek için listeden bir sipariş seçin."],
    invoice: ["Satış faturası özeti", "Özetini görmek için listeden bir fatura seçin."],
    delivery: ["Satış irsaliyesi özeti", "Özetini görmek için listeden bir irsaliye seçin."],
    request: ["Satış talebi özeti", "Özetini görmek için listeden bir talep seçin."],
    return: ["İade özeti", "Özetini görmek için listeden bir iade seçin."],
  }[kind];
  return <SalesListDetailEmpty label={texts[0]} text={texts[1]} />;
}

/** Ara toplam / İskonto / KDV / Genel toplam of a document detail. */
function amounts(detail: { grandTotal: number; subtotal: number; discountTotal: number; taxTotal: number; currencyCode: string }) {
  const money = (value: number) => panelMoney(value, detail.currencyCode);
  return [
    { label: "Genel toplam", value: money(detail.grandTotal) },
    { label: "Ara toplam", value: money(detail.subtotal) },
    { label: "İskonto", value: money(detail.discountTotal) },
    { label: "KDV", value: money(detail.taxTotal) },
  ];
}

type DeliveryDetail = {
  lines?: Array<{ orderLineNumber: number; stockCode: string; stockName: string; unitCode: string; quantity: number }>;
};

export function DeliveryListPanel({ row, ...controls }: SalesPanelControls<DeliveryDetail> & { row: SalesDeliverySummary }) {
  return (
    <PanelFrame
      {...controls}
      label="Satış irsaliyesi özeti"
      code={row.code}
      title={row.warehouseName}
      tags={<Tag kind="delivery" status={row.status} />}
      tabs={SUMMARY_TABS}
      render={(tab, detail) => {
        if (tab === "lines")
          return (
            <SalesPanelLines
              currency=""
              lines={linesOf(detail).map((line) => ({ key: String(line.orderLineNumber), ...line, lineTotal: undefined }))}
            />
          );
        const chain: SalesChainItem[] = [];
        if (row.orderCode) chain.push({ key: "order", code: row.orderCode, label: "Satış siparişi" });
        chain.push({ key: "self", code: row.code, label: "Bu irsaliye", current: true });
        // The list gives the invoice's status, not its number.
        if (row.invoiceStatus) chain.push({ key: "invoice", label: "Satış faturası", status: salesListTag("invoice", row.invoiceStatus) });
        return (
          <>
            <SalesPanelFacts
              items={[
                { label: "Sevk tarihi", value: date(row.deliveryDate) },
                { label: "Depo", value: row.warehouseName },
                { label: "Satır", value: linesOf(detail).length || row.lineCount },
              ]}
            />
            <SalesPanelChain items={chain} />
          </>
        );
      }}
    />
  );
}

export function RequestListPanel({
  row,
  onOpenQuote,
  ...controls
}: SalesPanelControls<SalesRequestDetail> & { row: SalesRequestSummary; onOpenQuote?: (quoteId: string) => void }) {
  return (
    <PanelFrame
      {...controls}
      label="Satış talebi özeti"
      code={row.code}
      title={row.customerName ?? "Cari seçilmedi"}
      tags={<Tag kind="request" status={row.status} />}
      tabs={SUMMARY_TABS}
      render={(tab, detail) => {
        // Talepte fiyat yoktur: satırın sağında miktar ve birim gösterilir.
        if (tab === "lines")
          return (
            <SalesPanelRows
              empty="Satır yok."
              rows={linesOf(detail).map((line) => ({
                key: String(line.lineNumber),
                label: line.stockName,
                meta: <span className="nx-code">{line.stockCode}</span>,
                value: <><span>{formatRequestQuantity(line.quantity)}</span> <span>{line.unitCode}</span></>,
              }))}
            />
          );
        const chain: SalesChainItem[] = [{ key: "self", code: row.code, label: "Bu talep", current: true }];
        for (const quote of Array.isArray(detail.quotes) ? detail.quotes : [])
          chain.push({
            key: quote.id,
            code: quote.code,
            label: "Satış teklifi",
            status: salesListTag("quote", quote.status),
            onOpen: onOpenQuote ? () => onOpenQuote(quote.id) : undefined,
          });
        return (
          <>
            <SalesPanelFacts
              items={[
                { label: "Talep tarihi", value: date(row.requestDate) },
                { label: "İhtiyaç tarihi", value: date(row.neededByDate) },
                ...(detail.description ? [{ label: "Açıklama", value: detail.description }] : []),
              ]}
            />
            <SalesPanelChain items={chain} />
          </>
        );
      }}
    />
  );
}

export function ReturnListPanel({
  row,
  config,
  ...controls
}: SalesPanelControls<ReturnDetail> & { row: ReturnListItem; config: ReturnSideConfig }) {
  const purchase = config.invoicePage === "sales-purchase-invoices";
  return (
    <PanelFrame
      {...controls}
      label="İade özeti"
      code={row.code}
      title={row.partyName}
      tags={<Tag kind="return" status={row.status} />}
      tabs={SUMMARY_TABS}
      render={(tab, detail, showTab) => {
        const lines = linesOf(detail).map((line) => ({ key: String(line.orderLineNumber), ...line }));
        if (tab === "lines") return <SalesPanelLines currency={detail.currencyCode} lines={lines} />;
        return (
          <>
            <SalesPanelStats items={amounts(detail)} />
            <SalesPanelFacts
              items={[
                { label: "İade tarihi", value: date(row.returnDate) },
                { label: "Depo", value: row.warehouseName },
              ]}
            />
            <SalesPanelChain
              items={[
                { key: "invoice", code: row.invoiceCode, label: purchase ? "Alış faturası" : "Satış faturası" },
                { key: "self", code: row.code, label: "Bu iade", current: true },
              ]}
            />
            <SalesPanelLinesPreview lines={lines} currency={detail.currencyCode} onShowAll={() => showTab("lines")} />
          </>
        );
      }}
    />
  );
}
