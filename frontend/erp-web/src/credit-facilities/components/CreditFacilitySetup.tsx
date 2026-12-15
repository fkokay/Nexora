import { useState } from "react";
import type { Facility } from "../types";
import {
  RecordFormGroup,
  RecordFormPage,
  RecordFormTabs,
  RequiredMark,
} from "../../record-form/RecordForm";
import "../../finance-record-forms.css";


type Props = {
  isAdmin: boolean;
  view?: "facility" | "schedule" | "list";
  facilityCreateDialog?: React.RefObject<HTMLDialogElement | null>;
  onNavigate?: (page: string, label?: string) => void;
  busy: boolean;
  activeFacilities: Facility[];
  code: string;
  lender: string;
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
  onLenderChange: (value: string) => void;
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
  const [facilitySection, setFacilitySection] = useState("identity");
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
            subtitle={<span className="rf-code">{[props.code, props.lender, props.kind].filter(Boolean).join(" · ") || "Kredi bilgileri giriliyor"}</span>}
            mode="create"
            busy={busy}
            saveLabel="Krediyi oluştur"
            onSubmit={props.onSubmitFacility as (event: React.FormEvent) => void}
            onCancel={backToList}
            confirmCancel
            error={props.error}
            onDismissError={props.onDismissError}
            status={
              <span>Limit bilgisi; kullandırım/bakiye mutabakatı değildir.</span>
            }
          >
            <p className="fin-rf-hint">
              Finansman sözleşmesini ve onaylı limit bilgilerini tanımlayın.
            </p>
            <RecordFormTabs tabs={[{ key: "identity", label: "Kimlik" }, { key: "limit", label: "Limit ve faiz" }, { key: "maturity", label: "Vade" }, { key: "notes", label: "Not" }]} active={facilitySection} onChange={setFacilitySection} label="Kredi bölümleri">
            <div data-rf-section="identity" hidden={facilitySection !== "identity"}><RecordFormGroup title="Kredi Kimliği" bodyClassName="rf-identity">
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
              <label>
                <span>
                  Banka / finansman kurumu
                  <RequiredMark />
                </span>
                <input
                  className="rf-must"
                  value={props.lender}
                  onChange={(event) => props.onLenderChange(event.target.value)}
                  maxLength={160}
                  required
                />
              </label>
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
            <div data-rf-section="limit" hidden={facilitySection !== "limit"}><RecordFormGroup title="Limit ve Faiz">
                <div className="rf-pair">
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
                </div>
              </RecordFormGroup></div>
            <div data-rf-section="maturity" hidden={facilitySection !== "maturity"}><RecordFormGroup title="Vade">
                <div className="rf-pair">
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
                </div>
              </RecordFormGroup></div>
            <div data-rf-section="notes" hidden={facilitySection !== "notes"}><RecordFormGroup title="Not">
                  <label>
                    Not
                    <textarea
                      value={props.notes}
                      onChange={(event) =>
                        props.onNotesChange(event.target.value)
                      }
                      maxLength={1000}
                    />
                  </label>
            </RecordFormGroup></div>
            </RecordFormTabs>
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
