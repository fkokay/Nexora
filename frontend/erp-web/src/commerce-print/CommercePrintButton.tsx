import { useContext, useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
import { ArrowLeft, Printer, X } from "lucide-react";
import { api } from "../erpApi";
import { buildCommercePrintHtml, preparePrintableDocument, printableCompanyTitle, printLabels, printTemplatePath, SALES_ORDER_COMPANY_TITLE_MAX, standardPrintTemplate, validSalesOrderCompanyTitle, type PrintableDocument, type PrintKind, type PrintTemplate, type TemplateCollection } from "./commercePrint";
import { ViewActiveContext, ViewKeyContext } from "../commands/CommandProvider";
import { usePrintDesignWorkspace } from "./PrintDesignWorkspace";
import { PrintStudio } from "./PrintStudio";
import { printDraftHistory } from "./printDraftHistory";
import { defaultPrintPaper, isSalesOrderDesign, newSalesOrderDesign, printMarginKeys, printPaperMargins, type SalesOrderDesign } from "./salesOrderDesign";
import "./commerce-print.css";

function companyAdmin(token: string) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
    const role = claims.role ?? claims["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"];
    return role === "TenantAdmin" || Array.isArray(role) && role.includes("TenantAdmin");
  } catch { return false; }
}

export function CommercePrintButton({ token, kind, data, company, canManage }: {
  token: string; kind: PrintKind; data: unknown; company?: string; canManage?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const doc = useMemo(() => preparePrintableDocument(kind, data, company), [kind, data, company]);
  if (!doc) return null;
  const admin = canManage ?? companyAdmin(token);
  return <>
    <button type="button" className="secondary nx-commerce-print-trigger" onClick={() => setOpen(true)}><Printer size={15} aria-hidden="true" /> Yazdır</button>
    {open && <PrintDialog key={JSON.stringify([token, kind, doc.code, admin])} token={token} document={doc} admin={admin} onClose={() => setOpen(false)} />}
  </>;
}

const printRecordPaths: Record<PrintKind, string> = {
  "sales-request": "/api/sales/requests", "sales-order": "/api/sales/orders", "sales-delivery": "/api/sales/deliveries", "sales-invoice": "/api/sales/invoices",
  "purchase-request": "/api/purchasing/requests", "purchase-order": "/api/purchasing/orders", "purchase-delivery": "/api/purchasing/delivery-notes", "purchase-invoice": "/api/purchasing/invoices",
};

export function CommercePrintByIdButton({ token, kind, recordId }: { token: string; kind: PrintKind; recordId: string }) {
  type Identity = { token: string; kind: PrintKind; recordId: string };
  type PrintState = { identity: Identity; record?: PrintableDocument; error?: string; busy?: boolean };
  const identity = useMemo((): Identity => ({ token, kind, recordId }), [token, kind, recordId]);
  const [state, setState] = useState<PrintState | null>(null);
  const current = state?.identity === identity ? state : null;
  const pending = useRef<{ identity: Identity; controller: AbortController } | null>(null);
  useEffect(() => () => {
    if (pending.current?.identity !== identity) return;
    pending.current.controller.abort();
    pending.current = null;
  }, [identity]);

  async function open() {
    if (pending.current?.identity === identity || !recordId) return;
    pending.current?.controller.abort();
    const controller = new AbortController();
    pending.current = { identity, controller };
    setState({ identity, busy: true });
    try {
      // The unified document read supports standalone as well as order-based sales deliveries.
      const endpoint = printRecordPaths[kind] + "/" + encodeURIComponent(recordId);
      const loaded = await api<{ id?: string; delivery?: { id?: string }; amounts?: unknown }>(endpoint + (kind === "sales-delivery" ? "/document" : ""), token, { signal: controller.signal });
      const value = kind === "sales-delivery" ? { ...loaded?.delivery, totals: loaded?.amounts } : loaded;
      if (controller.signal.aborted) return;
      const doc = value?.id?.toLowerCase() === recordId.toLowerCase() ? preparePrintableDocument(kind, value) : null;
      if (!doc) throw new Error("Belge baskı bilgileri okunamadı.");
      if (pending.current?.controller === controller) setState({ identity, record: doc });
    } catch (cause) {
      if (!controller.signal.aborted && pending.current?.controller === controller) setState({ identity, error: (cause as Error).message });
    } finally {
      if (pending.current?.controller === controller) pending.current = null;
    }
  }

  return <>
    <button type="button" className="secondary nx-commerce-print-trigger" disabled={current?.busy} onClick={() => void open()}><Printer size={15} aria-hidden="true" />{current?.busy ? " Belge yükleniyor…" : " Yazdır"}</button>
    {current?.error && <p role="alert">{current.error}</p>}
    {current?.record && <PrintDialog token={token} document={current.record} admin={companyAdmin(token)} onClose={() => setState(null)} />}
  </>;
}

type DesignSession = { draft: PrintTemplate; templates: TemplateCollection; onSaved: (result: PrintTemplate) => void };

function PrintDialog({ token, document: record, admin, onClose, designSession, onBack, onDirty }: {
  token: string; document: PrintableDocument; admin: boolean; onClose: () => void; designSession?: DesignSession; onBack?: () => void; onDirty?: (dirty: boolean) => void;
}) {
  const workspace = usePrintDesignWorkspace();
  const view = useContext(ViewKeyContext);
  const active = useContext(ViewActiveContext);
  const [templates, setTemplates] = useState<TemplateCollection | null>(designSession?.templates ?? null);
  const [selected, setSelected] = useState("");
  const [{ draft, companyTitleText, past }, dispatch] = useReducer(printDraftHistory, { draft: designSession?.draft ?? null, past: [] });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!!designSession);
  const [companyName, setCompanyName] = useState(record.company);
  const [companyProfileStatus, setCompanyProfileStatus] = useState<"loading" | "ready" | "unavailable">(record.company ? "ready" : "loading");
  const editorFormId = useId();
  const companyTitleNoteId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const lock = useRef(false);
  const path = printTemplatePath(record.kind);
  const standard = standardPrintTemplate(record.kind);
  const chosen = templates?.templates.find(({ id }) => id === selected) ?? standard;
  const layoutDesigner = !!draft && admin && record.kind === "sales-order";
  const printableRecord = { ...record, company: companyName };
  const customTitle = companyTitleText === undefined ? null : validSalesOrderCompanyTitle(companyTitleText);
  const invalidTitle = companyTitleText !== undefined && companyTitleText.trim() !== "" && customTitle === null;
  const dirty = !!designSession && (draft !== designSession.draft || companyTitleText !== undefined);
  useEffect(() => { onDirty?.(dirty); }, [onDirty, dirty]);
  const existingDesign = isSalesOrderDesign(draft?.salesOrderDesign) ? draft.salesOrderDesign : null;
  let editable = draft;
  if (draft && layoutDesigner && companyTitleText !== undefined && !invalidTitle && (existingDesign || customTitle)) {
    const salesOrderDesign = { ...(existingDesign ?? newSalesOrderDesign()) };
    if (customTitle) salesOrderDesign.companyTitle = customTitle;
    else delete salesOrderDesign.companyTitle;
    editable = { ...draft, salesOrderDesign };
  }
  const html = buildCommercePrintHtml(printableRecord, editable ?? chosen, layoutDesigner);
  // A new template/record preview replaces the old frame; never print an in-flight or stale document.
  const frameKey = useMemo(() => crypto.randomUUID(), [html]);
  const [loadedFrame, setLoadedFrame] = useState("");
  const canPrint = loaded && !draft && !busy && loadedFrame === frameKey;

  useEffect(() => {
    const node = dialog.current;
    if (active && node && !node.open) node.showModal?.();
    return () => { if (node?.open) node.close(); };
  }, [active]);
  useEffect(() => {
    if (designSession) return;
    const controller = new AbortController();
    void api<TemplateCollection>(path, token, { signal: controller.signal }).then(value => {
      if (controller.signal.aborted) return;
      if (value?.kind !== record.kind || !Array.isArray(value.templates)) throw new Error("Şablon listesi geçersiz.");
      setTemplates(value);
      setSelected(value.templates.some((item) => item.id === value.defaultTemplateId) ? value.defaultTemplateId! : "");
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Firma tasarımları yüklenemedi.");
    }).finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    return () => controller.abort();
  }, [path, token, record.kind, designSession]);

  useEffect(() => {
    if (record.company) { setCompanyName(record.company); setCompanyProfileStatus("ready"); return; }
    const controller = new AbortController();
    setCompanyName("");
    setCompanyProfileStatus("loading");
    void api<{ legalName?: string }>("/api/tenant-company-profile/", token, { signal: controller.signal })
      .then(value => {
        if (controller.signal.aborted) return;
        if (typeof value?.legalName !== "string") { setCompanyProfileStatus("unavailable"); return; }
        setCompanyName(value.legalName.trim()); setCompanyProfileStatus("ready");
      }).catch(() => { if (!controller.signal.aborted) setCompanyProfileStatus("unavailable"); });
    return () => controller.abort();
  }, [record.company, token]);
  async function changeDefault() {
    if (lock.current || !templates || !admin) return;
    lock.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<TemplateCollection>(path + "/default", token, { method: "PUT", body: JSON.stringify({ templateId: selected || null }) });
      setTemplates(result);
      setNotice(selected ? "Firma varsayılanı güncellendi." : "Standart tasarım firma varsayılanı yapıldı.");
    } catch (cause) { setError((cause as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function saveDraft(event: React.FormEvent) {
    event.preventDefault();
    if (lock.current || !editable || !templates || !admin || !editable.name.trim() || !editable.title.trim()) return;
    if (layoutDesigner && invalidTitle) {
      setError("Baskıdaki firma unvanına en fazla 200 karakterden oluşan düz metin girin.");
      return;
    }
    const { id, ...values } = editable;
    lock.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<PrintTemplate>(id ? path + "/" + encodeURIComponent(id) : path, token, { method: id ? "PUT" : "POST", body: JSON.stringify(values) });
      if (record.kind === "sales-order" && isSalesOrderDesign(values.salesOrderDesign)) {
        const current = result?.salesOrderDesign, requested = values.salesOrderDesign;
        if (isSalesOrderDesign(current)) {
          const a = current.paper ?? defaultPrintPaper, b = requested.paper ?? defaultPrintPaper;
          if (a.widthMm !== b.widthMm || a.heightMm !== b.heightMm
            || printMarginKeys.some(key => printPaperMargins(a)[key] !== printPaperMargins(b)[key]))
            throw new Error("Sayfa boyutu ve kenar boşlukları kayıtta doğrulanamadı.");
        }
        if (!isSalesOrderDesign(current) || JSON.stringify(current.hiddenFields ?? []) !== JSON.stringify(requested.hiddenFields ?? [])
          || JSON.stringify(current.valueOnlyFields ?? []) !== JSON.stringify(requested.valueOnlyFields ?? [])
          || (current.textBoxes?.length ?? 0) !== (requested.textBoxes?.length ?? 0)
          || requested.textBoxes?.some(box => {
            const saved = current.textBoxes?.find(item => item.id === box.id);
            return !saved || saved.text !== box.text || (["x", "y", "width", "height"] as const).some(k => saved.position[k] !== box.position[k]);
          })
          || current.companyTitle !== requested.companyTitle || Object.keys({ ...current.pagePositions, ...requested.pagePositions }).some(key => {
          const a = current.pagePositions?.[key as keyof NonNullable<SalesOrderDesign["pagePositions"]>];
          const b = requested.pagePositions?.[key as keyof NonNullable<SalesOrderDesign["pagePositions"]>];
          return a?.x !== b?.x || a?.y !== b?.y || a?.width !== b?.width || a?.height !== b?.height;
        }) || (["headerFields", "footerFields", "lineColumns"] as const).some(key =>
          current[key].length !== requested[key].length || current[key].some((item, index) => item !== requested[key][index])))
          throw new Error("Tasarımın sipariş alanları ve sütunları kayıtta doğrulanamadı.");
      }
      if (record.kind === "sales-order" && values.salesOrderDesign === null && result?.salesOrderDesign != null)
        throw new Error("Sipariş alanlarının standart düzene döndüğü doğrulanamadı.");
      if (designSession) {
        designSession.onSaved(result);
        onClose();
        return;
      }
      acceptSaved(result);
      dispatch({ type: "open", draft: null });
    } catch (cause) { setError((cause as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  const acceptSaved = (result: PrintTemplate) => {
    setTemplates(current => current && ({ ...current, templates: [...current.templates.filter(item => item.id !== result.id), result] }));
    setSelected(result.id);
    setNotice("Firma tasarımı kaydedildi.");
  };
  const patch = (value: Partial<PrintTemplate>, group?: string) => dispatch({ type: "patch", value, group, track: layoutDesigner });
  const endTextEdit = () => dispatch({ type: "endGroup" });
  const preview = <iframe key={frameKey} ref={iframe} title="Belge baskı önizlemesi" sandbox="allow-same-origin allow-modals" srcDoc={html} onLoad={() => setLoadedFrame(frameKey)} />;
  const openDraft = (value: PrintTemplate | null) => dispatch({ type: "open", draft: value });
  const startDesign = (value: PrintTemplate) => {
    setError(""); setNotice("");
    if (!workspace || !templates) { openDraft(value); return; }
    const session: DesignSession = { draft: value, templates, onSaved: acceptSaved };
    const issue = workspace.open(view, ({ close, tryClose, setDirty, token: currentToken }) =>
      <PrintDialog token={currentToken} document={record} admin={admin} onClose={close} onBack={tryClose} onDirty={setDirty} designSession={session} />);
    if (issue) setError(issue);
  };
  const changeSalesOrderDesign = (value: SalesOrderDesign | null, group?: string) => {
    const companyTitle = editable?.salesOrderDesign?.companyTitle;
    patch({ salesOrderDesign: value ?? (companyTitle ? { ...newSalesOrderDesign(), companyTitle } : null) }, group);
  };
  const designActions = <><button type="button" className="secondary" disabled={busy} onClick={() => designSession ? onClose() : openDraft(null)}>Vazgeç</button>
    <button type="submit" className="primary" disabled={busy} form={editorFormId}>Tasarımı kaydet</button></>;
  const editor = draft && <form id={editorFormId} onSubmit={(event) => void saveDraft(event)} className="nx-commerce-print-editor">
    <label>Firma tasarımı adı<input value={draft.name} required maxLength={80} disabled={busy} onChange={(event) => patch({ name: event.target.value }, "name")} onBlur={endTextEdit} /></label>
    {layoutDesigner && <label>Baskıdaki firma unvanı
      <input aria-label="Baskıdaki firma unvanı" value={companyTitleText ?? existingDesign?.companyTitle ?? ""} maxLength={SALES_ORDER_COMPANY_TITLE_MAX} aria-describedby={companyTitleNoteId}
        placeholder={companyName || "Şablon için bir unvan yazın"} disabled={busy}
        onChange={event => dispatch({ type: "companyTitle", text: event.currentTarget.value })} onBlur={endTextEdit} />
      <small id={companyTitleNoteId}>{companyName ? "Boş bırakırsanız kayıtlı firma unvanı kullanılır."
        : companyProfileStatus === "loading" ? "Kayıtlı firma unvanı yükleniyor."
        : companyProfileStatus === "unavailable" ? "Kayıtlı firma unvanı okunamadı." : "Kayıtlı firma unvanı bulunamadı."} Bu alan yalnızca bu şablonun baskısını değiştirir.</small>
    </label>}
    <label>Baskı başlığı<input name="print-title" value={draft.title} required maxLength={120} disabled={busy} onChange={(event) => patch({ title: event.target.value }, "title")} onBlur={endTextEdit} /></label>
    <label>Alt başlık<input value={draft.subtitle} maxLength={layoutDesigner ? 180 : 240} disabled={busy} onChange={(event) => patch({ subtitle: event.target.value }, "subtitle")} onBlur={endTextEdit} /></label>
    <label>Alt bilgi<textarea value={draft.footer} rows={2} maxLength={layoutDesigner ? 500 : 300} disabled={busy} onChange={(event) => patch({ footer: event.target.value }, "footer")} onBlur={endTextEdit} /></label>
    {!layoutDesigner && <label>Yerleşim<select value={draft.layout} disabled={busy} onChange={(event) => patch({ layout: event.target.value as PrintTemplate["layout"] })}><option value="classic">Kurumsal</option><option value="modern">Modern</option><option value="compact">Kompakt</option></select></label>}
    <label>Vurgu rengi<input type="color" value={draft.accentColor} disabled={busy} onChange={(event) => patch({ accentColor: event.target.value }, "accentColor")} onBlur={endTextEdit} /></label>
    {(layoutDesigner || companyName) && <label className="nx-commerce-print-check"><input type="checkbox" checked={draft.showLogo} disabled={busy} onChange={(event) => patch({ showLogo: event.target.checked })} /> Firma unvanını göster</label>}
    <label className="nx-commerce-print-check"><input type="checkbox" checked={draft.showNotes} disabled={busy} onChange={(event) => patch({ showNotes: event.target.checked })} /> Açıklamayı göster</label>
    {!layoutDesigner && <div>{designActions}</div>}
  </form>;
  const body = <>
    <header>
      <div>{designSession ? <h1 id={`${editorFormId}-heading`}>Baskı Tasarımcısı</h1> : <h2>{layoutDesigner ? "Baskı tasarımcısı" : "Yazdır / Önizle"}</h2>}<p>{printLabels[record.kind]} · {record.code}</p></div>
      {designSession ? <button type="button" className="secondary nx-print-back" disabled={busy} onClick={onBack ?? onClose}><ArrowLeft size={16} aria-hidden="true" /> Baskıya dön</button>
        : <button type="button" className="icon-button" aria-label="Yazdırma penceresini kapat" disabled={busy} onClick={onClose}><X size={18} aria-hidden="true" /></button>}
    </header>
    <div className="nx-commerce-print-tools" hidden={layoutDesigner || !!designSession}>
      <label>Tasarım
        <select value={selected} disabled={!loaded || busy || !!draft} onChange={(event) => { setSelected(event.target.value); setError(""); setNotice(""); }}>
          <option value="">Standart tasarım{templates && !templates.defaultTemplateId ? " · Varsayılan" : ""}</option>
          {templates?.templates.map((item) => <option key={item.id} value={item.id}>{item.name}{templates.defaultTemplateId === item.id ? " · Varsayılan" : ""}</option>)}
        </select>
      </label>
      {admin && templates && !draft && <>
        <button type="button" className="secondary" disabled={busy} onClick={() => startDesign({ ...chosen, id: "", name: "" })}>Firma tasarımı oluştur</button>
        {selected && <button type="button" className="secondary" disabled={busy} onClick={() => startDesign(chosen)}>Tasarımı düzenle</button>}
        {(templates.defaultTemplateId ?? "") !== selected && <button type="button" className="secondary" disabled={busy} onClick={() => void changeDefault()}>Varsayılan yap</button>}
      </>}
      <button type="button" className="primary" disabled={!canPrint} onClick={() => { if (canPrint) iframe.current?.contentWindow?.print(); }}><Printer size={15} aria-hidden="true" /> Yazdır / PDF kaydet</button>
    </div>
    {!loaded && <p role="status">Firma tasarımları yükleniyor…</p>}
    {error && <p className="alert inline-alert" role="alert">{error}{!templates && " Standart tasarımı kullanabilirsiniz."}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className={`nx-commerce-print-body${layoutDesigner ? " is-layout-design" : ""}`}>
      {layoutDesigner && editable ? <>
        <PrintStudio template={editable} record={{ ...printableRecord, company: printableCompanyTitle(printableRecord, editable) }} disabled={busy}
          onChange={changeSalesOrderDesign} onTitleChange={title => patch({ title }, "title")} onTextEditEnd={endTextEdit}
          canUndo={past.length > 0} onUndo={() => dispatch({ type: "undo" })} properties={editor} actions={designActions}>{preview}</PrintStudio>
      </> : <>{editor}{preview}</>}
    </div>
  </>;
  return designSession
    ? <section className="nx-commerce-print nx-commerce-print-design-page" aria-labelledby={`${editorFormId}-heading`}>{body}</section>
    : <dialog ref={dialog} className={`nx-commerce-print${layoutDesigner ? " nx-commerce-print-design-dialog" : ""}`} aria-label={printLabels[record.kind] + " yazdırma önizlemesi"} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>{body}</dialog>;
}
