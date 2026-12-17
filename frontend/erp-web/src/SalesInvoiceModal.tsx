import { CommercePrintButton } from "./commerce-print/CommercePrintButton";
import { NativeSelectEmptyOption } from "./design/NativeSelectEmptyOption";
import React, { useEffect, useRef, useState } from "react";
import type * as AppTypes from "./erp-types";
import { api, localDateString } from "./erpApi";
import { setPageParams } from "./pageNavigation";
import { X } from "lucide-react";
import { FinanceStudioGrid } from "./FinanceStudioGrid";
import AdvancedDataGrid, { DocumentInputGrid } from "./AdvancedDataGrid";
import { PageDialog } from "./custom-page/PageDialog";
import { useSalesInvoiceDetailWidgetsHidden } from "./shell/workspaceWidgets";
import "./tenant-custom-page.css";
import "./sales/sales-invoice-record.css";
import { screenViewGridDefaults } from "./screenViewGridLayout";
import SearchableRecordPicker from "./SearchableRecordPicker";
import { financeGridDefaults } from "./financeCatalog";
import { confirmDialog } from "./confirmDialog";
import { DocumentSurface } from "./document-page/DocumentSurface";
import { PageCommandsSlot, documentOpenCommands } from "./commands/PageCommandsSlot";
import type { CommandSpec, PageCommands } from "./commands/types";
import { returnStatus, salesInvoiceStatus } from "./document-page/documentStatus";
import {
  DetailChain,
  DetailContext,
  DetailInfoGrid,
  DetailKeyValues,
  DetailLinesFooter,
  DetailLinesHead,
  DetailNotes,
  DetailSection,
  DetailTabs,
  formatAmount,
  formatDate,
  formatQuantity,
} from "./document-detail/DocumentDetailLayout";
import { SALES_DETAIL_HINTS, SalesFooterStatus, SalesInvoiceFlow, SalesLinesMeta, salesTotalRows, vatByRate } from "./sales/salesDocumentDetail";
type BuiltInScreenLayoutField = AppTypes.BuiltInScreenLayoutField;
type CustomerCollection = AppTypes.CustomerCollection;
type FinancialAccount = AppTypes.FinancialAccount;
type SalesInvoiceCustomFieldRevision = AppTypes.SalesInvoiceCustomFieldRevision;
type SalesInvoiceCustomFieldValue = AppTypes.SalesInvoiceCustomFieldValue;
type SalesInvoiceDetail = AppTypes.SalesInvoiceDetail;
type AccountingTaxBreakdownLine = AppTypes.AccountingTaxBreakdownLine;
type SalesReturnSummary = AppTypes.SalesReturnSummary;
type StockItemUnitConversion = AppTypes.StockItemUnitConversion;
type Warehouse = AppTypes.Warehouse;
type WarehouseLocationOption = AppTypes.WarehouseLocationOption;

function readInvoiceTaxBreakdown(value?: string): AccountingTaxBreakdownLine[] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed as AccountingTaxBreakdownLine[] : [];
  } catch { return []; }
}

export function SalesInvoiceModal({
  invoiceId,
  token,
  warehouses,
  onClose,
  onSaved,
  newCommand,
  onNavigate,
  initialTab = "information",
  initialAction,
}: {
  invoiceId: string;
  token: string;
  role: string;
  warehouses: Warehouse[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  /** The owning screen's Yeni while this detail holds the action bar. */
  newCommand?: CommandSpec;
  onNavigate?: (page: AppTypes.SalesPageKey) => void;
  /** The tab the detail opens on (Cari Hesap Hareketleri opens a collection's invoice on "transactions"). */
  initialTab?: "information" | "transactions";
  /** Optional explicit open intent from an invoice action; never opens a popup on the ordinary detail route. */
  initialAction?: "collection" | "return";
}) {
  const openRelated = (page: AppTypes.SalesPageKey, id: string | null | undefined) => {
    if (!id || !onNavigate) return;
    setPageParams(page, page === ("customer-create" as AppTypes.SalesPageKey) ? { customerId: id } : { id });
    onNavigate(page);
  };
  const [detailTab, setDetailTab] = useState<"information" | "transactions">(initialTab);
  const [transactionDialog, setTransactionDialog] = useState<"collection" | "return" | null>(null);
  const transactionOpener = useRef<HTMLElement | null>(null);
  const handledInitialAction = useRef<string | null>(null);
  const [invoice, setInvoice] = useState<SalesInvoiceDetail | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [collectionAmount, setCollectionAmount] = useState(""),
    [collectionDate, setCollectionDate] = useState(localDateString()),
    [paymentMethod, setPaymentMethod] =
      useState<CustomerCollection["paymentMethod"]>("Bank transfer"),
    [reference, setReference] = useState(""),
    [collectionRequestId, setCollectionRequestId] = useState(() =>
      crypto.randomUUID(),
    ),
    [returnWarehouseId, setReturnWarehouseId] = useState(""),
    [returnDate, setReturnDate] = useState(localDateString()),
    [returnQuantities, setReturnQuantities] = useState<Record<string, string>>(
      {},
    ),
    [returnRequestId, setReturnRequestId] = useState(() => crypto.randomUUID()),
    [returnUnits, setReturnUnits] = useState<
      Record<string, StockItemUnitConversion[]>
    >({}),
    [enteredReturnUnits, setEnteredReturnUnits] = useState<
      Record<string, string>
    >({}),
    [returnLocations, setReturnLocations] = useState<WarehouseLocationOption[]>(
      [],
    ),
    [returnLocationIds, setReturnLocationIds] = useState<
      Record<string, string>
    >({});
  const [detailScreenFields, setDetailScreenFields] = useState<
    BuiltInScreenLayoutField[]
  >([
    { key: "customerName", label: "Müşteri", visible: true, position: 0 },
    { key: "invoiceDate", label: "Fatura tarihi", visible: true, position: 1 },
    { key: "orderCode", label: "Sipariş", visible: true, position: 2 },
    { key: "deliveryCode", label: "İrsaliye", visible: true, position: 3 },
    { key: "currencyCode", label: "Döviz", visible: true, position: 4 },
    { key: "subtotal", label: "Ara toplam", visible: true, position: 5 },
    { key: "discountTotal", label: "İskonto", visible: true, position: 6 },
    { key: "taxTotal", label: "KDV", visible: true, position: 7 },
    { key: "grandTotal", label: "Genel toplam", visible: true, position: 8 },
    { key: "paidAmount", label: "Tahsil edilen", visible: true, position: 9 },
    {
      key: "returnedAmount",
      label: "İade edilen",
      visible: true,
      position: 10,
    },
    {
      key: "outstandingAmount",
      label: "Açık bakiye",
      visible: true,
      position: 11,
    },
    { key: "status", label: "Durum", visible: true, position: 12 },
    { key: "ledgerEntry", label: "Cari kaydı", visible: true, position: 13 },
  ]);
  const [paymentScreenFields, setPaymentScreenFields] = useState<
    BuiltInScreenLayoutField[]
  >([
    { key: "code", label: "Fiş no", visible: true, position: 0 },
    { key: "collectionDate", label: "Tarih", visible: true, position: 1 },
    { key: "paymentMethod", label: "Yöntem", visible: true, position: 2 },
    { key: "reference", label: "Referans", visible: true, position: 3 },
    { key: "amount", label: "Tutar", visible: true, position: 4 },
    { key: "status", label: "Durum", visible: true, position: 5 },
    { key: "createdAt", label: "Oluşturulma", visible: false, position: 6 },
    { key: "actions", label: "İşlemler", visible: true, position: 7, fixed: true },
  ]);
  const visiblePaymentFields = paymentScreenFields
    .filter((field) => field.key === "actions" || field.visible)
    .sort((a, b) =>
      a.key === "actions" ? 1 : b.key === "actions" ? -1 : a.position - b.position,
    );
  const [financeAccounts, setFinanceAccounts] = useState<FinancialAccount[]>(
      [],
    ),
    [financialAccountId, setFinancialAccountId] = useState("");
  const [customFieldValues, setCustomFieldValues] = useState<
      Record<string, string>
    >({}),
    [customFieldBusy, setCustomFieldBusy] = useState(false),
    [valueHistory, setValueHistory] = useState<
      SalesInvoiceCustomFieldRevision[]
    >([]),
    [historyField, setHistoryField] =
      useState<SalesInvoiceCustomFieldValue | null>(null);
  async function load() {
    setError("");
    try {
      const item = await api<SalesInvoiceDetail>(
        `/api/sales/invoices/${invoiceId}`,
        token,
      );
      setInvoice(item);
      setCollectionAmount(
        item.outstandingAmount > 0 ? String(item.outstandingAmount) : "",
      );
      setCustomFieldValues(
        Object.fromEntries(
          (item.customFields || []).map((field) => [field.code, field.value]),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
    void api<FinancialAccount[]>("/api/finance/accounts", token)
      .then(setFinanceAccounts)
      .catch((e) => setError((e as Error).message));
  }, [invoiceId, token]);
  useEffect(() => {
    let active = true;
    void api<{ fields: BuiltInScreenLayoutField[] }>(
      "/api/screen-views/sales-invoice-details/active",
      token,
    )
      .then((view) => {
        if (active && view.fields?.length) setDetailScreenFields(view.fields);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);
  useEffect(() => {
    if (detailTab !== "transactions") return;
    let active = true;
    void api<{ fields: BuiltInScreenLayoutField[] }>(
      "/api/screen-views/sales-invoice-payments/active",
      token,
    )
      .then((view) => {
        if (active && view.fields?.length) setPaymentScreenFields(view.fields);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, detailTab]);
  function invoiceDetailValue(field: BuiltInScreenLayoutField) {
    if (!invoice) return "";
    const amount = (value: number) =>
      `${value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${invoice.currencyCode}`;
    switch (field.key) {
      case "customerName":
        return invoice.customerName;
      case "invoiceDate":
        return invoice.invoiceDate;
      case "orderCode":
        return invoice.orderCode;
      case "deliveryCode":
        return invoice.deliveryCode;
      case "currencyCode":
        return invoice.currencyCode;
      case "subtotal":
        return amount(invoice.subtotal);
      case "discountTotal":
        return amount(invoice.discountTotal);
      case "taxTotal":
        return amount(invoice.taxTotal);
      case "grandTotal":
        return amount(invoice.grandTotal);
      case "paidAmount":
        return amount(invoice.paidAmount);
      case "returnedAmount":
        return amount(invoice.returnedAmount);
      case "outstandingAmount":
        return amount(invoice.outstandingAmount);
      case "status":
        return invoice.status === "Posted" ? "Kesildi" : "İptal";
      case "ledgerEntry":
        return invoice.ledgerEntryId
          ? "Cari borç kaydı oluşturuldu"
          : "Cari hareketi yok";
      default:
        return "";
    }
  }
  useEffect(() => {
    if (!invoice) return;
    let active = true;
    void Promise.all(
      invoice.lines.map(async (line) => {
        const result = await api<{ conversions: StockItemUnitConversion[] }>(
          `/api/stock/items/${line.stockItemId}/units`,
          token,
        );
        return [line.id, result.conversions] as const;
      }),
    )
      .then((rows) => {
        if (active) {
          setReturnUnits(Object.fromEntries(rows));
          setEnteredReturnUnits(
            Object.fromEntries(
              invoice.lines.map((line) => [line.id, line.unitCode]),
            ),
          );
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [invoice?.id, token]);
  const eligibleAccounts = financeAccounts.filter(
    (a) =>
      a.isActive &&
      a.currencyCode === invoice?.currencyCode &&
      a.type === (paymentMethod === "Cash" ? "Cash" : "Bank"),
  );
  async function saveInvoiceCustomFields(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice) return;
    setCustomFieldBusy(true);
    setError("");
    setNotice("");
    try {
      const values = await api<SalesInvoiceCustomFieldValue[]>(
        `/api/sales/invoices/${invoice.id}/custom-fields`,
        token,
        { method: "PUT", body: JSON.stringify({ values: customFieldValues }) },
      );
      setCustomFieldValues(
        Object.fromEntries(values.map((field) => [field.code, field.value])),
      );
      setInvoice((current) =>
        current ? { ...current, customFields: values } : current,
      );
      setNotice("Satış faturası özel alanları kaydedildi.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCustomFieldBusy(false);
    }
  }
  async function loadInvoiceFieldHistory(field: SalesInvoiceCustomFieldValue) {
    if (!invoice) return;
    setHistoryField(field);
    setCustomFieldBusy(true);
    try {
      setValueHistory(
        await api<SalesInvoiceCustomFieldRevision[]>(
          `/api/sales/invoices/${invoice.id}/custom-fields/${field.definitionId}/history`,
          token,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCustomFieldBusy(false);
    }
  }
  async function restoreInvoiceFieldValue(
    revision: SalesInvoiceCustomFieldRevision,
  ) {
    if (
      !invoice ||
      !historyField ||
      !(await confirmDialog({
        title: "Önceki değere dönülsün mü?",
        message: `${historyField.label} alanı ${new Date(revision.createdAt).toLocaleString("tr-TR")} tarihindeki önceki değere döndürülecek.`,
        tone: "warning",
        confirmLabel: "Geri yükle",
      }))
    )
      return;
    setCustomFieldBusy(true);
    setError("");
    try {
      await api(
        `/api/sales/invoices/${invoice.id}/custom-fields/${revision.definitionId}/history/${revision.id}/restore`,
        token,
        { method: "POST", body: JSON.stringify({ confirmation: true }) },
      );
      setNotice("Fatura alanı değeri geçmişten geri yüklendi.");
      await load();
      if (historyField) await loadInvoiceFieldHistory(historyField);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCustomFieldBusy(false);
    }
  }
  async function createCollection(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api<CustomerCollection>(
        `/api/sales/invoices/${invoiceId}/collections`,
        token,
        {
          method: "POST",
          body: JSON.stringify({
            requestId: collectionRequestId,
            collectionDate,
            amount: Number(collectionAmount),
            paymentMethod,
            reference: reference || null,
            financialAccountId:
              paymentMethod === "Cash" || paymentMethod === "Bank transfer"
                ? financialAccountId
                : null,
          }),
        },
      );
      setCollectionRequestId(crypto.randomUUID());
      setReference("");
      setTransactionDialog(null);
      setNotice("Tahsilat kaydedildi ve fatura bakiyesine mahsup edildi.");
      await onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function voidCollection(item: CustomerCollection) {
    if (
      !(await confirmDialog({
        title: "Tahsilat iptal edilsin mi?",
        message: `${item.code} tahsilatı iptal edilecek. Cari alacak ters kayıtla geri alınacak.`,
        tone: "danger",
        confirmLabel: "İptal et",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/api/customer-collections/${item.id}/void`, token, {
        method: "POST",
      });
      setNotice("Tahsilat iptal edildi; fatura bakiyesi yeniden açıldı.");
      await onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function loadReturnLocations(warehouseId: string) {
    if (!warehouseId) {
      setReturnLocations([]);
      setReturnLocationIds({});
      return;
    }
    setReturnLocationIds({});
    try {
      setReturnLocations(
        (
          await api<WarehouseLocationOption[]>(
            `/api/warehouses/${warehouseId}/locations`,
            token,
          )
        ).filter((location) => location.isActive),
      );
      setReturnLocationIds({});
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function createReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const lines = invoice.lines
        .map((line) => ({
          salesInvoiceLineId: line.id,
          quantity: Number(returnQuantities[line.id] || 0),
          unitCode: enteredReturnUnits[line.id] || line.unitCode,
          storageLocationId: returnLocationIds[line.id] || null,
        }))
        .filter((line) => line.quantity > 0);
      if (!lines.length)
        throw new Error("En az bir fatura satırı için iade miktarı girin.");
      if (!returnWarehouseId)
        throw new Error("İade ürünlerinin alınacağı depoyu seçin.");
      await api<SalesReturnSummary>(
        `/api/sales/invoices/${invoiceId}/returns`,
        token,
        {
          method: "POST",
          body: JSON.stringify({
            requestId: returnRequestId,
            warehouseId: returnWarehouseId,
            returnDate,
            lines,
          }),
        },
      );
      setReturnRequestId(crypto.randomUUID());
      setReturnQuantities({});
      setReturnLocationIds({});
      setTransactionDialog(null);
      setNotice(
        "Satış iadesi kaydedildi; stok girişi ve cari alacak oluşturuldu.",
      );
      await onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function voidReturn(item: SalesReturnSummary) {
    if (
      !(await confirmDialog({
        title: "İade iptal edilsin mi?",
        message: `${item.code} iadesi iptal edilecek. Stok ve cari hareketleri ters kaydedilecek.`,
        tone: "danger",
        confirmLabel: "İptal et",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/api/sales/returns/${item.id}/void`, token, {
        method: "POST",
      });
      setNotice(
        "Satış iadesi iptal edildi; stok ve cari kayıtları ters hareketle korundu.",
      );
      await onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function voidInvoice() {
    if (
      !(await confirmDialog({
        title: "Fatura iptal edilsin mi?",
        message: `${invoice?.code} faturası iptal edilecek. Cari borç ters hareketle kapatılacak.`,
        tone: "danger",
        confirmLabel: "Faturayı iptal et",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/api/sales/invoices/${invoiceId}/void`, token, {
        method: "POST",
      });
      setNotice("Fatura iptal edildi; cari borç ters kayıtla kapatıldı.");
      await onSaved();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const returnedByLine = new Map<string, number>();
  for (const item of invoice?.returns || [])
    if (item.status === "Posted")
      for (const line of item.lines)
        returnedByLine.set(
          line.salesInvoiceLineId,
          (returnedByLine.get(line.salesInvoiceLineId) || 0) + line.quantity,
        );
  const canOpenCollection = invoice?.status === "Posted" && invoice.outstandingAmount > 0;
  const canOpenReturn = invoice?.status === "Posted" && invoice.lines.some((line) => line.quantity > (returnedByLine.get(line.id) || 0));
  const loadedInvoiceId = invoice?.id;
  useEffect(() => {
    if (!initialAction || loadedInvoiceId !== invoiceId) return;
    const intent = invoiceId + ":" + initialAction;
    if (handledInitialAction.current === intent) return;
    handledInitialAction.current = intent;
    if (initialAction === "collection" ? !canOpenCollection : !canOpenReturn) return;
    setDetailTab("transactions");
    setTransactionDialog(initialAction);
  }, [canOpenCollection, canOpenReturn, initialAction, invoiceId, loadedInvoiceId]);
  // Action bar while the invoice is open: a posted (kesilmiş) invoice is cancelled, never deleted.
  const commands: PageCommands = documentOpenCommands(() => load());
  if (newCommand) commands.new = newCommand;
  if (invoice?.status === "Posted") {
    const blocked = invoice.paidAmount > 0 || invoice.returnedAmount > 0;
    commands.delete = { disabledReason: "Kesilmiş belge silinemez — İşlemler › Faturayı iptal et" };
    commands.more = [
      {
        id: "invoice-void",
        label: "Faturayı iptal et",
        disabledReason: busy ? "İptal ediliyor…" : blocked ? "Önce tahsilat ve iadeleri iptal edin." : undefined,
        run: () => voidInvoice(),
      },
    ];
  }
  const money = (value: number) => formatAmount(value, invoice?.currencyCode);
  // KDV by rate from the server line amounts: a line's VAT is its VAT breakdown entry when it has one, else its tax.
  // With additional or withholding taxes the lines do not add up to the stored tax total and no breakdown is shown.
  const vat = invoice
    ? vatByRate(
        invoice.lines.map((line) => ({
          vatPercent: line.vatPercent,
          taxable: line.lineSubtotal - line.discountAmount,
          vat: readInvoiceTaxBreakdown(line.taxBreakdownJson).find((tax) => tax.code === "VAT" || tax.code === "KDV")?.amount ?? line.taxAmount,
        })),
        { taxable: invoice.subtotal - invoice.discountTotal, vat: invoice.taxTotal },
      )
    : null;
  const profileTaxRows = invoice
    ? readInvoiceTaxBreakdown(invoice.taxBreakdownJson)
        .filter((tax) => tax.code !== "VAT" && tax.code !== "KDV")
        .map((tax, index) => ({
          key: `tax-${tax.code}-${index}`,
          label: `${tax.name} %${tax.rate} · ${tax.treatment === "Withholding" ? "Tevkifat" : "Ek vergi"}`,
          value: tax.treatment === "Withholding" ? `−${money(tax.amount)}` : money(tax.amount),
          ...(tax.treatment === "Withholding" ? { emphasis: "negative" as const } : {}),
        }))
    : [];
  const eDocument =
    invoice &&
    (invoice.eDocumentScenario || invoice.eDocumentRecipientAlias || invoice.eCommercePurchaseUrl || invoice.deliveryCarrierName || invoice.eCommercePaymentMeans || invoice.eCommercePaymentType)
      ? [
          `E-belge ${invoice.eDocumentScenario || "senaryo yok"} · ${invoice.eDocumentTypeCode || "tür yok"}`,
          invoice.eDocumentRecipientAlias ? ` · Alıcı etiketi ${invoice.eDocumentRecipientAlias}` : "",
          invoice.eCommercePurchaseUrl ? ` · Satın alma ${invoice.eCommercePurchaseUrl}` : "",
          invoice.eCommercePaymentAgentName ? ` · Ödeme aracısı ${invoice.eCommercePaymentAgentName}` : "",
          invoice.eCommercePaymentType ? ` · Ödeme türü ${invoice.eCommercePaymentType}` : "",
          invoice.eCommercePaymentMeans ? ` · Yöntem ${invoice.eCommercePaymentMeans}` : "",
          invoice.eCommercePaymentDate ? ` · Ödeme ${invoice.eCommercePaymentDate}` : "",
          invoice.eCommercePaymentDueDate ? ` · Son ödeme ${invoice.eCommercePaymentDueDate}` : "",
          invoice.deliveryCarrierName ? ` · Taşıyıcı ${invoice.deliveryCarrierName}` : "",
          invoice.deliverySentAt ? ` · Sevk ${invoice.deliverySentAt}` : "",
        ].join("")
      : null;
  useSalesInvoiceDetailWidgetsHidden(invoiceId);
  const collectionFormId = "sales-invoice-collection-" + invoiceId;
  const returnFormId = "sales-invoice-return-" + invoiceId;
  const openTransaction = (kind: "collection" | "return", opener: HTMLElement) => {
    transactionOpener.current = opener;
    setError("");
    setTransactionDialog(kind);
  };
  const closeTransaction = () => {
    if (busy) return;
    setError("");
    setTransactionDialog(null);
  };
  const submitTransaction = (id: string) => {
    const form = document.getElementById(id);
    if (form instanceof HTMLFormElement) form.requestSubmit();
  };
  return (
    <DocumentSurface
      headerActions={invoice && <CommercePrintButton token={token} kind="sales-invoice" data={invoice} canManage={role === "TenantAdmin"} />}
      variant="detail"
      className="sales-invoice-record"
      compactHeading
      title="Satış faturası"
      code={invoice?.code}
      subtitle={invoice ? invoice.customerName : "Yükleniyor…"}
      status={invoice ? salesInvoiceStatus(invoice.status) : undefined}
      meta={
        invoice && (
          <>
            <span>{formatDate(invoice.invoiceDate)}</span>
            {invoice.invoiceType && <span>{invoice.invoiceType === "Retail" ? "Perakende · KDV dâhil" : "Toptan · KDV hariç"}</span>}
            {invoice.accountingProfileCode && <span className="doc-tax-profile">Mevzuat: {invoice.accountingProfileCode}</span>}
          </>
        )
      }
      statusFlow={invoice?.status === "Voided" ? <SalesInvoiceFlow status={invoice.status} /> : undefined}
      onClose={onClose}
      aside={
        invoice && (
          <>
            <DetailContext title="Belge zinciri">
              <DetailChain
                items={[
                  ...(invoice.orderCode ? [{ key: "order", code: invoice.orderCode, label: "Satış siparişi", onOpen: () => openRelated("sales-order-document", invoice.orderId) }] : []),
                  ...(invoice.deliveryCode ? [{ key: "delivery", code: invoice.deliveryCode, label: "Satış irsaliyesi", onOpen: () => openRelated("sales-delivery-document", invoice.deliveryId) }] : []),
                  { key: "self", code: invoice.code, label: "Bu fatura", kind: "Satış faturası", current: true, status: salesInvoiceStatus(invoice.status) },
                  ...invoice.returns.map((item) => ({
                    key: `return-${item.id}`,
                    code: item.code,
                    label: "Satış iadesi",
                    meta: formatDate(item.returnDate),
                    status: returnStatus(item.status),
                  })),
                ]}
              />
            </DetailContext>
            <DetailContext title="Ödeme durumu" hint={invoice.currencyCode}>
              <DetailKeyValues
                items={[
                  { label: "Tahsil edilen", value: money(invoice.paidAmount) },
                  { label: "İade edilen", value: money(invoice.returnedAmount) },
                  { label: "Açık bakiye", value: money(invoice.outstandingAmount) },
                ]}
              />
            </DetailContext>
            <DetailContext title="Cari" hint={invoice.customerTaxNumber || undefined}>
              <DetailKeyValues items={[{ label: "Unvan", value: <button type="button" className="dd-related-link" onClick={() => openRelated("customer-create" as AppTypes.SalesPageKey, invoice.customerId)}>{invoice.customerName}</button> }]} />
            </DetailContext>
          </>
        )
      }
      hints={SALES_DETAIL_HINTS}
      footerStatus={invoice && <SalesFooterStatus lines={invoice.lines.length} total={money(invoice.grandTotal)} />}
    >
        <PageCommandsSlot commands={commands} />
        {error && !transactionDialog && (
          <div className="alert inline-alert">
            {error}
            <button onClick={() => setError("")}>
              <X size={15} />
            </button>
          </div>
        )}
        {notice && (
          <div className="notice">
            {notice}
            <button onClick={() => setNotice("")}>
              <X size={15} />
            </button>
          </div>
        )}
        {!invoice && <div className="dd-loading">Fatura yükleniyor…</div>}
        {invoice && (
          <>
            <DetailTabs<"information" | "transactions">
              label="Fatura detay bölümleri"
              value={detailTab}
              onChange={setDetailTab}
              tabs={[
                { key: "information", label: "Fatura Bilgileri" },
                { key: "transactions", label: "Tahsilat ve İadeler", count: invoice.collections.length + invoice.returns.length },
              ]}
            />
            {detailTab === "information" && <>
            <div className="dd-box">
              <DetailInfoGrid
                label="Belge bilgileri"
                items={[
                  ...[...detailScreenFields]
                    .filter((field) => field.visible && !["grandTotal", "paidAmount", "outstandingAmount", "status"].includes(field.key))
                    .sort((a, b) => {
                      const standardOrder: Record<string, number> = { customerName: 0, invoiceDate: 1, dueDate: 2, currencyCode: 3 };
                      const aOrder = standardOrder[a.key] ?? 4 + a.position;
                      const bOrder = standardOrder[b.key] ?? 4 + b.position;
                      return aOrder - bOrder;
                    })
                    .map((field) => ({
                      key: field.key,
                      label: field.label,
                      // Same day format as the header meta (the tenant field mapper returns the ISO date).
                      value: field.key === "invoiceDate" ? formatDate(invoice.invoiceDate) : invoiceDetailValue(field) || "—",
                    })),
                  ...(eDocument ? [{ key: "eDocument", label: "E-belge", value: eDocument }] : []),
                ]}
              />
            </div>
            <div className="dd-box">
              <DetailLinesHead title="Satırlar" meta={<SalesLinesMeta lines={invoice.lines.length} extra={invoice.currencyCode} />} />
              <div className="dd-lines-wrap tenant-page-embedded-grid invoice-lines-no-tools">
                <AdvancedDataGrid className="dd-lines" hideSearch hideFilters embedded workspaceSettings selectable initialColumnWidths={[48,272,92,110,97,102,120]} minimumColumnWidths={[44,190,82,102,94,90,110]} clientWorkspaceFooter={{}} fixedPageSize={25} hideColumnChooser hideExport hideExportCommand hidePivot enableRowSelection={false} gridId="sales-invoice-document-lines" key={invoice.id} aria-label="Fatura satırları">
                  <thead>
                    <tr>
                      <th className="dd-ix">#</th>
                      <th>Stok</th>
                      <th className="dd-num">Miktar</th>
                      <th className="dd-num">Birim fiyat</th>
                      <th className="dd-num">İskonto</th>
                      <th className="dd-num">KDV</th>
                      <th className="dd-num">Toplam</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.lines.map((line, index) => (
                      <tr key={line.id ?? line.orderLineNumber}>
                        <td className="dd-ix">{index + 1}</td>
                        <td className="dd-stock" title={line.stockName}>
                          <b>{line.stockCode}</b>
                          <small>{line.stockName}</small>
                        </td>
                        <td className="dd-num">
                          {formatQuantity(line.quantity)} {line.unitCode}
                        </td>
                        <td className="dd-num">
                          {line.unitPrice.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                        </td>
                        <td className="dd-num">
                          {formatAmount(line.discountAmount)}
                          <small>%{line.discountPercent}</small>
                        </td>
                        <td className="dd-num">
                          {formatAmount(line.taxAmount)}
                          <small>%{line.vatPercent}</small>
                        </td>
                        <td data-grid-sort-value={line.lineTotal} className="dd-num">{formatAmount(line.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </AdvancedDataGrid>
              </div>
              <DetailLinesFooter
                label="Fatura toplamları"
                aside={invoice.notes ? <DetailNotes items={[{ label: "Fatura notu", value: invoice.notes }]} /> : undefined}
                totals={[
                  ...salesTotalRows(invoice, money, vat).flatMap((row) => row.key === "grand" ? [...profileTaxRows, row] : [row]),
                  { key: "paid", label: "Tahsil edilen", value: money(invoice.paidAmount), emphasis: "muted" },
                  { key: "outstanding", label: "Açık bakiye", value: money(invoice.outstandingAmount), emphasis: "muted" },
                ]}
              />
            </div>
            {invoice?.customFields?.length > 0 && (
                <section className="panel invoice-custom-fields">
                  <div className="panel-heading">
                    <div>
                      <b>Özel alanlar</b>
                    </div>
                  </div>
                    <form onSubmit={saveInvoiceCustomFields}>
                      <div className="form-two">
                        {invoice.customFields.map((field) => (
                          <label key={field.definitionId}>
                            {field.label}
                            {field.isRequired ? " *" : ""}
                            {invoice.status !== "Posted" ? (
                              <span>{field.value || "—"}</span>
                            ) : field.dataType === "Boolean" ? (
                              <select
                                required={field.isRequired}
                                disabled={
                                  customFieldBusy || invoice.status !== "Posted"
                                }
                                value={customFieldValues[field.code] || ""}
                                onChange={(e) =>
                                  setCustomFieldValues((current) => ({
                                    ...current,
                                    [field.code]: e.target.value,
                                  }))
                                }
                              >
                                <NativeSelectEmptyOption value={customFieldValues[field.code] || ""} required={field.isRequired}>Seçin</NativeSelectEmptyOption>
                                <option value="true">Evet</option>
                                <option value="false">Hayır</option>
                              </select>
                            ) : (
                              <input
                                type={
                                  field.dataType === "Decimal"
                                    ? "number"
                                    : field.dataType === "Date"
                                      ? "date"
                                      : "text"
                                }
                                step={
                                  field.dataType === "Decimal"
                                    ? "any"
                                    : undefined
                                }
                                maxLength={
                                  field.dataType === "Text"
                                    ? field.maxLength
                                    : undefined
                                }
                                required={field.isRequired}
                                disabled={
                                  customFieldBusy || invoice.status !== "Posted"
                                }
                                value={customFieldValues[field.code] || ""}
                                onChange={(e) =>
                                  setCustomFieldValues((current) => ({
                                    ...current,
                                    [field.code]: e.target.value,
                                  }))
                                }
                              />
                            )}
                            <span className="invoice-field-actions">
                              <button
                                type="button"
                                className="row-action"
                                disabled={customFieldBusy}
                                onClick={() =>
                                  void loadInvoiceFieldHistory(field)
                                }
                              >
                                Geçmiş
                              </button>
                            </span>
                          </label>
                        ))}
                      </div>
                      {invoice.status === "Posted" && (
                        <div className="modal-foot">
                          <span>
                            Alan değerleri sürüm geçmişiyle kaydedilir; finansal
                            tutarlar değişmez.
                          </span>
                          <button
                            className="primary"
                            disabled={customFieldBusy}
                          >
                            Değerleri kaydet
                          </button>
                        </div>
                      )}
                    </form>
                </section>
              )}
            {historyField && (
              <section className="panel invoice-field-history">
                <div className="panel-heading">
                  <div>
                    <b>{historyField.label} · değer geçmişi</b>
                    <small>Son 50 denetlenebilir kayıt</small>
                  </div>
                  <button
                    type="button"
                    className="secondary small-button"
                    onClick={() => {
                      setHistoryField(null);
                      setValueHistory([]);
                    }}
                  >
                    Kapat
                  </button>
                </div>
                {valueHistory.map((revision) => (
                  <article className="request-row" key={revision.id}>
                    <div className="request-info">
                      <b>
                        {revision.newValue ?? "Boş değer"}
                      </b>
                      <small>
                        {new Date(revision.createdAt).toLocaleString("tr-TR")} ·
                        Önceki: {revision.previousValue ?? "—"}
                      </small>
                    </div>
                    {invoice?.status === "Posted" && (
                      <button
                        type="button"
                        className="row-action"
                        disabled={customFieldBusy}
                        onClick={() => void restoreInvoiceFieldValue(revision)}
                      >
                        Öncekine döndür
                      </button>
                    )}
                  </article>
                ))}
                {valueHistory.length === 0 && (
                  <div className="empty-small">Henüz değer geçmişi yok.</div>
                )}
              </section>
            )}
            </>}
            {detailTab === "transactions" && <>
            <DetailSection
              title="Tahsilatlar"
              count={invoice.collections.length}
              actions={canOpenCollection
                ? <button type="button" className="secondary" disabled={busy} onClick={(event) => openTransaction("collection", event.currentTarget)}>Tahsilat ekle</button> : undefined}
              description={
                <>
                  {invoice.paidAmount.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                  })}{" "}
                  {invoice.currencyCode} mahsup edildi
                </>
              }
            >
            <div className="invoice-collections-wrap tenant-page-embedded-grid">
              <AdvancedDataGrid
                className="customer-table"
                aria-label="Fatura tahsilatları"
                gridId="sales-invoice-payments" embedded workspaceSettings selectable
                {...screenViewGridDefaults(visiblePaymentFields)}
                clientWorkspaceFooter={{}} fixedPageSize={25} hideColumnChooser
                hideSearch hidePivot hideExport hideExportCommand
                enableRowSelection={false}
              >
                <thead>
                  <tr>
                    {visiblePaymentFields.map((field) => (
                      <th key={field.key}>{field.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {invoice.collections.map((item) => (
                    <tr key={item.id}>
                      {visiblePaymentFields.map((field) => (
                        <td key={field.key}>
                          {field.key === "code" ? (
                            <span className="customer-code">{item.code}</span>
                          ) : field.key === "collectionDate" ? (
                            item.collectionDate.split("-").reverse().join(".")
                          ) : field.key === "paymentMethod" ? (
                            item.paymentMethod === "Bank transfer"
                              ? "Havale"
                              : item.paymentMethod === "Cash"
                                ? "Nakit"
                                : item.paymentMethod === "Card"
                                  ? "Kart"
                                  : "Çek"
                          ) : field.key === "reference" ? (
                            item.reference || "—"
                          ) : field.key === "amount" ? (
                            <>
                              {item.amount.toLocaleString("tr-TR", {
                                minimumFractionDigits: 2,
                              })}{" "}
                              {item.currencyCode}
                            </>
                          ) : field.key === "status" ? (
                            <span
                              className={`quote-status ${item.status === "Posted" ? "accepted" : "rejected"}`}
                            >
                              {item.status === "Posted" ? "Alındı" : "İptal"}
                            </span>
                          ) : field.key === "createdAt" ? (
                            new Date(item.createdAt).toLocaleString("tr-TR")
                          ) : field.key === "actions" ? (
                            item.status === "Posted" && (
                              <button
                                className="row-action danger-action"
                                disabled={busy}
                                onClick={() => void voidCollection(item)}
                              >
                                İptal et
                              </button>
                            )
                          ) : null}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {invoice.collections.length === 0 && (
                    <tr>
                      <td colSpan={Math.max(visiblePaymentFields.length, 1)} className="table-empty">
                        Henüz tahsilat kaydı yok.
                      </td>
                    </tr>
                  )}
                </tbody>
              </AdvancedDataGrid>
            </div>
            </DetailSection>
            <PageDialog id={collectionFormId + "-dialog"} title="Tahsilat ekle" presentation="dialog" size="md"
              open={transactionDialog === "collection"} onClose={closeTransaction} returnFocus={transactionOpener.current}
              trapFocus saveInDialogOnly className="invoice-transaction-dialog"
              status={error ? { tone: "error", text: error } : null}
              save={{ label: "Tahsilat kaydet", busy,
                disabledReason: (paymentMethod === "Cash" || paymentMethod === "Bank transfer") && !eligibleAccounts.length ? "Bu dövizde aktif hesap yok." : undefined,
                run: () => submitTransaction(collectionFormId) }}
              ids={["collection"]} renderOwned={() => (
              <form
                id={collectionFormId}
                onSubmit={createCollection}
                className="collection-form invoice-collection-form"
              >
                <div className="form-two">
                  <label>
                    Tahsilat tarihi
                    <input
                      type="date"
                      value={collectionDate}
                      onChange={(e) => setCollectionDate(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Tutar ({invoice.currencyCode})
                    <input
                      type="number"
                      min="0.01"
                      max={invoice.outstandingAmount}
                      step="0.01"
                      value={collectionAmount}
                      onChange={(e) => setCollectionAmount(e.target.value)}
                      required
                    />
                  </label>
                </div>
                <div className="form-two">
                  <label>
                    Ödeme yöntemi
                    <select
                      value={paymentMethod}
                      onChange={(e) => {
                        setPaymentMethod(
                          e.target.value as CustomerCollection["paymentMethod"],
                        );
                        setFinancialAccountId("");
                      }}
                    >
                      <option value="Bank transfer">Havale / EFT</option>
                      <option value="Cash">Nakit</option>
                      <option value="Card">Kart</option>
                      <option value="Check">Çek</option>
                    </select>
                  </label>
                  <label>
                    Referans{" "}
                    <span className="optional-label">İsteğe bağlı</span>
                    <input
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      maxLength={100}
                      placeholder="Dekont veya işlem numarası"
                    />
                  </label>
                </div>
                {(paymentMethod === "Cash" ||
                  paymentMethod === "Bank transfer") && (
                  <div className="form-two">
                    <label>
                      {paymentMethod === "Cash"
                        ? "Kasa hesabı"
                        : "Banka hesabı"}
                      <select
                        value={financialAccountId}
                        onChange={(e) => setFinancialAccountId(e.target.value)}
                        required
                      >
                        <option value="" hidden disabled>Hesap seçin</option>
                        {eligibleAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {a.name} (
                            {a.balance.toLocaleString("tr-TR", {
                              minimumFractionDigits: 2,
                            })}{" "}
                            {a.currencyCode})
                          </option>
                        ))}
                      </select>
                    </label>
                    {eligibleAccounts.length === 0 && (
                      <span className="optional-label">
                        Bu dövizde aktif hesap yok. Önce Finans ekranından hesap
                        açın.
                      </span>
                    )}
                  </div>
                )}
                <div className="modal-foot">
                  <span>
                    En fazla{" "}
                    {invoice.outstandingAmount.toLocaleString("tr-TR", {
                      minimumFractionDigits: 2,
                    })}{" "}
                    {invoice.currencyCode} tahsil edilebilir.
                  </span>

                </div>
              </form>
            )} />
            <DetailSection
              title="Satış iadeleri"
              count={invoice.returns.length}
              actions={canOpenReturn
                ? <button type="button" className="secondary" disabled={busy} onClick={(event) => openTransaction("return", event.currentTarget)}>İade oluştur</button> : undefined}
              description={
                <>
                  {invoice.returnedAmount.toLocaleString("tr-TR", {
                    minimumFractionDigits: 2,
                  })}{" "}
                  {invoice.currencyCode} tutarında aktif iade
                </>
              }
            >
            <div className="invoice-returns-wrap tenant-page-embedded-grid">
              <FinanceStudioGrid
                token={token}
                screenKey="sales-returns" embedded fixedPageSize={25} hideColumnChooser hideExport enableRowSelection={false}
                defaults={financeGridDefaults["sales-returns"]}
              >
                <table className="customer-table" aria-label="Fatura satış iadeleri">
                  <thead>
                    <tr>
                      <th>İade no</th>
                      <th>Tarih</th>
                      <th>Depo</th>
                      <th>Satır</th>
                      <th>Tutar</th>
                      <th>Durum</th>
                      <th>İşlemler</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.returns.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span className="customer-code">{item.code}</span>
                        </td>
                        <td>
                          {item.returnDate.split("-").reverse().join(".")}
                        </td>
                        <td>{item.warehouseName}</td>
                        <td>{item.lineCount}</td>
                        <td>
                          {item.grandTotal.toLocaleString("tr-TR", {
                            minimumFractionDigits: 2,
                          })}{" "}
                          {invoice.currencyCode}
                        </td>
                        <td>
                          <span
                            className={`quote-status ${item.status === "Posted" ? "accepted" : "rejected"}`}
                          >
                            {item.status === "Posted" ? "İşlendi" : "İptal"}
                          </span>
                        </td>
                        <td>
                          {item.status === "Posted" && (
                            <button
                              className="row-action danger-action"
                              disabled={busy}
                              onClick={() => void voidReturn(item)}
                            >
                              İptal et
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {invoice.returns.length === 0 && (
                      <tr>
                        <td colSpan={7} className="table-empty">
                          Henüz satış iadesi yok.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </FinanceStudioGrid>
            </div>
            </DetailSection>
            <PageDialog id={returnFormId + "-dialog"} title="İade oluştur" presentation="dialog" size="xl"
              open={transactionDialog === "return"} onClose={closeTransaction} returnFocus={transactionOpener.current}
              trapFocus saveInDialogOnly className="invoice-transaction-dialog"
              status={error ? { tone: "error", text: error } : null}
              save={{ label: "İadeyi kaydet", busy,
                disabledReason: !invoice.lines.some((line) => Number(returnQuantities[line.id] || 0) > 0) ? "İade miktarı girin." : undefined,
                run: () => submitTransaction(returnFormId) }}
              ids={["return"]} renderOwned={() => (
              <form
                id={returnFormId}
                onSubmit={createReturn}
                className="collection-form invoice-return-form"
              >
                <div className="form-two">
                  <label>
                    İade tarihi
                    <input
                      type="date"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    İade deposu
                    <div onKeyDown={(event) => {
                      if (!event.currentTarget.contains(event.target as Node)) event.stopPropagation();
                    }}>
                      <SearchableRecordPicker
                      options={warehouses
                        .filter((item) => item.isActive)
                        .map((item) => ({
                          id: item.id,
                          label: `${item.code} · ${item.name}`,
                        }))}
                      selectedId={returnWarehouseId}
                      onSelect={(id) => {
                        setReturnWarehouseId(id);
                        void loadReturnLocations(id);
                      }}
                      modalKeyboard overlayClassName="invoice-transaction-picker"
                      title="İade deposu seçin" triggerLabel="İade deposu seçin"
                      placeholder="Depo seçin"
                      searchPlaceholder="Depo kodu veya adıyla ara"
                      emptyMessage="Aramanızla eşleşen aktif depo bulunamadı."
                      required
                    />
                    </div>
                  </label>
                </div>
                <div className="ledger-list">
                  <DocumentInputGrid className="customer-table" aria-label="Satış iadesi satırları" columnWidths={[270, 115, 115, 128]}>
                    <thead>
                      <tr>
                        <th>Stok</th>
                        <th>Faturalanan</th>
                        <th>İade kalan</th>
                        <th>İade miktarı</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoice.lines.map((line) => {
                        const remaining = Math.max(
                          0,
                          line.quantity - (returnedByLine.get(line.id) || 0),
                        );
                        return (
                          <tr key={line.id}>
                            <td>
                              <b>{line.stockCode}</b>
                              <small className="cell-subtitle">
                                {line.stockName}
                              </small>
                            </td>
                            <td data-mobile-label="Faturalanan">
                              {line.quantity.toLocaleString("tr-TR", {
                                maximumFractionDigits: 4,
                              })}{" "}
                              {line.unitCode}
                            </td>
                            <td data-mobile-label="İade kalan">
                              {remaining.toLocaleString("tr-TR", {
                                maximumFractionDigits: 4,
                              })}
                            </td>
                            <td className="sales-return-line-inputs">
                              <select
                                aria-label={`${line.stockCode} iade birimi`}
                                value={
                                  enteredReturnUnits[line.id] || line.unitCode
                                }
                                onChange={(e) =>
                                  setEnteredReturnUnits((current) => ({
                                    ...current,
                                    [line.id]: e.target.value,
                                  }))
                                }
                              >
                                <option value={line.unitCode}>
                                  {line.unitCode}
                                </option>
                                {(returnUnits[line.id] || [])
                                  .filter(
                                    (u) =>
                                      u.isActive &&
                                      u.unitCode !== line.unitCode,
                                  )
                                  .map((u) => (
                                    <option key={u.id} value={u.unitCode}>
                                      {u.unitCode}
                                    </option>
                                  ))}
                              </select>
                              <input
                                aria-label={`${line.stockCode} iade miktarı`}
                                type="number"
                                min="0"
                                step="0.0001"
                                disabled={remaining === 0}
                                value={returnQuantities[line.id] || ""}
                                onChange={(e) =>
                                  setReturnQuantities((current) => ({
                                    ...current,
                                    [line.id]: e.target.value,
                                  }))
                                }
                              />
                              <select
                                aria-label={`${line.stockCode} satış iade konumu`}
                                value={returnLocationIds[line.id] || ""}
                                onChange={(e) =>
                                  setReturnLocationIds((current) => ({
                                    ...current,
                                    [line.id]: e.target.value,
                                  }))
                                }
                              >
                                <option value="">Depo düzeyi</option>
                                {returnLocations.map((location) => (
                                  <option key={location.id} value={location.id}>
                                    {location.code} · {location.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DocumentInputGrid>
                </div>
                <div className="modal-foot">
                  <span>
                    İade girişi seçilen depoya eklenir; müşteri cari hesabına
                    alacak yazılır.
                  </span>

                </div>
              </form>
            )} />
            </>}
          </>
        )}
      </DocumentSurface>
  );
}
