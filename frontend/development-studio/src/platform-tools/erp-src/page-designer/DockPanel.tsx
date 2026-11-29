import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Pin, PinOff, type LucideIcon } from "lucide-react";
import { DEFAULT_PANEL_WIDTHS, DOCKS_STORAGE_KEY, MAX_PANEL_WIDTH, MIN_PANEL_WIDTH, PANEL_WIDTHS_STORAGE_KEY, parseDockState, parsePanelWidths, type DockSide, type DockState, type PanelWidths } from "./leftPanelModel";
import "./left-panel.css";

/** Sol/sağ yuvanın sabitleme durumu (localStorage `nexora.studio.docks`); değişince tuval genişliği yeniden hesaplanır. */
const COLLAPSED_STORAGE_KEY = "nexora.studio.designer.panels.collapsed";
export function useDocks() {
  const [widths, setWidths] = useState<PanelWidths>(() => { try { return parsePanelWidths(localStorage.getItem(PANEL_WIDTHS_STORAGE_KEY)); } catch { return { ...DEFAULT_PANEL_WIDTHS }; } });
  const [pinned, setPinned] = useState<DockState>(() => { try { return parseDockState(localStorage.getItem(DOCKS_STORAGE_KEY)); } catch { return parseDockState(null); } });
  const [collapsed, setCollapsed] = useState<DockState>(() => { try { return JSON.parse(localStorage.getItem(COLLAPSED_STORAGE_KEY) ?? "{}"); } catch { return { left: false, right: false }; } });
  useEffect(() => {
    try { localStorage.setItem(DOCKS_STORAGE_KEY, JSON.stringify(pinned)); } catch { /* depolama kapalı olabilir */ }
    // Tuvalde genişliği pencere boyutundan ölçen önizlemeler de güncellensin.
    window.dispatchEvent(new Event("resize"));
  }, [pinned]);
  useEffect(() => { try { localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapsed)); } catch { /* depolama kapalı olabilir */ } }, [collapsed]);
  useEffect(() => { try { localStorage.setItem(PANEL_WIDTHS_STORAGE_KEY, JSON.stringify(widths)); } catch { /* depolama kapalı olabilir */ } window.dispatchEvent(new Event("resize")); }, [widths]);
  const setWidth = useCallback((side: DockSide, value: number) => setWidths((current) => ({ ...current, [side]: Math.max(MIN_PANEL_WIDTH, Math.min(MAX_PANEL_WIDTH, value)) })), []);
  const toggle = useCallback((side: DockSide) => setPinned((current) => ({ ...current, [side]: !current[side] })), []);
  const toggleCollapsed = useCallback((side: DockSide) => setCollapsed((current) => ({ ...current, [side]: !current[side] })), []);
  const workspaceClass = `${pinned.left ? "" : " pd-unpin-left"}${pinned.right ? "" : " pd-unpin-right"}${collapsed.left ? " pd-collapse-left" : ""}${collapsed.right ? " pd-collapse-right" : ""}`;
  const workspaceStyle = { "--pd-left-width": `${widths.left}px`, "--pd-right-width": `${widths.right}px` } as CSSProperties;
  return { pinned, collapsed, toggle, toggleCollapsed, workspaceClass, widths, setWidth, workspaceStyle };
}

export type RailItem = { label: string; icon: LucideIcon };

type Props = {
  side: DockSide;
  pinned: boolean;
  onTogglePin: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  rail: RailItem[];
  /** Sabitlenmemiş sağ yuvada değişince (ör. seçilen bileşen) raydaki rozet bir kez yanıp söner; yuva kendiliğinden açılmaz. */
  attentionKey?: string | null;
  children: ReactNode;
  width?: number;
  onWidthChange?: (width: number) => void;
};

/**
 * Visual Studio'daki otomatik gizleme gibi yuva: sabitliyken bugünkü yerleşik panel; sabit değilken ince bir ray kalır,
 * üzerine gelince ya da tıklayınca panel tuvalin üstüne kayar; işaretçi ayrılınca, Esc'de ya da dışarı tıklanınca gizlenir.
 * Panel içeriği hep bağlı kalır (arama, açık bölümler gibi iç durum kaybolmaz).
 */
export default function DockPanel({ side, pinned, onTogglePin, collapsed = false, onToggleCollapse, rail, attentionKey, children, width = 260, onWidthChange }: Props) {
  const [open, setOpen] = useState(false);
  const [pulse, setPulse] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const clearTimer = () => { if (timer.current !== undefined) { window.clearTimeout(timer.current); timer.current = undefined; } };
  const later = (fn: () => void, ms: number) => { clearTimer(); timer.current = window.setTimeout(() => { timer.current = undefined; fn(); }, ms); };
  useEffect(() => () => clearTimer(), []);
  useEffect(() => { if (pinned) setOpen(false); }, [pinned]);

  const showing = !collapsed && !pinned && open;
  useEffect(() => {
    if (!showing) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      // Panelden açılan pencereler (sorgu düzenleyici gibi) gövdeye eklenir; onlara tıklamak paneli kapatmaz.
      if (target && (rootRef.current?.contains(target) || (target as Element).closest?.("[role=dialog], .pd-lp-modal-backdrop, .custom-pages-form-popup"))) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown, true); };
  }, [showing]);

  const lastAttention = useRef(attentionKey);
  useEffect(() => {
    if (attentionKey === lastAttention.current) return;
    lastAttention.current = attentionKey;
    if (pinned || open || !attentionKey) return;
    setPulse(true);
    const id = window.setTimeout(() => setPulse(false), 1300);
    return () => window.clearTimeout(id);
  }, [attentionKey, pinned, open]);

  const pinTitle = pinned ? "Sabitlemeyi kaldır" : "Sabitle";
  const startResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!onWidthChange) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    const move = (moveEvent: PointerEvent) => onWidthChange(startWidth + (side === "left" ? moveEvent.clientX - startX : startX - moveEvent.clientX));
    const end = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  };
  return <div ref={rootRef} className={`pd-dock pd-dock-${side}${pinned ? " is-pinned" : " is-unpinned"}${showing ? " is-open" : ""}`}
    onMouseEnter={() => { if (!pinned) { if (open) clearTimer(); } }}
    onMouseLeave={() => { if (!pinned) later(() => setOpen(false), 350); }}>
    {(!pinned || collapsed) && <div className="pd-dock-rail" role="toolbar" aria-label={side === "left" ? "Sol panel" : "Sağ panel"} aria-orientation="vertical"
      onMouseEnter={() => { if (!open) later(() => setOpen(true), 160); }}>
      {collapsed && <button type="button" className="pd-dock-expand" onClick={onToggleCollapse} aria-label={`${side === "left" ? "Bileşenler" : "Ayarlar"} panelini aç`} title="Paneli aç">{side === "left" ? "Bileşenler" : "Ayarlar"}</button>}
      {!collapsed && rail.map((item) => {
        const Icon = item.icon;
        return <button type="button" key={item.label} className="pd-dock-rail-item" aria-expanded={showing} onClick={() => { clearTimer(); setOpen(true); }}>
          <Icon size={14}/><span>{item.label}</span>
        </button>;
      })}
      {pulse && <span className="pd-dock-badge" aria-hidden="true"/>}
    </div>}
    <div className="pd-dock-panel" hidden={collapsed || (!pinned && !open) ? true : undefined}>
      <div className="pd-dock-bar">
        {onWidthChange && <button type="button" className={`pd-panel-resize pd-panel-resize-${side}`} title="Sürükleyerek panel genişliğini ayarla (220–420 px)" aria-label={`${side === "left" ? "Sol" : "Sağ"} panel genişliğini ayarla`} onPointerDown={startResize}><span/></button>}
        {onToggleCollapse && <button type="button" className="pd-dock-collapse" aria-label="Paneli daralt" title="Paneli daralt" onClick={onToggleCollapse}>‹</button>}
        <button type="button" className="pd-dock-pin" aria-pressed={pinned} title={pinTitle} aria-label={pinTitle} onClick={() => { clearTimer(); onTogglePin(); }}>
          {pinned ? <Pin size={13}/> : <PinOff size={13}/>}
        </button>
      </div>
      {children}
    </div>
  </div>;
}
