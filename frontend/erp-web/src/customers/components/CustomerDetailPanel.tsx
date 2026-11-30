import { useEffect, useRef, type ReactNode } from "react";
import type { BuiltInScreenLayoutField, CustomerAddressItem, CustomerBalance, CustomerItem } from "../../erp-types";
import { RecordDetailPanel, type RecordDetailFact, type RecordDetailTab } from "../../list-page/RecordDetailPanel";
import { StatusTag } from "../../list-page/StatusTag";
import { customerTypeLabel, customerTypeTone, money2 } from "../customerLabels";

export type CustomerDetailTab = string;
type Props = {
  customer: CustomerItem;
  tab: CustomerDetailTab;
  fields: BuiltInScreenLayoutField[];
  address: CustomerAddressItem | null;
  addressLoaded: boolean;
  balance: CustomerBalance | null;
  balanceError: string;
  busy?: boolean;
  onTabChange: (tab: CustomerDetailTab) => void;
  onOpen: () => void;
  onClose: () => void;
  takeFocus?: () => boolean;
  onInvoices: () => void;
  onPurchaseInvoices: () => void;
  onLedger: () => void;
  onAddresses: () => void;
  onFields: () => void;
  onToggleActive?: () => void;
  showFields?: boolean;
};

const fallbackSection = (key: string) =>
  ["groupName", "taxNumber", "identityNumber"].includes(key) ? "Genel Bilgiler" :
    ["currencyCode", "paymentTermDays", "riskLimit"].includes(key) ? "Finans" : key === "taxOffice" ? "Diğer" : "Genel Bilgiler";

export function CustomerDetailPanel({ customer, tab, fields, address, addressLoaded, balance, balanceError, busy = false, onTabChange, onOpen, onClose, takeFocus, onInvoices, onPurchaseInvoices, onLedger, onAddresses, onToggleActive }: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!takeFocus?.() || typeof window.matchMedia !== "function" || !window.matchMedia("(max-width: 1099px)").matches) return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
  }, []);
  const sections = [...new Set(fields.map((field) => field.section?.trim() || fallbackSection(field.key)))];
  const tabs: RecordDetailTab[] = [
    { id: "summary", label: "Özet" },
    ...sections.map((section) => ({ id: `section:${section}`, label: section })),
    { id: "contact", label: "İletişim" },
  ];
  const activeTab = tabs.some((item) => item.id === tab) ? tab : "summary";
  const activeSection = activeTab.startsWith("section:") ? activeTab.slice("section:".length) : null;
  const sectionFields = fields.filter((field) => activeSection !== null && (field.section?.trim() || fallbackSection(field.key)) === activeSection);
  const valueFor = (key: string): ReactNode => {
    switch (key) {
      case "groupName": return customer.groupName || "Atanmamış";
      case "taxNumber": return customer.taxNumber || "—";
      case "identityNumber": return customer.identityNumber || "—";
      case "taxOffice": return customer.taxOffice || "—";
      case "currencyCode": return customer.currencyCode;
      case "paymentTermDays": return <>{customer.paymentTermDays} gün</>;
      case "riskLimit": return customer.riskLimit == null ? "Belirtilmedi" : `${money2(customer.riskLimit)} ${customer.currencyCode}`;
      default: return "—";
    }
  };
  const limit = balance?.riskLimit ?? null;
  const usage = balance && balance.currencyCode === customer.currencyCode && limit && limit > 0
    ? balance.balanceSide === "Debit" ? (Math.abs(balance.balance) / limit) * 100 : 0
    : null;
  const amount = balance ? `${money2(balance.balanceSide === "Balanced" ? 0 : Math.abs(balance.balance))} ${balance.currencyCode}` : "—";
  const facts: RecordDetailFact[] = activeTab === "contact" ? [
    { label: "Telefon", value: customer.phone }, { label: "Kurumsal e-posta", value: customer.email },
    { label: "Yetkili kişi", value: customer.contactName }, { label: "Yetkili telefon", value: customer.contactPhone },
    { label: "e-Fatura alıcı etiketi", value: customer.eInvoiceRecipientAlias },
  ] : activeSection ? sectionFields.map((field) => ({ label: field.label, value: valueFor(field.key) })) : [
    { label: "Grup", value: customer.groupName }, { label: "Vergi / kimlik no", value: customer.taxNumber || customer.identityNumber },
    { label: "Vergi dairesi", value: customer.taxOffice }, { label: "Döviz", value: customer.currencyCode },
    { label: "Risk limiti", value: balance?.riskLimit == null ? "Belirtilmedi" : `${money2(balance.riskLimit)} ${balance.currencyCode}` },
  ];
  const related = [
    { label: "Cari hareketleri", onClick: onLedger },
    ...(customer.type !== "Supplier" ? [{ label: "Satış faturaları", onClick: onInvoices }] : []),
    ...(customer.type !== "Customer" ? [{ label: "Alış faturaları", onClick: onPurchaseInvoices }] : []),
    { label: "Adresler", onClick: onAddresses },
  ];
  return <RecordDetailPanel
    ref={panelRef} className="sales-ld" ariaLabel="Cari hesap özeti" code={customer.code} kind="Cari hesap" title={customer.name}
    tags={<><StatusTag tone={customerTypeTone(customer.type)}>{customerTypeLabel(customer.type)}</StatusTag><StatusTag tone={customer.isActive ? "ok" : "off"}>{customer.isActive ? "Aktif" : "Pasif"}</StatusTag>{customer.isEInvoiceRegistered && <StatusTag tone="ok">e-Fatura</StatusTag>}</>}
    metrics={[
      { label: "Bakiye", value: amount, subline: balance?.balanceSide === "Debit" ? "Borç" : balance?.balanceSide === "Credit" ? "Alacak" : balance ? "Dengede" : undefined },
      { label: "Limit kullanımı", value: usage == null ? "—" : `%${usage.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`, tone: usage != null && usage > 100 ? "bad" : undefined },
    ]}
    tabs={tabs} activeTab={activeTab} onTabChange={onTabChange} facts={facts}
    relatedLabel="İlgili kayıtlar" related={related}
    error={balanceError || undefined}
    note={!balance || balanceError ? undefined : "Bakiye cari döviziyle gösterilir; farklı dövizli hareketler ayrıştırılmaz."}
    danger={onToggleActive ? { label: customer.isActive ? "Pasife al" : "Etkinleştir", onClick: onToggleActive, disabled: busy } : undefined}
    onOpen={onOpen} openDisabled={busy} onClose={onClose} tabIndex={-1}
    onKeyDown={(event) => {
      if (event.key !== "Escape" || typeof window.matchMedia !== "function" || !window.matchMedia("(max-width: 1099px)").matches || event.defaultPrevented) return;
      event.preventDefault(); event.stopPropagation(); returnFocus.current?.focus(); onClose();
    }}
  >
    {activeTab === "summary" && <div className="nx-detail-address">
      <small>Varsayılan adres</small>
      {!addressLoaded ? <span>Yükleniyor…</span> : address ? <><span>{address.label}</span><span>{address.addressLine}{address.district ? `, ${address.district}` : ""}</span><span>{address.city}{address.postalCode ? ` · ${address.postalCode}` : ""} · {address.countryCode}</span></> : <span>Varsayılan adres tanımlanmamış.</span>}
    </div>}
  </RecordDetailPanel>;
}
