import { type FulfillmentDetail, type FulfillmentRow } from "./printFulfillmentDetail";
import { validVatDetailText } from "./printVatDetail";

export function PrintFulfillmentDetailControls({ value, rows, disabled, onChange }: {
  value: FulfillmentDetail; rows?: FulfillmentRow[]; disabled: boolean; onChange: (value?: FulfillmentDetail) => void;
}) {
  return <fieldset className="nx-print-rows-inspector" disabled={disabled}>
    <legend>Sipariş sevk durumu</legend>
    <label>Alt rapor başlığı<input aria-label="Alt rapor başlığı" key={value.title} type="text" defaultValue={value.title} maxLength={100}
      onBlur={event => {
        const title = event.currentTarget.value.trim();
        if (validVatDetailText(title)) onChange({ ...value, title }); else event.currentTarget.value = value.title;
      }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>
    <label>Gösterilecek kalemler<select aria-label="Gösterilecek kalemler" value={value.scope} onChange={event => onChange({ ...value,
      scope: event.currentTarget.value === "outstanding" ? "outstanding" : "all" })}>
      <option value="all">Tüm kalemler</option><option value="outstanding">Kalan miktarı olan kalemler</option>
    </select></label>
    <label className="nx-print-rows-check"><input type="checkbox" checked={value.newPage}
      onChange={event => onChange({ ...value, newPage: event.currentTarget.checked })} /> Sevk alt raporunu yeni sayfadan başlat</label>
    <small>Miktarlar sipariş kaleminin esas biriminde gösterilir. Sipariş veya sevk kaydı değişmez.</small>
    {(!rows?.length || value.scope === "outstanding" && !rows.some(row => row.remaining > 0)) && <p role="status">
      {rows === undefined ? "Bu siparişin sevk verisi eksik. Alt rapor basılmaz." : "Bu koşula uyan kalem yok. Alt rapor basılmaz."}
    </p>}
    <button type="button" className="secondary" onClick={() => onChange()}>Sevk alt raporunu kaldır</button>
  </fieldset>;
}
