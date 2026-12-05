import type { FormEvent, FormEventHandler } from "react";
import type { ProvisioningRequest } from "../types";
import {
  RecordFormGroup,
  RecordFormPage,
  RequiredMark,
} from "../../record-form/RecordForm";
import "../../platform-record-forms.css";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";

const SECTOR_PROFILES = [["general", "Genel"], ["manufacturing", "Üretim"], ["distribution", "Dağıtım"], ["service", "Hizmet"]] as const;

type Props = {
  form: ProvisioningRequest;
  error: string;
  busy: boolean;
  onChange: (field: keyof ProvisioningRequest, value: string) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export default function ProvisioningForm({
  form,
  error,
  busy,
  onChange,
  onSubmit,
}: Props) {
  return (
    <RecordFormPage
      variant="dialog"
      className="prf-embedded prf-no-cancel prf-three"
      title="Firma bilgileri"
      mode="create"
      subtitle={`${form.slug || "Yeni firma"} · Oluşturma formu`}
      busy={busy}
      saveLabel="Firma oluştur"
      onSubmit={(event) => onSubmit(event as FormEvent<HTMLFormElement>)}
      onCancel={() => undefined}
      asideMode="always"
      aside={<RecordDetailPanel
        ariaLabel="Firma sağlama özeti"
        title={form.name || "Yeni firma"}
        code={form.slug || undefined}
        kind="Firma"
        metrics={[{ label: "Form", value: "Yeni firma" }]}
        facts={[
          { label: "Firma kısa adı", value: form.slug || "—" },
          { label: "Temel para birimi", value: form.baseCurrencyCode || "—" },
          { label: "Sektör profili", value: SECTOR_PROFILES.find(([value]) => value === form.sectorProfile)?.[1] ?? "—" },
          { label: "Firma yöneticisi", value: form.adminDisplayName || "—" },
          { label: "Yönetici e-posta", value: form.adminEmail || "—" },
        ]}
        onClose={() => undefined}
        showClose={false}
      />}
      error={error}
      status={
        <span>
          İlk firma yöneticisi mevcut ve etkin bir kullanıcı olmalıdır.
        </span>
      }
    >
      <RecordFormGroup title="Firma Kimliği" bodyClassName="rf-identity">
        <label>
          <span>
            Firma adı <RequiredMark />
          </span>
          <input
            className="rf-must"
            value={form.name}
            onChange={(event) => onChange("name", event.target.value)}
            maxLength={200}
            required
            autoComplete="organization"
          />
        </label>
        <label>
          <span>
            Firma kısa adı <RequiredMark />
          </span>
          <input
            className="rf-must rf-mono"
            value={form.slug}
            onChange={(event) => onChange("slug", event.target.value)}
            maxLength={100}
            required
            placeholder="ornek-firma"
            autoCapitalize="none"
          />
        </label>
        <label>
          <span>
            Temel para birimi <RequiredMark />
          </span>
          <input
            className="rf-must rf-mono"
            value={form.baseCurrencyCode}
            onChange={(event) =>
              onChange(
                "baseCurrencyCode",
                event.target.value.slice(0, 3).toUpperCase(),
              )
            }
            maxLength={3}
            minLength={3}
            required
          />
        </label>
        <label>
          <span>Sektör profili</span>
          <select
            value={form.sectorProfile}
            onChange={(event) => onChange("sectorProfile", event.target.value)}
          >
            {SECTOR_PROFILES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </RecordFormGroup>
      <p className="prf-note">
        Profil yalnız başlangıç ayarıdır: menüde görünen ekranları ve ilk tanım listelerini belirler. Yetkileri ve
        verileri değiştirmez; hepsi sonradan elle değiştirilebilir.
      </p>
      <RecordFormGroup title="Firma Yöneticisi" bodyClassName="rf-pair">
        <label>
          <span>
            Firma yöneticisi e-posta <RequiredMark />
          </span>
          <input
            className="rf-must"
            type="email"
            value={form.adminEmail}
            onChange={(event) => onChange("adminEmail", event.target.value)}
            maxLength={320}
            required
            autoComplete="email"
          />
        </label>
        <label className="platform-provisioning-admin-name">
          <span>
            Firma yöneticisi adı <RequiredMark />
          </span>
          <input
            className="rf-must"
            value={form.adminDisplayName}
            onChange={(event) =>
              onChange("adminDisplayName", event.target.value)
            }
            maxLength={160}
            required
            autoComplete="name"
          />
        </label>
      </RecordFormGroup>
      <p className="prf-note">
        Bu ekranda parola veya veritabanı bilgisi alınmaz. Yönetici hesabı
        önceden oluşturulmuş olmalıdır.
      </p>
    </RecordFormPage>
  );
}
