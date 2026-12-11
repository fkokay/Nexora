import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";
import type { ReactNode } from "react";
import { RotateCcw, Save } from "lucide-react";

type Props = {
  title: string;
  description: ReactNode;
  english: boolean;
  saved: boolean;
  onReset: () => void;
  onSave: () => void;
  showActions?: boolean;
};

export function SettingsPageHeader({
  title,
  description,
  english,
  saved,
  onReset,
  onSave,
  showActions = true,
}: Props) {
  return (
    <PageHeadingFrame
      identity={<>
        <PageHeadingIdentity title={title} />
        <p className="nx-page-heading__description">{description}</p>
      </>}
      actions={showActions ? <>
        <button type="button" className="secondary page-shell-action page-shell-action--normal" onClick={onReset}>
          <RotateCcw size={16} />
          {english ? "Restore defaults" : "Varsayılanlara dön"}
        </button>
        <button type="button" className="primary page-shell-action page-shell-action--primary" onClick={onSave}>
          <Save size={16} />
          {saved ? (english ? "Saved" : "Kaydedildi") : (english ? "Save" : "Kaydet")}
        </button>
      </> : undefined}
    />
  );
}
