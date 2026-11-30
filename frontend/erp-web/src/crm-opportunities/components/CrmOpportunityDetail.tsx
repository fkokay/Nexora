import { useEffect, useRef } from "react";
import { StatusTag } from "../../list-page/StatusTag";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import { formatMoney, stageLabels, stages, type Opportunity } from "../types";
import { stageTone } from "../stageTone";

type Props = {
  selected: Opportunity;
  tab: string;
  onTabChange: (tab: string) => void;
  /** Opens the opportunity form (bar Aç / Enter); kapanmış fırsat düzenlenemez. */
  onOpen: () => void;
  openDisabled: boolean;
  onClose: () => void;
  takeFocus?: () => boolean;
};

const dateText = (value: string | null) => (value ? new Date(value).toLocaleDateString("tr-TR") : "—");

/**
 * Right-hand panel of CRM Fırsatları (list type, as Satış): code and Aç, name, stage tag, the opportunity's figures
 * and its place in the stage flow. Stage changes and Sil are on the action bar (İşlemler / Sil).
 */
export function CrmOpportunityDetail({ selected, tab, onTabChange, onOpen, openDisabled, onClose, takeFocus }: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!takeFocus?.() || !window.matchMedia?.("(max-width: 1099px)").matches) return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
  }, []);
  const tabs = [{ id: "summary", label: "Özet" }, { id: "notes", label: "Notlar" }];
  const activeTab = tabs.some((item) => item.id === tab) ? tab : "summary";
  const flow = stages.filter((stage) => (selected.stage === "Lost" ? stage !== "Won" : stage !== "Lost"));
  const reached = selected.stage === "Lost" ? -1 : flow.indexOf(selected.stage as (typeof stages)[number]);
  // The flow: İlk temas → Nitelikli → Teklif → Müzakere → Kazanıldı; Kaybedildi replaces Kazanıldı once lost.
  return (
    <RecordDetailPanel
      ref={panelRef}
      className="crm-opportunity-detail"
      ariaLabel="Fırsat özeti"
      kind="Fırsat"
      code={selected.code}
      title={selected.name}
      tags={
        <>
          <StatusTag tone={stageTone(selected.stage)}>{stageLabels[selected.stage] || selected.stage}</StatusTag>
        </>
      }
      onOpen={onOpen}
      openDisabled={openDisabled}
      onClose={onClose}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !window.matchMedia?.("(max-width: 1099px)").matches || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        returnFocus.current?.focus();
        onClose();
      }}
      metrics={[
        { label: "Tahmini değer", value: selected.estimatedValue == null ? "—" : formatMoney(selected.estimatedValue, selected.currencyCode, 2), tone: "default" },
        { label: "Kazanma olasılığı", value: `%${selected.probabilityPercent}` },
      ]}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={onTabChange}
      facts={activeTab === "summary" ? [
        { label: "Müşteri", value: selected.customerName },
        { label: "Beklenen kapanış", value: dateText(selected.expectedCloseDate) },
        { label: "Sonraki takip", value: selected.nextActivityAt ? new Date(selected.nextActivityAt).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" }) : "—" },
        { label: "Aşama", value: stageLabels[selected.stage] || selected.stage },
      ] : []}
    >
      {activeTab === "notes" ? <div className="nx-detail-note">{selected.notes || null}</div> : (
        <section className="sales-ld-section" aria-label="stage flow">
          <div className="sales-ld-section-title"><span>{"A\u015fama ak\u0131\u015f\u0131"}</span></div>
          <ol className="sales-ld-chain crm-ld-flow">
            {flow.map((stage, index) => <li key={stage} className={stage === selected.stage ? "is-current" : index < reached ? "is-done" : undefined} aria-current={stage === selected.stage ? "step" : undefined}>
              <span className="sales-ld-chain-text"><span>{stageLabels[stage]}</span></span>
              {stage === selected.stage && <StatusTag tone={stageTone(stage)}>{"\u015eu an"}</StatusTag>}
            </li>)}
          </ol>
        </section>
      )}
    </RecordDetailPanel>
  );
}
