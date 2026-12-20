import { Trash2, X } from "lucide-react";
import { crossBandAnchors, crossBandLabels, crossBandName, type CrossBand, type CrossBandBounds } from "./printCrossBands";

export function PrintCrossBandControls({ value, all, bands, disabled, warning, onChange, onClose, onSelect, onDelete }: {
  value: CrossBand; all: CrossBand[]; bands: CrossBandBounds; disabled: boolean; warning: boolean;
  onChange: (v: CrossBand) => void; onClose: () => void; onSelect: (id: string) => void; onDelete: () => void;
}) {
  const start = crossBandAnchors.indexOf(value.startBand);
  const end = crossBandAnchors.indexOf(value.endBand);
  const number = (key: "startOffsetMm" | "endOffsetMm" | "xMm" | "widthMm" | "strokePt", label: string, min: number, max: number, step: number) =>
    <label>{label}<input key={key + value[key]} aria-label={label} type="number" min={min} max={max} step={step} defaultValue={value[key]}
      onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
      onBlur={event => {
        const input = event.currentTarget;
        const n = input.valueAsNumber;
        if (Number.isFinite(n) && n >= min && n <= max) onChange({ ...value, [key]: n });
        else input.value = String(value[key]);
      }} /></label>;
  return <section className="nx-print-inspector-group nx-print-page-break-settings" aria-label="Bantlar arası bileşen özellikleri">
    <header><h3>{crossBandName(value.kind)}</h3><button type="button" className="secondary" aria-label="Bantlar arası özellikleri kapat"
      onClick={onClose}><X size={14} aria-hidden="true" /></button></header>
    {all.length > 1 && <label>Bileşen<select aria-label="Bantlar arası bileşen" value={value.id} onChange={e => onSelect(e.currentTarget.value)}>
      {all.map((item, index) => <option key={item.id} value={item.id}>{crossBandName(item.kind)} {index + 1}</option>)}
    </select></label>}
    <fieldset disabled={disabled} className="nx-print-cross-fields">
      <label>Başlangıç bandı<select aria-label="Başlangıç bandı" value={value.startBand} onChange={e => {
        const band = crossBandAnchors.find((candidate, index) => candidate === e.currentTarget.value && index < end);
        if (band) onChange({ ...value, startBand: band });
      }}>{crossBandAnchors.slice(0, end).map(band =>
        <option key={band} value={band} disabled={!bands[band] && band !== value.startBand}>{crossBandLabels[band]}</option>)}</select></label>
      <label>Bitiş bandı<select aria-label="Bitiş bandı" value={value.endBand} onChange={e => {
        const band = crossBandAnchors.find((candidate, index) => candidate === e.currentTarget.value && index > start);
        if (band) onChange({ ...value, endBand: band });
      }}>{crossBandAnchors.slice(start + 1).map(band =>
        <option key={band} value={band} disabled={!bands[band] && band !== value.endBand}>{crossBandLabels[band]}</option>)}</select></label>
      {number("startOffsetMm", "Başlangıç üst boşluğu (mm)", 0, 100, .1)}
      {number("endOffsetMm", "Bitiş alt boşluğu (mm)", 0, 100, .1)}
      {number("xMm", "Soldan uzaklık (mm)", 1, 500 - value.widthMm, .1)}
      {value.kind === "box" && number("widthMm", "Çerçeve genişliği (mm)", 2, 500 - value.xMm, .1)}
      {number("strokePt", "Çizgi kalınlığı (pt)", .25, 6, .25)}
      <label>Çizgi rengi<input type="color" aria-label="Bantlar arası çizgi rengi" value={value.stroke} onChange={e => onChange({ ...value, stroke: e.currentTarget.value })} /></label>
      <button className="secondary nx-print-delete-field" type="button" onClick={onDelete}><Trash2 size={14} aria-hidden="true" /> Bileşeni kaldır</button>
    </fieldset>
    {warning && <p role="status">Bant görünmüyor veya ölçüler yazdırılabilir alan dışına taşıyor. Önizlemede kontrol edin.</p>}
  </section>;
}
