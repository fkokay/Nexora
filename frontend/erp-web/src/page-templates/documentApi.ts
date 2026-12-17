// Belge kalıbının sunucu uçları (belge kuralları PR 2): model, belge, örnek belge, alan değişince dolanlar, hesap, kayıt ve geçişler.
// Belge modeline özgü her şey (uç kökü, kayıt anahtarı, başlık alanları, gövdeler) `DocumentBinding` kayıtlarındadır.
import { api } from "../erpApi";
import { localToday } from "../localDate";

export type DocumentField = {
  code: string; label: string; type: string; required: boolean; optionsOperation: string | null; readOnly: boolean;
  linkPage?: string | null; linkIdField?: string | null;
  /** `select` alanının sabit seçenekleri. */
  options?: { value: string; label: string }[] | null;
};
export type DocumentLineColumn = {
  code: string; label: string; type: string; required: boolean; calculated: boolean; optionsOperation: string | null; visibleFrom: string | null;
};
export type DocumentLineGroup = { code: string; label: string; columns: DocumentLineColumn[]; maxRows: number };
export type DocumentState = { code: string; label: string; terminal: boolean };
export type DocumentTransition = { code: string; label: string; from: string[]; to: string; operation: string; requiresReason: boolean };
/** "Belgeden belge": sonraki belgeyi bu belgeden yaratıp açan eylem (durum geçişi değildir). `target`: yaratılan belgenin modeli. */
export type DocumentCreation = { code: string; label: string; from: string[]; operation: string; target: string };
export type DocumentModel = {
  code: string; label: string; fields: DocumentField[]; lineColumns: DocumentLineColumn[]; states: DocumentState[];
  transitions: DocumentTransition[]; fills: Record<string, string[]>; creations?: DocumentCreation[] | null; lineGroups?: DocumentLineGroup[] | null;
};

export type OrderLine = {
  lineNumber: number; stockItemId: string; stockCode: string; stockName: string; unitCode: string; quantity: number; unitPrice: number;
  discountPercent: number; vatPercent: number; lineSubtotal: number; discountAmount: number; taxAmount: number; lineTotal: number;
  deliveredQuantity: number; enteredCurrencyCode?: string | null; enteredUnitPrice?: number | null; enteredUnitCode?: string | null;
  isVatIncluded?: boolean; exchangeRateToOrderCurrency?: number;
};
export type CustomFieldValue = { code: string; label: string; dataType: string; maxLength: number; isRequired: boolean; value: string };
export type OrderView = {
  id: string; code: string; customerId: string; customerName: string; orderDate: string; currencyCode: string; status: string;
  subtotal: number; discountTotal: number; taxTotal: number; grandTotal: number; lines: OrderLine[];
  customFields?: CustomFieldValue[] | null; requestedDeliveryDate?: string | null; salespersonEmployeeId?: string | null;
};
export type VatRow = { rate: number; taxableAmount: number; amount: number };
export type DocumentAmounts = { currencyCode: string; subtotal: number; discountTotal: number; taxTotal: number; grandTotal: number; vat: VatRow[] };
export type ActivityRow = { transition: string; step: string; source: string; outcome: string; message: string | null; createdAt: string };
/** Onay bekleyen siparişin kararı: şu anki adımın karar verecek kişileri ve bu kullanıcının karar verip veremeyeceği. */
export type DocumentApproval = { instanceId: string; step: string; approvers: string[]; canDecide: boolean };
export type SalesOrderDocument = {
  order: OrderView; amounts: DocumentAmounts; allowedTransitions: string[]; activity: ActivityRow[]; activityStartedLate: boolean;
  approval?: DocumentApproval | null;
};

/** Sunucunun belge yanıtı: kayıt `order` ya da `quote` anahtarında gelir (modele göre); {@link normalizeDocument} ortak biçime çevirir. */
export type RawDocument = {
  amounts: DocumentAmounts; allowedTransitions: string[]; activity: ActivityRow[]; activityStartedLate: boolean; approval?: DocumentApproval | null;
  allowedCreations?: string[] | null;
} & Record<string, unknown>;

/** Belgenin modelden bağımsız satırı (sipariş ya da teklif satırı). */
export type DocLine = {
  lineNumber: number; stockItemId: string; stockCode: string; stockName: string; unitCode: string; quantity: number; unitPrice: number;
  discountPercent: number | null; vatPercent: number | null; lineSubtotal: number; discountAmount: number; taxAmount: number; lineTotal: number;
  deliveredQuantity?: number; remainingQuantity?: number; enteredCurrencyCode?: string | null; enteredUnitPrice?: number | null; enteredUnitCode?: string | null;
  isVatIncluded?: boolean; exchangeRate?: number; salesRequestLineNumber?: number | null;
  description?: string; expenseAccountId?: string | null; vatRate?: number | null; standalonePurchaseReceiptLineId?: string | null;
  /** Delivery line metadata is retained on read and sent back on save. */
  isFreeOfCharge?: boolean; trackingCode?: string | null; expiryDate?: string | null; storageLocationId?: string | null;
};
/** Belgenin modelden bağımsız kaydı. `values`: tarih ve metin başlık alanları (modelin alan koduyla). */
export type DocView = {
  id: string; code: string; customerId: string | null; customerName: string; currencyCode: string; status: string;
  salespersonEmployeeId: string | null; values: Record<string, string>; prospectCustomerName: string | null;
  customFields: CustomFieldValue[]; lines: DocLine[]; rowVersion?: string;
};
export type BelgeDocument = {
  doc: DocView; amounts: DocumentAmounts; allowedTransitions: string[]; activity: ActivityRow[]; activityStartedLate: boolean; approval: DocumentApproval | null;
  /** Bu belgeden şimdi yaratılabilen sonraki belgeler (modelin `creations` kodları). */
  allowedCreations: string[];
  salesRelations?: { requestId?: string; requestCode?: string; orderId?: string; orderCode?: string; quoteId?: string; quoteCode?: string };
  purchaseReceipts?: unknown[];
};

export type PreviewLine = {
  rowKey: string | null; lineSubtotal: number; discountAmount: number; taxAmount: number; lineTotal: number;
  enteredCurrencyCode?: string; exchangeRate?: number;
};
export type PreviewTax = { code: string; name: string; rate: number; treatment: string; taxableAmount: number; amount: number };
export type OrderPreview = {
  currencyCode: string; subtotal: number; discountTotal: number; taxTotal: number; grandTotal: number; lines: PreviewLine[]; taxes: PreviewTax[];
};
export type PreviewLineRequest = {
  rowKey: string; stockItemId?: string; description?: string; expenseAccountId?: string; standalonePurchaseReceiptLineId?: string; quantity: number; unitPrice: number; discountPercent: number; vatPercent: number;
  unitCode?: string; currencyCode?: string; isVatIncluded?: boolean;
  purchaseAmounts?: PurchaseInvoiceAmounts;
  /** İrsaliye satırı: bedelsiz işareti ve geri gönderilen izleme / raf bilgisi. */
  isFreeOfCharge?: boolean; trackingCode?: string; expiryDate?: string; storageLocationId?: string;
  /** Dövizli satırın kayıtlı kuru: kayıt ve hesap bugünkü kuru yeniden aramasın diye geri gönderilir. */
  exchangeRateToQuoteCurrency?: number;
  /** Satış talebinden gelen teklif satırının talep satırı numarası (hücre olarak çizilmez; kayıtta geri gönderilir). */
  salesRequestLineNumber?: number;
  fromStorageLocationId?: string; toStorageLocationId?: string;
};
export type WriteLine = Omit<PreviewLineRequest, "rowKey">;
export type CustomFieldDefinition = { code: string; label: string; dataType: string; maxLength: number; isRequired: boolean; isActive?: boolean };
export type LookupRow = { id: string; code?: string; name?: string; fullName?: string; currencyCode?: string };

/** Başlıktan bağın gövdelerine giden değerler. */
export type HeaderValues = {
  code: string; customerId: string; salespersonEmployeeId: string; currencyCode: string; values: Record<string, string>; prospectCustomerName: string;
  /** Kayıt isteğinin tekrar deneme anahtarı (yalnız tek yazmayla kesilen belgeler kullanır). */
  requestId: string;
};

/**
 * Belge modelinin ERP tarafındaki bağı: uçlar, kayıt anahtarı, başlık alanları ve gövdeler. Yeni bir belge modeli buraya bir kayıt ekler
 * (docs/runbooks/yeni-belge-modeli.md); DocumentTemplate modele özgü hiçbir şey bilmez.
 */
export type DocumentBinding = {
  code: string; noun: string; newTitle: string;
  kind?: "sales" | "inventory-transfer";
  saveLabel?: string; savedMessage?: string;
  writeBase?: string;
  transitionBases?: Record<string, string>;
  customFields?: boolean;
  unpricedLines?: boolean;
  /** Sunucu yanıtındaki kayıt anahtarı. */
  entity: "order" | "quote" | "invoice" | "delivery" | "transfer";
  /** Belgenin uç kökü: `{base}/{id}/document`, `{base}/preview`, `{base}/custom-fields`, kayıt `POST/PUT {base}`. */
  base: string;
  documentRoute?: (id: string) => string;
  calculateRoute?: string;
  customFieldRoute?: string | null;
  invoiceDraft?: boolean;
  transitionRoutes: Record<string, string>;
  /** "Belgeden belge" eylemlerinin uçları: `{base}/{id}/{route}` (POST); yanıt yaratılan belgenin kaydıdır (`id`). */
  creationRoutes: Record<string, string>;
  /** Eylem, kullanıcıdan bir değer ister (gövdede `code`); hedef belge sayfası yoksa `done` iletisi gösterilir. */
  creationPrompts?: Record<string, { label: string; maxLength: number; done: string }>;
  /** Belgeyi gösteren sistem sayfasının anahtarı (belgeden belge yeni belgeyi bu sayfada açar). */
  pageKey: string;
  maxLines: number;
  /** Başlıkta düzenlenen tarih ve metin alanlarının kodları. */
  dateFields: string[]; textFields: string[];
  newValues: () => Record<string, string>;
  valuesOf: (entity: Record<string, unknown>) => Record<string, string>;
  /** Hesap ucunun gövdesi; bu belge için yeterli girdi yoksa null. */
  previewBody: (h: HeaderValues, lines: PreviewLineRequest[]) => Record<string, unknown> | null;
  writeBody: (h: HeaderValues, lines: WriteLine[], customFields: Record<string, string | null>, existing?: Record<string, unknown>) => Record<string, unknown>;
};

const PURCHASE_ORDER_BINDING: DocumentBinding = {
  code: "satinalma.siparis", noun: "sipariş", newTitle: "Yeni satınalma siparişi", entity: "order", creationRoutes: { hizmetFaturasi: "service-invoice" }, pageKey: "purchase-order-document",
  creationPrompts: { hizmetFaturasi: { label: "Tedarikçi fatura numarası", maxLength: 64, done: "Hizmet faturası oluşturuldu." } },
  base: "/api/purchasing/orders", documentRoute: (id) => `/api/purchasing/orders/${encodeURIComponent(id)}/document`,
  calculateRoute: "/api/document-models/satinalma.siparis/calculate", customFieldRoute: "/api/purchasing/orders/custom-fields", maxLines: 200,
  transitionRoutes: { onayla: "approve", iptal: "cancel" }, dateFields: ["orderDate", "expectedReceiptDate"], textFields: ["notes"],
  newValues: () => ({ orderDate: today(), expectedReceiptDate: "", targetWarehouseId: "", targetWarehouseIdLabel: "", projectId: "", projectIdLabel: "", notes: "" }),
  valuesOf: (e) => ({ orderDate: str(e.orderDate) || today(), expectedReceiptDate: str(e.expectedReceiptDate),
    targetWarehouseId: str(e.targetWarehouseId), targetWarehouseIdLabel: str(e.targetWarehouseName), projectId: str(e.projectId), projectIdLabel: str(e.projectName) || str(e.projectCode), notes: str(e.notes) }),
  previewBody: (h, lines) => ({ currencyCode: h.currencyCode || "TRY", lines }),
  writeBody: (h, lines) => ({ code: h.code, supplierId: h.customerId, orderDate: h.values.orderDate, expectedReceiptDate: h.values.expectedReceiptDate || null,
    currencyCode: h.currencyCode || "TRY", targetWarehouseId: h.values.targetWarehouseId || null, projectId: h.values.projectId || null, notes: h.values.notes || null, lines }),
};

export type PurchaseInvoiceAmounts = { subtotal: number; discountAmount: number; taxAmount: number; total: number };
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100);
export function purchaseInvoiceAmounts(quantity: number, price: number, vatRate: number): PurchaseInvoiceAmounts {
  const subtotal = cents(quantity * price);
  const tax = Math.round(subtotal * vatRate / 100);
  return { subtotal: subtotal / 100, discountAmount: 0, taxAmount: tax / 100, total: (subtotal + tax) / 100 };
}

const PURCHASE_INVOICE_BINDING: DocumentBinding = {
  code: "satinalma.fatura", noun: "fatura taslağı", newTitle: "Yeni satınalma faturası", entity: "invoice", invoiceDraft: true, creationRoutes: {}, pageKey: "purchase-invoice-document",
  base: "/api/purchasing/standalone-invoices", documentRoute: (id) => `/api/purchasing/standalone-invoices/${encodeURIComponent(id)}/document`,
  calculateRoute: "/api/document-models/satinalma.fatura/calculate", customFieldRoute: null, maxLines: 100,
  transitionRoutes: { muhasebelestir: "post" }, dateFields: ["invoiceDate", "dueDate"], textFields: ["invoiceNumber", "notes"],
  newValues: () => ({ invoiceNumber: "", invoiceDate: today(), dueDate: "", notes: "" }),
  valuesOf: (e) => ({ invoiceNumber: str(e.invoiceNumber) || str(e.code), projectId: str(e.projectId), projectIdLabel: str(e.projectName) || str(e.projectCode), invoiceDate: str(e.invoiceDate) || today(), dueDate: str(e.dueDate),
    notes: str(e.notes), receiptCode: str(e.receiptCode) }),
  previewBody: (h, lines) => ({ currencyCode: h.currencyCode || "TRY", lines }),
  writeBody: (h, lines, _custom, existing) => {
    const entries = lines.map((line, index) => ({
      lineNumber: index + 1, description: line.description, quantity: line.quantity, unitCode: line.unitCode || null,
      unitPrice: line.unitPrice, ...(line.purchaseAmounts ?? purchaseInvoiceAmounts(line.quantity, line.unitPrice, line.vatPercent)),
      expenseAccountId: line.expenseAccountId || null, vatRate: line.vatPercent,
      standalonePurchaseReceiptLineId: line.standalonePurchaseReceiptLineId || null,
    }));
    const sum = (key: keyof PurchaseInvoiceAmounts) => entries.reduce((total, line) => total + cents(line[key]), 0) / 100;
    return { ...(existing ? { expectedRowVersion: existing.rowVersion } : { requestId: h.requestId || crypto.randomUUID() }),
      supplierId: h.customerId, invoiceNumber: h.values.invoiceNumber || h.code, invoiceDate: h.values.invoiceDate,
      dueDate: h.values.dueDate || null, currencyCode: h.currencyCode || "TRY", notes: h.values.notes || null,
      projectId: h.values.projectId || null, subtotal: sum("subtotal"), discountTotal: sum("discountAmount"),
      taxTotal: sum("taxAmount"), grandTotal: sum("total"), lines: entries };
  },
};

const today = () => localToday();
const inDays = (days: number) => localToday(new Date(), days);
const str = (value: unknown) => (typeof value === "string" ? value : "");

const ORDER_BINDING: DocumentBinding = {
  code: "satis.siparis", noun: "sipariş", newTitle: "Yeni sipariş", entity: "order", base: "/api/sales/orders",
  transitionRoutes: { onayla: "approve", onayiGeriAl: "unapprove", iptal: "cancel" }, creationRoutes: { hizmetFaturasi: "service-invoice" }, pageKey: "sales-order-document", maxLines: 200,
  dateFields: ["orderDate", "requestedDeliveryDate"], textFields: [],
  newValues: () => ({ orderDate: today(), requestedDeliveryDate: "", projectId: "", projectIdLabel: "" }),
  valuesOf: (e) => ({ orderDate: str(e.orderDate) || today(), requestedDeliveryDate: str(e.requestedDeliveryDate), projectId: str(e.projectId), projectIdLabel: str(e.projectName) || str(e.projectCode) }),
  previewBody: (h, lines) => h.customerId
    ? { customerId: h.customerId, orderDate: h.values.orderDate, currencyCode: h.currencyCode || undefined, lines } : null,
  writeBody: (h, lines, customFields) => ({
    code: h.code, customerId: h.customerId, orderDate: h.values.orderDate, requestedDeliveryDate: h.values.requestedDeliveryDate || null, projectId: h.values.projectId || null,
    currencyCode: h.currencyCode, salespersonEmployeeId: h.salespersonEmployeeId || null, customFields, lines }),
};

const QUOTE_BINDING: DocumentBinding = {
  code: "satis.teklif", noun: "teklif", newTitle: "Yeni teklif", entity: "quote", base: "/api/sales/quotes",
  transitionRoutes: { ilet: "send", kabulEt: "accept", reddet: "reject" }, creationRoutes: { siparisOlustur: "convert-to-order" },
  pageKey: "sales-quote-document", maxLines: 100,
  dateFields: ["quoteDate", "validUntil"], textFields: ["deliveryTerms", "notes"],
  newValues: () => ({ quoteDate: today(), validUntil: inDays(30), deliveryTerms: "", notes: "", projectId: "", projectIdLabel: "" }),
  valuesOf: (e) => ({ quoteDate: str(e.quoteDate) || today(), validUntil: str(e.validUntil) || inDays(30), deliveryTerms: str(e.deliveryTerms), notes: str(e.notes), projectId: str(e.projectId), projectIdLabel: str(e.projectName) || str(e.projectCode) }),
  // Teklif hesabı döviz ister (siparişteki gibi müşteriden türetmez) ve kayıtsız alıcıyla da çalışır.
  previewBody: (h, lines) => h.customerId || h.prospectCustomerName
    ? { customerId: h.customerId || undefined, prospectCustomerName: h.customerId ? undefined : h.prospectCustomerName,
      quoteDate: h.values.quoteDate, validUntil: h.values.validUntil, currencyCode: h.currencyCode || "TRY", lines } : null,
  // Kayıt notları, teslimat koşullarını ve kayıtsız alıcıyı da yazar: Belge göstermese de geri gönderir, yoksa PUT bunları siler.
  writeBody: (h, lines, customFields, existing) => ({
    // Talep bağı yalnız oluştururken gider; kayıtlı teklif bağını sunucu korur.
    ...(!existing && h.values.salesRequestId ? { salesRequestId: h.values.salesRequestId } : {}),
    code: h.code, customerId: h.customerId || null, prospectCustomerName: h.customerId ? null : h.prospectCustomerName || null,
    quoteDate: h.values.quoteDate, validUntil: h.values.validUntil, currencyCode: h.currencyCode || "TRY",
    notes: h.values.notes || null, deliveryTerms: h.values.deliveryTerms || null, projectId: h.values.projectId || null,
    salespersonEmployeeId: h.salespersonEmployeeId || null, customFields, lines }),
};

const INVOICE_BINDING: DocumentBinding = {
  code: "satis.fatura", noun: "fatura", newTitle: "Yeni fatura", entity: "invoice", base: "/api/sales/invoices",
  saveLabel: "Faturayı kes", savedMessage: "Fatura kesildi.",
  transitionRoutes: { iptal: "void" }, creationRoutes: {}, pageKey: "sales-invoice-document", maxLines: 200,
  dateFields: ["invoiceDate"], textFields: ["eDocumentScenario", "eDocumentTypeCode", "eDocumentRecipientAlias", "notes", "invoiceType", "accountingProfileCode", "warehouseId"],
  newValues: () => ({ invoiceDate: today(), warehouseId: "", warehouseIdLabel: "", invoiceType: "Wholesale", accountingProfileCode: "", accountingProfileCodeLabel: "",
    eDocumentScenario: "", eDocumentTypeCode: "", eDocumentRecipientAlias: "", notes: "" }),
  valuesOf: (e) => ({ invoiceDate: str(e.invoiceDate) || today(), warehouseId: str(e.warehouseId), warehouseIdLabel: str(e.warehouseName),
    invoiceType: str(e.invoiceType) || "Wholesale", accountingProfileCode: str(e.accountingProfileCode), accountingProfileCodeLabel: str(e.accountingProfileCode),
    eDocumentScenario: str(e.eDocumentScenario), eDocumentTypeCode: str(e.eDocumentTypeCode), eDocumentRecipientAlias: str(e.eDocumentRecipientAlias), projectId: str(e.projectId), projectIdLabel: str(e.projectName) || str(e.projectCode), notes: str(e.notes) }),
  previewBody: (h, lines) => {
    const stockCurrency = lines[0]?.currencyCode?.trim().toUpperCase();
    const provisional = !h.customerId && /^[A-Z]{3}$/.test(stockCurrency ?? "")
      && lines.every((line) => line.currencyCode?.trim().toUpperCase() === stockCurrency && line.exchangeRateToQuoteCurrency === undefined);
    return h.customerId || provisional
      ? { ...(h.customerId ? { customerId: h.customerId } : { provisional: true }), invoiceDate: h.values.invoiceDate,
        warehouseId: h.values.warehouseId || undefined, accountingProfileCode: h.values.accountingProfileCode || undefined,
        invoiceType: h.values.invoiceType || "Wholesale", lines }
      : null;
  },
  // Fatura kesilince değişmez; kayıt tek yazmadır (fatura + irsaliye). e-Arşiv ayrıntıları Belge'de yoktur, gönderilmez.
  writeBody: (h, lines, customFields) => {
    const eDocument = { scenario: h.values.eDocumentScenario || null, typeCode: h.values.eDocumentTypeCode || null, recipientAlias: h.values.eDocumentRecipientAlias || null };
    return {
      requestId: h.requestId, customerId: h.customerId, warehouseId: h.values.warehouseId || undefined, invoiceDate: h.values.invoiceDate,
      invoiceType: h.values.invoiceType || "Wholesale", accountingProfileCode: h.values.accountingProfileCode || null,
      eDocument: Object.values(eDocument).some(Boolean) ? eDocument : null, notes: h.values.notes || null, projectId: h.values.projectId || null, customFields, lines };
  },
};

const DELIVERY_BINDING: DocumentBinding = {
  code: "satis.irsaliye", noun: "irsaliye", newTitle: "Yeni irsaliye", entity: "delivery", base: "/api/sales/deliveries", writeBase: "/api/sales/standalone-deliveries",
  transitionRoutes: { sevket: "post", iptal: "void" }, creationRoutes: {}, pageKey: "sales-delivery-document", transitionBases: { sevket: "/api/sales/standalone-deliveries" },
  customFields: false, unpricedLines: true, maxLines: 200,
  dateFields: ["deliveryDate"], textFields: ["code"],
  newValues: () => ({ code: `IRS-${today().replaceAll("-", "")}-${new Date().toTimeString().slice(0, 5).replace(":", "")}`, deliveryDate: today(),
    warehouseId: "", warehouseIdLabel: "", projectId: "", projectIdLabel: "" }),
  valuesOf: (e) => ({ code: str(e.code), deliveryDate: str(e.deliveryDate) || today(), warehouseId: str(e.warehouseId), warehouseIdLabel: str(e.warehouseName), projectId: str(e.projectId), projectIdLabel: str(e.projectName) || str(e.projectCode) }),
  // İrsaliyenin hesap ucu yoktur: tutarlar kaydedilmiş fiyatlardan gelir, düzenlerken kayıttan sonra yenilenir.
  previewBody: () => null,
  writeBody: (h, lines) => ({ requestId: h.requestId, code: h.values.code, customerId: h.customerId, warehouseId: h.values.warehouseId, deliveryDate: h.values.deliveryDate, projectId: h.values.projectId || null, lines }),
};

/** Bağı olan belge modelleri; bilinmeyen kod için null döner (çağıran hata gösterir, sipariş bağına düşmez). */
const TRANSFER_BINDING: DocumentBinding = {
  code: "stok.transfer", noun: "transfer", newTitle: "Yeni depo transferi", entity: "transfer", base: "/api/warehouses/transfers",
  kind: "inventory-transfer", savedMessage: "Transfer kaydedildi.",
  transitionRoutes: { iptal: "void" }, creationRoutes: {}, pageKey: "inventory-transfer-document", maxLines: 100,
  dateFields: ["transferDate"], textFields: [], newValues: () => ({ transferDate: today(), fromWarehouseId: "", toWarehouseId: "", projectId: "", projectIdLabel: "" }),
  valuesOf: (e) => ({ transferDate: str(e.transferDate), fromWarehouseId: str(e.fromWarehouseId), fromWarehouseIdLabel: str(e.fromWarehouseName),
    toWarehouseId: str(e.toWarehouseId), toWarehouseIdLabel: str(e.toWarehouseName), projectId: str(e.projectId), projectIdLabel: str(e.projectName) }),
  previewBody: () => null,
  writeBody: (h, lines) => ({ requestId: h.requestId, fromWarehouseId: h.values.fromWarehouseId, toWarehouseId: h.values.toWarehouseId,
    transferDate: h.values.transferDate, projectId: h.values.projectId || null, lines: lines.map((line) => ({ stockItemId: line.stockItemId, quantity: line.quantity, unitCode: line.unitCode,
      fromStorageLocationId: (line as unknown as Record<string, string>).fromStorageLocationId || null,
      toStorageLocationId: (line as unknown as Record<string, string>).toStorageLocationId || null })) }),
};

export const DOCUMENT_BINDINGS: Record<string, DocumentBinding> = { [ORDER_BINDING.code]: ORDER_BINDING, [QUOTE_BINDING.code]: QUOTE_BINDING,
  [PURCHASE_ORDER_BINDING.code]: PURCHASE_ORDER_BINDING, [PURCHASE_INVOICE_BINDING.code]: PURCHASE_INVOICE_BINDING,
  [INVOICE_BINDING.code]: INVOICE_BINDING, [DELIVERY_BINDING.code]: DELIVERY_BINDING, [TRANSFER_BINDING.code]: TRANSFER_BINDING };
export const bindingOf = (code: string): DocumentBinding | null => DOCUMENT_BINDINGS[code] ?? null;

type RawLine = Record<string, unknown> & { lineNumber: number };

/** Sunucunun belge yanıtını ortak biçime çevirir (sipariş: `order`, teklif: `quote`). */
export function normalizeDocument(binding: DocumentBinding, raw: RawDocument): BelgeDocument {
  const entity = raw[binding.entity] as Record<string, unknown>;
  if (binding.kind === "inventory-transfer") {
    // Sunucu `{ transfer: { transfer: özet, lines } }` döndürür; proje, görünümün kendisindedir.
    const transfer: Record<string, unknown> = { ...(entity.transfer as Record<string, unknown>), projectId: (raw as unknown as Record<string, unknown>).projectId,
      projectName: (raw as unknown as Record<string, unknown>).projectName };
    const totals = raw.totals as Record<string, unknown>;
    const lines = ((entity.lines ?? []) as Record<string, unknown>[]).map((line, index): DocLine => ({
      lineNumber: index + 1, stockItemId: str(line.stockItemId), stockCode: str(line.code), stockName: str(line.name),
      unitCode: str(line.displayUnitCode || line.unitCode), quantity: Number(line.displayQuantity ?? line.quantity ?? 0), unitPrice: 0,
      discountPercent: 0, vatPercent: 0, lineSubtotal: 0, discountAmount: 0, taxAmount: 0, lineTotal: 0,
      enteredUnitCode: str(line.enteredUnitCode || line.displayUnitCode),
      ...(line.fromStorageLocationId ? { fromStorageLocationId: str(line.fromStorageLocationId) } : {}),
      ...(line.toStorageLocationId ? { toStorageLocationId: str(line.toStorageLocationId) } : {}),
    }));
    const total = Number(totals.totalQuantity ?? 0);
    return { doc: { id: str(transfer.id), code: str(transfer.code), customerId: null, customerName: "", currencyCode: "STK", status: str(transfer.status),
      salespersonEmployeeId: null, values: binding.valuesOf(transfer), prospectCustomerName: null, customFields: [], lines },
      amounts: { currencyCode: "STK", subtotal: total, discountTotal: 0, taxTotal: 0, grandTotal: total, vat: [] },
      allowedTransitions: raw.allowedTransitions, activity: raw.activity, activityStartedLate: raw.activityStartedLate, approval: null, allowedCreations: [] };
  }
  const lines = ((entity.lines ?? []) as RawLine[]).map((line): DocLine => ({
    ...(line as unknown as DocLine),
    ...(binding.invoiceDraft ? { lineSubtotal: Number(line.subtotal ?? line.lineSubtotal ?? 0), lineTotal: Number(line.total ?? line.lineTotal ?? 0) } : {}),
    exchangeRate: (line.exchangeRateToOrderCurrency ?? line.exchangeRateToQuoteCurrency) as number | undefined,
    salesRequestLineNumber: (line.salesRequestLineNumber as number | null | undefined) ?? null,
  }));
  return {
    doc: {
      id: str(entity.id), code: str(entity.code), customerId: (entity.customerId as string | null | undefined) || (entity.supplierId as string | null | undefined) || null, customerName: str(entity.customerName) || str(entity.supplierName),
      currencyCode: str(entity.currencyCode), status: str(entity.status), salespersonEmployeeId: (entity.salespersonEmployeeId as string | null | undefined) ?? null,
      values: binding.valuesOf(entity), prospectCustomerName: (entity.prospectCustomerName as string | null | undefined) ?? null,
      customFields: (entity.customFields as CustomFieldValue[] | null | undefined) ?? [], lines,
      rowVersion: str(entity.rowVersion) || undefined,
    },
    amounts: raw.amounts, allowedTransitions: raw.allowedTransitions, activity: raw.activity, activityStartedLate: raw.activityStartedLate,
    approval: raw.approval ?? null, allowedCreations: raw.allowedCreations ?? [],
    ...(binding.code === "satis.teklif" ? { salesRelations: {
      requestId: str(entity.salesRequestId), requestCode: str(entity.salesRequestCode),
      orderId: str(entity.salesOrderId), orderCode: str(entity.salesOrderCode),
    } } : binding.code === "satis.siparis" ? { salesRelations: { quoteId: str(entity.quoteId), quoteCode: str(entity.quoteCode) } } : {}),
    ...(binding.code === "satinalma.siparis" && Array.isArray(entity.receipts) ? { purchaseReceipts: entity.receipts } : {}),
  };
}

const PROFILE_OPERATION = "satinalma.faturaGirisi.mevzuatProfilleri";
export const SALES_INVOICE_CUSTOMERS_OPERATION = "satis.fatura.aktifMusteriler";

/** Seçim alanlarının liste uçları (modelin `optionsOperation` kodları). */
export const OPTION_ROUTES: Record<string, string> = {
  "cari.listele": "/api/customers",
  "disTicaret.cariFiltresi": "/api/customers?type=Customer%2CSupplier%2CBoth%2CDealer",
  // Request history can belong to an inactive customer; filtering does not assign them to a new record.
  "satis.talep.musteriFiltresi": "/api/customers?type=Customer%2CBoth",
  [SALES_INVOICE_CUSTOMERS_OPERATION]: "/api/customers?status=Active&type=Customer%2CBoth%2CDealer",
  "stok.kart.listele": "/api/stock/items",
  "ik.personel.listele": "/api/hr/employees",
  "satinalma.malKabul.tedarikciler": "/api/purchasing/receipts/suppliers",
  "satinalma.faturaTaslagi.tedarikciler": "/api/purchasing/standalone-invoices/suppliers",
  "satinalma.faturaTaslagi.giderHesaplari": "/api/finance/general-ledger/accounts?statementSection=Expense&activeOnly=true",
  "depo.listele": "/api/warehouses",
  "proje.listele": "/api/projects/lookup",
  "satinalma.faturaGirisi.mevzuatProfilleri": "/api/finance/general-ledger/rule-profiles",
};

export const loadDocumentModel = (code: string, token?: string) => api<DocumentModel>(`/api/document-models/${encodeURIComponent(code)}`, token);
export const loadDocument = async (binding: DocumentBinding, id: string, token?: string) => {
  if (binding.invoiceDraft) {
    try { return normalizeDocument(binding, await api<RawDocument>(`/api/purchasing/standalone-invoices/${encodeURIComponent(id)}/document`, token)); }
    catch (failure) {
      if ((failure as { status?: number }).status !== 404) throw failure;
      return normalizeDocument(binding, await api<RawDocument>(`/api/purchasing/invoices/${encodeURIComponent(id)}/document`, token));
    }
  }
  return normalizeDocument(binding, await api<RawDocument>(binding.documentRoute?.(id) ?? `${binding.base}/${encodeURIComponent(id)}/document`, token));
};
export const loadSampleDocument = async (binding: DocumentBinding, state: string, token?: string) =>
  normalizeDocument(binding, await api<RawDocument>(`/api/document-models/${encodeURIComponent(binding.code)}/sample?state=${encodeURIComponent(state)}`, token));
export const loadCustomFieldDefinitions = (binding: DocumentBinding, token?: string) => binding.customFieldRoute === null || binding.customFields === false ? Promise.resolve([] as CustomFieldDefinition[])
  : api<CustomFieldDefinition[]>(binding.customFieldRoute ?? `${binding.base}/custom-fields`, token);

export const fillLine = (code: string, field: string, value: string, token?: string) =>
  api<{ values: Record<string, unknown> }>(`/api/document-models/${encodeURIComponent(code)}/fill`, token,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ field, value }) });

export const previewDocument = async (binding: DocumentBinding, body: Record<string, unknown>, token: string | undefined, signal: AbortSignal): Promise<OrderPreview> => {
  if (!binding.calculateRoute) return api<OrderPreview>(`${binding.base}/preview`, token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const result = await api<DocumentAmounts>(binding.calculateRoute, token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  return { ...result, lines: [], taxes: result.vat.map((row) => ({ code: "VAT", name: `KDV %${row.rate}`, rate: row.rate, treatment: "Taxable", taxableAmount: row.taxableAmount, amount: row.amount })) };
};

export const saveDocument = (binding: DocumentBinding, id: string | null, body: Record<string, unknown>, token?: string,
  acceptsToken?: (token: string | undefined) => boolean) => {
  if (id && binding.kind === "inventory-transfer") return Promise.reject(new Error("Kaydedilmiş transfer salt okunurdur."));
  const base = binding.writeBase ?? binding.base;
  const url = id ? `${base}/${encodeURIComponent(id)}` : base;
  const init = { method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  return acceptsToken ? api<{ id: string }>(url, token, init, acceptsToken) : api<{ id: string }>(url, token, init);
};

export const runTransition = (binding: DocumentBinding, id: string, code: string, reason: string | null, token?: string) => {
  const base = binding.invoiceDraft && code === "iptal" ? "/api/purchasing/invoices" : (binding.transitionBases?.[code] ?? binding.base);
  return api<unknown>(`${base}/${encodeURIComponent(id)}/${binding.transitionRoutes[code] ?? code}`, token,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID(), reason, ...(binding.kind === "inventory-transfer" ? { confirmation: true } : {}) }) });
};
/** Belgeden belge: modelin eylemini çağırır (var olan ERP işlemi); yaratılan belgenin kimliğini döner. */
export const runCreation = (binding: DocumentBinding, id: string, code: string, token?: string, extra?: Record<string, unknown>) =>
  api<{ id: string }>(`${binding.base}/${encodeURIComponent(id)}/${binding.creationRoutes[code] ?? code}`, token,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID(), ...extra }) });

export const DOCUMENT_LOOKUP_PAGE_SIZE = 20;

export async function searchOptionsPage(operation: string, text: string, page: number, token?: string): Promise<{ rows: LookupRow[]; totalCount?: number }> {
  const route = OPTION_ROUTES[operation];
  if (!route) return { rows: [] };
  const result = await api<{ items?: LookupRow[]; totalCount?: number } | LookupRow[]>(
    `${route}${route.includes("?") ? "&" : "?"}q=${encodeURIComponent(text)}&page=${page}&pageSize=${DOCUMENT_LOOKUP_PAGE_SIZE}`, token);
  return Array.isArray(result) ? { rows: result } : { rows: result.items ?? [], totalCount: result.totalCount };
}

export async function searchOptions(operation: string, text: string, token?: string): Promise<LookupRow[]> {
  const { rows } = await searchOptionsPage(operation, text, 1, token);
  // Tax profiles are selected by code; filter the unsearched server list locally.
  if (operation === PROFILE_OPERATION) {
    const needle = text.trim().toLocaleLowerCase("tr-TR");
    return (rows as unknown as { profileCode: string; name: string }[]).filter((r) => !needle || `${r.profileCode} ${r.name}`.toLocaleLowerCase("tr-TR").includes(needle))
      .map((r) => ({ id: r.profileCode, code: r.profileCode, name: r.name }));
  }
  // Depo ucu aramayı uygulamaz: liste burada süzülür.
  if (operation === "depo.listele") {
    const needle = text.trim().toLocaleLowerCase("tr-TR");
    return needle ? rows.filter((r) => lookupLabel(r).toLocaleLowerCase("tr-TR").includes(needle)) : rows;
  }
  return rows;
}

export const lookupLabel = (row: LookupRow) => [row.code, row.name ?? row.fullName].filter(Boolean).join(" · ");
