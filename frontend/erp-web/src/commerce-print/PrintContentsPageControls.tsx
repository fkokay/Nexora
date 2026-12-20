import { Trash2, X } from "lucide-react";
import { crossBandAnchors, crossBandLabels, type CrossBandBounds } from "./printCrossBands";
import { isPrintBookmarkTarget, maxPrintContentsBookmarks, validContentsTitle, validPrintContentsPage, type PrintBookmarkTarget, type PrintContentsBookmark, type PrintContentsPage } from "./printContentsPage";

export function PrintContentsPageControls({ value, bands, targets = [], disabled, onChange, onRemove, onClose }: {
  value: PrintContentsPage; bands: CrossBandBounds; targets?: readonly { target: PrintBookmarkTarget; title: string }[]; disabled: boolean; onChange: (value: PrintContentsPage) => void;
  onRemove: () => void; onClose: () => void;
}) {
  const bookmarks = value.bookmarks ?? [];
  const available = targets.filter(option => !bookmarks.some(item => item.target === option.target));
  const writeBookmarks = (items: PrintContentsBookmark[]) => {
    const next = { ...value };
    if (items.length) next.bookmarks = items; else delete next.bookmarks;
    if (validPrintContentsPage(next)) onChange(next);
  };
  return <section className="nx-print-inspector-group nx-print-page-break-settings" aria-label="İçindekiler ayarları">
    <header><h3>İçindekiler</h3><button type="button" className="secondary" aria-label="İçindekiler ayarlarını kapat" onClick={onClose}><X size={14} aria-hidden="true" /></button></header>
    <label>İçindekiler başlığı<input key={value.title} type="text" maxLength={60} aria-label="İçindekiler başlığı" defaultValue={value.title} disabled={disabled}
      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
      onBlur={e => {
        const next = { ...value, title: e.currentTarget.value.trim() };
        if (validPrintContentsPage(next)) onChange(next);
        else e.currentTarget.value = value.title;
      }} /></label>
    <fieldset disabled={disabled}>
      <legend>Listelenecek bölümler</legend>
      {crossBandAnchors.map(section => {
        const selected = value.sections.includes(section);
        return <label key={section} className="nx-print-running-header-setting">
          <input type="checkbox" checked={selected} disabled={selected && value.sections.length === 1}
            aria-label={crossBandLabels[section] + " içindekilerde göster"}
            onChange={e => onChange({ ...value, sections: crossBandAnchors.filter(item => item === section ? e.currentTarget.checked : value.sections.includes(item)) })} />
          {crossBandLabels[section]}{!bands[section] && <small> (bu belgede yok)</small>}
        </label>;
      })}
    </fieldset>
    <fieldset disabled={disabled}>
      <legend>Yer imleri</legend>
      <label>Yer imi ekle<select aria-label="Yer imi ekle" value="" disabled={!available.length || bookmarks.length >= maxPrintContentsBookmarks}
        onChange={event => {
          const target = event.currentTarget.value;
          const option = available.find(item => item.target === target);
          if (!option || !isPrintBookmarkTarget(target)) return;
          const candidate = option.title.replace(/[\x00-\x1f\x7f]/g, " ").slice(0,60).trim();
          writeBookmarks([...bookmarks, { target, title: validContentsTitle(candidate) ? candidate : "Yer imi" }]);
        }}>
        <option value="">Hedef seçin</option>{available.map(item => <option key={item.target} value={item.target}>{item.title}</option>)}
      </select></label>
      {bookmarks.map((item, index) => <div key={item.target} className="nx-print-bookmark-entry">
        <label>Yer imi {index + 1} adı<input key={item.title} aria-label={"Yer imi " + (index + 1) + " adı"} maxLength={60} defaultValue={item.title}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
          onBlur={event => {
            const title = event.currentTarget.value.trim();
            if (validContentsTitle(title)) writeBookmarks(bookmarks.map(row => row.target === item.target ? { ...row, title } : row));
            else event.currentTarget.value = item.title;
          }} /></label>
        <button type="button" className="secondary" aria-label={item.title + " yer imini kaldır"}
          onClick={() => writeBookmarks(bookmarks.filter(row => row.target !== item.target))}><Trash2 size={14} aria-hidden="true" /></button>
      </div>)}
      <small>Yer imleri basılan öğeye gider. Gizli veya boş öğeler listelenmez.</small>
    </fieldset>
    <p>İlk sayfaya eklenir. Numaralar baskı önizlemesinde hesaplanır.</p>
    <button className="secondary nx-print-delete-field" type="button" disabled={disabled} onClick={onRemove}>
      <Trash2 size={14} aria-hidden="true" /> İçindekileri kaldır
    </button>
  </section>;
}
