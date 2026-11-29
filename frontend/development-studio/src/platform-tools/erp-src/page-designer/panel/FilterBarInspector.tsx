import { useState, type ReactNode } from "react";
import { fieldLabel } from "../bindingPhrases";
import {
  FILTER_PLACE_LABELS, MAX_FILTERS, filterableParams, isSearchableColumn, parseFilterEntries, setFilter, toggleSearchColumn,
  type FilterKind, type FilterSpec, type QueryParam,
} from "../filterBarSettings";
import type { ActiveCatalog } from "../catalogClient";
import type { ErpOperation } from "../erpOperations";
import { isPagedTable, pagingParams } from "../paging";
import { boundSourceOf } from "./boundSource";
import { AppearanceSection } from "./AppearanceSection";
import { InspectorAdvanced, InspectorShell } from "./InspectorShell";
import type { ModelComponent, ModelDefinition } from "./listPanelModel";

/** Süzgeç alanında satırın türü insan diliyle (Seçici, Anahtar…). */
export const FILTER_KIND_NAMES: Record<FilterKind, string> = { auto: "Otomatik", text: "Metin", range: "Aralık", date: "Tarih aralığı", select: "Seçici", toggle: "Anahtar" };

// Boş durumlar ne yapılacağını söyler (D1).
export const FILTER_NO_FIELDS = "Henüz süzgeç alanı yok. “+ Alan ekle” ile listenin veri kaynağından bir alan seçin.";
export const FILTER_NO_LIST = "Süzgeç alanı bir listeye bağlı değil; önce sayfaya bir liste ekleyin, alanlar onun veri kaynağından gelir.";
export const FILTER_NO_MORE_PARAMS = "Veri kaynağında süzgece verilecek başka alan yok. Yeni bir süzgeç için yazılımcıdan kaynağa parametre eklemesini isteyin.";
export const FILTER_SERVER_SEARCH = "Arama veri kaynağında yapılır; hangi sütunlarda aranacağını kaynak belirler.";

/** Parametre türünden süzgeç türü: doğru/yanlış → Anahtar; ötekiler sunucuya tek değer gönderen Otomatik. */
export const filterKindForParam = (type: string): FilterKind => (type === "bool" || type === "boolean" ? "toggle" : "auto");

/** Satırın varsayılanı: ERP seçicide boş seçeneği "Tümü" çizer; anahtar kapalı başlar. */
export function filterDefaultText(spec: FilterSpec): string | null {
  if (spec.kind === "toggle") return "Varsayılan: kapalı";
  if (spec.kind === "select" || (spec.kind === "auto" && spec.options)) return spec.defaultFirst ? "Varsayılan: ilk seçenek" : "Varsayılan: Tümü";
  return null;
}

/** Süzgece eklenebilecek alanlar: listenin sorgusunun süzülebilir parametreleri; kullanılanlar ve arama parametresi hariç. */
export function addableFilterParams(definition: ModelDefinition, component: ModelComponent, operationOf: (name: string | null) => ErpOperation | undefined): QueryParam[] | null {
  const props = component.props;
  const table = definition.components.find((item) => item.type === "dataTable" && (item.name === props.table || item.id === props.table));
  const ref = table?.props.query;
  const query = typeof ref === "string" ? definition.queries.find((item) => item.id === ref || item.name === ref) : undefined;
  if (!table || !query) return null;
  const operation = typeof query.operation === "string" && query.operation ? operationOf(query.operation) : undefined;
  const paging = isPagedTable(table) ? Object.values(pagingParams(table.props)) : [];
  const params = filterableParams(query, operation ? operation.parameters : null, paging);
  const specs = parseFilterEntries(props.filters);
  const searchParam = props.search === true && typeof props.searchParam === "string" ? props.searchParam : null;
  return params.filter((param) => param.name !== searchParam && !specs.some((spec) => spec.param === param.name || spec.key === param.name));
}

/** Süzgeç alanı paneli (taslak 19): alan satırları (etiket · tür · varsayılan), + Alan ekle, arama kutusu ve aranan sütun çipleri; teknik adlar Gelişmiş'te. */
export function FilterBarInspector({ component, definition, catalog, operationOf, disabled, onChange, visibility }: {
  component: ModelComponent; definition: ModelDefinition; catalog: ActiveCatalog | null;
  operationOf: (name: string | null) => ErpOperation | undefined; disabled?: boolean; onChange: (next: ModelDefinition) => void; visibility?: ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const props = component.props;
  const specs = parseFilterEntries(props.filters);
  const patch = (values: Record<string, unknown>) => {
    if (disabled) return;
    onChange({ ...definition, components: definition.components.map((item) => {
      if (item.id !== component.id) return item;
      const next = { ...item.props, ...values } as ModelComponent["props"];
      for (const key of Object.keys(values)) if (values[key] === undefined) delete next[key];
      return { ...item, props: next };
    }) });
  };
  const table = definition.components.find((item) => item.type === "dataTable" && (item.name === props.table || item.id === props.table));
  const source = boundSourceOf(definition, table?.props.query, operationOf, catalog);
  const searchColumns = Array.isArray(props.searchColumns) ? props.searchColumns.filter((item): item is string => typeof item === "string") : [];
  const searchOn = props.search === true;
  const serverSearch = searchOn && typeof props.searchParam === "string" && props.searchParam !== "";
  // Parametre adı sütunun koduyla ya da noktalı kodun son bölümüyle eşleşir (ör. @category ↔ stockItem.category).
  const columnLabel = (code: string) => (source?.columns.find((column) => column.code === code) ?? source?.columns.find((column) => column.code.split(".").pop() === code))?.label;
  const nameOf = (spec: { key: string; label?: string }) => spec.label?.trim() || columnLabel(spec.key) || fieldLabel(spec.key);
  const addable = addableFilterParams(definition, component, operationOf);
  const full = specs.length >= MAX_FILTERS;
  const addParam = (param: QueryParam) => {
    const label = columnLabel(param.name) || fieldLabel(param.name);
    patch({ filters: setFilter(props.filters, param.name, {}, { key: param.name, kind: filterKindForParam(param.type), place: "row", param: param.name, label }) });
    setPicking(false);
  };

  const what = <>
    <div className="cpanel-q">Alanlar</div>
    {specs.length === 0 ? <p className="cpanel-note">{addable === null ? FILTER_NO_LIST : FILTER_NO_FIELDS}</p>
      : <ul className="cpanel-filter-fields" data-part="filter-fields">{specs.map((spec) => {
        const fallback = filterDefaultText(spec);
        return <li key={spec.key} className="cpanel-row">
          <span><b>{nameOf(spec)}</b><small>{[FILTER_KIND_NAMES[spec.kind], fallback, FILTER_PLACE_LABELS[spec.place]].filter(Boolean).join(" · ")}</small></span>
          <button type="button" className="cpanel-member-remove" aria-label={`${nameOf(spec)} kaldır`} disabled={disabled} onClick={() => patch({ filters: setFilter(props.filters, spec.key, null) })}>✕</button>
        </li>;
      })}</ul>}
    <button type="button" className="cpanel-btn" aria-expanded={picking} disabled={disabled || full || addable === null} onClick={() => setPicking(!picking)}>+ Alan ekle</button>
    {full && <p className="cpanel-note">En çok {MAX_FILTERS} süzgeç alanı olur; yenisi için birini kaldırın.</p>}
    {picking && addable && (addable.length === 0 ? <p className="cpanel-note" data-part="filter-add-empty">{FILTER_NO_MORE_PARAMS}</p>
      : <ul className="cpanel-filter-fields" data-part="filter-add" aria-label="Eklenebilecek alanlar">{addable.map((param) => {
        const label = columnLabel(param.name) || fieldLabel(param.name);
        return <li key={param.name} className="cpanel-row"><span><b>{label}</b><small>{FILTER_KIND_NAMES[filterKindForParam(param.type)]}</small></span>
          <button type="button" className="cpanel-btn" aria-label={`${label} ekle`} disabled={disabled} onClick={() => addParam(param)}>Ekle</button></li>;
      })}</ul>)}
  </>;

  const searchable = (source?.columns ?? []).filter((column) => isSearchableColumn(undefined, column.dataType));
  const behavior = <>
    <label className="cpanel-row">Arama kutusu<input type="checkbox" role="switch" checked={searchOn} disabled={disabled}
      onChange={(event) => patch(event.target.checked ? { search: true } : { search: undefined, searchPlaceholder: undefined, searchColumns: undefined, searchParam: undefined })}/></label>
    {searchOn && <>
      <label className="cpanel-q">Yer tutucu<input className="cpanel-txt" maxLength={60} disabled={disabled} value={typeof props.searchPlaceholder === "string" ? props.searchPlaceholder : ""}
        onChange={(event) => patch({ searchPlaceholder: event.target.value || undefined })}/></label>
      <div className="cpanel-q">Aranan sütunlar</div>
      {serverSearch ? <p className="cpanel-note" data-part="server-search">{FILTER_SERVER_SEARCH}</p>
        : searchable.length > 0
          ? <div className="cpanel-chips">{searchable.map((column) => {
            const on = searchColumns.includes(column.code);
            return <button type="button" key={column.code} className={`cpanel-chip${on ? " on" : ""}`} aria-pressed={on} disabled={disabled}
              onClick={() => patch({ searchColumns: toggleSearchColumn(searchColumns, column.code) })}>{column.label}</button>;
          })}</div>
          : <p className="cpanel-note">Aranacak sütunlar bağlı listenin veri kaynağından gelir; liste bir kaynağa bağlanınca burada seçilir.</p>}
    </>}
  </>;

  const appearance = <AppearanceSection visibility={visibility} disabled={disabled} hideOnMobile={props.hideOnMobile === true}
    onHideOnMobile={(hide) => patch({ hideOnMobile: hide ? true : undefined })}/>;

  const technical = specs.map((spec) => spec.param ?? spec.key);
  return <InspectorShell label="Süzgeç alanı" type="Süzgeç alanı" what={what} behavior={behavior} appearance={appearance}
    advanced={<InspectorAdvanced>
      <div>Teknik adlar: {technical.length > 0 ? technical.map((name, at) => <code key={name}>{at > 0 ? " · " : ""}{name}</code>) : "—"}</div>
      {typeof props.searchParam === "string" && <div>Arama parametresi: <code>{props.searchParam}</code></div>}
      {typeof props.table === "string" && <div>Bağlı liste: <code>{props.table}</code></div>}
    </InspectorAdvanced>}/>;
}
