import { useId, useRef, useState, type ReactNode } from "react";
import { Ban, CheckCircle2, Eye, History, PlusCircle } from "lucide-react";
import "./list-workspace.css";
import "../foreign-trade/foreign-trade-case-workspace.css";
import "../list-page/report-grid-summary.css";
import { PageShell, type ShellAction, type ShellCommandsProps } from "./PageShell";
import { ListGridExcelContext, ListModeContext, ListWorkspaceRefreshContext, ShellSearchContext, useListMode } from "./listResponsive";
import { useFillHeight } from "./useFillHeight";
import { WorkspaceFilterGlyph } from "../list-page/WorkspaceFilterGlyph";
import { filterCountDescription } from "../list-page/FilterCountBadge";
import { FilterResetButton } from "../list-page/FilterResetButton";
import { initialOptionalListFiltersOpen, useCompactListViewport, workspaceLeadingLaneStyle } from "../list-page/listWorkspaceGeometry";
import { useListWorkspaceHeight } from "./useListWorkspaceHeight";
import { InlineListMetricContext } from "../custom-page/MetricCard";
import { deliveryFilterChips, drawsSomething, hasSinglePurchaseReturnIndicator, isHiddenInput, templateLevel, type Component, type ListLayout } from "./listTemplateModel";

const stockMenuCommands = new Set(["hareketGirDugmesi", "hareketlerDugmesi", "devreDisiBirak", "etkinlestir", "delete"]);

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
export function ListTemplate<C extends Component>({ layout, render, title, count, actions, detailOpen, notices, commands, screenKey, headerSearch, titleControls, workspaceKind, filtersRequired = false, hasFilterFields, isFilterControlVisible, filterReset, reportTotals, recordFacts, fullWidthToolbar = false, compactToolbarFirst = false, dockGridExcel = false, treeView = false }: {
  layout: ListLayout<C>; render: (component: C, isDetail?: boolean) => ReactNode; title: string; count: number | null;
  actions: ShellAction[]; detailOpen: boolean; notices?: ReactNode;
  /** Sayfanın komut çubuğu varken kabuğun "⋯" menüsü (bkz. `ShellCommandsProps`). */
  commands?: ShellCommandsProps;
  screenKey?: string;
  headerSearch?: ReactNode;
  titleControls?: ReactNode;
  workspaceKind?: "customers" | "inventory-stock" | "standard-list";
  filtersRequired?: boolean;
  hasFilterFields: boolean;
  isFilterControlVisible?: (component: C) => boolean;
  filterReset?: (inputIds: string[], metricTargets: string[]) => { enabled: boolean; count?: number; run: () => void } | undefined;
  reportTotals?: ReactNode;
  recordFacts?: ReactNode;
  /** A filter control at the leading edge does not move when its sidebar is opened. */
  fullWidthToolbar?: boolean;
  compactToolbarFirst?: boolean;
  /** Keep the shared table (including on narrow screens) and place its Excel beside Filter. */
  dockGridExcel?: boolean | "end";
  /** Render an independent tree surface rather than the list/grid frame. */
  treeView?: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const filterId = useId();
  const responsiveMode = useListMode(listRef, !treeView);
  const mode = dockGridExcel ? "full" : responsiveMode;
  const [excelHost, setExcelHost] = useState<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const stacked = useListMode(mainRef, !treeView) !== "full";
  const draw = (component: C) => render(component);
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
  const filterControlVisible = (component: C) => isFilterControlVisible?.(component) ?? true;
  const filters = layout.filters && filterControlVisible(layout.filters) && visible([layout.filters]).length > 0 ? layout.filters : null;
  const aboveControlsWithFilters = aboveControls.length > 0 && !!filters;
  const detail = layout.detail && visible([layout.detail]).length > 0 ? layout.detail : null;
  const useStandardWorkspace = workspaceKind !== undefined;
  const workspace = useStandardWorkspace || (headerSearch != null && !!filters && !aboveControlsWithFilters);
  const hasSidebarFields = !!filters && hasFilterFields;
  const hasInlineFilters = aboveControls.some((component) => filterControlVisible(component) &&
    (component.type === "input" || inputIds(component).some((id) => {
      const input = inputById.get(id);
      return !!input && !isHiddenInput(input) && filterControlVisible(input);
    })));
  const visibleMetrics = indicators.filter(filterControlVisible);
  const tradeCases = workspaceKind === "standard-list" && screenKey === "foreign-trade";
  const explicitReport = screenKey === "customer-ledger" || screenKey === "finance-trial-balance";
  const metricFilters = workspaceKind === "standard-list" && !explicitReport && screenKey !== "sales-deliveries"
    ? visibleMetrics.filter((item) => typeof item.props?.filterInput === "string" && typeof item.props.filterValue === "string" && item.props.filterValue !== "") : [];
  // Keep report- and workflow-relevant information without reinstating summary cards.
  // The reference screens already have their intended lean presentation.
  const metricTotals = workspaceKind === "standard-list" && !explicitReport && !reportTotals
    && !tradeCases && screenKey !== "inventory-stock-movements" && screenKey !== "crm-opportunities" && screenKey !== "sales-deliveries"
    ? visibleMetrics.filter((item) => !metricFilters.includes(item)) : [];
  const hasSidebarFilters = hasSidebarFields || (useStandardWorkspace && hasInlineFilters) || metricFilters.length > 0;
  const sidebarInputIds = useStandardWorkspace ? aboveControls.flatMap((control) =>
    filterControlVisible(control) ? (control.type === "input" ? [control.id] : inputIds(control)) : [])
    .filter((id) => {
      const input = inputById.get(id);
      return !!input && !isHiddenInput(input) && filterControlVisible(input);
    }) : [];
  const reset = hasSidebarFilters ? filterReset?.(sidebarInputIds, metricFilters.map((item) => String(item.props?.filterInput))) : undefined;
  const [filtersOpen, setFiltersOpen] = useState(() => filtersRequired || sidebarInputIds.some((id) => inputById.get(id)?.props?.required === true)
    || initialOptionalListFiltersOpen());
  const showDetail = !workspace && !!detail && detailOpen;
  const drawAboveControl = (item: C) => <div key={item.id} data-component={item.id} className={`list-template-above-control${item.type === "formCard" ? " is-form-card" : ""}`}>{draw(item)}</div>;
  const footerRefresh = workspace && !treeView ? actions.find((action) => action.command === "refresh") : undefined;
  useFillHeight(listRef, !workspace && mode !== "cards" && !stacked);
  useListWorkspaceHeight(workspaceRef, workspace && !treeView);
  const drawMain = () => <div ref={mainRef} className={`list-template-main${showDetail && detail ? " has-detail" : ""}${stacked ? " is-stacked" : ""}`}>
        <div ref={listRef} data-list-mode={mode} className={`list-template-list${!showDetail || !detail ? " is-full-width" : ""}${striped ? " is-striped" : ""}`}><ShellSearchContext.Provider value={layout.filters?.props?.search === true}><ListModeContext.Provider value={mode}><ListWorkspaceRefreshContext.Provider value={footerRefresh}><ListGridExcelContext.Provider value={dockGridExcel ? excelHost : null}>{render(layout.list)}</ListGridExcelContext.Provider></ListWorkspaceRefreshContext.Provider></ListModeContext.Provider></ShellSearchContext.Provider></div>
        {showDetail && detail && <div className="list-template-detail">{render(detail, true)}</div>}
      </div>;
  const drawToolbar = (toolbar?: ReactNode) => <div className={treeView ? "nx-category-tree-tools" : "list-workspace-commands"}>
    {hasSidebarFilters && <span className="list-workspace-filter-lane" role="group" aria-label="Filtre"><button className="list-workspace-filter-toggle" type="button" aria-label="Filtre paneli"
      title="Filtre paneli" aria-expanded={filtersOpen} aria-controls={filterId} aria-description={filterCountDescription(reset?.count)} onClick={() => setFiltersOpen((open) => !open)}>
      <WorkspaceFilterGlyph count={reset?.count} />
    </button></span>}
    {dockGridExcel === true && <div className="list-workspace-grid-excel" ref={setExcelHost} />}
    {toolbar}
    {dockGridExcel === "end" && <div className="list-workspace-grid-excel" ref={setExcelHost} />}
  </div>;
  const compactViewport = useCompactListViewport();
  const spanToolbar = (fullWidthToolbar || compactToolbarFirst && compactViewport) && hasSidebarFilters;
  const drawSidebar = () => hasSidebarFilters ? <aside className={treeView ? "list-workspace-filters nx-category-tree-filters" : "list-workspace-filters"} id={filterId} aria-label="Filtre paneli" hidden={!filtersOpen}>
    <div className="list-workspace-filter-header">
      <h2>{tradeCases ? "Filtreler" : "Filtre"}</h2>
      {reset && <FilterResetButton {...reset} />}
    </div>
    {useStandardWorkspace && hasInlineFilters && <div className="list-workspace-extra-filters">
      {aboveControls.map(drawAboveControl)}
    </div>}
    {hasSidebarFields && filters && <div className="list-template-filters">{draw(filters)}</div>}
    {metricFilters.length > 0 && <div className="list-workspace-metric-filters" role="group" aria-label="Hızlı filtreler">
      <InlineListMetricContext.Provider value>{metricFilters.map(draw)}</InlineListMetricContext.Provider>
    </div>}
  </aside> : null;
  const drawBody = (toolbar?: ReactNode) => <>
      {notices}
      {drawsSomething(remainingAbove) ? <div className="list-template-above">{remainingAbove.map(draw)}</div> : remainingAbove.map(draw)}
      {claimed.map(draw)}
      {!workspace && indicators.length > 0 && <div className={`list-template-indicators${compactIndicator ? " is-compact" : ""}`}>{indicators.map(draw)}</div>}
      {!useStandardWorkspace && aboveControls.length > 0 && <div className={`list-template-control-row${bandChips ? " list-template-filter-band list-v2 nx-filter-panel" : ""}`}
        role={bandChips ? "group" : undefined} aria-label={bandChips ? "İrsaliye süzgeçleri" : undefined}>
        {bandChips && filters && <div className="list-template-filters">{draw(filters)}</div>}
        {aboveControls.map(drawAboveControl)}
        {!bandChips && filters && <div className="list-template-filters">{draw(filters)}</div>}
        {bandChips && <div className="list-template-band-chips">{draw(bandChips)}</div>}
      </div>}
      {afterControlAlerts.length > 0 && <div className="list-template-above list-template-after-controls">{afterControlAlerts.map(draw)}</div>}
      {filters && !workspace && !aboveControlsWithFilters && <div className="list-template-filters">{draw(filters)}</div>}
      {treeView ? <div className="nx-category-tree-workspace">
        {drawToolbar(toolbar)}
        <div className="nx-category-tree-body">
          {drawSidebar()}
          {render(layout.list)}
        </div>
      </div> : workspace ? <div className="list-workspace" ref={workspaceRef} style={workspaceLeadingLaneStyle} data-filters-open={hasSidebarFilters && filtersOpen} data-full-width-toolbar={spanToolbar || undefined}>
        {spanToolbar && drawToolbar(toolbar)}
        {drawSidebar()}
        <div className="list-workspace-results">
          {!spanToolbar && drawToolbar(toolbar)}
          {drawMain()}
          {reportTotals ?? (metricTotals.length > 0 && <div className="list-workspace-metric-totals" role="group" aria-label="Liste özeti">
            <InlineListMetricContext.Provider value>{metricTotals.map(draw)}</InlineListMetricContext.Provider>
          </div>)}
        </div>
      </div> : drawMain()}
      {drawsSomething(below) ? <div className="list-template-below">{below.map(draw)}</div> : below.map(draw)}
      {recordFacts}
      {layout.dialogs.map(draw)}
  </>;
  const availableActions = actions.filter((action) =>
    action !== footerRefresh && (action.command !== "filter" || (!workspace && (hasSidebarFilters || hasInlineFilters))));
  // The existing command is relocated rather than recreated: it retains bound selection,
  // operation permission, the confirmation prompt and its original keyboard shortcut.
  const stockMenuOnly = workspace && workspaceKind === "inventory-stock" && commands && !commands.moreMenuHidden;
  const stockMenuActions = stockMenuOnly
    ? availableActions.filter(({ command }) => command && stockMenuCommands.has(command))
    : [];
  const shellCommands = commands && stockMenuOnly ? {
    ...commands,
    menu: [
      ...commands.menu.filter(({ id }) => !stockMenuActions.some(({ command }) => command === id)),
      ...stockMenuActions.map((action) => ({
        id: action.command!, label: action.label, run: () => action.run(),
        shortcut: action.shortcut,
        danger: action.kind === "danger" || !!action.destructive,
        disabledReason: action.disabled ? action.disabledReason ?? "Bu ekranda kullanılamaz" : undefined,
      })),
    ],
  } : commands;
  const inlineActions = stockMenuActions.length ? availableActions.filter((action) => action.command === "hareketlerDugmesi" || !stockMenuActions.includes(action)) : availableActions;
  const workspaceActions = workspace ? inlineActions.map((action) => {
    const Icon = action.command === "view" ? Eye :
      action.command === "pasifeAlDugmesi" || action.command === "devreDisiBirak" ? Ban :
      action.command === "etkinlestirDugmesi" || action.command === "etkinlestir" ? CheckCircle2 :
      action.command === "hareketGirDugmesi" ? PlusCircle :
      action.command === "hareketlerDugmesi" ? History : null;
    return Icon ? { ...action, icon: <Icon size={15} className="page-shell-action-icon" aria-hidden="true" /> } : action;
  }) : inlineActions;
  return <div className="list-template" data-level={templateLevel(layout)} data-list-workspace={(workspace && !treeView) || undefined} data-foreign-trade-case-list={tradeCases || undefined}>
    <PageShell listTitle title={title} crumbs={[]} count={workspace ? null : count} titleAside={titleControls || titleBadges.length > 0 ? <>{titleBadges.length > 0 && <span className="list-template-title-badges">{titleBadges.map(draw)}</span>}{titleControls}</> : undefined} actions={workspaceActions} {...shellCommands}
      headerContent={headerSearch} groupedWorkspaceMenu={workspaceKind === "standard-list" ? undefined : workspace ? workspaceKind : undefined} toolbarLayoutKey={treeView ? "tree" : "list"} renderBody={workspace || treeView ? drawBody : undefined}>{!workspace && !treeView && drawBody()}
    </PageShell>
  </div>;
}
