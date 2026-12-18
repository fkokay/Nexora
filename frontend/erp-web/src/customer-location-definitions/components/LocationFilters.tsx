import { ChevronDown, RotateCcw, Search } from "lucide-react";
import { LIST_SEARCH_SHORTCUT } from "../../list-page/ListSearchShortcut";

export type LocationStatusFilter = "all" | "active" | "inactive";

type Props = {
  query: string;
  status: LocationStatusFilter;
  searchLabel: string;
  statusLabel: string;
  resetLabel: string;
  searchPlaceholder: string;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: LocationStatusFilter) => void;
};

export function LocationFilters({ query, status, searchLabel, statusLabel, resetLabel, searchPlaceholder, onQueryChange, onStatusChange }: Props) {
  const resettable = Boolean(query || status !== "all");
  return <div className="cld-filters" data-filter-active={resettable || undefined}>
    <label className="cld-field">
      <span>{searchLabel}</span>
      <span className="cld-search">
        <Search size={15} aria-hidden="true" />
        <input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)}
          placeholder={searchPlaceholder} aria-keyshortcuts={LIST_SEARCH_SHORTCUT} />
      </span>
    </label>
    <label className="cld-field">
      <span>{statusLabel}</span>
      <span className="cld-status-select">
        <select value={status} onChange={(event) => onStatusChange(event.target.value as LocationStatusFilter)}>
          <option value="all">Tümü</option>
          <option value="active">Aktif</option>
          <option value="inactive">Pasif</option>
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
    {resettable && <button type="button" className="cld-reset" aria-label={resetLabel}
      title="Filtreleri sıfırla" onClick={() => { onQueryChange(""); onStatusChange("all"); }}>
      <RotateCcw size={16} aria-hidden="true" />
    </button>}
  </div>;
}
