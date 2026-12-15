import { useState } from "react";
import {
  RecordFormGroup,
  RecordFormPage,
  RecordFormTabs,
  RequiredMark,
} from "../../record-form/RecordForm";
import { DetailContext, DetailKeyValues } from "../../document-detail/DocumentDetailLayout";
import "../../finance-record-forms.css";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import { StatusTag } from "../../list-page/StatusTag";
import type { Facility, ScreenField, Security } from "../types";

const defaultSecurityFields: ScreenField[] = [
  { key: "code", label: "Kod / tür", visible: true, position: 0 },
  { key: "facilityCode", label: "Bağlı kredi", visible: true, position: 1 },
  { key: "parties", label: "Veren → lehtar", visible: true, position: 2 },
  { key: "amount", label: "Tutar", visible: true, position: 3 },
  { key: "commissionAmount", label: "Komisyon", visible: true, position: 4 },
  { key: "issueDate", label: "Düzenleme", visible: true, position: 5 },
  { key: "expiryDate", label: "Vade", visible: true, position: 6 },
  { key: "status", label: "Durum", visible: true, position: 7 },
  { key: "actions", label: "İşlem", visible: true, position: 9, fixed: true },
];

type Props = {
  isAdmin: boolean;
  showCreateForm?: boolean;
  visibleFields?: ScreenField[];
  onNavigate?: (page: string, label?: string) => void;
  /** Rendered inside the opened credit's "Teminatlar" tab. */
  embedded?: boolean;
  /** The page's save error, shown on the record form. */
  error?: string;
  onDismissError?: () => void;
  facilities: Facility[];
  securities: Security[];
  expiringCount: number;
  expiredCount: number;
  busy: boolean;
  facilityId: string;
  type: "Guarantee" | "Collateral";
  code: string;
  issuer: string;
  beneficiary: string;
  amount: string;
  commission: string;
  issueDate: string;
  expiryDate: string;
  notes: string;
  formatMoney: (amount: number, currency: string) => string;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onClose: (security: Security, status: "Released" | "Called") => void;
  onFacilityChange: (value: string) => void;
  onTypeChange: (value: "Guarantee" | "Collateral") => void;
  onCodeChange: (value: string) => void;
  onIssuerChange: (value: string) => void;
  onBeneficiaryChange: (value: string) => void;
  onAmountChange: (value: string) => void;
  onCommissionChange: (value: string) => void;
  onIssueDateChange: (value: string) => void;
  onExpiryDateChange: (value: string) => void;
  onNotesChange: (value: string) => void;
};

const MONEY_KEYS = new Set(["amount", "commissionAmount"]);
const SECURITY_WIDTHS: Record<string, number> = { code: 150, facilityCode: 110, parties: 220, amount: 120, commissionAmount: 100, issueDate: 95, expiryDate: 95, status: 100, notes: 160, actions: 170 };

export function CreditSecuritiesPanel(props: Props) {
  const [activeSection, setActiveSection] = useState("identity");
  const currency =
    props.facilities.find((facility) => facility.id === props.facilityId)
      ?.currencyCode || "Krediyle aynı";
  const columns = (props.visibleFields ?? defaultSecurityFields).filter(
    (field) => field.key !== "actions" || props.isAdmin,
  );
  const renderCell = (item: Security, key: string) => {
    switch (key) {
      case "code":
        return (
          <>
            {item.code}
            <small>
              {item.type === "Guarantee" ? "Teminat mektubu" : "Rehin / ipotek"}
            </small>
          </>
        );
      case "facilityCode":
        return item.facilityCode;
      case "parties":
        return (
          <>
            {item.issuer} → {item.beneficiary}
          </>
        );
      case "amount":
        return props.formatMoney(item.amount, item.currencyCode);
      case "commissionAmount":
        return props.formatMoney(item.commissionAmount, item.currencyCode);
      case "issueDate":
        return item.issueDate;
      case "expiryDate":
        return item.expiryDate;
      case "status":
        return (
          <StatusTag
            tone={
              item.status === "Released"
                ? "off"
                : item.status === "Called"
                  ? "bad"
                  : item.alert === "Expired"
                    ? "bad"
                    : item.alert === "Expiring"
                      ? "warn"
                      : "ok"
            }
          >
            {item.status === "Released"
              ? "Serbest"
              : item.status === "Called"
                ? "Çağrıldı"
                : item.alert === "Expired"
                  ? "Vadesi geçti"
                  : item.alert === "Expiring"
                    ? "Yaklaşıyor"
                    : "Etkin"}
          </StatusTag>
        );
      case "notes":
        return item.notes || "—";
      case "actions":
        return (
          item.status === "Active" && (
            <div className="credit-row-actions">
              <button
                type="button"
                className="row-action"
                disabled={props.busy}
                onClick={() => props.onClose(item, "Released")}
              >
                Serbest bırak
              </button>
              <button
                type="button"
                className="row-action danger-action"
                disabled={props.busy}
                onClick={() => props.onClose(item, "Called")}
              >
                Çağır
              </button>
            </div>
          )
        );
      default:
        return null;
    }
  };
  // The create route (finance-credit-security-create) is a full-page record form; the credit surface embeds the list.
  if (props.showCreateForm)
    return props.isAdmin ? (
        <RecordFormPage
          confirmCancel
          error={props.error}
          onDismissError={props.onDismissError}
          title="Teminat kaydı"
          subtitle={<span>{props.code || "Yeni kayıt"} · {props.facilities.find((facility) => facility.id === props.facilityId)?.code ?? "Kredi seçilmedi"} · {props.type === "Guarantee" ? "Banka teminatı" : "Rehin / ipotek"}</span>}
          mode="create"
          busy={props.busy}
          saveLabel="Teminatı kaydet"
          onSubmit={(event) => {
            if (!props.facilityId) {
              event.preventDefault();
              return;
            }
            props.onSubmit(event as React.FormEvent<HTMLFormElement>);
          }}
          onCancel={() =>
            props.onNavigate?.(
              "finance-credit-facilities",
              "Krediler & Finansman",
            )
          }
          status={<span>Vade uyarısı 30 gün kala gösterilir.</span>}
          aside={<DetailContext title="Teminat bağlamı" hint={props.code || "Yeni kayıt"}><DetailKeyValues items={[{ label: "Bağlı kredi", value: props.facilities.find((facility) => facility.id === props.facilityId)?.code ?? "—" }, { label: "Finansman kurumu", value: props.facilities.find((facility) => facility.id === props.facilityId)?.lenderName ?? "—" }, { label: "Döviz", value: props.facilities.find((facility) => facility.id === props.facilityId)?.currencyCode ?? "—" }, { label: "Tür", value: props.type === "Guarantee" ? "Banka teminatı" : "Rehin / ipotek" }]} /></DetailContext>}
        >
          <RecordFormTabs tabs={[{ key: "identity", label: "Kimlik" }, { key: "parties", label: "Taraflar" }, { key: "terms", label: "Tutar ve vade" }]} active={activeSection} onChange={setActiveSection} label="Teminat bölümleri">
          <div data-rf-section="identity" hidden={activeSection !== "identity"}><RecordFormGroup title="Teminat Kimliği" bodyClassName="rf-identity">
            <label>
              <span>
                Kod
                <RequiredMark />
              </span>
              <input
                className="rf-must rf-mono"
                value={props.code}
                onChange={(event) => props.onCodeChange(event.target.value)}
                maxLength={40}
                required
                placeholder="TMN-001"
              />
            </label>
            <label>
              <span>
                Bağlı kredi
                <RequiredMark />
              </span>
              <select
                className="rf-must"
                value={props.facilityId}
                onChange={(event) => props.onFacilityChange(event.target.value)}
                required
              >
                <option value="" hidden disabled>Kredi seçin</option>
                {props.facilities.map((facility) => (
                  <option key={facility.id} value={facility.id}>
                    {facility.code} · {facility.lenderName} ·{" "}
                    {facility.currencyCode}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kayıt türü
              <select
                value={props.type}
                onChange={(event) =>
                  props.onTypeChange(
                    event.target.value as "Guarantee" | "Collateral",
                  )
                }
              >
                <option value="Guarantee">Banka teminatı</option>
                <option value="Collateral">Rehin / ipotek</option>
              </select>
            </label>
          </RecordFormGroup></div>
          <div data-rf-section="parties" hidden={activeSection !== "parties"}><RecordFormGroup title="Taraflar">
              <label>
                <span>
                  Veren kurum / taraf
                  <RequiredMark />
                </span>
                <input
                  className="rf-must"
                  value={props.issuer}
                  onChange={(event) => props.onIssuerChange(event.target.value)}
                  maxLength={160}
                  required
                />
              </label>
              <label>
                <span>
                  Lehtar
                  <RequiredMark />
                </span>
                <input
                  className="rf-must"
                  value={props.beneficiary}
                  onChange={(event) =>
                    props.onBeneficiaryChange(event.target.value)
                  }
                  maxLength={160}
                  required
                />
              </label>
            </RecordFormGroup></div>
            <div data-rf-section="terms" hidden={activeSection !== "terms"}><RecordFormGroup title="Tutar ve Vade">
              <div className="rf-pair">
                <label>
                  <span>
                    Tutar
                    <RequiredMark />
                  </span>
                  <input
                    className="rf-must rf-num"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={props.amount}
                    onChange={(event) =>
                      props.onAmountChange(event.target.value)
                    }
                    required
                  />
                </label>
                <label>
                  Komisyon tutarı
                  <input
                    className="rf-num"
                    type="number"
                    min="0"
                    step="0.01"
                    value={props.commission}
                    onChange={(event) =>
                      props.onCommissionChange(event.target.value)
                    }
                  />
                </label>
              </div>
              <label>
                Komisyon/vade para birimi
                <input value={currency} readOnly />
              </label>
              <div className="rf-pair">
                <label>
                  <span>
                    Düzenleme tarihi
                    <RequiredMark />
                  </span>
                  <input
                    className="rf-must"
                    type="date"
                    value={props.issueDate}
                    onChange={(event) =>
                      props.onIssueDateChange(event.target.value)
                    }
                    required
                  />
                </label>
                <label>
                  <span>
                    Vade tarihi
                    <RequiredMark />
                  </span>
                  <input
                    className="rf-must"
                    type="date"
                    min={props.issueDate}
                    value={props.expiryDate}
                    onChange={(event) =>
                      props.onExpiryDateChange(event.target.value)
                    }
                    required
                  />
                </label>
              </div>
            </RecordFormGroup>
            <RecordFormGroup title="Not">
                <label>
                  Not
                  <input
                    value={props.notes}
                    onChange={(event) => props.onNotesChange(event.target.value)}
                    maxLength={500}
                  />
                </label>
            </RecordFormGroup></div>
          </RecordFormTabs>
        </RecordFormPage>
    ) : null;
  return (
    <section className="dd-box cf-box cf-securities" aria-labelledby="credit-securities-title">
      <header className="cf-box-head">
        <h3 id="credit-securities-title">Teminat ve garantiler</h3>
        <span>
          Kredi limitine bağlı teminatları izleyin; kayıtlar nakit akışına veya muhasebeye otomatik tutar eklemez.
        </span>
        <span className="cf-box-tags">
          <StatusTag tone={props.expiredCount ? "bad" : "off"}>{`${props.expiredCount} vadesi geçmiş`}</StatusTag>
          <StatusTag tone={props.expiringCount ? "warn" : "off"}>{`${props.expiringCount} 30 gün içinde`}</StatusTag>
        </span>
      </header>
      {props.securities.length === 0 ? (
          <div className="credit-state credit-empty">
            <strong>Henüz teminat veya garanti kaydı yok.</strong>
            <span>
              {props.isAdmin
                ? "İşlemler › Teminat ekle ile kayıt ekleyebilirsiniz."
                : "Kayıt eklendiğinde burada görünür."}
            </span>
          </div>
        ) : (
          <div
            className={props.embedded ? "dd-grid credit-table-wrap" : "credit-table-wrap"}
            role="region"
            aria-label="Teminat ve garanti listesi"
            tabIndex={0}
          >
            <AdvancedDataGrid
              className="customer-table credit-table"
              gridId="finance-credit-securities"
              {...screenViewGridDefaults(columns, (field) => SECURITY_WIDTHS[field.key])}
              externalPagination
              hideSearch
              enableRowSelection={false}
            >
              <caption>
                {props.securities.length} teminat/garanti kaydı · yaklaşan vade
                uyarıları
              </caption>
              <thead>
                <tr>
                  {columns.map((field) => (
                    <th key={field.key} className={MONEY_KEYS.has(field.key) ? "nx-num dd-num" : undefined}>
                      {field.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {props.securities.map((item) => (
                  <tr key={item.id}>
                    {columns.map((field) => (
                      <td key={field.key} className={MONEY_KEYS.has(field.key) ? "nx-num dd-num" : undefined}>
                        {renderCell(item, field.key)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </AdvancedDataGrid>
          </div>
        )}
    </section>
  );
}
