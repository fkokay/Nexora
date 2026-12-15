import { NativeSelectEmptyOption } from "../../design/NativeSelectEmptyOption";
import type { Ref } from "react";
import {
  formatAmount,
  formatDate,
} from "../../document-detail/DocumentDetailLayout";
import type {
  FinanceAccount,
  InstrumentEvent,
  Item,
} from "../paymentInstrumentTypes";
import {
  allowedActions,
  collectLabel,
  statusText,
  statusTone,
} from "../paymentInstrumentTypes";
import { StatusTag } from "../../list-page/StatusTag";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";

type TimelineEntry = { key: string; label: string; date: string | null; note?: string | null; tone?: "danger" | "muted" };

function eventLabel(event: InstrumentEvent, item: Item) {
  switch (event.eventType) {
    case "Created":
      return item.direction === "Receivable" ? "Portföye alındı" : "Portföye kaydedildi";
    case "Endorsed":
      return "Ciro edildi";
    case "Collected":
      return item.direction === "Receivable" ? "Tahsil edildi" : "Ödendi";
    case "Bounced":
      return "Karşılıksız";
    case "Cancelled":
      return "İptal edildi";
    case "AppliedToInvoice":
      return "Faturaya uygulandı";
    default:
      return event.eventType;
  }
}

/** History from the event log; falls back to the dates on the record while the log is unavailable (side panel and record). */
export function instrumentTimeline(item: Item, events: InstrumentEvent[] | null): TimelineEntry[] {
  if (events && events.length)
    return events.map((event) => ({
      key: event.id,
      label: eventLabel(event, item),
      date: event.eventDate,
      // Invoice application notes are an internal fingerprint, not user text.
      note:
        event.eventType === "AppliedToInvoice"
          ? null
          : event.eventType === "Endorsed" && item.endorsedTo
            ? `${item.endorsedTo}${event.note ? ` · ${event.note}` : ""}`
            : event.note,
      tone:
        event.eventType === "Bounced"
          ? "danger"
          : event.eventType === "Cancelled"
            ? "muted"
            : undefined,
    }));
  const rows: TimelineEntry[] = [
    {
      key: "created",
      label: item.direction === "Receivable" ? "Portföye alındı" : "Portföye kaydedildi",
      date: item.portfolioDate,
    },
  ];
  if (item.endorsedAt)
    rows.push({ key: "endorsed", label: "Ciro edildi", date: item.endorsedAt, note: item.endorsedTo });
  if (item.collectedAt)
    rows.push({
      key: "collected",
      label: item.direction === "Receivable" ? "Tahsil edildi" : "Ödendi",
      date: item.collectedAt,
    });
  if (item.status === "Bounced") rows.push({ key: "bounced", label: "Karşılıksız", date: null, tone: "danger" });
  if (item.status === "Cancelled") rows.push({ key: "cancelled", label: "İptal edildi", date: null, tone: "muted" });
  return rows;
}

type Props = {
  item: Item | null;
  events: InstrumentEvent[] | null;
  eventsLoading: boolean;
  eventsError: string;
  isAdmin: boolean;
  baseCurrency: string;
  accounts: FinanceAccount[];
  accountId: string;
  onAccountChange: (value: string) => void;
  onClose?: () => void;
  accountSelectRef?: Ref<HTMLSelectElement>;
};

export function PaymentInstrumentSidePanel({
  item,
  events,
  eventsLoading,
  eventsError,
  isAdmin,
  baseCurrency,
  accounts,
  accountId,
  onAccountChange,
  onClose,
  accountSelectRef,
}: Props) {
  if (!item)
    return (
      <aside className="pi-side fh-box" aria-label="Seçili çek/senet">
        <p className="fh-empty">Ayrıntıları görmek için listeden bir kayıt seçin.</p>
      </aside>
    );
  const kind = `${item.direction === "Receivable" ? "Alınan" : "Verilen"} ${item.type === "Check" ? "çek" : "senet"}`;
  const actions = isAdmin ? allowedActions(item) : [];
  const canCollect = actions.includes("collect");
  const matchingAccounts = accounts.filter((account) => account.currencyCode === item.currencyCode);
  const amount =
    baseCurrency && item.currencyCode === baseCurrency
      ? formatAmount(item.amount)
      : formatAmount(item.amount, item.currencyCode);
  const entries = instrumentTimeline(item, events);
  return (
    <RecordDetailPanel
      className="pi-side"
      ariaLabel="Seçili çek/senet"
      code={item.code}
      kind={kind}
      title={item.counterpartyName}
      tags={<StatusTag tone={statusTone[item.status]}>{statusText[item.status]}</StatusTag>}
      metrics={[{ label: "Tutar", value: amount, unit: item.currencyCode }]}
      facts={[
        { label: "Çek / senet numarası", value: item.instrumentNumber },
        { label: "Banka", value: item.bankName },
        { label: "Vade tarihi", value: formatDate(item.dueDate) },
        { label: "Portföy tarihi", value: formatDate(item.portfolioDate) },
      ]}
      note={item.notes || eventsError || undefined}
      onClose={onClose ?? (() => {})}
    >
      <section className="nx-detail-note">
        <h4>Geçmiş</h4>
      {eventsLoading && !events ? (
        <p>Geçmiş yükleniyor…</p>
      ) : (
        <ol className="pi-timeline">
          {entries.map((entry) => (
            <li key={entry.key} className={entry.tone ? `is-${entry.tone}` : undefined}>
              <span className="pi-timeline-dot" aria-hidden="true" />
              <span className="pi-timeline-text">
                <b>{entry.label}</b>
                {entry.date && <small>{formatDate(entry.date)}</small>}
                {entry.note && <small className="pi-timeline-note">{entry.note}</small>}
              </span>
            </li>
          ))}
        </ol>
      )}
      </section>
      {canCollect && (
        <div className="pi-side-actions">
              <label className="pi-side-field">
                <span>{item.direction === "Receivable" ? "Tahsilat hesabı" : "Ödeme hesabı"}</span>
                <select
                  ref={accountSelectRef}
                  aria-label={`${item.code} finans hesabı`}
                  value={accountId}
                  onChange={(event) => onAccountChange(event.target.value)}
                >
                  <NativeSelectEmptyOption value={accountId}>Hesap seçin</NativeSelectEmptyOption>
                  {matchingAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {account.currencyCode}
                    </option>
                  ))}
                </select>
              </label>
              <p className="fh-note">{`İşlemler › ${collectLabel(item)} bu hesabı kullanır.`}</p>
        </div>
      )}
    </RecordDetailPanel>
  );
}
