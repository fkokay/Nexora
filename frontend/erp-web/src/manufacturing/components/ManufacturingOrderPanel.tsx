import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { StatusTag } from "../../list-page/StatusTag";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import {
  SalesPanelRows,
  SalesPanelSection,
} from "../../sales/components/SalesListDetailPanel";
import {
  amountText,
  displayDate,
  orderStatusTag,
} from "../orderList";
import type { ManufacturingOrder } from "../types";
import "../../sales/sales-list-v2.css";

/** Below this width the open panel is a drawer over the list (sales-list-v2.css). */
const DRAWER_QUERY = "(max-width: 1099px)";
const isDrawer = () => typeof window.matchMedia === "function" && window.matchMedia(DRAWER_QUERY).matches;

const TABS = [
  { id: "summary", label: "Özet" },
  { id: "route", label: "Rota" },
  { id: "components", label: "Bileşenler" },
];

const quantity = (value: number, digits = 4) => value.toLocaleString("tr-TR", { maximumFractionDigits: digits });

export type ManufacturingOrderPanelHandle = { focus: () => void };

type Props = {
  order: ManufacturingOrder;
  /** "RC-014 · Domates salçası 830 g" (the recipe code joined from the recipe list). */
  recipeTitle: string;
  /** Unit of the finished product, from the recipe and stock lists ("" when unknown). */
  unitCode: string;
  onOpen: () => void;
  /** Operations with their start / complete actions and the actual-time entry (owned by the page). */
  route: ReactNode;
  onClose: () => void;
  /** True when the panel was just opened explicitly; the drawer then takes the focus. */
  takeFocus: () => boolean;
};

/**
 * Right-hand panel of the Üretim emirleri list (mockup 10 "Detay paneli"): summary, route and components from the
 * list answer (no extra request). An order has no document screen, so Aç / Enter bring the user here; the next
 * workflow step is offered in Özet, all steps are in İşlemler.
 */
export const ManufacturingOrderPanel = forwardRef<ManufacturingOrderPanelHandle, Props>(function ManufacturingOrderPanel(
  { order, recipeTitle, unitCode, onOpen, route, onClose, takeFocus },
  ref,
) {
  const rootRef = useRef<HTMLElement>(null);
  const [tab, setTab] = useState("summary");
  const returnFocus = useRef<HTMLElement | null>(null);
  useImperativeHandle(ref, () => ({
    focus: () => {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      rootRef.current?.focus();
    },
  }));
  useEffect(() => {
    if (!takeFocus() || !isDrawer()) return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rootRef.current?.focus();
  }, []);
  const tag = orderStatusTag(order.status);
  return (
    <RecordDetailPanel
      ref={rootRef}
      className="mfg-ld"
      ariaLabel="Üretim emri özeti"
      code={order.code}
      kind="Üretim emri"
      title={recipeTitle}
      tags={<><StatusTag tone={tag.tone}>{tag.label}</StatusTag><StatusTag tone="off">{order.sourceSalesOrderCode ? "Siparişe özel" : "Stoka üretim"}</StatusTag></>}
      metrics={[
        { label: "Planlanan", value: quantity(order.plannedQuantity), unit: unitCode || undefined },
        { label: "Tamamlanan", value: order.actualGoodQuantity == null ? "—" : quantity(order.actualGoodQuantity), unit: unitCode || undefined },
      ]}
      tabs={TABS}
      activeTab={tab}
      onTabChange={setTab}
      facts={tab === "summary" ? [
        { label: "Plan tarihi", value: displayDate(order.plannedDate) },
        { label: "Depo", value: order.warehouseName },
        { label: "Üretim türü", value: order.sourceSalesOrderCode ? `${order.sourceSalesOrderCode} · line ${order.sourceSalesOrderLineNumber}` : "Stoka üretim" },
      ] : []}
      note={tab === "summary" ? "Tutarlar firma baz para birimindedir." : undefined}
      onOpen={onOpen}
      onClose={onClose}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        // Esc returns to the list; as a drawer it also closes the panel.
        event.preventDefault();
        event.stopPropagation();
        returnFocus.current?.focus();
        if (isDrawer()) onClose();
      }}
    >
      <div role="tabpanel">
        {tab === "route" && (
          <SalesPanelSection title="Operasyonlar">
            {route}
          </SalesPanelSection>
        )}
        {tab === "components" && (
          <SalesPanelSection title="Bileşenler">
            <SalesPanelRows
              empty="Bu emirde bileşen satırı yok."
              rows={order.lines.map((line) => ({
                key: line.componentStockItemId,
                label: line.componentName,
                meta: <span className="nx-code">{line.componentCode}</span>,
                value: quantity(line.requiredQuantity),
              }))}
            />
            {order.lines.length > 0 && (
              <p className="sales-ld-muted mfg-ld-note">
                <span>Planlanan malzeme</span>{" "}
                <span>{amountText(order.lines.reduce((sum, line) => sum + line.plannedCostBase, 0))}</span>
              </p>
            )}
          </SalesPanelSection>
        )}
      </div>
    </RecordDetailPanel>
  );
});
