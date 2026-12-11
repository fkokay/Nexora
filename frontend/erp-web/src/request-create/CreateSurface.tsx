import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Plus, Trash2, X } from "lucide-react";
import { PageHeadingFrame } from "../page-header/PageHeadingFrame";
import { confirmDialog } from "../confirmDialog";
import { openDialogs, useWindowKeyDown } from "../record-form/recordFormKeys";
import "../document-detail/document-detail.css";
import "./request-create.css";

export type Locale = "tr" | "en";

export function CreateSurface({ title, locale, busy, blocked, dirty, error, clearError, notice, primary, onSubmit, onCancel, onDraft, children }: {
  title: string; locale: Locale; busy: boolean; blocked?: boolean; dirty: boolean; error: string; clearError: () => void;
  notice?: string; primary: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void; onDraft?: () => void; children: ReactNode;
}) {
  const en = locale === "en";
  const form = useRef<HTMLFormElement>(null);
  const leaving = useRef(false);
  async function cancel() {
    if (busy || leaving.current) return;
    leaving.current = true;
    try {
      if (dirty && !(await confirmDialog({
        title: en ? "Discard unsaved changes?" : "Kaydedilmemiş değişiklikler silinsin mi?",
        message: en ? "Changes made since the last save will be lost." : "Son kayıttan sonraki değişiklikler kaybolacak.",
        confirmLabel: en ? "Discard" : "Vazgeç",
        cancelLabel: en ? "Keep editing" : "Düzenlemeye devam et",
      }))) return;
      onCancel();
    } finally { leaving.current = false; }
  }
  useWindowKeyDown(true, (event) => {
    if (!form.current || form.current.closest("[hidden]") || openDialogs().length || event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      void cancel();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (busy) return;
      if (onDraft) onDraft();
      else if (!blocked) form.current.requestSubmit();
    }
  });
  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  return (
    <form className="nx-create-document" ref={form} onSubmit={onSubmit} aria-label={title}>
      <PageHeadingFrame
        className="nx-create-document-heading"
        identity={<div className="nx-create-title">
          <button type="button" className="nx-create-back" aria-label={en ? "Back to list" : "Listeye dön"} disabled={busy} onClick={() => void cancel()}><ArrowLeft size={24} aria-hidden="true" /></button>
          <h1>{title}</h1>
        </div>}
        actions={<div className="nx-create-actions">
          <button type="button" className="secondary nx-create-cancel" disabled={busy} onClick={() => void cancel()}>{en ? "Cancel" : "Vazgeç"}</button>
          {onDraft && <button type="button" className="secondary nx-create-draft" disabled={busy} onClick={onDraft}>{en ? "Save draft" : "Taslak kaydet"}</button>}
          <button type="submit" className="primary nx-create-primary" disabled={busy || blocked}>{busy ? (en ? "Saving…" : "Kaydediliyor…") : primary}</button>
        </div>}
      />
      {error && <div className="alert inline-alert nx-create-feedback" role="alert">{error}<button type="button" aria-label={en ? "Dismiss error" : "Hatayı kapat"} onClick={clearError}><X size={14} /></button></div>}
      {notice && <div className="nx-create-notice" role="status">{notice}</div>}
      {children}
    </form>
  );
}

export function RequestLinesGrid({ title, locale, busy, lines, onAdd, onRemove, cells }: {
  title: string; locale: Locale; busy: boolean; lines: readonly { key: string }[]; onAdd: () => void; onRemove: (index: number) => void;
  cells: (index: number) => ReactNode;
}) {
  const en = locale === "en";
  return <section className="dd-box nx-create-lines" aria-label={title}>
    <div className="nx-create-section-heading">
      <h2>{title}</h2>
      <button type="button" className="secondary nx-create-add" data-line-add-shortcut disabled={busy || lines.length >= 100} onClick={onAdd}>
        <Plus size={17} aria-hidden="true" /> {en ? "Add line" : "Satır ekle"}
      </button>
    </div>
    <div className="dd-lines-wrap nx-create-grid-scroll">
      <table className="dd-lines nx-create-grid" aria-label={title}>
        <thead><tr><th scope="col" className="dd-ix" aria-label={en ? "Line" : "Satır"}>#</th><th scope="col">{en ? "Stock / Service" : "Stok / Hizmet"}</th><th scope="col">{en ? "Unit" : "Birim"}</th><th scope="col" className="dd-num">{en ? "Quantity" : "Miktar"}</th><th scope="col" className="dd-menu" aria-label={en ? "Line actions" : "Satır işlemleri"} /></tr></thead>
        <tbody>{lines.map((line, index) => <tr key={line.key}>
          <td className="dd-ix">{index + 1}</td>{cells(index)}
          <td className="dd-menu"><button type="button" className="dd-line-remove" aria-label={en ? `Remove line ${index + 1}` : `Satır ${index + 1} sil`} disabled={busy || lines.length < 2} onClick={() => onRemove(index)}><Trash2 size={15} aria-hidden="true" /></button></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
