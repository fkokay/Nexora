import { createContext, useContext, useRef, type ReactNode } from "react";
import { CanvasAnchorContext } from "../designer-canvas/anchorContext";
import { PageShell, type ShellAction, type ShellCommandsProps } from "./PageShell";
import { sectionColumns, useBoxWidth } from "./RecordTemplate";
import { freeFullRow, type FreeLayout } from "./freeTemplateModel";
import type { Component } from "./listTemplateModel";
import "./free-template.css";

/** Serbest gövdenin dar kip eşiği: kutu ≤ 480 px'te `hideOnMobile` bölüm ve üyeler çizilmez. */
export const FREE_NARROW = 480;
export const FREE_EMPTY_PLACEHOLDER = "Bu bölüme bileşen ekleyin.";

/** Kalıbın gövdesi dar kipte mi (bölümün `hideOnMobile`'ı bununla uygulanır). */
const FreeNarrowContext = createContext(false);
const FreePageTitleContext = createContext("");

/**
 * Serbest gövdenin bölümü: başlığı varsa `h3`, üyeleri kolonlu ızgarada. Bölüm kutusu `container-type: inline-size` taşır ve
 * kendi genişliğini ölçer (`data-cols`; Kayıt kartının `sectionColumns` eşikleri). Her üye bir hücrededir (bileşenin kendi
 * `grid-column`'u ızgaraya karışmaz); Liste, Görsel ve maddeli kutular tam satırdır. Üyesiz bölüm tuvalde yer tutucuyla
 * görünür, canlıda hiç çizilmez. Dar kipte `hideOnMobile` üye (bölüm kutusu ≤ 480 px) ve bölüm (kalıp gövdesi ≤ 480 px)
 * çizilmez; gizli bölümün kutusu yerinde kalır ki ölçüm ve tuval işareti kopmasın.
 */
export function FreeSection<C extends Component>({ block, title, members, render, flushTableId, tabOwnsTitle, summaryMetricIds }: {
  block: C; title: string; members: C[]; render: (member: C) => ReactNode;
  /** The selected table owns its frame even in a section with separate indicators and details. */
  flushTableId?: string;
  /** The visible tab already names the panel; keep the table's accessible name unchanged. */
  tabOwnsTitle?: boolean;
  /** An optional ordered run of leading metrics, shown in a single scrollable strip. */
  summaryMetricIds?: readonly string[];
}) {
  const canvas = useContext(CanvasAnchorContext);
  const pageNarrow = useContext(FreeNarrowContext);
  const pageTitle = useContext(FreePageTitleContext);
  const ref = useRef<HTMLElement>(null);
  const width = useBoxWidth(ref);
  if (members.length === 0 && !canvas) return null;
  const chosen = block.props?.columns === 1 || block.props?.columns === 3 ? block.props.columns : 2;
  const shown = width === null ? chosen : sectionColumns(chosen, width);
  const hidden = pageNarrow && block.props?.hideOnMobile === true;
  const narrow = width !== null && width <= FREE_NARROW;
  // The shell already names the page. A results-only section should not add a second frame or duplicate the
  // exact same heading. Keep named side-by-side widgets, and keep every original label/anchor in Studio.
  const cleanTitle = title.trim();
  const simpleTable = !canvas && members.filter((member) => member.type === "dataTable").length === 1
    && members.every((member) => ["dataTable", "text", "alert"].includes(member.type));
  const flushTable = !canvas ? members.find((member) => member.id === flushTableId && member.type === "dataTable") : undefined;
  const pageOwnsTitle = simpleTable && !!cleanTitle && cleanTitle === pageTitle;
  const repeatsTableHeading = (member: C) => {
    if ((!simpleTable && member !== flushTable) || member.type !== "dataTable" || !cleanTitle) return false;
    const tableTitle = typeof member.props?.title === "string" ? member.props.title.trim() : "";
    return tableTitle === cleanTitle || (!tableTitle && pageOwnsTitle);
  };
  const shownMembers = hidden ? [] : members.filter((member) => !(narrow && member.props?.hideOnMobile === true));
  const summary = !canvas && summaryMetricIds?.every((id, index) => shownMembers[index]?.id === id && shownMembers[index].type === "metric")
    ? shownMembers.slice(0, summaryMetricIds.length) : [];
  const summaryCells = summary.flatMap((member) => {
    const node = render(member);
    return node === null || node === undefined ? [] : [<div key={member.id} className="free-cell">{node}</div>];
  });
  const cells = shownMembers.slice(summary.length).flatMap((member) => {
      const node = render(member);
      return node === null || node === undefined ? [] : [<div key={member.id} className={`free-cell${freeFullRow(member) ? " is-full" : ""}${repeatsTableHeading(member) ? " free-cell--shared-table-heading" : ""}${member === flushTable ? " free-cell--flush-table" : ""}`}>{node}</div>];
    });
  return <section ref={ref} className={`free-section${simpleTable ? " free-section--table" : ""}${flushTable ? " free-section--flush-table" : ""}`} data-cols={shown} hidden={hidden || undefined} aria-label={tabOwnsTitle && !canvas ? undefined : title || undefined}>
    {!hidden && <>
      {title && !pageOwnsTitle && (!tabOwnsTitle || canvas) && <h3>{title}</h3>}
      <div className={`free-section-grid is-cols-${chosen}`}>
        {summaryCells.length > 0 && <div className="free-section-summary" role="region" aria-label="Özet kartları" tabIndex={0}>{summaryCells}</div>}
        {cells}
        {members.length === 0 && <p className="free-section-placeholder">{FREE_EMPTY_PLACEHOLDER}</p>}
      </div>
    </>}
  </section>;
}

/**
 * Serbest gövde kalıbı: ortak kabuk içinde başlık → işlem çubuğu → sekme çubuğu (varsa) → bölümler. Bileşenleri çizen
 * `render` sayfanın kendi çizicisidir (tuval işaretleri onunla gelir). Sekmeli sayfada sekme bileşeni çizilir: bölümleri
 * kendi panellerinde taşır, sekme seçimi `tabParam` ve tuvalin `showTab`'ıyla çalışır. Basamak her zaman 3.
 */
export function FreeTemplate<C extends Component>({ layout, render, title, crumbs, actions, notices, count, commands, reportBody, listTitle }: {
  layout: FreeLayout<C>; render: (component: C) => ReactNode; title: string; crumbs: string[];
  actions: ShellAction[]; notices?: ReactNode; reportBody?: ReactNode;
  /** Başlıktaki kayıt sayısı (komut çubuğunun `titleCount`'u); yoksa gösterilmez. */
  count?: number | null;
  /** Sayfanın komut çubuğu varken kabuğun "⋯" menüsü (bkz. `ShellCommandsProps`). */
  commands?: ShellCommandsProps; listTitle?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useBoxWidth(ref);
  const narrow = width !== null && width <= FREE_NARROW;
  return <div className="free-template" data-level={3}>
    <PageShell listTitle={listTitle} title={title} crumbs={crumbs} count={count} actions={actions} {...commands}>
      {notices}
      <div ref={ref} className="free-template-body">
        <FreeNarrowContext.Provider value={narrow}>
          <FreePageTitleContext.Provider value={title.trim()}>
            {reportBody ?? (layout.tabsComponent ? render(layout.tabsComponent) : layout.blocks.map((entry) => render(entry.block)))}
          </FreePageTitleContext.Provider>
        </FreeNarrowContext.Provider>
      </div>
      {reportBody == null && layout.dialogs.map(render)}
    </PageShell>
  </div>;
}
