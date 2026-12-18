import { useId, useLayoutEffect, useRef, type MutableRefObject, type ReactNode } from "react";
import { X } from "lucide-react";
import { localizedText as tx } from "../../locale";

/** The builder can stay mounted in an inactive workspace tab. Close the native modal when leaving that tab. */
export function SavedReportsDrawer({ children, opener, onClose }: {
  children: (headingId: string, closeControl: ReactNode) => ReactNode;
  opener: MutableRefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const labelId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const node = dialog.current;
    const origin = opener.current;
    if (!node || node.closest("[hidden]")) return;
    node.showModal();
    closeButton.current?.focus();
    const view = node.closest("[data-nx-view]");
    const observer = view ? new MutationObserver(() => {
      if (view.hasAttribute("hidden")) close.current();
    }) : undefined;
    if (view) observer?.observe(view, { attributes: true, attributeFilter: ["hidden"] });
    return () => {
      observer?.disconnect();
      if (node.open) node.close();
      if (origin?.isConnected && !origin.closest("[hidden]")) origin.focus({ preventScroll: true });
    };
  }, [opener]);

  return (
    <dialog className="report-saved-drawer" ref={dialog} aria-labelledby={labelId} aria-modal="true"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
      }}>
      {children(labelId, <button ref={closeButton} type="button" className="report-icon-button"
        aria-label={tx("Kapat", "Close")} onClick={onClose}><X size={16} aria-hidden="true" /></button>)}
    </dialog>
  );
}
