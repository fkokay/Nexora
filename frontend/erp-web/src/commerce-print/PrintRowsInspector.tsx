
import type { ReactNode } from "react";
import { extraSalesOrderColumnIds, salesOrderColumnIds, salesOrderColumns, type SalesOrderColumn } from "./salesOrderDesign";
import { rowAlignments, rowBorders, rowEdges, rowFonts, rowVertical, type CellStyle, type PrintRowsLayout, type RowPart, type RowStyle } from "./printRowsLayout";

export type RowsSelection =
  | { kind: "section" | "table" }
  | { kind: "row"; part: RowPart }
  | { kind: "cell"; part: RowPart; column: SalesOrderColumn };

const names: Record<RowPart, string> = { header: "Başlık satırı", body: "Veri satırı" };
const edgeNames = ["Üst", "Sağ", "Alt", "Sol"];
const isRequired = (id: SalesOrderColumn) => (salesOrderColumnIds as readonly SalesOrderColumn[]).includes(id);
const textColumns = ["item", "stockCode", "stockName", "unit"];
const monetary = ["price", "total", "discountAmount", "taxAmount"];
export const rowSelectionTitle = (selected: RowsSelection): string => selected.kind === "section" ? "Belge Satırları"
  : selected.kind === "table" ? "Tablo" : selected.kind === "row" ? names[selected.part]
    : selected.kind === "cell" ? names[selected.part] + " › " + salesOrderColumns[selected.column] : "";

export function RowsTree({ columns, selected, onSelect }: {
  columns: SalesOrderColumn[]; selected: RowsSelection | null; onSelect: (v: RowsSelection) => void;
}) {
  const item = (node: RowsSelection, title: string, depth: number) => <button type="button" style={{ paddingInlineStart: depth * 10 + 6 }}
    aria-pressed={!!selected && rowSelectionTitle(selected) === rowSelectionTitle(node)} onClick={() => onSelect(node)}>{title}</button>;
  return <nav className="nx-print-rows-tree" aria-label="Belge Yapısı">
    <strong>Belge Yapısı</strong>
    {item({ kind: "section" }, "Belge Satırları", 0)}
    {item({ kind: "table" }, "Tablo", 1)}
    {(["header", "body"] as const).map(part => <details key={part} open={part === "body" || ((selected?.kind === "row" || selected?.kind === "cell") && selected.part === part)}>
      <summary>{names[part]}</summary>
      {item({ kind: "row", part }, "Satırın tamamı", 2)}
      {columns.map(column => <div key={column}>{item({ kind: "cell", part, column }, salesOrderColumns[column], 3)}</div>)}
    </details>)}
  </nav>;
}

export function RowsInspector({ layout, selected, disabled, change, remove }: {
  layout: PrintRowsLayout; selected: RowsSelection; disabled: boolean;
  change: (next: PrintRowsLayout) => void; remove: () => void;
}) {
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
  const hex = (label: string, value: string, commit: (v: string) => void) => <label>{label}<input type="color" value={value} onChange={event => commit(event.currentTarget.value)} /></label>;
  const colorAndStyle = (style: RowStyle, update: (v: RowStyle) => void, table = false) => <>
    {!table && <>
      <div className="nx-print-rows-form">
        {select("Yazı tipi", style.font ?? "", [["", "Varsayılan"], ...rowFonts.map(x => [x, x] as const)], font => update({ ...style, font: (font || undefined) as RowStyle["font"] }))}
        {number("Yazı boyutu (pt)", style.fontPt ?? 10, 6, 32, fontPt => update({ ...style, fontPt }))}
        {hex("Metin rengi", style.color ?? "#0a192f", color => update({ ...style, color }))}
        {hex("Arka plan", style.background ?? "#f8f9fa", background => update({ ...style, background }))}
        {select("Yatay hizalama", style.align ?? "", [["", "Varsayılan"], ...rowAlignments.map((p, i) => [p, ["Sol", "Orta", "Sağ"][i]] as const)], align => update({ ...style, align: (align || undefined) as RowStyle["align"] }))}
        {select("Dikey hizalama", style.vertical ?? "", [["", "Varsayılan"], ...rowVertical.map((p, i) => [p, ["Üst", "Orta", "Alt"][i]] as const)], vertical => update({ ...style, vertical: (vertical || undefined) as RowStyle["vertical"] }))}
        {number("İç boşluk (mm)", style.paddingMm ?? 2, 0, 12, paddingMm => update({ ...style, paddingMm }))}
      </div>
      <label className="nx-print-rows-check"><input type="checkbox" checked={style.wrap ?? true} onChange={event => update({ ...style, wrap: event.target.checked })} /> Metni kaydır</label>
    </>}
    <h4>{table ? "Dış kenarlık" : "Kenarlık"}</h4>
    <div className="nx-print-rows-edges" role="group" aria-label="Kenarlık kenarları">{rowEdges.map((edge, i) =>
      <button key={edge} type="button" aria-pressed={(style.edges ?? []).includes(edge)}
        onClick={() => update({ ...style, edges: (style.edges ?? []).includes(edge) ? style.edges!.filter(x => x !== edge) : [...(style.edges ?? []), edge] })}>{edgeNames[i]}</button>)}</div>
    <div className="nx-print-rows-form">
      {hex("Kenarlık rengi", style.borderColor ?? "#0a192f", borderColor => update({ ...style, borderColor }))}
      {number("Kalınlık (pt)", style.borderPt ?? 1, 1, 6, borderPt => update({ ...style, borderPt }))}
      {select("Çizgi biçimi", style.borderStyle ?? "solid", rowBorders.map((p, i) => [p, ["Düz", "Kesik", "Noktalı"][i]] as const),
        borderStyle => update({ ...style, borderStyle: borderStyle as RowStyle["borderStyle"] }))}
    </div>
  </>;
  let controls: ReactNode;
  if (selected.kind === "section") {
    controls = <>
      <div className="nx-print-rows-form">
        {number("Yatay konum (%)", layout.x, 0, Math.min(70, 100 - layout.width), x => change({ ...layout, x }))}
        {number("Dikey boşluk (mm)", layout.offsetMm, 0, 40, offsetMm => change({ ...layout, offsetMm }))}
        {number("Genişlik (%)", layout.width, 30, 100 - layout.x, width => change({ ...layout, width }))}
      </div>
      <label className="nx-print-rows-check"><input type="checkbox" checked={layout.repeatHeader}
        onChange={event => change({ ...layout, repeatHeader: event.target.checked })} /> Başlığı sonraki sayfalarda tekrarla</label>
      <p>Satırlar içerik kadar büyür ve sonraki sayfaya akar.</p>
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
  return <fieldset className="nx-print-rows-inspector" disabled={disabled} aria-label={rowSelectionTitle(selected)}>
    <legend>{rowSelectionTitle(selected)}</legend>{controls}
  </fieldset>;
}
