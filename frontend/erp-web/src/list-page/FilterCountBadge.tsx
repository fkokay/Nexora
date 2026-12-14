import "./filter-count-badge.css";

/** One logical, non-default filter counts once; header search is not a filter. */
export const countActiveFilters = (...criteria: boolean[]) => criteria.filter(Boolean).length;

export function filterCountDescription(count = 0, locale: "tr" | "en" = "tr") {
  if (count <= 0) return undefined;
  return locale === "en" ? `${count} active filter${count === 1 ? "" : "s"}` : `${count} etkin filtre`;
}

export function FilterCountBadge({ count = 0 }: { count?: number }) {
  return count > 0 ? <span className="nx-filter-count-badge" aria-hidden="true">{count}</span> : null;
}
