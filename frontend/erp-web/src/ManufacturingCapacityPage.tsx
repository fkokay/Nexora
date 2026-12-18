import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Maximize2, Printer } from "lucide-react";
import AdvancedDataGrid, { type GridPageTools } from "./AdvancedDataGrid";
import { authenticatedFetch, sessionPreferenceOwner } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { useOptionalCommandRegistry, ViewKeyContext } from "./commands/CommandProvider";
import SearchableRecordPicker, { type SearchableRecordOption } from "./SearchableRecordPicker";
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
const dateLabel = (date: string) => new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "short" }).format(new Date(`${date}T12:00:00`));
const timeLabel = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const number = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
const longDate = (date: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00`));
const allCenters = { id: "", label: "Tümü" };
const utilizationClass = (percent: number | null) => percent == null ? "is-closed"
  : percent >= 100 ? "is-danger" : percent >= 70 ? "is-warning is-planned"
    : percent > 0 ? "is-neutral is-planned" : "is-neutral";

export default function ManufacturingCapacityPage({ token, onNavigate }: Props) {
  const [from, setFrom] = useState(today);
  const [mode, setMode] = useState<RangeMode>(14);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [centerId, setCenterId] = useState("");
  const [loaded, setLoaded] = useState<LoadedCapacity | null>(null);
  const [centerCatalog, setCenterCatalog] = useState<{ token: string; options: SearchableRecordOption[] } | null>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const allocationGridTools = useRef<GridPageTools | null>(null);
  const registry = useOptionalCommandRegistry();
  const viewKey = useContext(ViewKeyContext);
  const centerPickerId = useId();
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
      if (!centerId) {
        setCenterCatalog({ token, options: result.workCenters.map((center) => ({
          id: center.id,
          label: `${center.code} · ${center.name}`,
          description: center.isActive ? undefined : "Pasif",
        })) });
      }
      setSelected((current) => current && result.workCenters.some((center) =>
        center.id === current.centerId && center.days.some((day) => day.date === current.date)) ? current : null);
    } catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [token, rangeFrom, to, centerId]);
  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);
  // Keep the workspace F5 shortcut without adding a second visible shell button.
  useEffect(() => registry?.registerGlobal({ id: `${viewKey}:capacity-refresh`, shortcut: "F5",
    when: () => registry.getActiveView() === viewKey,
    run: () => { if (to && !loading) void load(); },
  }), [registry, viewKey, to, loading, load]);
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
  const centerOptions = centerCatalog?.token === token ? centerCatalog.options : [];
  const isDefault = mode === 14 && from === today() && !centerId && !selected;
  function resetFilters() {
    const date = today();
    setSelected(null);
    setMode(14);
    setFrom(date);
    setMonth(date.slice(0, 7));
    setCenterId("");
  }
  const emptyDetail = loading ? "Tahsisler güncelleniyor…"
    : !displayed ? "Seçili aralığın kapasite verisi henüz gösterilemiyor."
    : visibleSelection ? "Seçili iş merkezi ve günde çizelgelenmiş operasyon yok."
      : displayed.allocations.length ? "Tahsisleri görmek için tablodan bir iş merkezi ve gün seçin."
        : "Bu tarih aralığında çizelgelenmiş operasyon yok.";
  const totals = [
    ["Kullanılabilir", displayed ? `${number(sums.available)} dk` : "—"],
    ["Tahsis", displayed ? `${number(sums.allocated)} dk` : "—"],
    ["Ortalama doluluk", displayed?.workCenters.length ? `%${number(sums.utilization)}` : "—"],
    ["Dolu / aşırı yüklü gün", displayed ? number(sums.overloaded) : "—"],
  ];
  return <div className="manufacturing-page manufacturing-workbench list-v2 manufacturing-capacity">
    <ListPageHeader listTitle={false} title="Kapasite yükleme" count={displayed?.workCenters.length ?? null} countLabel={`iş merkezi · ${dates.length || rangeDays} gün`} />
    <div className="mcap-toolbar nx-filter-panel" role="group" aria-label="Kapasite süzgeçleri">
      <label className="mcap-filter mcap-range-filter"><span>Aralık</span><select aria-label="Tarih aralığı" value={mode} onChange={(e) => {
        const value = e.target.value;
        if (value === "month") {
          setMonth(from.slice(0, 7) || today().slice(0, 7));
          setMode("month");
        } else if (value === "7" || value === "14" || value === "28") {
          setMode(Number(value) as Exclude<RangeMode, "month">);
        }
      }}>{[7,14,28].map((n)=><option key={n} value={n}>{n} gün</option>)}<option value="month">Takvim ayı</option></select><ChevronDown className="mcap-range-chevron" size={14} aria-hidden="true" /></label>
      {mode === "month"
        ? <label className="mcap-filter"><span>Ay</span><input aria-label="Takvim ayı" type="month" min="0001-01" max="9999-12" value={month} onChange={(e) => setMonth(e.target.value)}/></label>
        : <label className="mcap-filter"><span>Başlangıç</span><input aria-label="Başlangıç tarihi" type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label>}
      <div className="mcap-filter">
        <label htmlFor={centerPickerId}>İş merkezi</label>
        <SearchableRecordPicker id={centerPickerId} triggerLabel="İş merkezi" selectedId={centerId}
          options={[allCenters, ...centerOptions]} onSelect={setCenterId}
          title="İş merkezi seç" placeholder="Tümü" searchPlaceholder="Kod veya iş merkezi adı ara"
          emptyMessage="Eşleşen iş merkezi yok." maxVisibleOptions={centerOptions.length + 1} modalKeyboard />
      </div>
      <button type="button" className="secondary mcap-reset" disabled={isDefault} onClick={resetFilters}>Sıfırla</button>
    </div>
    <dl className="mcap-summary" aria-label="Kapasite özeti">
      {totals.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {error && <div role="alert" className="mcap-error">{error}</div>}
    {!to && mode === "month" && <p className="mcap-detail-status" role="status">Kapasiteyi görmek için bir takvim ayı seçin.</p>}
    {displayed && displayed.workCenters.length === 0 ? <div className="mcap-empty"><p>Önce iş merkezi tanımlayın.</p><button type="button" className="primary small-button" onClick={() => onNavigate("manufacturing-work-centers")}>İş merkezlerine git</button></div> :
      displayed && <section className="mcap-grid-wrap" aria-label="Günlük kapasite tablosu" tabIndex={0}>
        <table className="mcap-grid"><thead><tr><th scope="col" className="mcap-sticky">İş merkezi</th>{dates.map((day)=><th scope="col" key={day.date} className={new Date(`${day.date}T12:00:00`).getDay() % 6 === 0 ? "is-weekend" : ""}><span>{dateLabel(day.date)}</span><small>{dayName(day.date)}</small></th>)}</tr></thead>
          <tbody>{displayed.workCenters.map((center)=><tr key={center.id}><th scope="row" className="mcap-sticky"><b>{center.code}</b><small>{center.name}{!center.isActive ? " · Pasif" : ""}</small></th>{center.days.map((day)=><td key={day.date}><button type="button" aria-label={`${center.code} ${day.date}, ${day.availableMinutes === 0 ? "Kapalı; " : ""}${number(day.allocatedMinutes)} / ${day.availableMinutes} dakika`} aria-pressed={visibleSelection?.centerId === center.id && visibleSelection.date === day.date} className={`mcap-cell ${utilizationClass(day.utilizationPercent)}${visibleSelection?.centerId === center.id && visibleSelection.date === day.date ? " is-selected" : ""}`} onClick={() => { const cell = {centerId:center.id,date:day.date}; if (inFilter(cell)) setSelected(cell); }}><span>{day.availableMinutes === 0 ? "Kapalı" : `${number(day.allocatedMinutes)} / ${day.availableMinutes} dk`}</span>{day.utilizationPercent != null && <small>%{number(day.utilizationPercent)}</small>}{day.availableMinutes === 0 && day.allocatedMinutes > 0 && <small>{number(day.allocatedMinutes)} dk tahsisli</small>}</button></td>)}</tr>)}</tbody>
        </table>
      </section>}
      <section className="mcap-details" aria-label="Günlük tahsisler" aria-busy={loading}>
        <div className="mcap-detail-content">
        <h2>Tahsis ayrıntıları</h2>
        {visibleSelection && selectedCenter && <p className="mcap-detail-date">{selectedCenter.code} · {selectedCenter.name} · {longDate(visibleSelection.date)}</p>}
        <NativeListWorkspace embedded title="Tahsis ayrıntıları" className="mcap-allocation-workspace">
        <AdvancedDataGrid gridId="manufacturing-capacity-allocations" aria-label="Günlük tahsis kayıtları" settingsOwner={sessionPreferenceOwner(token)}
          className="customer-table tenant-page-grid-table" initialColumnWidths={[112,122,228,96,90,125]} fillColumns
          workspaceSettings pageToolsRef={allocationGridTools} fixedPageSize={Math.max(1, selectedAllocations.length)}
          hideSearch hideFilters hidePivot hideExport hideExportCommand enableRowSelection={false}
          clientWorkspaceFooter={{ loading, refresh: { id: "capacity-refresh", kind: "normal", label: "Yenile", shortcut: "F5", run: () => void load(), disabled: !to || loading,
            disabledReason: !to ? "Tarih aralığı seçin" : loading ? "Güncelleniyor" : undefined } }}
          workspaceAppearanceActions={<div className="mcap-allocation-appearance">
            <button type="button" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); window.print(); }}>
              <Printer size={14} aria-hidden="true" />Yazdır
            </button>
            <button type="button" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); allocationGridTools.current?.toggleFullscreen(); }}>
              <Maximize2 size={14} aria-hidden="true" />Tam ekran
            </button>
          </div>}>
          <thead><tr><th scope="col">Saat</th><th scope="col">Emir</th><th scope="col">Mamul</th><th scope="col" className="nx-num">Operasyon</th><th scope="col" className="nx-num">Dakika</th><th scope="col">Durum</th></tr></thead>
          <tbody>{selectedAllocations.length ? selectedAllocations.map(x=><tr key={`${x.orderId}-${x.operationSequence}-${x.startMinuteOfDay}`}>
            <td>{timeLabel(x.startMinuteOfDay)}–{timeLabel(x.endMinuteOfDay)}</td>
            <td><button type="button" className="mcap-order-link" onClick={()=>onNavigate("manufacturing-orders")}>{x.orderCode}</button></td>
            <td>{x.productName}</td><td className="nx-num" data-grid-sort-value={x.operationSequence}>{x.operationSequence}</td>
            <td className="nx-num" data-grid-sort-value={x.minutes}>{number(x.minutes)}</td><td>{x.operationStatus}</td>
          </tr>) : <tr><td colSpan={6}><p className="mcap-detail-status" role="status">{emptyDetail}</p></td></tr>}</tbody>
        </AdvancedDataGrid>
        </NativeListWorkspace>
        </div>
        <aside className="mcap-legend" aria-label="Kapasite göstergesi">
          <h3>Gösterge</h3>
          <ul>
            <li><i className="is-neutral" aria-hidden="true" />Boş · Tahsis yok</li>
            <li><i className="is-planned" aria-hidden="true" />Planlı · Kapasitenin altında</li>
            <li><i className="is-closed" aria-hidden="true" />Kapalı · Kapasite yok</li>
            <li><i className="is-danger" aria-hidden="true" />Dolu / aşırı yüklü · %100 ve üzeri</li>
          </ul>
        </aside>
      </section>
    {loading && <span className="mcap-loading" role="status">Yükleniyor…</span>}
  </div>;
}
