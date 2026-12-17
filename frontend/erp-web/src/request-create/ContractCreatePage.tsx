import { useEffect, useRef, useState, type FormEvent } from "react";
import { localDateString } from "../dateUtils";
import { api } from "../erpApi";
import SearchableRecordPicker from "../SearchableRecordPicker";
import type { Contract, ContractType, Counterparty, CounterpartyPage, SourceKind, SourceOption, SourcePage } from "../commercial-contracts/types";
import { CreateSurface, type Locale } from "./CreateSurface";
import { finishRequestCreate } from "./requestCreateNavigation";

const sourceCodes = { "sales-quote": "SalesQuote", "sales-order": "SalesOrder", "purchase-quote": "PurchaseSupplierQuote", "purchase-order": "PurchaseOrder" } as const;
const pageSize = 25;
const identity = () => ({ type: "Sales" as ContractType, code: "", currency: "TRY", from: localDateString(), through: `${new Date().getFullYear()}-12-31` });

function PickerPaging({ en, page, total, loading, onChange }: { en: boolean; page: number; total: number; loading: boolean; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1 && page === 1) return null;
  return <div className="nx-create-paging">
    <span>{en ? "Page" : "Sayfa"} {page} / {pages}</span>
    <button type="button" className="secondary" disabled={loading || page <= 1} onClick={() => onChange(page - 1)}>{en ? "Previous" : "Önceki"}</button>
    <button type="button" className="secondary" disabled={loading || page >= pages} onClick={() => onChange(page + 1)}>{en ? "Next" : "Sonraki"}</button>
  </div>;
}

export default function ContractCreatePage({ token, role, locale, onDirty }: { token: string; role: string; locale: Locale; onDirty: (dirty: boolean) => void }) {
  const admin = role === "TenantAdmin";
  const en = locale === "en";
  const tr = (turkish: string, english: string) => en ? english : turkish;
  const [initial] = useState(identity);
  const [form, setForm] = useState(initial);
  const [party, setParty] = useState<Counterparty | null>(null);
  const [parties, setParties] = useState<CounterpartyPage | null>(null);
  const [partyQuery, setPartyQuery] = useState("");
  const [partyPage, setPartyPage] = useState(1);
  const [partyLoading, setPartyLoading] = useState(false);
  const [kind, setKind] = useState<SourceKind>("none");
  const [source, setSource] = useState<SourceOption | null>(null);
  const [sources, setSources] = useState<SourcePage | null>(null);
  const [sourceQuery, setSourceQuery] = useState("");
  const [sourcePage, setSourcePage] = useState(1);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const idempotencyKey = useRef<string | null>(null);
  const dirty = !!party || kind !== "none" || !!source || JSON.stringify(initial) !== JSON.stringify(form);
  useEffect(() => { onDirty(dirty || busy); }, [dirty, busy, onDirty]);

  useEffect(() => {
    if (!admin) return;
    let cancelled = false;
    setPartyLoading(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ type: form.type, page: String(partyPage), pageSize: String(pageSize) });
      if (partyQuery.trim()) params.set("q", partyQuery.trim());
      void api<CounterpartyPage>(`/api/commercial-contracts/counterparties?${params}`, token)
        .then((result) => { if (!cancelled) setParties(result); })
        .catch((cause: Error) => { if (!cancelled) { setParties(null); setError(cause.message); } })
        .finally(() => { if (!cancelled) setPartyLoading(false); });
    }, partyQuery ? 300 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [admin, form.type, partyPage, partyQuery, token]);

  useEffect(() => {
    if (!admin || kind === "none" || !party || !/^[A-Z]{3}$/.test(form.currency)) { setSources(null); setSourceLoading(false); return; }
    let cancelled = false;
    setSourceLoading(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ kind: sourceCodes[kind], counterpartyId: party.id, currencyCode: form.currency, page: String(sourcePage), pageSize: String(pageSize) });
      if (sourceQuery.trim()) params.set("q", sourceQuery.trim());
      void api<SourcePage>(`/api/commercial-contracts/sources?${params}`, token)
        .then((result) => { if (!cancelled) setSources(result); })
        .catch((cause: Error) => { if (!cancelled) { setSources(null); setError(cause.message); } })
        .finally(() => { if (!cancelled) setSourceLoading(false); });
    }, sourceQuery ? 300 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [admin, kind, party, form.currency, sourcePage, sourceQuery, token]);

  function resetSource() { setSource(null); setSources(null); setSourcePage(1); setSourceQuery(""); }
  function update(partial: Partial<typeof form>) { setForm((current) => ({ ...current, ...partial })); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin || !party || (kind !== "none" && !source) || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = await api<Contract>("/api/commercial-contracts", token, {
        method: "POST",
        body: JSON.stringify({
          code: form.code.trim(), type: form.type, counterpartyId: party.id, currencyCode: form.currency, effectiveFrom: form.from, effectiveThrough: form.through,
          salesQuoteId: kind === "sales-quote" ? source?.id : null, salesOrderId: kind === "sales-order" ? source?.id : null,
          purchaseSupplierQuoteId: kind === "purchase-quote" ? source?.id : null, purchaseOrderId: kind === "purchase-order" ? source?.id : null,
          idempotencyKey: idempotencyKey.current ??= crypto.randomUUID(),
        }),
      });
      finishRequestCreate("contract", tr(`${saved.code} taslak olarak oluşturuldu.`, `${saved.code} created as a draft.`), saved.id);
    } catch (cause) { setError((cause as Error).message); }
    finally { locked.current = false; setBusy(false); }
  }
  if (!admin) return <div className="alert" role="alert">{tr("Sözleşmeleri şirket yöneticileri oluşturabilir.", "Only company administrators can create contracts.")}</div>;
  const partyLabel = (item: Counterparty) => `${item.code} · ${item.name}`;
  const sourceLabel = (item: SourceOption) => `${item.code} · ${item.counterpartyName}`;
  return <CreateSurface title={tr("Yeni ticari sözleşme", "New commercial contract")} locale={locale} busy={busy}
    blocked={!party || (kind !== "none" && !source)} dirty={dirty} error={error} clearError={() => setError("")}
    primary={tr("Taslak oluştur", "Create draft")} onSubmit={submit} onCancel={() => finishRequestCreate("contract")}>
    <div className="nx-create-fields nx-create-contract">
      <label><span>{tr("Sözleşme türü", "Contract type")}</span><select disabled={busy} value={form.type} onChange={(e) => {
        update({ type: e.target.value as ContractType }); setParty(null); setParties(null); setPartyPage(1); setPartyQuery(""); setKind("none"); resetSource();
      }}><option value="Sales">{tr("Satış", "Sales")}</option><option value="Purchase">{tr("Satınalma", "Purchase")}</option></select></label>
      <label><span>{tr("Sözleşme kodu", "Contract code")}</span><input required disabled={busy} maxLength={40} value={form.code} onChange={(e) => update({ code: e.target.value.toUpperCase() })} /></label>
      <div className="nx-create-party">
        <label htmlFor="new-contract-party">{tr("Cari hesap", "Counterparty")}</label>
        <SearchableRecordPicker locale={locale} id="new-contract-party" triggerVariant="ellipsis" modalKeyboard required disabled={busy}
          serverFiltered options={(partyLoading ? [] : parties?.items ?? []).map((item) => ({ id: item.id, label: partyLabel(item), description: item.currencyCode }))} selectedId={party?.id ?? ""} selectedLabel={party ? partyLabel(party) : undefined}
          title={tr("Cari hesap seçin", "Select counterparty")} placeholder={tr("Cari seçin", "Select account")}
          searchPlaceholder={tr("Kod, unvan veya vergi no ara", "Search by code, name or tax number")} emptyMessage={partyLoading ? tr("Cari hesaplar yükleniyor…", "Loading accounts…") : tr("Uygun cari hesap yok", "No eligible accounts")}
          onSearchChange={(term) => { if (term !== partyQuery) { setPartyQuery(term); setPartyPage(1); } }} onSelect={(id) => {
            const item = parties?.items.find((entry) => entry.id === id) ?? null;
            setParty(item); resetSource();
            if (item?.currencyCode) update({ currency: item.currencyCode });
          }} footer={<PickerPaging en={en} loading={partyLoading || busy} page={partyPage} total={parties?.total ?? 0} onChange={setPartyPage} />} />
      </div>
      <label><span>{tr("Para birimi", "Currency")}</span><input required disabled={busy} list="contract-currency-options" pattern="[A-Z]{3}" minLength={3} maxLength={3} value={form.currency} onChange={(e) => { update({ currency: e.target.value.toUpperCase() }); resetSource(); }} />
        <datalist id="contract-currency-options"><option value="TRY" /><option value="USD" /><option value="EUR" /><option value="GBP" /></datalist>
      </label>
      <label><span>{tr("Başlangıç tarihi", "Start date")}</span><input required disabled={busy} type="date" value={form.from} onChange={(e) => update({ from: e.target.value })} /></label>
      <label><span>{tr("Bitiş tarihi", "End date")}</span><input required disabled={busy} type="date" min={form.from} value={form.through} onChange={(e) => update({ through: e.target.value })} /></label>
    </div>
    <section className="nx-create-source">
      <h2>{tr("Kaynak belge (isteğe bağlı)", "Source document (optional)")}</h2>
      <div className="nx-create-fields nx-create-contract">
        <label><span>{tr("Kaynak belge türü", "Source document type")}</span><select disabled={busy} value={kind} onChange={(e) => { setKind(e.target.value as SourceKind); resetSource(); }}>
          <option value="none">{tr("Bağlantı yok", "No link")}</option>
          {form.type === "Sales" ? <><option value="sales-quote">{tr("Satış teklifi", "Sales quote")}</option><option value="sales-order">{tr("Satış siparişi", "Sales order")}</option></>
            : <><option value="purchase-quote">{tr("Tedarikçi teklifi", "Supplier quote")}</option><option value="purchase-order">{tr("Satınalma siparişi", "Purchase order")}</option></>}
        </select></label>
        <div className="nx-create-party">
          <label htmlFor="new-contract-source">{tr("Kaynak belge", "Source document")}</label>
          <SearchableRecordPicker locale={locale} id="new-contract-source" disabled={busy || kind === "none" || !party || !/^[A-Z]{3}$/.test(form.currency)}
            required={kind !== "none"} serverFiltered options={(sourceLoading ? [] : sources?.items ?? []).map((item) => ({ id: item.id, label: sourceLabel(item), description: item.currencyCode }))}
            selectedId={source?.id ?? ""} selectedLabel={source ? sourceLabel(source) : undefined}
            title={tr("Kaynak belge seçin", "Select source document")} placeholder={kind === "none" ? "—" : !party ? tr("Önce cari seçin", "Select an account first") : tr("Belge seçin", "Select a document")}
            searchPlaceholder={tr("Belge kodu veya cari ara", "Search by document code or account")} emptyMessage={sourceLoading ? tr("Belgeler yükleniyor…", "Loading documents…") : tr("Uygun belge yok", "No eligible documents")}
            onSearchChange={(term) => { if (term !== sourceQuery) { setSourceQuery(term); setSourcePage(1); } }}
            onSelect={(id) => setSource(sources?.items.find((entry) => entry.id === id) ?? null)}
            footer={kind !== "none" && <PickerPaging en={en} loading={sourceLoading || busy} page={sourcePage} total={sources?.total ?? 0} onChange={setSourcePage} />} />
        </div>
      </div>
    </section>
    <p className="nx-create-note">{tr("Sözleşme taslak olarak oluşturulur.", "The contract is created as a draft.")}</p>
  </CreateSurface>;
}
