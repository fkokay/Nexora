import { ClipboardList, ShoppingCart } from "lucide-react";
import { useErpOperations } from "../custom-page/useErpOperations";
import { counterPurchaseOperations, openCounterPurchaseDraft } from "./counterPurchaseDraft";

export function CounterPurchaseActions({ sourceId, sourcePage, token, disabled }: {
  sourceId: string; sourcePage: string; token: string; disabled: boolean;
}) {
  const { operations } = useErpOperations(token, true);
  if (!operations?.get("satis.siparis.getir")?.allowed) return null;
  const choices = [
    { kind: "request", label: "Satınalma talebi aç", Icon: ClipboardList },
    { kind: "order", label: "Satınalma siparişi aç", Icon: ShoppingCart },
  ] as const;
  const allowed = choices.filter(({ kind }) => operations.get(counterPurchaseOperations[kind])?.allowed === true);
  if (!allowed.length) return null;
  return <div className="belge-counter-purchase" role="group" aria-label="Karşı satınalma taslağı">
    {allowed.map(({ kind, label, Icon }) => <button type="button" className="primary page-shell-action page-shell-action--primary belge-counter-purchase-action" key={kind} disabled={disabled}
      onClick={() => openCounterPurchaseDraft(kind, sourceId, sourcePage)}><Icon size={15} aria-hidden="true" />{label}</button>)}
  </div>;
}
