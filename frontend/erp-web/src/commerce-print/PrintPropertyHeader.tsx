import { ArrowDownAZ, ListTree, Search } from "lucide-react";

export function PrintPropertyHeader({ subject, options, onSelect, appearance, alphabetic, setAlphabetic, searching, onSearch, query, onQuery }: {
  subject: string; options: readonly { id: string; label: string }[]; onSelect: (id: string) => void;
  appearance: boolean; alphabetic: boolean; setAlphabetic: (value: boolean) => void;
  searching: boolean; onSearch: () => void; query: string; onQuery: (value: string) => void;
}) {
  return <header className="nx-print-property-header" aria-label="Özellikler araçları">
    <h3>Özellikler</h3>
    <div className="nx-print-property-toolbar">
      <select aria-label="Özellikleri gösterilen bileşen" value={subject} onChange={event => onSelect(event.currentTarget.value)}>
        {options.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      {appearance && <>
        <button type="button" title="Alfabetik görünüm" aria-label="Alfabetik görünüm" aria-pressed={alphabetic}
          onClick={() => setAlphabetic(true)}><ArrowDownAZ size={15} aria-hidden="true" /></button>
        <button type="button" title="Gruplu görünüm" aria-label="Gruplu görünüm" aria-pressed={!alphabetic}
          onClick={() => setAlphabetic(false)}><ListTree size={15} aria-hidden="true" /></button>
        <button type="button" title="Görünüm özelliklerinde ara" aria-label="Görünüm özelliklerinde ara" aria-expanded={searching}
          onClick={onSearch}><Search size={15} aria-hidden="true" /></button>
      </>}
    </div>
    {appearance && searching && <input className="nx-print-property-search" type="search"
      aria-label="Görünüm özelliği ara" placeholder="Özellik ara" value={query} onChange={event => onQuery(event.currentTarget.value)} />}
  </header>;
}
