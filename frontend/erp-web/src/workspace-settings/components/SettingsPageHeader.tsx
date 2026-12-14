import type { ReactNode } from "react";
import { Check } from "lucide-react";

export function SettingsPageHeader({ title, description, english, dirty, onSave }: {
  title: string;
  description: ReactNode;
  english: boolean;
  dirty: boolean;
  onSave?: () => void;
}) {
  return (
    <header className="nx-settings-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {onSave && <div className="nx-settings-heading-actions">
        <span className="settings-draft-status" role="status">
          {dirty && (english ? "You have unsaved changes" : "Kaydedilmemiş değişiklikleriniz var")}
        </span>
        <button type="button" className="primary" disabled={!dirty} onClick={onSave}
          aria-label={english ? "Save changes" : "Değişiklikleri kaydet"}>
          <Check size={15} aria-hidden="true" />
          {english ? "Save" : "Kaydet"}
        </button>
      </div>}
    </header>
  );
}
