import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";
import { Plus } from "lucide-react";
import { localizedText } from "../../locale";

type Props = { canDesign: boolean; onNew: () => void };

export function WorkflowPageHeader({ canDesign, onNew }: Props) {
  return (
    <PageHeadingFrame
      identity={<>
        <PageHeadingIdentity listTitle title={localizedText("İş akışları", "Workflows")} />
        <p className="nx-page-heading__description">
          {localizedText(
            "Onay kurallarını, bekleyen kararları ve tamamlanan süreçleri buradan takip edin.",
            "Track approval rules, pending decisions, and completed workflows here.",
          )}
        </p>
      </>}
      actions={canDesign ? (
        <button type="button" className="primary page-shell-action page-shell-action--primary" onClick={onNew}>
          <Plus size={17} aria-hidden="true" /> {localizedText("Yeni iş akışı", "New workflow")}
        </button>
      ) : undefined}
    />
  );
}
