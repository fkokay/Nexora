import { useState } from "react";
import { Database } from "lucide-react";
import { SOURCE_FILTERS, filterSources, isUnused, usageText, type SourceEntry, type SourceFilter } from "./sourcesModel";

/** Sol panelin Kaynak sekmesi: Tümü/Okuma/Yazma/Kullanılmayan çipleri ve insan adlı kaynak satırları (arama üst kutudan gelir). */
export default function SourcesPanel({ entries, selectedId, onSelect, search }: { entries: SourceEntry[]; selectedId: string | null; onSelect: (id: string) => void; search: string }) {
  const [filter, setFilter] = useState<SourceFilter>("all");
  const shown = filterSources(entries, filter, search);
  return <div className="pd-sources">
    <div className="pd-source-chips" role="group" aria-label="Kaynak süzgeci">{SOURCE_FILTERS.map(([value, label]) =>
      <button type="button" key={value} className={filter === value ? "is-on" : ""} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div>
    {entries.length === 0 ? <p className="pd-empty-note">Bu sayfada henüz veri kaynağı yok. “＋” ile kaynak ekleyin.</p>
      : shown.length === 0 ? <p className="pd-empty-note">Bu süzgeçle eşleşen kaynak yok.</p>
      : <ul className="pd-lp-queries">{shown.map((entry) => <li key={entry.id}>
        <button type="button" className={`pd-query-open${entry.id === selectedId ? " is-selected" : ""}`} onClick={() => onSelect(entry.id)} title="Kaynak ayrıntısını sağ panelde aç">
          <Database size={13}/><span><b>{entry.name}</b><small>{entry.detail}</small>
            <small className={isUnused(entry) ? "is-unused" : ""}>{usageText(entry)}</small></span><em className={entry.write ? "is-write" : ""}>{entry.write ? "Yazma" : "Okuma"}</em>
        </button>
      </li>)}</ul>}
  </div>;
}
