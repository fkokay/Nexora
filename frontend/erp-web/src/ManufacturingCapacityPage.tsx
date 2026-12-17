import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertTriangle, CalendarDays, Clock3 } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import type { SummaryCard } from "./list-page/ListSummaryCards";
import { ManufacturingListGrid } from "./manufacturing/ManufacturingListGrid";
import "./manufacturing-capacity.css";

type Day = { date: string; availableMinutes: number; allocatedMinutes: number; utilizationPercent: number | null };
type Center = { id: string; code: string; name: string; isActive: boolean; days: Day[] };
type Allocation = { date: string; workCenterId: string; minutes: number; startMinuteOfDay: number; endMinuteOfDay: number; orderId: string; orderCode: string; productName: string; operationSequence: number; operationStatus: string };
type Payload = { from: string; to: string; workCenters: Center[]; allocations: Allocation[] };
type Selection = { centerId: string; date: string };
type LoadedCapacity = { from: string; to: string; centerId: string; token: string; payload: Payload };
type Props = { token: string; onNavigate: (page: "manufacturing-work-centers" | "manufacturing-orders") => void };

const localDate = (date: Date) => `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const today = () => localDate(new Date());
function endOfRange(from: string, days: number) {
  const date = new Date(`${from}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return "";
  date.setDate(date.getDate() + days - 1);
  return localDate(date);
}
type RangeMode = 7 | 14 | 28 | "month";
function monthBounds(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith("0000")) return null;
  const first = month + "-01";
  const lastDay = new Date(first + "T12:00:00");
  lastDay.setMonth(lastDay.getMonth() + 1, 0);
  return { from: first, to: localDate(lastDay), days: lastDay.getDate() };
}
const dayName = (date: string) => new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(new Date(`${date}T12:00:00`));
const dateLabel = (date: string) => new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit" }).format(new Date(`${date}T12:00:00`));
const timeLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const number = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 1 });

export default function ManufacturingCapacityPage({ token, onNavigate }: Props) {
  const [from, setFrom] = useState(today);
  const [mode, setMode] = useState<RangeMode>(14);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [centerId, setCenterId] = useState("");
  const [loaded, setLoaded] = useState<LoadedCapacity | null>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const bounds = mode === "month" ? monthBounds(month) : { from, to: endOfRange(from, mode), days: mode };
  const rangeFrom = bounds?.from ?? "";
  const to = bounds?.to ?? "";
  const rangeDays = bounds?.days ?? 0;
  const inFilter = useCallback((cell: Selection) =>
    Boolean(to) && cell.date >= rangeFrom && cell.date <= to && (!centerId || cell.centerId === centerId), [rangeFrom, to, centerId]);
  useEffect(() => {
    setSelected((current) => current && inFilter(current) ? current : null);
  }, [inFilter]);
  const load = useCallback(async () => {
    request.current?.abort();
    if (!to) {
      setLoading(false);
      setError("");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError("");
    const query = new URLSearchParams({ from: rangeFrom, to }); if (centerId) query.set("workCenterId", centerId);
    try {
      const response = await authenticatedFetch(`/api/manufacturing/capacity-load?${query}`, token, { signal: controller.signal });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? `Kapasite yükü alınamadı (${response.status}).`);
      const result = await response.json() as Payload;
      if (controller.signal.aborted) return;
      setLoaded({ from: rangeFrom, to, centerId, token, payload: result });
      setSelected((current) => current && result.workCenters.some((center) =>
        center.id === current.centerId && center.days.some((day) => day.date === current.date)) ? current : null);
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [token, rangeFrom, to, centerId]);
  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);
  const data = loaded?.token === token ? loaded.payload : null;
  // Do not display an older result under a pending or failed filter change.
  const displayed = loaded?.from === rangeFrom && loaded.to === to && loaded.centerId === centerId ? data : null;
  const dates = displayed?.workCenters[0]?.days ?? [];
  const sums = useMemo(() => {
    const cells = displayed?.workCenters.flatMap((center) => center.days) ?? [];
    const available = cells.reduce((sum, x) => sum + x.availableMinutes, 0);
    const allocated = cells.reduce((sum, x) => sum + x.allocatedMinutes, 0);
    return { available, allocated, utilization: available ? allocated * 100 / available : 0,
      overloaded: cells.filter((x) => x.utilizationPercent != null && x.utilizationPercent >= 100).length };
  }, [displayed]);
  const selectedCenter = selected && inFilter(selected) && displayed?.workCenters.find((center) =>
    center.id === selected.centerId && center.days.some((day) => day.date === selected.date));
  const visibleSelection = selectedCenter ? selected : null;
  const selectedAllocations = visibleSelection ? (displayed?.allocations ?? []).filter((x) =>
    x.workCenterId === visibleSelection.centerId && x.date === visibleSelection.date) : [];
  const emptyDetail = loading ? "Tahsisler güncelleniyor…"
    : !displayed ? "Seçili aralığın kapasite verisi henüz gösterilemiyor."
    : visibleSelection ? "Seçili iş merkezi ve günde çizelgelenmiş operasyon yok."
      : displayed.allocations.length ? "Tahsisleri görmek için tablodan bir iş merkezi ve gün seçin."
        : "Bu tarih aralığında çizelgelenmiş operasyon yok.";
  const cards: SummaryCard[] = [
    { id: "available", label: "Kullanılabilir", value: displayed ? number(sums.available) : "—", icon: CalendarDays, hint: "dakika" },
    { id: "allocated", label: "Tahsis", value: displayed ? number(sums.allocated) : "—", icon: Clock3, hint: "dakika" },
    { id: "utilization", label: "Ortalama doluluk", value: displayed?.workCenters.length ? `%${number(sums.utilization)}` : "—", icon: Activity },
    { id: "overloaded", label: "Aşırı yüklü gün", value: displayed ? number(sums.overloaded) : "—", icon: AlertTriangle, tone: sums.overloaded ? "bad" : "ok" },
  ];
  const utilizationClass = (percent: number | null) => percent == null ? "is-closed" : percent >= 100 ? "is-danger" : percent >= 70 ? "is-warning" : "is-neutral";
  return <div className="manufacturing-page manufacturing-workbench list-v2 manufacturing-capacity">
    <PageCommandsSlot commands={{ refresh: loading ? { disabledReason: "Yükleniyor" } : { run: () => void load() } }} />
    <ListPageHeader listTitle={false} title="Kapasite yükleme" count={displayed?.workCenters.length ?? null} countLabel={`iş merkezi · ${dates.length || rangeDays} gün`} />
    <ListSummaryCards cards={cards}/>
    <div className="mcap-toolbar nx-filter-panel" role="group" aria-label="Kapasite süzgeçleri">
      <label className="mcap-filter">Aralık <select aria-label="Tarih aralığı" value={mode} onChange={(e) => {
        const value = e.target.value;
        if (value === "month") {
          setMonth(from.slice(0, 7) || today().slice(0, 7));
          setMode("month");
        } else if (value === "7" || value === "14" || value === "28") {
          setMode(Number(value) as Exclude<RangeMode, "month">);
        }
      }}>{[7,14,28].map((n)=><option key={n} value={n}>{n} gün</option>)}<option value="month">Takvim ayı</option></select></label>
      {mode === "month"
        ? <label className="mcap-filter">Ay <input aria-label="Takvim ayı" type="month" min="0001-01" max="9999-12" value={month} onChange={(e) => setMonth(e.target.value)}/></label>
        : <label className="mcap-filter">Başlangıç <input aria-label="Başlangıç tarihi" type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label>}
      <label className="mcap-filter">İş merkezi <select aria-label="İş merkezi" value={centerId} onChange={(e) => setCenterId(e.target.value)}><option value="">Tümü</option>{(data?.workCenters ?? []).map((x)=><option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></label>
    </div>
    {error && <div role="alert" className="mcap-error">{error}</div>}
    {!to && mode === "month" && <p className="mcap-detail-status" role="status">Kapasiteyi görmek için bir takvim ayı seçin.</p>}
    {displayed && displayed.workCenters.length === 0 ? <div className="mcap-empty"><p>Önce iş merkezi tanımlayın.</p><button type="button" className="primary small-button" onClick={() => onNavigate("manufacturing-work-centers")}>İş merkezlerine git</button></div> : to && data && <>
      {displayed && <section className="mcap-grid-wrap" aria-label="Günlük kapasite tablosu">
        <table className="mcap-grid"><thead><tr><th className="mcap-sticky">İş merkezi</th>{dates.map((day)=><th key={day.date} className={new Date(`${day.date}T12:00:00`).getDay() % 6 === 0 ? "is-weekend" : ""}><span>{dateLabel(day.date)}</span><small>{dayName(day.date)}</small></th>)}</tr></thead>
          <tbody>{displayed.workCenters.map((center)=><tr key={center.id}><th className="mcap-sticky"><b>{center.code}</b><small>{center.name}{!center.isActive ? " · Pasif" : ""}</small></th>{center.days.map((day)=><td key={day.date}><button type="button" aria-label={`${center.code} ${day.date}, ${number(day.allocatedMinutes)} / ${day.availableMinutes} dakika`} aria-pressed={visibleSelection?.centerId === center.id && visibleSelection.date === day.date} className={`mcap-cell ${utilizationClass(day.utilizationPercent)}${visibleSelection?.centerId === center.id && visibleSelection.date === day.date ? " is-selected" : ""}`} onClick={() => { const cell = {centerId:center.id,date:day.date}; if (inFilter(cell)) setSelected(cell); }}><span>{day.availableMinutes === 0 ? "Kapalı" : `${number(day.allocatedMinutes)} / ${day.availableMinutes} dk`}</span>{day.utilizationPercent != null && <small>%{number(day.utilizationPercent)}</small>}</button></td>)}</tr>)}</tbody>
        </table>
      </section>}
      <section className="mcap-details" aria-label="Günlük tahsisler" aria-busy={loading}>
        <h2>{visibleSelection && selectedCenter ? `${selectedCenter.code} · ${visibleSelection.date} tahsisleri` : "Tahsis ayrıntıları"}</h2>
        {selectedAllocations.length ? <ManufacturingListGrid gridId="manufacturing-capacity-allocations" label="Günlük tahsis kayıtları"
          widths={[112,122,188,96,90,125]}
          page={{page:1,pageSize:selectedAllocations.length,total:selectedAllocations.length}} loading={loading}>
          <thead><tr><th>Saat</th><th>Emir</th><th>Mamul</th><th className="nx-num">Operasyon</th><th className="nx-num">Dakika</th><th>Durum</th></tr></thead>
          <tbody>{selectedAllocations.map(x=><tr key={`${x.orderId}-${x.operationSequence}-${x.startMinuteOfDay}`}>
            <td>{timeLabel(x.startMinuteOfDay)}–{timeLabel(x.endMinuteOfDay)}</td>
            <td><button type="button" className="mcap-order-link" onClick={()=>onNavigate("manufacturing-orders")}>{x.orderCode}</button></td>
            <td>{x.productName}</td><td className="nx-num">{x.operationSequence}</td><td className="nx-num">{number(x.minutes)}</td><td>{x.operationStatus}</td>
          </tr>)}</tbody>
        </ManufacturingListGrid> : <p className="mcap-detail-status" role="status">{emptyDetail}</p>}
      </section>
    </>}
    {loading && <span className="mcap-loading" role="status">Yükleniyor…</span>}
  </div>;
}
