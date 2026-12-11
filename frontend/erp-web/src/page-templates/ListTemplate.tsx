import { useRef, type ReactNode } from "react";
import { PageShell, type ShellAction, type ShellCommandsProps } from "./PageShell";
import { ListModeContext, ShellSearchContext, useListMode } from "./listResponsive";
import { useFillHeight } from "./useFillHeight";
import { deliveryFilterChips, drawsSomething, hasSinglePurchaseReturnIndicator, isHiddenInput, templateLevel, type Component, type ListLayout } from "./listTemplateModel";

const inputIds = (component: Component) => Array.isArray(component.props?.inputs)
  ? component.props.inputs.filter((id): id is string => typeof id === "string") : [];

/**
 * Liste kalıbı: ortak kabuk içinde `above` → göstergeler → süzgeçler → [liste | detay paneli] → `below`. Bileşenleri
 * çizen `render` sayfanın kendi çizicisidir (tuval işaretleri onunla gelir); burada yalnız yerleşim kurulur.
 * Detay paneli yalnız satır seçilince sağda açılır. Kalıbın kendi genişliği
 * 720 px'in altındaysa (liste kutusu değil, panelle birlikte ölçülen `.list-template-main`) panel listenin altına iner.
 * Detay yeri kart grubu da olabilir (aynı yerde çizilir). Yalnız gizli girişler taşıyan `above` / `below` sarmalayıcı çizmez (girişler yine
 * kapsamda kalsın diye çizicisinden geçer). Pencereler gövdenin sonunda çizilir; kapalı pencere bir şey çizmez.
 */
export function ListTemplate<C extends Component>({ layout, render, title, count, actions, detailOpen, notices, commands, screenKey }: {
  layout: ListLayout<C>; render: (component: C, isDetail?: boolean) => ReactNode; title: string; count: number | null;
  actions: ShellAction[]; detailOpen: boolean; notices?: ReactNode;
  /** Sayfanın komut çubuğu varken kabuğun "⋯" menüsü (bkz. `ShellCommandsProps`). */
  commands?: ShellCommandsProps;
  screenKey?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const mode = useListMode(listRef);
  const mainRef = useRef<HTMLDivElement>(null);
  const stacked = useListMode(mainRef) !== "full";
  const showDetail = !!layout.detail && detailOpen;
  const draw = (component: C) => render(component);
  useFillHeight(listRef, mode !== "cards" && !stacked);
  const striped = layout.list.props?.striped === true;
  // `hideOnMobile`: kart kipinde (dar kutu) bileşen çizilmez.
  const visible = <T extends Component>(items: T[]) => (mode === "cards" ? items.filter((item) => item.props?.hideOnMobile !== true) : items);
  const above = visible(layout.above);
  const inputById = new Map(layout.inputs.map((input) => [input.id, input]));
  // Üst alandaki bir form kartının sahiplendiği girişi kart çizer; kendi sarmalayıcısı açılmaz. Açılsaydı boş ama en az
  // 160 px'lik öğeler satırda kartı sağa iterdi.
  const claimedIds = new Set(above.filter((item) => item.type === "formCard").flatMap(inputIds));
  const claimed = above.filter((item) => item.type === "input" && claimedIds.has(item.id));
  const unclaimed = above.filter((item) => !claimed.includes(item));
  const aboveControls = unclaimed.filter((item) => (item.type === "input" && !isHiddenInput(item) && item.props?.visibleWhen !== false)
    || (item.type === "formCard" && inputIds(item).some((id) => {
      const input = inputById.get(id);
      return !!input && !isHiddenInput(input) && input.props?.visibleWhen !== false;
    })));
  const aboveControlIds = new Set(aboveControls.map((item) => item.id));
  const bandChips = deliveryFilterChips(screenKey, layout);
  const aboveContent = unclaimed.filter((item) => item.type !== "badge" && item !== bandChips && !aboveControlIds.has(item.id));
  const indicators = visible(layout.indicators);
  const compactIndicator = hasSinglePurchaseReturnIndicator(screenKey, layout);
  const below = visible(layout.below);
  const titleBadges = above.filter((item) => item.type === "badge");
  const controlsWithContent = aboveControls.length > 0;
  const afterControlAlerts = controlsWithContent ? aboveContent.filter((item) => item.type === "alert") : [];
  const remainingAbove = controlsWithContent ? aboveContent.filter((item) => item.type !== "alert") : aboveContent;
  const filters = layout.filters && visible([layout.filters]).length > 0 ? layout.filters : null;
  const aboveControlsWithFilters = aboveControls.length > 0 && !!filters;
  const detail = layout.detail && visible([layout.detail]).length > 0 ? layout.detail : null;
  return <div className="list-template" data-level={templateLevel(layout)}>
    <PageShell title={title} crumbs={[]} count={count} titleAside={titleBadges.length > 0 ? <span className="list-template-title-badges">{titleBadges.map(draw)}</span> : undefined} actions={actions} {...commands}>
      {notices}
      {drawsSomething(remainingAbove) ? <div className="list-template-above">{remainingAbove.map(draw)}</div> : remainingAbove.map(draw)}
      {claimed.map(draw)}
      {indicators.length > 0 && <div className={`list-template-indicators${compactIndicator ? " is-compact" : ""}`}>{indicators.map(draw)}</div>}
      {aboveControls.length > 0 && <div className={`list-template-control-row${bandChips ? " list-template-filter-band list-v2 nx-filter-panel" : ""}`}
        role={bandChips ? "group" : undefined} aria-label={bandChips ? "İrsaliye süzgeçleri" : undefined}>
        {bandChips && filters && <div className="list-template-filters">{draw(filters)}</div>}
        {aboveControls.map((item) => <div key={item.id} data-component={item.id} className={`list-template-above-control${item.type === "formCard" ? " is-form-card" : ""}`}>{draw(item)}</div>)}
        {!bandChips && filters && <div className="list-template-filters">{draw(filters)}</div>}
        {bandChips && <div className="list-template-band-chips">{draw(bandChips)}</div>}
      </div>}
      {afterControlAlerts.length > 0 && <div className="list-template-above list-template-after-controls">{afterControlAlerts.map(draw)}</div>}
      {filters && !aboveControlsWithFilters && <div className="list-template-filters">{draw(filters)}</div>}
      <div ref={mainRef} className={`list-template-main${showDetail && detail ? " has-detail" : ""}${stacked ? " is-stacked" : ""}`}>
        <div ref={listRef} data-list-mode={mode} className={`list-template-list${!showDetail || !detail ? " is-full-width" : ""}${striped ? " is-striped" : ""}`}><ShellSearchContext.Provider value={layout.filters?.props?.search === true}><ListModeContext.Provider value={mode}>{render(layout.list)}</ListModeContext.Provider></ShellSearchContext.Provider></div>
        {showDetail && detail && <div className="list-template-detail">{render(detail, true)}</div>}
      </div>
      {drawsSomething(below) ? <div className="list-template-below">{below.map(draw)}</div> : below.map(draw)}
      {layout.dialogs.map(draw)}
    </PageShell>
  </div>;
}
