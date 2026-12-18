import { useId } from "react";
import SearchableRecordPicker from "../../SearchableRecordPicker";
import type { Facility } from "../types";
import { institutionKindLabel, type FinancingInstitution } from "../financingInstitutions";
import {
  RecordFormGroup,
  RecordFormPage,
  RequiredMark,
} from "../../record-form/RecordForm";
import "../../finance-record-forms.css";
import "../credit-facility-setup.css";


type Props = {
  isAdmin: boolean;
  view?: "facility" | "schedule" | "list";
  facilityCreateDialog?: React.RefObject<HTMLDialogElement | null>;
  onNavigate?: (page: string, label?: string) => void;
  busy: boolean;
  activeFacilities: Facility[];
  code: string;
  institutionId: string;
  institutions: FinancingInstitution[];
  institutionsLoading: boolean;
  institutionsError?: string;
  onReloadInstitutions: () => void;
  onOpenInstitutionDefinitions?: () => void;
  kind: string;
  currency: string;
  limit: string;
  startDate: string;
  maturityDate: string;
  rate: string;
  notes: string;
  facilityId: string;
  dueDate: string;
  principal: string;
  interest: string;
  fee: string;
  scheduleNotes: string;
  onCloseFacilityDialog: () => void;
  onSubmitFacility: (event: React.FormEvent<HTMLFormElement>) => void;
  onSubmitSchedule: (event: React.FormEvent<HTMLFormElement>) => void;
  onCodeChange: (value: string) => void;
  onInstitutionChange: (value: string) => void;
  onKindChange: (value: string) => void;
  onCurrencyChange: (value: string) => void;
  onLimitChange: (value: string) => void;
  onStartDateChange: (value: string) => void;
  onMaturityDateChange: (value: string) => void;
  onRateChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onFacilityIdChange: (value: string) => void;
  onDueDateChange: (value: string) => void;
  onPrincipalChange: (value: string) => void;
  onInterestChange: (value: string) => void;
  onFeeChange: (value: string) => void;
  onScheduleNotesChange: (value: string) => void;
  /** The page's save error, shown on the form (the first invalid field gets the focus). */
  error?: string;
  onDismissError?: () => void;
};

export function CreditFacilitySetup(props: Props) {
  const institutionInputId = useId();
  const institutionErrorId = useId();
  if (!props.isAdmin) return null;
  const { busy, activeFacilities } = props;
  const view = props.view || "list";
  const showFacility = view === "facility",
    showSchedule = view === "schedule";
  const selectedFacility = activeFacilities.find((item) => item.id === props.facilityId);
  const backToList = () =>
    props.onNavigate?.("finance-credit-facilities", "Krediler & Finansman");
  return (
    <>
      {showFacility && (
          <RecordFormPage
            title="Yeni kredi / limit"
            subtitle="Finansman sözleşmesini ve onaylı limiti tanımlayın."
            className="credit-facility-setup"
            dockActionBarInHeader
            mode="create"
            busy={busy}
            saveLabel="Krediyi oluştur"
            saveDisabledReason={props.institutionsLoading ? "Finansman kurumları yükleniyor…"
              : props.institutionsError || (!props.institutionId ? "Etkin bir banka veya finansman kurumu seçin." : undefined)}
            onSubmit={props.onSubmitFacility as (event: React.FormEvent) => void}
            onCancel={backToList}
            confirmCancel
            error={props.error}
            onDismissError={props.onDismissError}
            status={
              <span>* Zorunlu alanlar. Limit kaydı, kredi kullandırımı veya bakiye mutabakatı yapmaz.</span>
            }
          >
            <div className="credit-facility-setup-groups">
            <div className="credit-facility-setup-group">
              <span className="credit-facility-setup-step" aria-hidden="true">01</span>
              <RecordFormGroup title="Kredi kimliği" bodyClassName="credit-facility-setup-fields">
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
                  placeholder="KRD-001"
                />
              </label>
              <div className="rf-field credit-institution-field">
                <label htmlFor={institutionInputId}>
                  Banka / finansman kurumu
                  <RequiredMark />
                </label>
                <SearchableRecordPicker id={institutionInputId} triggerLabel="Banka / finansman kurumu seç"
                  title="Banka / finansman kurumu seç" placeholder="Kurum seçin" searchPlaceholder="Kurum kodu veya adı ara"
                  emptyMessage="Eşleşen etkin kurum bulunamadı." required modalKeyboard
                  selectedId={props.institutionId} onSelect={props.onInstitutionChange}
                  options={props.institutions.filter(row => row.isActive).map(row => ({
                    id: row.id, label: row.name, description: row.code + " · " + institutionKindLabel(row.kind),
                  }))}
                  loading={props.institutionsLoading} error={props.institutionsError}
                  describedBy={props.institutionsError ? institutionErrorId : undefined}
                />
                <div className="credit-institution-links">
                  {props.onOpenInstitutionDefinitions && <button type="button" className="fin-rf-link" onClick={props.onOpenInstitutionDefinitions}>Kurumları yönet</button>}
                  {props.institutionsError && <button type="button" className="fin-rf-link" onClick={props.onReloadInstitutions}>Yeniden yükle</button>}
                </div>
                {props.institutionsError && <small id={institutionErrorId} role="alert">{props.institutionsError}</small>}
              </div>
              <label>
                Ürün türü
                <select
                  value={props.kind}
                  onChange={(event) => props.onKindChange(event.target.value)}
                >
                  <option value="Loan">Ticari kredi</option>
                  <option value="Revolving">Rotatif / BCH</option>
                  <option value="Leasing">Finansal kiralama</option>
                  <option value="Other">Diğer</option>
                </select>
              </label>
              <label>
                <span>
                  Para birimi
                  <RequiredMark />
                </span>
                <input
                  className="rf-must rf-mono"
                  value={props.currency}
                  onChange={(event) =>
                    props.onCurrencyChange(event.target.value.toUpperCase())
                  }
                  minLength={3}
                  maxLength={3}
                  required
                />
              </label>
            </RecordFormGroup></div>
            <div className="credit-facility-setup-group">
              <span className="credit-facility-setup-step" aria-hidden="true">02</span>
              <RecordFormGroup title="Limit ve faiz" bodyClassName="credit-facility-setup-fields">
                  <label>
                    <span>
                      Onaylı limit
                      <RequiredMark />
                    </span>
                    <input
                      className="rf-must rf-num"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={props.limit}
                      onChange={(event) =>
                        props.onLimitChange(event.target.value)
                      }
                      required
                    />
                  </label>
                  <label>
                    Yıllık faiz (%)
                    <input
                      className="rf-num"
                      type="number"
                      min="0"
                      max="1000"
                      step="0.0001"
                      value={props.rate}
                      onChange={(event) =>
                        props.onRateChange(event.target.value)
                      }
                    />
                  </label>
              </RecordFormGroup></div>
            <div className="credit-facility-setup-group">
              <span className="credit-facility-setup-step" aria-hidden="true">03</span>
              <RecordFormGroup title="Vade" bodyClassName="credit-facility-setup-fields">
                  <label>
                    <span>
                      Başlangıç tarihi
                      <RequiredMark />
                    </span>
                    <input
                      className="rf-must"
                      type="date"
                      value={props.startDate}
                      onChange={(event) =>
                        props.onStartDateChange(event.target.value)
                      }
                      required
                    />
                  </label>
                  <label>
                    Vade sonu
                    <input
                      type="date"
                      min={props.startDate}
                      value={props.maturityDate}
                      onChange={(event) =>
                        props.onMaturityDateChange(event.target.value)
                      }
                    />
                  </label>
              </RecordFormGroup></div>
            <div className="credit-facility-setup-group">
              <span className="credit-facility-setup-step" aria-hidden="true">04</span>
              <RecordFormGroup title="Not" bodyClassName="credit-facility-setup-fields">
                  <label>
                    Açıklama
                    <textarea
                      value={props.notes}
                      onChange={(event) =>
                        props.onNotesChange(event.target.value)
                      }
                      maxLength={1000}
                    />
                  </label>
            </RecordFormGroup></div>
            </div>
          </RecordFormPage>
      )}
      {showSchedule && (
          <RecordFormPage
            title="Ödeme planına taksit ekle"
            mode="create"
            busy={busy}
            saveLabel="Taksiti ekle"
            onSubmit={(event) => {
              if (!props.facilityId) {
                event.preventDefault();
                return;
              }
              props.onSubmitSchedule(event as React.FormEvent<HTMLFormElement>);
            }}
            onCancel={backToList}
            confirmCancel
            error={props.error}
            onDismissError={props.onDismissError}
            subtitle={<span className="rf-code">{selectedFacility ? `${selectedFacility.code} · ${selectedFacility.currencyCode} · ${props.dueDate || "Vade tarihi seçilmedi"}` : "Kredi seçilmedi"}</span>}
            status={<span>Plan satırı muhasebe kaydı oluşturmaz.</span>}
            aside={selectedFacility ? <aside className="fin-rf-context" aria-label="Kredi bağlamı"><h3>Kredi özeti</h3><dl><div><dt>Açık anapara</dt><dd>{selectedFacility.outstandingPrincipal.toLocaleString("tr-TR", { style: "currency", currency: selectedFacility.currencyCode })}</dd></div><div><dt>Vade</dt><dd>{selectedFacility.maturityDate || "—"}</dd></div></dl><button type="button" className="fin-rf-link" onClick={backToList}>Kredi ayrıntılarına git</button></aside> : undefined}
          >
            <p className="fin-rf-hint">
              Planlanan anapara, faiz ve ücretler nakit tahmininde ödeme olarak
              görünür.
            </p>
            <RecordFormGroup title="Taksit Kimliği" bodyClassName="fin-rf-grid-2">
              <label>
                <span>
                  Kredi / limit
                  <RequiredMark />
                </span>
                <select
                  className="rf-must"
                  value={props.facilityId}
                  onChange={(event) =>
                    props.onFacilityIdChange(event.target.value)
                  }
                  required
                >
                  <option value="" hidden disabled>Aktif kredi seçin</option>
                  {activeFacilities.map((facility) => (
                    <option key={facility.id} value={facility.id}>
                      {facility.code} · {facility.lenderName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>
                  Vade tarihi
                  <RequiredMark />
                </span>
                <input
                  className="rf-must"
                  type="date"
                  value={props.dueDate}
                  onChange={(event) =>
                    props.onDueDateChange(event.target.value)
                  }
                  required
                />
              </label>
            </RecordFormGroup>
            <RecordFormGroup title="Tutarlar" bodyClassName="rf-custom-grid">
              <label>
                <span>
                  Anapara
                  <RequiredMark />
                </span>
                <input
                  className="rf-must rf-num"
                  type="number"
                  min="0"
                  step="0.01"
                  value={props.principal}
                  onChange={(event) =>
                    props.onPrincipalChange(event.target.value)
                  }
                  required
                />
              </label>
              <label>
                Faiz
                <input
                  className="rf-num"
                  type="number"
                  min="0"
                  step="0.01"
                  value={props.interest}
                  onChange={(event) =>
                    props.onInterestChange(event.target.value)
                  }
                />
              </label>
              <label>
                Ücret / komisyon
                <input
                  className="rf-num"
                  type="number"
                  min="0"
                  step="0.01"
                  value={props.fee}
                  onChange={(event) => props.onFeeChange(event.target.value)}
                />
              </label>
              <label className="fin-rf-span-all">
                Not
                <input
                  value={props.scheduleNotes}
                  onChange={(event) =>
                    props.onScheduleNotesChange(event.target.value)
                  }
                  maxLength={500}
                />
              </label>
            </RecordFormGroup>
            <div className="fin-rf-summary" aria-live="polite"><span>Toplam taksit</span><strong>{(Number(props.principal || 0) + Number(props.interest || 0) + Number(props.fee || 0)).toLocaleString("tr-TR", { style: "currency", currency: selectedFacility?.currencyCode ?? "TRY" })}</strong></div>
          </RecordFormPage>
      )}
    </>
  );
}
