import { DocumentInputGrid } from "../AdvancedDataGrid";
import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Trash2, X } from "lucide-react";
import { DocumentLinesHeader } from "../document-page/DocumentLinesHeader";
import { PageHeadingFrame } from "../page-header/PageHeadingFrame";
import { confirmDialog } from "../confirmDialog";
import { usePageCommands } from "../commands/CommandProvider";
import { openDialogs, useWindowKeyDown } from "../record-form/recordFormKeys";
import "../document-detail/document-detail.css";
import "./request-create.css";

export type Locale = "tr" | "en";

export function CreateSurface({ title, subtitle, titleIcon, locale, busy, blocked, dirty, error, clearError, notice, primary, onSubmit, onCancel, onDraft, onClear, formClassName, children }: {
  title: string; subtitle?: string; titleIcon?: ReactNode; locale: Locale; formClassName?: string; busy: boolean; blocked?: boolean; dirty: boolean; error: string; clearError: () => void;
  notice?: string; primary: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void; onDraft?: () => void; onClear?: () => void; children: ReactNode;
}) {
  const en = locale === "en";
  const form = useRef<HTMLFormElement>(null);
  const leaving = useRef(false);
  const actions = useRef<HTMLDetailsElement>(null);
  const saveAnother = useRef<HTMLButtonElement>(null);
  function submit(keepOpen = false) {
    if (!form.current || form.current.closest("[hidden]") || openDialogs().length || busy || blocked || leaving.current) return;
    if (actions.current) actions.current.open = false;
    if (keepOpen && saveAnother.current) form.current?.requestSubmit(saveAnother.current);
    else form.current?.requestSubmit();
  }
  function clear() {
    if (actions.current) actions.current.open = false;
    if (!busy && !blocked) onClear?.();
  }
  async function discard(next: () => void) {
    if (busy || leaving.current) return;
    leaving.current = true;
    try {
      if (dirty && !(await confirmDialog({
        title: en ? "Discard unsaved changes?" : "Kaydedilmemiş değişiklikler silinsin mi?",
        message: en ? "Changes made since the last save will be lost." : "Son kayıttan sonraki değişiklikler kaybolacak.",
        confirmLabel: en ? "Discard" : "Vazgeç",
        cancelLabel: en ? "Keep editing" : "Düzenlemeye devam et",
      }))) return;
      next();
    } finally { leaving.current = false; }
  }
  // The shell reserves Ctrl+S in capture phase even when its visible action bar is hidden.
  usePageCommands({ save: {
    run: () => submit(),
    disabledReason: busy || blocked ? (en ? "Saving is unavailable" : "Kaydetme kullanılamıyor") : undefined,
  } }, "form", form);
  useWindowKeyDown(true, (event) => {
    if (!form.current || form.current.closest("[hidden]") || openDialogs().length || event.defaultPrevented) return;
    const command = event.ctrlKey || event.metaKey;
    if (event.key === "Escape") {
      event.preventDefault();
      if (actions.current?.open) {
        actions.current.open = false;
        actions.current.querySelector("summary")?.focus();
      } else void discard(onCancel);
    } else if (command && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      submit();
    } else if (onClear && !event.altKey && !event.shiftKey && event.key === "F2") {
      event.preventDefault();
      if (command) submit(true);
      else if (!blocked) void discard(clear);
    } else if (onClear && command && event.shiftKey && !event.altKey && event.key === "Enter") {
      event.preventDefault();
      form.current.querySelector<HTMLButtonElement>("[data-line-add-shortcut]")?.click();
    } else if (onClear && event.altKey && !command && /^[iİıI]$/.test(event.key) && actions.current) {
      event.preventDefault();
      actions.current.open = !actions.current.open;
      if (actions.current.open) actions.current.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
      else actions.current.querySelector("summary")?.focus();
    }
  });
  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  return (
    <form className={formClassName ? "nx-create-document " + formClassName : "nx-create-document"} ref={form} onSubmit={onSubmit} aria-label={title}>
      <PageHeadingFrame
        className="nx-create-document-heading"
        identity={<div className="nx-create-title">
          {titleIcon ? <span className="nx-create-title-icon" aria-hidden="true">{titleIcon}</span> : <button type="button" className="nx-create-back" aria-label={en ? "Back to list" : "Listeye dön"} disabled={busy} onClick={() => void discard(onCancel)}><ArrowLeft size={24} aria-hidden="true" /></button>}
          {subtitle ? <div><h1>{title}</h1><p className="nx-closing-subtitle">{subtitle}</p></div> : <h1>{title}</h1>}
        </div>}
        actions={<div className="nx-create-actions">
          <button type="button" className="secondary nx-create-cancel" disabled={busy} onClick={() => void discard(onCancel)}>{en ? "Cancel" : "Vazgeç"}</button>
          {onDraft && <button type="button" className="secondary nx-create-draft" disabled={busy} onClick={onDraft}>{en ? "Save draft" : "Taslak kaydet"}</button>}
          {onClear && <details className="nx-create-more" ref={actions}>
            <summary>{en ? "Actions" : "İşlemler"}</summary>
            <div className="nx-create-more-buttons">
              <button type="button" disabled={busy || blocked} onClick={() => submit(true)}>{en ? "Save and new" : "Kaydet ve Yeni"} <kbd>Ctrl+F2</kbd></button>
              <button type="button" disabled={busy || blocked} onClick={clear}>{en ? "Clear" : "Temizle"}</button>
            </div>
          </details>}
          <button type="submit" className="primary nx-create-primary" disabled={busy || blocked}>{busy ? (en ? "Saving…" : "Kaydediliyor…") : primary}</button>
        </div>}
      />
      {onClear && <button ref={saveAnother} type="submit" value="save-and-new" hidden />}
      {error && <div className="alert inline-alert nx-create-feedback" role="alert">{error}<button type="button" aria-label={en ? "Dismiss error" : "Hatayı kapat"} onClick={clearError}><X size={14} /></button></div>}
      {notice && <div className="nx-create-notice" role="status">{notice}</div>}
      {children}
    </form>
  );
}

export function RequestLinesGrid({ title, locale, busy, priceRequired, lines, onAdd, onRemove, cells, estimateSummary, salesEdit }: {
  title: string; locale: Locale; busy: boolean; priceRequired?: boolean; lines: readonly { key: string }[]; onAdd: () => void; onRemove: (index: number) => void;
  cells: (index: number) => ReactNode;
  estimateSummary?: ReactNode;
  salesEdit?: boolean;
}) {
  const en = locale === "en";
  return <section className={`dd-box nx-create-lines${salesEdit ? " nx-sales-request-edit-lines" : ""}`} aria-label={title}>
    <DocumentLinesHeader title={title} heading="h2" addLabel={en ? "Add line" : "Satır ekle"}
      disabled={busy || lines.length >= 100} onAdd={onAdd} shortcut />
    <div className="dd-lines-wrap nx-create-grid-scroll">
      <DocumentInputGrid className={`dd-lines nx-create-grid${estimateSummary ? " nx-create-estimates-grid" : ""}`} aria-label={title}
        columnWidths={estimateSummary ? [48, 250, 97, 105, 156, 156, 52] : [48, 250, 97, 105, 156, 52]}>
        <thead><tr><th scope="col" className="dd-ix" aria-label={en ? "Line" : "Satır"}>#</th><th scope="col">{en ? "Stock / Service" : "Stok / Hizmet"}</th><th scope="col">{en ? "Unit" : "Birim"}</th><th scope="col" className="dd-num">{en ? "Quantity" : "Miktar"}</th><th scope="col" className="dd-num dd-request-price">{en ? "Estimated unit price" : "Tahmini birim fiyat"}{priceRequired && <span aria-hidden="true"> *</span>}</th>{estimateSummary && <th scope="col" className="dd-num dd-request-amount">{en ? "Estimated line amount" : "Tahmini satır tutarı"}</th>}<th scope="col" className="dd-menu" aria-label={en ? "Line actions" : "Satır işlemleri"} /></tr></thead>
        <tbody>{lines.map((line, index) => {
          const removeLabel = en ? `Remove line ${index + 1}` : `Satır ${index + 1} sil`;
          return <tr key={line.key}>
            <td className="dd-ix">{index + 1}</td>{cells(index)}
            <td className={`dd-menu${salesEdit ? " nx-sales-request-remove-cell" : ""}`}>
              <button type="button" className="dd-line-remove" aria-label={removeLabel} title={salesEdit ? removeLabel : undefined}
                disabled={busy || lines.length < 2} onClick={() => onRemove(index)}><Trash2 size={15} aria-hidden="true" /></button>
            </td>
          </tr>;
        })}</tbody>
      </DocumentInputGrid>
    </div>
    {estimateSummary}
  </section>;
}
