import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";

export function SettingsPageHeader({ title, description, english, dirty, onSave, actions, section = false }: {
  title: string;
  description: ReactNode;
  english: boolean;
  dirty: boolean;
  onSave?: () => void;
  actions?: ReactNode;
  section?: boolean;
}) {
  const saveAction = onSave && <div className="nx-settings-heading-actions">
    <span className="settings-draft-status" role="status">
      {dirty && (english ? "You have unsaved changes" : "Kaydedilmemiş değişiklikleriniz var")}
    </span>
    <button type="button" className="primary" disabled={!dirty} onClick={onSave}
      aria-label={english ? "Save changes" : "Değişiklikleri kaydet"}>
      <Check size={15} aria-hidden="true" />
      {english ? "Save" : "Kaydet"}
    </button>
  </div>;
  if (section) return <header className="nx-settings-section-heading">
    <div><h2>{title}</h2><p>{description}</p></div>{actions ?? saveAction}
  </header>;
  return <PageHeadingFrame className="nx-settings-heading"
    identity={<><PageHeadingIdentity title={title} /><p className="nx-page-heading__description">{description}</p></>}
    actions={actions ?? saveAction}
  />;
}
