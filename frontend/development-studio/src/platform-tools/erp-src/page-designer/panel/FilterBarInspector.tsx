import type { ReactNode } from "react";
import { fieldLabel } from "../bindingPhrases";
import { FILTER_PLACE_LABELS, MAX_FILTERS, parseFilterEntries, setFilter, toggleSearchColumn, type FilterKind } from "../filterBarSettings";
import type { ActiveCatalog } from "../catalogClient";
import type { ErpOperation } from "../erpOperations";
import { boundSourceOf } from "./boundSource";
import { AppearanceSection } from "./AppearanceSection";
import { ComponentPanel } from "./ComponentPanel";
import { InspectorAdvanced } from "./InspectorShell";
import type { ModelComponent, ModelDefinition } from "./listPanelModel";

/** Süzgeç alanında satırın türü insan diliyle (Seçici, Anahtar…). */
export const FILTER_KIND_NAMES: Record<FilterKind, string> = { auto: "Otomatik", text: "Metin", range: "Aralık", date: "Tarih aralığı", select: "Seçici", toggle: "Anahtar" };

/** Süzgeç alanı paneli (taslak 19): alan satırları (etiket · tür · varsayılan), + Alan ekle, arama kutusu ve aranan sütun çipleri; teknik adlar Gelişmiş'te. */
export function FilterBarInspector({ component, definition, catalog, operationOf, disabled, onChange, visibility }: {
  component: ModelComponent; definition: ModelDefinition; catalog: ActiveCatalog | null;
  operationOf: (name: string | null) => ErpOperation | undefined; disabled?: boolean; onChange: (next: ModelDefinition) => void; visibility?: ReactNode;
}) {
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
  const nameOf = (spec: { key: string; label?: string }) => spec.label?.trim() || fieldLabel(spec.key);
  const addField = () => {
    let at = specs.length + 1;
    while (specs.some((spec) => spec.key === `alan${at}`)) at++;
    patch({ filters: setFilter(props.filters, `alan${at}`, { label: `Yeni alan ${at - specs.length}`, kind: "text", place: "row" }, { key: `alan${at}`, kind: "text", place: "row" }) });
  };

  const what = <>
    <div className="cpanel-q">Alanlar</div>
    {specs.length === 0 ? <p className="cpanel-note">Henüz süzgeç alanı yok. “+ Alan ekle” ile ekleyin.</p>
      : <ul className="cpanel-filter-fields" data-part="filter-fields">{specs.map((spec) => <li key={spec.key} className="cpanel-row">
        <span><b>{nameOf(spec)}</b><small>{FILTER_KIND_NAMES[spec.kind]}{spec.kind === "select" ? ` · Varsayılan: ${spec.defaultFirst ? "ilk seçenek" : "Tümü"}` : ""} · {FILTER_PLACE_LABELS[spec.place]}</small></span>
        <button type="button" className="cpanel-member-remove" aria-label={`${nameOf(spec)} kaldır`} disabled={disabled} onClick={() => patch({ filters: setFilter(props.filters, spec.key, null) })}>✕</button>
      </li>)}</ul>}
    <button type="button" className="cpanel-btn" disabled={disabled || specs.length >= MAX_FILTERS} onClick={addField}>+ Alan ekle</button>
  </>;

  const behavior = <>
    <label className="cpanel-row">Arama kutusu<input type="checkbox" role="switch" checked={searchOn} disabled={disabled}
      onChange={(event) => patch(event.target.checked ? { search: true } : { search: undefined, searchPlaceholder: undefined, searchColumns: undefined, searchParam: undefined })}/></label>
    {searchOn && <>
      <label className="cpanel-q">Yer tutucu<input className="cpanel-txt" maxLength={60} disabled={disabled} value={typeof props.searchPlaceholder === "string" ? props.searchPlaceholder : ""}
        onChange={(event) => patch({ searchPlaceholder: event.target.value || undefined })}/></label>
      <div className="cpanel-q">Aranan sütunlar</div>
      {source && source.columns.length > 0
        ? <div className="cpanel-chips">{source.columns.map((column) => {
          const on = searchColumns.includes(column.code);
          return <button type="button" key={column.code} className={`cpanel-chip${on ? " on" : ""}`} aria-pressed={on} disabled={disabled}
            onClick={() => patch({ searchColumns: toggleSearchColumn(searchColumns, column.code) })}>{column.label}</button>;
        })}</div>
        : <p className="cpanel-note">Aranacak sütunlar bağlı listenin veri kaynağından gelir.</p>}
    </>}
  </>;

  const appearance = <AppearanceSection visibility={visibility} disabled={disabled} hideOnMobile={props.hideOnMobile === true}
    onHideOnMobile={(hide) => patch({ hideOnMobile: hide ? true : undefined })}/>;

  return <ComponentPanel name="" displayName="Süzgeç alanı" nameReadOnly onRename={() => {}} what={what} basicsTitle={null} basics={behavior} actions={null} appearance={appearance}>
    <InspectorAdvanced>
      <div>Alan adları: {specs.map((spec) => <code key={spec.key}>{spec.key} </code>)}</div>
      {typeof props.searchParam === "string" && <div>Arama parametresi: <code>{props.searchParam}</code></div>}
      {typeof props.table === "string" && <div>Bağlı liste: <code>{props.table}</code></div>}
    </InspectorAdvanced>
  </ComponentPanel>;
}
