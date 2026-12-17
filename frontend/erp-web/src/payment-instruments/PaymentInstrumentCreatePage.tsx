import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { authenticatedFetch } from "../authApi";
import { localDateString } from "../dateUtils";
import { problemDetail } from "../erpApi";
import { openWorkspacePage, requestClosePage, usePageParams } from "../pageNavigation";
import { PaymentInstrumentCreateForm } from "./components/PaymentInstrumentCreateForm";
import { PAYMENT_INSTRUMENT_CREATE, PAYMENT_INSTRUMENT_LIST, PAYMENT_INSTRUMENT_NOTICE, PAYMENT_INSTRUMENT_SAVED } from "./paymentInstrumentCreateNavigation";
import type { Counterparty, Direction, Draft } from "./paymentInstrumentTypes";

const initial = (direction: Direction): Draft => {
  const today = localDateString();
  return {
    type: "Check", direction, instrumentNumber: "", counterpartyName: "", counterpartyAccountId: null,
    bankName: "", currencyCode: "TRY", amount: "", issueDate: today, dueDate: today, portfolioDate: today, notes: "",
  };
};

function CreateDraft({ token, tenantId, onDirty }: { token: string; tenantId: string; onDirty?: (dirty: boolean) => void }) {
  const params = usePageParams(PAYMENT_INSTRUMENT_CREATE);
  const [base] = useState(() => initial(params.direction === "Payable" ? "Payable" : "Receivable"));
  const [draft, setDraft] = useState(base);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = (Object.keys(base) as (keyof Draft)[]).some(key => base[key] !== draft[key]);
  const submitting = useRef(false);
  const nonce = useRef<{ payload: string; requestId: string } | null>(null);
  const reportDirty = useRef(onDirty);
  reportDirty.current = onDirty;
  useEffect(() => {
    reportDirty.current?.(dirty);
    return () => reportDirty.current?.(false);
  }, [dirty]);

  const searchCounterparties = useCallback(async (query: string, direction: Direction) => {
    const getPage = async (type: string): Promise<{ items: Counterparty[] }> => {
      const params = new URLSearchParams({ page: "1", pageSize: "50", status: "Active", type });
      if (query) params.set("q", query);
      const response = await authenticatedFetch(`/api/customers/?${params}`, token, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || problemDetail(payload) || `İstek başarısız (${response.status}).`);
      }
      return response.json();
    };
    const [direct, both] = await Promise.all([getPage(direction === "Receivable" ? "Customer" : "Supplier"), getPage("Both")]);
    return [...direct.items, ...both.items].filter(item => item.isActive).sort((a, b) => a.name.localeCompare(b.name, "tr-TR"));
  }, [token]);

  function returnToList() {
    openWorkspacePage({ page: PAYMENT_INSTRUMENT_LIST, from: PAYMENT_INSTRUMENT_CREATE, params: {}, replace: false, keepParams: true });
    requestClosePage(PAYMENT_INSTRUMENT_CREATE);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    const payload = { ...draft, counterpartyAccountId: draft.counterpartyAccountId || null,
      amount: Number(draft.amount), currencyCode: draft.currencyCode.toUpperCase() };
    const serialized = JSON.stringify(payload);
    try {
      if (nonce.current?.payload !== serialized) nonce.current = { payload: serialized, requestId: crypto.randomUUID() };
      const response = await authenticatedFetch("/api/finance/payment-instruments/", token, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: nonce.current.requestId }),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new Error(problem?.error || problemDetail(problem) || (response.status === 403
          ? "Erişim reddedildi (403). Bu çek/senet işlemi için firma yöneticisi (TenantAdmin) rolü gerekir."
          : `İstek başarısız (${response.status}).`));
      }
      // The mounted list refreshes in place, preserving its filters and any open record.
      window.dispatchEvent(new CustomEvent(PAYMENT_INSTRUMENT_SAVED, { detail: { tenantId } }));
      reportDirty.current?.(false);
      openWorkspacePage({ page: PAYMENT_INSTRUMENT_LIST, from: PAYMENT_INSTRUMENT_CREATE, params: {}, replace: false,
        keepParams: true, notice: PAYMENT_INSTRUMENT_NOTICE });
      requestClosePage(PAYMENT_INSTRUMENT_CREATE);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <PaymentInstrumentCreateForm
    draft={draft} busy={busy} error={error} dirty={dirty} onDraftChange={setDraft}
    onDismissError={() => setError("")} onSubmit={event => void submit(event)}
    onCancel={() => { if (!submitting.current) returnToList(); }} searchCounterparties={searchCounterparties}
  />;
}

export default function PaymentInstrumentCreatePage({ role, ...props }: {
  token: string; tenantId: string; role: string; onDirty?: (dirty: boolean) => void;
}) {
  // The route can be opened by URL but must not even load Cari options without the existing create role.
  return role === "TenantAdmin" ? <CreateDraft key={props.tenantId} {...props} /> :
    <section className="panel" role="status">Çek/senet kaydını yalnız firma yöneticisi ekleyebilir.</section>;
}
