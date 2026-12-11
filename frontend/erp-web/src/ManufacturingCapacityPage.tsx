import { useCallback, useEffect, useMemo, useState } from "react";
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
type Props = { token: string; onNavigate: (page: "manufacturing-work-centers" | "manufacturing-orders") => void };

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dayName = (date: string) => new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(new Date(`${date}T12:00:00`));
const dateLabel = (date: string) => new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit" }).format(new Date(`${date}T12:00:00`));
const timeLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const number = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 1 });

export default function ManufacturingCapacityPage({ token, onNavigate }: Props) {
  const [from, setFrom] = useState(today);
  const [days, setDays] = useState(14);
  const [centerId, setCenterId] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [selected, setSelected] = useState<{ centerId: string; date: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    const toDate = new Date(`${from}T12:00:00`); toDate.setDate(toDate.getDate() + days - 1);
    const to = `${toDate.getFullYear()}-${String(toDate.getMonth() + 1).padStart(2, "0")}-${String(toDate.getDate()).padStart(2, "0")}`;
    const query = new URLSearchParams({ from, to }); if (centerId) query.set("workCenterId", centerId);
    try {
      const response = await authenticatedFetch(`/api/manufacturing/capacity-load?${query}`, token);
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? `Kapasite yükü alınamadı (${response.status}).`);
      const result = await response.json() as Payload; setData(result);
      setSelected((current) => current && result.workCenters.some((x) => x.id === current.centerId) ? current : null);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [token, from, days, centerId]);
  useEffect(() => { void load(); }, [load]);
  const dates = useMemo(() => data?.workCenters[0]?.days ?? [], [data]);
  const sums = useMemo(() => {
    const cells = data?.workCenters.flatMap((center) => center.days) ?? [];
    const available = cells.reduce((sum, x) => sum + x.availableMinutes, 0);
    const allocated = cells.reduce((sum, x) => sum + x.allocatedMinutes, 0);
    return { available, allocated, utilization: available ? allocated * 100 / available : 0,
      overloaded: cells.filter((x) => x.utilizationPercent != null && x.utilizationPercent >= 100).length };
  }, [data]);
  const selectedCenter = selected && data?.workCenters.find((x) => x.id === selected.centerId);
  const selectedAllocations = selected ? (data?.allocations ?? []).filter((x) => x.workCenterId === selected.centerId && x.date === selected.date) : [];
  const cards: SummaryCard[] = [
    { id: "available", label: "Kullanılabilir", value: number(sums.available), icon: CalendarDays, hint: "dakika" },
    { id: "allocated", label: "Tahsis", value: number(sums.allocated), icon: Clock3, hint: "dakika" },
    { id: "utilization", label: "Ortalama doluluk", value: data?.workCenters.length ? `%${number(sums.utilization)}` : "—", icon: Activity },
    { id: "overloaded", label: "Aşırı yüklü gün", value: number(sums.overloaded), icon: AlertTriangle, tone: sums.overloaded ? "bad" : "ok" },
  ];
  const utilizationClass = (percent: number | null) => percent == null ? "is-closed" : percent >= 100 ? "is-danger" : percent >= 70 ? "is-warning" : "is-neutral";
  return <div className="manufacturing-page manufacturing-workbench list-v2 manufacturing-capacity">
    <PageCommandsSlot commands={{ refresh: loading ? { disabledReason: "Yükleniyor" } : { run: () => void load() } }} />
    <ListPageHeader title="Kapasite yükleme" count={data?.workCenters.length ?? null} countLabel={`iş merkezi · ${dates.length || days} gün`} />
    <ListSummaryCards cards={cards}/>
    <div className="mcap-toolbar nx-filter-panel" role="group" aria-label="Kapasite süzgeçleri">
      <label className="mcap-filter">Başlangıç <input aria-label="Başlangıç tarihi" type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label>
      <label className="mcap-filter">Gün <select aria-label="Gün sayısı" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7,14,28].map((n)=><option key={n} value={n}>{n} gün</option>)}</select></label>
      <label className="mcap-filter">İş merkezi <select aria-label="İş merkezi" value={centerId} onChange={(e) => setCenterId(e.target.value)}><option value="">Tümü</option>{(data?.workCenters ?? []).map((x)=><option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></label>
    </div>
    {error && <div role="alert" className="mcap-error">{error}</div>}
    {data && data.workCenters.length === 0 ? <div className="mcap-empty"><p>Önce iş merkezi tanımlayın.</p><button type="button" className="primary small-button" onClick={() => onNavigate("manufacturing-work-centers")}>İş merkezlerine git</button></div> : data && <>
      <section className="mcap-grid-wrap" aria-label="Günlük kapasite tablosu">
        <table className="mcap-grid"><thead><tr><th className="mcap-sticky">İş merkezi</th>{dates.map((day)=><th key={day.date} className={new Date(`${day.date}T12:00:00`).getDay() % 6 === 0 ? "is-weekend" : ""}><span>{dateLabel(day.date)}</span><small>{dayName(day.date)}</small></th>)}</tr></thead>
          <tbody>{data.workCenters.map((center)=><tr key={center.id}><th className="mcap-sticky"><b>{center.code}</b><small>{center.name}{!center.isActive ? " · Pasif" : ""}</small></th>{center.days.map((day)=><td key={day.date}><button type="button" aria-label={`${center.code} ${day.date}, ${number(day.allocatedMinutes)} / ${day.availableMinutes} dakika`} aria-pressed={selected?.centerId === center.id && selected.date === day.date} className={`mcap-cell ${utilizationClass(day.utilizationPercent)}${selected?.centerId === center.id && selected.date === day.date ? " is-selected" : ""}`} onClick={()=>setSelected({centerId:center.id,date:day.date})}><span>{day.availableMinutes === 0 ? "Kapalı" : `${number(day.allocatedMinutes)} / ${day.availableMinutes} dk`}</span>{day.utilizationPercent != null && <small>%{number(day.utilizationPercent)}</small>}</button></td>)}</tr>)}</tbody>
        </table>
      </section>
      <section className="mcap-details" aria-label="Günlük tahsisler">
        <h2>{selected && selectedCenter ? `${selectedCenter.code} · ${selected.date} tahsisleri` : "Tahsis ayrıntıları"}</h2>
        {selectedAllocations.length ? <ManufacturingListGrid gridId="manufacturing-capacity-allocations" label="Günlük tahsis kayıtları"
          widths={[112,122,188,96,90,125]}
          page={{page:1,pageSize:selectedAllocations.length,total:selectedAllocations.length}} loading={loading}>
          <thead><tr><th>Saat</th><th>Emir</th><th>Mamul</th><th className="nx-num">Operasyon</th><th className="nx-num">Dakika</th><th>Durum</th></tr></thead>
          <tbody>{selectedAllocations.map(x=><tr key={`${x.orderId}-${x.operationSequence}-${x.startMinuteOfDay}`}>
            <td>{timeLabel(x.startMinuteOfDay)}–{timeLabel(x.endMinuteOfDay)}</td>
            <td><button type="button" className="mcap-order-link" onClick={()=>onNavigate("manufacturing-orders")}>{x.orderCode}</button></td>
            <td>{x.productName}</td><td className="nx-num">{x.operationSequence}</td><td className="nx-num">{number(x.minutes)}</td><td>{x.operationStatus}</td>
          </tr>)}</tbody>
        </ManufacturingListGrid> : <p>{data.allocations.length ? "Seçili günde çizelgelenmiş operasyon yok." : "Bu aralıkta çizelgelenmiş operasyon yok."}</p>}
      </section>
    </>}
    {loading && <span className="mcap-loading" role="status">Yükleniyor…</span>}
  </div>;
}
