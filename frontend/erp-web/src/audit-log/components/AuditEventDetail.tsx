import type { AuditEvent } from "../types";
import { auditActionLabel, auditResourceLabel } from "../auditLabels";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";

export function AuditEventDetail({ item, onClose }: { item: AuditEvent; onClose: () => void }) {
  return (
    <RecordDetailPanel
      className="audit-detail-pane"
      ariaLabel="Denetim kaydı özeti"
      code={item.id}
      kind="Denetim olayı"
      title={auditActionLabel(item.action)}
      facts={[
        { label: "Zaman", value: new Date(item.occurredAt).toLocaleString("tr-TR") },
        { label: "Kullanıcı", value: item.userDisplayName || "Sistem" },
        { label: "Kaynak", value: auditResourceLabel(item.resource) },
        { label: "İşlem kodu", value: item.action },
        { label: "Kaynak kodu", value: item.resource },
      ]}
      note="Denetim kaydı salt okunur ve firma kapsamındadır."
      onClose={onClose}
    />
  );
}
