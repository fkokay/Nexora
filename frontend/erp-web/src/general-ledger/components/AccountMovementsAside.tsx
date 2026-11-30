import { useEffect, useState } from "react";
import { api } from "../../erpApi";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import { StatusTag } from "../../list-page/StatusTag";
import { displayDate, formatAmount, round2 } from "../ledgerReportUtils";
import { journalSourceTypeLabel as sourceTypeLabel } from "../sourceTypeLabels";
import { shortenEntryCode } from "../journalEntries";

/** GET /api/finance/general-ledger/accounts/{accountId}/statement (muavin defter). */
type AccountStatement = {
  account: { id: string; code: string; name: string; isActive: boolean };
  openingDebit: number;
  openingCredit: number;
  totalDebit: number;
  totalCredit: number;
  closingBalanceDebit: number;
  closingBalanceCredit: number;
  totalCount: number;
  page: number;
  totalPages: number;
  lines: {
    journalEntryId: string;
    journalEntryCode: string;
    entryDate: string;
    journalDescription: string;
    sourceType: string;
    lineNumber: number;
    lineDescription: string;
    debit: number;
    credit: number;
  }[];
};

const balanceText = (net: number) => {
  const value = round2(net);
  if (value === 0) return "—";
  return `${formatAmount(Math.abs(value))} ${value > 0 ? "Borç" : "Alacak"}`;
};

/** Account movements (muavin) for one ledger account over a period. */
export function AccountMovementsAside({
  token,
  accountId,
  code,
  name,
  from,
  to,
  onClose,
}: {
  token: string;
  accountId: string;
  code: string;
  name: string;
  from: string;
  to: string;
  onClose: () => void;
}) {
  const [statement, setStatement] = useState<AccountStatement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("summary");

  async function fetchPage(page: number, signal?: AbortSignal) {
    const params = new URLSearchParams({ page: String(page), pageSize: "200" });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return api<AccountStatement>(`/api/finance/general-ledger/accounts/${accountId}/statement?${params}`, token, { signal });
  }

  useEffect(() => {
    const controller = new AbortController();
    setStatement(null);
    setError("");
    setActiveTab("summary");
    setLoading(true);
    fetchPage(1, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setStatement(data); })
      .catch((cause) => { if (!controller.signal.aborted) setError((cause as Error).message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // fetchPage only reads the props listed here.
  }, [token, accountId, from, to]);

  async function loadMore() {
    if (!statement) return;
    setLoading(true);
    try {
      const next = await fetchPage(statement.page + 1);
      setStatement({ ...next, lines: [...statement.lines, ...next.lines] });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const period = from || to
    ? `${from ? displayDate(from) : "Başlangıç"} – ${to ? displayDate(to) : "Bugün"}`
    : "Tüm dönemler";
  const facts = statement ? [
    { label: "Dönem", value: period },
    { label: "Açılış bakiyesi", value: balanceText(statement.openingDebit - statement.openingCredit) },
    { label: "Kapanış bakiyesi", value: balanceText(statement.closingBalanceDebit - statement.closingBalanceCredit) },
    { label: "Hareket sayısı", value: statement.totalCount },
    { label: "Son hareket", value: statement.lines[0] ? displayDate(statement.lines[0].entryDate) : "" },
  ] : [];

  return (
    <RecordDetailPanel
      className="glmv"
      ariaLabel="Hesap hareketleri"
      code={code}
      kind="Muhasebe hesabı"
      title={name}
      tags={<StatusTag tone={statement?.account.isActive === false ? "off" : "ok"}>{statement?.account.isActive === false ? "Pasif" : "Aktif"}</StatusTag>}
      metrics={statement ? [
        { label: "Borç toplamı", value: formatAmount(statement.totalDebit), unit: "TRY" },
        { label: "Alacak toplamı", value: formatAmount(statement.totalCredit), unit: "TRY" },
      ] : []}
      tabs={[{ id: "summary", label: "Özet" }, { id: "movements", label: "Hareketler" }]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      facts={activeTab === "summary" ? facts : []}
      error={error || undefined}
      note={activeTab === "summary" ? "Muavin, hesabın tüm muhasebe standartlarındaki fiş satırlarını listeler." : undefined}
      onClose={onClose}
    >
      {activeTab === "movements" && (statement ? statement.lines.length ? (
        <table className="glmv-lines">
          <thead><tr><th scope="col">Fiş</th><th scope="col">Borç</th><th scope="col">Alacak</th><th scope="col">Bakiye</th></tr></thead>
          <tbody>
            {(() => {
              let running = statement.openingDebit - statement.openingCredit;
              return statement.lines.map((line) => {
                running += line.debit - line.credit;
                const description = line.lineDescription || line.journalDescription;
                return <tr key={`${line.journalEntryId}-${line.lineNumber}`} title={description}>
                  <td>
                    <b title={line.journalEntryCode}>{shortenEntryCode(line.journalEntryCode)}</b>
                    <small>{`${displayDate(line.entryDate)} · ${line.sourceType === "ManualReversal" ? "Ters kayıt" : sourceTypeLabel(line.sourceType)}`}</small>
                    {description && <small>{description}</small>}
                  </td>
                  <td>{line.debit ? formatAmount(line.debit) : ""}</td>
                  <td>{line.credit ? formatAmount(line.credit) : ""}</td>
                  <td>{balanceText(running)}</td>
                </tr>;
              });
            })()}
          </tbody>
        </table>
      ) : <p className="glmv-empty">Bu dönemde hareket yok.</p> : <p className="glmv-empty">{loading ? "Hareketler yükleniyor…" : ""}</p>)}
      {activeTab === "movements" && statement && statement.page < statement.totalPages && (
        <button type="button" className="secondary glmv-more" disabled={loading} onClick={() => void loadMore()}>
          {loading ? "Yükleniyor…" : `Daha fazla göster (${statement.lines.length} / ${statement.totalCount})`}
        </button>
      )}
    </RecordDetailPanel>
  );
}
