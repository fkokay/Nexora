import { readPageTemplate } from "../pageTemplates";
import type { ReactNode } from "react";
import type { ActiveCatalog, CatalogDataSource } from "../catalogClient";
import type { ErpOperation } from "../erpOperations";
import { ComponentPanel, LegacySettings, componentDisplayName } from "./ComponentPanel";
import { AppearanceSection } from "./AppearanceSection";
import { boundSourceOf, bindingTrail } from "./boundSource";
import {
  chooseIndicatorSource, countColumnOf, indicatorOf, indicatorPlaces, indicatorSourceUsable, setIndicatorCompare, setIndicatorKind, setIndicatorPlace, setIndicatorSize,
  setIndicatorTotal, setIndicatorValue, withIndicatorTitle, type IndicatorKind, type IndicatorPlace, type IndicatorSize,
} from "./indicatorPanelModel";
import { withOperationParameters, type ModelComponent, type ModelDefinition, type OperationListStatus } from "./listPanelModel";
import { setHideOnMobile } from "./textPanelModel";

export const INDICATOR_MISSING_IN_CATALOG = "Katalogda yok";
export const INDICATOR_DELETED_SOURCE = "Silinmiş kaynak";
export const INDICATOR_DELETED_COLUMN = "Silinmiş alan";
export const INDICATOR_DEV_NOTE = "Yazılımcının hazırladığı değer · birimi ondan gelir";
const KINDS: [IndicatorKind, string][] = [["number", "Sayı"], ["progress", "İlerleme"], ["status", "Durum"]];
const PLACES: [IndicatorPlace, string][] = [["indicators", "Göstergeler"], ["above", "Listenin üstü"], ["below", "Listenin altı"]];
const RECORD_PLACES: Partial<Record<IndicatorPlace, string>> = { above: "Kartın üstü", below: "Kartın altı" };
const SIZES: [IndicatorSize, string][] = [["sm", "Küçük"], ["lg", "Büyük"]];
const NO_INDICATORS_KIND: Record<string, string> = { progress: "İlerleme", badge: "Durum" };
/** İlerleme ve durumun neden göstergeler sırasında olmadığı; Kayıt kartında yerleri kartın üstü ve altıdır. */
const noIndicatorsNote = (type: string, record: boolean) => NO_INDICATORS_KIND[type]
  ? `${NO_INDICATORS_KIND[type]} göstergeler sırasına konamaz; ${record ? "kartın" : "listenin"} üstünde ya da altında durur.` : null;
const COMMON = ["title", "slot", "visibleWhen", "hideOnMobile"];
/** Panelin yazdığı özellikler (türe göre) ve ortak olanlar; ötekiler "Eski ayarlar" altında salt okunur görünür. */
/** `countWhen` yalnız Studio'nun yazdığı "Kayıt sayısı" koşuluysa panelindir; başka bir koşul "Eski ayarlar"da görünür. */
const knownOf = (type: string, counted: boolean) => new Set([...COMMON, ...(type === "metric" ? ["query", "value", "format", "compareValue", "size", ...(counted ? ["countWhen"] : [])]
  : type === "progress" ? ["value", "progressTotal"] : ["text"])]);

export type IndicatorPanelProps = {
  component: ModelComponent; definition: ModelDefinition;
  /** Etkin katalog; `null` etkin sürüm yok demektir. */
  catalog: ActiveCatalog | null; catalogStatus: "loading" | "ready" | "failed";
  operationOf: (name: string | null) => ErpOperation | undefined; operationsStatus?: OperationListStatus;
  disabled?: boolean; onChange: (next: ModelDefinition) => void; onRename: (name: string) => void;
  /** "Ne zaman görünsün?" alanı (`VisibilityField` düğümü). */
  visibility?: ReactNode;
  /** Ad bölümünün altındaki satırı değiştirir (serbest gövdede bölüm seçimi); verilmezse "Yeri" seçimi. */
  place?: ReactNode;
};

export function IndicatorPanel({ component, definition, catalog, catalogStatus, operationOf, operationsStatus, disabled, onChange, onRename, visibility, place: placeOverride }: IndicatorPanelProps) {
  const state = indicatorOf(definition, component.id);
  const sources = (catalog?.dataSources ?? []).map((item) => withOperationParameters(item, operationOf(item.erpOperation), false, operationsStatus));
  const source = sources.find((item) => item.code === state.source);
  const id = component.id;
  // Başlık seçimi izler (taslak 03 ve 09): değer ya da kaynak değişince elle verilmemiş başlık yeni seçimin etiketini alır.
  const change = (next: ModelDefinition) => { if (!disabled && next !== definition) onChange(withIndicatorTitle(definition, next, id, sources)); };
  const typeOf = (column: string) => source?.columns.find((item) => item.code === column)?.type;

  const switchKind = (kind: IndicatorKind) => {
    let next = setIndicatorKind(definition, id, kind);
    // Kaynak ve kolon yeni türde de geçerli kalsın: sayım yolu kolonsuzdur, kolon yolunda biçim kolon türünden yeniden gelir.
    if (source && state.column === "count" && kind !== "number") next = chooseIndicatorSource(next, id, source);
    else if (source && kind === "number" && state.column && state.column !== "count") next = setIndicatorValue(next, id, state.column, typeOf(state.column));
    change(next);
  };
  const countColumn = source ? countColumnOf(source) : null;
  const choose = (value: string) => change(value === "count" ? setIndicatorValue(definition, id, "count", undefined, countColumn) : setIndicatorValue(definition, id, value, typeOf(value)));
  const firstOther = source?.columns.find((item) => item.code !== state.column)?.code ?? source?.columns[0]?.code;

  const columnOptions = (current: string | null, withCount: boolean) => <>
    {withCount && (countColumn || current === "count") && <option value="count">Kayıt sayısı</option>}
    {source?.columns.map((column) => <option key={column.code} value={column.code}>{column.label}</option>)}
    {current && current !== "count" && source && !source.columns.some((column) => column.code === current) && <option value={current}>{`${INDICATOR_DELETED_COLUMN} · ${INDICATOR_MISSING_IN_CATALOG}`}</option>}
  </>;

  // Bileşen sayfa sorgusuna bağlıysa (katalog öğesi değil) bağ insan diliyle gösterilir: "Stok bakiyeleri › meta › Stok değeri".
  const countedSource = component.type === "metric" ? boundSourceOf(definition, component.props.query, operationOf, catalog) : null;
  const trail = bindingTrail(definition, component.props[component.type === "badge" ? "text" : "value"], operationOf, catalog, typeof component.props.title === "string" ? component.props.title : undefined)
    ?? (countedSource ? [countedSource.name, "Kayıt sayısı"] : null);
  const bound = !state.source && trail ? <div className="cpanel-bound" data-part="bound-source"><b>Veri kaynağı</b><span>{trail.join(" › ")}</span></div> : null;
  const what = <>
    <div className="cpanel-seg" role="group" aria-label="Tür">{KINDS.map(([value, label]) =>
      <button type="button" key={value} className={state.kind === value ? "on" : ""} aria-pressed={state.kind === value} disabled={disabled}
        onClick={() => switchKind(value)}>{label}</button>)}</div>
    <div className="cpanel-q">Ne gösterilsin?</div>
    {bound}
    {catalogStatus === "loading" ? <p className="cpanel-note">Katalog yükleniyor…</p>
      : catalogStatus === "failed" ? <p className="cpanel-warn">Katalog okunamadı.</p>
        : !catalog && !state.source ? (bound ? null : <p className="cpanel-note">Etkin katalog sürümü yok; gösterge için yazılımcıdan bir veri kaynağı isteyin.</p>)
          : <ul className="cpanel-sources" aria-label="Veri kaynakları">{sources.map((item: CatalogDataSource) => {
            const usable = indicatorSourceUsable(item);
            const on = item.code === state.source;
            return <li key={item.code} className={`${on ? "on" : ""}${usable.usable ? "" : " is-dim"}`}>
              <label><input type="radio" name={`gosterge-kaynak-${id}`} checked={on} disabled={disabled || !usable.usable}
                onChange={() => change(chooseIndicatorSource(definition, id, item))}/>{item.label}</label>
              {!usable.usable && <small>{usable.reason}</small>}
            </li>;
          })}{state.source && !source && <li className="on is-missing"><label><input type="radio" checked readOnly disabled/>{INDICATOR_DELETED_SOURCE}</label><small>{INDICATOR_MISSING_IN_CATALOG}</small></li>}</ul>}
  </>;

  const hasSource = state.source !== null;
  const basics = <>
    {hasSource && <>
      <label className="cpanel-q">Değer
        <select value={state.column ?? ""} disabled={disabled || !source} onChange={(event) => choose(event.target.value)}>
          {state.column === null && <option value="" disabled>Seçin</option>}
          {columnOptions(state.column, state.kind === "number")}
        </select></label>
      <div className="cpanel-dev">{INDICATOR_DEV_NOTE}</div>
    </>}
    {hasSource && state.kind === "number" && <>
      <label className="cpanel-row">Önceki değerle karşılaştır<input type="checkbox" role="switch" checked={state.compareColumn !== null}
        disabled={disabled || !source || state.column === "count" || state.column === null}
        onChange={(event) => change(setIndicatorCompare(definition, id, event.target.checked ? firstOther ?? null : null))}/></label>
      {state.compareColumn !== null && <label className="cpanel-q">Neyle karşılaştırılsın?
        <select value={state.compareColumn} disabled={disabled || !source} onChange={(event) => change(setIndicatorCompare(definition, id, event.target.value))}>
          {columnOptions(state.compareColumn, false)}
        </select></label>}
    </>}
    {hasSource && state.kind === "progress" && <label className="cpanel-q">Hedef (isteğe bağlı)
      <select value={state.totalColumn ?? ""} disabled={disabled || !source} onChange={(event) => change(setIndicatorTotal(definition, id, event.target.value || null))}>
        <option value="">Yok</option>{columnOptions(state.totalColumn, false)}
      </select></label>}
  </>;
  // "Yeri" Ad bölümünün altında (Metin, Bilgi kutusu ve Görsel ile aynı); seçenekler `indicatorPlaces`'ten gelir.
  const record = readPageTemplate(definition.template)?.name === "record";
  const place = placeOverride ?? <div className="cpanel-row cpanel-template-place">Yeri
    <div className="cpanel-seg" role="group" aria-label="Yeri">{PLACES.filter(([value]) => indicatorPlaces(definition, component).includes(value)).map(([value, listLabel]) =>
      <button type="button" key={value} className={component.props.slot === value ? "on" : ""} aria-pressed={component.props.slot === value} disabled={disabled}
        onClick={() => change(setIndicatorPlace(definition, id, value))}>{(record && RECORD_PLACES[value]) || listLabel}</button>)}</div>
    {noIndicatorsNote(component.type, record) && <p className="cpanel-note">{noIndicatorsNote(component.type, record)}</p>}
  </div>;

  const extra = state.kind === "number"
    ? <div className="cpanel-row">Boyut<div className="cpanel-seg" role="group" aria-label="Boyut">{SIZES.map(([value, label]) =>
      <button type="button" key={value} className={state.size === value ? "on" : ""} aria-pressed={state.size === value} disabled={disabled}
        onClick={() => change(setIndicatorSize(definition, id, value))}>{label}</button>)}</div></div>
    : undefined;
  const appearance = <AppearanceSection extra={extra} visibility={visibility} disabled={disabled} hideOnMobile={component.props.hideOnMobile === true}
    onHideOnMobile={(hide) => change(setHideOnMobile(definition, id, hide))}/>;
  return <ComponentPanel name={component.name ?? ""} displayName={componentDisplayName(component.type, component.props)} namePlaceholder="Gösterge" nameReadOnly onRename={onRename} place={place} whatTitle="Tür" what={what} basicsTitle={null} basics={basics}
    actions={<p className="cpanel-note">Bu bileşenin eylemi yok.</p>} appearance={appearance}>
    <LegacySettings props={component.props} known={knownOf(component.type, state.column === "count")}/>
  </ComponentPanel>;
}
