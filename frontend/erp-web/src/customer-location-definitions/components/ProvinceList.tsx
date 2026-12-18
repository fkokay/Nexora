import { useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { LocationFilters, type LocationStatusFilter } from "./LocationFilters";
import type { CustomerLocationProvinceView } from "../../erp-types";

export type ProvinceStatusFilter = LocationStatusFilter;

type Props = {
  provinces: CustomerLocationProvinceView[];
  totalCount: number;
  districtCounts: Map<number, number>;
  selectedProvinceId: number;
  selectedProvinceName?: string;
  loading: boolean;
  query: string;
  status: ProvinceStatusFilter;
  onQueryChange: (value: string) => void;
  onStatusChange: (value: ProvinceStatusFilter) => void;
  onSelect: (id: number) => void;
  onNew: () => void;
};

/** Left column: the provinces, searchable and filterable by status; a click shows the province's districts. */
export function ProvinceList({
  provinces,
  totalCount,
  districtCounts,
  selectedProvinceId,
  selectedProvinceName,
  loading,
  query,
  status,
  onQueryChange,
  onStatusChange,
  onSelect,
  onNew,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const mobileButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const select = (id: number) => {
    onSelect(id);
    if (expanded) {
      setExpanded(false);
      if (mobileButton.current?.getClientRects().length) mobileButton.current.focus();
    }
  };

  return (
    <section className="cld-section cld-provinces" aria-label="İller">
      <div className="cld-mobile-province">
        <div><small>Seçili il</small><strong>{selectedProvinceName || "İl seçilmedi"}</strong></div>
        <button ref={mobileButton} type="button" className="secondary small-button" aria-expanded={expanded} aria-controls={contentId}
          onClick={() => {
            setExpanded(!expanded);
            if (!expanded) requestAnimationFrame(() => panel.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus());
          }}>
          {expanded ? "İlleri gizle" : "İl değiştir"}
        </button>
      </div>
      <div ref={panel} id={contentId} className={expanded ? "cld-province-content is-open" : "cld-province-content"}>
      <header className="cld-section-head">
        <div className="cld-section-title">
          <h2 id="cld-provinces-title">İller</h2>
        </div>
        <button type="button" className="secondary small-button cld-head-action" onClick={onNew}>
          <Plus size={17} aria-hidden="true" /> Yeni il
        </button>
      </header>
      <LocationFilters query={query} status={status} searchLabel="İl ara" searchPlaceholder="İl adına göre ara" statusLabel="İl durumu" resetLabel="İl filtrelerini sıfırla"
        onQueryChange={onQueryChange} onStatusChange={onStatusChange} />
      <ul className="cld-province-list" aria-label="İl listesi">
        {provinces.map((item) => {
          const selected = item.id === selectedProvinceId;
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`cld-province${selected ? " is-selected" : ""}${item.isActive ? "" : " is-inactive"}`}
                aria-pressed={selected}
                onClick={() => select(item.id)}
              >
                <span className="cld-province-name">{item.name}</span>
                {!item.isActive && <span className="cld-tag is-off">Pasif</span>}
                <span className="cld-province-count" aria-label={`${districtCounts.get(item.id) ?? 0} ilçe`}>
                  {districtCounts.get(item.id) ?? 0}
                </span>
              </button>
            </li>
          );
        })}
        {!loading && provinces.length === 0 && (
          <li className="cld-empty">{totalCount ? "Aramanızla eşleşen il yok." : "Henüz il tanımı yok."}</li>
        )}
        {loading && provinces.length === 0 && <li className="cld-empty">İller yükleniyor…</li>}
      </ul>
      </div>
    </section>
  );
}
