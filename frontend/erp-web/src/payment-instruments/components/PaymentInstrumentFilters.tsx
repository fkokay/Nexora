import type {
  KindFilter,
  Status,
  StatusFilter,
} from "../paymentInstrumentTypes";
import { statusText } from "../paymentInstrumentTypes";

type Props = {
  filter: StatusFilter;
  kindFilter: KindFilter;
  /** Counts for the active direction tab (with the type and search filters); omit while unknown. */
  statusCounts?: Partial<Record<Status, number>>;
  totalCount?: number;
  onFilterChange: (value: StatusFilter) => void;
  onKindFilterChange: (value: KindFilter) => void;
};

export function PaymentInstrumentFilters({
  filter,
  kindFilter,
  statusCounts,
  totalCount,
  onFilterChange,
  onKindFilterChange,
}: Props) {
  const withCount = (label: string, count?: number) =>
    count == null ? label : `${label} (${count.toLocaleString("tr-TR")})`;
  const statuses = (Object.keys(statusText) as Status[]).filter(
    (value) => !statusCounts || value === filter || (statusCounts[value] ?? 0) > 0,
  );
  return (
    <>
      <label className="pi-filter-group">
        <span>Durum</span>
        <select
          value={filter}
          onChange={(event) => onFilterChange(event.target.value as StatusFilter)}
        >
          <option value="All">{withCount("Tümü", totalCount)}</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {withCount(statusText[value], statusCounts ? (statusCounts[value] ?? 0) : undefined)}
            </option>
          ))}
        </select>
      </label>
      <label className="pi-filter-group">
        <span>Tür</span>
        <select value={kindFilter} onChange={(event) => onKindFilterChange(event.target.value as KindFilter)}>
          <option value="All">Tümü</option>
          <option value="Check">Çek</option>
          <option value="PromissoryNote">Senet</option>
        </select>
      </label>
    </>
  );
}
