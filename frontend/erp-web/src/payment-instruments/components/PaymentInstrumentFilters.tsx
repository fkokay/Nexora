import { ListChipGroup } from "../../list-page/ListToolbar";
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
  return (
    <>
      <div className="pi-filter-group">
        <span>Durum</span>
        <ListChipGroup
          label="Duruma göre filtrele"
          value={filter}
          onChange={(value) => onFilterChange(value as StatusFilter)}
          hideEmpty={!!statusCounts}
          options={[
            { value: "All", label: "Tümü", count: totalCount },
            ...(Object.keys(statusText) as Status[]).map((value) => ({
              value,
              label: statusText[value],
              count: statusCounts ? (statusCounts[value] ?? 0) : undefined,
            })),
          ]}
        />
      </div>
      <div className="pi-filter-group">
        <span>Tür</span>
        <ListChipGroup
          label="Türe göre filtrele"
          value={kindFilter === "All" ? "" : kindFilter}
          allowClear
          onChange={(value) => onKindFilterChange((value || "All") as KindFilter)}
          options={[
            { value: "Check", label: "Çek" },
            { value: "PromissoryNote", label: "Senet" },
          ]}
        />
      </div>
    </>
  );
}
