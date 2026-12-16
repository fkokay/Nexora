import { useEffect, useRef, useState, type FormEvent } from "react";
import { Ban, Banknote, Building2, CircleCheck, ListOrdered } from "lucide-react";
import { api } from "../../erpApi";
import { localDateString } from "../../dateUtils";
import type { FinancialAccount } from "../../erp-types";
import { openWorkspacePage, requestClosePage, usePageParams } from "../../pageNavigation";
import { CreateSurface, type Locale } from "../../request-create/CreateSurface";
import { NativeSelectEmptyOption } from "../../design/NativeSelectEmptyOption";
import "./customer-free-receipt.css";

export const FREE_RECEIPT_PAGE = "customer-free-receipt";
export const FREE_PAYMENT_PAGE = "supplier-free-payment";
const receiptEndpoint = "/api/customer-collections/standalone";
const paymentEndpoint = "/api/purchasing/payments/standalone";
type Method = "Cash" | "Bank transfer";
type CounterpartySide = "Customer" | "Supplier";
type Customer = { id: string; code: string; name: string; type: string; isActive: boolean; currencyCode: string };
type Draft = { date: string; amount: string; method: Method; accountId: string; reference: string; side?: CounterpartySide };
type ReceiptBody = { requestId: string; customerId: string; collectionDate: string; amount: number;
  currencyCode: string; paymentMethod: Method; financialAccountId: string; reference?: string; counterpartySide?: CounterpartySide };
type Attempt = { body: ReceiptBody; draft: Draft };
type Saved = { id: string; code: string; customerId?: string; supplierId?: string; status?: string };
type BalanceTotals = {
  customerId: string; currencyCode: string; debitTotal: number; creditTotal: number; balance: number;
};
type BalanceState = { key: string; totals?: BalanceTotals };
const fresh = (): Draft => ({ date: localDateString(), amount: "", method: "Cash", accountId: "", reference: "" });
const isEligible = (customer: Customer) => customer.isActive === true
  && ["Customer", "Supplier", "Both", "Dealer"].includes(customer.type);
const toAmount = (input: string) => /^[0-9]{1,13}(?:[.,][0-9]{1,2})?$/.test(input.trim())
  ? Number(input.trim().replace(",", ".")) : 0;
function attemptKey(token: string, tenantId: string, customerId: string, outgoing: boolean) {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const subject: unknown = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="))).sub;
    return typeof subject === "string" && subject && customerId ? (outgoing ? "nexora.free-payment.v1:" : "nexora.free-receipt.v1:") + tenantId + ":" + subject + ":" + customerId : null;
  } catch { return null; }
}
function readAttempt(key: string | null, customerId: string): Attempt | null {
  try {
    const stored: Attempt | null = key ? JSON.parse(sessionStorage.getItem(key) ?? "null") : null;
    return stored?.body.customerId === customerId && stored.body.requestId && stored.draft ? stored : null;
  } catch { return null; }
}

export default function CustomerFreeReceiptPage({ token, tenantId, locale, onDirty, outgoing = false }: {
  token: string; tenantId: string; locale: Locale; onDirty: (dirty: boolean) => void; outgoing?: boolean;
}) {
  const workspaceKey = outgoing ? FREE_PAYMENT_PAGE : FREE_RECEIPT_PAGE;
  const requestedId = usePageParams(workspaceKey)[outgoing ? "supplierId" : "customerId"] ?? "";
  const [customerId, setCustomerId] = useState(requestedId);
  const storageKey = attemptKey(token, tenantId, customerId, outgoing);
  const [attempt, setAttempt] = useState(() => readAttempt(storageKey, customerId));
  const [draft, setDraft] = useState<Draft>(() => attempt?.draft ?? fresh());
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);
  const [revision, setRevision] = useState(0);
  const [balanceRevision, setBalanceRevision] = useState(0);
  const [balanceState, setBalanceState] = useState<BalanceState | null>(null);
  const writing = useRef(false);
  const en = locale === "en";
  const tr = (turkish: string, english: string) => en ? english : turkish;
  const dirty = !saved && Boolean(attempt || draft.amount || draft.accountId || draft.reference || draft.side || draft.method !== "Cash" || draft.date !== localDateString());
  const incomplete = !customer || !isEligible(customer) || !customer.currencyCode;
  const mixedParty = customer?.type === "Both";
  const side: CounterpartySide | undefined = attempt?.body.counterpartySide ?? (mixedParty ? draft.side
    : customer?.type === "Supplier" ? "Supplier"
    : customer?.type === "Customer" || customer?.type === "Dealer" ? "Customer" : undefined);
  const sideLabel = side === "Supplier" ? tr("Tedarikçi", "Supplier") : side === "Customer" ? tr("Müşteri", "Customer") : "—";
  const matchingAccounts = accounts.filter(account => account.isActive && account.currencyCode === customer?.currencyCode
    && account.type === (draft.method === "Cash" ? "Cash" : "Bank"));

  useEffect(() => { onDirty(dirty || busy); }, [dirty, busy, onDirty]);
  useEffect(() => {
    if (!requestedId || requestedId === customerId || dirty || busy) return;
    const pending = readAttempt(attemptKey(token, tenantId, requestedId, outgoing), requestedId);
    setCustomerId(requestedId);
    setAttempt(pending);
    setDraft(pending?.draft ?? fresh());
    setSaved(null);
  }, [requestedId, customerId, dirty, busy, tenantId, token, outgoing]);
  useEffect(() => {
    if (!customerId) { setLoading(false); return; }
    const controller = new AbortController();
    setCustomer(null);
    setAccounts([]);
    setLoading(true);
    setError("");
    void Promise.all([
      api<Customer>("/api/customers/" + encodeURIComponent(customerId), token, { signal: controller.signal }),
      api<FinancialAccount[]>("/api/finance/accounts/", token, { signal: controller.signal }),
    ]).then(([selected, available]) => {
      if (controller.signal.aborted) return;
      if (selected?.id !== customerId || !Array.isArray(available)) throw new Error(en ? "The account data could not be verified." : "Cari ve hesap bilgileri doğrulanamadı.");
      setCustomer(selected);
      setAccounts(available);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : en ? "Could not load accounts." : "Hesaplar yüklenemedi.");
    }).finally(() => !controller.signal.aborted && setLoading(false));
    return () => controller.abort();
  }, [customerId, en, revision, token]);

  const balanceId = customer?.id === customerId && !incomplete ? customerId : "";
  const balanceCurrency = balanceId ? customer?.currencyCode ?? "" : "";
  const balanceKey = balanceId ? JSON.stringify([balanceId, balanceCurrency, balanceRevision]) : "";
  const currentBalance = balanceState && balanceState.key === balanceKey ? balanceState : null;
  useEffect(() => {
    if (!balanceKey) return;
    const controller = new AbortController();
    const update = (totals?: BalanceTotals) => {
      if (!controller.signal.aborted) setBalanceState({ key: balanceKey, totals });
    };
    void api<Partial<BalanceTotals>>("/api/customers/" + encodeURIComponent(balanceId) + "/balance?includeLedgerTotals=true",
      token, { signal: controller.signal }).then(data => {
      if (data?.customerId !== balanceId || data.currencyCode !== balanceCurrency
        || typeof data.debitTotal !== "number" || !Number.isFinite(data.debitTotal)
        || typeof data.creditTotal !== "number" || !Number.isFinite(data.creditTotal)
        || typeof data.balance !== "number" || !Number.isFinite(data.balance)) { update(); return; }
      update({
        customerId: balanceId, currencyCode: balanceCurrency, debitTotal: data.debitTotal,
        creditTotal: data.creditTotal, balance: data.balance,
      });
    }).catch(() => update());
    return () => controller.abort();
  }, [balanceId, balanceCurrency, balanceKey, token]);

  const patch = (values: Partial<Draft>) => { setError(""); setDraft(current => ({ ...current, ...values })); };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || saved) return;
    const previous = attempt;
    const amount = toAmount(draft.amount);
    if (!previous && (loading || incomplete || !customer || !side)) return;
    if (!previous && (!draft.date || amount <= 0 || !matchingAccounts.some(account => account.id === draft.accountId))) {
      setError(tr("Geçerli tarih, pozitif tutar ve uygun kasa/banka hesabı seçin.", "Enter a valid date, positive amount and matching financial account."));
      return;
    }
    const transaction = previous ?? { body: {
      requestId: crypto.randomUUID(), customerId, collectionDate: draft.date, amount, currencyCode: customer!.currencyCode,
      paymentMethod: draft.method, financialAccountId: draft.accountId, counterpartySide: side, ...(draft.reference.trim() ? { reference: draft.reference.trim() } : {})
    }, draft };
    if (!previous && !storageKey) {
      setError(tr("Oturum doğrulanamadı. Kayıt gönderilmedi.", "The session could not be verified. No request was submitted."));
      return;
    }
    if (!previous && storageKey) {
      try { sessionStorage.setItem(storageKey, JSON.stringify(transaction)); }
      catch {
        setError(tr("İşlem güvenliği için bu sekmede oturum depolaması gerekli. Kayıt gönderilmedi.", "Session storage is required to safely save this transaction. No request was sent."));
        return;
      }
    }
    writing.current = true;
    setBusy(true);
    setError("");
    setAttempt(transaction);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30_000);
    function clearStored() { try { if (storageKey) sessionStorage.removeItem(storageKey); } catch { /* optional */ } }
    try {
      const { customerId: partyId, collectionDate: date, ...values } = transaction.body;
      const body = outgoing ? { ...values, supplierId: partyId, paymentDate: date } : transaction.body;
      const response = await api<Saved>(outgoing ? paymentEndpoint : receiptEndpoint, token,
        { method: "POST", body: JSON.stringify(body), signal: controller.signal });
      if (!response?.id || !response.code || (outgoing ? response.supplierId : response.customerId) !== partyId) throw new Error("Invalid transaction response");
      setSaved(response);
      setBalanceRevision(value => value + 1);
      setAttempt(null);
      clearStored();
    } catch (cause: unknown) {
      const status = (cause as { status?: number } | null)?.status;
      if (!previous && status !== undefined && [400, 401, 403, 404, 422].includes(status)) {
        setAttempt(null);
        clearStored();
        setError(cause instanceof Error ? cause.message : tr(outgoing ? "Ödeme kaydedilemedi." : "Tahsilat kaydedilemedi.", outgoing ? "Payment could not be saved." : "Receipt could not be saved."));
      } else {
        setError(tr("Sonuç doğrulanamadı. Yeni bir işlem açmayın. Aynı isteği güvenle yeniden doğrulayabilirsiniz.", "Result could not be verified. Do not start a new transaction. You can safely recheck the same request."));
      }
    } finally {
      window.clearTimeout(timer);
      writing.current = false;
      setBusy(false);
    }
  }

  const displayCurrency = attempt?.body.currencyCode ?? customer?.currencyCode ?? "—";
  const formatted = amountFormat(toAmount(draft.amount), displayCurrency, en);
  const disabled = !!attempt || !!saved || busy || loading || incomplete;
  const voided = saved?.status === "Voided";
  return <CreateSurface formClassName="nx-free-receipt-screen" title={tr(outgoing ? "Serbest Ödeme" : "Serbest Tahsilat", outgoing ? "Standalone payment" : "Standalone receipt")} locale={locale} busy={busy}
    dirty={dirty} blocked={!!saved || (!attempt && (loading || incomplete || !side || !matchingAccounts.length))}
    error={error} clearError={() => setError("")}
    notice={saved ? voided
      ? tr(saved.code + (outgoing ? " numaralı ödeme daha önce iptal edilmiş." : " numaralı tahsilat daha önce iptal edilmiş."), (outgoing ? "Payment " : "Receipt ") + saved.code + " was previously voided.")
      : tr(saved.code + (outgoing ? " numaralı ödeme kaydedildi." : " numaralı tahsilat kaydedildi."), (outgoing ? "Payment " : "Receipt ") + saved.code + " was saved.") : undefined}
    primary={attempt && !busy ? tr("Aynı isteği doğrula", "Recheck same request") : tr("Kaydet", "Save")}
    onSubmit={event => void submit(event)}
    onCancel={() => { openWorkspacePage({ page: "customers", params: {}, replace: false, keepParams: true }); requestClosePage(workspaceKey); }}>
    <div className="nx-free-receipt">
      <section className="dd-box nx-free-receipt-panel" aria-label={tr(outgoing ? "Ödeme bilgileri" : "Tahsilat bilgileri", outgoing ? "Payment details" : "Receipt details")}>
        <h2>{tr(outgoing ? "Ödeme bilgileri" : "Tahsilat bilgileri", outgoing ? "Payment details" : "Receipt details")}</h2>
        <div className="nx-free-receipt-customer">
          <Building2 aria-hidden="true" size={18} />
          <div><span>{tr("Cari hesap", "Counterparty account")}</span><strong>
            {customer ? customer.code + " · " + customer.name : loading ? tr("Yükleniyor…", "Loading…") : "—"}
          </strong></div>
          {balanceId && <button type="button" className="secondary nx-free-receipt-movements"
            onClick={() => openWorkspacePage({ page: "customer-ledger", params: { customerId: balanceId }, replace: false, from: workspaceKey })}>
            <ListOrdered size={16} aria-hidden="true" /><span>{tr("Hareketler", "Transactions")}</span>
          </button>}
        </div>
        {balanceId && <section className="nx-free-receipt-balances" aria-label={tr("Cari borç, alacak ve bakiye", "Account debit, credit, and balance")}
          aria-busy={!currentBalance}>
          <dl>
            {([
              [tr("Cari Borç", "Account debit"), currentBalance?.totals?.debitTotal],
              [tr("Cari Alacak", "Account credit"), currentBalance?.totals?.creditTotal],
              [tr("Cari Bakiye", "Account balance"), currentBalance?.totals?.balance],
            ] as const).map(([label, value]) => <div key={label}>
              <dt>{label}</dt><dd>{value === undefined ? "—" : amountFormat(value, balanceCurrency, en)}</dd>
            </div>)}
          </dl>
          {currentBalance && !currentBalance.totals && <p role="status">{tr("Cari toplamları alınamadı.", "Account totals are unavailable.")}</p>}
        </section>}
        {!customerId && <p>{tr("Cari Hesaplar listesinden bir cari seçin.", "Select an account from the Accounts list.")}</p>}
        {customer && incomplete && <p role="alert">{tr(outgoing ? "Bu cari ödeme için uygun değil veya dövizi tanımlı değil." : "Bu cari tahsilat için uygun değil veya dövizi tanımlı değil.", "This account is not eligible or has no currency defined.")}</p>}
        {!loading && customerId && !customer && <button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>{tr("Yeniden yükle", "Reload")}</button>}
        {attempt && !saved && !busy && <p role="status">{tr("Önceki gönderimin sonucu henüz doğrulanmadı.", "The previous submission has not been verified yet.")}</p>}
        <fieldset className="nx-create-fields nx-free-receipt-fields" disabled={disabled}>
          <label className="nx-free-receipt-side"><span>{tr("Cari işlem türü", "Counterparty side")}{mixedParty && " *"}</span>
            {mixedParty ? <select required value={side ?? ""} onChange={event => patch({
              side: event.target.value === "Supplier" ? "Supplier" : event.target.value === "Customer" ? "Customer" : undefined
            })}>
              <NativeSelectEmptyOption value={side ?? ""} required>{tr("Tür seçin", "Select side")}</NativeSelectEmptyOption>
              <option value="Customer">{tr("Müşteri", "Customer")}</option>
              <option value="Supplier">{tr("Tedarikçi", "Supplier")}</option>
            </select> : <output>{sideLabel}</output>}
          </label>
          <label><span>{tr(outgoing ? "Ödeme tarihi" : "Tahsilat tarihi", outgoing ? "Payment date" : "Receipt date")} *</span><input className="input-field" type="date" required value={draft.date} onChange={e => patch({ date: e.target.value })}/></label>
          <label><span>{tr("Tutar", "Amount")} *</span><input className="input-field" inputMode="decimal" maxLength={16} required value={draft.amount} placeholder="0,00" onChange={e => patch({ amount: e.target.value })}/></label>
          <label><span>{tr("Döviz", "Currency")}</span><output>{displayCurrency}</output></label>
          <label><span>{tr("Ödeme yöntemi", "Payment method")} *</span><select value={draft.method} onChange={e => patch({ method: e.target.value === "Cash" ? "Cash" : "Bank transfer", accountId: "" })}>
            <option value="Cash">{tr("Nakit", "Cash")}</option><option value="Bank transfer">{tr("Havale / EFT", "Bank transfer")}</option>
          </select></label>
          <label className="nx-free-receipt-account"><span>{draft.method === "Cash" ? tr("Kasa", "Cash account") : tr("Banka hesabı", "Bank account")} *</span>
            <select required value={draft.accountId} onChange={e => patch({ accountId: e.target.value })}>
              <NativeSelectEmptyOption value={draft.accountId} required>{tr("Hesap seçin", "Select account")}</NativeSelectEmptyOption>
              {matchingAccounts.map(account => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
            </select>
          </label>
          <label className="nx-free-receipt-reference"><span>{tr("Referans (isteğe bağlı)", "Reference (optional)")}</span><input className="input-field" maxLength={120} value={draft.reference} onChange={e => patch({ reference: e.target.value })}/></label>
        </fieldset>
        {!loading && !incomplete && !matchingAccounts.length && !saved && <p>{tr("Bu yöntem ve döviz için etkin finans hesabı bulunamadı.", "No active financial account matches this method and currency.")}</p>}
        {saved ? <p className="nx-free-receipt-foot">{voided ? <Ban size={16} aria-hidden="true"/> : <CircleCheck size={16} aria-hidden="true"/>}{voided ? tr(outgoing ? "İptal edilmiş ödeme." : "İptal edilmiş tahsilat.", outgoing ? "Voided payment." : "Voided receipt.") : tr(outgoing ? "Ödeme kaydedildi." : "Tahsilat tamamlandı.", outgoing ? "Payment saved." : "Receipt saved.")}</p>
          : <p className="nx-free-receipt-foot"><Banknote size={16} aria-hidden="true"/>{tr("Kayıt öncesinde cari hesabı, yöntemi ve tutarı kontrol edin.", "Check the account, method and amount before saving.")}</p>}
      </section>
      <aside className="nx-free-receipt-summary" aria-label={tr(outgoing ? "Ödeme özeti" : "Tahsilat özeti", outgoing ? "Payment summary" : "Receipt summary")}>
        <div className="nx-free-receipt-summary-heading"><Banknote size={16} aria-hidden="true"/><h2>{tr(outgoing ? "Ödeme özeti" : "Tahsilat özeti", outgoing ? "Payment summary" : "Receipt summary")}</h2></div>
        <div className="nx-free-receipt-summary-amount"><span>{tr(outgoing ? "Toplam ödeme" : "Toplam tahsilat", outgoing ? "Total payment" : "Total receipt")}</span><strong>{formatted}</strong></div>
        <p>{tr(outgoing ? "Kasa veya banka çıkışı ve cari borç hareketi kaydedilir. Faturaya mahsup edilmez." : "Kasa veya banka girişi ve cari alacak hareketi kaydedilir. Faturaya mahsup edilmez.",
          outgoing ? "Posts a cash or bank outflow and a counterparty debit without allocating an invoice." : "Posts a cash or bank inflow and a counterparty credit without allocating an invoice.")}</p>
      </aside>
    </div>
  </CreateSurface>;
}
function amountFormat(amount: number, currency: string, en: boolean) {
  return new Intl.NumberFormat(en ? "en-GB" : "tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount) + " " + currency;
}
