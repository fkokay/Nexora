import { samePrintFormula, sameSharedPrintFormulas } from "./printCalculatedFields";
import { sameNamedPrintStyles } from "./printNamedStyles";
import { samePrintToolbox } from "./printToolbox";
import { hasSubtitleParameter, invalidPrintThresholdInput, maxPrintSubtitleLength, printThresholdParameters, withPrintParameters, type PrintParameters } from "./printParameters";
import { runningFooterLayout } from "./printRunningFooter";
import { samePrintVisibility } from "./printVisibility";
import { continuationHeaderLabel } from "./printRunningHeader";
import { samePrintGroups } from "./printComponentGroups";
import { sameVerticalPrint } from "./printVerticalRows";
import { findTemplateAppendixSource, listTemplateAppendixSources, sameTemplateAppendix } from "./printTemplateAppendix";
import { hasReservationRows } from "./printReservationDetail";
import { canUseLocalPdfHandoff, prepareStandardPdfHandoff, startLocalPdfHandoff } from "./localPdfHandoff";
import { sameContentsBookmarks } from "./printContentsPage";
import { sameReportBands } from "./printReportBands";
import { samePageBands } from "./printPageBands";
import { sameCrossBands } from "./printCrossBands";
import { samePrintLayers } from "./printLayerOrder";
import { samePrintShapes } from "./printShapes";
import { useContext, useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
import { useApprovedSourceData } from "./useApprovedSourceData";
import { sameApprovedSources } from "./approvedReportSources";
import { sameSourceRules } from "./approvedSourceRules";
import { ArrowLeft, Printer, Save, SaveAll, X } from "lucide-react";
import { api } from "../erpApi";
import { buildCommercePrintHtml, preparePrintableDocument, printableCompanyTitle, printLabels, printTemplatePath, standardPrintTemplate, type PrintableDocument, type PrintKind, type PrintTemplate, type TemplateCollection } from "./commercePrint";
import { ViewActiveContext, ViewKeyContext, useOptionalCommandRegistry } from "../commands/CommandProvider";
import { usePrintDesignWorkspace } from "./PrintDesignWorkspace";
import { PrintStudio } from "./PrintStudio";
import { PrintRuntimeThresholds } from "./PrintRuntimeThresholds";
import { FreeBandPaginatedPreview } from "./FreeBandPaginatedPreview";
import { usePrintDesignerFullscreen } from "./usePrintDesignerFullscreen";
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

export function CommercePrintButton({ token, kind, data, company, canManage, primary = false }: {
  token: string; kind: PrintKind; data: unknown; company?: string; canManage?: boolean; primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const doc = useMemo(() => preparePrintableDocument(kind, data, company), [kind, data, company]);
  if (!doc) return null;
  const admin = canManage ?? companyAdmin(token);
  return <>
    <button type="button" className={primary ? "primary page-shell-action page-shell-action--primary nx-commerce-print-trigger" : "secondary nx-commerce-print-trigger"} onClick={() => setOpen(true)}><Printer size={15} aria-hidden="true" /> Yazdır</button>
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
      // Unified order and delivery reads include their authorized document amounts.
      const endpoint = printRecordPaths[kind] + "/" + encodeURIComponent(recordId);
      const usesDocumentRead = kind === "sales-order" || kind === "sales-delivery";
      const loaded = await api<{ id?: string; order?: { id?: string }; delivery?: { id?: string }; amounts?: unknown }>(endpoint + (usesDocumentRead ? "/document" : ""), token, { signal: controller.signal });
      const value = usesDocumentRead ? { ...(kind === "sales-order" ? loaded?.order : loaded?.delivery), totals: loaded?.amounts } : loaded;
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
  const fullscreen = usePrintDesignerFullscreen(!!designSession);
  const view = useContext(ViewKeyContext);
  const active = useContext(ViewActiveContext);
  const commands = useOptionalCommandRegistry();
  const [templates, setTemplates] = useState<TemplateCollection | null>(designSession?.templates ?? null);
  const [selected, setSelected] = useState("");
  const [printParameters, setPrintParameters] = useState<{ templateId: string; code: string; values: PrintParameters }>();
  const [{ draft, past, future }, dispatch] = useReducer(printDraftHistory, { draft: designSession?.draft ?? null, past: [], future: [] });
  const [error, setError] = useState("");
  const [saveConflict, setSaveConflict] = useState(false);
  const [copyName, setCopyName] = useState<string | null>(null);
  const copyDialog = useRef<HTMLDialogElement>(null);
  const copyOpen = copyName !== null;
  useEffect(() => {
    const node = copyDialog.current;
    if (copyOpen && active && node && !node.open) node.showModal?.();
    return () => { if (node?.open) node.close(); };
  }, [copyOpen, active]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!!designSession);
  const [companyName, setCompanyName] = useState(record.company);
  const editorFormId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const cancelPdfHandoff = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancelPdfHandoff.current?.(), []);
  const lock = useRef(false);
  const path = printTemplatePath(record.kind);
  const standard = standardPrintTemplate(record.kind);
  const chosen = templates?.templates.find(({ id }) => id === selected) ?? standard;
  const layoutDesigner = !!draft && admin && record.kind === "sales-order";

  const dirty = !!designSession && draft !== designSession.draft;
  useEffect(() => { onDirty?.(dirty); }, [onDirty, dirty]);
  const editable = draft;
  const previewParameters = printParameters?.templateId === chosen.id && printParameters.code === record.code ? printParameters.values : undefined;
  const canAdjustParameters = !draft && !designSession && record.kind === "sales-order";
  const canAdjustSubtitle = canAdjustParameters && hasSubtitleParameter(chosen);
  const thresholdParameters = canAdjustParameters ? printThresholdParameters(chosen) : [];
  const previewThresholdInputs = previewParameters?.thresholdInputs;
  const invalidThreshold = invalidPrintThresholdInput(thresholdParameters, previewThresholdInputs);
  const setParameterValues = (values: Partial<PrintParameters>) => setPrintParameters(previous => ({
    templateId: chosen.id, code: record.code,
    values: { ...(previous?.templateId === chosen.id && previous.code === record.code ? previous.values : {}), ...values },
  }));
  const outputTemplate = editable ?? withPrintParameters(chosen, record.kind, canAdjustParameters ? previewParameters : undefined);
  const sources = useMemo(() => listTemplateAppendixSources(templates?.templates ?? [], outputTemplate.id), [templates, outputTemplate.id]);
  const templateAppendix = outputTemplate.salesOrderDesign?.templateAppendix;
  const availableAppendix = findTemplateAppendixSource(templateAppendix, sources, outputTemplate.id);
  const approvedData = useApprovedSourceData(token, record.code, record.kind === "sales-order" ? outputTemplate.salesOrderDesign?.approvedSources : undefined, record.kind === "sales-order" ? outputTemplate.salesOrderDesign?.approvedSourceRules : undefined);
  const printableRecord = { ...record, company: companyName, approvedSourceData: approvedData.data };
  const html = buildCommercePrintHtml(printableRecord, outputTemplate, layoutDesigner, false, false, sources);
  // A new template/record preview replaces the old frame; never print an in-flight or stale document.
  const frameKey = useMemo(() => crypto.randomUUID(), [html]);
  const [loadedFrame, setLoadedFrame] = useState("");
  const canPrint = loaded && !draft && !busy && !invalidThreshold && approvedData.ready && loadedFrame === frameKey;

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
    if (record.company) { setCompanyName(record.company); return; }
    const controller = new AbortController();
    setCompanyName("");
    void api<{ legalName?: string }>("/api/tenant-company-profile/", token, { signal: controller.signal })
      .then(value => {
        if (controller.signal.aborted) return;
        if (typeof value?.legalName === "string") setCompanyName(value.legalName.trim());
      }).catch(() => { /* The document may be printed without a company profile. */ });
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
  async function saveDraft(nameForCopy?: string) {
    if (lock.current || !editable || !templates || !admin || !editable.title.trim()) return;
    const name = nameForCopy === undefined ? editable.name : nameForCopy.trim();
    if (!name.trim() || name.length > 80) return;
    const { id: currentId, revision, ...currentValues } = editable;
    const id = nameForCopy === undefined ? currentId : "";
    const values = { ...currentValues, name };
    const body = id && record.kind === "sales-order" && revision ? { ...values, expectedRevision: revision } : values;
    setSaveConflict(false);
    lock.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<PrintTemplate>(id ? path + "/" + encodeURIComponent(id) : path, token, { method: id ? "PUT" : "POST", body: JSON.stringify(body) });
      if (nameForCopy !== undefined && (!result?.id || result.id === currentId || result.name !== name))
        throw new Error("Yeni şablon kaydı doğrulanamadı. Taslağınız açık tutuldu.");
      if (id && revision && record.kind === "sales-order" && (!result?.revision || result.revision === revision))
        throw new Error("Şablonun yeni sürümü kayıtta doğrulanamadı. Taslağınız açık tutuldu.");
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
          || !samePrintLayers(current.layerOrder, requested.layerOrder)
          || !samePrintLayers(current.lockedComponents, requested.lockedComponents)
          || !samePrintLayers(current.invisibleComponents, requested.invisibleComponents)
          || !samePrintGroups(current.componentGroups, requested.componentGroups)
          || !samePrintVisibility(current.visibilityRules, requested.visibilityRules)
          || !samePrintLayers(current.pageBreaks, requested.pageBreaks)
          || !sameCrossBands(current.crossBands, requested.crossBands)
          || current.contentsPage?.title !== requested.contentsPage?.title
          || !samePrintLayers(current.contentsPage?.sections, requested.contentsPage?.sections)
          || !sameContentsBookmarks(current.contentsPage?.bookmarks, requested.contentsPage?.bookmarks)
          || current.innerRowGrouping !== requested.innerRowGrouping
          || current.rowGrouping !== requested.rowGrouping || current.repeatGroupHeader !== requested.repeatGroupHeader
          || current.repeatGroupFooter !== requested.repeatGroupFooter || current.keepGroupsTogether !== requested.keepGroupsTogether || current.startGroupsOnNewPage !== requested.startGroupsOnNewPage || current.groupFooterHidden !== requested.groupFooterHidden
          || current.groupSummary?.field !== requested.groupSummary?.field || current.groupSummary?.operation !== requested.groupSummary?.operation
          || current.runningFooter !== requested.runningFooter || current.allowSubtitleParameter !== requested.allowSubtitleParameter
          || current.measureUnit !== requested.measureUnit || current.pageNumbering !== requested.pageNumbering || current.repeatDocumentNumber !== requested.repeatDocumentNumber
          || current.continuationHeader?.text !== requested.continuationHeader?.text || current.continuationHeader?.align !== requested.continuationHeader?.align
          || JSON.stringify(current.rowsLayout?.freeBand?.headerFields ?? {}) !== JSON.stringify(requested.rowsLayout?.freeBand?.headerFields ?? {})
          || requested.rowsLayout?.freeBand?.headerFields && current.rowsLayout?.headerMm !== requested.rowsLayout.headerMm
          || !sameVerticalPrint(current.verticalRows, requested.verticalRows)
          || current.fulfillmentDetail?.title !== requested.fulfillmentDetail?.title
          || current.fulfillmentDetail?.scope !== requested.fulfillmentDetail?.scope
          || current.fulfillmentDetail?.newPage !== requested.fulfillmentDetail?.newPage
          || current.reservationDetail?.title !== requested.reservationDetail?.title
          || current.reservationDetail?.scope !== requested.reservationDetail?.scope
          || current.reservationDetail?.newPage !== requested.reservationDetail?.newPage
          || JSON.stringify(current.vatDetail ?? {}) !== JSON.stringify(requested.vatDetail ?? {})
          || !samePageBands(current.pageBands, requested.pageBands)
          || !sameReportBands(current.reportBands, requested.reportBands)
          || !sameTemplateAppendix(current.templateAppendix, requested.templateAppendix)
          || !sameApprovedSources(current.approvedSources, requested.approvedSources)
          || !sameSourceRules(current.approvedSourceRules, requested.approvedSourceRules)
          || !sameNamedPrintStyles(current, requested)
          || !samePrintToolbox(current.toolbox, requested.toolbox)
          || !samePrintShapes(current.shapes, requested.shapes) || current.hideDefaultTotalRules !== requested.hideDefaultTotalRules
          || !sameSharedPrintFormulas(current.sharedFormulas, requested.sharedFormulas)
          || (current.textBoxes?.length ?? 0) !== (requested.textBoxes?.length ?? 0)
          || requested.textBoxes?.some(box => {
            const saved = current.textBoxes?.find(item => item.id === box.id);
            return !saved || saved.text !== box.text || saved.fitText !== box.fitText || saved.autoHeight !== box.autoHeight || saved.calculation !== box.calculation || saved.binding !== box.binding || saved.formulaId !== box.formulaId || !samePrintFormula(saved.formula, box.formula) || (["x", "y", "width", "height"] as const).some(k => saved.position[k] !== box.position[k]);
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
      setCopyName(null);
      if (designSession) {
        designSession.onSaved(result);
        onClose();
        return;
      }
      acceptSaved(result);
      dispatch({ type: "open", draft: null });
    } catch (cause) {
      setSaveConflict((cause as { serverCode?: string } | null)?.serverCode === "print_template_stale");
      setError((cause as Error).message);
    }
    finally { lock.current = false; setBusy(false); }
  }
  const acceptSaved = (result: PrintTemplate) => {
    setTemplates(current => current && ({ ...current, templates: [...current.templates.filter(item => item.id !== result.id), result] }));
    setSelected(result.id);
    setPrintParameters(undefined);
    setNotice("Firma tasarımı kaydedildi.");
  };
  const patch = (value: Partial<PrintTemplate>, group?: string) => dispatch({ type: "patch", value, group, track: layoutDesigner });
  const endTextEdit = () => dispatch({ type: "endGroup" });
  const pageBandDesign = isSalesOrderDesign(outputTemplate.salesOrderDesign) && (!outputTemplate.salesOrderDesign.rowsLayout && !outputTemplate.salesOrderDesign.verticalRows?.enabled
    || outputTemplate.salesOrderDesign.pageBands
    || outputTemplate.salesOrderDesign.pageBreaks?.length
    || outputTemplate.salesOrderDesign.crossBands?.length
    || outputTemplate.salesOrderDesign.reportBands
    || availableAppendix
    || outputTemplate.salesOrderDesign.approvedSources
    || (outputTemplate.salesOrderDesign.keepGroupsTogether || outputTemplate.salesOrderDesign.repeatGroupFooter) && !outputTemplate.salesOrderDesign.verticalRows?.enabled
    || outputTemplate.salesOrderDesign.textBoxes?.some(box => box.fitText || box.autoHeight)
    || outputTemplate.salesOrderDesign.innerRowGrouping
    || outputTemplate.salesOrderDesign.contentsPage
    || outputTemplate.salesOrderDesign.toolbox?.some(item => item.type === "pageInfo" &&
      !outputTemplate.salesOrderDesign?.invisibleComponents?.includes(item.id))
    || outputTemplate.salesOrderDesign.vatDetail && printableRecord.vatRows?.length
    || hasReservationRows(outputTemplate.salesOrderDesign.reservationDetail, printableRecord.reservationRows)
    || outputTemplate.salesOrderDesign.fulfillmentDetail && printableRecord.fulfillmentRows?.some(row =>
      outputTemplate.salesOrderDesign?.fulfillmentDetail?.scope === "all" || row.remaining > 0)
    || outputTemplate.salesOrderDesign.verticalRows?.enabled && printableRecord.lines.length)
    ? outputTemplate.salesOrderDesign : null;
  const physicalPreview = (pageBandDesign || (record.kind === "sales-order" && !outputTemplate.salesOrderDesign)) ? <FreeBandPaginatedPreview key={frameKey} html={html}
    paper={pageBandDesign?.paper ?? defaultPrintPaper} physical headerAlign={pageBandDesign?.continuationHeader?.align}
    numbering={pageBandDesign?.pageNumbering}
    runningFooter={runningFooterLayout(pageBandDesign?.runningFooter, pageBandDesign?.paper, pageBandDesign?.pageNumbering)?.label}
    runningHeader={continuationHeaderLabel(pageBandDesign?.continuationHeader, pageBandDesign?.repeatDocumentNumber ? printableRecord.code : "", pageBandDesign?.paper)}
    printFrame={layoutDesigner ? undefined : iframe} onPrintReady={() => setLoadedFrame(frameKey)} /> : null;
  const preview = physicalPreview ?? <iframe key={frameKey} ref={iframe} title="Belge baskı önizlemesi" sandbox="allow-same-origin allow-modals" srcDoc={html} onLoad={() => setLoadedFrame(frameKey)} />;
  const openDraft = (value: PrintTemplate | null) => { setSaveConflict(false); dispatch({ type: "open", draft: value }); };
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
  const cancelDesign = () => designSession ? onClose() : openDraft(null);
  const submitDesigner = () => {
    if (busy || copyOpen || lock.current || !editable) return;
    if (editable.id) void saveDraft(); else openCopy();
  };
  const submitDesignerRef = useRef(submitDesigner);
  submitDesignerRef.current = submitDesigner;
  useEffect(() => {
    if (!commands || !active || !layoutDesigner || copyOpen) return;
    return commands.registerGlobal({
      id: "print-designer-save-" + editorFormId,
      shortcut: "Ctrl+S", allowInModal: true, allowWhileTyping: true,
      when: event => {
        const surface = designSession ? fullscreen.root.current : dialog.current;
        return !event.repeat && !event.isComposing && event.target instanceof Node && !!surface?.contains(event.target);
      },
      run: () => submitDesignerRef.current(),
    });
  }, [commands, active, layoutDesigner, copyOpen, designSession, editorFormId, fullscreen.root]);
  const saveShortcut = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || !layoutDesigner || copyOpen || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey ||
      event.nativeEvent.isComposing || (event.code !== "KeyS" && event.key.toLowerCase() !== "s")) return false;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) submitDesigner();
    return true;
  };
  const openCopy = () => {
    if (!editable || lock.current) return;
    setError(""); setNotice("");
    const suffix = " kopyası";
    setCopyName(editable.name ? editable.name.trim().slice(0, 80 - suffix.length) + suffix : "");
  };
  const closeCopy = () => { if (!lock.current) { setCopyName(null); setError(""); } };
  const designActions = layoutDesigner ? <>
    <button type="button" className="primary nx-print-toolbar-save" disabled={busy} title="Tasarımı kaydet"
      onClick={submitDesigner}>
      <Save size={16} aria-hidden="true" /><span>Tasarımı kaydet</span>
    </button>
    <button type="button" className="secondary nx-print-toolbar-copy" disabled={busy} title="Farklı kaydet" onClick={openCopy}>
      <SaveAll size={16} aria-hidden="true" /><span>Farklı kaydet</span>
    </button>
    <button type="button" className="secondary nx-print-toolbar-cancel" disabled={busy} title="Vazgeç" onClick={cancelDesign}>
      <X size={16} aria-hidden="true" /><span>Vazgeç</span>
    </button>
  </> : <>
    <button type="button" className="secondary" disabled={busy} onClick={cancelDesign}>Vazgeç</button>
    <button type="submit" className="primary" disabled={busy} form={editorFormId}>Tasarımı kaydet</button>
  </>;
  const editor = draft && !layoutDesigner && <form id={editorFormId} onSubmit={(event) => { event.preventDefault(); void saveDraft(); }} className="nx-commerce-print-editor">
    <label>Firma tasarımı adı<input value={draft.name} required maxLength={80} disabled={busy} onChange={(event) => patch({ name: event.target.value }, "name")} onBlur={endTextEdit} /></label>
    {!layoutDesigner && <label>Baskı başlığı<input name="print-title" value={draft.title} required maxLength={120} disabled={busy} onChange={(event) => patch({ title: event.target.value }, "title")} onBlur={endTextEdit} /></label>}
    {!layoutDesigner && <label>Alt başlık<input value={draft.subtitle} maxLength={240} disabled={busy} onChange={(event) => patch({ subtitle: event.target.value }, "subtitle")} onBlur={endTextEdit} /></label>}
    {!layoutDesigner && <label>Alt bilgi<textarea value={draft.footer} rows={2} maxLength={300} disabled={busy} onChange={(event) => patch({ footer: event.target.value }, "footer")} onBlur={endTextEdit} /></label>}
    {!layoutDesigner && <label>Yerleşim<select value={draft.layout} disabled={busy} onChange={(event) => patch({ layout: event.target.value as PrintTemplate["layout"] })}><option value="classic">Kurumsal</option><option value="modern">Modern</option><option value="compact">Kompakt</option></select></label>}
    {!layoutDesigner && <label>Vurgu rengi<input type="color" value={draft.accentColor} disabled={busy} onChange={(event) => patch({ accentColor: event.target.value }, "accentColor")} onBlur={endTextEdit} /></label>}
    {!layoutDesigner && companyName && <label className="nx-commerce-print-check"><input type="checkbox" checked={draft.showLogo} disabled={busy} onChange={(event) => patch({ showLogo: event.target.checked })} /> Firma unvanını göster</label>}
    {!layoutDesigner && <label className="nx-commerce-print-check"><input type="checkbox" checked={draft.showNotes} disabled={busy} onChange={(event) => patch({ showNotes: event.target.checked })} /> Açıklamayı göster</label>}
    {!layoutDesigner && <div>{designActions}</div>}
  </form>;
  const body = <>
    <header>
      <div>{designSession ? <h1 id={`${editorFormId}-heading`}>Baskı Tasarımcısı</h1> : <h2>{layoutDesigner ? "Baskı tasarımcısı" : "Yazdır / Önizle"}</h2>}<p>{printLabels[record.kind]} · {record.code}</p></div>
      {designSession ? <button type="button" className="secondary nx-print-back" disabled={busy} onClick={() => {
        const back = onBack ?? onClose;
        if (fullscreen.mode) void fullscreen.leave().then(left => { if (left) back(); });
        else back();
      }}><ArrowLeft size={16} aria-hidden="true" /> Baskıya dön</button>
        : <button type="button" className="icon-button" aria-label="Yazdırma penceresini kapat" disabled={busy} onClick={onClose}><X size={18} aria-hidden="true" /></button>}
    </header>
    <div className="nx-commerce-print-tools" hidden={layoutDesigner || !!designSession}>
      <label>Tasarım
        <select value={selected} disabled={!loaded || busy || !!draft} onChange={(event) => { setSelected(event.target.value); setPrintParameters(undefined); setError(""); setNotice(""); }}>
          <option value="">Standart tasarım{templates && !templates.defaultTemplateId ? " · Varsayılan" : ""}</option>
          {templates?.templates.map((item) => <option key={item.id} value={item.id}>{item.name}{templates.defaultTemplateId === item.id ? " · Varsayılan" : ""}</option>)}
        </select>
      </label>
      {admin && templates && !draft && <>
        <button type="button" className="secondary" disabled={busy} onClick={() => startDesign({ ...chosen, id: "", name: "" })}>Firma tasarımı oluştur</button>
        {selected && <button type="button" className="secondary" disabled={busy} onClick={() => startDesign(chosen)}>Tasarımı düzenle</button>}
        {(templates.defaultTemplateId ?? "") !== selected && <button type="button" className="secondary" disabled={busy} onClick={() => void changeDefault()}>Varsayılan yap</button>}
      </>}
      {canAdjustSubtitle && <label>Bu baskının alt başlığı
        <input type="text" value={previewParameters?.subtitle ?? chosen.subtitle} maxLength={maxPrintSubtitleLength}
          disabled={!loaded || busy} onChange={event => setParameterValues({ subtitle: event.currentTarget.value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "") })} />
      </label>}
      <button type="button" className="primary" disabled={!canPrint} onClick={() => { if (canPrint) iframe.current?.contentWindow?.print(); }}><Printer size={15} aria-hidden="true" /> Yazdır / PDF kaydet</button>
      {import.meta.env.DEV && record.kind === "sales-order" && ["127.0.0.1", "localhost"].includes(window.location.hostname) && <>
        {canUseLocalPdfHandoff(window.location.origin) &&
          <button type="button" className="secondary" disabled={!canPrint} onClick={() => {
            cancelPdfHandoff.current?.();
            const prepared = iframe.current?.srcdoc;
            const layout = physicalPreview ? prepared : prepareStandardPdfHandoff(prepared);
            cancelPdfHandoff.current = startLocalPdfHandoff(window, layout, outcome => {
              setNotice(outcome === "sent" ? "Baskı önizlemesi bu bilgisayardaki PDF servisine aktarıldı."
                : "Yerel PDF servisine aktarılamadı. Yazdır / PDF kaydet ile ana PDF’yi seçebilirsiniz.");
            });
          }}>Ekler için önizlemeyi aktar</button>}
        <a href="http://127.0.0.1:8766/" target="_blank" rel="noopener noreferrer" title="Ana PDF’yi dosyadan seçin; otomatik aktarım yapılmaz.">
          PDF ekleri ve test imzası
        </a>
      </>}
    </div>
    {thresholdParameters.length > 0 && <PrintRuntimeThresholds key={chosen.id} fields={thresholdParameters} values={previewThresholdInputs}
      record={printableRecord} invalid={invalidThreshold} disabled={!loaded || busy}
      onChange={thresholdInputs => setParameterValues({ thresholdInputs })} />}
    {!loaded && <p role="status">Firma tasarımları yükleniyor…</p>}
    {error && !copyOpen && <p className="alert inline-alert" role="alert">{error}{!templates && " Standart tasarımı kullanabilirsiniz."}</p>}
    {saveConflict && draft && <button type="button" className="secondary" disabled={busy} onClick={() => {
      if (layoutDesigner) { openCopy(); return; }
      patch({ id: "", revision: undefined, name: draft.name.trim().slice(0, 72) + " kopyası" });
      setSaveConflict(false); setError(""); setNotice("Taslağınız kopya olarak hazır. Kaydetmeden önce kopya adını değiştirebilirsiniz.");
    }}>Taslağı kopyaya dönüştür</button>}
    {copyName !== null && <dialog ref={copyDialog} className="nx-print-copy-dialog" aria-labelledby={editorFormId + "-copy-heading"}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); closeCopy(); }}>
      <form onSubmit={event => { event.preventDefault(); event.stopPropagation(); void saveDraft(copyName); }}>
        <h2 id={editorFormId + "-copy-heading"}>Farklı kaydet</h2>
        <p>{editable?.id ? "Mevcut şablon değişmeden yeni bir kopya oluşturulur." : "Yeni baskı şablonuna bir ad verin."}</p>
        <label>Şablon adı<input autoFocus value={copyName} maxLength={80} required disabled={busy}
          onChange={event => { setCopyName(event.currentTarget.value); setError(""); }} /></label>
        {error && <p className="alert inline-alert" role="alert">{error}</p>}
        <footer>
          <button type="button" className="secondary" disabled={busy} onClick={closeCopy}>Vazgeç</button>
          <button type="submit" className="primary" disabled={busy || !copyName.trim()}>Kaydet</button>
        </footer>
      </form>
    </dialog>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {!approvedData.ready && <p className="alert inline-alert" role={approvedData.error ? "alert" : "status"}>{approvedData.error ?? "Onaylı veri kaynakları yükleniyor; baskı bekletiliyor."}</p>}
    {!layoutDesigner && templateAppendix && !availableAppendix && <p className="notice" role="status">Şablon ekinin kaynağı veya seçilen bantları bulunamadı. Ek basılmaz.</p>}
    <div className={`nx-commerce-print-body${layoutDesigner ? " is-layout-design" : ""}`}>
      {layoutDesigner && editable ? <>
        <PrintStudio template={editable} sourceToken={admin ? token : undefined} appendixSources={sources} record={{ ...printableRecord, company: printableCompanyTitle(printableRecord, editable) }} disabled={busy}
          onChange={changeSalesOrderDesign} onTemplateChange={patch} onTextEditEnd={endTextEdit}
          fullscreen={designSession ? { active: fullscreen.mode !== null, toggle: fullscreen.toggle } : undefined}
          canUndo={past.length > 0} onUndo={() => dispatch({ type: "undo" })}
          canRedo={future.length > 0} onRedo={() => dispatch({ type: "redo" })} properties={editor} actions={designActions}>
          {physicalPreview || ((editable.salesOrderDesign?.rowsLayout?.freeBand || editable.salesOrderDesign?.pageNumbering || editable.salesOrderDesign?.repeatDocumentNumber || editable.salesOrderDesign?.continuationHeader || editable.salesOrderDesign?.runningFooter || editable.salesOrderDesign?.pageBreaks?.length || editable.salesOrderDesign?.rowGrouping)
            ? <FreeBandPaginatedPreview key={frameKey} html={html} paper={editable.salesOrderDesign.paper ?? defaultPrintPaper}
                numbering={editable.salesOrderDesign.pageNumbering}
                runningFooter={runningFooterLayout(editable.salesOrderDesign.runningFooter, editable.salesOrderDesign.paper, editable.salesOrderDesign.pageNumbering)?.label}
                runningHeader={continuationHeaderLabel(editable.salesOrderDesign.continuationHeader, editable.salesOrderDesign.repeatDocumentNumber ? printableRecord.code : "", editable.salesOrderDesign.paper)} />
            : preview)}
        </PrintStudio>
      </> : <>{editor}{preview}</>}
    </div>
  </>;
  return designSession
    ? <section ref={fullscreen.root} className="nx-commerce-print nx-commerce-print-design-page" data-fullscreen={fullscreen.mode ?? undefined}
      role={fullscreen.mode === "app" ? "dialog" : undefined} aria-modal={fullscreen.mode === "app" ? true : undefined}
      tabIndex={fullscreen.mode === "app" ? -1 : undefined} onKeyDownCapture={event => { if (!copyOpen && !saveShortcut(event)) fullscreen.onKeyDown(event); }} aria-labelledby={`${editorFormId}-heading`}>{body}
      {fullscreen.notice && <p role="status" className="nx-print-fullscreen-status">{fullscreen.notice}</p>}
    </section>
    : <dialog ref={dialog} className={`nx-commerce-print${layoutDesigner ? " nx-commerce-print-design-dialog" : ""}`} aria-label={printLabels[record.kind] + " yazdırma önizlemesi"} onKeyDownCapture={saveShortcut} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>{body}</dialog>;
}
