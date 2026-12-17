import { NativeSelectEmptyOption } from "../../design/NativeSelectEmptyOption";
import { Fragment, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { isTurkishCountry, normalizeIban, validateCustomerIdentifiers } from "../identifierValidation";
import type {
  CustomerItem,
  CustomerBalance,
  CustomerGroupItem,
  CustomerCompanyOption,
  CustomerLocationDefinitions,
  CustomerCustomFieldDefinition,
} from "../../erp-types";
import {
  CustomerCountryInput,
  CustomerLocationInput,
  CustomerLocationMap,
  turkeyDistrictsForProvince,
} from "./CustomerFormControls";
import SearchableRecordPicker from "../../SearchableRecordPicker";
import { StatusTag } from "../../list-page/StatusTag";
import { customerTypeLabel, customerTypeTone } from "../customerLabels";
import {
  RecordFormGroup,
  RecordFormPage,
  RecordFormTabs,
  RecordFieldChange,
  RequiredMark,
  type RecordFormTab,
} from "../../record-form/RecordForm";

/** "Toptan Gıda · Vade 30 gün · TRY · Vergi no 0680512347" from the stored card (the values as last saved). */
export function customerCardSummary(customer: CustomerItem): ReactNode {
  // Words and values are separate text nodes so the English dictionary can translate the words.
  const parts: ReactNode[] = [
    customer.groupName,
    <><span>Vade</span> <span>{customer.paymentTermDays}</span> <span>gün</span></>,
    customer.currencyCode,
    customer.taxNumber ? <><span>Vergi no</span> <span>{customer.taxNumber}</span></> : null,
    customer.taxOffice,
  ].filter(Boolean);
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 && " · "}
      {part}
    </Fragment>
  ));
}

export type CustomerCreatePageProps = {
  busy: boolean;
  error: string;
  setError: (value: string) => void;
  setModal: (value: boolean) => void;
  create: (event: FormEvent) => void;
  customerCreateTab: string;
  setCustomerCreateTab: (value: string) => void;
  code: string;
  setCode: Dispatch<SetStateAction<string>>;
  name: string;
  setName: Dispatch<SetStateAction<string>>;
  type: CustomerItem["type"];
  setType: Dispatch<SetStateAction<CustomerItem["type"]>>;
  groups: CustomerGroupItem[];
  groupId: string;
  setGroupId: Dispatch<SetStateAction<string>>;
  parentCompanyId: string;
  setParentCompanyId: Dispatch<SetStateAction<string>>;
  companyOptions: CustomerCompanyOption[];
  editingCustomer: CustomerItem | null;
  currencyCode: string;
  setCurrencyCode: Dispatch<SetStateAction<string>>;
  riskLimit: string;
  setRiskLimit: Dispatch<SetStateAction<string>>;
  paymentTermDays: string;
  setPaymentTermDays: Dispatch<SetStateAction<string>>;
  identityNumber: string;
  setIdentityNumber: Dispatch<SetStateAction<string>>;
  taxNumber: string;
  setTaxNumber: Dispatch<SetStateAction<string>>;
  taxOffice: string;
  setTaxOffice: Dispatch<SetStateAction<string>>;
  isEInvoiceRegistered: boolean;
  setIsEInvoiceRegistered: Dispatch<SetStateAction<boolean>>;
  eInvoiceRecipientAlias: string;
  setEInvoiceRecipientAlias: Dispatch<SetStateAction<string>>;
  phone:string; setPhone:Dispatch<SetStateAction<string>>; email:string; setEmail:Dispatch<SetStateAction<string>>; website:string; setWebsite:Dispatch<SetStateAction<string>>;
  contactName:string; setContactName:Dispatch<SetStateAction<string>>; contactPhone:string; setContactPhone:Dispatch<SetStateAction<string>>; contactEmail:string; setContactEmail:Dispatch<SetStateAction<string>>;
  priceListCode:string; setPriceListCode:Dispatch<SetStateAction<string>>; receivableAccountCode:string; setReceivableAccountCode:Dispatch<SetStateAction<string>>; payableAccountCode:string; setPayableAccountCode:Dispatch<SetStateAction<string>>;
  bankName:string; setBankName:Dispatch<SetStateAction<string>>; bankBranchCode:string; setBankBranchCode:Dispatch<SetStateAction<string>>; iban:string; setIban:Dispatch<SetStateAction<string>>;
  addressPostalCode: string;
  setAddressPostalCode: Dispatch<SetStateAction<string>>;
  addressCountry: string;
  setAddressCountry: Dispatch<SetStateAction<string>>;
  addressCity: string;
  setAddressCity: Dispatch<SetStateAction<string>>;
  addressDistrict: string;
  setAddressDistrict: Dispatch<SetStateAction<string>>;
  addressLine: string;
  setAddressLine: Dispatch<SetStateAction<string>>;
  locationDefinitions: CustomerLocationDefinitions;
  addressLatitude: number | null;
  setAddressLatitude: Dispatch<SetStateAction<number | null>>;
  addressLongitude: number | null;
  setAddressLongitude: Dispatch<SetStateAction<number | null>>;
  addressBaseline?: { addressLine: string; city: string; district: string | null; postalCode: string | null; countryCode: string } | null;
  customerCreateFields: CustomerCustomFieldDefinition[];
  customerCreateValues: Record<string, string>;
  customerCreateOriginalValues?: Record<string, string>;
  setCustomerCreateValues: Dispatch<SetStateAction<Record<string, string>>>;
  /** Success message shown in the status bar after "Kaydet ve Yeni". */
  notice?: string;
  /** Tells the container whether the next successful create keeps the form open for another record. */
  setStayAfterSave?: (value: boolean) => void;
  /** Clears every field of a new card back to its default. */
  onReset?: () => void;
  onOpenLedger?: (customer: CustomerItem) => void;
  onOpenInvoices?: (customer: CustomerItem) => void;
  contextBalance?: CustomerBalance | null;
  /** Sections the card adds after its own (edit only: Adresler), each with its own content and save. */
  extraSections?: Array<{ key: string; label: string; count?: number; content: ReactNode }>;
};

export default function CustomerCreatePage({
  busy,
  error,
  setError,
  setModal,
  create,
  customerCreateTab,
  setCustomerCreateTab,
  code,
  setCode,
  name,
  setName,
  type,
  setType,
  groups,
  groupId,
  setGroupId,
  parentCompanyId,
  setParentCompanyId,
  companyOptions,
  editingCustomer,
  currencyCode,
  setCurrencyCode,
  riskLimit,
  setRiskLimit,
  paymentTermDays,
  setPaymentTermDays,
  identityNumber,
  setIdentityNumber,
  taxNumber,
  setTaxNumber,
  taxOffice,
  setTaxOffice,
  isEInvoiceRegistered,
  setIsEInvoiceRegistered,
  eInvoiceRecipientAlias,
  setEInvoiceRecipientAlias,
  phone, setPhone, email, setEmail, website, setWebsite,
  contactName, setContactName, contactPhone, setContactPhone, contactEmail, setContactEmail,
  priceListCode, setPriceListCode, receivableAccountCode, setReceivableAccountCode, payableAccountCode, setPayableAccountCode,
  bankName, setBankName, bankBranchCode, setBankBranchCode, iban, setIban,
  addressPostalCode,
  setAddressPostalCode,
  addressCountry,
  setAddressCountry,
  addressCity,
  setAddressCity,
  addressDistrict,
  setAddressDistrict,
  addressLine,
  setAddressLine,
  locationDefinitions,
  addressLatitude,
  setAddressLatitude,
  addressLongitude,
  setAddressLongitude,
  addressBaseline,
  customerCreateFields,
  customerCreateValues,
  customerCreateOriginalValues,
  setCustomerCreateValues,
  notice,
  setStayAfterSave,
  onReset,
  onOpenLedger,
  onOpenInvoices,
  contextBalance,
  extraSections = [],
}: CustomerCreatePageProps) {
  const parentCompany = companyOptions.find(
    (company) => company.id === parentCompanyId,
  );
  const isEdit = !!editingCustomer;
  const tabs: RecordFormTab[] = [
    { key: "contact", label: "İletişim ve Adres" },
    { key: "finance", label: "Finans ve Muhasebe" },
    { key: "other", label: "Vergi ve E-Fatura" },
  ];
  if (customerCreateFields.length > 0) tabs.push({ key: "custom", label: "Özel Alanlar" });
  for (const section of extraSections) tabs.push({ key: section.key, label: section.label, count: section.count });
  const activeTab = tabs.some((tab) => tab.key === customerCreateTab)
    ? customerCreateTab
    : "contact";
  const requiredFilled = [code.trim(), name.trim(), type, currencyCode.trim()].filter(Boolean).length;
  const eInvoiceWarning = !isEInvoiceRegistered
    ? ""
    : !taxNumber.trim() && !identityNumber.trim()
      ? "E-Fatura mükellefi için vergi no veya T.C. kimlik no girilmedi."
      : !eInvoiceRecipientAlias.trim()
        ? "E-Fatura mükellefi için alıcı etiketi girilmedi."
        : "";
  // Same country rule as the payload: the address country counts only when an address is sent.
  const addressSent = !!(addressLine.trim() || addressCity.trim() || addressDistrict.trim() || addressPostalCode.trim());
  const sentCountry = addressSent ? addressCountry : null;
  const turkishTaxNumber = isTurkishCountry(sentCountry);
  const identifierErrors = validateCustomerIdentifiers(
    { taxNumber, identityNumber, iban, countryCode: sentCountry },
    editingCustomer,
  );
  // Inline errors appear once a field was left or a save was attempted, not while the first digits are typed.
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const touch = (field: string) => setTouched((current) => ({ ...current, [field]: true }));
  const fieldError = (field: "taxNumber" | "identityNumber" | "iban") =>
    touched[field] ? identifierErrors[field] : undefined;
  tabs[1].warning = !!fieldError("iban");
  tabs[2].warning = !!eInvoiceWarning || !!fieldError("taxNumber") || !!fieldError("identityNumber");
  const hasUnsavedInput = !isEdit && !!(code.trim() || name.trim());
  const previousField = (current: string | boolean | null | undefined, previous: string | boolean | null | undefined, child: ReactNode) => {
    const changed = isEdit && String(current ?? "") !== String(previous ?? "");
    return isEdit ? <RecordFieldChange changed={changed} previous={previous == null || previous === "" ? "—" : String(previous)}>{child}</RecordFieldChange> : child;
  };

  return (
    <RecordFormPage
      // Record form v3 (mockup 03 card head): the account's name as the title, code, status and type tags and a short
      // summary under it. A new card keeps its title.
      title={isEdit && editingCustomer ? editingCustomer.name : "Cari Kart Tanımlama"}
      subtitle={
        isEdit && editingCustomer ? (
          <>
            <span className="rf-code">{editingCustomer.code}</span>
            <StatusTag tone={editingCustomer.isActive ? "ok" : "off"}>{editingCustomer.isActive ? "Aktif" : "Pasif"}</StatusTag>
            <StatusTag tone={customerTypeTone(editingCustomer.type)}>{customerTypeLabel(editingCustomer.type)}</StatusTag>
            {editingCustomer.isEInvoiceRegistered && <StatusTag tone="ok">e-Fatura</StatusTag>}
            <span>{customerCardSummary(editingCustomer)}</span>
          </>
        ) : <><span>{customerTypeLabel(type)}</span>{code.trim() && <span className="rf-code">{code.trim()}</span>}</>
      }
      mode={isEdit ? "edit" : "create"}
      busy={busy}
      saveLabel={isEdit ? "Değişiklikleri Kaydet" : "Cari Kartı Kaydet"}
      formId="customer-create-form"
      onSubmit={(event) => {
        setTouched({ taxNumber: true, identityNumber: true, iban: true });
        create(event);
      }}
      onCancel={() => setModal(false)}
      onSaveIntent={setStayAfterSave}
      onReset={onReset}
      aside={isEdit && editingCustomer ? <>
        <RecordFormGroup title="Cari özeti">
          <output className="rf-context-metric">{contextBalance ? `${Math.abs(contextBalance.balance).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${contextBalance.currencyCode}` : "—"}</output>
          <dl className="rf-context-facts">
            <div><dt>Cari kodu</dt><dd>{editingCustomer.code || "—"}</dd></div>
            <div><dt>Cari türü</dt><dd>{customerTypeLabel(editingCustomer.type) || "—"}</dd></div>
            <div><dt>Durum</dt><dd>{editingCustomer.isActive ? "Aktif" : "Pasif"}</dd></div>
            <div><dt>Risk limiti</dt><dd>{editingCustomer.riskLimit == null ? "—" : `${editingCustomer.riskLimit.toLocaleString("tr-TR")} ${editingCustomer.currencyCode}`}</dd></div>
            <div><dt>Bakiye yönü</dt><dd>{contextBalance ? contextBalance.balanceSide === "Debit" ? "Borç" : contextBalance.balanceSide === "Credit" ? "Alacak" : "Dengeli" : "—"}</dd></div>
          </dl>
        </RecordFormGroup>
        <RecordFormGroup title="İlgili kayıtlar">
          <div className="rf-context-related">
            <button type="button" onClick={() => onOpenLedger?.(editingCustomer)}>Cari hareketleri <span className="rf-context-arrow" aria-hidden="true">›</span></button>
            <button type="button" onClick={() => onOpenInvoices?.(editingCustomer)}>Satış faturaları <span className="rf-context-arrow" aria-hidden="true">›</span></button>
          </div>
        </RecordFormGroup>
      </> : <RecordFormGroup title="Yeni cari özeti"><dl className="rf-context-facts"><div><dt>Cari türü</dt><dd>{customerTypeLabel(type) || "—"}</dd></div><div><dt>Cari kodu</dt><dd>{code.trim() || "—"}</dd></div><div><dt>Döviz</dt><dd>{currencyCode || "—"}</dd></div><div><dt>Vade</dt><dd>{paymentTermDays ? `${paymentTermDays} gün` : "—"}</dd></div></dl></RecordFormGroup>}
      error={error}
      onDismissError={() => setError("")}
      status={
        <>
          <span>
            Zorunlu alanlar: <b>{requiredFilled} / 4</b>
          </span>
          {eInvoiceWarning && <span className="rf-status-warning">{eInvoiceWarning}</span>}
          {notice && <span className="rf-status-notice">{notice}</span>}
          {hasUnsavedInput && <span className="rf-status-end">Kaydedilmemiş değişiklik var</span>}
        </>
      }
    >
        <RecordFormGroup title="Cari Kimliği" bodyClassName="rf-identity">
            {previousField(code, editingCustomer?.code, <label>
              <span>Cari kodu <RequiredMark /></span>
              <input
                className="rf-must rf-mono"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                maxLength={64}
                placeholder="Örn. C-1001"
              />
            </label>)}
            {previousField(name, editingCustomer?.name, <label className="rf-span-2">
              <span>Ünvan <RequiredMark /></span>
              <input
                className="rf-must"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={200}
                placeholder="Firma veya kişi adı"
              />
            </label>)}
            {previousField(type, editingCustomer?.type, <label>
              <span>Cari türü <RequiredMark /></span>
              <select
                className="rf-must"
                value={type}
                onChange={(e) => setType(e.target.value as CustomerItem["type"])}
              >
                <option value="Customer">Müşteri</option>
                <option value="Supplier">Tedarikçi</option>
                <option value="Both">Müşteri & Tedarikçi</option>
                <option value="Dealer">Bayi</option>
                <option value="Employee">Personel</option>
              </select>
            </label>)}
            {previousField(groups.find((group) => group.id === groupId)?.name, editingCustomer?.groupName, <label>
              Cari grubu
              <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">Grup atama</option>
                {groups
                  .filter((x) => x.isActive || x.id === editingCustomer?.groupId)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}{!x.isActive ? " (Pasif)" : ""}
                    </option>
                  ))}
              </select>
            </label>)}
                  </RecordFormGroup>

        <RecordFormTabs
          tabs={tabs}
          active={activeTab}
          onChange={setCustomerCreateTab}
          label="Cari form bölümleri"
        >
            {activeTab === "contact" && (
              <div className="rf-columns">
                <RecordFormGroup title="İletişim">
                    {previousField(phone, editingCustomer?.phone, <label>Telefon<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={40} /></label>)}
                    {previousField(email, editingCustomer?.email, <label>Kurumsal e-posta<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} /></label>)}
                    {previousField(website, editingCustomer?.website, <label>Web sitesi<input type="url" value={website} onChange={(event) => setWebsite(event.target.value)} maxLength={255} placeholder="https://…" /></label>)}
                                  </RecordFormGroup>
                <RecordFormGroup title="Yetkili Kişi">
                    {previousField(contactName, editingCustomer?.contactName, <label>Yetkili kişi<input value={contactName} onChange={(event) => setContactName(event.target.value)} maxLength={160} /></label>)}
                    {previousField(contactPhone, editingCustomer?.contactPhone, <label>Yetkili telefon<input type="tel" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} maxLength={40} /></label>)}
                    {previousField(contactEmail, editingCustomer?.contactEmail, <label>Yetkili e-posta<input type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} maxLength={254} /></label>)}
                                  </RecordFormGroup>
                <RecordFormGroup title="Adres">
                    {previousField(addressCountry, addressBaseline?.countryCode, <CustomerCountryInput
                      value={addressCountry}
                      onChange={(value) => {
                        setAddressCountry(value);
                        setAddressCity("");
                        setAddressDistrict("");
                      }}
                    />)}
                    <div className="rf-pair">
                      {previousField(addressCity, addressBaseline?.city, <CustomerLocationInput
                        id="customer-create-province"
                        label="İl"
                        optional={false}
                        value={addressCity}
                        options={addressCountry === "TR" ? locationDefinitions.provinces : []}
                        required={
                          !!(
                            addressLine.trim() ||
                            addressDistrict.trim() ||
                            addressPostalCode.trim()
                          )
                        }
                        onChange={(value) => {
                          setAddressCity(value);
                          setAddressDistrict("");
                        }}
                      />)}
                      {previousField(addressDistrict, addressBaseline?.district, <CustomerLocationInput
                        id="customer-create-district"
                        label="İlçe"
                        optional={false}
                        value={addressDistrict}
                        options={
                          addressCountry === "TR"
                            ? turkeyDistrictsForProvince(
                                addressCity,
                                locationDefinitions.provinces,
                                locationDefinitions.districts,
                              )
                            : []
                        }
                        onChange={setAddressDistrict}
                      />)}
                    </div>
                    {previousField(addressPostalCode, addressBaseline?.postalCode, <label className="rf-short">
                      Posta kodu
                      <input
                        value={addressPostalCode}
                        onChange={(e) => setAddressPostalCode(e.target.value)}
                        maxLength={20}
                      />
                    </label>)}
                    {previousField(addressLine, addressBaseline?.addressLine, <label>
                      Adres
                      <textarea
                        value={addressLine}
                        onChange={(e) => setAddressLine(e.target.value)}
                        maxLength={400}
                        required={
                          !!(
                            addressCity.trim() ||
                            addressDistrict.trim() ||
                            addressPostalCode.trim()
                          )
                        }
                        placeholder="Mahalle, cadde, sokak ve kapı no"
                      />
                    </label>)}
                                  </RecordFormGroup>
                <div className="rf-columns-wide">
                  <CustomerLocationMap
                    latitude={addressLatitude}
                    longitude={addressLongitude}
                    onChange={(latitude, longitude) => {
                      setAddressLatitude(latitude);
                      setAddressLongitude(longitude);
                    }}
                  />
                </div>
              </div>
            )}
            {activeTab === "finance" && (
              <div className="rf-columns">
                <RecordFormGroup title="Finans">
                    <div className="rf-pair">
                      {previousField(currencyCode, editingCustomer?.currencyCode, <label>
                        <span>Döviz kodu <RequiredMark /></span>
                        <input
                          className="rf-must rf-mono"
                          value={currencyCode}
                          onChange={(e) => setCurrencyCode(e.target.value.toUpperCase().slice(0, 3))}
                          required
                          maxLength={3}
                          placeholder="TRY"
                        />
                      </label>)}
                      {previousField(paymentTermDays, editingCustomer ? String(editingCustomer.paymentTermDays) : undefined, <label>
                        Vade günü
                        <input
                          className="rf-num"
                          type="number"
                          min="0"
                          max="3650"
                          value={paymentTermDays}
                          onChange={(e) => setPaymentTermDays(e.target.value)}
                        />
                      </label>)}
                    </div>
                    {previousField(riskLimit, editingCustomer?.riskLimit == null ? "" : String(editingCustomer.riskLimit), <label>
                      Risk limiti
                      <input
                        className="rf-num"
                        type="number"
                        min="0"
                        step="0.01"
                        value={riskLimit}
                        onChange={(e) => setRiskLimit(e.target.value)}
                        placeholder="Belirtilmedi"
                      />
                    </label>)}
                    {previousField(priceListCode, editingCustomer?.priceListCode, <label>Fiyat listesi kodu<input value={priceListCode} onChange={(event) => setPriceListCode(event.target.value)} maxLength={40} placeholder="Standart" /></label>)}
                                  </RecordFormGroup>
                <RecordFormGroup title="Muhasebe ve Banka">
                    <div className="rf-pair">
                    {previousField(receivableAccountCode, editingCustomer?.receivableAccountCode, <label>Alıcı muhasebe hesabı<input className="rf-mono" value={receivableAccountCode} onChange={(event) => setReceivableAccountCode(event.target.value)} maxLength={40} placeholder="120" /></label>)}
                      {previousField(payableAccountCode, editingCustomer?.payableAccountCode, <label>Satıcı muhasebe hesabı<input className="rf-mono" value={payableAccountCode} onChange={(event) => setPayableAccountCode(event.target.value)} maxLength={40} placeholder="320" /></label>)}
                    </div>
                    <div className="rf-pair">
                      {previousField(bankName, editingCustomer?.bankName, <label>Banka adı<input value={bankName} onChange={(event) => setBankName(event.target.value)} maxLength={120} /></label>)}
                      {previousField(bankBranchCode, editingCustomer?.bankBranchCode, <label>Şube kodu<input value={bankBranchCode} onChange={(event) => setBankBranchCode(event.target.value)} maxLength={40} /></label>)}
                    </div>
                    {previousField(iban, editingCustomer?.iban, <label>
                      IBAN
                      <input
                        className="rf-mono"
                        value={iban}
                        onChange={(event) => setIban(normalizeIban(event.target.value))}
                        onBlur={() => touch("iban")}
                        maxLength={34}
                        placeholder="TR…"
                        aria-invalid={fieldError("iban") ? true : undefined}
                      />
                      {fieldError("iban") && <small className="rf-field-error" role="alert">{fieldError("iban")}</small>}
                    </label>)}
                                  </RecordFormGroup>
                <RecordFormGroup title="Bağlı Firma">
                    {previousField(parentCompany?.name, editingCustomer?.parentCompanyName, <label>
                      Grup şirketi / Ana firma
                      <SearchableRecordPicker
                        options={companyOptions
                          .filter((company) => company.id !== editingCustomer?.id)
                          .map((company) => ({
                            id: company.id,
                            label: `${company.code} · ${company.name}`,
                          }))}
                        selectedId={parentCompanyId}
                        selectedLabel={
                          parentCompany
                            ? `${parentCompany.code} · ${parentCompany.name}`
                            : undefined
                        }
                        onSelect={setParentCompanyId}
                        title="Ana firma seçin"
                        placeholder="Bağımsız firma"
                        searchPlaceholder="Firma kodu veya adıyla ara"
                        emptyMessage="Aramanızla eşleşen firma bulunamadı."
                        triggerVariant="ellipsis"
                        clearable
                        clearLabel="Bağımsız firma"
                      />
                      <small>Bu cari seçilen ana firmanın alt firması olur.</small>
                    </label>)}
                                  </RecordFormGroup>
              </div>
            )}
            {activeTab === "other" && (
              <div className="rf-columns">
                <RecordFormGroup title="Vergi ve Kimlik">
                    {previousField(taxOffice, editingCustomer?.taxOffice, <label>
                      Vergi dairesi
                      <input
                        value={taxOffice}
                        onChange={(e) => setTaxOffice(e.target.value)}
                        maxLength={120}
                      />
                    </label>)}
                    {previousField(taxNumber, editingCustomer?.taxNumber, <label>
                      Vergi numarası
                      <input
                        className="rf-mono"
                        inputMode={turkishTaxNumber ? "numeric" : "text"}
                        value={taxNumber}
                        onChange={(e) =>
                          setTaxNumber(turkishTaxNumber ? e.target.value.replace(/\D/g, "").slice(0, 10) : e.target.value)
                        }
                        onBlur={() => touch("taxNumber")}
                        maxLength={turkishTaxNumber ? 10 : 32}
                        placeholder={turkishTaxNumber ? "10 haneli VKN" : "VKN"}
                        aria-invalid={fieldError("taxNumber") ? true : undefined}
                      />
                      {fieldError("taxNumber") && <small className="rf-field-error" role="alert">{fieldError("taxNumber")}</small>}
                    </label>)}
                    {previousField(identityNumber, editingCustomer?.identityNumber, <label>
                      T.C. kimlik no
                      <input
                        className="rf-mono"
                        inputMode="numeric"
                        value={identityNumber}
                        onChange={(e) =>
                          setIdentityNumber(e.target.value.replace(/\D/g, "").slice(0, 11))
                        }
                        onBlur={() => touch("identityNumber")}
                        maxLength={11}
                        placeholder="11 haneli TCKN"
                        aria-invalid={fieldError("identityNumber") ? true : undefined}
                      />
                      {fieldError("identityNumber") && <small className="rf-field-error" role="alert">{fieldError("identityNumber")}</small>}
                    </label>)}
                                  </RecordFormGroup>
                <RecordFormGroup title="E-Fatura">
                    {previousField(isEInvoiceRegistered, editingCustomer?.isEInvoiceRegistered, <label className="rf-check">
                      <input
                        type="checkbox"
                        checked={isEInvoiceRegistered}
                        onChange={(event) => setIsEInvoiceRegistered(event.target.checked)}
                      />
                      E-Fatura mükellefi
                    </label>)}
                    {isEInvoiceRegistered ? previousField(eInvoiceRecipientAlias, editingCustomer?.eInvoiceRecipientAlias, <label>
                        Alıcı etiketi (PK)
                        <input
                          className="rf-mono"
                          value={eInvoiceRecipientAlias}
                          onChange={(event) => setEInvoiceRecipientAlias(event.target.value)}
                          maxLength={255}
                          placeholder="urn:mail:..."
                        />
                        <small>GİB kayıtlı e-fatura alıcısının posta kutusu adresi.</small>
                      </label>) : <small>Mükellef seçildiğinde alıcı posta kutusu etiketi girilebilir.</small>}
                                  </RecordFormGroup>
              </div>
            )}
            {activeTab === "custom" && (
              <RecordFormGroup title="Cari Özel Alanları">
                  <small>Zorunlu değerler cari kartıyla birlikte kaydedilir.</small>
                  <div className="rf-custom-grid">
                    {customerCreateFields.map((field) => (
                      previousField(customerCreateValues[field.code] || "", customerCreateOriginalValues?.[field.code], <label key={field.id}>
                        <span>
                          {field.label}
                          {field.isRequired && <RequiredMark />}
                        </span>
                        {field.dataType === "Boolean" ? (
                          <select
                            required={field.isRequired}
                            value={customerCreateValues[field.code] || ""}
                            onChange={(e) =>
                              setCustomerCreateValues((current) => ({
                                ...current,
                                [field.code]: e.target.value,
                              }))
                            }
                          >
                            <NativeSelectEmptyOption value={customerCreateValues[field.code] || ""} required={field.isRequired}>Seçin</NativeSelectEmptyOption>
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
                            maxLength={field.dataType === "Text" ? field.maxLength : undefined}
                            required={field.isRequired}
                            value={customerCreateValues[field.code] || ""}
                            onChange={(e) =>
                              setCustomerCreateValues((current) => ({
                                ...current,
                                [field.code]: e.target.value,
                              }))
                            }
                          />
                        )}
                        <small>
                        </small>
                      </label>)
                    ))}
                  </div>
                              </RecordFormGroup>
            )}
            {extraSections.find((section) => section.key === activeTab)?.content}
        </RecordFormTabs>
    </RecordFormPage>
  );
}
