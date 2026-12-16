import { useEffect, useRef, useState } from "react";

import { History, RotateCcw, X } from "lucide-react";
import { api } from "../../erpApi";
import type { Locale } from "../../request-create/CreateSurface";

type Entry = {
  id: string; sourceKind: string; sourceCode?: string | null; closingDate: string; voidedDate: string | null; amount: number;
  lines: { documentId: string; documentCode?: string | null; amount: number }[];
};

export function AccountClosingHistory({ token, customerId, currency, locale, labelFor, onClose, onReversed }: {
  token: string; customerId: string; currency: string; locale: Locale; labelFor: (kind: string) => string;
  onClose: () => void; onReversed: () => void;
}) {
  const en = locale === "en";
  const t = (tr: string, english: string) => en ? english : tr;
  const money = new Intl.NumberFormat(en ? "en-US" : "tr-TR", { style: "currency", currency });
  const dateText = (date: string) => en ? date : date.split("-").reverse().join(".");
  const [loaded, setLoaded] = useState<Entry[] | null>(null);
  const [fetching, setFetching] = useState(true);
  const [selection, setSelection] = useState<Entry | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const modal = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const dialog = modal.current;
    if (typeof dialog?.showModal === "function") dialog.showModal();
    else dialog?.setAttribute("open", "");
    return () => { if (dialog?.open && typeof dialog.close === "function") dialog.close(); };
  }, []);
  useEffect(() => { if (selection) cancelRef.current?.focus(); }, [selection]);
  useEffect(() => {
    const controller = new AbortController();
    setFetching(true);
    const query = new URLSearchParams({ customerId, currencyCode: currency });
    void api<{ items: Entry[] }>("/api/account-closures/history?" + query, token, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          if (!Array.isArray(result?.items)) throw new Error();
          setLoaded(result.items);
        }
      }).catch(() => {
        if (!controller.signal.aborted) {
          setLoaded(null);
          setError(t("Eşleştirme geçmişi okunamadı.", "Matching history could not be loaded."));
        }
      }).finally(() => { if (!controller.signal.aborted) setFetching(false); });
    return () => controller.abort();
  }, [token, customerId, currency, locale, revision]);

  function close() {
    if (!inFlight.current) onClose();
  }

  async function reverse() {
    if (!selection || selection.voidedDate || inFlight.current) return;
    const selected = selection;
    inFlight.current = true;
    setPending(true); setError(""); setNotice("");
    try {
      const result = await api<Entry>("/api/account-closures/" + encodeURIComponent(selected.id) + "/void", token, { method: "POST" });
      if (result.id !== selected.id || !result.voidedDate) throw new Error();
      setLoaded(current => current?.map(row => row.id === selected.id ? { ...row, voidedDate: result.voidedDate } : row) ?? null);
      setNotice(t("Eşleştirme geri alındı. Para hareketi değişmedi.", "Matching was reversed. The money movement was not changed."));
    } catch (failure) {
      const status = typeof failure === "object" && failure !== null && "status" in failure ? Number(failure.status) : 0;
      setError([400, 403, 404, 409, 422].includes(status) && failure instanceof Error ? failure.message
        : t("Geri alma sonucu doğrulanamadı. Güncel durumu geçmişten kontrol edin.", "The reversal could not be verified. Check the current status in history."));
    } finally {
      inFlight.current = false; setPending(false); setSelection(null); setRevision(n => n + 1); onReversed();
    }
  }
  const identify = (row: Entry) => row.sourceCode || (t("Kayıt", "Record") + " #" + row.id.slice(0, 8));
  return <dialog className="nx-closing-history" ref={modal} aria-labelledby="nx-closing-history-title"
    onCancel={event => { event.preventDefault(); if (selection && !inFlight.current) setSelection(null); else close(); }}>
    <header><div><History size={18} aria-hidden="true" /><h2 id="nx-closing-history-title">{t("Eşleştirme Geçmişi", "Matching history")}</h2></div>
      <button type="button" className="icon-button" aria-label={t("Kapat", "Close")} onClick={close} disabled={pending}><X size={18} /></button></header>
    <div className="nx-closing-history-body" aria-busy={fetching || pending}>
      {error && <p className="nx-closing-error" role="alert">{error}</p>}
      {notice && <p className="nx-closing-history-notice" role="status">{notice}</p>}
      {selection && <section className="nx-closing-reversal" aria-labelledby="nx-closing-reversal-title">
        <h3 id="nx-closing-reversal-title">{t("Eşleştirme geri alınsın mı?", "Reverse this matching?")}</h3>
        <p><strong>{identify(selection)} · {money.format(selection.amount)}</strong></p>
        <p>{t("Belgelerin açık tutarı ve hareketin kullanılabilir tutarı yeniden hesaplanır. Kasa veya banka hareketi iptal edilmez.", "Open document balances and the available movement amount will be recalculated. The cash or bank movement is not canceled.")}</p>
        <div><button type="button" className="secondary" ref={cancelRef} onClick={() => setSelection(null)} disabled={pending}>{t("Vazgeç", "Cancel")}</button>
          <button type="button" className="secondary nx-closing-reverse-confirm" onClick={() => void reverse()} disabled={pending}>{t("Geri Almayı Onayla", "Confirm reversal")}</button></div>
      </section>}
      {fetching && !loaded && <p role="status">{t("Geçmiş yükleniyor…", "Loading history…")}</p>}
      {!fetching && !loaded && <button type="button" className="secondary" onClick={() => { setError(""); setRevision(n => n + 1); }}>{t("Yenile", "Refresh")}</button>}
      {loaded?.length === 0 && <p>{t("Bu cari ve döviz için eşleştirme yok.", "No matching records for this account and currency.")}</p>}
      {!!loaded?.length && <ul className="nx-closing-history-list">{loaded.map(row => <li key={row.id}>
        <div className="nx-closing-history-record">
          <strong>{identify(row)}</strong><small>{labelFor(row.sourceKind)} · {dateText(row.closingDate)}</small>
          <small>{row.lines.map(line => line.documentCode).filter(Boolean).join(", ") || (row.lines.length + " " + t("belge", "documents"))}</small>
        </div>
        <strong>{money.format(row.amount)}</strong>
        {row.voidedDate ? <span className="nx-closing-history-voided">{t("Geri alındı", "Reversed")}<small>{dateText(row.voidedDate)}</small></span>
          : <button type="button" className="secondary" aria-label={identify(row) + " · " + t("Geri Al", "Reverse")}
            disabled={!!selection || fetching || pending} onClick={() => { setError(""); setNotice(""); setSelection(row); }}>
            <RotateCcw size={14} aria-hidden="true" /> {t("Geri Al", "Reverse")}
          </button>}
      </li>)}</ul>}
    </div>
  </dialog>;
}