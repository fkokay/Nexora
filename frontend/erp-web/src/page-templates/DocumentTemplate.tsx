import { api } from "../erpApi";
import AdvancedDataGrid from "../AdvancedDataGrid";
import SearchableRecordPicker from "../SearchableRecordPicker";
import type { ReceiptOption } from "../supplier-invoice-draft/types";
import { documentLineWidth } from "../document-detail/documentLineWidths";
import { CommerceDetailGridContext } from "../document-detail/CommerceDetailGridContext";
import { DocumentLinesHeader } from "../document-page/DocumentLinesHeader";
import { DetailTabs } from "../document-detail/DocumentDetailLayout";
import { DETAIL_DOCUMENT_LABELS, DocumentRelatedPanel, type DetailDocumentCode } from "./DocumentRelatedPanel";
import { WorkspacePageLoading } from "../shell/WorkspacePageLoading";
import { createElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { DateInput } from "../custom-page/DateInput";
import { ExternalLink } from "lucide-react";
import { CanvasAnchorContext } from "../designer-canvas/anchorContext";
import { ViewActiveContext } from "../commands/CommandProvider";
import { useCommerceDocumentWidgetsHidden, useReadOnlyWorkspaceDocument } from "../shell/workspaceWidgets";
import { ANCHOR_ATTRIBUTE } from "../designer-canvas/canvasProtocol";
import { confirmDialog, promptDialog } from "../confirmDialog";
import { EditableGrid, type GridPicker } from "../custom-page/EditableGrid";
import { LookupInput, type LookupOption } from "../custom-page/LookupInput";
import { emptyGridState, gridReducer, type GridAction, type GridColumn, type GridDraft, type GridState } from "../custom-page/gridState";
import { DocumentRecordPicker } from "./DocumentRecordPicker";
import { DocumentStockUnitPicker } from "./DocumentStockUnitPicker";
import { PageShell, type ShellAction } from "./PageShell";
import { CommercePrintButton } from "../commerce-print/CommercePrintButton";
import { ManufacturingSalesOrderAction } from "../manufacturing/ManufacturingSalesOrderAction";
import type { PrintKind } from "../commerce-print/commercePrint";

const printKindByModel: Partial<Record<string, PrintKind>> = {
  "satis.siparis": "sales-order", "satis.irsaliye": "sales-delivery", "satis.fatura": "sales-invoice",
  "satinalma.siparis": "purchase-order", "satinalma.fatura": "purchase-invoice",
};
import { approveSalesOrder, decideSalesOrder, warningsText } from "../sales/orderApproval";
import {
  bindingOf, DOCUMENT_BINDINGS, fillLine, loadCustomFieldDefinitions, loadDocument, loadDocumentModel, loadSampleDocument, lookupLabel, purchaseInvoiceAmounts, runCreation, runTransition,
  SALES_INVOICE_CUSTOMERS_OPERATION, saveDocument, searchOptions, type BelgeDocument, type CustomFieldDefinition, type DocumentBinding, type DocumentModel, type OrderPreview,
  type PreviewLineRequest,
} from "./documentApi";
import { loadQuotePrefill } from "./quoteFromRequest";
import { CounterPurchaseActions } from "./CounterPurchaseActions";
import { counterPurchaseMessage } from "./counterPurchaseDraft";
import { useCounterPurchasePrefill } from "./useCounterPurchasePrefill";
import "./counter-purchase-draft.css";
import { fieldEditable, isEditable, visibleColumns, type BelgeComponent, type BelgeLayout } from "./documentTemplateModel";
import { useDocumentCalculation } from "./useDocumentCalculation";
import { estimateOrderBeforeCustomer } from "./orderDraftEstimate";
import { INVOICE_RECOVERY_ACTION, INVOICE_RECOVERY_HELP, useStandaloneInvoicePosting } from "./standaloneInvoiceRetry";
import { useSalesOrderCustomerCode } from "./useSalesOrderCustomerCode";
import "./page-templates.css";

export const PREVIEW_WRITE_BLOCKED = "Önizlemede belge kaydedilmez ve durumu değişmez.";

type Header = {
  code: string; customerId: string; customerLabel: string; customerCode?: string; customerName?: string; prospectCustomerName: string;
  salespersonEmployeeId: string; salespersonLabel: string; currencyCode: string;
  /** Tarih ve metin başlık alanları (modelin alan koduyla; bağın `dateFields` ve `textFields` kodları). */
  values: Record<string, string>; customFields: Record<string, string>;
};

const money = (value: number | undefined, currency: string) =>
  value === undefined ? "—" : `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency === "TRY" ? "₺" : currency}`;
const currencyCodeOf = (value: string | boolean | undefined) => {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(code) ? code : "";
};
const rateFigure = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 12 });
const num = (value: string | boolean | undefined) => {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : NaN;
};

function headerOf(binding: DocumentBinding, document: BelgeDocument | null): Header {
  const doc = document?.doc;
  return {
    code: doc?.code ?? "", customerId: doc?.customerId ?? "", customerLabel: doc?.customerName ?? "", customerName: doc?.customerName ?? "", prospectCustomerName: doc?.prospectCustomerName ?? "",
    salespersonEmployeeId: doc?.salespersonEmployeeId ?? "", salespersonLabel: "", currencyCode: doc?.currencyCode ?? "",
    values: doc?.values ?? binding.newValues(),
    customFields: Object.fromEntries((doc?.customFields ?? []).map((f) => [f.code, f.value ?? ""])),
  };
}

function isSalesOrderNoteField(definition: CustomFieldDefinition): boolean {
  if (definition.dataType !== "Text") return false;
  const normalized = (value: string) => value.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[^a-z]/g, "");
  return [definition.code, definition.label].some(value => ["note", "notes", "siparisnotu", "siparisnotlari", "siparisnot"].includes(normalized(value)));
}

function rowsOf(document: BelgeDocument | null): GridState {
  const state = emptyGridState();
  const currency = document?.doc.currencyCode ?? "";
  const rows: GridDraft[] = (document?.doc.lines ?? []).map((line) => ({
    key: `satir-${line.lineNumber}`,
    cells: {
      standalonePurchaseReceiptLineId: line.standalonePurchaseReceiptLineId ?? "",
      stockItemId: line.stockItemId, stockCode: line.stockCode ?? "", stockName: line.stockName ?? "", quantity: String(line.quantity ?? ""), unitCode: line.enteredUnitCode ?? line.unitCode,
      unitPrice: String(line.enteredUnitPrice ?? line.unitPrice ?? ""), currencyCode: line.enteredCurrencyCode ?? currency,
      discountPercent: String(line.discountPercent ?? ""), vatPercent: String(line.vatPercent ?? ""), isVatIncluded: !!line.isVatIncluded,
      description: line.description ?? "", expenseAccountId: line.expenseAccountId ?? "", vatRate: String(line.vatRate ?? line.vatPercent ?? 0),
      isFreeOfCharge: !!line.isFreeOfCharge, trackingCode: line.trackingCode ?? "", expiryDate: line.expiryDate ?? "", storageLocationId: line.storageLocationId ?? "",
      ...(line.deliveredQuantity !== undefined ? { deliveredQuantity: `${line.deliveredQuantity} / ${line.quantity}` } : {}),
      // Dövizli satırın kayıtlı kuru (hücre olarak çizilmez); stok ya da döviz değişince silinir.
      ...((line.enteredCurrencyCode ?? currency) !== currency && line.exchangeRate ? { exchangeRate: String(line.exchangeRate) } : {}),
      // Satış talebi bağı (hücre olarak çizilmez): teklif kaydı satır bağını korur.
      ...(line.salesRequestLineNumber ? { salesRequestLineNumber: String(line.salesRequestLineNumber) } : {}),
      // İrsaliye satırı: bedelsiz işareti, izleme ve raf bilgisi Belge'de görünmez; kayıt PUT'u bunları silmesin diye geri gönderilir.
      ...(line.isFreeOfCharge ? { isFreeOfCharge: true } : {}),
      ...(line.trackingCode ? { trackingCode: line.trackingCode } : {}),
      ...(line.expiryDate ? { expiryDate: line.expiryDate } : {}),
      ...(line.storageLocationId ? { storageLocationId: line.storageLocationId } : {}),
    },
    labels: { stockItemId: [line.stockCode, line.stockName].filter(Boolean).join(" · "), description: line.description ?? "" },
  }));
  return { ...state, rows, nextKey: rows.length + 1 };
}

const hasValidUnitPrice = (draft: GridDraft) => Boolean(String(draft.cells.unitPrice ?? "").trim()) && num(draft.cells.unitPrice) >= 0;

/** Satırın sunucuya gidecek hâli; stok ya da miktar eksikse null (hesaba ve kayda girmez). */
function lineRequest(draft: GridDraft, binding: DocumentBinding): PreviewLineRequest | null {
  const quantity = num(draft.cells.quantity), price = num(draft.cells.unitPrice);
  if (binding.invoiceDraft) {
    const receiptLineId = String(draft.cells.standalonePurchaseReceiptLineId ?? "");
    const expenseAccountId = String(draft.cells.expenseAccountId ?? "");
    if (!String(draft.cells.description ?? "").trim() || Boolean(receiptLineId) === Boolean(expenseAccountId)
      || !(quantity > 0) || !String(draft.cells.unitPrice ?? "").trim() || !(price >= 0)) return null;
    const vatRate = num(draft.cells.vatRate);
    return { rowKey: draft.key, description: String(draft.cells.description), expenseAccountId: expenseAccountId || undefined, standalonePurchaseReceiptLineId: receiptLineId || undefined,
      quantity, unitPrice: price, discountPercent: 0, vatPercent: Number.isFinite(vatRate) ? vatRate : 0,
      unitCode: String(draft.cells.unitCode ?? "") || undefined };
  }
  const unpriced = binding.unpricedLines === true;
  const free = draft.cells.isFreeOfCharge === true;
  // Delivery lines may omit price; free or unpriced lines send empty price fields.
  const hasPrice = hasValidUnitPrice(draft);
  const noPrice = unpriced && (free || !hasPrice);
  if (!draft.cells.stockItemId || !(quantity > 0) || (!noPrice && (!(price >= 0) || (binding.kind !== "inventory-transfer" && !hasPrice)))) return null;
  const discount = num(draft.cells.discountPercent), vat = num(draft.cells.vatPercent);
  return {
    rowKey: draft.key, stockItemId: String(draft.cells.stockItemId), quantity, unitPrice: noPrice ? (null as unknown as number) : price,
    discountPercent: noPrice ? (null as unknown as number) : Number.isFinite(discount) ? discount : 0,
    vatPercent: noPrice ? (null as unknown as number) : Number.isFinite(vat) ? vat : 20,
    ...(unpriced ? { isFreeOfCharge: free,
      ...(draft.cells.trackingCode ? { trackingCode: String(draft.cells.trackingCode) } : {}),
      ...(draft.cells.expiryDate ? { expiryDate: String(draft.cells.expiryDate) } : {}),
      ...(draft.cells.storageLocationId ? { storageLocationId: String(draft.cells.storageLocationId) } : {}) } : {}),
    unitCode: draft.cells.unitCode ? String(draft.cells.unitCode) : undefined,
    currencyCode: draft.cells.currencyCode ? String(draft.cells.currencyCode) : undefined,
    isVatIncluded: draft.cells.isVatIncluded === true,
    ...(num(draft.cells.exchangeRate) > 0 ? { exchangeRateToQuoteCurrency: num(draft.cells.exchangeRate) } : {}),
    ...(num(draft.cells.salesRequestLineNumber) > 0 ? { salesRequestLineNumber: num(draft.cells.salesRequestLineNumber) } : {}),
    ...(draft.cells.fromStorageLocationId ? { fromStorageLocationId: String(draft.cells.fromStorageLocationId) } : {}),
    ...(draft.cells.toStorageLocationId ? { toStorageLocationId: String(draft.cells.toStorageLocationId) } : {}),
  };
}

function gridColumn(code: string, label: string, type: string, calculated: boolean, required: boolean): GridColumn {
  const rules = { required, unique: false, upperCase: false, readOnly: calculated, ...(type === "number" ? { min: 0 } : {}) };
  if (calculated) return { code, label, inputType: "calc", rules: { ...rules, required: false }, calc: { query: "hesap", field: code } };
  if (type === "lookup") return { code, label, inputType: "lookup", rules, lookup: { query: "secim", valueColumn: "id", labelColumn: "name", descriptionColumn: "" } };
  return { code, label, inputType: type === "checkbox" ? "checkbox" : type === "number" ? "number" : "text", rules };
}

type Picker = { options: LookupOption[]; loading: boolean; error?: string };

/** Studio tuvalinde parçanın önüne seçim işaretçisi (`<template data-cp-anchor>`); normal sayfada hiçbir şey çizmez. */
function Mark({ id }: { id: string | null }) {
  const canvas = useContext(CanvasAnchorContext);
  return canvas && id ? createElement("template", { [ANCHOR_ATTRIBUTE]: id }) : null;
}

/**
 * Belge kalıbı (belge kuralları PR 2, taslak 08): başlık, durum çizgisi, geçiş düğmeleri, başlık alanları, satırlar, toplamlar,
 * KDV dökümü ve işlem günlüğü. Veri sayfa sorgularından değil, belge modelinin uçlarından gelir; tasarımcı ayarı yoktur.
 * `previewState` verilirse (Studio tuvali) modelden örnek belge çizilir. `isPreview`: kayıt ve geçişler gönderilmez.
 */
export function DocumentTemplate<C extends BelgeComponent>({ document: documentCode, layout, token, orderId, isPreview, previewState, title, readOnly = false,
  salesRequestId, createSupplierId, createCustomerId, counterPurchaseSourceId, counterPurchaseTab, onSaved, onOpenDocument, renderExtra, onRecordTitle }: {
  document: string; layout: BelgeLayout<C>; token?: string; orderId: string | null; isPreview: boolean; previewState?: string | null;
  title: string; readOnly?: boolean; onSaved?: (id: string) => void;
  /** Yeni satış teklifinin doldurulacağı satış talebi (`salesRequestId` sayfa parametresi). */
  salesRequestId?: string | null;
  /** Supplier from Cari Hesaplar; only for a new purchase order or invoice. */
  createSupplierId?: string | null;
  counterPurchaseSourceId?: string;
  counterPurchaseTab?: string;
  createCustomerId?: string | null;
  /** Belgeden belge yeni belgeyi açar: belgeyi gösteren sayfanın anahtarı ve yeni belgenin kimliği. */
  onOpenDocument?: (pageKey: string, id: string) => void; renderExtra?: (components: C[]) => ReactNode;
  /** Kayıtlı belgenin adı (belge kodu): çalışma sekmesi ve sayfa yolu "Yeni …" sayfa adı yerine bunu gösterir. */
  onRecordTitle?: (title: string | null) => void;
}) {
  const fieldIdPrefix = useId();
  const [detailSelection, setDetailSelection] = useState<{ id: string | null; tab: "information" | "related" | "activity" }>({ id: null, tab: "information" });
  const detailTab = detailSelection.id === orderId ? detailSelection.tab : "information";
  const [model, setModel] = useState<DocumentModel | null>(null);
  const known = bindingOf(documentCode);
  // Bilinmeyen model yükleme hatasıyla biter; sipariş bağı yalnız kancaların boş kalmaması için tutulur.
  const binding = known ?? DOCUMENT_BINDINGS["satis.siparis"];
  const maxLines = binding.maxLines;
  const gridOptions = useMemo(() => ({ mode: "list" as const, maxRows: maxLines }), [maxLines]);
  const [doc, setDoc] = useState<BelgeDocument | null>(null);
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const savedCode = doc?.doc.code || null;
  const recordTitleRef = useRef(onRecordTitle);
  recordTitleRef.current = onRecordTitle;
  useEffect(() => { recordTitleRef.current?.(savedCode); }, [savedCode]);
  useEffect(() => () => recordTitleRef.current?.(null), []);
  // Özel alan tanımları okunamadıysa kayıt engellenir: sunucu gönderilmeyen değerleri siler.
  const [definitionsFailed, setDefinitionsFailed] = useState(false);
  // Satır anahtarı → son istenen stok: geç gelen doldurma yanıtı yeni seçimin üstüne yazmaz.
  const fillFor = useRef<Record<string, string>>({});
  const unitChangedFor = useRef<Record<string, string>>({});
  const transferRequestId = useRef(crypto.randomUUID());
  const standaloneInvoice = documentCode === "satis.fatura" && !orderId && !isPreview;
  const invoicePosting = useStandaloneInvoicePosting(standaloneInvoice ? token : undefined);
  const pendingInvoice = standaloneInvoice ? invoicePosting.pending : null;
  const invoiceLocked = Boolean(pendingInvoice) || (standaloneInvoice && (invoicePosting.saved || invoicePosting.busy));
  // Kaydedilmiş belge açılınca tutarlar kayıttan gelir; kullanıcı bir şey değiştirince sunucu yeniden hesaplar.
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [header, setHeader] = useState<Header>(() => headerOf(binding, null));
  const salesOrder = documentCode === "satis.siparis";
  const customerCode = useSalesOrderCustomerCode(salesOrder && !isPreview ? token : undefined, header.customerId, header.customerCode);
  const [grid, setGrid] = useState<GridState>(() => emptyGridState());
  const [available, setAvailable] = useState<Record<string, string>>({});
  const [pickers, setPickers] = useState<Record<string, Picker>>({});
  const [receiptPick, setReceiptPick] = useState<{ url: string; items?: ReceiptOption[]; error?: string } | null>(null);
  const receiptQuery = binding.invoiceDraft && !isPreview && !previewState && header.customerId && header.values.invoiceDate
    && (!doc || doc.doc.status === "Draft")
    ? "/api/purchasing/standalone-invoices/receipts?" + new URLSearchParams({
      supplierId: header.customerId, invoiceDate: header.values.invoiceDate, ...(orderId ? { draftId: orderId } : {}),
    }) : "";
  const receiptOptions = receiptPick?.url === receiptQuery ? receiptPick : null;
  useEffect(() => {
    if (!receiptQuery) return;
    let active = true;
    void api<ReceiptOption[]>(receiptQuery, token).then((items) => {
      if (active) setReceiptPick({ url: receiptQuery, items });
    }, () => {
      if (active) setReceiptPick({ url: receiptQuery, error: "Mal kabul satırları yüklenemedi. Yenileyip tekrar deneyin." });
    });
    return () => { active = false; };
  }, [receiptQuery, token]);
  const projectSearch = useRef<symbol | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  // Tek yazmayla kesilen belgede (fatura) isteğin tekrar deneme anahtarı: içerik değişince yenilenir, yoksa sunucu "farklı içerik" diye reddeder.
  const requestId = useRef(crypto.randomUUID());
  const sample = previewState != null;

  useEffect(() => {
    let alive = true;
    projectSearch.current = null;
    if (!known) { setLoadError(`Bilinmeyen belge modeli: ${documentCode}`); setLoading(false); return () => { alive = false; }; }
    setLoading(true); setLoadError("");
    const sampleState = binding.kind === "inventory-transfer" ? previewState === "Voided" ? "Voided" : "Posted" : previewState!;
    const documentLoad = sample ? loadSampleDocument(binding, sampleState, token)
      : orderId ? loadDocument(binding, orderId, token) : Promise.resolve(null);
    let failedDefinitions = false;
    const definitionsLoad = sample || binding.kind === "inventory-transfer" ? Promise.resolve([] as CustomFieldDefinition[])
      : loadCustomFieldDefinitions(binding, token).catch(() => { failedDefinitions = true; return [] as CustomFieldDefinition[]; });
    const prefillLoad = !sample && !orderId && salesRequestId && documentCode === "satis.teklif"
      ? loadQuotePrefill(salesRequestId, token) : Promise.resolve(null);
    Promise.all([loadDocumentModel(documentCode, token), documentLoad, definitionsLoad, prefillLoad])
      .then(([loadedModel, loadedDoc, loadedDefinitions, prefill]) => {
        if (!alive) return;
        setDefinitionsFailed(failedDefinitions); setDirty(false); fillFor.current = {}; unitChangedFor.current = {};
        setModel(loadedModel); setDoc(loadedDoc); setDefinitions(loadedDefinitions.filter((d) => d.isActive !== false));
        setHeader(headerOf(binding, loadedDoc)); setGrid(rowsOf(loadedDoc)); setAvailable({});
        if (prefill) {
          // Doldurulan belge kaydedilmemiştir: sunucu hesabı çalışsın diye değişmiş sayılır.
          const empty = headerOf(binding, null);
          setHeader({ ...empty, ...prefill.header, values: { ...empty.values, ...prefill.header.values } });
          setGrid(prefill.grid); setAvailable(prefill.available); setDirty(true);
          setMessage({ tone: "info", text: prefill.message });
        }
      })
      .catch((failure: unknown) => {
        if (!alive) return;
        const status = (failure as { status?: number }).status;
        setLoadError(status === 404 ? "Belge bulunamadı." : failure instanceof Error ? failure.message : "Belge yüklenemedi.");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [binding, documentCode, known, orderId, salesRequestId, previewState, sample, token, reload]);

  // Gizli sekmede bekleyen belge başka ekrandan değişmiş olabilir (kampanya uygulama): geri dönünce kayıtlı belge yeniden okunur.
  // Kaydedilmemiş değişiklik varsa dokunulmaz.
  const active = useContext(ViewActiveContext);
  const wasActive = useRef(active);
  useEffect(() => {
    const returned = active && !wasActive.current;
    wasActive.current = active;
    if (returned && orderId && !sample && !dirty && !busy) setReload((n) => n + 1);
  }, [active, orderId, sample, dirty, busy]);

  const purchaseShortcut = documentCode === "satinalma.siparis" || documentCode === "satinalma.fatura";
  const saleShortcut = documentCode === "satis.siparis" || documentCode === "satis.fatura";
  const supplierShortcut = !isPreview && !sample && !orderId && !doc
    ? (purchaseShortcut ? createSupplierId : saleShortcut ? createCustomerId : null) : null;
  const [handledSupplier, setHandledSupplier] = useState<string | null>(null);
  const supplierPending = !!supplierShortcut && supplierShortcut !== handledSupplier && !dirty;
  useEffect(() => {
    if (!supplierShortcut || handledSupplier === supplierShortcut || loading || loadError) return;
    if (dirty) {
      setHandledSupplier(supplierShortcut);
      setMessage({ tone: "info", text: purchaseShortcut ? "Açık taslak korunuyor. Başka bir tedarikçiyle başlamak için önce bu taslağı kapatın." : "Açık taslak korunuyor. Başka bir müşteriyle başlamak için önce bu taslağı kapatın." });
      return;
    }
    const ctrl = new AbortController();
    const notAvailable = () => {
      if (ctrl.signal.aborted) return;
      setHandledSupplier(supplierShortcut);
      setMessage({ tone: "info", text: purchaseShortcut ? "Tedarikçi otomatik seçilemedi. Belgeden aktif bir tedarikçi seçin." : "Müşteri otomatik seçilemedi. Belgeden aktif bir müşteri seçin." });
    };
    void api<{ id?: string; code?: string; name?: string; type?: string; isActive?: boolean; currencyCode?: string }>(
      `/api/customers/${encodeURIComponent(supplierShortcut)}`, token, { signal: ctrl.signal },
    ).then((row) => {
      if (ctrl.signal.aborted) return;
      const currencyCode = currencyCodeOf(row?.currencyCode);
      const typeAllowed = purchaseShortcut ? row?.type === "Supplier" || row?.type === "Both"
        : row?.type === "Customer" || row?.type === "Both" || row?.type === "Dealer";
      if (row?.id !== supplierShortcut || row.isActive !== true || !typeAllowed || !row.name || !currencyCode) {
        notAvailable();
        return;
      }
      const supplier = { id: supplierShortcut, code: row.code, name: row.name };
      setHeader((current) => ({ ...current, customerId: supplier.id, customerLabel: lookupLabel(supplier), customerCode: supplier.code, customerName: supplier.name, currencyCode }));
      setHandledSupplier(supplierShortcut);
    }).catch(notAvailable);
    return () => ctrl.abort();
  }, [supplierShortcut, handledSupplier, loading, loadError, dirty, token, purchaseShortcut]);

  const counterTarget = documentCode === "satinalma.siparis" && !isPreview && !sample && !orderId && !doc;
  useCounterPurchasePrefill({ sourceId: counterPurchaseSourceId, token, page: counterPurchaseTab, allowed: counterTarget,
    ready: !loading && !loadError && !definitionsFailed, occupied: dirty || busy || !!createSupplierId || !!header.customerId || grid.rows.length > 0,
    maxLines, onNotice: (text, error) => setMessage({ tone: error ? "error" : "info", text }), onApply: (seed) => {
      const rows: GridDraft[] = seed.lines.map((line, i) => ({ key: "counter-purchase-" + (i + 1),
        cells: { stockItemId: line.stockItemId, stockCode: line.stockCode, stockName: line.stockName, unitCode: line.unitCode,
          quantity: String(line.quantity), unitPrice: "", vatPercent: String(line.purchaseVatPercent ?? "") }, labels: { stockItemId: [line.stockCode, line.stockName].filter(Boolean).join(" · ") } }));
      setGrid({ ...emptyGridState(), rows, nextKey: rows.length + 1 });
      setHeader(current => ({ ...current, values: { ...current.values, notes: seed.note } }));
      setDirty(true);
      setMessage({ tone: "info", text: counterPurchaseMessage(seed) });
    } });
  const status = doc?.doc.status ?? "Draft";
  const documentCanEdit = !readOnly && (binding.kind === "inventory-transfer" ? !doc : isEditable(status));
  const editable = documentCanEdit && !loading && !busy && !invoiceLocked && !supplierPending;
  const commerceDocument = documentCode.startsWith("satis.") || documentCode.startsWith("satinalma.");
  useCommerceDocumentWidgetsHidden(!isPreview && commerceDocument);
  useReadOnlyWorkspaceDocument(!commerceDocument && !sample && !loadError && doc?.doc.id === orderId && !documentCanEdit ? orderId : null);
  const dispatch = useCallback((action: GridAction) => setGrid((state) => gridReducer(state, action, gridOptions)), [gridOptions]);

  const unpricedLines = binding.unpricedLines === true;
  const lines = useMemo(() => grid.rows.map((row) => lineRequest(row, binding)), [grid.rows, binding, unpricedLines]);
  const headerValues = { code: header.code, customerId: header.customerId, salespersonEmployeeId: header.salespersonEmployeeId,
    currencyCode: header.currencyCode, values: header.values, prospectCustomerName: header.prospectCustomerName, requestId: requestId.current };
  const awaitingInvoiceCustomer = standaloneInvoice && !header.customerId;
  const newSalesOrder = documentCode === "satis.siparis" && !orderId && !sample && !isPreview;
  const awaitingOrderCustomer = newSalesOrder && !header.customerId;
  const linesToCalculate = lines.filter((line, index): line is PreviewLineRequest => !!line &&
    (!(awaitingInvoiceCustomer || awaitingOrderCustomer) || String(grid.rows[index].cells.unitPrice ?? "").trim() !== ""));
  const orderEstimate = awaitingOrderCustomer && dirty ? estimateOrderBeforeCustomer(linesToCalculate) : null;
  const calculationInput = linesToCalculate.length ? binding.previewBody(headerValues, linesToCalculate) : null;
  const calculation = useDocumentCalculation(binding, calculationInput, token, editable && dirty && !sample);
  // A draft invoice must not retain a provisional or a prior customer's total after any input changes.
  const preview: OrderPreview | null = dirty ? (awaitingOrderCustomer ? orderEstimate : standaloneInvoice || newSalesOrder ? calculation.currentResult : calculation.result) : null;
  // Değişiklik yoksa tutarlar kayıttan, değişiklik varsa yalnız sunucu hesabından gelir (hesap gelene kadar "—").
  const lineAmounts = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    if (dirty) {
      for (const line of preview?.lines ?? []) if (line.rowKey) map[line.rowKey] = line as unknown as Record<string, number>;
    } else {
      for (const line of doc?.doc.lines ?? []) map[`satir-${line.lineNumber}`] = line as unknown as Record<string, number>;
    }
    return map;
  }, [dirty, preview, doc]);

  const currency = preview?.currencyCode ?? doc?.amounts.currencyCode ?? (header.currencyCode || "TRY");
  const purchaseDraftLines = binding.invoiceDraft && dirty
    ? linesToCalculate.map((line) => ({ ...purchaseLineState(line), rate: line.vatPercent })) : [];
  const purchaseDraftTotals = (() => {
    if (!purchaseDraftLines.length || purchaseDraftLines.some((line) => line.manualChange)) return null;
    const vat = new Map<number, { rate: number; taxableAmount: number; amount: number }>();
    const sum = (key: "subtotal" | "discountAmount" | "taxAmount" | "total") =>
      purchaseDraftLines.reduce((n, line) => n + Math.round(line.amounts[key] * 100), 0) / 100;
    for (const { amounts, rate } of purchaseDraftLines) {
      const current = vat.get(rate) ?? { rate, taxableAmount: 0, amount: 0 };
      current.taxableAmount += amounts.subtotal - amounts.discountAmount;
      current.amount += amounts.taxAmount;
      vat.set(rate, current);
    }
    return { subtotal: sum("subtotal"), discountTotal: sum("discountAmount"), taxTotal: sum("taxAmount"),
      grandTotal: sum("total"), vat: [...vat.values()].sort((a, b) => a.rate - b.rate) };
  })();
  const totals = binding.invoiceDraft && dirty ? purchaseDraftTotals : preview
    ? { subtotal: preview.subtotal, discountTotal: preview.discountTotal, taxTotal: preview.taxTotal, grandTotal: preview.grandTotal,
      vat: preview.taxes.filter((t) => t.code === "VAT").sort((a, b) => a.rate - b.rate).map((t) => ({ rate: t.rate, taxableAmount: t.taxableAmount, amount: t.amount })) }
    : dirty ? null : doc?.amounts ?? null;

  const edit = (key: string, code: string, value: string | boolean, label?: string) => { setDirty(true); requestId.current = crypto.randomUUID(); dispatch({ type: "edit", key, code, value, label }); };

  const search = (id: string, operation: string, text: string) => {
    // The initial project list can arrive after a typed search; only the latest project response belongs to this picker.
    const ticket = operation === "proje.listele" ? Symbol() : null;
    if (ticket) projectSearch.current = ticket;
    const current = () => ticket === null || projectSearch.current === ticket;
    setPickers((p) => ({ ...p, [id]: { ...(p[id] ?? { options: [] }), loading: true, error: undefined } }));
    searchOptions(operation, text, token)
      .then((rows) => {
        if (current()) setPickers((p) => ({ ...p, [id]: { loading: false, options: rows.map((row) => ({
          value: row.id, label: lookupLabel(row), description: "", row: row as unknown as Record<string, unknown> })) } }));
      })
      .catch((failure: unknown) => {
        if (current()) setPickers((p) => ({ ...p, [id]: { options: [], loading: false, error: failure instanceof Error ? failure.message : "Arama yapılamadı." } }));
      });
  };

  const lineUsesStockUnits = documentCode === "satinalma.siparis" ||
    model?.lineColumns.some((column) => column.code === "unitCode" && column.optionsOperation === "stok.kart.birimleri");

  /** Stok seçilince modelin "dolanlar" listesi sunucudan doldurulur (birim, fiyat, KDV, iskonto, döviz, kullanılabilir). */
  const pickStock = (draft: GridDraft, value: string, label: string) => {
    edit(draft.key, "stockItemId", value, label);
    if (lineUsesStockUnits && value !== draft.cells.stockItemId) {
      delete unitChangedFor.current[draft.key];
      dispatch({ type: "edit", key: draft.key, code: "unitCode", value: "" });
      dispatch({ type: "edit", key: draft.key, code: "unitPrice", value: "" });
    }
    // Talep satırı bağı yalnız aynı stokta geçerlidir.
    if (draft.cells.salesRequestLineNumber && value !== draft.cells.stockItemId) dispatch({ type: "edit", key: draft.key, code: "salesRequestLineNumber", value: "" });
    dispatch({ type: "edit", key: draft.key, code: "exchangeRate", value: "" });
    if (standaloneInvoice && value !== draft.cells.stockItemId)
      dispatch({ type: "edit", key: draft.key, code: "currencyCode", value: "" });
    fillFor.current[draft.key] = value;
    if (!value || !model) return;
    const fills = model.fills.stockItemId ?? [];
    fillLine(documentCode, "stockItemId", value, token).then(({ values }) => {
      if (fillFor.current[draft.key] !== value) return;
      for (const code of fills) {
        if (!(code in values) || values[code] == null) continue;
        // List prices are per base unit. Do not apply one to an explicitly chosen alternate unit.
        if ((code === "unitCode" || code === "unitPrice") && unitChangedFor.current[draft.key] === value) continue;
        if (code === "availableQuantity") setAvailable((a) => ({ ...a, [draft.key]: String(values[code]) }));
        else dispatch({ type: "edit", key: draft.key, code, value: String(values[code]) });
      }
      if (!draft.cells.quantity) dispatch({ type: "edit", key: draft.key, code: "quantity", value: "1" });
    }).catch((failure: unknown) => {
      if (fillFor.current[draft.key] === value) setMessage({ tone: "error", text: failure instanceof Error ? failure.message : "Stok bilgisi alınamadı." });
    });
  };

  const columns = model ? visibleColumns(model, layout.columns, status) : [];
  const stockIdentityColumns = [
    { code: "stockCode", label: "Stok Kodu" },
    { code: "stockName", label: "Stok Adı" },
  ] as const;
  const gridColumns: GridColumn[] = [
    ...(binding.invoiceDraft && (!doc || doc.doc.status === "Draft") ? [
      gridColumn("standalonePurchaseReceiptLineId", "Stok Seçimi", "lookup", false, false),
    ] : []),
    ...(binding.invoiceDraft ? stockIdentityColumns.map(({ code, label }): GridColumn => ({
      ...gridColumn(code, label, "text", false, false),
      rules: { required: false, unique: false, upperCase: false, readOnly: true },
    })) : []),
    ...columns.map((c) => gridColumn(c.code, layout.columnLabels[c.code] ?? c.label,
      c.code === "unitCode" && lineUsesStockUnits ? "lookup" : c.type, c.calculated, c.required)),
  ];
  const quoteUnitLayout = documentCode === "satis.teklif";
  const lineWidths = gridColumns.map(({ code, inputType }) => quoteUnitLayout && code === "unitCode"
    ? 156 : documentLineWidth(code, inputType));
  const pickerFor = (column: GridColumn, draft: GridDraft): GridPicker => {
    const operation = model?.lineColumns.find((c) => c.code === column.code)?.optionsOperation ?? "";
    const id = `${draft.key}:${column.code}`;
    const picker = pickers[id] ?? { options: [], loading: false };
    const value = String(draft.cells[column.code] ?? "");
    return {
      ...picker, selected: value ? { value, label: draft.labels?.[column.code] ?? value } : null,
      onSearch: (text) => operation && search(id, operation, text),
      onOpen: () => operation && search(id, operation, ""),
      onChange: (next, _row, label) => {
        if (column.code === "stockItemId") { pickStock(draft, next, label); return; }
        edit(draft.key, column.code, next, label);
        if (column.code === "currencyCode") dispatch({ type: "edit", key: draft.key, code: "exchangeRate", value: "" });
      },
    };
  };
  const explainSalesCurrency = documentCode === "satis.siparis" || documentCode === "satis.teklif";
  const currentPreview = calculation.currentResult;
  const documentCurrency = currencyCodeOf(currentPreview?.currencyCode) || orderEstimate?.currencyCode || currencyCodeOf(header.currencyCode);
  const previewRates = new Map(currentPreview?.lines.map((line) => [line.rowKey, line]));
  const priceHint = (column: GridColumn, draft: GridDraft) => {
    if (column.code !== "unitPrice") return;
    const line = previewRates.get(draft.key);
    const entered = typeof draft.cells.currencyCode === "string" ? draft.cells.currencyCode.trim() : "";
    const source = currencyCodeOf(line?.enteredCurrencyCode) || (entered ? currencyCodeOf(entered) : documentCurrency);
    if (!source) return { text: "Satır para birimi henüz belirlenmedi" };
    if (!documentCurrency || source === documentCurrency) return { text: source, unit: source };
    const rate = line?.exchangeRate ?? (!dirty ? num(draft.cells.exchangeRate) : NaN);
    const text = Number.isFinite(rate) && rate > 0
      ? `1 ${source} ≈ ${rateFigure.format(rate)} ${documentCurrency}`
      : `${source} → ${documentCurrency}`;
    return { text, unit: `${source}→${documentCurrency}` };
  };
  function purchaseLineState(line: PreviewLineRequest) {
    const old = doc?.doc.lines.find((item) => `satir-${item.lineNumber}` === line.rowKey);
    if (!old) return { amounts: purchaseInvoiceAmounts(line.quantity, line.unitPrice, line.vatPercent), manualChange: false };
    const prior = { subtotal: old.lineSubtotal, discountAmount: old.discountAmount, taxAmount: old.taxAmount, total: old.lineTotal };
    const oldVat = old.vatRate ?? old.vatPercent ?? 0;
    if (old.quantity === line.quantity && old.unitPrice === line.unitPrice && oldVat === line.vatPercent)
      return { amounts: prior, manualChange: false };
    const calculated = purchaseInvoiceAmounts(old.quantity, old.unitPrice, oldVat);
    return { amounts: purchaseInvoiceAmounts(line.quantity, line.unitPrice, line.vatPercent),
      manualChange: Object.entries(prior).some(([k, v]) => Math.abs(v - calculated[k as keyof typeof prior]) > 0.001) };
  }
  const calcText = (column: GridColumn, draft: GridDraft) => {
    if (binding.invoiceDraft && dirty && column.code === "total") {
      const line = lineRequest(draft, binding);
      return line ? money(purchaseLineState(line).amounts.total, currency) : "-";
    }
    if (column.code === "availableQuantity") return available[draft.key] ?? "—";
    if (column.code === "deliveredQuantity") return String(draft.cells.deliveredQuantity ?? "—");
    const value = lineAmounts[draft.key]?.[column.code];
    return typeof value === "number" ? money(value, currency) : "—";
  };

  const postInvoice = async (body: Record<string, unknown> | null) => {
    setMessage(null);
    const id = await invoicePosting.submit((attempt, acceptsToken) => saveDocument(binding, null, attempt, token, acceptsToken), body, header.customerLabel);
    if (!id) return;
    setDirty(false);
    setMessage({ tone: "info", text: binding.savedMessage ?? "Fatura kesildi." });
    onSaved?.(id);
  };

  const save = async () => {
    if (readOnly) return;
    if (isPreview) { setMessage({ tone: "info", text: PREVIEW_WRITE_BLOCKED }); return; }
    if (supplierPending) return;
    const sent = lines.filter((x): x is PreviewLineRequest => !!x);
    if (binding.kind !== "inventory-transfer" && !header.customerId && !header.prospectCustomerName) { setMessage({ tone: "error", text: binding.code.startsWith("satinalma.") ? "Tedarikçi seçin." : "Müşteri seçin." }); return; }
    if (!binding.invoiceDraft && !binding.unpricedLines && binding.kind !== "inventory-transfer" &&
      grid.rows.some((row) => row.cells.stockItemId && !hasValidUnitPrice(row))) {
      setMessage({ tone: "error", text: "Stok seçilen her satır için seçili birime ait birim fiyatı girin." }); return;
    }
    if (binding.invoiceDraft && sent.length !== grid.rows.length) { setMessage({ tone: "error", text: "Her satıra açıklama, miktar ve fiyat girin; mal kabul satırı veya gider hesabı seçin." }); return; }
    if (binding.invoiceDraft) {
      const linked = sent.filter((line) => line.standalonePurchaseReceiptLineId);
      if (linked.length && (!receiptOptions?.items || linked.some((line) => {
        const source = receiptOptions.items?.find((item) => item.lineId === line.standalonePurchaseReceiptLineId);
        return !source || line.quantity > source.quantity || line.unitCode !== source.unitCode;
      }) || new Set(linked.map((line) => line.standalonePurchaseReceiptLineId)).size !== linked.length)) {
        setMessage({ tone: "error", text: "Mal kabul satırlarını, kalan miktarı ve birimi kontrol edin. Aynı satır iki kez seçilemez." }); return;
      }
    }
    if (binding.kind === "inventory-transfer" && (!header.values.fromWarehouseId || !header.values.toWarehouseId || header.values.fromWarehouseId === header.values.toWarehouseId)) {
      setMessage({ tone: "error", text: "Farklı bir kaynak ve hedef depo seçin." }); return;
    }
    for (const required of model?.fields.filter((f) => f.required && f.type === "lookup" && f.code !== "customerId" && f.code !== "supplierId") ?? []) {
      if (!header.values[required.code]) { setMessage({ tone: "error", text: `${layout.fieldLabels[required.code] ?? required.label} seçin.` }); return; }
    }
    if (sent.length === 0) { setMessage({ tone: "error", text: `${binding.noun[0].toLocaleUpperCase("tr-TR")}${binding.noun.slice(1)} 1–${binding.maxLines} stok satırı içermelidir.` }); return; }
    if (definitionsFailed) { setMessage({ tone: "error", text: "Özel alanlar okunamadı; değerleri silinmesin diye kaydedilmedi. Sayfayı yenileyip yeniden deneyin." }); return; }
    const invoiceStates = binding.invoiceDraft ? sent.map(purchaseLineState) : [];
    if (invoiceStates.some((state) => state.manualChange)) {
      setMessage({ tone: "error", text: "Belgede elle girilmiş tutar veya iskonto var. Tutarı değiştirmek için Satınalma Faturası Taslakları ekranını kullanın." });
      return;
    }
    const body = binding.writeBody({ ...headerValues, requestId: binding.invoiceDraft ? requestId.current : transferRequestId.current, currencyCode: header.currencyCode || currency },
      sent.map(({ rowKey: _rowKey, ...line }, index) => invoiceStates[index] ? { ...line, purchaseAmounts: invoiceStates[index].amounts } : line),
      // Tanımı pasif olsa da kayıtlı değer korunur: sunucu gönderilmeyen değeri siler.
      Object.fromEntries([...new Set([...definitions.map((d) => d.code), ...(doc?.doc.customFields ?? []).map((f) => f.code)])]
        .map((code) => [code, header.customFields[code] || null])), doc ? doc.doc as unknown as Record<string, unknown> : undefined);
    if (standaloneInvoice) { await postInvoice(body); return; }
    setBusy(true); setMessage(null);
    try {
      const saved = await saveDocument(binding, doc?.doc.id ?? null, body, token);
      setDirty(false);
      setMessage({ tone: "info", text: binding.savedMessage ?? "Taslak kaydedildi." });
      if (!doc && saved?.id) onSaved?.(saved.id); else setReload((n) => n + 1);
    } catch (failure) {
      setMessage({ tone: "error", text: failure instanceof Error ? failure.message : "Belge kaydedilemedi." });
    } finally { setBusy(false); }
  };

  const transition = async (code: string) => {
    if (readOnly) return;
    if (isPreview) { setMessage({ tone: "info", text: PREVIEW_WRITE_BLOCKED }); return; }
    const definition = model?.transitions.find((t) => t.code === code);
    if (!doc || !definition) return;
    if (dirty && !(await confirmDialog({ title: "Kaydedilmemiş değişiklikler var", message: "Önce Kaydet'e basın; yoksa değişiklikler bu işleme girmez.", confirmLabel: "Yine de devam et" }))) return;
    if (binding.invoiceDraft && code === "iptal" && !(await confirmDialog({ title: `${doc.doc.code}: Faturayı iptal et`,
      message: "Fatura iptal edilecek. Bağlı ödeme veya iade varsa işlem reddedilebilir.", tone: "danger", confirmLabel: "Faturayı iptal et" }))) return;
    let reason: string | null = null;
    if (definition.requiresReason) {
      reason = await promptDialog({ title: `${doc.doc.code}: ${definition.label}`, label: "Sebep", required: true, maxLength: 500, tone: "danger", confirmLabel: definition.label });
      if (reason === null) return;
    }
    setBusy(true); setMessage(null);
    try {
      if (code === "onayla") {
        const outcome = await approveSalesOrder(doc.doc.id, token, (warnings) => confirmDialog({
          title: "Kurallar uyarı veriyor", message: warningsText(warnings), tone: "warning", confirmLabel: "Yine de onayla" }));
        if (!outcome) return;
        if (outcome.status === "PendingApproval") setMessage({ tone: "info", text: "Sipariş onay bekliyor; kuraldaki kişilerden biri karar verecek." });
      } else await runTransition(binding, doc.doc.id, code, reason, token);
      setDirty(false);
      setReload((n) => n + 1);
    } catch (failure) {
      setMessage({ tone: "error", text: failure instanceof Error ? failure.message : "İşlem yapılamadı." });
    } finally { setBusy(false); }
  };

  /** Belgeden belge: modelin eylemi var olan ERP işlemini çağırır, yaratılan belgeyi hedef belgenin sayfasında açar. */
  const create = async (code: string) => {
    if (readOnly) return;
    if (isPreview) { setMessage({ tone: "info", text: PREVIEW_WRITE_BLOCKED }); return; }
    const definition = model?.creations?.find((c) => c.code === code);
    if (!doc || !definition) return;
    if (dirty && !(await confirmDialog({ title: "Kaydedilmemiş değişiklikler var", message: "Önce Kaydet'e basın; yoksa değişiklikler yeni belgeye girmez.", confirmLabel: "Yine de devam et" }))) return;
    const target = bindingOf(definition.target);
    const prompt = binding.creationPrompts?.[code];
    let entered: string | null = null;
    if (prompt) {
      entered = await promptDialog({ title: `${doc.doc.code}: ${definition.label}`, label: prompt.label, required: true, maxLength: prompt.maxLength, confirmLabel: definition.label });
      if (entered === null) return;
    }
    setBusy(true); setMessage(null);
    try {
      const created = await runCreation(binding, doc.doc.id, code, token, entered === null ? undefined : { code: entered });
      setDirty(false);
      setReload((n) => n + 1);
      if (target && created?.id) onOpenDocument?.(target.pageKey, created.id);
      else if (prompt) setMessage({ tone: "info", text: prompt.done });
    } catch (failure) {
      setMessage({ tone: "error", text: failure instanceof Error ? failure.message : "Belge oluşturulamadı." });
    } finally { setBusy(false); }
  };

  /** Onay bekleyen siparişte kuraldaki kişinin kararı: Onayla ya da gerekçeyle Reddet. */
  const decide = async (decision: "Approved" | "Rejected") => {
    if (readOnly) return;
    if (isPreview) { setMessage({ tone: "info", text: PREVIEW_WRITE_BLOCKED }); return; }
    const approval = doc?.approval;
    if (!doc || !approval) return;
    let comment: string | null = null;
    if (decision === "Rejected") {
      comment = await promptDialog({ title: `${doc.doc.code}: Reddet`, label: "Gerekçe", required: true, maxLength: 500, tone: "danger", confirmLabel: "Reddet" });
      if (comment === null) return;
    }
    setBusy(true); setMessage(null);
    try {
      await decideSalesOrder(approval.instanceId, decision, comment, token);
      setReload((n) => n + 1);
    } catch (failure) {
      setMessage({ tone: "error", text: failure instanceof Error ? failure.message : "Karar kaydedilemedi." });
    } finally { setBusy(false); }
  };

  if ((loading && !model) || (supplierPending && !loadError)) return <WorkspacePageLoading variant="document" />;
  if (loadError || !model) return <div className="tenant-custom-page-state tenant-custom-page-error" role="alert">{loadError || "Belge yüklenemedi."}</div>;

  const stateLabel = (code: string) => binding.kind === "inventory-transfer" && code === "Draft" ? "Taslak" : model.states.find((s) => s.code === code)?.label ?? code;
  const actions: ShellAction[] = [];
  if (!readOnly) {
    if (pendingInvoice) actions.push({ id: "onceki-kaydi-yeniden-dene", label: INVOICE_RECOVERY_ACTION, kind: "primary", disabled: invoicePosting.busy,
      run: () => void postInvoice(null) });
    else if ((!invoiceLocked || invoicePosting.busy) && (binding.kind === "inventory-transfer" ? !doc : isEditable(status))) actions.push({ id: "kaydet", label: !doc && binding.saveLabel ? binding.saveLabel : "Kaydet", kind: "primary", disabled: busy || invoicePosting.busy, run: () => void save() });
    if (doc?.approval?.canDecide) {
      actions.push({ id: "karar-onayla", label: "Onayla", kind: "primary", disabled: busy, run: () => void decide("Approved") });
      actions.push({ id: "karar-reddet", label: "Reddet", kind: "normal", disabled: busy, run: () => void decide("Rejected") });
    }
    for (const code of doc ? doc.allowedTransitions : []) {
      const definition = model.transitions.find((t) => t.code === code);
      if (!definition) continue;
      actions.push({ id: code, label: definition.label, kind: definition.requiresReason ? "danger" : isEditable(status) ? "normal" : "primary",
        disabled: busy, run: () => void transition(code) });
    }
    for (const code of doc ? doc.allowedCreations : []) {
      const definition = model.creations?.find((c) => c.code === code);
      if (!definition) continue;
      actions.push({ id: `olustur-${code}`, label: definition.label, kind: "primary", disabled: busy, run: () => void create(code) });
    }
  }
  const chain = model.states.filter((s) => !s.terminal);
  const at = chain.findIndex((s) => s.code === status);

  // Başlık tek yerde: kabuğun H1'i (belge kodu ya da "Yeni sipariş") ve yanındaki durum rozeti; "(belge)" eki gösterilmez.
  const printKind = printKindByModel[documentCode];
  // Returning from the print designer can refresh this record. Keep its preview alive while the same saved ID reloads.
  const savedPrint = printKind && token && doc && orderId && doc.doc.id === orderId && !isPreview ?
    <CommercePrintButton token={token} kind={printKind} primary={documentCode === "satis.siparis"} data={{ ...doc.doc, totals: doc.amounts }} /> : null;
  const counterActions = documentCode === "satis.siparis" && status === "Open" && token && counterPurchaseTab
    && !loading && !isPreview && !sample && orderId && doc?.doc.id === orderId
    && doc.doc.lines.some(line => typeof line.remainingQuantity === "number" && line.remainingQuantity > 0)
    ? <CounterPurchaseActions sourceId={orderId} sourcePage={counterPurchaseTab} token={token} disabled={dirty || busy} /> : null;
  const manufacturingAction = documentCode === "satis.siparis" && status === "Open" && !dirty && !busy && !loading && !sample && savedPrint && doc && token
    && doc.doc.lines.some(line => typeof line.remainingQuantity === "number" && line.remainingQuantity > 0)
    ? <ManufacturingSalesOrderAction token={token} id={doc.doc.id} onOpen={onOpenDocument} /> : null;
  const heading = doc ? `${doc.doc.code}${doc.doc.customerName ? ` · ${doc.doc.customerName}` : ""}` : binding.newTitle;
  const hidePostedPurchaseStatus = binding.invoiceDraft && status === "Posted";
  const statusBadge = hidePostedPurchaseStatus ? null : <span className={`belge-badge is-${status}`} data-testid="belge-durum">{stateLabel(status)}</span>;
  const head = <div className="belge-head">
    {/* Transferde taslak adımı yoktur: kaydedilmemiş belgede zincir yalnız "Kaydedildi" derdi. */}
    {(binding.kind !== "inventory-transfer" || doc) && !hidePostedPurchaseStatus && <ol className="belge-chain" aria-label="Durum">
      {chain.map((s, i) => <li key={s.code} className={i < at ? "is-done" : i === at ? "is-current" : ""} aria-current={i === at ? "step" : undefined}>{s.label}</li>)}
    </ol>}
    {doc?.approval && <p className="belge-approval" role="status" data-testid="belge-onay">
      Onay bekliyor · karar: {doc.approval.approvers.join(" veya ") || "—"}{doc.approval.canDecide ? " · sıra sizde" : ""}</p>}
    {!readOnly && renderExtra && layout.actions.length > 0 && <div className="belge-extra-actions">{renderExtra(layout.actions)}</div>}
  </div>;

  const field = (code: string) => {
    const definition = model.fields.find((f) => f.code === code);
    if (!definition) return null;
    const label = salesOrder && code === "customerId" ? "Müşteri Ünvanı" : layout.fieldLabels[code] ?? definition.label;
    const canEdit = !readOnly && fieldEditable(model, code, status) && !busy && !invoiceLocked;
    const id = `belge-alan-${code}-${fieldIdPrefix}`;
    const set = (patch: Partial<Header>) => { setDirty(true); requestId.current = crypto.randomUUID(); setHeader((h) => ({ ...h, ...patch })); };
    let control: ReactNode;
    if (code === "code" && definition.readOnly) control = <input id={id} value={header.code || (doc ? "" : "Kayıtta verilir")} readOnly />;
    else if (definition.type === "date") {
      control = <DateInput id={id} value={header.values[code] ?? ""} disabled={!canEdit} required={definition.required}
        onChange={(iso) => set({ values: { ...header.values, [code]: iso } })} />;
    } else if (definition.type === "text" && binding.textFields.includes(code)) {
      control = <input id={id} maxLength={1000} value={header.values[code] ?? ""} disabled={!canEdit}
        onChange={(e) => set({ values: { ...header.values, [code]: e.target.value } })} />;
    } else if (definition.type === "select") {
      control = <select id={id} value={header.values[code] ?? ""} disabled={!canEdit}
        onChange={(e) => set({ values: { ...header.values, [code]: e.target.value } })}>
        {(definition.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>;
    } else if (definition.type === "lookup" && definition.optionsOperation) {
      const isCustomer = code === "customerId" || code === "supplierId";
      const isSalesperson = code === "salespersonEmployeeId";
      const own = isCustomer || isSalesperson;
      const value = isCustomer ? header.customerId : isSalesperson ? header.salespersonEmployeeId : header.values[code] ?? "";
      const shown = isCustomer ? (salesOrder ? header.customerName || header.customerLabel : header.customerLabel) : isSalesperson ? header.salespersonLabel : header.values[`${code}Label`] ?? "";
      const picker = pickers[code] ?? { options: [], loading: false };
      const applyChoice: GridPicker["onChange"] = (next, row, nextLabel) => set(isCustomer
        ? { customerId: next, customerLabel: nextLabel, customerCode: typeof row?.code === "string" ? row.code : "", customerName: typeof row?.name === "string" ? row.name : nextLabel, currencyCode: typeof row?.currencyCode === "string" ? row.currencyCode : "" }
        : own ? { salespersonEmployeeId: next, salespersonLabel: nextLabel }
          : { values: { ...header.values, [code]: next, [`${code}Label`]: nextLabel } });
      control = isCustomer
        ? <DocumentRecordPicker id={id} label={label} kind={code === "supplierId" ? "supplier" : "customer"}
            operation={standaloneInvoice && code === "customerId" && definition.optionsOperation === "cari.listele"
              ? SALES_INVOICE_CUSTOMERS_OPERATION : definition.optionsOperation}
            token={token} value={value} selectedLabel={shown}
            required={definition.required} disabled={!canEdit} onChange={applyChoice} />
        : <LookupInput inputId={id} label="" ariaLabel={label} raw={value} options={picker.options} loading={picker.loading} error={picker.error}
            allowClear={!definition.required} disabled={!canEdit} placeholder="Ara…" selected={value ? { value, label: shown || value } : null}
            onSearch={(text) => search(code, definition.optionsOperation!, text)}
            onOpen={() => search(code, definition.optionsOperation!, "")} onChange={applyChoice} />;
    } else control = <input id={id} value={String(header.values[code] ?? (header as unknown as Record<string, unknown>)[code] ?? "")} disabled={!canEdit} readOnly />;
    const record = doc?.doc as unknown as Record<string, unknown> | undefined;
    const linkId = definition.linkIdField === "customerId" ? (header.customerId || String(record?.customerId ?? ""))
      : definition.linkIdField ? String(record?.[definition.linkIdField] || header.values[definition.linkIdField] || "") : "";
    const linkLabel = code === "customerId" || code === "supplierId"
      ? ((salesOrder ? header.customerName : header.customerLabel) || header.customerLabel || String(record?.customerName ?? record?.supplierName ?? linkId))
      : String(header.values[`${code}Label`] ?? linkId);
    const openLink = () => { if (definition.linkPage && linkId) onOpenDocument?.(definition.linkPage, linkId); };
    if (definition.linkPage && linkId && doc && !canEdit) control = <button type="button" id={id} className="belge-field-link" aria-label={linkLabel} title={linkLabel} onClick={openLink}>{linkLabel}</button>;
    const fieldSize = /^(currencyCode|vatRate)$/.test(code) ? "short"
      : definition.type === "date" || /^(code|invoiceNumber|receiptCode)$/.test(code) ? "compact"
      : code === "notes" || definition.type === "lookup" ? "wide" : "normal";
    return <div className="belge-field tenant-page-input" data-field-size={fieldSize} key={code}><label htmlFor={id}>{label}{definition.required && canEdit ? " *" : ""}</label>
      <div className="belge-field-control">{control}{definition.linkPage && canEdit && linkId && <button type="button" className="belge-field-open" aria-label={`${label} kaydını aç`} title="Kaydı aç" onClick={openLink}><ExternalLink size={14} /></button>}</div></div>;
  };

  const hasRelatedTabs = Object.hasOwn(DETAIL_DOCUMENT_LABELS, documentCode);
  const commerceSaved = commerceDocument && !isPreview && !sample && !!orderId && doc?.doc.id === orderId;
  const detailDocumentCode = commerceSaved && hasRelatedTabs ? documentCode as DetailDocumentCode : null;
  const detailLabel = detailDocumentCode ? DETAIL_DOCUMENT_LABELS[detailDocumentCode] : null;
  const showRelated = detailDocumentCode !== null && detailTab === "related";
  const showActivity = salesOrder && layout.activity && detailTab === "activity";
  const activityPanel = <section className="belge-activity" aria-label="İşlem günlüğü"><h3>İşlem günlüğü</h3>
    {doc?.activityStartedLate && <p className="belge-note">Bu {binding.noun} günlük tutulmaya başlamadan önce oluşturuldu.</p>}
    {(doc?.activity ?? []).length === 0 && !doc?.activityStartedLate && <p className="belge-note">Henüz işlem yok.</p>}
    <ul>{(doc?.activity ?? []).map((a, i) => <li key={i}><strong>{a.step}</strong>{a.message ? <span> - {a.message}</span> : null}
      <time>{new Date(a.createdAt).toLocaleString("tr-TR")}</time></li>)}</ul>
  </section>;
  const groupedFields = [
    {key: "order", title: "Sipariş bilgileri", codes: ["code", "orderDate", "requestedDeliveryDate"]},
    {key: "customer", title: "Müşteri bilgileri", codes: ["customerId"]},
    {key: "responsibility", title: "Plasiyer ve proje", codes: ["salespersonEmployeeId", "projectId"]},
  ];
  const extraHeaderFields = layout.fields.filter(code => !groupedFields.some(group => group.codes.includes(code)));
  const notesDefinitions = salesOrder ? definitions.filter(isSalesOrderNoteField) : [];
  const otherDefinitions = definitions.filter(definition => !notesDefinitions.includes(definition));
  const informationPanel = <>
      {renderExtra && layout.above.length > 0 && renderExtra(layout.above)}
      <Mark id={layout.ids.fields} />
      <section className={commerceDocument ? "belge-fields belge-fields--typed" : "belge-fields"} data-quote-header={documentCode === "satis.teklif" || undefined} data-sales-order-groups={salesOrder || undefined} aria-label="Başlık alanları">
        {salesOrder ? <>
          {groupedFields.map(group => {
            const codes = group.codes.filter(code => layout.fields.includes(code));
            if (!codes.length) return null;
            return <section key={group.key} className="belge-field-group" data-group={group.key} aria-label={group.title}>
              <h3>{group.title}</h3>
              <div className="belge-field-group-content">
                {group.key === "customer" && <div className="belge-field tenant-page-input"><label htmlFor={`belge-customer-code-${fieldIdPrefix}`}>Müşteri Kodu</label>
                  <input id={`belge-customer-code-${fieldIdPrefix}`} readOnly value={customerCode} title={customerCode || undefined} placeholder={header.customerId ? "—" : "Cari seçin"} /></div>}
                {codes.map(field)}
              </div>
            </section>;
          })}
          {extraHeaderFields.length > 0 && <section className="belge-field-group" data-group="extra"><h3>Diğer bilgiler</h3><div className="belge-field-group-content">{extraHeaderFields.map(field)}</div></section>}
        </> : layout.fields.map(field)}
      </section>
      {otherDefinitions.length > 0 && <section className="belge-fields belge-custom-fields" aria-label="Özel alanlar">
        {otherDefinitions.map((d) => {
          const id = `belge-ozel-${d.code}-${fieldIdPrefix}`;
          return <div className="belge-field tenant-page-input" key={d.code}><label htmlFor={id}>{d.label}{d.isRequired ? " *" : ""}</label>
            {(() => {
              const change = (value: string) => { setDirty(true); requestId.current = crypto.randomUUID(); setHeader((h) => ({ ...h, customFields: { ...h.customFields, [d.code]: value } })); };
              return d.dataType === "Date"
                ? <DateInput id={id} value={header.customFields[d.code] ?? ""} disabled={readOnly || !isEditable(status) || busy || invoiceLocked} required={d.isRequired} onChange={change} />
                : <input id={id} maxLength={d.maxLength || undefined} value={header.customFields[d.code] ?? ""} disabled={readOnly || !isEditable(status) || busy || invoiceLocked}
                  type={d.dataType === "Number" || d.dataType === "Decimal" ? "number" : "text"} onChange={(e) => change(e.target.value)} />;
            })()}</div>;
        })}
      </section>}
      <Mark id={layout.ids.lines} />
      {/* Hesap hatası satırların üstünde gösterilir: ızgaraya verilirse tablo kaybolur ve hatalı değer düzeltilemez. */}
      {calculation.error && <div className="belge-message is-error" role="alert">{calculation.error}</div>}
      {commerceSaved && !documentCanEdit ? (
        <section className="tenant-page-grid nx-record-grid-frame" data-grid="belge-satirlar">
          <DocumentLinesHeader title="Satırlar" addLabel="Satır ekle" disabled onAdd={() => {}} />
          <p className="tenant-page-disabled-reason">{readOnly ? "Görüntüleme kipi" : `${stateLabel(status)} belgenin satırları değişmez.`}</p>
          <div className="tenant-page-embedded-grid">
            <AdvancedDataGrid gridId={documentCode + (binding.invoiceDraft ? "-saved-lines-v2" : "-saved-lines")} aria-label="Belge satırları" hideSearch hideFilters embedded workspaceSettings
              initialColumnWidths={lineWidths} minimumColumnWidths={lineWidths}
              clientWorkspaceFooter={{}} hideExport hideExportCommand hidePivot enableRowSelection={false}>
              <thead><tr>{gridColumns.map((column) => <th key={column.code} title={column.label} className={column.inputType === "calc" || column.inputType === "number" ? "belge-read-number" : undefined}>{column.label}</th>)}</tr></thead>
              <tbody>{grid.rows.map((row) => <tr key={row.key}>{gridColumns.map((column) => {
                const raw = row.cells[column.code];
                const calc = column.inputType === "calc";
                const numeric = calc || column.inputType === "number";
                const display = calc ? calcText(column, row)
                  : column.inputType === "lookup" ? row.labels?.[column.code] || raw
                  : column.inputType === "checkbox" ? raw ? "Evet" : "Hayır"
                  : raw;
                const sort = calc ? lineAmounts[row.key]?.[column.code] : numeric && typeof raw === "string" && raw !== "" ? Number(raw) : undefined;
                return <td key={column.code} className={numeric ? "belge-read-number" : undefined}
                  title={typeof display === "string" && !numeric ? display : undefined}
                  data-grid-sort-value={typeof sort === "number" && Number.isFinite(sort) ? sort : undefined}>{String(display || "—")}</td>;
              })}</tr>)}
              {!grid.rows.length && <tr><td colSpan={gridColumns.length} className="tenant-report-state">Henüz satır yok.</td></tr>}</tbody>
            </AdvancedDataGrid>
          </div>
        </section>
      ) : (
      <EditableGrid recordGridFrame={commerceSaved} documentGridWidths={commerceDocument ? lineWidths : undefined} documentReadOnlyText={binding.invoiceDraft}
        id="belge-satirlar" title="Satırlar" addPlacement="header"
        description={binding.invoiceDraft ? "Stoklu satırlar için mal kabulden stok seçin. Stoksuz masraf satırında gider hesabı seçin." : explainSalesCurrency
          ? `${orderEstimate ? "Ön hesap" : documentCode === "satis.siparis" ? "Sipariş" : "Teklif"} para birimi: ${documentCurrency || "henüz belirlenmedi"}. Birim fiyatı satırın para biriminde girin.`
          : undefined}
        hintFor={explainSalesCurrency ? priceHint : undefined} mode="list" columns={gridColumns} state={grid} sourceRows={[]} rowKey="lineNumber"
        dispatch={(action) => { if (action.type !== "add") { setDirty(true); requestId.current = crypto.randomUUID(); } dispatch(action); }} errors={{}} fixedRowLabel="" addLabel="Satır ekle"
        maxRows={editable ? maxLines : grid.rows.length} disabled={!editable} disabledReason={isEditable(status) ? "" : `${stateLabel(status)} belgenin satırları değişmez.`}
        loading={false} style={{}} pickerFor={pickerFor}
        lockedFor={binding.invoiceDraft ? (row) => new Set(row.cells.standalonePurchaseReceiptLineId ? ["expenseAccountId"] : []) : undefined}
      renderPicker={(column, field) => {
          if (column.code === "standalonePurchaseReceiptLineId") {
            const row = field.draft;
            const elsewhere = new Set(grid.rows.filter((entry) => entry.key !== row.key).map((entry) => entry.cells[column.code]));
            const choices = (receiptOptions?.items ?? []).filter((item) => !elsewhere.has(item.lineId));
            return <SearchableRecordPicker id={field.id} triggerLabel={field.label} title="Mal kabulden stok seç"
              placeholder={header.customerId ? "Mal kabulden stok seç" : "Önce tedarikçi seçin"}
              emptyMessage="Bu tedarikçi ve tarih için faturalanabilir mal kabul satırı yok."
              searchPlaceholder="Mal kabul no, stok kodu veya adıyla ara" triggerVariant="ellipsis" modalKeyboard clearable
              selectedId={field.value} selectedLabel={[row.cells.stockCode, row.cells.stockName].filter(Boolean).join(" · ")}
              disabled={!editable || (!receiptQuery && !field.value)}
              loading={!!receiptQuery && !receiptOptions} error={receiptOptions?.error}
              options={choices.map((item) => ({ id: item.lineId, label: `${item.stockCode} · ${item.stockName}`,
                description: `${item.receiptCode} · Kalan ${item.quantity} ${item.unitCode}`, searchText: `${item.receiptCode} ${item.stockCode} ${item.stockName}` }))}
              onSelect={(id) => {
                const item = choices.find((choice) => choice.lineId === id);
                if (id && !item) return;
                edit(row.key, column.code, id);
                edit(row.key, "stockCode", item?.stockCode ?? "");
                edit(row.key, "stockName", item?.stockName ?? "");
                if (!item) return;
                edit(row.key, "expenseAccountId", "");
                edit(row.key, "unitCode", item.unitCode);
                if (!row.cells.description || row.cells.description === row.cells.stockName)
                  edit(row.key, "description", item.stockName.slice(0, 240));
                if (!row.cells.quantity) edit(row.key, "quantity", String(item.quantity));
              }} />;
          }
          if (column.code === "unitCode" && lineUsesStockUnits) {
            const stockItemId = String(field.draft.cells.stockItemId ?? "");
            return <DocumentStockUnitPicker key={stockItemId} id={field.id} label={field.label} token={token}
              stockItemId={stockItemId} value={field.value} disabled={!editable} compactFloating={quoteUnitLayout} onChange={(value) => {
                if (value === field.value) return;
                unitChangedFor.current[field.draft.key] = stockItemId;
                dispatch({ type: "edit", key: field.draft.key, code: "unitPrice", value: "" });
                dispatch({ type: "edit", key: field.draft.key, code: "exchangeRate", value: "" });
                edit(field.draft.key, column.code, value);
              }} />;
          }
          const operation = column.code === "stockItemId" && model.lineColumns.find((c) => c.code === column.code)?.optionsOperation;
          return operation ? <DocumentRecordPicker id={field.id} label={field.label} kind="stock" operation={operation}
            token={token} value={field.value} selectedLabel={field.picker.selected?.label ?? ""}
            required={column.rules.required} disabled={!editable} onChange={field.picker.onChange} /> : null;
        }}
        pickerLabel={(column, value, draft) => draft?.labels?.[column.code] ?? value} calcText={calcText} />
      )}
      <div className="belge-bottom">
        {salesOrder ? <section className="belge-order-notes" aria-label="Sipariş notları"><h3>Sipariş notları</h3>
          {definitionsFailed ? <p className="belge-note" role="alert">Sipariş notu alanları okunamadı.</p> : notesDefinitions.length === 0 ? <p className="belge-note">Sipariş notu alanı henüz tanımlanmamış.</p> : notesDefinitions.map(definition => {
            const noteValue = header.customFields[definition.code] ?? "";
            const canEdit = !readOnly && isEditable(status) && !busy && !invoiceLocked;
            return <label key={definition.code} className="belge-order-note"><span>{definition.label}{definition.isRequired ? " *" : ""}</span>
              <textarea aria-label={definition.label} value={noteValue} maxLength={definition.maxLength || undefined} readOnly={!canEdit} rows={3}
                placeholder="Henüz not yok." onChange={event => { setDirty(true); requestId.current = crypto.randomUUID(); setHeader(current => ({ ...current, customFields: { ...current.customFields, [definition.code]: event.target.value } })); }} />
            </label>;
          })}
        </section> : layout.activity && activityPanel}
        <Mark id={layout.ids.summary} />
        <section className="belge-totals" aria-label="Toplamlar" aria-busy={calculation.pending || undefined}><h3>Toplamlar</h3>
          {awaitingOrderCustomer && linesToCalculate.length > 0 && <p className="belge-note" role="status">
            {orderEstimate ? `Stok döviziyle ön hesap (${orderEstimate.currencyCode}). Kesin tutar için müşteri seçin.`
              : "Sipariş dövizi ve toplamı için müşteri seçin."}
          </p>}
          {awaitingInvoiceCustomer && <p className="belge-note" role="status">
            {preview
              ? `Stok döviziyle ön hesap (${preview.currencyCode}). Fatura tutarı için aktif bir müşteri seçin.`
              : "Fatura dövizi ve tutarı için aktif bir müşteri seçin."}
          </p>}
          {binding.kind === "inventory-transfer" ? <dl>
            <div><dt>Satır sayısı</dt><dd>{doc?.doc.lines.length ?? grid.rows.filter((row) => row.cells.stockItemId).length}</dd></div>
            <div className="is-grand"><dt>Toplam miktar</dt><dd>{(doc?.amounts.grandTotal ?? grid.rows.reduce((sum, row) => sum + (Number(String(row.cells.quantity ?? "0").replace(",", ".")) || 0), 0)).toLocaleString("tr-TR")}</dd></div>
          </dl> : <dl>
            <div><dt>Ara toplam</dt><dd data-testid="belge-ara-toplam">{money(totals?.subtotal, currency)}</dd></div>
            <div><dt>İskonto</dt><dd>{money(totals?.discountTotal, currency)}</dd></div>
            {layout.vatBreakdown
              ? (totals?.vat ?? []).map((v) => <div key={v.rate} className="is-vat"><dt>KDV %{v.rate} (matrah {money(v.taxableAmount, currency)})</dt><dd>{money(v.amount, currency)}</dd></div>)
              : <div className="is-vat"><dt>KDV</dt><dd>{money(totals?.taxTotal, currency)}</dd></div>}
            <div className="is-grand"><dt>Genel toplam</dt><dd data-testid="belge-genel-toplam">{money(totals?.grandTotal, currency)}</dd></div>
          </dl>}
        </section>
      </div>
      {renderExtra && layout.below.length > 0 && renderExtra(layout.below)}
  </>;
  return <CommerceDetailGridContext.Provider value={commerceSaved}><div className={`belge-template-page is-${layout.density}`} data-belge-status={status} data-commerce-saved={commerceSaved || undefined} data-quote-unit-layout={quoteUnitLayout || undefined}>
    <PageShell title={heading || title.replace(/\s*\(belge\)\s*$/i, "")} titleAside={<>{statusBadge}{documentCode !== "satis.siparis" && savedPrint}</>}
      headingActions={documentCode === "satis.siparis" && (savedPrint || counterActions || manufacturingAction) ?
        <div className="belge-heading-actions">{savedPrint}{counterActions}{manufacturingAction}</div> : undefined}
      crumbs={[]} actions={actions}>
      {head}
      {pendingInvoice && !invoicePosting.busy && <div className="belge-message is-error" role="alert">
      {INVOICE_RECOVERY_HELP}
      {pendingInvoice.customerLabel && <span> {pendingInvoice.customerLabel} • {String(pendingInvoice.body.invoiceDate)}</span>}
    </div>}
    {standaloneInvoice && invoicePosting.error && <div className="belge-message is-error" role="alert">{invoicePosting.error}</div>}
    {message && <div className={`belge-message is-${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</div>}
      {detailLabel && <DetailTabs label="Belge detay bölümleri" value={detailTab}
        onChange={(tab) => setDetailSelection({ id: orderId, tab })}
        tabs={[{ key: "information", label: detailLabel }, { key: "related", label: "İlgili Belgeler" }, ...(salesOrder && layout.activity ? [{ key: "activity" as const, label: "İşlem Günlüğü" }] : [])]} />}
      {detailLabel ? <div className="belge-detail-panel" hidden={showRelated || showActivity} role="tabpanel" aria-label={detailLabel}>{informationPanel}</div> : informationPanel}
      {showActivity && <div role="tabpanel" aria-label="İşlem Günlüğü">{activityPanel}</div>}
      {showRelated && doc && <div role="tabpanel" aria-label="İlgili Belgeler">
        <DocumentRelatedPanel key={doc.doc.id} documentCode={detailDocumentCode} document={doc} token={token} onOpenDocument={onOpenDocument} />
      </div>}
    </PageShell>
  </div></CommerceDetailGridContext.Provider>;
}

/** Studio tuvalinin kullandığı durum seçeneği; DesignerCanvasHost bu değeri `previewState` mesajından alır. */
export const DEFAULT_PREVIEW_STATE = "Draft";

