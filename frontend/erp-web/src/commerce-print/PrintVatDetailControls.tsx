import { validVatDetailText, type VatPrintDetail, type VatPrintSubBand } from "./printVatDetail";
export function PrintVatDetailControls({ value, rows, disabled, onChange }: {
  value?: VatPrintDetail; rows: number; disabled: boolean; onChange: (value?: VatPrintDetail) => void;
}) {
  const textControl = (label: string, initial: string, update: (text: string) => void) =>
    <label>{label}<input key={initial} type="text" defaultValue={initial} maxLength={100} onBlur={event => {
      const text = event.currentTarget.value.trim();
      if (!validVatDetailText(text)) event.currentTarget.value = initial;
      else if (text !== initial) update(text);
    }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>;
  const subBand = value?.subBand;
  return <fieldset className="nx-print-rows-inspector" disabled={disabled}>
      <legend>Alt Rapor</legend>
      {value && <>
        <p>Alt rapor kalemlerin altında yer alır. Siparişin KDV hesaplamaları değişmez.</p>
        {!rows && <small>Bu siparişte KDV ayrıntısı yok; alt rapor bu belgede basılmaz.</small>}
        {textControl("Alt rapor başlığı", value.title, title => onChange({ ...value, title }))}
        <label className="nx-print-rows-check"><input type="checkbox" checked={value.newPage}
          onChange={e => onChange({ ...value, newPage: e.currentTarget.checked })} /> KDV alt raporunu yeni sayfadan başlat</label>
        {!subBand ? <button type="button" className="secondary" onClick={() => onChange({ ...value, subBand: { text: "KDV açıklaması", when: "always", newPage: false } })}>Alt bant ekle</button> :
          <fieldset className="nx-print-rows-inspector" data-print-vat-sub-editor>
            <legend>Koşullu alt bant</legend>
            {textControl("Alt bant metni", subBand.text, text => onChange({ ...value, subBand: { ...subBand, text } }))}
            <label>Alt bant görünürlüğü<select value={subBand.when} onChange={e => onChange({ ...value, subBand: { ...subBand, when: e.currentTarget.value as VatPrintSubBand["when"] } })}>
              <option value="always">KDV alt raporu varsa</option><option value="hasTax">KDV tutarı sıfır değilse</option><option value="zeroTax">KDV tutarlarının tümü sıfırsa</option>
            </select></label>
            <label className="nx-print-rows-check"><input type="checkbox" checked={subBand.newPage}
              onChange={e => onChange({ ...value, subBand: { ...subBand, newPage: e.currentTarget.checked } })} /> Alt bandı yeni sayfadan başlat</label>
            <button type="button" className="secondary" onClick={() => onChange({ title: value.title, newPage: value.newPage })}>Alt bandı kaldır</button>
          </fieldset>}
        <button type="button" className="secondary" onClick={() => onChange()}>KDV alt raporunu kaldır</button>
      </>}
    </fieldset>;
}
