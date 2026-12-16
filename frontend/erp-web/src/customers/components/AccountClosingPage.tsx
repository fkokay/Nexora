import { useEffect, useRef, useState, type FormEvent } from "react";
import { Calculator, History, Search } from "lucide-react";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import SearchableRecordPicker from "../../SearchableRecordPicker";
import { localDateString } from "../../dateUtils";
import { api } from "../../erpApi";
import { usePageParams, requestClosePage } from "../../pageNavigation";
import { CreateSurface, type Locale } from "../../request-create/CreateSurface";
import { AccountClosingHistory } from "./AccountClosingHistory";
import "./account-closing.css";

export const ACCOUNT_CLOSING_PAGE = "customer-account-closing";
const endpoint = "/api/account-closures";
const MAX_DOCUMENTS = 100;
const scopeFor = { CustomerCollection: "SalesInvoice", SupplierPayment: "PurchaseInvoice", SupplierRefund: "SupplierReturn", CustomerRefund: "SalesReturn" } as const;
type SourceKind = keyof typeof scopeFor;
type DocumentKind = typeof scopeFor[SourceKind];
type Party = { id: string; name: string; code: string; currencyCode: string };
type Source = { id: string; kind: SourceKind; code: string; date: string; amount: number; availableAmount: number; currencyCode: string };
type Document = { id: string; kind: DocumentKind; code: string; date: string; amount: number; openAmount: number; currencyCode: string; invoiceId?: string | null; invoiceRefundAvailable?: number | null };
type Options = { sources: Source[]; documents: Document[] };
type Attempt = { requestId: string; customerId: string; currencyCode: string; closingDate: string; sourceKind: SourceKind; sourceId: string; lines: { documentKind: DocumentKind; documentId: string; amount: number }[] };
const minor = (n: number) => Number.isSafeInteger(Math.round(n * 100)) ? Math.round(n * 100) : 0;
function entered(value: string, locale: Locale) {
  const trimmed = value.trim();
  const normalized = locale === "tr" ? trimmed.replace(/\./g, "").replace(",", ".") : trimmed.replace(/,/g, "");
  const group = locale === "tr" ? /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/ : /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
  return group.test(trimmed) ? minor(Number(normalized)) : 0;
}
const keyOf = (row: { kind: string; id: string }) => row.kind + ":" + row.id;
function pendingKey(token: string, tenantId: string) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const subject: unknown = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))).sub;
    return typeof subject === "string" && subject && tenantId ? "nexora.account-closing.v1:" + tenantId + ":" + subject : "";
  } catch { return ""; }
}
// Retain the exact ambiguous request for a same-tab retry, not in browser storage.
const pendingAttempts = new Map<string, { body: Attempt; expires: number }>();
const pendingTtl = 15 * 60 * 1000;
function getPending(key: string): Attempt | null {
  const entry = pendingAttempts.get(key);
  if (entry && entry.expires > Date.now()) return entry.body;
  pendingAttempts.delete(key);
  return null;
}
function rememberPending(key: string, body: Attempt) {
  if (!key) return;
  const expires = Date.now() + pendingTtl;
  pendingAttempts.set(key, { body, expires });
  window.setTimeout(() => {
    if (pendingAttempts.get(key)?.expires === expires) pendingAttempts.delete(key);
  }, pendingTtl);
}
export default function AccountClosingPage({ token, tenantId, locale, onDirty }: {
  token: string; tenantId: string; locale: Locale; onDirty: (dirty: boolean) => void;
}) {
  const en = locale === "en";
  const t = (tr: string, english: string) => en ? english : tr;
  const fmt = new Intl.NumberFormat(en ? "en-US" : "tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const valueText = (n: number) => fmt.format(n / 100);
  const pathCustomer = usePageParams(ACCOUNT_CLOSING_PAGE).customerId ?? "";
  const pendingScope = pendingKey(token, tenantId);
  const [attempt, setAttempt] = useState(() => getPending(pendingScope));
  const [customerId, setCustomerId] = useState(attempt?.customerId ?? pathCustomer);
  const [party, setParty] = useState<Party | null>(null);
  const [search, setSearch] = useState("");
  const [parties, setParties] = useState<Party[]>([]);
  const [partyLoading, setPartyLoading] = useState(false);
  const [partyError, setPartyError] = useState("");
  const [currency, setCurrency] = useState(attempt?.currencyCode ?? "");
  const [currencies, setCurrencies] = useState<{ code: string; label: string }[]>([]);
  const [date, setDate] = useState(attempt?.closingDate ?? localDateString());
  const [data, setData] = useState<{ key: string; options: Options } | null>(null);
  const [sourceKey, setSourceKey] = useState(attempt ? attempt.sourceKind + ":" + attempt.sourceId : "");
  const [docs, setDocs] = useState<Record<string, string>>(() => Object.fromEntries((attempt?.lines ?? []).map(line =>
    [line.documentKind + ":" + line.documentId, valueText(minor(line.amount))])));
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [readError, setReadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const writing = useRef(false);
  const historyButton = useRef<HTMLButtonElement>(null);
  const lastPathCustomer = useRef(pathCustomer);
  const workKey = customerId + ":" + currency;
  const options = data?.key === workKey ? data.options : null;
  const source = options?.sources.find(row => keyOf(row) === sourceKey);
  const available = source ? minor(source.availableAmount) : 0;
  const money = (n: number) => valueText(n) + " " + (currency === "TRY" ? "₺" : currency);
  const relevant = source ? options?.documents.filter(row => row.kind === scopeFor[source.kind]) ?? [] : [];
  const visible = relevant.filter(row => row.code.toLocaleLowerCase("tr").includes(filter.trim().toLocaleLowerCase("tr")));
  const chosen = relevant.filter(row => Object.hasOwn(docs, keyOf(row)));
  const refundCaps = new Map<string, number>();
  for (const row of relevant) {
    if ((row.kind === "SupplierReturn" || row.kind === "SalesReturn") && row.invoiceId
      && typeof row.invoiceRefundAvailable === "number" && Number.isFinite(row.invoiceRefundAvailable)) {
      const cap = Math.max(0, minor(row.invoiceRefundAvailable));
      refundCaps.set(row.invoiceId, Math.min(cap, refundCaps.get(row.invoiceId) ?? cap));
    }
  }
  function remainingForInvoice(invoiceId: string | null | undefined, amounts: Record<string, string>) {
    const cap = invoiceId ? refundCaps.get(invoiceId) : undefined;
    if (cap === undefined) return Number.POSITIVE_INFINITY;
    return cap - relevant.reduce((sum, row) => row.invoiceId === invoiceId
      ? sum + entered(amounts[keyOf(row)] ?? "", locale) : sum, 0);
  }
  const overRefund = new Set([...refundCaps.keys()].filter(id => remainingForInvoice(id, docs) < 0));
  const total = chosen.reduce((n, row) => n + entered(docs[keyOf(row)], locale), 0);
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= localDateString() && source !== undefined
    && date >= source.date && chosen.every(row => date >= row.date);
  const badAmount = chosen.some(row => {
    const n = entered(docs[keyOf(row)], locale);
    return n <= 0 || n > minor(row.openAmount);
  });
  const blocked = !attempt && (!source || chosen.length > MAX_DOCUMENTS || !dateValid || total <= 0 || total > available || overRefund.size > 0 || badAmount || loading || !!readError);
  const frozen = saving || !!attempt;
  const dirty = !!attempt || Object.keys(docs).length > 0;
  useEffect(() => onDirty(dirty || saving), [dirty, saving, onDirty]);

  useEffect(() => {
    if (lastPathCustomer.current === pathCustomer || dirty || saving) return;
    lastPathCustomer.current = pathCustomer;
    if (!pathCustomer || pathCustomer === customerId) return;
    setCustomerId(pathCustomer); setCurrency(""); setParty(null); setSourceKey(""); setDocs({});
  }, [pathCustomer, customerId, dirty, saving]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setPartyLoading(true); setPartyError("");
      const params = new URLSearchParams({ q: search.trim(), page: "1", pageSize: "50" });
      void api<{ items: Party[] }>("/api/customers?" + params, token, { signal: controller.signal }).then(response => {
        if (!controller.signal.aborted) setParties(Array.isArray(response.items) ? response.items : []);
      }).catch(() => { if (!controller.signal.aborted) setPartyError(t("Cari hesaplar alınamadı.", "Accounts could not be loaded.")); })
        .finally(() => { if (!controller.signal.aborted) setPartyLoading(false); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, token, locale]);

  useEffect(() => {
    if (!customerId) return;
    const controller = new AbortController();
    void api<Party>("/api/customers/" + encodeURIComponent(customerId), token, { signal: controller.signal }).then(response => {
      if (!controller.signal.aborted && response.id === customerId) {
        setParty(response); setCurrency(current => current || response.currencyCode);
      }
    }).catch(() => { if (!controller.signal.aborted) setReadError(t("Cari hesap okunamadı.", "The account could not be loaded.")); });
    return () => controller.abort();
  }, [customerId, token, locale]);

  useEffect(() => {
    const controller = new AbortController();
    void api<{ code: string; label: string }[]>("/api/customers/currency-options", token, { signal: controller.signal }).then(response => {
      if (!controller.signal.aborted && Array.isArray(response)) setCurrencies(response.filter(x => typeof x.code === "string"));
    }).catch(() => { /* Selected party's default remains available. */ });
    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    if (!customerId || !currency) return;
    const controller = new AbortController();
    setLoading(true); setReadError("");
    const context = new URLSearchParams({ customerId, currencyCode: currency });
    void api<Options>(endpoint + "/options?" + context, token, { signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(response.sources) || !Array.isArray(response.documents)) throw new Error("invalid-options");
      setData({ key: workKey, options: response });
      setSourceKey(current => {
        if (response.sources.some(row => keyOf(row) === current)) return current;
        return response.sources[0] ? keyOf(response.sources[0]) : "";
      });
    }).catch(() => {
      if (!controller.signal.aborted) {
        setData(null);
        setReadError(t("Hesap kapatma bilgileri alınamadı.", "Account closing options could not be loaded."));
      }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [customerId, currency, workKey, token, locale, revision]);

  const resetSelection = () => { setDocs({}); setSourceKey(""); setFilter(""); setError(""); setNotice(""); setReadError(""); setData(null); };
  function selectParty(id: string) {
    if (frozen || id === customerId) return;
    const next = parties.find(row => row.id === id) ?? null;
    resetSelection(); setCustomerId(id); setParty(next); setCurrency(next?.currencyCode ?? "");
  }
  function toggle(row: Document, selected: boolean) {
    if (frozen) return;
    setDocs(current => {
      const key = keyOf(row);
      if (!selected) { const next = { ...current }; delete next[key]; return next; }
      const used = Object.values(current).reduce((sum, text) => sum + entered(text, locale), 0);
      const n = Math.max(0, Math.min(available - used, minor(row.openAmount), remainingForInvoice(row.invoiceId, current)));
      return { ...current, [key]: n > 0 ? valueText(n) : "" };
    });
  }
  function selectVisible(checked: boolean) {
    if (frozen) return;
    setDocs(current => {
      const next = { ...current };
      let remainder = available - Object.values(current).reduce((sum, text) => sum + entered(text, locale), 0);
      for (const row of visible) {
        const key = keyOf(row);
        if (!checked) delete next[key];
        else if (!Object.hasOwn(next, key) && remainder > 0 && Object.keys(next).length < MAX_DOCUMENTS) {
          const n = Math.min(remainder, minor(row.openAmount), remainingForInvoice(row.invoiceId, next));
          if (n > 0) { next[key] = valueText(n); remainder -= n; }
        }
      }
      return next;
    });
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || blocked || showHistory) return;
    const body: Attempt | null = attempt ?? (source ? {
      requestId: crypto.randomUUID(), customerId, currencyCode: currency, closingDate: date, sourceKind: source.kind, sourceId: source.id,
      lines: chosen.map(row => ({ documentKind: row.kind, documentId: row.id, amount: entered(docs[keyOf(row)], locale) / 100 })),
    } : null);
    if (!body) return;
    writing.current = true; setSaving(true); setError(""); setNotice("");
    setAttempt(body);
    rememberPending(pendingScope, body);
    const unlock = () => {
      setAttempt(null);
      pendingAttempts.delete(pendingScope);
    };
    try {
      const saved = await api<{ id: string; requestId: string }>(endpoint, token, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!saved?.id || saved.requestId !== body.requestId) throw new Error("Unconfirmed allocation");
      unlock(); setDocs({}); setNotice(t("Eşleştirme kaydedildi.", "Matching saved.")); setRevision(n => n + 1);
    } catch (failure) {
      const status = typeof failure === "object" && failure !== null && "status" in failure ? Number(failure.status) : 0;
      if ([400, 403, 404, 409, 422].includes(status)) {
        unlock();
        if (status === 404 || status === 409) setDocs({});
        setError(failure instanceof Error ? failure.message : t("Eşleştirme kaydedilemedi.", "Matching could not be saved."));
        setRevision(n => n + 1);
      } else setError(t("Sonuç doğrulanamadı. Bu ekranda aynı eşleştirmeyi yeniden deneyebilirsiniz. Sayfa yenilendiyse önce Geçmiş bölümünü kontrol edin.", "The result could not be verified. You can retry the same matching here. If you reloaded the page, check History before submitting again."));
    } finally { writing.current = false; setSaving(false); }
  }
  const labelFor = (kind: string) => kind === "SupplierPayment" ? t("Tedarikçiye ödeme", "Supplier payment")
    : kind === "SupplierRefund" ? t("Tedarikçiden iade tahsilatı", "Supplier refund receipt") : kind === "CustomerRefund" ? t("Müşteriye iade ödemesi", "Customer refund payment") : t("Müşteri tahsilatı", "Customer receipt");
  const documentTitle = source?.kind === "SupplierPayment" ? t("Açık alış faturaları", "Open purchase invoices")
    : source?.kind === "SupplierRefund" ? t("Açık alış iadeleri", "Open purchase returns")
    : source?.kind === "CustomerRefund" ? t("Açık satış iadeleri", "Open sales returns") : source ? t("Açık satış faturaları", "Open sales invoices") : t("Açık belgeler", "Open documents");
  const dateText = (raw: string) => en ? raw : raw.split("-").reverse().join(".");
  const summaryAvailable = attempt && !source ? attempt.lines.reduce((sum, line) => sum + minor(line.amount), 0) : available;
  const summaries = [
    [t("Hareket tutarı", "Movement amount"), source ? minor(source.amount) : summaryAvailable],
    [t("Eşleştirilen", "Matched amount"), attempt && !source ? summaryAvailable : total],
    [t("Dağıtılmamış", "Unallocated"), Math.max(0, summaryAvailable - (attempt && !source ? summaryAvailable : total))],
  ] as const;
  const availableCurrencies = [...new Set([currency, party?.currencyCode ?? "", ...currencies.map(x => x.code)])].filter(Boolean);
  return <CreateSurface title={t("Hesap Kapatma", "Account matching")} titleIcon={<Calculator size={32} />}
    subtitle={t("Kayıtlı para hareketlerini açık belgelerle eşleştirin.", "Match recorded money movements to open documents.")}
    locale={locale} busy={saving} blocked={blocked || showHistory} dirty={dirty} error={error} clearError={() => setError("")} notice={notice}
    primary={attempt ? t("Aynı Eşleştirmeyi Yeniden Dene", "Retry same matching") : t("Eşleştirmeyi Kaydet", "Save matching")}
    formClassName="nx-account-closing" onSubmit={submit} onCancel={() => requestClosePage(ACCOUNT_CLOSING_PAGE)}>
    <div className="nx-closing-filters">
      <div><label htmlFor="nx-closing-party">{t("Cari hesap", "Account")}</label>
        <SearchableRecordPicker id="nx-closing-party" title={t("Cari hesap", "Account")} locale={locale}
          selectedId={customerId} selectedLabel={party?.name} disabled={frozen}
          options={parties.map(row => ({ id: row.id, label: row.name, description: row.code }))}
          onSelect={selectParty} onSearchChange={setSearch} loading={partyLoading} error={partyError} serverFiltered
          placeholder={t("Cari hesap seçin", "Select account")} searchPlaceholder={t("Cari kodu veya ünvanı", "Account code or name")}
          emptyMessage={t("Cari hesap bulunamadı", "No accounts found")} /></div>
      <label>{t("Döviz", "Currency")}<select value={currency} disabled={frozen || !customerId} onChange={event => { resetSelection(); setCurrency(event.target.value); }}>
        {!currency && <option value="" disabled>{t("Seçin", "Select")}</option>}
        {availableCurrencies.map(code => <option key={code} value={code}>{code}</option>)}
      </select></label>
      <label>{t("Kapatma tarihi", "Matching date")}<input type="date" max={localDateString()} value={date}
        disabled={frozen} onChange={event => setDate(event.target.value)} /></label>
    </div>
    {readError && <p className="nx-closing-error" role="alert">{readError} <button type="button" className="secondary"
      onClick={() => setRevision(n => n + 1)}>{t("Yenile", "Refresh")}</button></p>}
    <div className="nx-closing-panels" aria-busy={loading || saving}>
      <section className="nx-closing-panel nx-closing-movements">
        <header><h2>{t("Eşleştirilecek hareket", "Movement to match")}</h2></header>
        <div className="nx-closing-source-list">
          {options?.sources.map(row => <label key={keyOf(row)} className={keyOf(row) === sourceKey ? "is-current" : ""}>
            <input type="radio" name="account-closing-source" checked={keyOf(row) === sourceKey} disabled={frozen}
              onChange={() => { setSourceKey(keyOf(row)); setDocs({}); setFilter(""); setNotice(""); }} />
            <span><strong>{labelFor(row.kind)}</strong><small>{row.code} <span aria-hidden="true">|</span> {dateText(row.date)}</small></span>
            <b>{money(minor(row.availableAmount))}</b>
          </label>)}
          {!options?.sources.length && <p className="nx-closing-empty">{loading ? t("Yükleniyor…", "Loading…") : !customerId
            ? t("Önce bir cari hesap seçin.", "Select an account first.") : t("Eşleştirilebilecek hareket yok.", "No movements available to match.")}</p>}
        </div>
        <footer><strong>{t("Kullanılabilir tutar", "Available amount")}</strong><b>{money(summaryAvailable)}</b></footer>
      </section>
      <section className="nx-closing-panel">
        <header><h2>{documentTitle}</h2><label className="nx-closing-search"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label={t("Belge no ile ara", "Search by document number")} placeholder={t("Belge no ile ara", "Search by document number")}
            value={filter} onChange={event => setFilter(event.target.value)} /></label></header>
        <div className="tenant-page-embedded-grid nx-closing-grid">
          <AdvancedDataGrid gridId="customer-account-closing.documents" aria-label={documentTitle} embedded hideSearch hideFilters hideExport hideExportCommand
            hideColumnChooser hidePivot hideFooter enableRowSelection={false} initialPinned={{ 0: "left" }} initialColumnWidths={[42,140,115,123,144,108]}>
            <thead><tr><th aria-label={t("Seçim", "Selection")}><input type="checkbox" aria-label={t("Görünen belgeleri seç", "Select visible documents")} disabled={frozen || !visible.length}
              checked={!!visible.length && visible.every(row => Object.hasOwn(docs, keyOf(row)))} onChange={event => selectVisible(event.target.checked)} /></th>
              <th>{t("Belge no", "Document no.")}</th><th>{t("Tarih", "Date")}</th><th className="nx-num">{t("Açık tutar", "Open amount")}</th>
              <th className="nx-num">{t("Kapatılacak", "To match")}</th><th className="nx-num">{t("Kalan", "Remaining")}</th></tr></thead>
            <tbody>{visible.map(row => {
              const key = keyOf(row); const selected = Object.hasOwn(docs, key);
              const assigned = selected ? entered(docs[key], locale) : 0;
              return <tr key={key}>
                <td><input type="checkbox" aria-label={t(row.code + " belgesini seç", "Select " + row.code)} checked={selected} disabled={frozen}
                  onChange={event => toggle(row, event.target.checked)} /></td>
                <td>{row.code}</td><td><time dateTime={row.date}>{dateText(row.date)}</time></td><td className="nx-num">{money(minor(row.openAmount))}</td>
                <td className="nx-num"><input className="nx-closing-amount" inputMode="decimal" aria-label={t(row.code + " kapatılacak tutar", row.code + " amount to match")}
                  disabled={!selected || frozen} value={docs[key] ?? ""} aria-invalid={selected && (assigned <= 0 || assigned > minor(row.openAmount) || !!row.invoiceId && overRefund.has(row.invoiceId)) || undefined}
                  onChange={event => { const value = event.target.value; setDocs(current => ({ ...current, [key]: value })); }} /></td>
                <td className="nx-num">{money(Math.max(0, minor(row.openAmount) - assigned))}</td>
              </tr>;
            })}
            {!visible.length && <tr><td colSpan={6} className="table-empty">{t("Gösterilecek açık belge yok.", "No open documents to show.")}</td></tr>}</tbody>
          </AdvancedDataGrid>
        </div>
      </section>
    </div>
    <dl className="nx-closing-summary" aria-live="polite">{summaries.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{money(amount)}</dd></div>)}</dl>
    <div className="nx-closing-note-bar"><p className="nx-closing-note">{t("Yeni kasa veya banka hareketi oluşmaz.", "No new cash or bank movement is created.")}</p>
      <button type="button" className="secondary" ref={historyButton} disabled={!customerId || !currency || frozen} onClick={() => setShowHistory(true)}>
        <History size={14} aria-hidden="true" /> {t("Geçmiş", "History")}
      </button></div>
    {showHistory && <AccountClosingHistory token={token} customerId={customerId} currency={currency} locale={locale} labelFor={labelFor}
      onClose={() => { setShowHistory(false); requestAnimationFrame(() => historyButton.current?.focus()); }} onReversed={() => { setDocs({}); setNotice(""); setRevision(n => n + 1); }} />}
    {!attempt && (chosen.length > MAX_DOCUMENTS || total > available || overRefund.size > 0 || badAmount || (chosen.length > 0 && !dateValid)) && <p className="nx-closing-error" role="status">
      {chosen.length > MAX_DOCUMENTS ? t("Tek seferde en fazla 100 belge eşleştirilebilir.", "You can match up to 100 documents at once.")
        : total > available ? t("Eşleştirilen toplam, kullanılabilir tutarı aşamaz.", "The matched total cannot exceed the available amount.")
        : overRefund.size > 0 ? t("Aynı faturaya bağlı iadelerin toplamı, faturanın iade edilebilir tutarını aşamaz.", "Returns for the same invoice cannot exceed its available refund amount in total.")
        : badAmount ? t("Belge tutarları sıfırdan büyük olmalı ve açık tutarı aşmamalıdır.", "Each amount must be positive and within the open amount.")
        : t("Kapatma tarihi hareket ve belge tarihlerinden önce veya ileriki bir gün olamaz.", "The matching date cannot precede source or document dates or be in the future.")}</p>}
  </CreateSurface>;
}
