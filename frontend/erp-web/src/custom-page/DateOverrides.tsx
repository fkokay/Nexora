import type { CSSProperties } from "react";

export type DateOverride = { date: string; expectedMinutes: number; note?: string };
const parse = (value: string): DateOverride[] => { try { const rows = JSON.parse(value); return Array.isArray(rows) ? rows.filter((row) => row && typeof row.date === "string").map((row) => ({ date: row.date, expectedMinutes: Number(row.expectedMinutes) || 0, ...(typeof row.note === "string" ? { note: row.note } : {}) })) : []; } catch { return []; } };
const serialize = (rows: DateOverride[]) => JSON.stringify(rows);
const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const minutes = (value: string) => { const [h, m] = value.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const hours = (value: number) => value ? `${(value / 60).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sa` : "—";

export function DateOverrides({ value, mode = "display", onChange, weeklyValue = "{}", style, workplaceCreate = false }: { value: string; mode?: "display" | "edit"; onChange?: (json: string) => void; weeklyValue?: string; style?: CSSProperties; workplaceCreate?: boolean }) {
  const rows = parse(value);
  if (mode === "display") return <section className="tenant-page-block" style={style}><h3>Tarih istisnaları ({rows.length})</h3>{rows.length ? <div className="tenant-page-table-scroll"><table className="tenant-page-data-grid"><thead><tr><th>Tarih</th><th>Açıklama</th><th>Süre</th></tr></thead><tbody>{rows.map((row, i) => <tr key={`${row.date}-${i}`}><td>{row.date}</td><td>{row.note || "—"}</td><td>{hours(row.expectedMinutes)}</td></tr>)}</tbody></table></div> : <p>İstisna yok.</p>}</section>;
  let total = 0; try { total = Object.values(JSON.parse(weeklyValue) as Record<string, number>).reduce((a, b) => a + (Number(b) || 0), 0); } catch { /* empty schedule */ }
  const update = (next: DateOverride[]) => onChange?.(serialize(next));
  const add = <button type="button" className="tenant-page-button is-secondary" onClick={() => update([...rows, { date: "", expectedMinutes: 0, note: "" }])}>
    {workplaceCreate && <span aria-hidden="true">+</span>} Satır ekle
  </button>;
  return <section className={`tenant-page-block${workplaceCreate ? " workplace-calendar-exceptions" : ""}`} style={style}>
    {workplaceCreate ? <header className="workplace-calendar-exceptions-head"><h3>Tarih istisnaları</h3>{rows.length > 0 && <small>{rows.length} istisna</small>}{add}</header> : <h3>Tarih istisnaları</h3>}
    <div className="tenant-page-table-scroll"><table className="tenant-page-data-grid"><thead><tr><th>Tarih</th><th>Açıklama</th><th>Süre</th>{(!workplaceCreate || rows.length > 0) && <th aria-label="Satır işlemleri" />}</tr></thead><tbody>
    {rows.length === 0 && <tr><td colSpan={workplaceCreate ? 3 : 4} className="tenant-date-overrides-empty">Henüz istisna yok</td></tr>}
    {rows.map((row, i) => <tr key={`${row.date}-${i}`}>
      <td><input className="tenant-date-override-input" aria-label={`Tarih (satır ${i + 1})`} type="date" value={row.date} onChange={(e) => update(rows.map((x, n) => n === i ? { ...x, date: e.target.value } : x))} /></td>
      <td><input className="tenant-date-override-input" aria-label={`Açıklama (satır ${i + 1})`} maxLength={100} value={row.note || ""} onChange={(e) => update(rows.map((x, n) => n === i ? { ...x, note: e.target.value } : x))} /></td>
      <td><input className="tenant-date-override-input" aria-label={`Süre (satır ${i + 1})`} type="time" value={time(row.expectedMinutes)} onChange={(e) => update(rows.map((x, n) => n === i ? { ...x, expectedMinutes: minutes(e.target.value) } : x))} /></td>
      <td><button type="button" className="tenant-page-row-action" aria-label={`İstisnayı sil ${i + 1}`} onClick={() => update(rows.filter((_, n) => n !== i))}>Sil</button></td>
    </tr>)}
  </tbody></table></div>
  {!workplaceCreate && <><div className="tenant-page-grid-footer">{add}</div><footer className="tenant-date-overrides-summary">Haftalık toplam {hours(total)} · {rows.length} istisna</footer></>}
  </section>;
}
