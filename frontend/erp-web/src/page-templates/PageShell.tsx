import { Fragment, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { ActionBarSlot, useSlotBreadcrumb } from "../action-bar/ActionBarSlot";
import { tooltipText, useActionTooltip } from "../action-bar/ActionTooltip";
import { useOptionalCommandRegistry, ViewKeyContext } from "../commands/CommandProvider";
import { formatShortcut, MORE_MENU_SHORTCUT } from "../commands/shortcuts";
import { ListFooter } from "../list-page/ListFooter";
import { ListToolbarGroups, listToolbarGroup } from "../list-page/listToolbarGroups";
import { ListPageHeader } from "../list-page/ListPageHeader";
import { PageHeadingFrame, PageHeadingIdentity } from "../page-header/PageHeadingFrame";
import { Ban, CheckCircle2, Download, FileDown, FilePlus2, Filter, FolderOpen, History, Plus, PlusCircle, Printer, ReceiptText, RotateCw, Save, ShoppingCart, Trash2, Truck, type LucideIcon } from "lucide-react";
import "./page-templates.css";

/** Komut düğmelerinin simgesi (komut kimliğine göre); bilinmeyen komut ve sayfa düğmesi simgesizdir. */
const COMMAND_ICONS: Record<string, LucideIcon> = {
  save: Save, new: Plus, "save-and-new": FilePlus2, refresh: RotateCw, delete: Trash2, print: Printer, export: Download, open: FolderOpen, filter: Filter,
};
function commandIcon(action: ShellAction) {
  const Icon = action.command ? COMMAND_ICONS[action.command] : undefined;
  return Icon ? <Icon size={15} className="page-shell-action-icon" aria-hidden="true" /> : null;
}

/** "⋯" menüsünün `Diğer` kısmındaki bir öğe (eski çubuğun İşlemler menüsü: `moreButtons`, CSV). */
export type ShellMenuItem = { id: string; label: string; shortcut?: string; disabledReason?: string; danger?: boolean; run: () => void };

const customerMenuGroups = [
  { label: "Belge oluştur", ids: ["yeniSatinalmaTalebi", "yeniSatinalmaTeklifi", "yeniSatinalmaSiparisi", "yeniSatinalmaFaturasi", "yeniSatinalmaIrsaliyesi", "yeniTeklif", "yeniSiparis", "yeniIrsaliye", "yeniFatura"] },
  { label: "Cari hesap", ids: ["hareketlerDugmesi", "pasifeAlDugmesi", "etkinlestirDugmesi"] },
  { label: "Dışa aktar", ids: ["export-csv"] },
];
const stockMenuGroups = [
  { label: "Stok hareketleri", ids: ["hareketGirDugmesi", "hareketlerDugmesi"] },
  { label: "Stok kartı", ids: ["devreDisiBirak", "etkinlestir"] },
  { label: "Dışa aktar", ids: ["export-csv"] },
  { label: "Silme", ids: ["delete"] },
];
const workspaceMenuIcons: Record<string, LucideIcon> = {
  yeniSatinalmaTalebi: FilePlus2, yeniSatinalmaTeklifi: FilePlus2, yeniSatinalmaSiparisi: ShoppingCart,
  yeniSatinalmaFaturasi: ReceiptText, yeniSatinalmaIrsaliyesi: Truck, yeniTeklif: FilePlus2, yeniSiparis: ShoppingCart, yeniIrsaliye: Truck,
  yeniFatura: ReceiptText, hareketGirDugmesi: PlusCircle, hareketlerDugmesi: History, "export-csv": FileDown,
  devreDisiBirak: Ban, etkinlestir: CheckCircle2, delete: Trash2,
};

export type ShellAction = {
  /** Kabuktaki kimlik (React anahtarı, genişlik bölüşümü); komut düğmelerinde ad alanlıdır (`cmd:save`). */
  id: string;
  /** Komut düğmesinin komut kimliği (`save`, `save-and-new`): `data-command` budur; sayfa düğmesinde yoktur. */
  command?: string;
  label: string;
  /** Sayfa eyleminin simgesi. */
  icon?: ReactNode;
  kind: "primary" | "normal" | "danger";
  disabled?: boolean;
  disabledReason?: string;
  /** Destructive page action rendered inline beside Yeni. */
  destructive?: boolean;
  selectionCount?: number;
  separatorBefore?: boolean;
  /**
   * Komutun kısayolu (ör. "Ctrl+S"): düğmede rozet yoktur; üzerine gelince ya da odakta "<Etiket> · <Kısayol>", pasifken
   * "<Neden> · <Kısayol>" ipucu çıkar. Kısayollu pasif düğme `aria-disabled`'dır ki ipucu fareyle de görünsün.
   */
  shortcut?: string;
  /** `opener`: tıklanan düğme (menüden çalışınca "⋯" düğmesi); açılan pencere kapanınca odak ona döner. */
  run: (opener?: HTMLElement) => void;
  /** Düğmenin hemen önüne konan görünmez işaret (Studio tuvalinde seçim için); menüde çizilmez. */
  anchor?: ReactNode;
};

/**
 * Komutlu kabuğun ek ayarları (kalıplı sayfanın `commands` çubuğu varken): tek "⋯" menüsünün `Diğer` kısmı ve çubuğun tuval
 * işareti. Çubuğu olmayan kalıplı sayfa bunu vermez; kabuk o zaman Alt+İ'yi üstlenmez (Karar 5).
 */
export type ShellCommandsProps = { menu: ShellMenuItem[]; moreMenuHidden: boolean; barAnchor?: ReactNode };

/** Ana düğme en solda, `normal`'lar aralarında, `danger` en sağda. */
export function orderShellActions(actions: ShellAction[]): { left: ShellAction[]; right: ShellAction[] } {
  return {
    // "Kaydet ve yeni" Kaydet'in hemen yanında durur.
    left: [...actions.filter((a) => a.kind === "primary"), ...actions.filter((a) => a.kind === "normal" && a.command === "save-and-new"),
      ...actions.filter((a) => a.kind === "normal" && a.command !== "save-and-new")],
    right: actions.filter((a) => a.kind === "danger"),
  };
}

const BUTTON_PAD = 32;
const CHAR_WIDTH = 8;
const GAP = 8;
const SEARCH_WIDTH = 240;
const MORE_WIDTH = 44;
const widthOf = (action: ShellAction) => BUTTON_PAD + action.label.length * CHAR_WIDTH + GAP
  + (action.selectionCount ? Math.max(16, String(action.selectionCount).length * 7 + 4) + 6 : 0);

function selectionBadge(action: ShellAction) {
  return action.selectionCount ? <span className="page-shell-selection-count" aria-hidden="true">{action.selectionCount}</span> : null;
}
const selectionLabel = (action: ShellAction) => action.selectionCount ? `${action.label}, ${action.selectionCount} seçili kayıt` : undefined;

/** Sığmayan `normal` ve `danger` düğmeleri ayırır; `primary` hiçbir zaman menüye girmez. Genişlik bilinmiyorsa hepsi görünür. */
function splitByWidth(actions: ShellAction[], width: number | null, hasSearch: boolean, hasMenu: boolean) {
  const { left, right } = orderShellActions(actions);
  if (width === null) return { shownLeft: left, shownRight: right, overflow: [] as ShellAction[] };
  const primary = left.filter((a) => a.kind === "primary");
  let budget = width - primary.reduce((sum, a) => sum + widthOf(a), 0) - (hasSearch ? SEARCH_WIDTH : 0);
  const rest = [...left.filter((a) => a.kind !== "primary"), ...right];
  // "⋯" düğmesi `Diğer` öğeleri için zaten çiziliyorsa yeri baştan ayrılır.
  if (hasMenu || rest.reduce((sum, a) => sum + widthOf(a), 0) > budget) budget -= MORE_WIDTH;
  const shown = new Set<string>();
  for (const action of rest) {
    if (budget >= widthOf(action)) { shown.add(action.id); budget -= widthOf(action); } else break;
  }
  return {
    shownLeft: left.filter((a) => a.kind === "primary" || shown.has(a.id)),
    shownRight: right.filter((a) => shown.has(a.id)),
    overflow: rest.filter((a) => !shown.has(a.id)),
  };
}

const actionClass = (action: ShellAction) => `page-shell-action page-shell-action--${action.kind} ${action.kind === "primary" ? "primary" : "secondary"}`;

export function ActionButton({ action }: { action: ShellAction }) {
  if (action.shortcut) return <CommandButton action={action} shortcut={action.shortcut} />;
  return <>{action.anchor}{action.separatorBefore && <span className="page-shell-action-separator" aria-hidden="true" />}<button type="button" className={`${actionClass(action)}${action.destructive ? " page-shell-action--destructive" : ""}`}
    disabled={action.disabled} title={action.disabled ? action.disabledReason : undefined} onClick={(event) => action.run(event.currentTarget)}>{action.icon}{action.label}</button></>;
}

/** Kısayollu (komut) düğme: ipucu ortak çubuktaki gibidir; pasifken `aria-disabled` (fare ve odak ipucunu yine gösterir). */
function CommandButton({ action, shortcut }: { action: ShellAction; shortcut: string }) {
  const tip = useActionTooltip<HTMLButtonElement>(tooltipText(action.label, formatShortcut(shortcut, "tr"), action.disabled ? action.disabledReason : undefined));
  return <>{action.anchor}{action.separatorBefore && <span className="page-shell-action-separator" aria-hidden="true" />}<button ref={tip.anchorRef} type="button" className={`${actionClass(action)}${action.destructive ? " page-shell-action--destructive" : ""}`} data-command={action.command ?? action.id}
    aria-label={selectionLabel(action)} aria-keyshortcuts={shortcut} aria-disabled={action.disabled ? "true" : undefined} aria-describedby={tip.describedBy} {...tip.handlers}
    onClick={(event) => { if (!action.disabled) action.run(event.currentTarget); }}>{commandIcon(action)}{action.icon}{action.label}{selectionBadge(action)}</button>{tip.tooltip}</>;
}

/** "⋯" düğmesi; kabuk Alt+İ'yi üstlendiyse ipucu "Diğer işlemler · Alt+İ". */
function MoreButton({ buttonRef, open, claimed, onToggle }: { buttonRef: { current: HTMLButtonElement | null }; open: boolean; claimed: boolean; onToggle: () => void }) {
  const tip = useActionTooltip<HTMLButtonElement>(claimed && !open ? tooltipText("Diğer işlemler", formatShortcut(MORE_MENU_SHORTCUT, "tr")) : "");
  const setRef = useCallback((node: HTMLButtonElement | null) => { buttonRef.current = node; tip.anchorRef.current = node; }, [buttonRef, tip.anchorRef]);
  return <>
    <button type="button" ref={setRef} className="secondary" aria-haspopup="menu" aria-expanded={open} aria-label="Diğer işlemler"
      aria-keyshortcuts={claimed ? MORE_MENU_SHORTCUT : undefined} aria-describedby={tip.describedBy} {...tip.handlers} onClick={onToggle}>⋯</button>
    {tip.tooltip}
  </>;
}

function PlainCrumbs({ crumbs }: { crumbs: string[] }) {
  return crumbs.length > 0 ? <nav className="page-shell-crumbs" aria-label="Konum">{crumbs.map((crumb, index) => <span key={`${index}:${crumb}`}>{crumb}</span>)}</nav> : null;
}

/** Keep the shared action bar slot registered without replacing record-owned actions. */
function RecordTitle({ title, crumbs, summary, toolbar }: { title: string; crumbs: string[]; summary?: ReactNode; toolbar: ReactNode }) {
  const { slotRef, breadcrumb, hidePageBreadcrumbs } = useSlotBreadcrumb();
  return <>
    <PageHeadingFrame
      className="nx-page-heading--record"
      crumbs={hidePageBreadcrumbs ? undefined : breadcrumb ? <div className="page-shell-crumbs is-workspace">{breadcrumb}</div> : (crumbs.length ? <PlainCrumbs crumbs={crumbs} /> : undefined)}
      identity={summary ? <><h1 className="page-shell-sr-title">{title}</h1>{summary}</> : <PageHeadingIdentity title={title} />}
      actions={toolbar}
    />
    <ActionBarSlot slotRef={slotRef} />
  </>;
}

/**
 * Kalıplı sayfaların ortak kabuğu: başlık ve konum satırı, işlem çubuğu, alt bilgi. `head`: başlık ile işlem çubuğu arasında
 * çizilen içerik (Kayıt kartının ek alanı ve kayıt özeti). `variant: "record"`: görünen başlık satırı, çalışma alanının konum
 * satırı ve işlem çubuğu çizilmez; başlık özettedir.
 *
 * `menu` (komutlu kabuk, bkz. `shellCommandActions`): tek "⋯" menüsü önce sığmayan düğmeleri, sonra ayraç ve `Diğer`
 * başlığıyla bu öğeleri gösterir; `moreMenuHidden` `Diğer` kısmını kaldırır, taşanlar kalır. `menu` verilmişken ve "⋯"
 * çiziliyken kabuk kendi görünümünün Alt+İ'sini üstlenir (`claimMoreMenu`); arka plandaki görünümün kabuğu yanıt vermez.
 */
export function PageShell({ title, crumbs, count, titleAside, actions, search, head, summary, footer, children, variant = "list", listTitle = false, menu, moreMenuHidden = false, groupedWorkspaceMenu, barAnchor, headerContent, headingActions, renderBody, toolbarLayoutKey }: {
  title: string; crumbs: string[]; count?: number | null; titleAside?: ReactNode; actions: ShellAction[]; search?: ReactNode; head?: ReactNode; summary?: ReactNode; footer?: ReactNode; children?: ReactNode;
  headerContent?: ReactNode; headingActions?: ReactNode; renderBody?: (toolbar: ReactNode) => ReactNode; toolbarLayoutKey?: string;
  variant?: "list" | "record"; listTitle?: boolean; menu?: ShellMenuItem[]; moreMenuHidden?: boolean; groupedWorkspaceMenu?: "customers" | "inventory-stock";
  /** Çubuğun hemen önüne konan görünmez işaret (Studio tuvali: sayfanın komut çubuğu bileşeni; işaret sonraki öğeyi seçer). */
  barAnchor?: ReactNode;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useLayoutEffect(() => {
    const element = barRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[entries.length - 1]?.contentRect.width;
      if (typeof next === "number") setWidth(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [toolbarLayoutKey]);
  const others = moreMenuHidden ? [] : menu ?? [];
  const menuGroups = groupedWorkspaceMenu === "inventory-stock" ? stockMenuGroups : customerMenuGroups;
  const { shownLeft, shownRight, overflow } = splitByWidth(actions, width, search != null, others.length > 0);
  const hasMore = overflow.length > 0 || others.length > 0;
  useEffect(() => { if (!hasMore) setMenuOpen(false); }, [hasMore]);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Alt+İ ile açılınca odak ilk öğeye gider; komutlu kabukta (`menu`) her açılışta, eski çubuğun İşlemler menüsü gibi, ki
  // oklar tıklamayla açılan menüde de çalışsın.
  const focusFirst = useRef(false);
  useLayoutEffect(() => {
    if (!menuOpen || !(focusFirst.current || menu !== undefined)) return;
    focusFirst.current = false;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
  }, [menuOpen]);
  const registry = useOptionalCommandRegistry();
  const viewKey = useContext(ViewKeyContext);
  const claimed = registry != null && menu !== undefined && hasMore;
  const toggleFromKey = useCallback(() => {
    setMenuOpen((open) => { focusFirst.current = !open; return !open; });
  }, []);
  useEffect(() => (claimed ? registry!.claimMoreMenu(viewKey, toggleFromKey) : undefined), [claimed, registry, viewKey, toggleFromKey]);
  const closeAndRun = (run: () => void) => { setMenuOpen(false); moreButtonRef.current?.focus(); run(); };
  // Menü dışına tıklama ya da Escape menüyü kapatır; odak menüdeyse Escape onu "⋯" düğmesine geri verir (eski İşlemler gibi).
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: MouseEvent) => { if (moreRef.current && !moreRef.current.contains(event.target as Node)) setMenuOpen(false); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const focused = !!menuRef.current?.contains(document.activeElement);
      setMenuOpen(false);
      if (focused) { event.preventDefault(); moreButtonRef.current?.focus(); }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [menuOpen]);

  // Eski İşlemler menüsünün tuşları: oklar öğeler arasında (sonda başa döner), Home/End uçlara gider, Tab menüyü kapatır.
  // Pasif öğe odak almaz, atlanır.
  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const entries = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
    const index = entries.indexOf(document.activeElement as HTMLElement);
    const focusAt = (next: number) => { event.preventDefault(); entries[(next + entries.length) % entries.length]?.focus(); };
    if (event.key === "Tab") setMenuOpen(false);
    else if (!entries.length) return;
    else if (event.key === "ArrowDown") focusAt(index + 1);
    else if (event.key === "ArrowUp") focusAt(index < 0 ? entries.length - 1 : index - 1);
    else if (event.key === "Home") focusAt(0);
    else if (event.key === "End") focusAt(entries.length - 1);
  };

  const renderMoreItems = (items: ShellMenuItem[]) => items.map((item, index) => {
    const Icon = groupedWorkspaceMenu ? workspaceMenuIcons[item.id] : undefined;
    return <Fragment key={`more:${item.id}`}>
      {item.danger && (index === 0 || !items[index - 1].danger) && <div role="separator" className="page-shell-menu-separator" />}
      <button type="button" role="menuitem" className={`page-shell-menu-item${item.danger ? " page-shell-menu-item--destructive" : ""}`}
        disabled={item.disabledReason !== undefined} title={item.disabledReason} aria-keyshortcuts={item.shortcut} onClick={() => closeAndRun(item.run)}>
        {Icon && <Icon size={15} aria-hidden="true" />}
        {item.shortcut ? <><span>{item.label}</span><kbd>{formatShortcut(item.shortcut, "tr")}</kbd></> : item.label}
      </button>
    </Fragment>;
  });
  const toolbar = <>{barAnchor}
    <div className="page-shell-bar" ref={barRef} role="toolbar" aria-label="İşlemler">
      <div className="page-shell-bar-left">{renderBody && variant === "list"
        ? <ListToolbarGroups items={shownLeft} group={(action) => listToolbarGroup(action.command)} itemKey={(action) => action.id}
            render={(action, index) => <ActionButton action={index === 0 && action.separatorBefore ? { ...action, separatorBefore: false } : action} />} />
        : shownLeft.map((action) => <ActionButton key={action.id} action={action} />)}</div>
      {search != null && <div className="page-shell-bar-search">{search}</div>}
      <div className="page-shell-bar-right">
        {hasMore && <div className="page-shell-more" ref={moreRef}>
          <MoreButton buttonRef={moreButtonRef} open={menuOpen} claimed={claimed} onToggle={() => setMenuOpen((open) => !open)} />
          {menuOpen && <div className={`page-shell-menu${groupedWorkspaceMenu ? " page-shell-menu--customer" : ""}`} role="menu" ref={menuRef} onKeyDown={onMenuKeyDown}>
            {overflow.map((action, index) => <Fragment key={action.id}>
              {action.destructive && (index === 0 || !overflow[index - 1].destructive) && <div role="separator" className="page-shell-menu-separator" />}
              <button type="button" role="menuitem" className={`page-shell-menu-item page-shell-menu-item--${action.kind}${action.destructive ? " page-shell-menu-item--destructive" : ""}`}
                disabled={action.disabled} title={action.disabled ? action.disabledReason : undefined} aria-label={selectionLabel(action)} aria-keyshortcuts={action.shortcut}
                onClick={() => closeAndRun(() => action.run(moreButtonRef.current ?? undefined))}>
                {action.shortcut ? <><span>{action.label}{selectionBadge(action)}</span><kbd>{formatShortcut(action.shortcut, "tr")}</kbd></> : action.label}
              </button>
            </Fragment>)}
            {overflow.length > 0 && others.length > 0 && <div role="separator" className="page-shell-menu-separator" />}
            {groupedWorkspaceMenu ? <>
              {menuGroups.map((group) => {
                const items = others.filter((item) => group.ids.includes(item.id));
                return items.length > 0 && <div key={group.label} role="group" aria-label={group.label} className="page-shell-customer-menu-group">
                  <div className="page-shell-menu-heading" aria-hidden="true">{group.label}</div>
                  {renderMoreItems(items)}
                </div>;
              })}
              {renderMoreItems(others.filter((item) => !menuGroups.some((group) => group.ids.includes(item.id))))}
            </> : <>
              {others.length > 0 && <div role="presentation" className="page-shell-menu-heading">Diğer</div>}
              {renderMoreItems(others)}
            </>}
          </div>}
        </div>}
        {shownRight.map((action) => <ActionButton key={action.id} action={action} />)}
      </div>
    </div>
  </>;
  return <div className={`page-shell list-v2${variant === "record" ? " is-record" : ""}`}>
    {variant === "record"
      ? <RecordTitle title={title} crumbs={crumbs} summary={summary} toolbar={toolbar} />
      : <ListPageHeader listTitle={listTitle} title={title} count={count} titleAside={titleAside} fallbackCrumbs={crumbs.length ? <PlainCrumbs crumbs={crumbs} /> : undefined} shellSlotBelow>
          {headingActions}{renderBody ? headerContent : toolbar}
        </ListPageHeader>}
    {head}
    <div className="page-shell-body">{renderBody ? renderBody(toolbar) : children}</div>
    {footer != null && <ListFooter>{footer}</ListFooter>}
  </div>;
}
