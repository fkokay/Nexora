import { DocumentInputGrid } from "../../AdvancedDataGrid";
import { NativeSelectEmptyOption } from "../../design/NativeSelectEmptyOption";
import { Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, localDateString } from "../../erpApi";
import { INVOICE_RECOVERY_ACTION, INVOICE_RECOVERY_HELP, useStandaloneInvoicePosting } from "../../page-templates/standaloneInvoiceRetry";
import type {
  SalesCustomer,
  SalesDeliverySummary,
  SalesInvoiceCustomFieldDefinition,
  SalesInvoiceSummary,
  SalesOrderDetail,
  SalesOrderSummary,
  StockItem,
  Warehouse,
} from "../../erp-types";
import SearchableRecordPicker from "../../SearchableRecordPicker";
import {
  RecordFormGroup,
  RecordFormPage,
  RequiredMark,
} from "../../record-form/RecordForm";
import "../sales-record-forms.css";
import { DetailContext, DetailKeyValues, type DocumentTotalRow } from "../../document-detail/DocumentDetailLayout";
import { SalesInvoiceFlow } from "../salesDocumentDetail";
import { LineAddLabel, SALES_FORM_HINTS, SalesFormLines } from "../salesDocumentForm";

type Props = {
  deliveries: SalesDeliverySummary[];
  orders: SalesOrderSummary[];
  customers: SalesCustomer[];
  stockItems: StockItem[];
  warehouses: Warehouse[];
  token: string;
  initialMode?: "delivery" | "order" | "standalone";
  initialCustomerId?: string;
  fullPage?: boolean;
  total: number;
  page: number;
  search: string;
  loading: boolean;
  busyDeliveryId: string | null;
  error: string;
  onClose: () => void;
  onSearchChange: (value: string) => void;
  onPageChange: (page: number) => void;
  onCreateInvoice: (delivery: SalesDeliverySummary, eDocument?: Record<string, string | null>, accountingProfileCode?: string, invoiceType?: "Wholesale" | "Retail") => void;
  onInvoiceCreated: (id: string) => Promise<void>;
  /** Reports whether the standalone invoice form holds input (used by Yeni's unsaved-changes question). */
  onDirtyChange?: (dirty: boolean) => void;
};

type AccountingRuleProfile = {
  profileCode: string; name: string; jurisdictionCode: string; reportingStandard: string;
  effectiveFrom: string; effectiveTo: string | null; parametersJson: string; isActive: boolean;
};

export default function SalesInvoiceFromDeliveryDialog({
  deliveries,
  orders,
  customers,
  stockItems,
  warehouses,
  token,
  initialMode = "delivery",
  initialCustomerId = "",
  fullPage = false,
  total,
  page,
  search,
  loading,
  busyDeliveryId,
  error,
  onClose,
  onSearchChange,
  onPageChange,
  onCreateInvoice,
  onInvoiceCreated,
  onDirtyChange,
}: Props) {
  const [mode, setMode] = useState<"delivery" | "order" | "standalone">(
    fullPage ? "standalone" : initialMode,
  );
  const [invoiceType, setInvoiceType] = useState<"Wholesale" | "Retail">("Wholesale");
  const [orderId, setOrderId] = useState(""),
    [order, setOrder] = useState<SalesOrderDetail | null>(null),
    [orderLoading, setOrderLoading] = useState(false);
  const [warehouseId, setWarehouseId] = useState(""),
    [deliveryDate, setDeliveryDate] = useState(localDateString()),
    [orderBusy, setOrderBusy] = useState(false),
    [orderError, setOrderError] = useState("");
  const [standaloneCustomerId, setStandaloneCustomerId] = useState(initialCustomerId),
    [invoiceDate, setInvoiceDate] = useState(localDateString()),
    [standaloneError, setStandaloneError] = useState(""),
    [invoiceNotes, setInvoiceNotes] = useState("");
  const standalonePosting = useStandaloneInvoicePosting(mode === "standalone" ? token : undefined);
  const standaloneBusy = standalonePosting.busy;
  useEffect(() => {
    if (initialCustomerId) setStandaloneCustomerId(initialCustomerId);
  }, [initialCustomerId]);
  const [eDocument, setEDocument] = useState({ scenario: "", typeCode: "SATIS", recipientAlias: "", purchaseUrl: "", paymentTaxId: "", paymentTitle: "", paymentAlias: "", paymentAgentName: "", paymentType: "", paymentDate: "", paymentDueDate: "", paymentMeans: "", paymentInstructionNote: "", intermediaryCountry: "", intermediaryCountryCode: "", intermediaryCity: "", intermediaryDistrict: "", carrierTaxId: "", carrierName: "", carrierSurname: "", sentAt: "" });
  function renderEDocumentFields(asGroup = false) {
    const fields: [keyof typeof eDocument, string, string?][] = [
      ["scenario", "Belge senaryosu"], ["typeCode", "Belge tür kodu"],
    ];
    const optionalFields: [keyof typeof eDocument, string, string?][] = [];
    if (["TEMELFATURA", "TICARIFATURA", "KAMU"].includes(eDocument.scenario))
      optionalFields.push(["recipientAlias", "Alıcı e-Fatura etiketi"]);
    if (eDocument.scenario === "EARSIVFATURA") optionalFields.push(["purchaseUrl", "Satın alma URL’si"]);
    if (eDocument.scenario === "EARSIVFATURA") optionalFields.push(
      ["paymentTaxId", "Aracı firma VKN/TCKN"], ["paymentTitle", "Aracı firma ünvanı"],
      ["paymentAlias", "Aracı firma etiketi"], ["paymentAgentName", "Ödeme aracısı adı"],
      ["paymentType", "Ödeme türü"], ["paymentMeans", "Ödeme yöntemi"], ["paymentInstructionNote", "Ödeme notu"],
      ["intermediaryCountry", "Aracı firma ülkesi"], ["intermediaryCountryCode", "Aracı firma ülke kodu"],
      ["intermediaryCity", "Aracı firma şehri"], ["intermediaryDistrict", "Aracı firma ilçesi"],
    );
    if (eDocument.scenario) optionalFields.push(
      ["carrierTaxId", "Taşıyıcı VKN/TCKN"], ["carrierName", "Taşıyıcı adı/ünvanı"], ["carrierSurname", "Taşıyıcı soyadı"],
    );
    const renderField = ([key, label, placeholder]: [keyof typeof eDocument, string, string?]) => (
      <label key={key}>{label}{key === "scenario" ? <select value={eDocument[key]} onChange={(event) => setEDocument((value) => ({ ...value, [key]: event.target.value }))}><NativeSelectEmptyOption value={eDocument[key]}>Senaryo seçin</NativeSelectEmptyOption>{[["TEMELFATURA", "Temel e-Fatura"], ["TICARIFATURA", "Ticari e-Fatura"], ["EARSIVFATURA", "e-Arşiv Fatura"], ["IHRACAT", "İhracat"], ["YOLCUBERABERFATURA", "Yolcu beraber"], ["KAMU", "Kamu"], ["HKS", "Hal Kayıt Sistemi"], ["ENERJI", "Enerji"], ["ILAC_TIBBICIHAZ", "İlaç / tıbbi cihaz"]].map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select> : key === "typeCode" ? <select value={eDocument[key]} onChange={(event) => setEDocument((value) => ({ ...value, [key]: event.target.value }))}>{[["SATIS", "Satış"], ["IADE", "İade"], ["TEVKIFAT", "Tevkifat"], ["ISTISNA", "İstisna"], ["OZELMATRAH", "Özel matrah"], ["IHRACKAYITLI", "İhraç kayıtlı"], ["TEVKIFATIADE", "Tevkifat iade"], ["HKSSATIS", "Hal satış"], ["HKSKOMISYONCU", "Hal komisyoncu"]].map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select> : <input value={eDocument[key]} placeholder={placeholder} onChange={(event) => setEDocument((value) => ({ ...value, [key]: event.target.value }))} />}</label>
    );
    const hint = eDocument.scenario ? "Seçilen senaryonun alanları" : "Devam etmek için belge senaryosunu seçin";
    const body = (
      <>
        <div className={asGroup ? "rf-pair" : "form-two"}>{fields.map(renderField)}</div>
        {optionalFields.length > 0 && (
          <details className={asGroup ? "sales-invoice-edocument-extra sales-rf-details" : "sales-invoice-edocument-extra"}>
            <summary>Ek bilgiler <span>{optionalFields.length + (eDocument.scenario ? 1 : 0) + (eDocument.scenario === "EARSIVFATURA" ? 2 : 0)}</span></summary>
            <div className={asGroup ? "rf-custom-grid" : "form-two"}>
              {optionalFields.map(renderField)}
              {eDocument.scenario === "EARSIVFATURA" && <>
                <label>Ödeme tarihi<input type="datetime-local" value={eDocument.paymentDate ? eDocument.paymentDate.slice(0, 16) : ""} onChange={(event) => setEDocument((value) => ({ ...value, paymentDate: event.target.value ? new Date(event.target.value).toISOString() : "" }))} /></label>
                <label>Son ödeme tarihi<input type="datetime-local" value={eDocument.paymentDueDate ? eDocument.paymentDueDate.slice(0, 16) : ""} onChange={(event) => setEDocument((value) => ({ ...value, paymentDueDate: event.target.value ? new Date(event.target.value).toISOString() : "" }))} /></label>
              </>}
              {eDocument.scenario && <label>Sevk tarihi<input type="date" value={eDocument.sentAt} onChange={(event) => setEDocument((value) => ({ ...value, sentAt: event.target.value }))} /></label>}
            </div>
          </details>
        )}
      </>
    );
    if (asGroup)
      return (
        <RecordFormGroup title="E-belge ve E-ticaret Bilgileri">
          <small>{hint}</small>
          {body}
        </RecordFormGroup>
      );
    return (
      <section className="panel sales-invoice-edocument">
        <div className="panel-heading"><b>E-belge ve e-ticaret bilgileri</b><small>{hint}</small></div>
        {body}
      </section>
    );
  }
  const [standaloneLines, setStandaloneLines] = useState([
    {
      stockItemId: "",
      warehouseId: warehouses.find((warehouse) => warehouse.isActive)?.id || "",
      quantity: "1",
      unitPrice: "0",
      discountPercent: "0",
      vatPercent: "20",
    },
  ]);
  const [invoiceCustomFields, setInvoiceCustomFields] = useState<
      SalesInvoiceCustomFieldDefinition[]
    >([]),
    [invoiceCustomFieldValues, setInvoiceCustomFieldValues] = useState<
      Record<string, string>
    >({});
  const [accountingProfiles, setAccountingProfiles] = useState<AccountingRuleProfile[]>([]);
  const [accountingProfileCode, setAccountingProfileCode] = useState("");
  const pageCount = Math.max(1, Math.ceil(total / 25));
  const selectedOrder = orders.find((item) => item.id === orderId);
  useEffect(() => {
    let active = true;
    void api<SalesInvoiceCustomFieldDefinition[]>(
      "/api/sales/invoices/custom-fields",
      token,
    )
      .then((fields) => {
        if (active) setInvoiceCustomFields(fields);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);
  useEffect(() => {
    let active = true;
    void api<AccountingRuleProfile[]>("/api/finance/general-ledger/rule-profiles", token)
      .then((items) => {
        if (!active) return;
        const configured = items.filter((item) => {
          if (!item.isActive) return false;
          try { const rules = JSON.parse(item.parametersJson)?.taxRules; return Array.isArray(rules) && rules.length > 0; }
          catch { return false; }
        });
        setAccountingProfiles(configured);
        const defaultProfile = configured.find((item) => {
          try { return JSON.parse(item.parametersJson)?.defaultForDocuments === true; }
          catch { return false; }
        });
        setAccountingProfileCode(defaultProfile?.profileCode || configured.find((item) => item.profileCode === "TR-LOCAL")?.profileCode || configured[0]?.profileCode || "");
      })
      .catch(() => { if (active) setAccountingProfiles([]); });
    return () => { active = false; };
  }, [token]);
  function renderAccountingProfileSelect(asGroup = false) {
    if (!accountingProfiles.length) return null;
    const select = <select value={accountingProfileCode} onChange={(event) => setAccountingProfileCode(event.target.value)} required><option value="" hidden disabled>Profil seçin</option>{accountingProfiles.map((item) => <option key={item.profileCode} value={item.profileCode}>{item.name} · {item.jurisdictionCode} · {item.reportingStandard}</option>)}</select>;
    if (asGroup)
      return (
        <RecordFormGroup title="Vergi Mevzuatı Profili">
          <label><span>Hesap profili <RequiredMark /></span>{select}<small>Fatura vergileri seçilen ülke profiline göre hesaplanır.</small></label>
        </RecordFormGroup>
      );
    return <section className="panel"><div className="panel-heading"><b>Vergi mevzuatı profili</b><small>Fatura vergileri seçilen ülke profiline göre hesaplanır.</small></div><label>Hesap profili{select}</label></section>;
  }
  function renderInvoiceCustomFields(asGroup = false) {
    if (invoiceCustomFields.length === 0) return false;
    const grid = (
          <div className={asGroup ? "rf-custom-grid" : "form-two"}>
            {invoiceCustomFields.map((field) => (
              <label key={field.id}>
                {field.label}
                {field.isRequired ? " *" : ""}
                <small>
                </small>
                {field.dataType === "Boolean" ? (
                  <select
                    required={field.isRequired}
                    value={invoiceCustomFieldValues[field.code] || ""}
                    onChange={(event) =>
                      setInvoiceCustomFieldValues((values) => ({
                        ...values,
                        [field.code]: event.target.value,
                      }))
                    }
                  >
                    <NativeSelectEmptyOption value={invoiceCustomFieldValues[field.code] || ""} required={field.isRequired}>Seçin</NativeSelectEmptyOption>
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
                    step={field.dataType === "Decimal" ? "any" : undefined}
                    maxLength={
                      field.dataType === "Text" ? field.maxLength : undefined
                    }
                    required={field.isRequired}
                    value={invoiceCustomFieldValues[field.code] || ""}
                    onChange={(event) =>
                      setInvoiceCustomFieldValues((values) => ({
                        ...values,
                        [field.code]: event.target.value,
                      }))
                    }
                  />
                )}
              </label>
            ))}
          </div>
    );
    if (asGroup)
      return (
        <RecordFormGroup title="Fatura Özel Alanları">
          <small>Özel alanlar</small>
          {grid}
        </RecordFormGroup>
      );
    return (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <b>Özel alanlar</b>
            </div>
          </div>
          {grid}
        </section>
    );
  }
  const customFieldsPayload = Object.fromEntries(
    invoiceCustomFields.map((field) => [
      field.code,
      invoiceCustomFieldValues[field.code] || "",
    ]),
  );
  const eDocumentPayload = { ...eDocument, sentAt: eDocument.sentAt || null,
    paymentDate: eDocument.paymentDate ? new Date(eDocument.paymentDate).toISOString() : null,
    paymentDueDate: eDocument.paymentDueDate ? new Date(eDocument.paymentDueDate).toISOString() : null };
  const reservedWarehouseIds = useMemo(
    () =>
      Array.from(
        new Set(
          order?.lines
            .filter(
              (line) =>
                line.remainingQuantity > 0 &&
                line.reservationId &&
                line.reservationWarehouseId,
            )
            .map((line) => line.reservationWarehouseId!) ?? [],
        ),
      ),
    [order],
  );
  useEffect(() => {
    if (!orderId) {
      setOrder(null);
      return;
    }
    let active = true;
    setOrderLoading(true);
    setOrderError("");
    void api<SalesOrderDetail>(`/api/sales/orders/${orderId}`, token)
      .then((result) => {
        if (active) {
          setOrder(result);
          const reserved = Array.from(
            new Set(
              result.lines
                .filter(
                  (line) =>
                    line.remainingQuantity > 0 &&
                    line.reservationId &&
                    line.reservationWarehouseId,
                )
                .map((line) => line.reservationWarehouseId!),
            ),
          );
          setWarehouseId(
            reserved.length === 1 ? reserved[0] : warehouses[0]?.id || "",
          );
        }
      })
      .catch((error) => {
        if (active) {
          setOrder(null);
          setOrderError((error as Error).message);
        }
      })
      .finally(() => {
        if (active) setOrderLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId, token, warehouses]);
  async function createInvoiceFromOrder() {
    if (!order || !warehouseId) return;
    setOrderBusy(true);
    setOrderError("");
    try {
      if (reservedWarehouseIds.length > 1)
        throw new Error(
          "Sipariş satırları farklı depolarda rezerve edilmiş. Önce rezervasyonları tek depoda birleştirin.",
        );
      const lines = order.lines
        .filter((line) => line.remainingQuantity > 0)
        .map((line) => ({
          orderLineNumber: line.lineNumber,
          quantity: line.remainingQuantity,
          unitCode: line.unitCode,
        }));
      if (!lines.length)
        throw new Error("Siparişin faturalanabilecek kalan miktarı yok.");
      const delivery = await api<SalesDeliverySummary>(
        `/api/sales/orders/${order.id}/deliveries`,
        token,
        {
          method: "POST",
          body: JSON.stringify({
            requestId: crypto.randomUUID(),
            warehouseId,
            deliveryDate,
            lines,
          }),
        },
      );
      try {
        const invoice = await api<SalesInvoiceSummary>(
          `/api/sales/deliveries/${delivery.id}/invoice`,
          token,
          {
            method: "POST",
            body: JSON.stringify({ customFields: customFieldsPayload, eDocument: eDocumentPayload, accountingProfileCode: accountingProfileCode || null, invoiceType }),
          },
        );
        onClose();
        await onInvoiceCreated(invoice.id);
      } catch (error) {
        throw new Error(
          `İrsaliye ${delivery.code} oluşturuldu ancak fatura kesilemedi: ${(error as Error).message} İrsaliyeler ekranından faturalaştırmayı tekrar deneyin.`,
        );
      }
    } catch (error) {
      setOrderError((error as Error).message);
    } finally {
      setOrderBusy(false);
    }
  }
  async function createStandaloneInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (standalonePosting.pending) return;
    if (!standaloneCustomerId || standaloneLines.some((line) => !line.stockItemId || !line.warehouseId)) {
      setStandaloneError("Aktif müşteri, stok kartı ve her satır için depo seçin.");
      return;
    }
    setStandaloneError("");
    const body = {
      customerId: standaloneCustomerId,
      warehouseId: standaloneLines[0].warehouseId,
      invoiceDate,
      accountingProfileCode: accountingProfileCode || null,
      customFields: customFieldsPayload,
      eDocument: eDocumentPayload,
      invoiceType,
      notes: invoiceNotes.trim() || null,
      lines: standaloneLines.map((line) => ({
        stockItemId: line.stockItemId, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice),
        discountPercent: Number(line.discountPercent), vatPercent: Number(line.vatPercent),
        isVatIncluded: invoiceType === "Retail", warehouseId: line.warehouseId,
      })),
    };
    await submitStandaloneInvoice(body);
  }
  async function submitStandaloneInvoice(body: Record<string, unknown> | null) {
    const id = await standalonePosting.submit((attempt, acceptsToken) => api<SalesInvoiceSummary>("/api/sales/invoices/", token,
      { method: "POST", body: JSON.stringify(attempt) }, acceptsToken), body,
      customers.find((customer) => customer.id === standaloneCustomerId)?.name);
    if (!id) return;
    onClose();
    await onInvoiceCreated(id);
  }
  const standaloneLineAmounts = (line: (typeof standaloneLines)[number]) => {
    const vatRate = Number(line.vatPercent || 0) / 100;
    const entered = Number(line.quantity || 0) * Number(line.unitPrice || 0);
    const subtotal = invoiceType === "Retail" && vatRate > 0 ? entered / (1 + vatRate) : entered;
    const discount = subtotal * Number(line.discountPercent || 0) / 100;
    const tax = (subtotal - discount) * vatRate;
    return { subtotal, discount, tax, total: subtotal - discount + tax };
  };
  const standaloneTotal = standaloneLines.reduce((sum, line) => sum + standaloneLineAmounts(line).total, 0);
  const standaloneSubtotal = standaloneLines.reduce((sum, line) => sum + standaloneLineAmounts(line).subtotal, 0);
  const standaloneDiscount = standaloneLines.reduce((sum, line) => sum + standaloneLineAmounts(line).discount, 0);
  const standaloneTax = standaloneTotal - (standaloneSubtotal - standaloneDiscount);
  const standaloneVatRows = Array.from(new Set(standaloneLines.map((line) => Number(line.vatPercent || 0))))
    .sort((left, right) => left - right)
    .map((rate) => ({
      rate,
      amount: standaloneLines.reduce((sum, line) => Number(line.vatPercent || 0) === rate
        ? sum + standaloneLineAmounts(line).tax
        : sum, 0),
    }));
  const standaloneTotals: { label: string; amount: number; kind?: "grand" | "payable" }[] = [
    { label: "Toplam tutar", amount: standaloneSubtotal - standaloneDiscount },
    ...standaloneVatRows.map((row) => ({ label: `KDV %${row.rate}`, amount: row.amount })),
    { label: "KDV toplamı", amount: standaloneTax },
    { label: "Genel toplam", amount: standaloneTotal, kind: "grand" },
    { label: "KDV tevkifat tutarı", amount: 0 },
    { label: "Ödenecek tutar", amount: standaloneTotal, kind: "payable" },
  ];
  const formatMoneyParts = (amount: number) => {
    const centsTotal = Math.round((Number.isFinite(amount) ? amount : 0) * 100);
    return {
      whole: Math.floor(centsTotal / 100).toLocaleString("tr-TR"),
      fraction: String(Math.abs(centsTotal % 100)).padStart(2, "0"),
    };
  };
  const standaloneCurrencyCode = customers.find(
    (customer) => customer.id === standaloneCustomerId,
  )?.currencyCode || "TRY";

  // Line controls of the standalone invoice, shared by the full-page line grid and the dialog's line rows.
  type StandaloneLine = (typeof standaloneLines)[number];
  const addStandaloneLine = () =>
    setStandaloneLines((lines) => [
      ...lines,
      {
        stockItemId: "",
        warehouseId: warehouses.find((warehouse) => warehouse.isActive)?.id || "",
        quantity: "1",
        unitPrice: "0",
        discountPercent: "0",
        vatPercent: "20",
      },
    ]);
  const standaloneStockPicker = (line: StandaloneLine, index: number) => (
    <SearchableRecordPicker
      options={stockItems
        .filter((item) => item.isActive)
        .map((item) => ({
          id: item.id,
          label: `${item.code} · ${item.name}`,
          description: item.unitCode,
        }))}
      selectedId={line.stockItemId}
      onSelect={(id) =>
        setStandaloneLines((lines) =>
          lines.map((item, i) =>
            i === index ? { ...item, stockItemId: id } : item,
          ),
        )
      }
      title="Stok seçin"
      placeholder="Stok kartı seçin"
      searchPlaceholder="Stok kodu veya adıyla ara"
      emptyMessage="Eşleşen aktif stok kartı yok."
      required
    />
  );
  const standaloneWarehousePicker = (line: StandaloneLine, index: number) => (
    <SearchableRecordPicker
      options={warehouses
        .filter((warehouse) => warehouse.isActive)
        .map((warehouse) => ({
          id: warehouse.id,
          label: `${warehouse.code} · ${warehouse.name}`,
          description: "Bu satırın stok çıkışı bu depodan yapılır",
        }))}
      selectedId={line.warehouseId}
      onSelect={(id) =>
        setStandaloneLines((lines) =>
          lines.map((item, i) =>
            i === index ? { ...item, warehouseId: id } : item,
          ),
        )
      }
      title="Depo seçin"
      placeholder="Depo seçin"
      searchPlaceholder="Depo kodu veya adıyla ara"
      emptyMessage="Aktif depo bulunamadı."
      required
    />
  );
  // Same limits as before: quantity and price are required; discount and VAT are 0–100.
  const STANDALONE_NUMBER = {
    quantity: { min: "0.0001", step: "0.0001", required: true },
    unitPrice: { min: "0", step: "0.0001", required: true },
    discountPercent: { min: "0", max: "100", step: "0.01", required: false },
    vatPercent: { min: "0", max: "100", step: "0.01", required: false },
  } as const;
  const standaloneNumberInput = (
    line: StandaloneLine,
    index: number,
    field: keyof typeof STANDALONE_NUMBER,
    label?: string,
  ) => {
    const limits: { min: string; max?: string; step: string; required: boolean } = STANDALONE_NUMBER[field];
    return (
      <input
        aria-label={label}
        type="number"
        min={limits.min}
        max={limits.max}
        step={limits.step}
        value={line[field]}
        onChange={(event) =>
          setStandaloneLines((lines) =>
            lines.map((item, i) =>
              i === index
                ? { ...item, [field]: event.target.value }
                : item,
            ),
          )
        }
        required={limits.required || undefined}
      />
    );
  };
  const standaloneRemoveButton = (index: number, className: string) => (
    <button
      type="button"
      className={className}
      aria-label={`Satır ${index + 1} sil`}
      disabled={standaloneLines.length === 1}
      onClick={() =>
        setStandaloneLines((lines) =>
          lines.filter((_, i) => i !== index),
        )
      }
    >
      <Trash2 size={fullPage ? 13 : 16} />
    </button>
  );
  const standaloneAmount = (row: { label: string; amount: number }) => {
    const parts = formatMoneyParts(row.amount);
    return (
      <output aria-label={`${row.label} ${parts.whole},${parts.fraction} ${standaloneCurrencyCode}`}>
        {`${parts.whole},${parts.fraction} ${standaloneCurrencyCode === "TRY" ? "TL" : standaloneCurrencyCode}`}
      </output>
    );
  };
  // Totals as today (same rows and amounts). Genel toplam is the block's one emphasised row; Ödenecek tutar is a strong
  // row while it equals Genel toplam (no withholding) and emphasised too only when the two differ.
  const standalonePayableDiffers =
    Math.round(standaloneTotals.find((row) => row.kind === "payable")!.amount * 100) !== Math.round(standaloneTotal * 100);
  const standaloneTotalRows: DocumentTotalRow[] = standaloneTotals.map((row) => ({
    key: row.label,
    label: row.label,
    value: standaloneAmount(row),
    emphasis: row.kind === "grand" || (row.kind === "payable" && standalonePayableDiffers) ? "grand" : row.kind === "payable" ? "strong" : undefined,
  }));
  const standaloneSaveBlocked =
    !standaloneCustomerId ||
    standaloneLines.some((line) => !line.stockItemId || !line.warehouseId);
  const standaloneDirty =
    (standaloneCustomerId !== "" && standaloneCustomerId !== initialCustomerId) ||
    Boolean(invoiceNotes.trim()) ||
    standaloneLines.some((line) => line.stockItemId);
  useEffect(() => {
    onDirtyChange?.(standaloneDirty);
  }, [standaloneDirty, onDirtyChange]);
  const invoiceTypeSelect = (
            <select value={invoiceType} onChange={(event) => setInvoiceType(event.target.value as "Wholesale" | "Retail")}>
              <option value="Retail">Perakende satış · KDV dâhil</option>
              <option value="Wholesale">Toptan satış · KDV hariç</option>
            </select>
  );
  return (
    <div
      className={fullPage ? "sales-invoice-entry-page" : "modal-backdrop"}
      onMouseDown={(event) => {
        if (!fullPage && event.target === event.currentTarget && !busyDeliveryId) onClose();
      }}
    >
      <section
        className={`${fullPage ? "sales-invoice-entry-card" : "modal sales-document-dialog sales-quote-detail-modal"}${mode === "standalone" && !fullPage ? " sales-rf-host" : ""}`}
        role={fullPage ? "region" : "dialog"}
        aria-modal={fullPage ? undefined : "true"}
        aria-labelledby={mode === "standalone" ? undefined : "sales-invoice-dialog-title"}
        aria-label={mode === "standalone" ? "Yeni satış faturası" : undefined}
      >
        {mode !== "standalone" && <>
        <div className="modal-head">
          <div>
            <p className="eyebrow">SATIŞ · FATURALAMA</p>
            {fullPage ? (
              <h1 id="sales-invoice-dialog-title">
                {mode === "order"
                  ? "Siparişten irsaliye ve fatura"
                  : "Yeni satış faturası"}
              </h1>
            ) : <h2 id="sales-invoice-dialog-title">
              {mode === "order"
                ? "Siparişten irsaliye ve fatura"
                : "Yeni satış faturası"}
            </h2>}
          </div>
          <button
            type="button"
            className="icon-button"
            disabled={!!busyDeliveryId || standaloneBusy || orderBusy}
            aria-label="Pencereyi kapat"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>
        <p className="muted">
          {mode === "order"
            ? "Açık siparişin kalan miktarından stok çıkışlı irsaliye ve fatura oluşturun."
            : "Kaydedilmiş ve faturalanmamış irsaliyeyi seçerek faturayı oluşturun."}
        </p>
        </>}
        {!fullPage && <nav
          className={`sales-quote-detail-tabs invoice-create-tabs nx-content-mode-tabs${mode === "standalone" ? " sales-rf-mode-tabs" : ""}`}
          aria-label="Fatura oluşturma yöntemi"
        >
          <button
            type="button"
            aria-current={mode === "delivery" ? "page" : undefined}
            className={mode === "delivery" ? "active" : ""}
            disabled={mode === "standalone" && (standaloneBusy || !!standalonePosting.pending)}
            onClick={() => setMode("delivery")}
          >
            Mevcut irsaliyeden
          </button>
          <button
            type="button"
            aria-current={mode === "order" ? "page" : undefined}
            className={mode === "order" ? "active" : ""}
            disabled={mode === "standalone" && (standaloneBusy || !!standalonePosting.pending)}
            onClick={() => setMode("order")}
          >
            Siparişten irsaliye oluştur
          </button>
          <button
            type="button"
            aria-current={mode === "standalone" ? "page" : undefined}
            className={mode === "standalone" ? "active" : ""}
            onClick={() => setMode("standalone")}
          >
            Fatura + irsaliye
          </button>
        </nav>}
        {mode !== "standalone" && <div className="form-two sales-invoice-type-field">
          <label>
            Fatura türü
            {invoiceTypeSelect}
          </label>
        </div>}
        {mode === "delivery" && (
          <>
            {renderEDocumentFields()}
            {renderAccountingProfileSelect()}
            <label className="customer-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="İrsaliye no, sipariş no veya müşteriyle ara"
              />
            </label>
            {error && (
              <div className="alert inline-alert" role="alert">
                {error}
              </div>
            )}
            <div
              className="requests-list"
              style={{
                maxHeight: "min(48vh,420px)",
                overflowY: "auto",
                marginTop: 12,
              }}
            >
              {loading ? (
                <div className="empty-small" role="status">
                  İrsaliyeler yükleniyor…
                </div>
              ) : (
                deliveries.map((item) => (
                  <article className="request-row" key={item.id}>
                    <div className="request-info">
                      <b>
                        {item.code} · {item.orderCode}
                      </b>
                      <small>
                        {item.deliveryDate.split("-").reverse().join(".")} ·{" "}
                        {item.lineCount} satır · {item.warehouseName}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="row-action"
                      disabled={!!busyDeliveryId}
                      onClick={() => onCreateInvoice(item, eDocumentPayload, accountingProfileCode || undefined, invoiceType)}
                    >
                      {busyDeliveryId === item.id
                        ? "Oluşturuluyor…"
                        : "Fatura kes"}
                    </button>
                  </article>
                ))
              )}
              {!loading && deliveries.length === 0 && !error && (
                <div className="empty-small">
                  {search
                    ? "Aramanızla eşleşen faturalanmamış irsaliye yok."
                    : "Faturalanmamış, kaydedilmiş irsaliye bulunmuyor."}
                </div>
              )}
            </div>
            <div className="modal-foot">
              <span>
                {total} faturalanmamış irsaliye · Sayfa {page} / {pageCount}
              </span>
              <div>
                <button
                  type="button"
                  className="secondary"
                  disabled={page <= 1 || loading}
                  onClick={() => onPageChange(Math.max(1, page - 1))}
                >
                  Önceki
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={page >= pageCount || loading}
                  onClick={() => onPageChange(page + 1)}
                >
                  Sonraki
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={!!busyDeliveryId}
                  onClick={onClose}
                >
                  Kapat
                </button>
              </div>
            </div>
          </>
        )}
        {mode === "order" && (
          <div className="sales-invoice-from-order">
            <label>
              Açık satış siparişi
              <select
                value={orderId}
                onChange={(event) => setOrderId(event.target.value)}
              >
                <NativeSelectEmptyOption value={orderId}>Sipariş seçin</NativeSelectEmptyOption>
                {orders
                  .filter((item) => item.status === "Open")
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} · {item.customerName} · {item.currencyCode}{" "}
                      {item.grandTotal.toLocaleString("tr-TR", {
                        minimumFractionDigits: 2,
                      })}
                    </option>
                  ))}
              </select>
            </label>
            {orderLoading && (
              <div className="empty-small" role="status">
                Sipariş satırları yükleniyor…
              </div>
            )}
            {order && (
              <>
                <div className="form-two">
                  <label>
                    Sevk deposu
                    <select
                      value={warehouseId}
                      onChange={(event) => setWarehouseId(event.target.value)}
                      disabled={reservedWarehouseIds.length === 1}
                    >
                      <NativeSelectEmptyOption value={warehouseId}>Depo seçin</NativeSelectEmptyOption>
                      {warehouses
                        .filter(
                          (item) =>
                            !reservedWarehouseIds.length ||
                            reservedWarehouseIds.includes(item.id),
                        )
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.code} · {item.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    İrsaliye tarihi
                    <input
                      type="date"
                      value={deliveryDate}
                      onChange={(event) => setDeliveryDate(event.target.value)}
                      required
                    />
                  </label>
                </div>
                <div className="requests-list">
                  {order.lines
                    .filter((line) => line.remainingQuantity > 0)
                    .map((line) => (
                      <article className="request-row" key={line.lineNumber}>
                        <div className="request-info">
                          <b>
                            {line.stockCode} · {line.stockName}
                          </b>
                          <small>
                            Faturalanacak kalan miktar:{" "}
                            {line.remainingQuantity.toLocaleString("tr-TR", {
                              maximumFractionDigits: 4,
                            })}{" "}
                            {line.unitCode}
                          </small>
                        </div>
                      </article>
                    ))}
                  {order.lines.every((line) => line.remainingQuantity <= 0) && (
                    <div className="empty-small">
                      Bu siparişte sevk edilebilir miktar kalmamış.
                    </div>
                  )}
                </div>
                {renderInvoiceCustomFields()}
                {renderEDocumentFields()}
                {renderAccountingProfileSelect()}
                <p className="muted">
                  İşlem, siparişin kalan miktarları için stok çıkışlı bir
                  irsaliye oluşturur ve ardından faturayı keserek cari borcunu
                  kaydeder.
                </p>
              </>
            )}
            {(orderError || error) && (
              <div className="alert inline-alert" role="alert">
                {orderError || error}
              </div>
            )}
            <div className="modal-foot">
              <span>
                {selectedOrder
                  ? `Sipariş ${selectedOrder.code}`
                  : "Sipariş seçilmedi"}
              </span>
              <div>
                <button
                  type="button"
                  className="secondary"
                  disabled={orderBusy}
                  onClick={onClose}
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={
                    !order ||
                    !warehouseId ||
                    orderLoading ||
                    orderBusy ||
                    reservedWarehouseIds.length > 1 ||
                    order.lines.every((line) => line.remainingQuantity <= 0)
                  }
                  onClick={() => void createInvoiceFromOrder()}
                >
                  {orderBusy
                    ? "İrsaliye ve fatura oluşturuluyor…"
                    : "İrsaliye ve faturayı oluştur"}
                </button>
              </div>
            </div>
          </div>
        )}
        {mode === "standalone" && (
          <RecordFormPage
            variant={fullPage ? "page" : "dialog"}
            className="sales-rf"
            document={{
                    type: "Satış faturası",
                    party: customers.find((customer) => customer.id === standaloneCustomerId)?.name,
                    // Saving issues the invoice (Kesildi); before that no step is current.
                    statusFlow: <SalesInvoiceFlow />,
                    hints: SALES_FORM_HINTS,
                  }}
            aside={<DetailContext title="Cari"><DetailKeyValues items={[{ label: "Unvan", value: customers.find((customer) => customer.id === standaloneCustomerId)?.name || "—" }]} /></DetailContext>}
            footerHints={fullPage ? undefined : ["Ctrl+S kaydet", "Esc kapat"]}
            title="Satış faturası"
            mode="create"
            busy={standaloneBusy}
            saveLabel="İrsaliye ve faturayı oluştur"
            formId="sales-invoice-standalone-form"
            saveDisabledReason={
              standalonePosting.pending ? "Önceki faturayı kurtarma eylemiyle sonuçlandırın."
                : standaloneSaveBlocked ? "Kaydetmek için müşteri ile her satırın stok ve deposunu seçin."
                : undefined
            }
            onSubmit={(event) => {
              // The old save button was disabled until a customer and every line's stock/warehouse were chosen.
              if (standalonePosting.pending || standaloneSaveBlocked) {
                event.preventDefault();
                return;
              }
              void createStandaloneInvoice(event as FormEvent<HTMLFormElement>);
            }}
            onCancel={onClose}
            error={standaloneError || standalonePosting.error}
            onDismissError={() => { setStandaloneError(""); standalonePosting.clearError(); }}
            status={
              <>
                <span>
                  Sipariş seçmeden fatura oluşturun. Seçilen depodan stok çıkışı
                  ve faturaya bağlı irsaliye otomatik kaydedilir.
                </span>
                {standaloneSaveBlocked && (
                  <span className="rf-status-warning">
                    Kaydetmek için müşteri ile her satırın stok ve deposunu seçin.
                  </span>
                )}
                <span className="rf-status-end">
                  Fatura toplamı{" "}
                  <b>
                    {standaloneTotal.toLocaleString("tr-TR", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{" "}
                    {customers.find(
                      (customer) => customer.id === standaloneCustomerId,
                    )?.currencyCode || ""}
                  </b>
                </span>
              </>
            }
          >
            {standalonePosting.pending ? (
              <div className="belge-message is-error" role={standaloneBusy ? "status" : "alert"}>{standaloneBusy ? "Fatura kaydediliyor…" : INVOICE_RECOVERY_HELP}
                {standalonePosting.pending.customerLabel && <span> {standalonePosting.pending.customerLabel} • {String(standalonePosting.pending.body.invoiceDate)}</span>}
                <div><button type="button" className="rf-btn rf-btn--primary" disabled={standaloneBusy}
                  onClick={() => void submitStandaloneInvoice(null)}>{INVOICE_RECOVERY_ACTION}</button></div>
              </div>
            ) : <>
            <RecordFormGroup
              title={fullPage ? "Belge bilgileri" : "Fatura Kimliği"}
              hint={fullPage ? "* zorunlu alan" : undefined}
              bodyClassName={fullPage ? "rf-identity doc-form-fields" : "rf-identity sales-rf-identity-3"}
            >
              <label className={`invoice-customer-field${fullPage ? " rf-span-2" : ""}`}>
                <span>Müşteri <RequiredMark /></span>
                <SearchableRecordPicker
                  options={customers
                    .filter(
                      (customer) =>
                        customer.isActive && customer.type !== "Supplier",
                    )
                    .map((customer) => ({
                      id: customer.id,
                      label: `${customer.code} · ${customer.name}`,
                      description: customer.currencyCode,
                    }))}
                  selectedId={standaloneCustomerId}
                  onSelect={(id) => setStandaloneCustomerId(id)}
                  triggerVariant="ellipsis" modalKeyboard
                  title="Müşteri seçin"
                  placeholder="Müşteri seçin"
                  searchPlaceholder="Müşteri kodu veya unvanıyla ara"
                  emptyMessage="Eşleşen aktif müşteri yok."
                  required
                />
              </label>
              <label className="invoice-date-field">
                <span>Fatura tarihi <RequiredMark /></span>
                <input
                  className="rf-must"
                  type="date"
                  value={invoiceDate}
                  onChange={(event) => setInvoiceDate(event.target.value)}
                  required
                />
              </label>
              <label>
                Fatura türü
                {invoiceTypeSelect}
              </label>
            </RecordFormGroup>
            {renderEDocumentFields(true)}
            {fullPage ? (
              <SalesFormLines
                label="Fatura satırları"
                lines={standaloneLines.length}
                extra="Her satırın stok çıkışı seçilen depodan yapılır."
                totals={standaloneTotalRows}
                totalsLabel="Fatura toplamları"
                notes={
                  <label className="sales-invoice-note">
                    <span>Fatura notu <span className="optional-label">İsteğe bağlı</span></span>
                    <textarea
                      value={invoiceNotes}
                      onChange={(event) => setInvoiceNotes(event.target.value)}
                      maxLength={1000}
                      rows={5}
                      placeholder="Faturaya ilişkin açıklama, sipariş notu veya ödeme bilgisi yazın."
                    />
                    <small className="sales-invoice-note-counter" aria-hidden="true">{invoiceNotes.length} / 1000</small>
                  </label>
                }
              >
                <DocumentInputGrid className="dd-lines" aria-label="Fatura satırları" columnWidths={[54, 232, 177, 96, 133, 94, 84, 52]}>
                  <thead>
                    <tr>
                      <th className="dd-ix">#</th>
                      <th>Stok</th>
                      <th>Depo</th>
                      <th className="dd-num">Miktar</th>
                      <th className="dd-num">Birim fiyat ({standaloneCurrencyCode})</th>
                      <th className="dd-num">İskonto %</th>
                      <th className="dd-num">KDV %</th>
                      <th className="dd-menu" aria-label="Satır işlemleri" />
                    </tr>
                  </thead>
                  <tbody>
                    {standaloneLines.map((line, index) => (
                      <tr key={index}>
                        <td className="dd-ix">{index + 1}</td>
                        <td className="dd-stock-cell">{standaloneStockPicker(line, index)}</td>
                        <td className="dd-stock-cell">{standaloneWarehousePicker(line, index)}</td>
                        <td className="dd-num">{standaloneNumberInput(line, index, "quantity", `Satır ${index + 1} miktar`)}</td>
                        <td className="dd-num">{standaloneNumberInput(line, index, "unitPrice", `Satır ${index + 1} birim fiyat`)}</td>
                        <td className="dd-num">{standaloneNumberInput(line, index, "discountPercent", `Satır ${index + 1} iskonto yüzdesi`)}</td>
                        <td className="dd-num">{standaloneNumberInput(line, index, "vatPercent", `Satır ${index + 1} KDV yüzdesi`)}</td>
                        <td className="dd-menu">{standaloneRemoveButton(index, "dd-line-remove")}</td>
                      </tr>
                    ))}
                    <tr className="dd-new-line">
                      <td colSpan={8}>
                        <button type="button" data-line-add-shortcut title="Ctrl+Shift+Enter ile satır ekle" onClick={addStandaloneLine}>
                          <LineAddLabel />
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </DocumentInputGrid>
              </SalesFormLines>
            ) : (
            <>
            <SalesFormLines label="Fatura satırları" lines={standaloneLines.length} extra={standaloneCurrencyCode} totals={standaloneTotalRows} totalsLabel="Fatura toplamları"
              notes={<label className="sales-invoice-note">
                <span>Fatura notu <span className="optional-label">İsteğe bağlı</span></span>
                <textarea value={invoiceNotes} onChange={(event) => setInvoiceNotes(event.target.value)} maxLength={1000} rows={5} placeholder="Faturaya ilişkin açıklama, sipariş notu veya ödeme bilgisi yazın." />
                <small className="sales-invoice-note-counter" aria-hidden="true">{invoiceNotes.length} / 1000</small>
              </label>}
            >
            <div className="sales-rf-standalone-lines">
              <div className="sales-invoice-standalone-heading sales-rf-group-actions">
                <span className="muted">Her satırın stok çıkışı seçilen depodan yapılır.</span>
                <button
                  type="button"
                  className="secondary"
                  data-line-add-shortcut
                  title="Ctrl+Shift+Enter ile satır ekle"
                  onClick={addStandaloneLine}
                >
                  <Plus size={15} /> Satır ekle
                </button>
              </div>
              {standaloneLines.map((line, index) => (
                <div className="sales-invoice-standalone-line" key={index}>
                  <label className="standalone-stock">
                    Stok
                    {standaloneStockPicker(line, index)}
                  </label>
                  <label className="standalone-warehouse">
                    Depo
                    {standaloneWarehousePicker(line, index)}
                  </label>
                  <label>
                    Miktar
                    {standaloneNumberInput(line, index, "quantity")}
                  </label>
                  <label>
                    Birim fiyat ({standaloneCurrencyCode})
                    {standaloneNumberInput(line, index, "unitPrice")}
                  </label>
                  <label>
                    İskonto %
                    {standaloneNumberInput(line, index, "discountPercent")}
                  </label>
                  <label>
                    KDV %
                    {standaloneNumberInput(line, index, "vatPercent")}
                  </label>
                  {standaloneRemoveButton(index, "icon-button standalone-remove")}
                </div>
              ))}
            </div>
            </SalesFormLines>
            </>
            )}
            {renderInvoiceCustomFields(true)}
            {renderAccountingProfileSelect(true)}
            </>}
          </RecordFormPage>
        )}
      </section>
    </div>
  );
}
