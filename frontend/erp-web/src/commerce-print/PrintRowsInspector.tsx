import { moveFreeRowHeaderField } from "./printRowsLayout";
import { PrintBorderEdges } from "./PrintBorderEdges";

import { useId, type CSSProperties, type ReactNode } from "react";
import { AlignLeft, ChevronRight, Grid2X2, ListTree, Plus, Rows3, Table2, TextCursorInput } from "lucide-react";
import "./print-document-inspector.css";
import { extraSalesOrderColumnIds, salesOrderColumnIds, salesOrderColumns, type SalesOrderColumn } from "./salesOrderDesign";
import { freeRowFieldIds, freeRowHeaderField, freeRowHeightBounds, rowAlignments, rowBorders, rowFonts, rowFormats, rowVertical, type CellStyle, type FreeRowBand, type FreeRowField, type FreeRowFieldId, type PrintRowsLayout, type RowPart, type RowStyle } from "./printRowsLayout";

export type RowsSelection =
  | { kind: "section" | "table" | "freeBand" }
  | { kind: "freeField" | "freeHeader"; id: FreeRowFieldId }
  | { kind: "row"; part: RowPart }
  | { kind: "cell"; part: RowPart; column: SalesOrderColumn };

const names: Record<RowPart, string> = { header: "Başlık satırı", body: "Veri satırı" };
const isRequired = (id: SalesOrderColumn) => (salesOrderColumnIds as readonly SalesOrderColumn[]).includes(id);
const textColumns = ["item", "stockCode", "stockName", "unit"];
const monetary = ["price", "total", "discountAmount", "taxAmount"];
export const freeRowFieldLabel = (id: FreeRowFieldId) => id === "description" ? "Açıklama" : salesOrderColumns[id];
export const rowSelectionTitle = (selected: RowsSelection): string => selected.kind === "section" ? "Belge Satırları"
  : selected.kind === "table" ? "Tablo" : selected.kind === "row" ? names[selected.part]
    : selected.kind === "freeBand" ? "Serbest Satır Bölümü" : selected.kind === "freeField" ? "Satır Bölümü › " + freeRowFieldLabel(selected.id)
    : selected.kind === "freeHeader" ? "Sütun başlığı › " + freeRowFieldLabel(selected.id)
    : selected.kind === "cell" ? names[selected.part] + " › " + salesOrderColumns[selected.column] : "";

export function RowsTree({ columns, selected, onSelect, band, onEnable, onAdd, onAddHeader, disabled }: {
  columns: SalesOrderColumn[]; selected: RowsSelection | null; onSelect: (v: RowsSelection) => void;
  band?: FreeRowBand; onEnable: () => void; onAdd: (id: FreeRowFieldId) => void; onAddHeader: (id: FreeRowFieldId) => void; disabled: boolean;
}) {
  const item = (node: RowsSelection, title: string, depth: number) => {
    const Icon = node.kind === "section" || node.kind === "freeBand" ? Rows3 : node.kind === "table" ? Table2 : node.kind === "row" ? AlignLeft : TextCursorInput;
    return <button type="button" className="nx-print-tree-item" style={{ "--nx-print-tree-depth": depth } as CSSProperties}
      aria-pressed={!!selected && rowSelectionTitle(selected) === rowSelectionTitle(node)} onClick={() => onSelect(node)}>
      <Icon size={15} aria-hidden="true" /><span>{title}</span>
    </button>;
  };
  const active = band ? freeRowFieldIds.filter(id => band.fields[id]) : [];
  const headerIds = active.filter(id => band?.headerFields?.[id]);
  const headerChoices = active.filter(id => !band?.headerFields?.[id]);
  const optional = band ? freeRowFieldIds.filter(id => !band.fields[id]) : [];
  const groupLabel = (title: string, count?: number) => <>
    <ChevronRight size={13} aria-hidden="true" /><span>{title}</span>
    {count !== undefined && <small aria-hidden="true">{count}</small>}
  </>;
  return <nav className="nx-print-rows-tree nx-print-document-tree" aria-label="Belge Yapısı">
    <header><ListTree size={17} aria-hidden="true" /><strong>Belge Yapısı</strong>
      <small>{band ? active.length + " alan" : columns.length + " sütun"}</small></header>
    <div className="nx-print-tree-body">
    {band ? <>
      {item({ kind: "freeBand" }, "Serbest Satır Bölümü", 0)}
      <div className="nx-print-tree-branch">{active.map(id => <div key={id}>{item({ kind: "freeField", id }, freeRowFieldLabel(id), 1)}</div>)}</div>
      <details className="nx-print-tree-add" open={selected?.kind === "freeHeader"}>
        <summary>{groupLabel("Sütun başlıkları", headerIds.length)}</summary>
        <div className="nx-print-tree-branch">{headerIds.map(id => <div key={id}>{item({ kind: "freeHeader", id }, freeRowFieldLabel(id) + " başlığı", 1)}</div>)}
          <AddRowCaption choices={headerChoices} disabled={disabled} onAdd={onAddHeader} /></div>
      </details>
      {!!optional.length && <details open className="nx-print-tree-add"><summary>{groupLabel("Satır alanı ekle", optional.length)}</summary>
        <div className="nx-print-tree-branch">{optional.map(id => <button className="nx-print-tree-item" type="button" key={id} disabled={disabled}
          onClick={() => onAdd(id)} aria-label={freeRowFieldLabel(id) + " alanını satır bölümüne ekle"}>
          <Plus size={14} aria-hidden="true" /><span>{freeRowFieldLabel(id)}</span></button>)}</div>
      </details>}
    </> : <>
      <button type="button" className="nx-print-tree-item nx-print-tree-enable" disabled={disabled} onClick={onEnable}><Plus size={15} aria-hidden="true" /><span>Serbest Satır Bölümü</span></button>
    {item({ kind: "section" }, "Belge Satırları", 0)}
    {item({ kind: "table" }, "Tablo", 1)}
    {(["header", "body"] as const).map(part => <details key={part} open={part === "body" || ((selected?.kind === "row" || selected?.kind === "cell") && selected.part === part)}>
      <summary>{groupLabel(names[part], columns.length)}</summary>
      <div className="nx-print-tree-branch">{item({ kind: "row", part }, "Satırın tamamı", 1)}
      {columns.map(column => <div key={column}>{item({ kind: "cell", part, column }, salesOrderColumns[column], 2)}</div>)}</div>
    </details>)}
    </>}
    </div>
  </nav>;
}

function AddRowCaption({ choices, disabled, onAdd }: {
  choices: FreeRowFieldId[]; disabled: boolean; onAdd: (id: FreeRowFieldId) => void;
}) {
  if (!choices.length) return null;
  return <label className="nx-print-title-label">Sütun başlığı ekle
    <select aria-label="Sütun başlığı ekle" value="" disabled={disabled} onChange={event => {
      const id = choices.find(choice => choice === event.currentTarget.value);
      if (id) onAdd(id);
    }}>
      <option value="">Alan seçin</option>
      {choices.map(id => <option value={id} key={id}>{freeRowFieldLabel(id)}</option>)}
    </select>
  </label>;
}

export function RowsInspector({ layout, selected, disabled, change, remove, onEnable, onDisable, onAddHeader }: {
  layout: PrintRowsLayout; selected: RowsSelection; disabled: boolean;
  change: (next: PrintRowsLayout) => void; remove: () => void; onEnable: () => void; onAddHeader: (id: FreeRowFieldId) => void; onDisable?: () => void;
}) {
  const groupName = useId();
  const group = (title: string, content: ReactNode, open = false) => <details className="nx-print-row-property-group" name={groupName} open={open}>
    <summary>{title}</summary><div className="nx-print-row-property-content">{content}</div>
  </details>;
  const number = (label: string, value: number, min: number, max: number, commit: (v: number) => void) => <label>{label}
    <input key={label + value} type="number" min={min} max={max} defaultValue={value}
      onBlur={event => {
        const next = event.currentTarget.valueAsNumber;
        if (Number.isInteger(next) && next >= min && next <= max) { if (next !== value) commit(next); }
        else event.currentTarget.value = String(value);
      }} onKeyDown={event => {
        if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      }} /></label>;
  const select = (label: string, value: string, options: readonly (readonly [string, string])[], commit: (v: string) => void) => <label>{label}
    <select value={value} onChange={event => commit(event.currentTarget.value)}>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>;
  const hex = (label: string, value: string, commit: (v: string) => void) => <label>{label}<span className="nx-print-style-swatch">
    <input type="color" aria-label={label} value={value} onChange={event => commit(event.currentTarget.value)} />
    <span aria-hidden="true">{value}</span>
  </span></label>;
  const colorAndStyle = (style: RowStyle, update: (v: RowStyle) => void, table = false, wrapControl = true) => <>
    {!table && <div className="nx-print-inspector-subgroup">
      <h4><AlignLeft size={14} aria-hidden="true" /> Metin biçimi</h4>
      <div className="nx-print-rows-form">
        {select("Yazı tipi", style.font ?? "", [["", "Varsayılan"], ...rowFonts.map(x => [x, x] as const)], font => update({ ...style, font: (font || undefined) as RowStyle["font"] }))}
        {number("Yazı boyutu (pt)", style.fontPt ?? 10, 6, 32, fontPt => update({ ...style, fontPt }))}
        {hex("Metin rengi", style.color ?? "#0a192f", color => update({ ...style, color }))}
        {hex("Arka plan", style.background ?? "#f8f9fa", background => update({ ...style, background }))}
        {select("Yatay hizalama", style.align ?? "", [["", "Varsayılan"], ...rowAlignments.map((p, i) => [p, ["Sol", "Orta", "Sağ"][i]] as const)], align => update({ ...style, align: (align || undefined) as RowStyle["align"] }))}
        {select("Dikey hizalama", style.vertical ?? "", [["", "Varsayılan"], ...rowVertical.map((p, i) => [p, ["Üst", "Orta", "Alt"][i]] as const)], vertical => update({ ...style, vertical: (vertical || undefined) as RowStyle["vertical"] }))}
        {number("İç boşluk (mm)", style.paddingMm ?? 2, 0, 12, paddingMm => update({ ...style, paddingMm }))}
      </div>
      {wrapControl && <label className="nx-print-rows-check"><input type="checkbox" checked={style.wrap ?? true} onChange={event => update({ ...style, wrap: event.target.checked })} /> Metni kaydır</label>}
    </div>}
    <div className="nx-print-inspector-subgroup">
    <h4><Grid2X2 size={14} aria-hidden="true" />{table ? "Dış kenarlık" : "Kenarlık"}</h4>
    <PrintBorderEdges selections={[style.edges ?? []]} onChange={edit => update({ ...style, edges: edit(style.edges ?? []) })} />
    <div className="nx-print-rows-form">
      {hex("Kenarlık rengi", style.borderColor ?? "#0a192f", borderColor => update({ ...style, borderColor }))}
      {number("Kalınlık (pt)", style.borderPt ?? 1, 1, 6, borderPt => update({ ...style, borderPt }))}
      {select("Çizgi biçimi", style.borderStyle ?? "solid", rowBorders.map((p, i) => [p, ["Düz", "Kesik", "Noktalı"][i]] as const),
        borderStyle => update({ ...style, borderStyle: borderStyle as RowStyle["borderStyle"] }))}
    </div>
    </div>
  </>;
  let controls: ReactNode;
  const band = layout.freeBand;
  if (selected.kind === "freeBand" && band) {
    const bodyHeight = freeRowHeightBounds(band, "body"), headerHeight = freeRowHeightBounds(band, "header");
    controls = <>
      <AddRowCaption choices={freeRowFieldIds.filter(id => band.fields[id] && !band.headerFields?.[id])}
        disabled={disabled} onAdd={onAddHeader} />
      {group("Yerleşim", <div className="nx-print-rows-form">
        {number("Bölüm yüksekliği (mm)", band.heightMm, bodyHeight.min, bodyHeight.max, heightMm => change({ ...layout, freeBand: { ...band, heightMm } }))}
        {number("Sütun başlığı yüksekliği (mm)", layout.headerMm,
          headerHeight.min, headerHeight.max,
          headerMm => change({ ...layout, headerMm }))}
        {number("Yatay konum (%)", layout.x, 0, Math.min(70, 100 - layout.width), x => change({ ...layout, x }))}
        {number("Bölüm genişliği (%)", layout.width, 30, 100 - layout.x, width => change({ ...layout, width }))}
      </div>)}
      {group("Yazdırma", <><label className="nx-print-rows-check"><input type="checkbox" checked={layout.repeatHeader}
        onChange={event => change({ ...layout, repeatHeader: event.target.checked })} /> Başlığı sonraki sayfalarda tekrarla</label>
      <p>Bu bölüm her belge kalemi için yinelenir.</p></>)}
      {onDisable && group("Tasarım", <><button type="button" onClick={onDisable}>Baskıda önceki satır düzenine dön</button>
        <p>Kalemler silinmez; önceki tablo düzenine dönülür.</p></>)}
    </>;
  } else if ((selected.kind === "freeField" || selected.kind === "freeHeader") && band && (selected.kind === "freeHeader" ? band.headerFields?.[selected.id] : band.fields[selected.id])) {
    const id = selected.id, isHeader = selected.kind === "freeHeader";
    const f = isHeader ? freeRowHeaderField(band, id, layout.headerMm)! : band.fields[id]!;
    const box = isHeader ? "headerFields" : "fields";
    const maxHeight = isHeader ? layout.headerMm : band.heightMm;
    const body = isHeader ? layout.header : layout.body;
    const { caption: _caption, source: _source, format: _format, ...cellStyle } = id === "description" ? {} : (isHeader ? layout.headers?.[id] : layout.cells?.[id]) ?? {};
    const effectiveStyle = { font: body?.font, fontPt: body?.fontPt, color: body?.color, align: body?.align, vertical: body?.vertical, wrap: body?.wrap, ...cellStyle, ...f.style };
    const update = (field: FreeRowField) => change({ ...layout, freeBand: { ...band, [box]: { ...band[box], [id]: field } } });
    const formatAvailable = !isHeader && id !== "description" && !["item", "stockCode", "stockName", "unit"].includes(id);
    controls = <>
      {group("Görünüm", colorAndStyle(effectiveStyle, style => update({ ...f, style: Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined)) }), false, false))}
      {group("Davranış", <label className="nx-print-rows-check"><input type="checkbox" checked={effectiveStyle.wrap ?? true}
        onChange={event => update({ ...f, style: { ...f.style, wrap: event.currentTarget.checked } })} /> Metni kaydır</label>)}
      {isHeader && id !== "description" && group("Veri", <label>Başlık metni<input key={id + (layout.headers?.[id]?.caption ?? "")} maxLength={64}
        defaultValue={layout.headers?.[id]?.caption ?? salesOrderColumns[id]} onBlur={e => {
          const caption = e.currentTarget.value.trim();
          if (caption !== (layout.headers?.[id]?.caption ?? salesOrderColumns[id]))
            change({ ...layout, headers: { ...layout.headers, [id]: { ...layout.headers?.[id], caption } } });
        }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>, true)}
      {formatAvailable && group("Veri", select("Sayı biçimi", layout.cells?.[id]?.format ?? "auto", rowFormats.map((key, i) =>
        [key, ["Varsayılan", "Sayı", "Para birimi"][i]] as const), format => change({
          ...layout, cells: { ...layout.cells, [id]: { ...layout.cells?.[id], format: format as CellStyle["format"] } },
        })))}
      {group("Yerleşim", <div className="nx-print-rows-form">
        {number("Sol (%)", f.x, 0, 100 - f.width, x => update({ ...f, x }))}
        {number("Üst (mm)", f.y, 0, maxHeight - (isHeader && f.height >= maxHeight ? Math.max(1, Math.min(4, maxHeight - 1)) : f.height),
          y => update(isHeader ? moveFreeRowHeaderField(f, f.x, y, maxHeight) : { ...f, y }))}
        {number("Genişlik (%)", f.width, 1, 100 - f.x, width => update({ ...f, width }))}
        {number("Yükseklik (mm)", f.height, 1, maxHeight - f.y, height => update({ ...f, height }))}
      </div>)}
      {group("Tasarım", isHeader ? <button type="button" disabled={!band.headerFields?.[id]} onClick={() => {
        const headerFields = { ...band.headerFields }; delete headerFields[id];
        const headers = { ...layout.headers };
        if (id !== "description" && headers[id]?.caption !== undefined) {
          const { caption: _removed, ...style } = headers[id]!;
          headers[id] = style;
        }
        change({ ...layout, headers, freeBand: { ...band, headerFields } });
      }}>Başlığı kaldır</button> : <button type="button" onClick={() => {
        const fields = { ...band.fields }, headerFields = { ...band.headerFields };
        delete fields[id]; delete headerFields[id]; change({ ...layout, freeBand: { ...band, fields, ...(band.headerFields && { headerFields }) } });
      }}>Alanı satır bölümünden kaldır</button>)}
    </>;
  } else if (selected.kind === "section") {
    controls = <>
      <div className="nx-print-rows-form">
        {number("Yatay konum (%)", layout.x, 0, Math.min(70, 100 - layout.width), x => change({ ...layout, x }))}
        {number("Genişlik (%)", layout.width, 30, 100 - layout.x, width => change({ ...layout, width }))}
      </div>
      <label className="nx-print-rows-check"><input type="checkbox" checked={layout.repeatHeader}
        onChange={event => change({ ...layout, repeatHeader: event.target.checked })} /> Başlığı sonraki sayfalarda tekrarla</label>
      <p>Satırlar içerik kadar büyür ve sonraki sayfaya akar.</p>
      <button type="button" onClick={onEnable}>Serbest Satır Bölümü ekle</button>
      <button type="button" onClick={remove}>Özel satır bölümünü kaldır</button>
      <p>Belge kalemleri silinmez; standart tabloya dönülür.</p>
    </>;
  } else if (selected.kind === "table") {
    controls = colorAndStyle(layout.table ?? {}, table => change({ ...layout, table }), true);
  } else if (selected.kind === "row") {
    const { part } = selected;
    const key = part === "header" ? "headerMm" : "bodyMm";
    controls = <>{number("En az satır yüksekliği (mm)", layout[key], 4, 25, value => change({ ...layout, [key]: value }))}
      {colorAndStyle(layout[part] ?? {}, style => change({ ...layout, [part]: Object.fromEntries(Object.entries(style).filter(([, value]) => value !== undefined)) }))}
      <button type="button" onClick={() => { const next = { ...layout }; delete next[part]; change(next); }}>Satır biçimini sıfırla</button></>;
  } else if (selected.kind === "cell") {
    const { column, part } = selected;
    const key = part === "header" ? "headers" : "cells";
    const style = layout[key]?.[column] ?? {};
    const source = style.source ?? column;
    const update = (v: CellStyle) => change({ ...layout, [key]: { ...layout[key], [column]: Object.fromEntries(Object.entries(v).filter(([, value]) => value !== undefined)) } });
    controls = <>
      {part === "header" ? <label>Başlık metni<input key={column + (style.caption ?? "")} maxLength={64} defaultValue={style.caption ?? salesOrderColumns[column]}
        onBlur={event => { const caption = event.currentTarget.value.trim(); if (caption !== (style.caption ?? salesOrderColumns[column])) update({ ...style, caption }); }}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>
        : <>
          {select("Veri alanı", source, (isRequired(column) ? [column] : extraSalesOrderColumnIds).map(id => [id, salesOrderColumns[id]] as const),
            id => update({ ...style, source: id === column ? undefined : id as SalesOrderColumn, format: undefined }))}
          {!textColumns.includes(source) && select("Sayı biçimi", style.format ?? "auto", [
            ["auto", "Belgeye göre"], ["number", "Sayı"], ...(monetary.includes(source) ? [["currency", "Para birimi"] as const] : [])
          ], format => update({ ...style, format: format as CellStyle["format"] }))}
        </>}
      {number("Sütun genişlik payı", layout.weights?.[column] ?? (column === "item" ? 40 : 15), 1, 100,
        value => change({ ...layout, weights: { ...layout.weights, [column]: value } }))}
      {colorAndStyle(style, update)}
      <button type="button" onClick={() => { const styles = { ...layout[key] }; delete styles[column]; change({ ...layout, [key]: styles }); }}>Hücre biçimini sıfırla</button>
    </>;
  }
  const name = rowSelectionTitle(selected);
  return <fieldset className="nx-print-rows-inspector nx-print-row-properties" disabled={disabled} aria-label={name}>
    {controls}
  </fieldset>;
}
