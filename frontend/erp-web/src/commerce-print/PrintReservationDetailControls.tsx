import { hasReservationRows, type ReservationDetail, type ReservationRow } from "./printReservationDetail";
import { validVatDetailText } from "./printVatDetail";

export function PrintReservationDetailControls({ value, rows, disabled, onChange }: {
  value: ReservationDetail; rows?: ReservationRow[]; disabled: boolean; onChange: (value?: ReservationDetail) => void;
}) {
  return <fieldset className="nx-print-rows-inspector" disabled={disabled}>
    <legend>Stok Rezervasyonları</legend>
    <label>Alt rapor başlığı<input aria-label="Alt rapor başlığı" key={value.title} type="text" defaultValue={value.title} maxLength={100}
      onBlur={event => {
        const title = event.currentTarget.value.trim();
        if (validVatDetailText(title)) onChange({ ...value, title }); else event.currentTarget.value = value.title;
      }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>
    <label>Gösterilecek kalemler<select aria-label="Gösterilecek kalemler" value={value.scope} onChange={event => onChange({ ...value,
      scope: event.currentTarget.value === "reserved" ? "reserved" : "all" })}>
      <option value="all">Tüm kalemler</option><option value="reserved">Rezervasyonu olan kalemler</option>
    </select></label>
    <label className="nx-print-rows-check"><input type="checkbox" checked={value.newPage}
      onChange={event => onChange({ ...value, newPage: event.currentTarget.checked })} /> Rezervasyon alt raporunu yeni sayfadan başlat</label>
    <small>Miktarlar sipariş kaleminin esas biriminde gösterilir. Sipariş veya rezervasyon kaydı değişmez.</small>
    {!hasReservationRows(value, rows) && <p role="status">
      {rows === undefined ? "Bu siparişin rezervasyon verisi eksik veya sınırı aşıyor. Alt rapor basılmaz." : "Bu koşula uyan kalem yok. Alt rapor basılmaz."}
    </p>}
    <button type="button" className="secondary" onClick={() => onChange()}>Rezervasyon alt raporunu kaldır</button>
  </fieldset>;
}
