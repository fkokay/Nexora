import type { CSSProperties } from "react";

export type WeeklyMinutes = Record<string, number>;
export const WEEK_DAYS = [
  ["Monday", "Pzt"], ["Tuesday", "Sal"], ["Wednesday", "Çar"], ["Thursday", "Per"],
  ["Friday", "Cum"], ["Saturday", "Cmt"], ["Sunday", "Paz"],
] as const;

const parse = (value: string): WeeklyMinutes => {
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return Object.fromEntries(WEEK_DAYS.map(([key]) => [key, Math.max(0, Math.min(1440, Number(parsed[key]) || 0))]));
  } catch { return Object.fromEntries(WEEK_DAYS.map(([key]) => [key, 0])); }
};
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const hours = (minutes: number) => minutes ? `${Number((minutes / 60).toLocaleString("tr-TR", { maximumFractionDigits: 1 }))} sa` : "—";

export function WeeklySchedule({ value, mode = "display", onChange, style, workplaceCreate = false }: {
  value: string; mode?: "display" | "edit"; onChange?: (json: string) => void; style?: CSSProperties; workplaceCreate?: boolean;
}) {
  const minutes = parse(value);
  const total = Object.values(minutes).reduce((sum, n) => sum + n, 0);
  const editTitle = workplaceCreate ? "Haftalık çalışma süresi" : "Haftalık çalışma saatleri";
  if (mode === "edit") return <section className="tenant-page-block tenant-weekly-schedule-edit" style={style} aria-label={editTitle}>
    <h3>{editTitle}</h3>
    {workplaceCreate && <p className="workplace-calendar-duration-hint">Günlük süre (ss:dd)</p>}
    <div className="tenant-weekly-schedule-days">{WEEK_DAYS.map(([key, label]) => <label key={key}>{label}
      <input type="time" aria-label={label} value={clock(minutes[key])} onChange={(event) => {
        const [hour, minute] = event.target.value.split(":").map(Number);
        onChange?.(JSON.stringify({ ...minutes, [key]: hour * 60 + minute }));
      }} />
    </label>)}</div>
    <div className="tenant-weekly-schedule-shortcuts"><button type="button" className="tenant-page-button is-secondary" onClick={() => onChange?.(JSON.stringify(Object.fromEntries(WEEK_DAYS.map(([key], i) => [key, i < 5 ? 540 : 0]))))}>Hafta içi 09:00 doldur</button></div>
    <footer className="tenant-weekly-schedule-footer"><strong>{workplaceCreate ? "Haftalık toplam" : "Toplam"} {hours(total)}</strong></footer>
  </section>;
  const max = Math.max(1, ...Object.values(minutes));
  return <section className="tenant-weekly-schedule" style={style} aria-label="Haftalık çalışma saatleri">
    <div className="tenant-weekly-schedule-days">{WEEK_DAYS.map(([key, label]) => <div className="tenant-weekly-schedule-day" key={key}>
      <span>{label}</span><div className="tenant-weekly-schedule-track"><i style={{ height: `${Math.max(minutes[key] ? 5 : 0, minutes[key] / max * 100)}%` }} /></div><strong>{hours(minutes[key])}</strong>
    </div>)}</div><strong>Toplam {hours(total)}</strong>
  </section>;
}
