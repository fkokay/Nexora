import { NativeSelectEmptyOption } from "../design/NativeSelectEmptyOption";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DateInput } from "./DateInput";
import { Search } from "lucide-react";
import "../list-page/list-page-v2.css";
import { SearchableSelect } from "./SearchableSelect";
import { WorkspaceFilterSelect } from "./WorkspaceFilterSelect";
import { FilterOverflow, FilterOverflowRow } from "./FilterOverflow";
import { filterChips, fitFilters, isEmptyFilterValue, isRange, type FilterBarValues, type FilterValue, type ResolvedFilter } from "./filterBarModel";

const TOGGLE_CHOICES = [{ value: "yes", label: "Evet" }, { value: "no", label: "Hayır" }] as const;

/**
 * Süzgeç alanı (taslak 14): eski Stok Kartları süzgeç satırı gibi tek satır — arama kutusu, satırdaki süzgeçler ve fazlası
 * "＋ Daha fazla süzgeç (n)" açılır panelinde; etkin değerler satırdaki Temizle düğmesiyle sıfırlanır. Form kartının tek satır
 * diziliminin sınıflarını (`list-v2-*`) kullanır, böylece aynı görünür.
 */
export function FilterBar({ search, values, filters, style, searchInputId, onSearch, onChange, onClearAll, placement = "bar", toggleAsSelect = false, renderField }: {
  search: { placeholder: string; hint: string } | null;
  /** Arama kutusunun sabit kimliği (İşlem Çubuğu'nun Filtre komutu odaklanır); verilmezse üretilir. */
  searchInputId?: string;
  placement?: "bar" | "sidebar";
  toggleAsSelect?: boolean;
  renderField?: (filter: ResolvedFilter, id: string, value: string, change: (value?: string) => void) => ReactNode;
  values: FilterBarValues; filters: ResolvedFilter[]; style: CSSProperties;
  onSearch: (text: string) => void;
  onChange: (key: string, value: FilterValue | undefined) => void;
  onClearAll: () => void;
}) {
  const baseId = useId();
  const sidebar = placement === "sidebar";
  const [moreOpen, setMoreOpen] = useState(false);
  const [fitCount, setFitCount] = useState<number | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const searchCellRef = useRef<HTMLDivElement>(null);
  const clearCellRef = useRef<HTMLDivElement>(null);
  const moreProbeRef = useRef<HTMLDivElement>(null);
  const filterCells = useRef(new Map<string, HTMLDivElement>());
  const filterWidths = useRef(new Map<string, number>());
  const row = filters.filter((filter) => filter.place === "row");
  const staticMore = filters.filter((filter) => filter.place === "more");
  const visibleRow = sidebar ? filters : fitCount === null ? row : row.slice(0, fitCount);
  const more = [...staticMore, ...row.slice(visibleRow.length)];
  const chips = filterChips(filters, values);
  const hasActiveValues = values.search.trim() !== "" || filters.some((filter) => !isEmptyFilterValue(values.values[filter.key]));
  useEffect(() => {
    if (sidebar) return;
    const container = rowRef.current;
    if (!container) return;
    const measure = () => {
      const available = container.clientWidth || container.getBoundingClientRect().width;
      const getWidth = (element: HTMLElement | null | undefined) => element ? (element.getBoundingClientRect().width || element.offsetWidth) : 0;
      const widths = row.map((filter) => {
        const width = getWidth(filterCells.current.get(filter.key));
        if (width > 0) filterWidths.current.set(filter.key, width);
        return width || filterWidths.current.get(filter.key) || 0;
      });
      // jsdom has no layout. Keep its established all-visible behavior until real widths exist.
      if (available <= 0 || widths.some((width) => width <= 0)) { setFitCount(row.length); return; }
      const style = getComputedStyle(container);
      const gap = Number.parseFloat(style.columnGap || style.gap) || 0;
      const fixedWidths = getWidth(searchCellRef.current) + getWidth(clearCellRef.current) + getWidth(moreRef.current ?? moreProbeRef.current);
      const fixedCount = (search ? 1 : 0) + 2; // search (if present), more, clear
      const reserved = fixedWidths + gap * (fixedCount - 1);
      setFitCount(fitFilters(widths.map((width) => width + gap), available, reserved));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    for (const cell of filterCells.current.values()) observer.observe(cell);
    if (searchCellRef.current) observer.observe(searchCellRef.current);
    if (clearCellRef.current) observer.observe(clearCellRef.current);
    if (moreRef.current) observer.observe(moreRef.current);
    if (moreProbeRef.current) observer.observe(moreProbeRef.current);
    return () => observer.disconnect();
  }, [filters, row.length, search, sidebar]);
  const field = (filter: ResolvedFilter, inPopover: boolean) => {
    const id = `${baseId}-${filter.key}`;
    const value = values.values[filter.key];
    const text = typeof value === "string" ? value : "";
    const custom = renderField?.(filter, id, text, (next) => onChange(filter.key, next));
    if (custom !== undefined) return custom;
    if (filter.kind === "toggle") {
      const active = value === true;
      if (sidebar && toggleAsSelect) {
        return <WorkspaceFilterSelect id={id} label={filter.label} value={active ? "yes" : "no"}
          choices={TOGGLE_CHOICES} placeholder="Hayır" clearable={false}
          onChange={(next) => onChange(filter.key, next === "yes" ? true : undefined)} />;
      }
      return <div className="tenant-page-input tenant-page-input-checkbox">
        <label htmlFor={id} className={`tenant-page-filter-toggle${active ? " is-active" : ""}`}>
          <input id={id} type="checkbox" checked={active} onChange={(event) => onChange(filter.key, event.target.checked || undefined)} /><span>{filter.label}</span>
        </label>
      </div>;
    }
    if (filter.kind === "range" || filter.kind === "date") {
      const range = isRange(value) ? value : { min: "", max: "" };
      const type = filter.kind === "date" ? "date" : "number";
      const set = (bound: "min" | "max", next: string) => {
        const updated = { ...range, [bound]: next };
        onChange(filter.key, updated.min === "" && updated.max === "" ? undefined : updated);
      };
      return <div className="tenant-page-input tenant-page-filter-range" role="group" aria-label={filter.label}>
        {!inPopover && <span className="tenant-page-filter-range-label">{filter.label}</span>}
        {filter.kind === "date" ? <>
          <DateInput aria-label={`${filter.label} başlangıç`} placeholder="başlangıç" value={range.min} onChange={(iso) => set("min", iso)} />
          <DateInput aria-label={`${filter.label} bitiş`} placeholder="bitiş" value={range.max} onChange={(iso) => set("max", iso)} />
        </> : <>
          <input type={type} aria-label={`${filter.label} en az`} placeholder="en az" value={range.min} onChange={(event) => set("min", event.target.value)} />
          <input type={type} aria-label={`${filter.label} en çok`} placeholder="en çok" value={range.max} onChange={(event) => set("max", event.target.value)} />
        </>}
      </div>;
    }
    if (filter.kind === "select" && filter.searchable) {
      // Aranabilir seçim (`searchable` bayrağı): yazarak süzülen açılır liste; "Tümü" boş değerdir.
      return <div className="tenant-page-input tenant-page-input-lookup tenant-page-filter-searchable">
        <SearchableSelect inputId={id} label={inPopover ? "" : filter.label} ariaLabel={filter.label} value={text} choices={filter.choices} emptyLabel={filter.key === "stockItemId" ? "Stok seçin" : "Tümü"}
          onChange={(next) => onChange(filter.key, next || undefined)} />
      </div>;
    }
    if (sidebar && filter.kind === "select" && !filter.chips) {
      return <WorkspaceFilterSelect id={id} label={filter.label} value={text} choices={filter.choices}
        placeholder={filter.key === "stockItemId" ? "Stok seçin" : "Tümü"}
        onChange={(next) => onChange(filter.key, next || undefined)} />;
    }
    if (filter.kind === "select" && filter.chips && !inPopover) {
      return <div className="list-v2-chips" role="group" aria-label={filter.label}>
        {[{ value: "", label: "Tümü" }, ...filter.choices].map((choice) => <button key={choice.value} type="button"
          className={`list-v2-chip${text === choice.value ? " is-active" : ""}`} aria-pressed={text === choice.value}
          onClick={() => onChange(filter.key, choice.value || undefined)}>{choice.label}</button>)}
      </div>;
    }
    if (filter.kind === "select") {
      const orphan = text !== "" && !filter.choices.some((choice) => choice.value === text);
      return <div className="tenant-page-input tenant-page-input-select">
        <label htmlFor={id} className="list-v2-filter">{!inPopover && <span>{filter.label}</span>}
          <select id={id} aria-label={inPopover ? filter.label : undefined} value={text} onChange={(event) => onChange(filter.key, event.target.value || undefined)}>
            {filter.key === "stockItemId" ? <NativeSelectEmptyOption value={text}>Stok seçin</NativeSelectEmptyOption> : <option value="">Tümü</option>}
            {filter.choices.map((choice, index) => <option key={`${index}-${choice.value}`} value={choice.value}>{choice.label}</option>)}
            {orphan && <option value={text}>{text}</option>}
          </select>
        </label>
      </div>;
    }
    return <div className="tenant-page-input tenant-page-filter-text">
      <label htmlFor={id} className="list-v2-filter">{!inPopover && <span>{filter.label}</span>}
        <input id={id} type="text" aria-label={inPopover ? filter.label : undefined} placeholder="içerir" value={text} onChange={(event) => onChange(filter.key, event.target.value || undefined)} />
      </label>
    </div>;
  };
  const hintId = `${baseId}-hint`;
  const searchId = searchInputId || `${baseId}-search`;
  return <section className={`tenant-page-block tenant-page-form-card is-inline list-v2 tenant-page-filter-bar nx-filter-panel${sidebar ? " is-sidebar" : ""}`} style={style} aria-label="Süzgeçler">
    <div ref={rowRef} className="tenant-page-form-card-grid is-inline list-v2-toolbar tenant-page-filter-row">
      {!sidebar && search && <div ref={searchCellRef} className="tenant-page-form-card-cell tenant-page-filter-search">
        <div className="tenant-page-input tenant-page-input-text">
          <label htmlFor={searchId} className="list-v2-search" title={search.hint || undefined}><Search size={16} aria-hidden="true" /><span>Ara</span>
            <input id={searchId} type="text" placeholder={search.placeholder} value={values.search} aria-describedby={search.hint ? hintId : undefined}
              onChange={(event) => onSearch(event.target.value)} />
          </label>
          {search.hint && <span id={hintId} className="tenant-page-filter-hint">{search.hint}</span>}
        </div>
      </div>}
      {visibleRow.map((filter) => <div key={filter.key} ref={(element) => { if (element) filterCells.current.set(filter.key, element); else { const old = filterCells.current.get(filter.key); if (old) { const width = old.getBoundingClientRect().width || old.offsetWidth; if (width > 0) filterWidths.current.set(filter.key, width); } filterCells.current.delete(filter.key); } }} className="tenant-page-form-card-cell">{field(filter, false)}</div>)}
      {!sidebar && <FilterOverflow count={more.length} open={moreOpen} onToggle={() => setMoreOpen((open) => !open)}
        onDismiss={() => setMoreOpen(false)} anchorRef={moreRef} keepOpenFrom={clearCellRef}>
        {more.map((filter) => <FilterOverflowRow key={filter.key} label={filter.kind === "toggle" ? undefined : filter.label}>
          {field(filter, true)}
        </FilterOverflowRow>)}
      </FilterOverflow>}
      {!sidebar && <div ref={clearCellRef} className="tenant-page-form-card-cell tenant-page-filter-clear-cell">
        <button type="button" className="tenant-page-filter-clear" disabled={!hasActiveValues} onClick={() => { onClearAll(); setMoreOpen(false); }}>Temizle</button>
      </div>}
    </div>
    {!sidebar && <div ref={moreProbeRef} className="tenant-page-filter-more-probe" aria-hidden="true"><button type="button" className="tenant-page-filter-more">＋ Daha fazla süzgeç (0)</button></div>}
    {!sidebar && chips.length > 0 && <div className="tenant-page-chips tenant-page-filter-chips" role="group" aria-label="Etkin süzgeçler">
      {chips.map((chip) => <span className="tenant-page-chip" key={chip.key}>
        {chip.text ? <><span className="tenant-page-chip-label">{chip.label}:</span><strong>{chip.text}</strong></> : <strong>{chip.label}</strong>}
        <button type="button" aria-label={`${chip.label} süzgecini kaldır`} onClick={() => onChange(chip.key, undefined)}>✕</button>
      </span>)}
    </div>}
  </section>;
}
