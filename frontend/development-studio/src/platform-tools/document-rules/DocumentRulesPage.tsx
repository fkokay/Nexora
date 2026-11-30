import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, CirclePlus, CircleSlash, Clock3, ShieldCheck, SkipForward } from "lucide-react";
import { loadBaseCurrency, loadDocumentEntities, loadPeople, loadRules, loadSalesOrders, publishRules, saveDraft, tryRules, type RulesView, type TryResult, type SalesOrderOption, type DocumentEntityOption } from "./documentRulesClient";
import {
  ACTION_LABELS, addRule, emptyRule, moveRule, OP_LABELS, removeRule, ruleProblem, sentence, toggleRule, updateRule, MAX_APPROVERS, MAX_MESSAGE,
  type DocumentRule, type RuleAction, type RulePerson,
} from "./documentRulesModel";
import "./document-rules.css";

type Transition = "onayla" | "karar" | "sevk" | "fatura" | "geri" | "iptal";

/** Gri adımlar: modülün gerçekten yaptığı işler (spec §5.5); kural bu seride yalnız Onayla'ya bağlanır. */
const CORE: Record<Exclude<Transition, "onayla">, { title: string; note: string; steps: [string, string][] }> = {
  karar: { title: "Onay bekleyen siparişte karar", note: "Bu geçişe kural bağlanmaz; kararı kuraldaki kişiler verir.", steps: [
    ["Kuraldaki kişilerden biri Onayla ya da Reddet der", "Siparişi kaydeden, listede olsa bile kendi siparişine karar veremez"],
    ["Onaylanırsa Onaylı; reddedilirse gerekçeyle Taslak'a döner", "İşlem günlüğüne ve onay akışına yazılır"]] },
  sevk: { title: "Sevk et", note: "İrsaliye kaydedilince durum kendiliğinden türetilir. Bu seride kural bağlanmaz.", steps: [
    ["Tüm satırlar sevk edilince Sevk edildi", "Kısmi sevkte Onaylı kalır; irsaliye iptalinde geri türetilir"]] },
  fatura: { title: "Faturala", note: "Faturadan türetilir. Bu seride kural bağlanmaz.", steps: [
    ["Sevk edilen her irsaliye faturalanınca Faturalandı", "Fatura iptalinde geri türetilir"]] },
  geri: { title: "Onayı geri al", note: "Bu seride kural bağlanmaz.", steps: [["Sevk, fatura ve rezervasyon yoksa Taslak'a döner", "Satırlar yeniden düzenlenebilir"]] },
  iptal: { title: "İptal et", note: "Bu seride kural bağlanmaz.", steps: [
    ["Gerekçe zorunlu; kayıtlı sevk ya da fatura varsa iptal edilemez", "Taslak, Onay bekliyor ya da Onaylı siparişte"],
    ["Rezervasyon bırakılır, bekleyen onay akışı kapatılır", "Aynı işlem içinde"]] },
};
const ONAYLA_CORE: ["shield" | "warning", string, string][] = [
  ["shield", "Satırlar ve bilgiler geçerli", "1–200 satır; cari, döviz ve plasiyer geçerli; stok kartları aktif"],
  ["shield", "Zorunlu özel alanlar dolu", "Firmanın zorunlu sipariş alanları"],
  ["shield", "Cari risk limiti", "Açık bakiye + bu sipariş limiti aşarsa engeller"],
  ["warning", "Stok yeterli mi?", "Kullanılabilir miktar azsa uyarır, onaylamayı durdurmaz"],
];
const DOCUMENT_WORDS: Record<string, { noun: string; accusative: string; possessive: string; genitive: string }> = {
  "satis.siparis": { noun: "sipariş", accusative: "siparişi", possessive: "siparişi", genitive: "siparişin" },
  "satis.teklif": { noun: "teklif", accusative: "teklifi", possessive: "teklifi", genitive: "teklifin" },
  "satinalma.siparis": { noun: "satın alma siparişi", accusative: "satın alma siparişini", possessive: "satın alma siparişi", genitive: "satın alma siparişinin" },
  "satinalma.talep": { noun: "talep", accusative: "talebi", possessive: "talebi", genitive: "talebin" },
};

function transitionLabelFor(view: RulesView | null, fallback: string): string {
  return view?.chain?.find((step) => step.kind === "transition")?.label ?? (fallback === "kabul" ? "Kabul" : "Onayla");
}

function actionVerb(transitionLabel: string): string {
  return transitionLabel.toLocaleLowerCase("tr-TR") === "kabul" ? "kabul eder" : "onaylar";
}

function OutcomeIcon({ outcome }: { outcome: string }) {
  const Icon = outcome === "done" ? Check : outcome === "warned" ? AlertTriangle : outcome === "blocked" ? CircleSlash : outcome === "waiting" ? Clock3 : SkipForward;
  return <Icon size={14} aria-hidden="true"/>;
}

function Step({ icon, title, note, who, kind }: { icon: React.ReactNode; title: string; note: string; who: string; kind: "core" | "ext" }) {
  return <div className={`dr-step is-${kind}`}><span className="dr-ic" aria-hidden="true">{icon}</span>
    <div className="dr-tx"><b>{title}</b><span>{note}</span></div><span className="dr-who">{who}</span></div>;
}

/**
 * Kurallar ekranı (belge kuralları PR 3, taslak 10): satış siparişinin Onayla geçişine danışman kuralları. Her değişiklik taslağa
 * yazılır; Yayınla ile geçerli olur. Dene taslaktaki kuralları örnek değerlerde ya da var olan bir siparişte yazmadan çalıştırır.
 */
export default function DocumentRulesPage({ token, document = "satis.siparis", transition = "onayla", canEdit = true, canPublish = true, canExecute = true, embedded = false, tryOnly = false }: { token: string; document?: string; transition?: string; canEdit?: boolean; canPublish?: boolean; canExecute?: boolean; embedded?: boolean; tryOnly?: boolean }) {
  const [view, setView] = useState<RulesView | null>(null);
  const [people, setPeople] = useState<RulePerson[]>([]);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<Transition>("onayla");
  const [editing, setEditing] = useState<{ code: string | null; rule: DocumentRule } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const refresh = useCallback(() => {
    setView(null);
    let active = true;
    loadRules(token, document, transition).then((next) => { if (active) { setView(next); setError(""); } }, (failure: { status?: number; message?: string }) => {
      if (active) { if (failure.status === 403) setForbidden(true); else setError(failure.message ?? "Kurallar okunamadı."); }
    });
    return () => { active = false; };
  }, [token, document, transition]);
  useEffect(() => { const cancelLoad = refresh(); loadPeople(token).then(setPeople, () => setPeople([])); return cancelLoad; }, [refresh, token]);

  const rules = useMemo(() => [...(view?.draft ?? view?.published)?.rules ?? []].sort((a, b) => a.order - b.order), [view]);
  const fields = view?.fields ?? [];
  const operators = view?.operators ?? {};
  const words = DOCUMENT_WORDS[document] ?? DOCUMENT_WORDS["satis.siparis"];
  const transitionLabel = transitionLabelFor(view, transition);
  const approvedState = view?.chain?.filter((step) => step.kind === "state").at(-1)?.label ?? "Onaylandı";
  const pendingState = view?.chain?.find((step) => step.kind === "state" && step.label.toLocaleLowerCase("tr-TR").includes("onay bekliyor"))?.label ?? "Onay bekliyor";

  const write = async (next: DocumentRule[]) => {
    setBusy(true); setError("");
    try { setView(await saveDraft(token, next, view?.draft?.updatedAt ?? null, document, transition)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Kurallar kaydedilemedi."); }
    finally { setBusy(false); }
  };
  const publish = async () => {
    setBusy(true); setError("");
    try { setView(await publishRules(token, view?.draft?.updatedAt ?? null, document, transition)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Yayınlanamadı."); }
    finally { setBusy(false); }
  };

  if (forbidden) return <main className="dr-page"><p className="dr-error" role="alert">Kuralları görmek için Belge kuralları okuma izni gerekir.</p></main>;
  if (!view) return <main className="dr-page"><p className="dr-note" role="status">{error || "Kurallar yükleniyor…"}</p></main>;

  const draftChanged = !!view.draft;
  const problem = editing ? ruleProblem(editing.rule, fields, operators) : null;
  const saveEditing = () => {
    if (!editing || problem) return;
    void write(editing.code ? updateRule(rules, editing.code, editing.rule) : addRule(rules, editing.rule));
    setEditing(null);
  };

  return <main className="dr-page">
    {!tryOnly && <header className="dr-top">
      {!embedded && <><h1>Kurallar</h1><span>{document} · {view.transition}</span></>}
      <span className={`dr-pill${draftChanged ? " is-draft" : ""}`}>{draftChanged ? `Taslak · sürüm ${view.draft!.version}` : view.published ? `Yayında · sürüm ${view.published.version}` : "Henüz yayımlanmadı"}</span>
      <span className="dr-sp"/>
      <button type="button" className="dr-btn" aria-expanded={historyOpen} onClick={() => setHistoryOpen((x) => !x)}>Geçmiş</button>
      <button type="button" className="dr-btn primary" title={!canPublish ? "Yayınlama için belge kuralları yürütme izni gerekir." : !draftChanged ? "Yayınlanacak taslak bulunmuyor." : undefined}
        aria-label={!canPublish ? "Yayınla: belge kuralları yürütme izni gerekir" : "Yayınla"}
        disabled={busy || !draftChanged || !canPublish} onClick={() => void publish()}>Yayınla</button>
    </header>}
    {historyOpen && <section className="dr-history" aria-label="Sürüm geçmişi"><ul>{view.history.map((row) =>
      <li key={row.version}>Sürüm {row.version} · {row.status === "Published" ? "Yayında" : row.status === "Draft" ? "Taslak" : "Arşiv"} · {row.ruleCount} kural
        {row.publishedAt ? ` · ${new Date(row.publishedAt).toLocaleString("tr-TR")}` : ""}</li>)}</ul></section>}

    {!tryOnly && <nav className="dr-chain" aria-label="Geçişler">
      {document !== "satis.siparis" && view.chain?.map((step, index) => <span key={`${step.label}-${index}`} className={step.kind === "transition" ? "dr-tr on" : "dr-st"}>{step.label}</span>)}
      {document === "satis.siparis" && <>
      <span className="dr-st">Taslak</span>
      <button type="button" className={`dr-tr${current === "onayla" ? " on" : ""}`} onClick={() => setCurrent("onayla")}>Onayla<small>{ONAYLA_CORE.length + rules.length + 2} adım</small></button>
      <span className="dr-st is-cond" title="Yalnız bir kural onay isterse araya girer">Onay bekliyor</span>
      <button type="button" className={`dr-tr${current === "karar" ? " on" : ""}`} onClick={() => setCurrent("karar")}>Onaylayan karar verir</button>
      <span className="dr-st">Onaylı</span>
      <button type="button" className={`dr-tr${current === "sevk" ? " on" : ""}`} onClick={() => setCurrent("sevk")}>Sevk et</button>
      <span className="dr-st">Sevk edildi</span>
      <button type="button" className={`dr-tr${current === "fatura" ? " on" : ""}`} onClick={() => setCurrent("fatura")}>Faturala</button>
      <span className="dr-st">Faturalandı</span>
      <span className="dr-side">Öteki geçişler:
        <button type="button" className={`dr-tr2${current === "geri" ? " on" : ""}`} onClick={() => setCurrent("geri")}>Onayı geri al</button>
        <button type="button" className={`dr-tr2${current === "iptal" ? " on" : ""}`} onClick={() => setCurrent("iptal")}>İptal et</button></span></>}
    </nav>}
    {error && <p className="dr-error" role="alert">{error}</p>}

    <div className="dr-wrap">
      {!tryOnly && <section className="dr-main">
        {!canEdit && <p className="dr-note">Düzenleme için belge kuralları güncelleme izni gerekir.</p>}
        <fieldset disabled={!canEdit} className="dr-edit-controls">
        {current !== "onayla" ? <div className="dr-sec"><h3>{CORE[current].title}</h3><p className="dr-sub">{CORE[current].note}</p>
          {CORE[current].steps.map(([title, note]) => <Step key={title} icon={<ShieldCheck size={16}/>} title={title} note={note} who="Modül" kind="core"/>)}</div>
          : <>
            <div className="dr-sec"><h3>“{document === "satis.siparis" ? "Onayla" : transitionLabel}” denince — önce modülün kontrolleri</h3><p className="dr-sub">{document === "satis.siparis" ? "Biri engellerse sipariş onaylanmaz, kullanıcı nedenini görür." : `Biri engellerse ${words.noun} ${actionVerb(transitionLabel) === "kabul eder" ? "kabul edilmez" : "onaylanmaz"}, kullanıcı nedenini görür.`}</p>
              {(view.coreChecks?.length ? view.coreChecks.map((check) => [check.outcome === "warned" ? "warning" : "shield", check.title, check.note] as const) : document === "satis.siparis" ? ONAYLA_CORE : []).map(([icon, title, note]) => <Step key={title} icon={icon === "shield" ? <ShieldCheck size={16}/> : <AlertTriangle size={16}/>} title={title} note={note} who="Modül" kind="core"/>)}</div>
            <div className="dr-sec"><h3>Sonra — senin kuralların</h3>
              <p className="dr-sub">{document === "satis.siparis" ? "Tutarlar firmanın ana para birimine, sipariş tarihindeki kurla çevrilerek karşılaştırılır; kur yoksa tutar kuralı tutmaz." : `Tutarlar firmanın ana para birimine, ${words.genitive} tarihindeki kurla çevrilerek karşılaştırılır; kur yoksa tutar kuralı tutmaz.`}</p>
              <p className="dr-sub">Birden çok kural tutarsa önce <b>Engelle</b>, sonra <b>Onay iste</b>, sonra <b>Uyar</b> değerlendirilir. Birden çok onay kuralı tutarsa onaylar kural sırasıyla tek akışta birleşir.</p>
              {rules.length === 0 && !editing && <p className="dr-empty">{document === "satis.siparis" ? "Kural yok: siparişi kaydeden kendisi onaylar." : `Kural yok: ${words.accusative} kaydeden kendisi ${actionVerb(transitionLabel)}.`}</p>}
              <ul className="dr-rules" aria-label="Kurallar">{rules.map((rule, index) => {
                const text = sentence(rule, fields, people);
                return <li key={rule.code} className={`dr-rule${rule.enabled ? "" : " is-off"}`}>
                  <span className="dr-cond">{text.condition}</span> <span className={`dr-act is-${rule.action}`}>{text.action}</span>
                  <span className="dr-tools">
                    <label className="dr-switch"><input type="checkbox" role="switch" aria-label={`${rule.code} açık`} checked={rule.enabled} disabled={busy}
                      onChange={() => void write(toggleRule(rules, rule.code))}/></label>
                    <button type="button" aria-label={`${rule.code} yukarı`} disabled={busy || index === 0} onClick={() => void write(moveRule(rules, rule.code, -1))}>↑</button>
                    <button type="button" aria-label={`${rule.code} düzenle`} disabled={busy} onClick={() => setEditing({ code: rule.code, rule: { ...rule } })}>✎</button>
                    <button type="button" aria-label={`${rule.code} sil`} disabled={busy} onClick={() => void write(removeRule(rules, rule.code))}>✕</button>
                  </span></li>;
              })}</ul>
              {editing ? <Builder rule={editing.rule} fields={fields} operators={operators} people={people} document={document} problem={problem}
                onChange={(rule) => setEditing({ ...editing, rule })} onSave={saveEditing} onCancel={() => setEditing(null)} saving={busy} isNew={!editing.code}/>
                : <button type="button" className="dr-btn link" disabled={busy} onClick={() => setEditing({ code: null, rule: emptyRule(fields) })}>+ Kural ekle</button>}
              <p className="dr-order">{document === "satis.siparis" ? <>Hiçbir kural onay istemezse siparişi <b>kaydeden kendisi onaylar</b> ve sipariş doğrudan <b>Onaylı</b> olur. Bir kural onay isterse sipariş <b>Onay bekliyor</b>'a geçer.</> : <>Hiçbir kural {transitionLabel.toLocaleLowerCase("tr-TR")} için onay istemezse {words.accusative} <b>kaydeden kendisi {actionVerb(transitionLabel)}</b> ve {words.noun} doğrudan <b>{approvedState}</b> durumuna geçer. Bir kural onay isterse {words.noun} <b>{pendingState}</b> durumuna geçer.</>}</p>
            </div>
            <div className="dr-sec"><h3>Geçişten sonra</h3><p className="dr-sub">Aynı işlem içinde çalışır.</p>
              <Step icon={<ShieldCheck size={16}/>} title={document === "satis.siparis" ? "Durum Onaylı (ya da Onay bekliyor) olur ve işlem günlüğüne yazılır" : `Durum ${approvedState} (ya da ${pendingState}) olur ve işlem günlüğüne yazılır`} note="Kim, ne zaman, hangi kontrol ve kural" who="Modül" kind="core"/>
              <Step icon={<CirclePlus size={16}/>} title="Yazılımcı uzantısı yok" note="Burası iş ortağı yazılımcısının kodunun yeri; sonraki projede bağlanır" who="Yazılımcı" kind="ext"/></div>
          </>}
        </fieldset>
      </section>}
      {tryOnly ? <div className="dr-try dr-try-only">{!canExecute && <p className="dr-note">Dene için belge kuralları yürütme izni gerekir.</p>}<TryPanel token={token} fields={fields} people={people} document={document} transition={transition} transitionLabel={transitionLabel} pendingState={pendingState} sampleCodes={view.sampleFieldCodes ?? fields.map((field) => field.code)} disabled={!canExecute}/></div> : <TryPanel token={token} fields={fields} people={people} document={document} transition={transition} transitionLabel={transitionLabel} pendingState={pendingState} sampleCodes={view.sampleFieldCodes ?? fields.map((field) => field.code)}/>}
    </div>
  </main>;
}

function Builder({ rule, fields, operators, people, document, problem, onChange, onSave, onCancel, saving, isNew }: {
  rule: DocumentRule; fields: RulesView["fields"]; operators: Record<string, string[]>; people: RulePerson[]; document: string; problem: string | null;
  onChange: (rule: DocumentRule) => void; onSave: () => void; onCancel: () => void; saving: boolean; isNew: boolean;
}) {
  const field = fields.find((f) => f.code === rule.field);
  const ops = field ? operators[field.kind] ?? [] : [];
  const set = (patch: Partial<DocumentRule>) => onChange({ ...rule, ...patch });
  return <div className="dr-builder" role="group" aria-label="Kural">
    <div className="dr-row">
      <select aria-label="Koşul" value={rule.always ? "always" : "if"} onChange={(e) => set({ always: e.target.value === "always" })}>
        <option value="if">Eğer</option><option value="always">Her zaman</option></select>
      {!rule.always && <>
        <select aria-label="Alan" value={rule.field ?? ""} onChange={(e) => {
          const next = fields.find((f) => f.code === e.target.value);
          set({ field: e.target.value, op: next && !(operators[next.kind] ?? []).includes(rule.op ?? "") ? operators[next.kind]?.[0] : rule.op, value: "" });
        }}>{fields.map((f) => <option key={f.code} value={f.code}>{f.label}</option>)}</select>
        <select aria-label="İşleç" value={rule.op ?? ""} onChange={(e) => set({ op: e.target.value })}>{ops.map((op) => <option key={op} value={op}>{OP_LABELS[op] ?? op}</option>)}</select>
        {rule.op !== "IsEmpty" && rule.op !== "IsNotEmpty" && <input aria-label="Değer" type={field?.kind === "date" ? "date" : field?.kind === "number" ? "number" : "text"}
          value={rule.value ?? ""} onChange={(e) => set({ value: e.target.value })}/>}
        <span>ise</span></>}
    </div>
    <div className="dr-row"><select aria-label="Eylem" value={rule.action} onChange={(e) => set({ action: e.target.value as RuleAction })}>
      {(Object.keys(ACTION_LABELS) as RuleAction[]).map((a) => <option key={a} value={a}>{ACTION_LABELS[a]}</option>)}</select></div>
    {rule.action === "approval"
      ? <div className="dr-row is-block"><p className="dr-sub">{document === "satis.siparis" ? `Onaylayacak kişiler (en çok ${MAX_APPROVERS}; biri karar verir; siparişi kaydeden kendi siparişine karar veremez)` : `Onaylayacak kişiler (en çok ${MAX_APPROVERS}; biri karar verir; belgeyi kaydeden kendi ${DOCUMENT_WORDS[document]?.possessive ?? "belgesi"} için karar veremez)`}</p>
        <div className="dr-people" role="group" aria-label="Onaylayacak kişiler">{people.map((p) => {
          const on = rule.approverUserIds.includes(p.id);
          return <button type="button" key={p.id} className={`dr-chip${on ? " on" : ""}`} aria-pressed={on}
            onClick={() => set({ approverUserIds: on ? rule.approverUserIds.filter((x) => x !== p.id) : [...rule.approverUserIds, p.id] })}>{p.displayName}</button>;
        })}</div></div>
      : <div className="dr-row"><input aria-label="Mesaj" maxLength={MAX_MESSAGE} value={rule.message ?? ""} onChange={(e) => set({ message: e.target.value })}
        placeholder={rule.action === "warn" ? "Kullanıcıya gösterilecek uyarı" : "Kullanıcıya gösterilecek neden"}/></div>}
    {problem && <p className="dr-problem" role="status">{problem}</p>}
    <div className="dr-row"><button type="button" className="dr-btn primary" disabled={!!problem || saving} onClick={onSave}>{isNew ? "Kuralı ekle" : "Kaydet"}</button>
      <button type="button" className="dr-btn" onClick={onCancel}>Vazgeç</button></div>
  </div>;
}

function TryPanel({ token, fields, people, document, transition, transitionLabel, pendingState, sampleCodes, disabled = false }: { token: string; fields: RulesView["fields"]; people: RulePerson[]; document: string; transition: string; transitionLabel: string; pendingState: string; sampleCodes: string[]; disabled?: boolean }) {
  const words = DOCUMENT_WORDS[document] ?? DOCUMENT_WORDS["satis.siparis"];
  const entityLabel = words.noun;
  const entityTitle = entityLabel.charAt(0).toLocaleUpperCase("tr-TR") + entityLabel.slice(1);
  const pressedLabel = transitionLabel === "Kabul" ? "Kabul'e" : "Onayla'ya";
  const [source, setSource] = useState<"sample" | "order">("sample");
  const [facts, setFacts] = useState<Record<string, string>>({ grandTotal: "120000", maxLineDiscount: "5", customerGroup: "Toptan", lineCount: "3", currency: "TRY" });
  const [orders, setOrders] = useState<(SalesOrderOption | DocumentEntityOption)[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [orderSearch, setOrderSearch] = useState("");
  const [orderId, setOrderId] = useState("");
  const [actor, setActor] = useState("");
  const [result, setResult] = useState<TryResult | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    loadBaseCurrency(token).then((currency) => setFacts((current) => ({ ...current, currency }))).catch(() => {});
  }, [token]);
  useEffect(() => {
    if (source !== "order" || ordersLoaded || ordersLoading) return;
    setOrdersLoading(true);
    (document === "satis.siparis" ? loadSalesOrders(token) : loadDocumentEntities(token, document)).then(setOrders, (failure) => setError(failure instanceof Error ? failure.message : "Belgeler yüklenemedi.")).finally(() => { setOrdersLoading(false); setOrdersLoaded(true); });
  }, [source, token, ordersLoaded, ordersLoading, document]);
  const matchingOrders = orders.filter((order) => `${order.code} ${"customerName" in order ? order.customerName : order.label}`.toLocaleLowerCase("tr-TR").includes(orderSearch.trim().toLocaleLowerCase("tr-TR")));
  const run = async () => {
    setError(""); setResult(null);
    try { setResult(await tryRules(token, { ...(source === "order" ? { ...(document === "satis.siparis" ? { orderId: orderId.trim() } : { entityId: orderId.trim() }) } : { facts }), ...(actor ? { actorUserId: actor } : {}) }, document, transition)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Denenemedi."); }
  };
  const shown = fields.filter((f) => sampleCodes.includes(f.code));
  return <aside className="dr-try" aria-label="Dene">
    <h4>Dene · {transitionLabel}</h4>
    <div className="dr-seg" role="group" aria-label="Kaynak">
      <button type="button" className={source === "sample" ? "on" : ""} aria-pressed={source === "sample"} onClick={() => setSource("sample")}>Örnek değerler</button>
      <button type="button" className={source === "order" ? "on" : ""} aria-pressed={source === "order"} onClick={() => setSource("order")}>Var olan {entityLabel}</button></div>
    {source === "sample" ? shown.map((f) => <label key={f.code}>{f.label}
      <input type={f.kind === "number" ? "number" : "text"} value={facts[f.code] ?? ""} onChange={(e) => setFacts({ ...facts, [f.code]: e.target.value })}/></label>)
      : <div className="dr-order-picker"><label>{document === "satis.siparis" ? "Sipariş ara" : `${entityLabel} ara`}<input aria-label={document === "satis.siparis" ? "Sipariş ara" : `${entityLabel} ara`} type="search" value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder={document === "satis.siparis" ? "Kod veya cari adı" : "Kod veya ad"}/></label>
        <label>Var olan {entityLabel}<select aria-label={`Var olan ${entityLabel}`} value={orderId} onChange={(e) => setOrderId(e.target.value)}>
          <option value="">{document === "satis.siparis" ? ordersLoading ? "Siparişler yükleniyor…" : "Sipariş seçin" : ordersLoading ? `${entityTitle} yükleniyor…` : `${entityTitle} seçin`}</option>
          {matchingOrders.map((order) => <option key={order.id} value={order.id}>{order.code} · {"customerName" in order ? `${order.customerName} · ${new Intl.NumberFormat("tr-TR", { style: "currency", currency: order.currencyCode }).format(order.grandTotal)}` : order.label}</option>)}
        </select>{!ordersLoading && orders.length > 0 && matchingOrders.length === 0 && <small>Eşleşen {entityLabel} yok.</small>}</label></div>}
    <label>{document === "satis.siparis" ? "Onayla'ya basan" : `${pressedLabel} basan`}<select value={actor} onChange={(e) => setActor(e.target.value)}><option value="">Ben</option>
      {people.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select></label>
    <button type="button" className="dr-btn primary dr-run" title={disabled ? "Dene için belge kuralları yürütme izni gerekir." : undefined}
      onClick={() => void run()} disabled={disabled || (source === "order" && !orderId.trim())}>“{transitionLabel}” geçişini dene</button>
    <p className="dr-note">Modülün kontrolleri ve <b>taslaktaki</b> kurallarla çalışır. Hiçbir kayıt değişmez, kimseye bildirim gitmez.</p>
    {error && <p className="dr-error" role="alert">{error}</p>}
    {result && <div className="dr-log" aria-label="Dene sonucu">
      <ul>{result.steps.map((step, index) => <li key={index}><span aria-hidden="true"><OutcomeIcon outcome={step.outcome}/></span>
        <span>{step.source === "rule" ? `Kural ${step.step}` : step.step}{step.message ? `: ${step.message}` : ""}</span></li>)}</ul>
      <p className={`dr-result is-${result.result}`} data-testid="dr-result">{result.result === "blocked" ? document === "satis.siparis" ? "Onaylanmazdı." : `${transitionLabel} engellenirdi.`
        : result.result === "approval" ? document === "satis.siparis" ? `Onay bekliyor'a geçerdi · karar: ${result.approvers.map((p) => p.displayName).join(" veya ") || "—"}` : `${pendingState} durumuna geçerdi · karar: ${result.approvers.map((p) => p.displayName).join(" veya ") || "—"}`
        : document === "satis.siparis" ? "Onaylı olurdu · kaydeden onaylar" : `${transitionLabel} tamamlanırdı · kaydeden ${actionVerb(transitionLabel)}`}{result.actorExcluded ? ` · ${document === "satis.siparis" ? "Onayla'ya" : pressedLabel} basan kendi ${words.possessive} için karar veremez.` : ""}</p>
      {!result.usedDraft && <p className="dr-note">Taslak yok; yayındaki kurallar denendi.</p>}
    </div>}
  </aside>;
}
