import { NativeSelectEmptyOption } from "../design/NativeSelectEmptyOption";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PurchaseRequestFieldDefinition, StockItem, StockItemUnitConversion } from "../erp-types";
import { api } from "../erpApi";
import { useErpOperations } from "../custom-page/useErpOperations";
import { localDateString } from "../dateUtils";
import SearchableRecordPicker, { type SearchableRecordOption } from "../SearchableRecordPicker";
import { CreateSurface, RequestLinesGrid, type Locale } from "./CreateSurface";
import { finishRequestCreate, notifyRequestCreated, requestCreatePages } from "./requestCreateNavigation";
import { dropPageParam, usePageParams } from "../pageNavigation";
import type { SalesRequestDetail } from "../sales-customer-requests/types";
import { useRequestEntryPolicy } from "./requestEntryPolicy";
import { estimatedLineAmount, formatEstimateAmount } from "./estimateAmounts";
import { COUNTER_PURCHASE_SOURCE_PARAM, counterPurchaseMessage } from "../page-templates/counterPurchaseDraft";
import { useCounterPurchasePrefill } from "../page-templates/useCounterPurchasePrefill";

type Choice = { id: string; code: string; name: string; currencyCode?: string };
type Page<T> = { items: T[]; totalCount?: number };
type Line = { key: string; stockItemId: string; stockLabel: string; baseUnit: string; unitCode: string; quantity: string; estimatedUnitPrice?: string };
type Draft = { code: string; date: string; due: string; description: string; party: Choice | null; project: Choice | null; lines: Line[]; custom: Record<string, string>;
  estimateInputBasis?: "single-currency" };
export type PurchaseRequestEditSeed = {
  id:string; code:string; requestDate:string; neededByDate:string|null; description:string;
  preferredSupplierId?:string|null; preferredSupplierName?:string|null; projectId?:string|null; projectCode?:string|null; projectName?:string|null;
  editRevision?:string; customFields?: {code:string;value:string}[]|null;
  lines: {stockItemId:string;stockCode:string;stockName:string;unitCode:string;quantity:number;estimatedUnitPrice?:number|null;enteredUnitCode?:string;enteredQuantity?:number}[];
};
type Props = { purchaseEditing?: PurchaseRequestEditSeed; kind: "sales" | "purchase"; token: string; tenantId: string; locale: Locale; onDirty: (dirty: boolean) => void; editing?: SalesRequestDetail; onEditClose?: (saved?: boolean) => void };

const newLine = (): Line => ({ key: crypto.randomUUID(), stockItemId: "", stockLabel: "", baseUnit: "", unitCode: "", quantity: "1", estimatedUnitPrice: "" });
const fresh = (): Draft => ({ code: "", date: localDateString(), due: "", description: "", party: null, project: null, lines: [newLine()], custom: {} });
function fromRequest(request: SalesRequestDetail): Draft {
  return {
    code: request.code, date: request.requestDate, due: request.neededByDate ?? "", description: request.description ?? "",
    party: request.customerId ? { id: request.customerId, code: request.customerCode ?? "", name: request.customerName ?? "", currencyCode: request.currencyCode ?? undefined } : null,
    project: null, custom: {},
    lines: request.lines.length ? request.lines.map(line => ({
      key: crypto.randomUUID(), stockItemId: line.stockItemId, stockLabel: line.stockCode + " · " + line.stockName,
      baseUnit: line.unitCode, unitCode: line.enteredUnitCode ?? line.unitCode,
      quantity: String(line.enteredQuantity ?? line.quantity),
      estimatedUnitPrice: line.estimatedUnitPrice == null ? "" : String(line.estimatedUnitPrice),
    })) : [newLine()],
  };
}
function fromPurchaseRequest(request: PurchaseRequestEditSeed): Draft {
  return {
    code: request.code, date: request.requestDate, due: request.neededByDate ?? "", description: request.description,
    party: request.preferredSupplierId ? {id:request.preferredSupplierId,code:"",name:request.preferredSupplierName ?? ""} : null,
    project: request.projectId ? {id:request.projectId,code:request.projectCode ?? "",name:request.projectName ?? ""} : null,
    custom: Object.fromEntries((request.customFields ?? []).map(field=>[field.code,field.value])),
    lines: request.lines.map(line=>({key:crypto.randomUUID(),stockItemId:line.stockItemId,stockLabel:line.stockCode+" · "+line.stockName,
      baseUnit:line.unitCode,unitCode:line.enteredUnitCode ?? line.unitCode,quantity:String(line.enteredQuantity ?? line.quantity),
      estimatedUnitPrice:line.estimatedUnitPrice == null ? "" : String(line.estimatedUnitPrice)})),
  };
}
function draftKey(token: string, tenantId: string, kind: Props["kind"]) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { sub } = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "=")));
    return typeof sub === "string" && sub ? `nexora.request-create.v1:${tenantId}:${sub}:${kind}` : null;
  } catch { return null; }
}
function readDraft(key: string | null): Draft {
  try {
    const stored = key ? JSON.parse(sessionStorage.getItem(key) ?? "null") as Draft | null : null;
    if (stored?.date && stored.lines?.length > 0 && stored.lines.length <= 100 && stored.custom) return stored;
  } catch { /* Storage is optional. */ }
  return fresh();
}
const lookupOption = (item: Choice): SearchableRecordOption => ({ id: item.id, label: `${item.code} · ${item.name}`, description: item.currencyCode });
const stockOption = (item: StockItem): SearchableRecordOption => ({ id: item.id, label: `${item.code} · ${item.name}`, description: item.unitCode });
const merge = <T extends { id: string },>(previous: T[], next: T[]) => [...new Map([...previous, ...next].map((item) => [item.id, item])).values()];

export default function RequestCreatePage({ kind, token, tenantId, locale, onDirty, editing, purchaseEditing, onEditClose }: Props) {
  const en = locale === "en";
  const tr = (turkish: string, english: string) => en ? english : turkish;
  const sales = kind === "sales";
  const isEditing = !!editing || !!purchaseEditing;
  const storageKey = isEditing ? null : draftKey(token, tenantId, kind);
  const operations = useErpOperations(token, true);
  const allowed = operations.operations?.get(purchaseEditing ? "satinalma.talep.guncelle" : editing ? "satis.talep.guncelle" : sales ? "satis.talep.olustur" : "satinalma.talep.olustur")?.allowed === true;
  const { policy, failed: policyFailed, loading: policyLoading, reload: reloadPolicy } = useRequestEntryPolicy(token, tenantId, allowed);
  const partyRequired = sales ? policy?.salesCustomerRequired : policy?.purchaseSupplierRequired;
  const projectRequired = !sales && policy?.purchaseProjectRequired === true;
  const priceRequired = sales ? policy?.salesEstimatedUnitPriceRequired : policy?.purchaseEstimatedUnitPriceRequired;
  const actionCustomerId = usePageParams(sales && !editing ? requestCreatePages.sales : undefined).customerId;
  const counterSourceId = usePageParams(!sales && !isEditing ? requestCreatePages.purchase : undefined)[COUNTER_PURCHASE_SOURCE_PARAM];
  const [draft, setDraft] = useState(() => purchaseEditing ? fromPurchaseRequest(purchaseEditing) : editing ? fromRequest(editing) : readDraft(storageKey));
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(draft));
  const [customers, setCustomers] = useState<Choice[]>(() => isEditing && draft.party ? [draft.party] : []);
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [projects, setProjects] = useState<Choice[]>(() => purchaseEditing && draft.project ? [draft.project] : []);
  const [fields, setFields] = useState<PurchaseRequestFieldDefinition[]>([]);
  const [fieldsRead, setFieldsRead] = useState(false);
  const [units, setUnits] = useState<Record<string, StockItemUnitConversion[]>>({});
  const [busy, setBusy] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const locked = useRef(false);
  const active = useRef(true);
  const searches = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const unitLoads = useRef(new Set<string>());
  const dirty = JSON.stringify(draft) !== savedSnapshot;
  useEffect(() => { onDirty(dirty || busy); }, [dirty, busy, onDirty]);

  const draftOccupied = !!(dirty || busy || draft.party || draft.code || draft.description || draft.due
    || draft.lines.some((line) => line.stockItemId || line.quantity !== "1" || line.estimatedUnitPrice) || Object.keys(draft.custom).length);
  useEffect(() => {
    if (!actionCustomerId || !allowed) return;
    const page = requestCreatePages.sales;
    if (draftOccupied) {
      if (draft.party?.id !== actionCustomerId) setNotice(en ? "The open draft was kept." : "Açık taslak korundu.");
      dropPageParam(page, "customerId");
      return;
    }
    const controller = new AbortController();
    const unavailable = () => {
      if (controller.signal.aborted) return;
      setNotice(en ? "Select an active customer for this request." : "Bu talep için aktif bir müşteri seçin.");
      dropPageParam(page, "customerId");
    };
    void api<Choice & { isActive: boolean; type: string }>(`/api/customers/${encodeURIComponent(actionCustomerId)}`, token,
      { signal: controller.signal }).then((party) => {
      if (controller.signal.aborted) return;
      if (party?.id !== actionCustomerId || party.isActive !== true || !["Customer", "Both", "Dealer"].includes(party.type)) {
        unavailable();
        return;
      }
      setCustomers((current) => merge(current, [party]));
      setDraft((current) => ({ ...current, party }));
      dropPageParam(page, "customerId");
    }).catch(unavailable);
    return () => controller.abort();
  }, [actionCustomerId, allowed, draftOccupied, draft.party?.id, en, token]);

  useCounterPurchasePrefill({ sourceId: counterSourceId, token, page: requestCreatePages.purchase, allowed: !sales && !isEditing && allowed,
    ready: !lookupLoading, occupied: draftOccupied || !!draft.project, maxLines: 100,
    onNotice: (text, failed) => failed ? setError(text) : setNotice(text), onApply: (seed) => {
      setDraft(current => ({ ...current, description: seed.note, lines: seed.lines.map(line => ({ key: crypto.randomUUID(),
        stockItemId: line.stockItemId, stockLabel: [line.stockCode, line.stockName].filter(Boolean).join(" · "),
        baseUnit: line.unitCode, unitCode: line.unitCode, quantity: String(line.quantity), estimatedUnitPrice: "",
      })) }));
      setNotice(counterPurchaseMessage(seed));
    } });

  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const patchLine = (index: number, patch: Partial<Line>) => setDraft((current) => {
    const lines = current.lines.map((line, idx) => idx === index ? { ...line, ...patch } : line);
    if (sales || patch.estimatedUnitPrice === undefined) return { ...current, lines };
    // Older drafts did not establish that their numeric estimates share a currency.
    const hasPrice = ({ estimatedUnitPrice }: Line) => !!estimatedUnitPrice?.trim();
    const estimateInputBasis = !lines.some(hasPrice) ? undefined
      : current.lines.some(hasPrice) ? current.estimateInputBasis : "single-currency";
    return { ...current, lines, estimateInputBasis };
  });
  function getParties(term = "") {
    const q = term ? `&q=${encodeURIComponent(term)}` : "";
    return Promise.all([sales ? "Customer" : "Supplier", "Both"].map(type => api<Page<Choice>>(`/api/customers/?type=${type}&status=Active&page=1&pageSize=${term ? 50 : 100}${q}`, token)))
      .then(([customer, both]) => merge(customer.items, both.items));
  }
  function getStock(term = "") {
    const q = term ? `&q=${encodeURIComponent(term)}` : "";
    return api<Page<StockItem>>(`/api/stock/items/?page=1&pageSize=${term ? 50 : 100}${q}`, token)
      .then((data) => data.items.filter((item) => item.isActive));
  }
  function getProjects(term = "") {
    return api<Choice[]>(`/api/projects/lookup${term ? `?q=${encodeURIComponent(term)}` : ""}`, token);
  }
  function getUnits(id: string) {
    if (!id || unitLoads.current.has(id)) return;
    unitLoads.current.add(id);
    void api<{ conversions: StockItemUnitConversion[] }>(`/api/stock/items/${encodeURIComponent(id)}/units`, token)
      .then((data) => {
        const conversions = data.conversions.filter((conversion) => conversion.isActive);
        if (active.current) setUnits((current) => ({ ...current, [id]: conversions }));
      })
      .catch((cause: Error) => {
        unitLoads.current.delete(id);
        // Existing Sales creation does not require the separate units-read operation; base units remain usable.
        if (active.current && !sales) setError(cause.message);
      });
  }
  useEffect(() => {
    active.current = true;
    let cancelled = false;
    const onFailure = (cause: Error) => { if (!cancelled) setError(cause.message); };
    const tasks = [getStock().then((list) => { if (!cancelled) setStocks(list); }, onFailure)];
    tasks.push(getParties().then((list) => { if (!cancelled) setCustomers((current) => merge(current, list)); }, (cause: Error & { status?: number }) => {
      if (sales || cause.status !== 403) onFailure(cause);
    }));
    if (!sales) tasks.push(
      getProjects().then((list) => { if (!cancelled) setProjects(list); }, () => undefined),
      api<PurchaseRequestFieldDefinition[]>("/api/purchasing/requests/custom-fields", token).then((list) => { if (!cancelled) { setFields(list); setFieldsRead(true); } }, (cause: Error & { status?: number }) => { if (cause.status !== 403) onFailure(cause); }),
    );
    void Promise.all(tasks).then(() => { if (!cancelled) setLookupLoading(false); });
    return () => {
      cancelled = true;
      active.current = false;
      for (const timer of Object.values(searches.current)) clearTimeout(timer);
      searches.current = {};
    };
  }, [token, sales]);
  useEffect(() => {
    // Restored draft rows need their active conversion selections too.
    for (const line of draft.lines) if (line.stockItemId) getUnits(line.stockItemId);
  }, [draft.lines, token]);
  function search<T>(key: string, input: string, run: (value: string) => Promise<T[]>, setter: (result: T[]) => void) {
    clearTimeout(searches.current[key]);
    const value = input.trim();
    if (value.length < 2) return;
    searches.current[key] = setTimeout(() => {
      void run(value).then((rows) => { if (active.current) setter(rows); }).catch((cause: Error) => { if (active.current) setError(cause.message); });
    }, 325);
  }
  function saveDraft() {
    if (locked.current) return;
    setError("");
    try {
      if (!storageKey) throw new Error();
      const snapshot = JSON.stringify(draft);
      sessionStorage.setItem(storageKey, snapshot);
      setSavedSnapshot(snapshot);
      setNotice(tr("Taslak bu tarayıcı oturumuna kaydedildi; henüz gönderilmedi.", "Draft saved for this browser session. It has not been submitted."));
    } catch {
      setNotice("");
      setError(tr("Taslak bu oturuma kaydedilemedi.", "The draft could not be saved in this session."));
    }
  }
  function reset(message = "") {
    const blank = fresh();
    try { if (storageKey) sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
    setDraft(blank);
    setSavedSnapshot(JSON.stringify(blank));
    setError("");
    setNotice(message);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const keepOpen = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "save-and-new";
    if (locked.current || lookupLoading || !allowed || !policy) return;
    if (purchaseEditing && (!fieldsRead || !purchaseEditing.editRevision)) { setError("Güncel talep alanları ve değişiklik sürümü okunamadı."); return; }
    if (isEditing && !draft.code.trim()) { setError(tr("Talep numarası gereklidir.", "Enter the request number.")); return; }
    if (partyRequired && !draft.party) { setError(sales ? tr("Müşteri seçilmelidir.", "Select a customer.") : tr("Tedarikçi seçilmelidir.", "Select a supplier.")); return; }
    if (projectRequired && !draft.project) { setError(tr("Proje seçilmelidir.", "Select a project.")); return; }
    if (draft.lines.some((line) => !line.stockItemId || !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0)) {
      setError(tr("Her kalem için stok veya hizmet ve sıfırdan büyük miktar girin.", "Select stock or a service and enter a positive quantity for each line.")); return;
    }
    const priceAt = (line: Line) => line.estimatedUnitPrice?.trim() || "";
    if (draft.lines.some((line) => priceRequired && !priceAt(line))) {
      setError(tr("Her kalem için tahmini birim fiyatı girin.", "Enter the estimated unit price for each line.")); return;
    }
    if (draft.lines.some((line) => {
      const value = priceAt(line);
      return value !== "" && !/^(?:\d{1,14}(?:\.\d{1,4})?|\.\d{1,4})$/.test(value);
    })) {
      setError(tr("Tahmini birim fiyat negatif olamaz; en fazla 14 tam ve 4 ondalık basamak girin.", "Enter a non-negative estimated unit price with up to 14 whole and four fractional digits.")); return;
    }
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await api<{ id: string; code: string }>(purchaseEditing ? "/api/purchasing/requests/" + encodeURIComponent(purchaseEditing.id) : editing ? "/api/sales/requests/" + encodeURIComponent(editing.id) : sales ? "/api/sales/requests/" : "/api/purchasing/requests/", token, {
        method: isEditing ? "PUT" : "POST", body: JSON.stringify({
          ...(purchaseEditing ? {expectedRevision:purchaseEditing.editRevision} : {}),
          ...(draft.code.trim() ? { code: draft.code.trim() } : {}),
          requestDate: draft.date,
          neededByDate: draft.due || null,
          description: sales ? draft.description.trim() || null : draft.description,
          lines: draft.lines.map((line) => ({ stockItemId: line.stockItemId, quantity: Number(line.quantity), ...(priceAt(line) ? { estimatedUnitPrice: Number(priceAt(line)) } : {}), unitCode: sales && line.unitCode === line.baseUnit ? undefined : line.unitCode || line.baseUnit || undefined })),
          ...(sales ? { customerId: draft.party?.id ?? null } : { ...(draft.party ? { preferredSupplierId: draft.party.id } : {}), projectId: draft.project?.id ?? null, customFields: Object.fromEntries(fields.map((field) => [field.code, draft.custom[field.code] || ""])) }),
        }),
      });
      if (isEditing) { onEditClose?.(true); return; }
      const message = sales
        ? tr(`${saved.code} satış talebi kaydedildi.`, `${saved.code} sales request saved.`)
        : tr(`${saved.code} satınalma talebi onaya gönderildi.`, `${saved.code} purchase request submitted for approval.`);
      if (keepOpen) {
        reset(message);
        notifyRequestCreated(kind);
      } else {
        try { if (storageKey) sessionStorage.removeItem(storageKey); } catch { /* The server already saved the request. */ }
        finishRequestCreate(kind, message, saved.id);
      }
    } catch (cause) { setError((cause as Error).message); }
    finally { locked.current = false; setBusy(false); }
  }

  const estimates = sales ? [] : draft.lines.map(estimatedLineAmount);
  const priced = estimates.filter((amount) => amount !== null);
  const priorEstimates = !sales && draft.estimateInputBasis !== "single-currency" && draft.lines.some((line) => line.estimatedUnitPrice?.trim());
  const estimatedTotal = priced.length && !priorEstimates ? priced.reduce((sum, amount) => sum + amount, 0n) : null;

  return <CreateSurface title={purchaseEditing ? tr("Satınalma talebini düzenle", "Edit purchase request") + " · " + purchaseEditing.code : editing ? tr("Satış talebini düzenle", "Edit sales request") + " · " + editing.code : sales ? tr("Yeni satış talebi", "New sales request") : tr("Yeni satınalma talebi", "New purchase request")}
    locale={locale} busy={busy} blocked={lookupLoading || !allowed || !policy || (!!purchaseEditing && !fieldsRead)} dirty={dirty} error={error || operations.error || (operations.operations && !allowed ? isEditing ? tr("Bu talebi düzenleme yetkiniz yok.", "You do not have permission to edit this request.") : tr("Bu talebi oluşturma yetkiniz yok.", "You do not have permission to create this request.") : "")} clearError={() => setError("")}
    notice={notice} primary={isEditing ? tr("Talebi kaydet", "Save request") : tr("Gönder", "Submit")} onSubmit={submit} onCancel={() => isEditing ? onEditClose?.() : finishRequestCreate(kind)} onDraft={allowed && !isEditing ? saveDraft : undefined} onClear={allowed && !isEditing ? () => reset() : undefined}>
    {policyLoading && <p role="status" className="nx-create-note">{tr("Firma talep ayarları yükleniyor…", "Loading request policy…")}</p>}
    {policyFailed && <div className="alert inline-alert nx-create-feedback" role="alert">{tr("Firma talep ayarları yüklenemedi.", "Request policy could not be loaded.")} <button type="button" className="secondary" onClick={reloadPolicy}>{tr("Yeniden dene", "Retry")}</button></div>}
    <div className={`nx-create-fields nx-create-identity ${sales ? "nx-create-sales" : "nx-create-purchase"}`}>
      <label><span>{tr("Talep no", "Request no.")}{isEditing && <span aria-hidden="true"> *</span>}</span><input value={draft.code} maxLength={40} autoComplete="off" required={isEditing} placeholder={isEditing ? undefined : tr("Boşsa otomatik verilir", "Assigned if left blank")} readOnly={!!purchaseEditing} disabled={busy} onChange={(e) => set({ code: e.target.value })} /></label>
      <label><span>{tr("Talep tarihi", "Request date")} <span aria-hidden="true">*</span></span><input type="date" required value={draft.date} disabled={busy} onChange={(e) => set({ date: e.target.value })} /></label>
      <label><span>{sales ? tr("Teslim tarihi", "Delivery date") : tr("İhtiyaç tarihi", "Needed by")}</span><input type="date" min={draft.date || undefined} disabled={busy} value={draft.due} onChange={(e) => set({ due: e.target.value })} /></label>
      <div className={sales ? "nx-create-customer" : "nx-create-party"}>
        <label htmlFor={sales ? "new-sales-request-customer" : "new-purchase-request-supplier"}><span>{sales ? tr("Müşteri", "Customer") : tr("Tedarikçi", "Supplier")}{partyRequired && <span aria-hidden="true"> *</span>}</span></label>
        <SearchableRecordPicker locale={locale} id={sales ? "new-sales-request-customer" : "new-purchase-request-supplier"} triggerVariant="ellipsis" modalKeyboard options={customers.map(lookupOption)} selectedId={draft.party?.id ?? ""} selectedLabel={draft.party ? lookupOption(draft.party).label : undefined}
          required={partyRequired} disabled={busy} title={sales ? tr("Müşteri seçin", "Select customer") : tr("Tedarikçi seçin", "Select supplier")} placeholder={sales ? tr("Müşteri seçin", "Select customer") : tr("Tedarikçi seçin", "Select supplier")} searchPlaceholder={tr("Cari kodu veya adıyla ara", "Search by customer code or name")} emptyMessage={sales ? tr("Eşleşen müşteri bulunamadı.", "No matching customer.") : tr("Eşleşen tedarikçi bulunamadı.", "No matching supplier.")}
          onSelect={(id) => set({ party: customers.find((item) => item.id === id) ?? null })} clearable clearLabel={sales ? tr("Müşteri seçimini kaldır", "Clear customer") : tr("Tedarikçi seçimini kaldır", "Clear supplier")}
          onSearchChange={(value) => search("customer", value, getParties, (found) => setCustomers((items) => merge(items, found)))} />
      </div>
      {!sales && <div className="nx-create-party">
        <label htmlFor="new-purchase-request-project"><span>{tr("Proje", "Project")}{projectRequired && <span aria-hidden="true"> *</span>}</span></label>
        <SearchableRecordPicker locale={locale} id="new-purchase-request-project" triggerVariant="ellipsis" modalKeyboard options={projects.map(lookupOption)} selectedId={draft.project?.id ?? ""} selectedLabel={draft.project ? lookupOption(draft.project).label : undefined}
          required={projectRequired} disabled={busy} title={tr("Proje seçin", "Select project")} placeholder={projectRequired ? tr("Proje seçin", "Select project") : tr("Proje yok", "No project")} searchPlaceholder={tr("Proje kodu veya adıyla ara", "Search project code or name")} emptyMessage={tr("Eşleşen proje bulunamadı.", "No matching project.")}
          onSelect={(id) => set({ project: projects.find((item) => item.id === id) ?? null })} clearable clearLabel={tr("Proje seçimini kaldır", "Clear project")}
          onSearchChange={(value) => search("project", value, getProjects, (found) => setProjects((items) => merge(items, found)))} />
      </div>}
    </div>
    <RequestLinesGrid title={sales ? tr("Talep kalemleri", "Request lines") : tr("İstenen kalemler", "Requested lines")} locale={locale} busy={busy} priceRequired={priceRequired} lines={draft.lines}
      salesEdit={sales && !!editing}
      estimateSummary={!sales && <div className="nx-request-estimate-summary">
        <div className="nx-request-estimate-note" id="purchase-request-estimate-basis">
          {priorEstimates
            ? tr("Bu taslaktaki önceki fiyatların para birimi bilinmediği için toplam gösterilmez.", "This draft is not totalled because its earlier prices have no recorded currency.")
            : tr("Tüm fiyatları aynı para biriminde girin. Para birimi talebe kaydedilmez.", "Enter all prices in the same currency. The request does not store the currency.")}
          {estimatedTotal !== null && priced.length < draft.lines.length && <span>{tr(
            `Yalnızca tutarı hesaplanabilen ${priced.length}/${draft.lines.length} kalem toplamda.`,
            `The total includes only the ${priced.length} of ${draft.lines.length} lines with a calculable amount.`)}</span>}
        </div>
        <div className="nx-request-estimate-total"><span id="purchase-request-estimate-total">{tr("Tahmini toplam", "Estimated total")}</span>
          <output aria-labelledby="purchase-request-estimate-total">{estimatedTotal === null ? "—" : formatEstimateAmount(estimatedTotal, locale)}</output></div>
      </div>}
      onAdd={() => setDraft((current) => current.lines.length < 100 ? { ...current, lines: [...current.lines, newLine()] } : current)}
      onRemove={(index) => setDraft((current) => ({ ...current, lines: current.lines.filter((_, i) => i !== index) }))}
      cells={(index) => {
        const line = draft.lines[index];
        const lineName = tr(`Satır ${index + 1}`, `Line ${index + 1}`);
        const conversions = units[line.stockItemId] ?? [];
        return <>
          <td className="dd-stock-cell"><SearchableRecordPicker locale={locale} triggerVariant="ellipsis" options={stocks.map(stockOption)} selectedId={line.stockItemId} selectedLabel={line.stockLabel || undefined} triggerLabel={`${lineName}: ${tr("Stok / Hizmet", "Stock / Service")}`}
            required disabled={busy} title={`${lineName}: ${tr("Stok / Hizmet", "Stock / Service")}`} placeholder={tr("Stok veya hizmet seçin", "Select stock or service")} searchPlaceholder={tr("Stok kodu veya adıyla ara", "Search stock code or name")} emptyMessage={tr("Eşleşen aktif kart bulunamadı.", "No matching active item.")}
            onSelect={(id) => {
              const item = stocks.find((entry) => entry.id === id);
              if (item) {
                const sameItem = item.id === line.stockItemId;
                // Re-selecting the same card must not reinterpret a selected pack's price as a base-unit price.
                const nextUnit = !sales && sameItem ? line.unitCode || item.unitCode : item.unitCode;
                patchLine(index, { stockItemId: item.id, stockLabel: stockOption(item).label, baseUnit: item.unitCode, unitCode: nextUnit,
                  ...(!sameItem ? { estimatedUnitPrice: "" } : {}) });
              }
            }}
            onSearchChange={(value) => search(`stock:${line.key}`, value, getStock, (found) => setStocks((items) => merge(items, found)))} /></td>
          <td><select disabled={busy || !line.stockItemId} value={line.unitCode} aria-label={`${lineName}: ${tr("Birim", "Unit")}`} onChange={(e) => patchLine(index, { unitCode: e.target.value, estimatedUnitPrice: "" })}>
            <option value={line.baseUnit}>{line.baseUnit || tr("Temel birim", "Base unit")}</option>
            {line.unitCode !== line.baseUnit && !conversions.some(unit => unit.unitCode === line.unitCode) && <option value={line.unitCode}>{line.unitCode}</option>}
            {conversions.filter((unit) => unit.unitCode !== line.baseUnit).map((unit) => <option key={unit.id} value={unit.unitCode}>{unit.unitCode} (×{unit.factorToBase})</option>)}
          </select></td>
          <td className="dd-num"><input disabled={busy} type="number" min="0.0001" step="0.0001" required value={line.quantity} aria-label={`${lineName}: ${tr("Miktar", "Quantity")}`} onChange={(e) => patchLine(index, { quantity: e.target.value })} /></td>
          <td className="dd-num dd-request-price"><input disabled={busy || !line.stockItemId} type="number" min="0" step="0.0001" required={priceRequired} value={line.estimatedUnitPrice ?? ""} aria-label={`${lineName}: ${tr("Tahmini birim fiyat", "Estimated unit price")}`} aria-describedby={!sales ? "purchase-request-estimate-basis" : undefined} onChange={(e) => patchLine(index, { estimatedUnitPrice: e.target.value })} /></td>
          {!sales && <td className="dd-num dd-request-amount">{estimates[index] === null ? "—" : formatEstimateAmount(estimates[index], locale)}</td>}
        </>;
      }} />
    {!sales && fields.length > 0 && <section className="nx-create-custom"><h2>{tr("Talep özel alanları", "Request custom fields")}</h2><div className="nx-create-fields nx-create-purchase">
      {fields.map((field) => {
        const value = draft.custom[field.code] ?? "";
        const update = (next: string) => setDraft((current) => ({ ...current, custom: { ...current.custom, [field.code]: next } }));
        return <label key={field.id}><span>{field.label}{field.isRequired && " *"}</span>{field.dataType === "Boolean"
          ? <select required={field.isRequired} disabled={busy} value={value} onChange={(event) => update(event.target.value)}><NativeSelectEmptyOption value={value} required={field.isRequired} clearLabel={tr("Seçimi temizle", "Clear selection")}>{tr("Seçin", "Select")}</NativeSelectEmptyOption><option value="true">{tr("Evet", "Yes")}</option><option value="false">{tr("Hayır", "No")}</option></select>
          : <input required={field.isRequired} disabled={busy} type={field.dataType === "Decimal" ? "number" : field.dataType === "Date" ? "date" : "text"} step={field.dataType === "Decimal" ? "any" : undefined} maxLength={field.dataType === "Text" ? field.maxLength : undefined} value={value} onChange={(event) => update(event.target.value)} />}
        </label>;
      })}
    </div></section>}
    <label className="nx-create-description"><span>{tr("Açıklama", "Description")}{!sales && " *"}</span><textarea maxLength={1000} rows={3} required={!sales} disabled={busy} value={draft.description} onChange={(e) => set({ description: e.target.value })} /></label>
    {!sales && <p className="nx-create-note">{tr("Gönder seçeneği talebi şirket içi onaya iletir.", "Submit sends the request for internal approval.")}</p>}
  </CreateSurface>;
}
