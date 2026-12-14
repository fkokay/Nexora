import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import "./filter-overflow.css";

type Props = {
  count: number;
  open: boolean;
  onToggle: () => void;
  onDismiss: () => void;
  anchorRef?: RefObject<HTMLDivElement | null>;
  keepOpenFrom?: RefObject<HTMLElement | null>;
  en?: boolean;
  children: ReactNode;
};

export function FilterOverflow({ count, open, onToggle, onDismiss, anchorRef, keepOpenFrom, en = false, children }: Props) {
  const ownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const anchor = anchorRef ?? ownRef;
  const title = en ? "More filters" : "Daha fazla süzgeç";

  useEffect(() => {
    if (!open || count === 0) return;
    const closeOutside = (event: MouseEvent) => {
      const target = event.target;
      // Clear handles its own click; dismissing earlier can move it before the click lands.
      if (target instanceof Node && anchor.current && !anchor.current.contains(target) && !keepOpenFrom?.current?.contains(target)) {
        onDismiss();
      }
    };
    document.addEventListener("mousedown", closeOutside);
    return () => document.removeEventListener("mousedown", closeOutside);
  }, [anchor, count, keepOpenFrom, onDismiss, open]);

  if (count === 0) return null;
  return <div className="tenant-page-form-card-cell tenant-page-filter-more-cell" ref={anchor}
    onKeyDown={(event) => {
      if (open && event.key === "Escape") {
        event.stopPropagation();
        onDismiss();
        triggerRef.current?.focus();
      }
    }}>
    <button ref={triggerRef} type="button" className="tenant-page-filter-more" aria-expanded={open}
      aria-haspopup="dialog" aria-controls={open ? id : undefined} onClick={onToggle}>
      {"＋ " + title + " (" + count + ")"}
    </button>
    {open && <div id={id} className="tenant-page-filter-popover" role="dialog" aria-label={title}>
      <b>{title}</b>
      {children}
    </div>}
  </div>;
}

export function FilterOverflowRow({ label, children }: { label?: string; children: ReactNode }) {
  return <div className="tenant-page-filter-popover-row">
    {label && <span>{label}</span>}{children}
  </div>;
}
