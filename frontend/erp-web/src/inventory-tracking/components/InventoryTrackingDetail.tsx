import { ShieldCheck } from "lucide-react";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import { StatusTag } from "../../list-page/StatusTag";
import { expiryState, localToday } from "../../inventory/trackingExpiry";
import type { Balance } from "../types";
import { TrackingExpiryTag } from "./TrackingExpiryTag";

type Props = { balance: Balance | null; onClose: () => void };

const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("tr-TR");

function daysUntil(value: string, today: string) {
  const expiry = new Date(`${value}T00:00:00`).getTime();
  const current = new Date(`${today}T00:00:00`).getTime();
  return Math.ceil((expiry - current) / 86_400_000);
}

/** Read-only summary for the selected lot / serial balance. */
export default function InventoryTrackingDetail({ balance, onClose }: Props) {
  if (!balance)
    return (
      <RecordDetailPanel
        className="inventory-stock-detail is-empty"
        ariaLabel="Seçili iz kaydı ayrıntısı"
        title=""
        emptyMessage="Bir lot veya seri seçin; ayrıntıları burada görün."
        onClose={onClose}
      />
    );

  const today = localToday();
  const expiry = expiryState(balance.expiryDate, today);
  const trackingLabel = balance.trackingMode === "Lot" ? "Lot" : "Seri";
  const metrics = [
    {
      label: "Kalan miktar",
      value: balance.quantityOnHand.toLocaleString("tr-TR", { maximumFractionDigits: 4 }),
      unit: balance.unitCode,
    },
    ...(balance.expiryDate
      ? [{ label: "Raf ömrü", value: daysUntil(balance.expiryDate, today).toLocaleString("tr-TR"), unit: "gün" }]
      : []),
  ];

  return (
    <RecordDetailPanel
      className="inventory-stock-detail"
      ariaLabel="Seçili iz kaydı ayrıntısı"
      code={balance.trackingCode}
      kind={`${trackingLabel} kaydı · ${balance.unitCode}`}
      title={balance.stockItemName}
      tags={<>
        <StatusTag tone={balance.trackingMode === "Lot" ? "info" : "off"}>{trackingLabel}</StatusTag>
        {expiry && <TrackingExpiryTag state={expiry} />}
      </>}
      metrics={metrics}
      facts={[
        { label: "Lot numarası", value: balance.trackingMode === "Lot" ? balance.trackingCode : undefined },
        { label: "Son kullanma", value: balance.expiryDate ? date(balance.expiryDate) : null },
        { label: "Stok", value: `${balance.stockItemName} · ${balance.stockItemCode}` },
        { label: "Depo", value: `${balance.warehouseCode} · ${balance.warehouseName}` },
        { label: "Son hareket", value: date(balance.lastMovementDate) },
      ].filter((fact) => fact.value !== undefined)}
      note={<><ShieldCheck size={14} aria-hidden="true" /><span>Bu ekran salt okunurdur. Stok hareketleri ilgili stok ve ambar ekranından yönetilir.</span></>}
      onClose={onClose}
    />
  );
}
