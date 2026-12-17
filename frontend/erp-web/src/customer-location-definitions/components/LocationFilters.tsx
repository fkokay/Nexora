import { ChevronDown, RotateCcw, Search } from "lucide-react";
import { LIST_SEARCH_SHORTCUT } from "../../list-page/ListSearchShortcut";

export type LocationStatusFilter = "all" | "active" | "inactive";

type Props = {
  query: string;
  status: LocationStatusFilter;
  searchLabel: string;
  statusLabel: string;
  resetLabel: string;
  showStatusPrefix?: boolean;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: LocationStatusFilter) => void;
};

export function LocationFilters({ query, status, searchLabel, statusLabel, resetLabel, showStatusPrefix, onQueryChange, onStatusChange }: Props) {
  const resettable = Boolean(query || status !== "all");
  return <div className="cld-filters" data-filter-active={resettable || undefined}>
    <label className="cld-search">
      <Search size={17} aria-hidden="true" />
      <input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)}
        placeholder={searchLabel} aria-label={searchLabel} aria-keyshortcuts={LIST_SEARCH_SHORTCUT} />
    </label>
    <label className="cld-status-select">
      <select aria-label={statusLabel} value={status} onChange={(event) => onStatusChange(event.target.value as LocationStatusFilter)}>
        <option value="all">{showStatusPrefix ? "Durum: Tümü" : "Durum"}</option>
        <option value="active">Aktif</option>
        <option value="inactive">Pasif</option>
      </select>
      <ChevronDown size={17} aria-hidden="true" />
    </label>
    {resettable && <button type="button" className="cld-reset" aria-label={resetLabel}
      title="Filtreleri sıfırla" onClick={() => { onQueryChange(""); onStatusChange("all"); }}>
      <RotateCcw size={16} aria-hidden="true" />
    </button>}
  </div>;
}
