import { Fragment, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { usePageCommands } from "../commands/CommandProvider";
import { openModals } from "../commands/modals";
import { matchesShortcut, parseShortcut, STANDARD_SHORTCUTS } from "../commands/shortcuts";

export type ActionStatus = { tone: "success" | "error" | "warning"; text: string };
export type DialogSave = { label: string; busy: boolean; disabledReason?: string; run: () => void; andNew?: () => void };
/** Pencere genişliği (`dialog.size`); `md` bugünkü genişliktir ve DOM'a yazılmaz. */
export type DialogSize = "sm" | "md" | "lg" | "xl" | "full";

const FIELD_SELECTOR = 'input:not([disabled]):not([readonly]):not([type=hidden]), select:not([disabled]):not([readonly]), textarea:not([disabled]):not([readonly]), [data-dialog-initial-focus] button[aria-haspopup="dialog"]:not([disabled])';
const TAB_SELECTOR = 'a[href], button, input, select, textarea, summary, [tabindex]';
const SAVE_SHORTCUT = parseShortcut(STANDARD_SHORTCUTS.save);
const BUSY_TEXT = "Kaydediliyor…";

/**
 * Açık pencerenin Ctrl+S kaydı: `form` kaynağı İşlem Çubuğu'nun `page` kaydını geçer; pencere kapanınca kayıt kalkar.
 * Kaydı olmayan pencere de gizli bir kayıt bırakır: pencere açıkken sayfanın kaydı Ctrl+S ile çalışmaz, çubukta da Kaydet çizilmez.
 */
function DialogSaveCommands({ save, root }: { save?: DialogSave; root: RefObject<HTMLDivElement | null> }) {
  usePageCommands({ save: !save ? { hidden: true } : save.busy ? { disabledReason: "İşlem sürüyor…" } : save.disabledReason ? { disabledReason: save.disabledReason } : { run: save.run, primary: true } }, "form", root);
  return null;
}

function OpenDialog({ id, title, titleContent, headerEnd, presentation, size, backdropClose, trapFocus, onClose, renderOwned, ids, save, status, returnFocus, onNew, skeleton, footerStart, className, hideCloseFooter, saveInDialogOnly }:Omit<PageDialogProps, "open">) {
  const ref = useRef<HTMLDivElement>(null);
  // Dışarı tıklama yalnız basma ve bırakma ikisi de arka planda olursa kapatır (pencere içinden sürükleyip dışarıda bırakmak kapatmaz).
  const backdropDown = useRef(false);
  const focusBack = useRef(returnFocus);
  focusBack.current = returnFocus;
  useEffect(() => {
    // Açılışta ilk alana (yoksa ilk düğmeye) odaklanılır; kapanınca odak açan öğeye döner.
    const root = ref.current;
    (root?.querySelector<HTMLElement>(`.tenant-page-dialog-body :is(${FIELD_SELECTOR}):not(.advanced-grid-footer *, [hidden] *)`) ?? root?.querySelector<HTMLElement>(".tenant-page-dialog-title"))?.focus();
    return () => { if (focusBack.current?.isConnected) focusBack.current.focus(); };
  }, []);
  // Esc yalnız pencerenin kendi öğelerinden gelirse kapatır (üstte açılan onay/istem kutusu sayfa dışındadır).
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (saveInDialogOnly && save && matchesShortcut(event, SAVE_SHORTCUT)
        && event.target instanceof Node && ref.current?.contains(event.target) && openModals().at(-1) === ref.current) {
      // The registry suppresses the background save; the active dialog alone owns this key.
      event.preventDefault();
      event.stopPropagation();
      if (!save.busy && !save.disabledReason && !event.repeat) save.run();
      return;
    }
    if (trapFocus && event.key === "Tab" && !event.defaultPrevented && ref.current) {
      const tabbables = Array.from(ref.current.querySelectorAll<HTMLElement>(TAB_SELECTOR)).filter((element) =>
        element.tabIndex >= 0 && !element.matches(":disabled") && !element.closest("[hidden], [inert]") && element.getClientRects().length > 0);
      const edge = event.shiftKey ? tabbables[0] : tabbables.at(-1);
      const next = event.shiftKey ? tabbables.at(-1) : tabbables[0];
      if ((!edge || document.activeElement === edge || !tabbables.includes(document.activeElement as HTMLElement)) && next) {
        event.preventDefault();
        next.focus();
      }
    }
    // Kayıt penceresi (`actionBar.formDialog`): F2 sayfanın Yeni komutudur (kısayol kaydı açık pencerede çalışmaz).
    if (onNew && event.key === "F2" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      event.stopPropagation();
      event.preventDefault();
      onNew();
      return;
    }
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (event.target instanceof HTMLSelectElement) {
      try { if (event.target.matches(":open")) return; } catch { /* Older browsers do not expose the select picker state. */ }
    }
    event.stopPropagation();
    event.preventDefault();
    onClose();
  };
  const onBackdropMouseDown = (event: MouseEvent<HTMLDivElement>) => { backdropDown.current = event.target === event.currentTarget; };
  const onBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    const startedOnBackdrop = backdropDown.current;
    backdropDown.current = false;
    // Kayıt sürerken pencere dışarı tıklamayla kapanmaz.
    if (!startedOnBackdrop || event.target !== event.currentTarget || save?.busy) return;
    onClose();
  };
  const titleId = `page-dialog-${id}-title`;
  const sizeAttr = size && size !== "md" ? size : undefined;
  return <div className="tenant-page-dialog-backdrop" onMouseDown={backdropClose ? onBackdropMouseDown : undefined} onClick={backdropClose ? onBackdropClick : undefined}>
    <div ref={ref} className={["tenant-page-dialog", presentation === "drawer" && "is-drawer", className].filter(Boolean).join(" ")} data-size={sizeAttr} role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <header className="tenant-page-dialog-header"><h2 id={titleId} className="tenant-page-dialog-title" tabIndex={-1} aria-label={titleContent === undefined ? undefined : title}>{titleContent ?? title}</h2>{headerEnd}<button type="button" className="tenant-page-dialog-close" aria-label="Kapat" onClick={onClose}><X size={16} aria-hidden="true" /></button></header>
      <div className={`tenant-page-dialog-body${skeleton ? " is-skeleton" : ""}`}>{ids.map((owned) => <Fragment key={owned}>{renderOwned(owned)}</Fragment>)}</div>
      {status && <p className={`tenant-page-action-status is-${status.tone}`} role={status.tone === "error" ? "alert" : "status"}>{status.text}</p>}
      {(!hideCloseFooter || save || footerStart !== undefined) && <footer className="tenant-page-dialog-footer">
        {footerStart !== undefined && <div className="tenant-page-dialog-footer-start">{footerStart}</div>}
        {save ? <>
          <button type="button" className="tenant-page-button is-secondary" onClick={onClose}>Vazgeç</button>
          {save.andNew && <button type="button" className="tenant-page-button is-secondary" disabled={save.busy} onClick={save.andNew}>Kaydet ve Yeni</button>}
          <button type="button" className="tenant-page-button" disabled={save.busy || !!save.disabledReason} title={save.disabledReason} onClick={save.run}>{save.busy ? BUSY_TEXT : save.label}</button>
        </> : <button type="button" className="tenant-page-button is-secondary" onClick={onClose}>Kapat</button>}
      </footer>}
      <DialogSaveCommands save={saveInDialogOnly ? undefined : save} root={ref} />
    </div>
  </div>;
}

type PageDialogProps = {
  id: string; title: string; presentation: "dialog" | "drawer"; open: boolean;
  /** Genişlik; verilmezse `md` (bugünkü genişlik). Çekmecede çekmece genişliğini belirler. */
  size?: DialogSize;
  /** true: arka plana tıklamak pencereyi kapatır (kayıt sürerken kapatmaz). */
  backdropClose?: boolean;
  /** Keep keyboard focus in this dialog rather than in the workspace beneath it. */
  trapFocus?: boolean;
  onClose: () => void; renderOwned: (id: string) => ReactNode; ids: string[];
  save?: DialogSave; status: ActionStatus | null; returnFocus: HTMLElement | null;
  /** Kayıt penceresinde F2 (Yeni). */
  onNew?: () => void;
  /** Kalıplı sayfanın pencere iskeleti: göstergeler bir satırda yan yana (`is-skeleton`). */
  skeleton?: boolean;
  /** Alt satırın solu (Kaydet / Vazgeç'in solunda): kalıplı sayfada pencerenin üst düzey düğmeleri. */
  footerStart?: ReactNode;
  /** Presentation of the title and a read-only status beside it; the title stays the dialog label. */
  titleContent?: ReactNode;
  headerEnd?: ReactNode;
  /** Optional styling for a specific screen. */
  className?: string;
  /** Read-only details with a header close button don't need a duplicate footer. */
  hideCloseFooter?: boolean;
  /** Keep the save button and Ctrl+S inside the dialog, not in the background toolbar. */
  saveInDialogOnly?: boolean;
};

/** Sayfa penceresi (`dialog`): görünüm içinde çizilir (portal yok); sahiplendiği bileşenler yalnız açıkken çizilir. */
export function PageDialog({ open, ...props }: PageDialogProps) {
  return open ? <OpenDialog {...props} /> : null;
}
