import { useRef, type FormEvent, type ReactNode } from "react";
import { PageDialog } from "../../custom-page/PageDialog";
import type { CustomerGroupItem } from "../../erp-types";
import { StatusTag } from "../../list-page/StatusTag";
import { RecordFieldChange, RequiredMark } from "../../record-form/RecordForm";
import { isTextEntry } from "../../record-form/recordFormKeys";

export type CustomerGroupDraft = { code: string; name: string; isActive: boolean };
export type CustomerGroupDraftKey = keyof CustomerGroupDraft;

/** Whether a draft field differs from the baseline (the code compares upper-cased, as the server stores it). */
export function customerGroupFieldChanged(key: CustomerGroupDraftKey, draft: CustomerGroupDraft, base: CustomerGroupDraft) {
  if (key === "code") return draft.code.trim().toUpperCase() !== base.code.trim().toUpperCase();
  if (key === "isActive") return draft.isActive !== base.isActive;
  return draft.name.trim() !== base.name.trim();
}

type Props = {
  mode: "create" | "edit";
  current?: CustomerGroupItem;
  draft: CustomerGroupDraft;
  baseline: CustomerGroupDraft | null;
  changedCount: number;
  busy: boolean;
  error: string;
  notice: string;
  saveDisabledReason?: string;
  deleteDisabledReason?: string;
  formId: string;
  returnFocus: HTMLElement | null;
  onDismissError: () => void;
  onChange: (draft: CustomerGroupDraft) => void;
  onSubmit: (event: FormEvent) => void;
  onCancel: () => void;
  onNew: () => void;
  onDelete?: () => void;
};

export function CustomerGroupDefinitionForm(p: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const group = p.current;
  const set = (patch: Partial<CustomerGroupDraft>) => p.onChange({ ...p.draft, ...patch });
  const field = (key: CustomerGroupDraftKey, control: ReactNode) =>
    p.baseline ? (
      <RecordFieldChange changed={customerGroupFieldChanged(key, p.draft, p.baseline)} previous={key === "isActive" ? (p.baseline.isActive ? "Aktif" : "Pasif") : p.baseline[key]}>
        {control}
      </RecordFieldChange>
    ) : control;
  return (
    <div onKeyDown={(event) => {
      if (p.onDelete && !p.deleteDisabledReason && !p.busy && !event.defaultPrevented && event.key === "Delete" &&
          (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && !isTextEntry(event.target)) {
        event.preventDefault();
        p.onDelete();
      }
    }}>
      <PageDialog
        id={p.formId}
        title={p.mode === "edit" ? "Cari grubunu düzenle" : "Yeni grup"}
        open
        presentation="dialog"
        size="sm"
        saveInDialogOnly
        className="cgr-record-dialog"
        backdropClose
        trapFocus
        returnFocus={p.returnFocus}
        onClose={p.onCancel}
        onNew={p.onNew}
        ids={["group-form"]}
        save={{ label: "Kaydet", busy: p.busy, disabledReason: p.saveDisabledReason, run: () => formRef.current?.requestSubmit() }}
        status={!p.error && p.notice ? { tone: "success", text: p.notice } : null}
        footerStart={p.onDelete && (
          <button type="button" className="tenant-page-button is-secondary cgr-delete" disabled={p.busy || !!p.deleteDisabledReason}
            title={p.deleteDisabledReason} onClick={p.onDelete}>Sil</button>
        )}
        renderOwned={() => (
          <form ref={formRef} id={p.formId} className="cgr-record-form" onSubmit={p.onSubmit}>
            {group && <div className="cgr-record-meta">
              <span>{group.name}</span>
              <StatusTag tone={group.isActive ? "ok" : "off"}>{group.isActive ? "Aktif" : "Pasif"}</StatusTag>
            </div>}
            {p.error && <div className="alert inline-alert" role="alert">
              {p.error}
              <button type="button" aria-label="Hatayı kapat" onClick={p.onDismissError}>×</button>
            </div>}
            {field("code", <label>
              <span>Kod <RequiredMark /></span>
              <input className="nx-code" value={p.draft.code} onChange={(event) => set({ code: event.target.value.toUpperCase() })}
                maxLength={40} required readOnly={p.busy} placeholder="Örn. B2B" />
            </label>)}
            {field("name", <label>
              <span>Ad <RequiredMark /></span>
              <input value={p.draft.name} onChange={(event) => set({ name: event.target.value })}
                maxLength={120} required readOnly={p.busy} placeholder="Örn. Kurumsal müşteriler" />
            </label>)}
            {p.mode === "edit" && field("isActive", <label>
              <span>Durum</span>
              <select value={p.draft.isActive ? "active" : "inactive"} disabled={p.busy}
                onChange={(event) => set({ isActive: event.target.value === "active" })}>
                <option value="active">Aktif</option><option value="inactive">Pasif</option>
              </select>
            </label>)}
            <p className="cgr-record-hint">Yalnızca bu firmada kullanılır.
              {p.changedCount > 0 && <> · {p.changedCount} alan değişti.</>}
            </p>
            <button type="submit" hidden />
          </form>
        )}
      />
    </div>
  );
}
