import AdvancedDataGrid from "../../AdvancedDataGrid";
import { RecentCustomerMovements } from "./RecentCustomerMovements";
import { CustomerBankRows, type CustomerBankAccess } from "./CustomerBankAccounts";
import { Building2, ClipboardList, Landmark, MapPin, Phone, ReceiptText, Wallet, type LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { QueryState } from "../../custom-page/usePageQueries";
import { customFieldSpecs } from "../../custom-page/customFields";
import { customerTypeLabel, money2 } from "../customerLabels";
import "./customer-record-overview.css";

type Row = Record<string, unknown>;
type Field = [string, unknown];
const asText = (value: unknown) => typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
const yesNo = (value: unknown) => value === true ? "Evet" : value === false ? "Hayır" : "";
const parts = (...values: unknown[]) => values.map(asText).filter(Boolean).join(" · ");
const fields = (row: Row, keys: [string, string][]): Field[] => keys.map(([label, key]) => [label, row[key]]);
const addressKinds: Record<string, string> = { General: "Genel", Billing: "Fatura", Delivery: "Teslimat" };

function DataFields({ items }: { items: Field[] }) {
  return <dl className="cari-view-fields">{items.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd data-empty={asText(value) ? undefined : ""}>{asText(value) || "—"}</dd>
  </div>)}</dl>;
}

function Section({ title, icon: Icon, children, wide = false }: { title: string; icon: LucideIcon; children: ReactNode; wide?: boolean }) {
  const id = useId();
  return <section className={`cari-view-section${wide ? " is-wide" : ""}`} aria-labelledby={id}>
    <h2 id={id}><Icon size={16} aria-hidden="true" />{title}</h2>{children}
  </section>;
}

const readMessage = (states: (QueryState | undefined)[], loading: string) =>
  states.some((state) => state?.error) ? "Bilgiler alınamadı. Yenile ile tekrar deneyin."
    : states.some((state) => !state?.ran || state.loading) ? loading : null;

export function CustomerRecordOverview({ cardState, addresses, definitions, values, token, movementAccount, balance, bankAccounts }: {
  cardState?: QueryState; addresses?: QueryState; definitions?: QueryState; values?: QueryState;
  token: string; balance?: string; movementAccount?: { id: string; open: () => void };
  bankAccounts?: CustomerBankAccess;
}) {
  const message = readMessage([cardState], "Cari kart yükleniyor…");
  const card = cardState?.rows[0];
  if (message || !card) return <div className="cari-view-overview" aria-label="Cari kart ayrıntıları">
    <Section title="Cari kart" icon={Building2} wide><p className="cari-view-note" role="status">{message ?? "Cari kart bulunamadı."}</p></Section>
  </div>;
  const addressMessage = readMessage([addresses], "Adresler yükleniyor…");
  const customMessage = readMessage([definitions, values], "Özel alanlar yükleniyor…");
  const customValues = new Map((values?.rows ?? []).map(row => [row.code, row.value]));
  const custom = customFieldSpecs(definitions?.rows ?? []).map(({ code, label, inputType }): Field => {
    const value = customValues.get(code);
    const display = inputType !== "checkbox" ? value : value === true || value === "true" ? "Evet" : value === false || value === "false" ? "Hayır" : "";
    return [label, display];
  });
  const defaultAddress = [card.defaultAddressLine, card.defaultAddressCity, card.defaultAddressDistrict, card.defaultAddressPostalCode].some(asText);
  return <div className="cari-view-overview" aria-label="Cari kart ayrıntıları">
    <Section title="Cari kimliği" icon={Building2}>
      <DataFields items={[
        ...fields(card, [["Cari kodu", "code"], ["Ünvan", "name"]]),
        ["Cari türü", customerTypeLabel(asText(card.type))],
        ["Durum", card.isActive === true ? "Aktif" : card.isActive === false ? "Pasif" : ""],
        ...fields(card, [["Cari grubu", "groupName"], ["Grup şirketi / ana firma", "parentCompanyName"]]),
      ]} />
    </Section>
    <Section title="İletişim" icon={Phone}>
      <DataFields items={fields(card, [["Telefon", "phone"], ["E-posta", "email"], ["Web sitesi", "website"], ["Yetkili kişi", "contactName"], ["Yetkili telefonu", "contactPhone"], ["Yetkili e-postası", "contactEmail"]])} />
    </Section>
    {movementAccount && <RecentCustomerMovements key={movementAccount.id} customerId={movementAccount.id} token={token} onOpen={movementAccount.open} />}
    <Section title="Finans ve muhasebe" icon={Wallet}>
      <DataFields items={[
        ...(balance ? [["Bakiye", balance] as Field] : []),
        ...fields(card, [["Döviz", "currencyCode"], ["Vade (gün)", "paymentTermDays"]]),
        ["Risk limiti", typeof card.riskLimit === "number" ? parts(money2(card.riskLimit), card.currencyCode) : ""],
        ...fields(card, [["Fiyat listesi", "priceListCode"], ["Alıcı muhasebe hesabı", "receivableAccountCode"], ["Satıcı muhasebe hesabı", "payableAccountCode"]]),
      ]} />
    </Section>
    <Section title="Vergi ve e-Fatura" icon={ReceiptText}>
      <DataFields items={[
        ...fields(card, [["Vergi dairesi", "taxOffice"], ["Vergi numarası", "taxNumber"], ["T.C. kimlik no", "identityNumber"]]),
        ["E-Fatura mükellefi", yesNo(card.isEInvoiceRegistered)],
        ...(card.isEInvoiceRegistered === true ? fields(card, [["E-Fatura alıcı etiketi (PK)", "eInvoiceRecipientAlias"]]) : []),
      ]} />
    </Section>
    <Section title={bankAccounts?.managed ? "Banka hesapları" : "Banka bilgileri"} icon={Landmark}>
      {bankAccounts && bankAccounts.state.phase !== "legacy"
        ? <CustomerBankRows access={bankAccounts} />
        : <DataFields items={fields(card, [["Banka adı", "bankName"], ["Şube kodu", "bankBranchCode"], ["IBAN", "iban"]])} />}
    </Section>
    <Section title="Özel alanlar" icon={ClipboardList}>
      {customMessage || !custom.length ? <p className="cari-view-note">{customMessage ?? "Tanımlı özel alan yok."}</p> : <DataFields items={custom} />}
    </Section>
    <Section title="Adresler" icon={MapPin} wide>
      {defaultAddress && <div className="cari-view-primary-address">
        <strong>Birincil adres{asText(card.defaultAddressLabel) ? " · " + asText(card.defaultAddressLabel) : ""}</strong>
        <span>{parts(card.defaultAddressLine, card.defaultAddressDistrict, card.defaultAddressCity, card.defaultAddressPostalCode, card.defaultAddressCountryCode)}</span>
      </div>}
      {addressMessage || !addresses?.rows.length ? <p className="cari-view-note">{addressMessage ?? "Kayıtlı ek adres yok."}</p>
        : <div className="cari-overview-grid"><AdvancedDataGrid gridId="customer-overview.addresses" aria-label="Adresler"
            embedded hideFooter hideSearch hideFilters hideExport hideExportCommand hideColumnChooser hidePivot enableRowSelection={false}>
          <thead><tr><th>Tür</th><th>Etiket</th><th>Adres</th><th>Durum</th></tr></thead>
          <tbody>{addresses.rows.map((row, index) => <tr key={asText(row.id) || index}>
            <td>{addressKinds[asText(row.kind)] || "—"}</td>
            <td><span>{asText(row.label) || "—"}</span>{row.isDefault === true && <small className="cari-view-address-meta">Varsayılan</small>}</td>
            <td>{parts(row.addressLine, row.district, row.city, row.postalCode, row.countryCode) || "—"}</td>
            <td>{row.isActive === false ? "Pasif" : row.isActive === true ? "Aktif" : "—"}</td>
          </tr>)}</tbody>
        </AdvancedDataGrid></div>}
    </Section>
  </div>;
}
