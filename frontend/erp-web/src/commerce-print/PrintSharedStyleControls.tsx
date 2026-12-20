import { PrintBorderEdges } from "./PrintBorderEdges";
import { rowAlignments, rowBorders, rowFonts, rowVertical, type RowStyle } from "./printRowsLayout";

export type ChangeSharedPrintStyle = (style: RowStyle) => RowStyle;

export function PrintSharedStyleControls({ styles, disabled, onChange }: {
  styles: readonly RowStyle[]; disabled: boolean; onChange: (change: ChangeSharedPrintStyle) => void;
}) {
  const common = <K extends keyof RowStyle>(key: K) => styles.every(style => style[key] === styles[0]?.[key]) ? styles[0]?.[key] : undefined;
  const edit = <K extends keyof RowStyle>(key: K, value: RowStyle[K]) => onChange(style => ({ ...style, [key]: value }));
  const select = <T extends string>(label: string, value: T | undefined, options: readonly T[], update: (value: T) => void, labels: readonly string[] = options) =>
    <label>{label}<select aria-label={label} value={value ?? ""} onChange={event => {
      const entry = options.find(key => key === event.currentTarget.value);
      if (entry) update(entry);
    }}><option value="" disabled>Seç / Karışık</option>
      {options.map((option, index) => <option key={option} value={option}>{labels[index]}</option>)}</select></label>;
  const number = (key: "fontPt" | "borderPt" | "paddingMm", label: string, min: number, max: number) => {
    const value = common(key);
    return <label>{label}<input aria-label={label} key={key + String(value)} type="number" min={min} max={max} step={1}
      defaultValue={value ?? ""} placeholder="Karışık" onBlur={event => {
        const input = event.currentTarget, next = input.valueAsNumber;
        if (Number.isInteger(next) && next >= min && next <= max && next !== value) edit(key, next);
        else if (next !== value) input.value = String(value ?? "");
      }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>;
  };
  const color = (label: string, key: "color" | "background" | "borderColor", fallback: string) =>
    <label>{label}<input type="color" aria-label={label} value={common(key) ?? fallback} onChange={event => edit(key, event.currentTarget.value)} /></label>;
  return <fieldset aria-label="Ortak özellikler" className="nx-print-document-style nx-print-rows-inspector" disabled={disabled}>
    <legend>Ortak özellikler</legend>
    <p>Yalnızca değiştirdiğiniz özellik seçili alanlara uygulanır.</p>
    <div className="nx-print-rows-form">
      {select("Yazı tipi", common("font"), rowFonts, value => edit("font", value))}
      {number("fontPt", "Yazı boyutu (pt)", 6, 32)}
      {color("Metin rengi", "color", "#0a192f")}
      {color("Arka plan rengi", "background", "#ffffff")}
      {select("Yatay hizalama", common("align"), rowAlignments, value => edit("align", value), ["Sol", "Orta", "Sağ"])}
      {select("Dikey hizalama", common("vertical"), rowVertical, value => edit("vertical", value), ["Üst", "Orta", "Alt"])}
      {select("Metni kaydır", common("wrap") === undefined ? undefined : common("wrap") ? "yes" : "no", ["yes", "no"] as const, value => edit("wrap", value === "yes"), ["Evet", "Hayır"])}
      {number("paddingMm", "İç boşluk (mm)", 0, 12)}
    </div>
    <h4>Kenarlık</h4>
    <PrintBorderEdges label="Ortak kenarlık kenarları" selections={styles.map(style => style.edges ?? [])}
      onChange={edit => onChange(style => ({ ...style, edges: edit(style.edges ?? []) }))} />
    <div className="nx-print-rows-form">
      {color("Kenarlık rengi", "borderColor", "#0a192f")}
      {number("borderPt", "Kalınlık (pt)", 1, 6)}
      {select("Çizgi biçimi", common("borderStyle"), rowBorders, value => edit("borderStyle", value), ["Düz", "Kesik", "Noktalı"])}
    </div>
  </fieldset>;
}
