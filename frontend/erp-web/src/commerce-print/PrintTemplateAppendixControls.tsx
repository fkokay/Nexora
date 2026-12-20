import { findTemplateAppendixSource, type TemplateAppendix, type TemplateAppendixSource } from "./printTemplateAppendix";

export function PrintTemplateAppendixControls({ value, sources, parentId, disabled, onChange }: {
  value?: TemplateAppendix; sources: readonly TemplateAppendixSource[]; parentId: string; disabled: boolean;
  onChange: (value?: TemplateAppendix) => void;
}) {
  const selected = value ? sources.find(source => source.id === value.templateId) : undefined;
  const unavailable = !!value && !findTemplateAppendixSource(value, sources, parentId);
  return <fieldset className="nx-print-rows-inspector" disabled={disabled}>
    <legend>Kayıtlı şablondan rapor bantları</legend>
    <label>Kaynak şablon<select aria-label="Kaynak şablon" value={value?.templateId ?? ""} onChange={event => {
      const next = sources.find(source => source.id === event.currentTarget.value);
      if (!next) return;
      onChange({ templateId: next.id, includeHeader: !!next.reportBands.header, includeFooter: !!next.reportBands.footer,
        newPage: value?.newPage ?? true });
    }}>
      <option value="" disabled>Şablon seçin</option>
      {value && !selected && <option value={value.templateId} disabled>Kaynak artık kullanılamıyor</option>}
      {sources.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
    </select></label>
    {!value && !sources.length && <p role="status">Başka bir kayıtlı satış siparişi şablonunda Rapor Başlığı veya Rapor Altlığı olmalı.</p>}
    {unavailable && <p role="status">Seçilen kaynak veya bant bulunamadı. Alt rapor basılmaz.</p>}
    {value && selected && <>
      <label className="nx-print-rows-check"><input type="checkbox" checked={value.includeHeader}
        disabled={(!selected.reportBands.header && !value.includeHeader) || value.includeHeader && !value.includeFooter}
        onChange={event => onChange({ ...value, includeHeader: event.currentTarget.checked })} /> Rapor başlığını ekle</label>
      <label className="nx-print-rows-check"><input type="checkbox" checked={value.includeFooter}
        disabled={(!selected.reportBands.footer && !value.includeFooter) || value.includeFooter && !value.includeHeader}
        onChange={event => onChange({ ...value, includeFooter: event.currentTarget.checked })} /> Rapor altlığını ekle</label>
      <label className="nx-print-rows-check"><input type="checkbox" checked={value.newPage}
        onChange={event => onChange({ ...value, newPage: event.currentTarget.checked })} /> Eki yeni sayfadan başlat</label>
      <small>Seçilen bantlar bu siparişin verileriyle raporun sonuna eklenir. Kaynak şablonun kalemleri veya ekleri aktarılmaz.</small>
    </>}
    {value && <button type="button" className="secondary" onClick={() => onChange()}>Şablon ekini kaldır</button>}
  </fieldset>;
}
