import { PrintBorderEdges } from "./PrintBorderEdges";
import { useState, type ReactNode } from "react";
import { rowAlignments, rowBorders, rowFonts, rowVertical, type RowStyle } from "./printRowsLayout";
import { printPaddingSides, type PrintDocumentStyle, type PrintPaddingKey } from "./printDocumentFieldStyle";

const defaultOption = ["", "Varsayılan"] as const;
const paddingNames = ["Üst", "Sağ", "Alt", "Sol"] as const;
type StyleRow = { label: string; body: ReactNode };
const textKey = (value: string) => value.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/ı/g, "i");

export function PrintDocumentFieldStyleControls({ value = {}, inherited, onChange, disabled, label = "Alan biçimi", query = "", alphabetic = false }: {
  value?: PrintDocumentStyle; inherited?: PrintDocumentStyle; onChange: (value: PrintDocumentStyle | undefined) => void;
  disabled: boolean; label?: string; query?: string; alphabetic?: boolean;
}) {
  const [fontOpen, setFontOpen] = useState(true);
  const change = <K extends keyof PrintDocumentStyle>(key: K, selected: PrintDocumentStyle[K] | undefined) => {
    const next = { ...value };
    if (selected === undefined) delete next[key]; else next[key] = selected;
    onChange(Object.keys(next).length ? next : undefined);
  };
  const entry = (label: string, body: ReactNode): StyleRow => ({ label, body });
  const select = (label: string, selected: string, options: readonly (readonly [string, string])[], commit: (v: string) => void) =>
    entry(label, <select aria-label={label} value={selected} onChange={event => commit(event.currentTarget.value)}>
      {options.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
    </select>);
  const number = (key: "fontPt" | "borderPt" | "paddingMm" | PrintPaddingKey, label: string, min: number, max: number, hint: string) =>
    entry(label, <input key={key + ":" + value[key]} aria-label={label} type="number" min={min} max={max}
      step={key === "fontPt" || key.startsWith("padding") && key !== "paddingMm" ? 0.25 : 1}
      defaultValue={value[key] ?? ""} placeholder={String(inherited?.[key] ?? hint)} onBlur={event => {
        const input = event.currentTarget;
        if (!input.validity.valid) { input.value = String(value[key] ?? ""); return; }
        change(key, input.value === "" ? undefined : input.valueAsNumber);
      }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />);
  const color = (key: "color" | "background" | "borderColor", label: string, baseline: string) => entry(label, <div className="nx-print-style-swatch">
    <input type="color" aria-label={label} value={value[key] ?? inherited?.[key] ?? baseline} onChange={event => change(key, event.currentTarget.value)} />
    <span aria-hidden="true">{value[key] ?? inherited?.[key] ?? "Varsayılan"}</span>
    {value[key] && <button type="button" title={label + " sıfırla"} aria-label={label + " sıfırla"} onClick={() => change(key, undefined)}>×</button>}
  </div>);
  const groups: { title?: string; rows: StyleRow[] }[] = [
    { rows: [
      color("background", "Arka plan rengi", "#ffffff"),
      color("borderColor", "Kenarlık rengi", "#0a192f"),
      select("Çizgi biçimi", value.borderStyle ?? "", [defaultOption, ...rowBorders.map((x, i) => [x, ["Düz", "Kesik", "Noktalı"][i]] as const)],
        borderStyle => change("borderStyle", (borderStyle || undefined) as RowStyle["borderStyle"])),
      number("borderPt", "Kalınlık (pt)", 1, 6, "1"),
      entry("Kenarlıklar", <PrintBorderEdges selections={[value.edges ?? inherited?.edges ?? []]}
        onChange={edit => change("edges", edit(value.edges ?? inherited?.edges ?? []))} />),
    ] },
    { title: "Yazı tipi", rows: [
      select("Yazı tipi", value.font ?? "", [defaultOption, ...rowFonts.map(font => [font, font] as const)], font => change("font", (font || undefined) as RowStyle["font"])),
      number("fontPt", "Yazı boyutu (pt)", 6, 32, "Varsayılan"),
      color("color", "Metin rengi", "#0a192f"),
    ] },
    { title: "İç boşluk", rows: [
      number("paddingMm", "İç boşluk (mm)", 0, 12, "Varsayılan"),
      ...printPaddingSides.map((side, index) => number(`padding${side}Mm`, paddingNames[index] + " iç boşluk (mm)", 0, 12, "Otomatik")),
    ] },
    { title: "Hizalama", rows: [
      select("Yatay hizalama", value.align ?? "", [defaultOption, ...rowAlignments.map((x, i) => [x, ["Sol", "Orta", "Sağ"][i]] as const)], align => change("align", (align || undefined) as RowStyle["align"])),
      select("Dikey hizalama", value.vertical ?? "", [defaultOption, ...rowVertical.map((x, i) => [x, ["Üst", "Orta", "Alt"][i]] as const)], vertical => change("vertical", (vertical || undefined) as RowStyle["vertical"])),
      entry("Metni kaydır", <input type="checkbox" aria-label="Metni kaydır" checked={value.wrap ?? inherited?.wrap ?? true}
        onChange={event => change("wrap", event.currentTarget.checked)} />),
    ] },
  ];
  const needle = textKey(query.trim());
  const visible = (alphabetic ? [{ title: undefined, rows: groups.flatMap(group => group.rows).sort((a,b) => a.label.localeCompare(b.label,"tr")) }] : groups)
    .map(group => ({ ...group, rows: group.rows.filter(row => textKey(row.label + " " + (group.title ?? "")).includes(needle)) }))
    .filter(group => group.rows.length);
  return <fieldset className="nx-print-document-style nx-print-rows-inspector nx-print-property-grid" aria-label={label} disabled={disabled}>
    <legend className="nx-print-property-legend">{label}</legend>
    {inherited && <small>Varsayılan değerler bağlı stilden gelir. Burada değiştirdikleriniz yalnız bu alanı etkiler.</small>}
    {visible.map((group, index) => {
      const rows = group.rows.map(row => <div className="nx-print-property-row" key={row.label}>
        <span>{row.label}</span><div>{row.body}</div>
      </div>);
      return group.title === "Yazı tipi"
        ? <details className="nx-print-font-group" key={group.title} open={!!needle || fontOpen}
            onToggle={event => { if (!needle) setFontOpen(event.currentTarget.open); }}>
            <summary>Yazı tipi</summary><div className="nx-print-property-grid-group">{rows}</div>
          </details>
        : <section className="nx-print-property-grid-group" key={group.title ?? index}>
            {group.title && <h4>{group.title}</h4>}{rows}
          </section>;
    })}
    {!visible.length && <p role="status">Eşleşen görünüm özelliği yok.</p>}
    {!needle && <button type="button" className="secondary" disabled={!Object.keys(value).length} onClick={() => onChange(undefined)}>Alan biçimini sıfırla</button>}
  </fieldset>;
}
