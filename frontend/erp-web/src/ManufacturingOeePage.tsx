import "./custom-page/data-table-grid.css";
import "./page-templates/list-workspace.css";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import "./manufacturing-oee.css";

type Center = {
  id: string; code: string; name: string; isActive: boolean;
  availableMinutes: number; operatingMinutes: number; plannedMinutes: number;
  goodQuantity: number; scrapQuantity: number; availabilityPercent: number | null;
  performancePercent: number | null; qualityPercent: number | null; oeePercent: number | null;
  completedOperationCount: number; orderCount: number;
};
type Daily = {
  date: string; availableMinutes: number; operatingMinutes: number; plannedMinutes: number;
  oeePercent: number | null; completedOperationCount: number;
};
type Totals = Omit<Center, "id" | "code" | "name" | "isActive">;
type Payload = { from: string; to: string; workCenters: Center[]; total: Totals; daily: Daily[] };

const dateText = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const dayLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("tr-TR", { day: "2-digit", month: "short" });
const fmt = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const percent = (value?: number | null) => value == null ? "—" : `%${fmt(value)}`;
const totalsMetrics = ["availabilityPercent", "performancePercent", "qualityPercent", "oeePercent"] as const;
const metricSummary = [
  ["OEE", "oeePercent"],
  ["Kullanılabilirlik", "availabilityPercent"],
  ["Performans", "performancePercent"],
  ["Kalite", "qualityPercent"],
] as const;
const columnLabels = [
  "İş merkezi", "Kullanılabilir dk", "Çalışma dk", "Planlanan dk", "İyi", "Fire",
  "Kullanılabilirlik %", "Performans %", "Kalite %", "OEE %", "Tamamlanan operasyon",
];

function Trend({ days }: { days: Daily[] }) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    if (!host.current) return;
    const element = host.current;
    const update = () => {
      if (element.clientWidth) setWidth(Math.max(260, element.clientWidth));
    };
    update();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const height = width < 550 ? 132 : 186, left = 40, right = width - 21, bottom = height - 26, top = 13;
  const maximum = Math.max(100, Math.ceil(Math.max(0, ...days.map(day => day.oeePercent ?? 0)) / 25) * 25);
  const y = (value: number) => bottom - value / maximum * (bottom - top);
  const x = (index: number) => days.length < 2 ? (left + right) / 2 : left + 9 + index * (right - left - 18) / (days.length - 1);
  const segments: { x: number; y: number }[][] = [];
  let segment: { x: number; y: number }[] = [];
  for (const [index, day] of days.entries()) {
    if (day.oeePercent == null) { if (segment.length) segments.push(segment); segment = []; }
    else segment.push({ x: x(index), y: y(day.oeePercent) });
  }
  if (segment.length) segments.push(segment);
  const last = days.length - 1;
  const indexes = last <= 4
    ? days.map((_, index) => index)
    : [...new Set(Array.from({ length: 5 }, (_, index) => Math.round(index * last / 4)))];

  return <div ref={host} className="moee-chart-wrap">
    <svg className="moee-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Günlük OEE eğilimi">
      {[4, 3, 2, 1, 0].map(step => {
        const value = step * maximum / 4;
        return <g key={step}>
          <line className={step === 0 ? "moee-axis" : undefined} x1={left} x2={right} y1={y(value)} y2={y(value)} />
          <text x={left - 8} y={y(value) + 4} textAnchor="end">{percent(value)}</text>
        </g>;
      })}
      {segments.map((points, index) => points.length > 1 &&
        <polyline key={index} points={points.map(point => `${point.x},${point.y}`).join(" ")} fill="none" />)}
      {days.map((day, index) => day.oeePercent == null ? null :
        <circle key={day.date} cx={x(index)} cy={y(day.oeePercent)} r={3.5}>
          <title>{dayLabel(day.date)}: {percent(day.oeePercent)}</title>
        </circle>)}
      {indexes.map(index => <text key={index} x={x(index)} y={height - 3}
        textAnchor={index === 0 && last ? "start" : index === last && last ? "end" : "middle"}>
        {dayLabel(days[index].date)}
      </text>)}
    </svg>
  </div>;
}

export default function ManufacturingOeePage({ token }: { token: string }) {
  const [to, setTo] = useState(() => dateText(new Date()));
  const [from, setFrom] = useState(() => { const date = new Date(); date.setDate(date.getDate() - 29); return dateText(date); });
  const [workCenterId, setWorkCenterId] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [centerOptions, setCenterOptions] = useState<Center[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const centersHeading = useId(), trendHeading = useId(), quantityNote = useId();
  const currentRequest = useRef<AbortController | null>(null);
  const workCenterSelect = useRef<HTMLSelectElement>(null);
  const selectWorkCenterFromGrid = (id: string) => {
    workCenterSelect.current?.focus();
    setWorkCenterId(id);
  };

  const load = useCallback(async () => {
    currentRequest.current?.abort();
    const request = new AbortController();
    currentRequest.current = request;
    setLoading(true);
    setError("");
    // Values from the previous date or center should not be shown under the new filters.
    setData(null);
    try {
      const query = new URLSearchParams({ from, to });
      if (workCenterId) query.set("workCenterId", workCenterId);
      const response = await authenticatedFetch(`/api/manufacturing/oee?${query}`, token, { signal: request.signal });
      if (request.signal.aborted) return;
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? `OEE raporu alınamadı (${response.status}).`);
      const result = await response.json() as Payload;
      if (request.signal.aborted) return;
      setData(result);
      setCenterOptions(previous => {
        const merged = new Map(previous.map(center => [center.id, center]));
        result.workCenters.forEach(center => merged.set(center.id, center));
        return [...merged.values()];
      });
    } catch (cause) {
      if (!request.signal.aborted) setError((cause as Error).message);
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [token, from, to, workCenterId]);

  useEffect(() => { void load(); return () => currentRequest.current?.abort(); }, [load]);
  const rows = data?.workCenters ?? [];
  const totals = data?.total;
  const days = data?.daily ?? [];
  const hasTrend = days.some(day => day.oeePercent != null);
  const missingTrend = loading ? "Günlük eğilim yükleniyor…" : error || !totals
    ? "Günlük eğilim gösterilemiyor."
    : totals.completedOperationCount === 0 ? "Bu aralıkta tamamlanan operasyon yok." : "Bu aralıkta OEE hesaplanamadı.";

  return <div className="manufacturing-page list-v2 manufacturing-oee">
    <PageCommandsSlot commands={{ refresh: loading ? { disabledReason: "Yükleniyor" } : { run: () => void load() } }} />
    <ListPageHeader listTitle={false} title="Verimlilik (OEE)" count={totals?.orderCount ?? null} countLabel="emir" />

    <div className="moee-filters" role="group" aria-label="OEE süzgeçleri">
      <label>Başlangıç<input aria-label="Başlangıç tarihi" type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label>Bitiş<input aria-label="Bitiş tarihi" type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
      <label>İş merkezi<select ref={workCenterSelect} aria-label="İş merkezi" value={workCenterId} onChange={event => setWorkCenterId(event.target.value)}>
        <option value="">Tümü</option>
        {centerOptions.map(center => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}
      </select></label>
    </div>

    {error && <p className="moee-error" role="alert">{error}</p>}
    <dl className="moee-metrics" aria-label="Verimlilik göstergeleri" aria-busy={loading}>
      {metricSummary.map(([label, key]) => <div key={key}><dt>{label}</dt><dd>{percent(totals?.[key])}</dd></div>)}
    </dl>

    <section className="list-workspace moee-centers" data-filters-open="false" data-flat-standard-list="standard-list"
      aria-labelledby={centersHeading} aria-busy={loading}>
      <div className="list-workspace-results" aria-describedby={quantityNote}
        onDragStartCapture={event => { if ((event.target as Element).closest("th")) { event.preventDefault(); event.stopPropagation(); } }}>
        <div className="moee-panel-head"><h2 id={centersHeading}>İş merkezleri</h2>
          <small>{data ? `${fmt(rows.length)} iş merkezi` : null}</small></div>
        <AdvancedDataGrid gridId="manufacturing-oee-centers" className="tenant-page-grid-table" aria-label="İş merkezi verimliliği"
          workspaceSettings fillColumns initialColumnWidths={[170, 118, 100, 107, 62, 62, 124, 107, 81, 77, 154]}
          initialPinned={{ 0: "left" }} hideSearch hideFilters hideColumnChooser hidePivot hideExport hideExportCommand
          enableRowSelection={false} clientWorkspaceFooter={{ loading, refresh: { id: "refresh", kind: "normal", label: "Yenile", shortcut: "F5", run: () => void load() } }}>
          <thead><tr>{columnLabels.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map(center => <tr key={center.id} className="moee-row" onClick={() => selectWorkCenterFromGrid(center.id)}>
            <td><button type="button" className="moee-center-link" aria-label={`İş merkezi: ${center.code} ${center.name}`}
              aria-pressed={workCenterId === center.id} onClick={event => { event.stopPropagation(); selectWorkCenterFromGrid(center.id); }}>
              <strong>{center.code}</strong>
            </button><small className="moee-center-name">{center.name}{!center.isActive ? " · Pasif" : ""}</small></td>
            {[center.availableMinutes, center.operatingMinutes, center.plannedMinutes, center.goodQuantity, center.scrapQuantity].map((value, index) =>
              <td key={index} className="nx-num" data-grid-sort-value={value}>{fmt(value)}</td>)}
            {totalsMetrics.map(key => <td key={key} className={key === "oeePercent" ? "nx-num moee-oee-cell" : "nx-num"}
              data-grid-sort-value={center[key] ?? undefined}>{percent(center[key])}</td>)}
            <td className="nx-num" data-grid-sort-value={center.completedOperationCount}>{fmt(center.completedOperationCount)}</td>
          </tr>)}</tbody>
          <tfoot>{totals && <tr>
            <th scope="row">İş merkezi toplamı</th>
            {[totals.availableMinutes, totals.operatingMinutes, totals.plannedMinutes, totals.goodQuantity, totals.scrapQuantity].map((value, index) =>
              <td className="nx-num" key={index}>{fmt(value)}</td>)}
            {totalsMetrics.map(key => <td className="nx-num" key={key}>{percent(totals[key])}</td>)}
            <td className="nx-num">{fmt(totals.completedOperationCount)}</td>
          </tr>}</tfoot>
        </AdvancedDataGrid>
        <p className="moee-quantity-note" id={quantityNote}><Info size={14} aria-hidden="true" />
          <span>İyi ve fire adetleri iş merkezi bazındadır. Aynı üretim birden çok merkezde yer alabilir; bu satır firma üretim toplamı değildir.</span></p>
      </div>
    </section>

    <section className="moee-panel moee-trend" aria-labelledby={trendHeading} aria-busy={loading}>
      <div className="moee-panel-head"><div><h2 id={trendHeading}>Günlük eğilim</h2><p>OEE hesaplanabilen günler</p></div><small>Günlük OEE (%)</small></div>
      {hasTrend ? <>
        <Trend days={days} />
        <p className="moee-chart-key">Boş günlerde OEE hesaplanmadı. Çizgi boşlukları birleştirmez.</p>
      </> : <p className="moee-chart-empty" role="status">{missingTrend}</p>}
    </section>
    <p className="moee-note">OEE = Kullanılabilirlik × Performans × Kalite. Kullanılabilirlik çalışma takvimine göre hesaplanır.</p>
  </div>;
}
