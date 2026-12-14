import type { ReactNode } from "react";
import { ListChipGroup, ListToolbar } from "../../list-page/ListToolbar";
import { stages, stageLabels } from "../types";

/** Opportunity counts for the current search text, per stage; `total` ignores the stage. */
export type CrmStageCounts = { total: number; byStage: Record<string, number> };

type Props = {
  filterReset?: { label?: string; enabled: boolean; run: () => void };
  search: string;
  filter: string;
  onSearchChange: (value: string) => void;
  onSearchApply: () => void;
  onFilterChange: (value: string) => void;
  onRefresh: () => void;
  /** Counts shown on the stage chips; null while loading or unavailable. */
  counts?: CrmStageCounts | null;
  /** Receives the element where the grid's own tools (columns, export…) are rendered. */
  toolsSlotRef?: (element: HTMLDivElement | null) => void;
  /** Extra toolbar controls after the chips (the detail panel toggle). */
  children?: ReactNode;
};

export function CrmOpportunityFilters({
  search,
  filter,
  onSearchChange,
  onSearchApply,
  onFilterChange,
  onRefresh,
  filterReset,
  counts = null,
  toolsSlotRef,
  children,
}: Props) {
  return (
    <ListToolbar
      search={search}
      onSearchChange={onSearchChange}
      onSearchApply={onSearchApply}
      searchLabel="Fırsatlarda ara"
      searchPlaceholder="Kod, fırsat veya müşteri ara"
      toolsSlotRef={toolsSlotRef}
      onRefresh={onRefresh}
      filterReset={filterReset}
    >
      <ListChipGroup
        label="Aşamaya göre filtrele"
        value={filter}
        onChange={onFilterChange}
        options={[
          { value: "", label: "Tümü", count: counts?.total },
          ...stages.map((stage) => ({
            value: stage as string,
            label: stageLabels[stage],
            count: counts?.byStage[stage],
          })),
        ]}
      />
      {children}
    </ListToolbar>
  );
}
