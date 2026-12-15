import { FilterCountBadge } from "./FilterCountBadge";

/** Visual face of a leading filter toggle. The button still fills its whole grid column. */
export function WorkspaceFilterGlyph({ count }: { count?: number }) {
  return <span className="list-workspace-filter-face" aria-hidden="true">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1" strokeLinejoin="round">
      <path d="M3.3 1.5h9.4A1.5 1.5 0 0 1 14.2 3v.6c0 .39-.15.77-.4 1.06l-3.92 4.37a.9.9 0 0 0-.22.47l-.35 2.71a.9.9 0 0 1-.39.62l-1.47.99a.62.62 0 0 1-.96-.44l-.46-3.85a.9.9 0 0 0-.22-.5L2.2 4.66a1.61 1.61 0 0 1-.4-1.06V3a1.5 1.5 0 0 1 1.5-1.5Z" />
    </svg>
    <FilterCountBadge count={count} />
  </span>;
}
