import { useState, type DragEvent, type ReactNode } from "react";
import { Braces, Database, Layers, Plus, Search, Shapes, type LucideIcon } from "lucide-react";
import LayersTree, { type LayerItem } from "./LayersTree";
import { LEFT_PANEL_SECTIONS, matchesTerm, type LeftPanelSection } from "./leftPanelModel";
import "./left-panel.css";

export type PaletteEntry = { type: string; label: string; group: string; icon: LucideIcon; disabled: boolean; title?: string };
export type QueryEntry = { id: string; name: string; kindLabel: string; detail: string; write: boolean; runDebounceMs?: number };

type Props = {
  canEdit: boolean;
  palette: PaletteEntry[];
  paletteGroups: string[];
  onPaletteDragStart: (type: string, event: DragEvent) => void;
  onPaletteDragEnd: () => void;
  onPaletteAdd: (type: string) => void;
  layers: LayerItem[];
  selectedComponentId: string | null;
  onSelectComponent: (id: string) => void;
  dropTarget: { index: number; edge: "before" | "after" } | null;
  onLayerDragStart: (index: number, id: string, event: DragEvent) => void;
  onLayerDragEnd: () => void;
  onLayerDragOver: (index: number, edge: "before" | "after") => void;
  onLayerDrop: (index: number, event: DragEvent) => void;
  onLayerMove: (index: number, delta: number) => void;
  onLayerDelete?: (id: string) => void;
  onLayerVisibility?: (id: string) => void;
  layerDeleteBlocked?: (id: string) => string | undefined;
  /** Katmanlar sürüklenerek sıralanabilir mi (varsayılan evet). */
  layerReorderable?: boolean;
  canLayerMove?: (index: number, id: string, delta: -1 | 1) => boolean;
  componentCount: number;
  layerCount?: number;
  queries: QueryEntry[];
  selectedQueryId: string | null;
  canAddQuery: boolean;
  addQueryTitle?: string;
  onAddQuery: () => void;
  onOpenQuery: (id: string) => void;
  onQueryDebounceChange?: (id: string, value: number | undefined) => void;
  /** Kullanılabilir değişkenler bölümünün içeriği ve sayısı. */
  variables: ReactNode;
  variableCount: number;
};

const titles: Record<LeftPanelSection, string> = { components: "Bileşenler", layers: "Katmanlar", queries: "Veri kaynakları", variables: "Kullanılabilir veriler" };
const icons: Record<LeftPanelSection, LucideIcon> = { components: Shapes, layers: Layers, queries: Database, variables: Braces };

/** Studio sol paneli: kalıp paleti, insan adlı katmanlar, veri kaynakları ve kullanılabilir alanlar. */
export default function LeftPanel(props: Props) {
  const [activeTab, setActiveTab] = useState<LeftPanelSection>("components");
  const [search, setSearch] = useState("");

  const palette = props.palette.filter((item) => matchesTerm(search, item.label, item.group));
  const queries = props.queries.filter((query) => matchesTerm(search, query.name, query.kindLabel));
  const counts: Partial<Record<LeftPanelSection, number>> = { layers: props.layerCount ?? props.componentCount, queries: props.queries.length, variables: props.variableCount };

  const body = (section: LeftPanelSection): ReactNode => {
    if (section === "components") return <>
      <p className="pd-hint">Tuvale sürükleyin ya da tıklayarak seçili bileşenin altına ekleyin.</p>
      {props.paletteGroups.map((group) => {
        const items = palette.filter((item) => item.group === group);
        if (items.length === 0) return null;
        return <div className="pd-palette-group" key={group}><h4>{group}</h4>{items.map((item) => {
          const Icon = item.icon;
          return <button type="button" key={item.type} className="pd-palette-item" draggable={props.canEdit && !item.disabled} disabled={!props.canEdit || item.disabled} title={item.title}
            onDragStart={(event) => props.onPaletteDragStart(item.type, event)} onDragEnd={props.onPaletteDragEnd}
            onClick={() => props.onPaletteAdd(item.type)}><span className="pd-palette-icon"><Icon size={15}/></span><span className="pd-palette-copy"><b>{item.label}</b>{item.disabled && item.title && <small>{item.title}</small>}</span></button>;
        })}</div>;
      })}
      {palette.length === 0 && <p className="pd-empty-note">“{search.trim()}” ile eşleşen bileşen yok.</p>}
    </>;
    if (section === "layers") return <LayersTree items={props.layers} search={search} canEdit={props.canEdit} selectedId={props.selectedComponentId} onSelect={props.onSelectComponent}
      dropTarget={props.dropTarget} onDragStart={props.onLayerDragStart} onDragEnd={props.onLayerDragEnd} onDragOver={props.onLayerDragOver} onDrop={props.onLayerDrop} onMove={props.onLayerMove} rootCount={props.componentCount}
      reorderable={props.layerReorderable} canMove={props.canLayerMove} onDelete={props.onLayerDelete} onVisibility={props.onLayerVisibility} deleteBlocked={props.layerDeleteBlocked}/>;
    if (section === "variables") return props.variables;
    return props.queries.length === 0 ? <p className="pd-empty-note">Bu sayfada henüz sorgu yok. “＋” ile yeni sorgu ekleyin.</p>
      : queries.length === 0 ? <p className="pd-empty-note">“{search.trim()}” ile eşleşen sorgu yok.</p>
      : <ul className="pd-lp-queries">{queries.map((query) => <li key={query.id}>
        <button type="button" className={`pd-query-open${query.id === props.selectedQueryId ? " is-selected" : ""}`} onClick={() => props.onOpenQuery(query.id)} title="Veri kaynağını düzenle">
          <Database size={13}/><span><b>{query.name || "Adsız sorgu"}</b><small>{query.detail}</small></span><em className={query.write ? "is-write" : ""}>{query.write ? "Yazma" : "Okuma"}</em>
        </button><label className="pd-query-debounce">Bekleme süresi (ms)<input aria-label={`${query.name} bekleme süresi (ms)`} type="number" min="0" max="60000" value={query.runDebounceMs ?? ""} placeholder="Varsayılan" disabled={!props.canEdit || !props.onQueryDebounceChange} onChange={(event) => props.onQueryDebounceChange?.(query.id, event.target.value === "" ? undefined : Math.max(0, Math.min(60000, Number(event.target.value) || 0)))}/></label>
      </li>)}</ul>;
  };

  return <aside className="pd-left pd-left-stack" aria-label="Studio sol paneli">
    <header className="pd-left-title"><b>{titles[activeTab]}</b>{activeTab === "queries" && <button type="button" className="pd-lp-add" aria-label="Yeni veri kaynağı" title={props.addQueryTitle ?? "Yeni veri kaynağı"} disabled={!props.canAddQuery} onClick={props.onAddQuery}><Plus size={14}/></button>}</header>
    <nav className="pd-left-tabs" aria-label="Sol panel bölümleri">{LEFT_PANEL_SECTIONS.map((section) => { const Icon = icons[section]; return <button key={section} type="button" role="tab" aria-selected={activeTab === section} className={activeTab === section ? "is-active" : ""} onClick={() => setActiveTab(section)} title={titles[section]}><Icon size={14}/><span>{titles[section]}</span>{counts[section] !== undefined && <em>{counts[section]}</em>}</button>; })}</nav>
    <label className="pd-search pd-lp-search"><Search size={14}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`${titles[activeTab]} içinde ara`} aria-label={`${titles[activeTab]} içinde ara`}/></label>
    <section className="pd-lp-tab-body" role="tabpanel" aria-label={titles[activeTab]}><div className="pd-lp-body">{body(activeTab)}</div></section>
  </aside>;
}
