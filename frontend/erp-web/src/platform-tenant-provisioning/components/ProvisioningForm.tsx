import { useId } from "react";
import type { FormEventHandler } from "react";
import type { ProvisioningRequest } from "../types";

const SECTOR_PROFILES = [
  ["general", "Genel"],
  ["manufacturing", "Üretim"],
  ["distribution", "Dağıtım"],
  ["service", "Hizmet"],
] as const;

type Props = {
  form: ProvisioningRequest;
  error: string;
  busy: boolean;
  onChange: (field: keyof ProvisioningRequest, value: string) => void;
  onTestChange: (checked: boolean) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

const RequiredMark = () => <span aria-hidden="true"> *</span>;

export default function ProvisioningForm({ form, error, busy, onChange, onTestChange, onSubmit }: Props) {
  const sectorLabelId = useId();
  const sectorNoteId = useId();
  const adminNoteId = useId();
  const summaryTitleId = useId();
  const sector = SECTOR_PROFILES.find(([key]) => key === form.sectorProfile)?.[1];
  const summary = [
    ["Firma adı", form.name.trim()],
    ["Firma kısa adı", form.slug.trim()],
    ["Para birimi", form.baseCurrencyCode],
    ["Sektör", sector],
    ["Yönetici", form.adminDisplayName.trim() || form.adminEmail.trim()],
  ];

  return (
    <div className="platform-provisioning-layout">
      <form
        className="platform-provisioning-form"
        aria-busy={busy}
        onSubmit={onSubmit}
        onKeyDown={(event) => {
          if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "s") return;
          event.preventDefault();
          if (!busy && !event.repeat) event.currentTarget.requestSubmit();
        }}
      >
        <fieldset>
          <legend>Firma kimliği</legend>
          <div className="platform-provisioning-fields">
            <label>
              <span>Firma adı<RequiredMark /></span>
              <input
                name="name"
                value={form.name}
                onChange={(event) => onChange("name", event.target.value)}
                maxLength={200}
                required
                placeholder="Örnek firma"
                autoComplete="organization"
              />
            </label>
            <label>
              <span>Firma kısa adı<RequiredMark /></span>
              <input
                name="slug"
                value={form.slug}
                onChange={(event) => onChange("slug", event.target.value)}
                maxLength={100}
                required
                placeholder="ornek-firma"
                autoCapitalize="none"
              />
            </label>
            <label>
              <span>Temel para birimi<RequiredMark /></span>
              <input
                name="baseCurrencyCode"
                value={form.baseCurrencyCode}
                onChange={(event) => onChange("baseCurrencyCode", event.target.value.slice(0, 3).toUpperCase())}
                maxLength={3}
                minLength={3}
                required
              />
            </label>
            <label>
              <span id={sectorLabelId}>Sektör profili</span>
              <select
                name="sectorProfile"
                value={form.sectorProfile}
                aria-labelledby={sectorLabelId}
                aria-describedby={sectorNoteId}
                onChange={(event) => onChange("sectorProfile", event.target.value)}
              >
                {SECTOR_PROFILES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <small id={sectorNoteId}>İlk menü ve tanım listesini belirler.</small>
            </label>
          </div>
        </fieldset>

        <label className="platform-provisioning-test-toggle">
          <input type="checkbox" checked={form.isTest === true} onChange={(event) => onTestChange(event.target.checked)} />
          Test firması olarak işaretle
        </label>

        <fieldset className="platform-provisioning-admin-fields" aria-describedby={adminNoteId}>
          <legend>Firma yöneticisi</legend>
          <div className="platform-provisioning-fields">
            <label>
              <span>Yönetici e-posta adresi<RequiredMark /></span>
              <input
                name="adminEmail"
                type="email"
                value={form.adminEmail}
                onChange={(event) => onChange("adminEmail", event.target.value)}
                maxLength={320}
                required
                autoComplete="email"
              />
            </label>
            <label>
              <span>Yönetici adı<RequiredMark /></span>
              <input
                name="adminDisplayName"
                value={form.adminDisplayName}
                onChange={(event) => onChange("adminDisplayName", event.target.value)}
                maxLength={160}
                required
                autoComplete="name"
              />
            </label>
          </div>
          <p id={adminNoteId} className="platform-provisioning-note">
            Yönetici hesabı önceden oluşturulmuş ve etkin olmalıdır.
          </p>
        </fieldset>

        {error && <p role="alert" className="platform-provisioning-error">{error}</p>}
        <div className="platform-provisioning-actions">
          <button className="platform-provisioning-submit" type="submit" disabled={busy}>
            {busy ? "İstek gönderiliyor…" : "Firma oluştur"}
          </button>
        </div>
      </form>

      <aside className="platform-provisioning-summary" aria-labelledby={summaryTitleId}>
        <h2 id={summaryTitleId}>Kurulum özeti</h2>
        <dl>
          {summary.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || "—"}</dd>
            </div>
          ))}
        </dl>
        <p>Firma, veritabanı hazır olduğunda kullanıma açılır.</p>
      </aside>
    </div>
  );
}
