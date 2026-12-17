import { ChevronRight, Ellipsis, type LucideIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { RowAction } from "../TenantCustomPage";
import "./row-actions-menu.css";

/**
 * Dar listede satır eylemleri tek "⋯" menüsünde toplanır. Menü yatay kayan tablonun kırpmasına takılmasın diye gövdeye
 * `position: fixed` olarak çizilir; Escape ve odak dışına çıkış kapatır, odak düğmeye döner, eyleme kalıcı düğme verilir.
 */
export function RowActionsMenu({ actions, row, label = "Satır işlemleri", menuClassName }: { actions: RowAction[]; row: Record<string, unknown>; label?: string; menuClassName?: string }) {
  const [open, changeOpen] = useState(false);
  const [submenu, setSubmenu] = useState<string | null>(null);
  const submenuId = useId();
  const setOpen = (value: boolean) => { changeOpen(value); if (!value) { setSubmenu(null); setSubmenuPlace(null); } };
  const [place, setPlace] = useState<CSSProperties>({});
  const [submenuPlace, setSubmenuPlace] = useState<{ style: CSSProperties; side: "right" | "left" | "inline" } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusedSubmenu = useRef<string | null>(null);
  const close = (refocus: boolean) => { setOpen(false); if (refocus) trigger.current?.focus({ preventScroll: true }); };
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const height = menu.current?.offsetHeight ?? 0;
    const top = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - height - 8));
    let right = Math.max(8, window.innerWidth - rect.right);
    const viewWidth = window.innerWidth;
    const rootWidth = menu.current?.offsetWidth ?? 0;
    const flyoutWidth = 176;
    const sideGap = 4;
    if (actions.some(action => action.menuGroup?.nested) && viewWidth >= rootWidth + flyoutWidth + sideGap + 16) {
      // Nudge the main menu just enough that a real side-by-side submenu fits even on typical mobile widths.
      const proposedLeft = viewWidth - right - rootWidth;
      const supportsRightUntil = viewWidth - rootWidth - flyoutWidth - sideGap - 8;
      const supportsLeftFrom = flyoutWidth + sideGap + 8;
      if (proposedLeft > supportsRightUntil && proposedLeft < supportsLeftFrom) {
        const adjusted = proposedLeft - supportsRightUntil < supportsLeftFrom - proposedLeft ? supportsRightUntil : supportsLeftFrom;
        right = viewWidth - adjusted - rootWidth;
      }
    }
    setPlace({ top, right });
    const flyout = menu.current?.querySelector<HTMLElement>("[data-row-submenu]");
    const toggle = menu.current?.querySelector<HTMLElement>('[data-row-submenu-toggle][aria-expanded="true"]');
    if (!submenu || !flyout || !toggle || !menu.current) { setSubmenuPlace(null); return; }
    const width = Math.max(flyoutWidth, flyout.offsetWidth);
    const parentRight = window.innerWidth - right;
    const parentLeft = parentRight - menu.current.offsetWidth;
    const gap = sideGap;
    const flyoutHeight = flyout.offsetHeight;
    const toggleOffset = toggle.getBoundingClientRect().top - menu.current.getBoundingClientRect().top;
    const flyoutTop = Math.max(8, Math.min(top + toggleOffset, window.innerHeight - flyoutHeight - 8));
    if (parentRight + gap + width <= window.innerWidth - 8) {
      setSubmenuPlace({ style: { top: flyoutTop, left: parentRight + gap }, side: "right" });
    } else if (parentLeft - gap - width >= 8) {
      setSubmenuPlace({ style: { top: flyoutTop, left: parentLeft - gap - width }, side: "left" });
    } else {
      // With neither side wide enough, keep every action on-screen at very narrow widths.
      setSubmenuPlace({ side: "inline", style: { position: "static", width: "auto", minWidth: 0, borderInlineStart: "1px solid var(--nx-line)",
        borderBlock: 0, borderInlineEnd: 0, borderRadius: 0, boxShadow: "none", marginInlineStart: 10 } });
    }
  }, [open, submenu]);
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    const outside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    const away = (event: Event) => { if (!(event.target instanceof Node) || !menu.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("mousedown", outside);
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", away);
    return () => { document.removeEventListener("mousedown", outside); window.removeEventListener("scroll", away, true); window.removeEventListener("resize", away); };
  }, [open]);
  useLayoutEffect(() => {
    if (!submenu || !submenuPlace || focusedSubmenu.current !== submenu) return;
    menu.current?.querySelector<HTMLElement>('[data-row-submenu] button:not(:disabled)')?.focus();
    focusedSubmenu.current = null;
  }, [submenu, submenuPlace]);
  const closeSubmenu = () => {
    menu.current?.querySelector<HTMLElement>('[data-row-submenu-toggle][aria-expanded="true"]')?.focus();
    setSubmenu(null);
  };
  const menuKeys = (event: React.KeyboardEvent) => {
    event.stopPropagation();
    if (event.key === "Escape" || (event.key === "ArrowLeft" && submenu)) {
      event.preventDefault();
      if (submenu) closeSubmenu();
      else close(true);
    }
  };
  if (actions.length === 0) return null;
  const leaving = (event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null;
    if (next && (menu.current?.contains(next) || trigger.current?.contains(next))) return;
    setOpen(false);
  };
  const groups: { items: RowAction[]; section?: RowAction["menuGroup"] }[] = [];
  for (const action of actions) {
    const previous = groups.at(-1);
    if (previous && previous.section?.id === action.menuGroup?.id) previous.items.push(action);
    else groups.push({ items: [action], section: action.menuGroup });
  }
  const content = (label: string, Icon?: LucideIcon) => Icon
    ? <span className="list-row-menu-icon-label"><Icon size={15} aria-hidden="true" /><span>{label}</span></span>
    : <span>{label}</span>;
  const item = (action: RowAction) => {
    const reason = action.disabled(row);
    return <button key={action.id} type="button" role="menuitem" className="list-row-menu-item" disabled={reason !== null} title={reason ?? undefined}
      onClick={() => { close(true); action.run(row, trigger.current); }}>{content(action.label, action.icon)}</button>;
  };
  return <span className="list-row-menu" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} onKeyDown={menuKeys}>
    <button ref={trigger} type="button" className="list-row-menu-trigger" aria-label={label} aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(!open)} onBlur={leaving}><Ellipsis size={16} aria-hidden="true" /></button>
    {open && createPortal(<div ref={menu} className={`list-row-menu-list${menuClassName ? ` ${menuClassName}` : ""}`} role="menu" aria-label={label} style={place}
      onClick={(event) => event.stopPropagation()} onKeyDown={menuKeys} onBlur={leaving}>
      {groups.map(({ section, items }) => section ? (
        <div key={items[0].id} className="list-row-menu-group" role="group" aria-label={section.title || (section.danger ? "Silme" : undefined)}
          data-danger={section.danger ? "true" : undefined}
          onPointerMove={(event) => {
            if (section.nested && submenu !== section.id && event.pointerType === "mouse" && window.matchMedia("(hover: hover) and (pointer: fine)").matches)
              setSubmenu(section.id);
          }}>
          {section.nested && section.title ? <>
            <button type="button" role="menuitem" className="list-row-menu-item list-row-menu-submenu-trigger"
              data-row-submenu-toggle aria-haspopup="menu" aria-expanded={submenu === section.id}
              data-side={submenu === section.id ? submenuPlace?.side : undefined}
              aria-controls={submenu === section.id ? submenuId : undefined}
              onClick={(event) => {
                if (submenu === section.id) {
                  const pointerType = (event.nativeEvent as Partial<PointerEvent>).pointerType;
                  if (pointerType !== "mouse") closeSubmenu();
                  return;
                }
                if (event.detail === 0) focusedSubmenu.current = section.id;
                setSubmenu(section.id);
              }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowRight") return;
                event.preventDefault();
                event.stopPropagation();
                if (submenu === section.id) menu.current?.querySelector<HTMLElement>('[data-row-submenu] button:not(:disabled)')?.focus();
                else { focusedSubmenu.current = section.id; setSubmenu(section.id); }
              }}>
              {content(section.title, section.icon)}<ChevronRight size={14} aria-hidden="true" />
            </button>
            {submenu === section.id && <div id={submenuId} role="menu" aria-label={section.title} lang="tr" className="list-row-menu-submenu" data-row-submenu
              style={submenuPlace?.style ?? { visibility: "hidden", top: 0, left: 0 }}>
              {items.map(item)}
            </div>}
          </> : <>
            {section.title && <div className="list-row-menu-group-label" aria-hidden="true">{section.title}</div>}
            {items.map(item)}
          </>}
        </div>
      ) : items.map(item))}
    </div>, document.body)}
  </span>;
}
