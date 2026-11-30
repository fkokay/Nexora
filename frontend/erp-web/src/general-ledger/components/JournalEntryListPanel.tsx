import { useEffect, useRef, useState } from "react";
import type { JournalEntrySummary, JournalEntryView } from "../../erp-types";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import { StatusTag } from "../../list-page/StatusTag";
import {
  SalesListDetailEmpty,
  SalesPanelRows,
  SalesPanelSection,
} from "../../sales/components/SalesListDetailPanel";
import { journalSourceTone, journalSourceTypeLabel } from "../sourceTypeLabels";
import { displayDate, formatAmount } from "../ledgerReportUtils";
import { entryCreatedLabel, entrySourceText, isBalanced } from "../journalEntries";

const TABS = [
  { id: "summary", label: "Özet" },
  { id: "lines", label: "Satırlar" },
];

type Props = {
  entry: JournalEntrySummary;
  detail: JournalEntryView | null;
  error: string;
  /** The reversal of this entry when it is on the loaded page. */
  reversal: JournalEntrySummary | null;
  /** For a reversal entry: the reversed entry's code (or id when it is not on the page). */
  reversedCode: string | null;
  baseCurrency: string;
  onOpen: () => void;
  onClose: () => void;
  takeFocus: () => boolean;
};

/** Right-hand panel of Yevmiye Defterleri (mockup 09 ".det"): Satırlar (amounts + lines) and Bilgi. */
export function JournalEntryListPanel({ entry, detail, error, reversal, reversedCode, baseCurrency, onOpen, onClose, takeFocus }: Props) {
  const [tab, setTab] = useState("summary");
  const rootRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!takeFocus() || !window.matchMedia?.("(max-width: 1099px)").matches) return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rootRef.current?.focus();
  }, []);
  const money = (value: number) => `${formatAmount(value)}${baseCurrency ? ` ${baseCurrency}` : ""}`;
  const isReversed = detail ? detail.isReversed : reversal !== null;
  const lines = Array.isArray(detail?.lines) ? detail.lines : [];
  return (
    <RecordDetailPanel
      ref={rootRef}
      className="sales-ld"
      ariaLabel="Yevmiye fişi özeti"
      code={entry.code}
      kind="Yevmiye fişi"
      title={entry.description}
      tags={
        <>
          <StatusTag tone={journalSourceTone(entry.sourceType)}>{journalSourceTypeLabel(entry.sourceType)}</StatusTag>
          {entry.accountingBasis && <StatusTag tone="off">{entry.accountingBasis}</StatusTag>}
          {isBalanced(entry) && <StatusTag tone="ok">Dengeli</StatusTag>}
          {isReversed && <StatusTag tone="warn">Ters kaydı var</StatusTag>}
        </>
      }
      tabs={TABS}
      activeTab={tab}
      onTabChange={setTab}
      onOpen={onOpen}
      onClose={onClose}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !window.matchMedia?.("(max-width: 1099px)").matches || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        returnFocus.current?.focus();
        onClose();
      }}
      metrics={detail ? [
        { label: "Borç toplamı", value: money(detail.totalDebit) },
        { label: "Alacak toplamı", value: money(detail.totalCredit) },
      ] : []}
      facts={detail ? [
        { label: "Fiş tarihi", value: displayDate(detail.entryDate) },
        { label: "Kaynak", value: entrySourceText(detail, reversedCode) },
        { label: "Açıklama", value: detail.description },
      ] : []}
      error={error}
      note={detail ? <>{entryCreatedLabel(detail.createdAt).full} · {detail.accountingBasis || "—"}</> : undefined}
    >
      {!detail && <p className="nx-detail-note">Yükleniyor…</p>}
      {detail &&
        (tab === "lines" ? (
          <>
            <SalesPanelSection title="Yevmiye satırları">
              <SalesPanelRows
                empty="Satır yok."
                rows={lines.map((line) => ({
                  key: String(line.lineNumber),
                  label: (
                    <>
                      <span className="nx-code">{line.accountCode}</span> <span>{line.accountName}</span>
                    </>
                  ),
                  meta: line.description || undefined,
                  value: line.debit ? (
                    <>
                      <span>Borç</span> <span>{formatAmount(line.debit)}</span>
                    </>
                  ) : (
                    <>
                      <span>Alacak</span> <span>{formatAmount(line.credit)}</span>
                    </>
                  ),
                }))}
              />
            </SalesPanelSection>
          </>
        ) : (
          <>
            {detail.sourceType !== "Manual" && detail.sourceType !== "ManualReversal" && (
              <p className="nx-detail-note">Ters kayıt yalnız manuel fişlerde; kaynaklı fişler kaynak belgeden iptal edilir.</p>
            )}
          </>
        ))}
    </RecordDetailPanel>
  );
}

export function JournalEntryListPanelEmpty() {
  return <SalesListDetailEmpty label="Yevmiye fişi özeti" text="Özetini görmek için listeden bir fiş seçin." />;
}
