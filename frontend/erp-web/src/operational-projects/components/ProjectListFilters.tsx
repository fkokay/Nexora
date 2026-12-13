import { ChevronDown, ChevronUp } from "lucide-react";
import { useId, useState } from "react";
import { ListToolbar } from "../../list-page/ListToolbar";

type Props = {
  en: boolean;
  search: string;
  statusFilter: string;
  taskFilter: string;
  overdueOnly: boolean;
  upcomingWithinDays: string;
  timeEntryDays: string;
  status: (value: string) => string;
  onSearch: (value: string) => void;
  onSearchApply: () => void;
  onStatus: (value: string) => void;
  onTask: (value: string) => void;
  onOverdue: (value: boolean) => void;
  onUpcoming: (value: string) => void;
  onTimeEntryDays: (value: string) => void;
  onRefresh: () => void;
  onClear: () => void;
};

export function ProjectListFilters({
  en, search, statusFilter, taskFilter, overdueOnly, upcomingWithinDays, timeEntryDays,
  status, onSearch, onSearchApply, onStatus, onTask, onOverdue, onUpcoming, onTimeEntryDays, onRefresh, onClear,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const moreId = useId();
  const extraCount = [taskFilter, overdueOnly, upcomingWithinDays, timeEntryDays].filter(Boolean).length;
  const active = Boolean(search.trim() || statusFilter || extraCount);
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <ListToolbar search={search} onSearchChange={onSearch} onSearchApply={onSearchApply}
      searchLabel={en ? "Search" : "Ara"} searchPlaceholder={en ? "Code or name" : "Kod veya ad"}
      onRefresh={onRefresh}
    >
      <label className="list-v2-filter op-project-filter">
        <span>{en ? "Status" : "Durum"}</span>
        <select value={statusFilter} onChange={(event) => onStatus(event.target.value)}>
          <option value="">{en ? "All" : "Tümü"}</option>
          {["Draft", "Active", "OnHold", "Completed", "Cancelled"].map((value) =>
            <option key={value} value={value}>{status(value)}</option>)}
        </select>
      </label>
      <button className="tenant-page-filter-more op-project-more-filters" type="button"
        aria-expanded={expanded} aria-controls={moreId} onClick={() => setExpanded((current) => !current)}>
        <Chevron size={14} aria-hidden="true" />
        {en ? "More filters" : "Daha fazla süzgeç"}{extraCount ? " (" + extraCount + ")" : ""}
      </button>
      <button type="button" className="tenant-page-filter-clear" disabled={!active} onClick={onClear}>
        {en ? "Clear" : "Temizle"}
      </button>
      <div id={moreId} className="op-project-secondary-filters" hidden={!expanded}
        role="group" aria-label={en ? "Additional project filters" : "Ek proje süzgeçleri"}>
        <label className="list-v2-filter op-project-filter">
          <span>{en ? "Tasks" : "Görevler"}</span>
          <select value={taskFilter} onChange={(event) => onTask(event.target.value)}>
            <option value="">{en ? "All tasks" : "Tüm görevler"}</option>
            <option value="has-open">{en ? "Has open tasks" : "Açık görevi olan"}</option>
            <option value="all-complete">{en ? "All tasks complete" : "Tüm görevleri tamamlanan"}</option>
            <option value="no-tasks">{en ? "No tasks" : "Görevi olmayan"}</option>
          </select>
        </label>
        <label className="list-v2-filter op-project-filter">
          <span>{en ? "Upcoming date" : "Yaklaşan tarih"}</span>
          <select value={upcomingWithinDays} onChange={(event) => onUpcoming(event.target.value)}>
            <option value="">{en ? "Any date" : "Tüm tarihler"}</option>
            <option value="30">{en ? "Next 30 days" : "Önümüzdeki 30 gün"}</option>
            <option value="90">{en ? "Next 90 days" : "Önümüzdeki 90 gün"}</option>
            <option value="365">{en ? "Next year" : "Önümüzdeki 365 gün"}</option>
          </select>
        </label>
        <label className="list-v2-filter op-project-filter">
          <span>{en ? "Time records" : "Süre kayıtları"}</span>
          <select value={timeEntryDays} onChange={(event) => onTimeEntryDays(event.target.value)}>
            <option value="">{en ? "Any time" : "Tüm dönemler"}</option>
            <option value="7">{en ? "Last 7 days" : "Son 7 gün"}</option>
            <option value="30">{en ? "Last 30 days" : "Son 30 gün"}</option>
            <option value="90">{en ? "Last 90 days" : "Son 90 gün"}</option>
          </select>
        </label>
        <label className="op-project-overdue-filter">
          <input type="checkbox" className="nx-check" checked={overdueOnly}
            onChange={(event) => onOverdue(event.target.checked)} />
          <span>{en ? "Overdue tasks only" : "Yalnız geciken görevi olanlar"}</span>
        </label>
      </div>
    </ListToolbar>
  );
}
