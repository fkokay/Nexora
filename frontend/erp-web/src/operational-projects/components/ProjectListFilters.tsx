import { useId } from "react";
import { WorkspaceFilterSelect } from "../../custom-page/WorkspaceFilterSelect";

type Props = {
  en: boolean;
  statusFilter: string; taskFilter: string; overdueOnly: boolean; upcomingWithinDays: string; timeEntryDays: string;
  status: (value: string) => string;
  onStatus: (value: string) => void; onTask: (value: string) => void; onOverdue: (value: boolean) => void;
  onUpcoming: (value: string) => void; onTimeEntryDays: (value: string) => void;
};

const choice = (value: string, label: string) => ({ value, label });

/** Optional Projects filters use the same sidebar controls as the other workspace lists. */
export function ProjectListFilters(p: Props) {
  const id = useId();
  const tr = (turkish: string, english: string) => p.en ? english : turkish;
  return <>
    <WorkspaceFilterSelect id={id + "-status"} label={tr("Durum", "Status")} value={p.statusFilter}
      placeholder={tr("Tümü", "All")} onChange={p.onStatus}
      choices={["Draft", "Active", "OnHold", "Completed", "Cancelled"].map((value) => choice(value, p.status(value)))} />
    <WorkspaceFilterSelect id={id + "-tasks"} label={tr("Görevler", "Tasks")} value={p.taskFilter}
      placeholder={tr("Tüm görevler", "All tasks")} onChange={p.onTask}
      choices={[choice("has-open", tr("Açık görevi olan", "Has open tasks")),
        choice("all-complete", tr("Tüm görevleri tamamlanan", "All tasks complete")), choice("no-tasks", tr("Görevi olmayan", "No tasks"))]} />
    <WorkspaceFilterSelect id={id + "-upcoming"} label={tr("Yaklaşan tarih", "Upcoming date")} value={p.upcomingWithinDays}
      placeholder={tr("Tüm tarihler", "Any date")} onChange={p.onUpcoming}
      choices={[choice("30", tr("Önümüzdeki 30 gün", "Next 30 days")), choice("90", tr("Önümüzdeki 90 gün", "Next 90 days")),
        choice("365", tr("Önümüzdeki yıl", "Next year"))]} />
    <WorkspaceFilterSelect id={id + "-time"} label={tr("Süre kayıtları", "Time records")} value={p.timeEntryDays}
      placeholder={tr("Tüm dönemler", "Any time")} onChange={p.onTimeEntryDays}
      choices={["7", "30", "90"].map((days) => choice(days, tr("Son " + days + " gün", "Last " + days + " days")))} />
    <WorkspaceFilterSelect id={id + "-overdue"} label={tr("Yalnız geciken görevi olanlar", "Overdue tasks only")}
      value={String(p.overdueOnly)} placeholder={tr("Hayır", "No")} clearable={false}
      onChange={(value) => p.onOverdue(value === "true")}
      choices={[choice("true", tr("Evet", "Yes")), choice("false", tr("Hayır", "No"))]} />
  </>;
}
