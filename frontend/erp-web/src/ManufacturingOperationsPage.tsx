import AdvancedDataGrid from "./AdvancedDataGrid";
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Activity, CalendarClock, Clock3, ListChecks } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { ViewActiveContext } from "./commands/CommandProvider";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import { StatusTag } from "./list-page/StatusTag";
import "./manufacturing-workbench-pages.css";

type Operation = { id: string; orderId: string; orderCode: string; orderStatus: string; productCode: string; productName: string; plannedQuantity: number; sequence: number; workCenterId: string; workCenterCode: string; workCenterName: string; status: string; scheduledStartDate: string; scheduledStartMinuteOfDay: number; scheduledEndDate: string; scheduledEndMinuteOfDay: number; setupMinutes: number; runMinutes: number; actualSetupMinutes: number | null; actualRunMinutes: number | null; startedAt: string | null; completedAt: string | null; operatorName: string | null; canStart: boolean; canComplete: boolean; startBlockedReason: string | null };
type Center = { id: string; code: string; name: string };
type Operator = { id: string; personnelCode: string; fullName: string };
type Props = { token: string; onNavigate: (page: "manufacturing-orders") => void };
const isoToday = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`; };
const minute = (n: number | null) => n == null ? "—" : `${String(Math.floor(n/60)).padStart(2,"0")}:${String(n%60).padStart(2,"0")}`;
const decimalText = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
const operationLabels: Record<string, string> = { Planned: "Bekliyor", InProgress: "Devam ediyor", Completed: "Tamamlandı" };
const queueText = (value: string) => value.toLocaleLowerCase("tr-TR").normalize("NFC");

function OperationCompletionDialog({ orderCode, opener, fallback, saving, error, onClose, onSubmit, children, canSubmit }: {
  orderCode: string;
  opener: RefObject<HTMLButtonElement | null>;
  fallback: () => HTMLElement | null;
  saving: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  canSubmit: boolean;
}) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = opener.current;
    dialog.showModal();
    dialog.querySelector<HTMLInputElement>("input")?.focus();
    return () => {
      if (dialog.open) dialog.close();
      // The successful reload may remove the row, or the view might have gone into the workspace's background.
      queueMicrotask(() => {
        if (dialog.isConnected && dialog.open) return;
        const usable = (element: HTMLElement | null) => element?.isConnected && !element.closest("[hidden]") && !element.matches(":disabled");
        const candidate = fallback();
        const target = usable(previous) ? previous : usable(candidate) ? candidate : null;
        target?.focus({ preventScroll: true });
      });
    };
  }, [opener, fallback]);
  const handleKey = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "Escape") {
      // Keep Escape out of the legacy backdrop listener; the browser closes only the top native dialog or picker.
      event.stopPropagation();
      return;
    }
    if (event.key !== "Tab" || event.defaultPrevented) return;
    const fields = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("input:not(:disabled), select:not(:disabled), button:not(:disabled)"));
    const first = fields[0], last = fields.at(-1);
    if (event.shiftKey ? event.target === first : event.target === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };
  return <dialog ref={dialogRef} className="mwb-operation-dialog" aria-labelledby={headingId} onKeyDown={handleKey}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <form className="mwb-dialog" aria-label="Operasyonu tamamla" onSubmit={onSubmit}>
      <h2 id={headingId}>Operasyonu tamamla · {orderCode}</h2>
      {children}
      {error && <div className="mwb-error" role="alert">{error}</div>}
      <div className="mwb-dialog-actions">
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>İptal</button>
        <button type="submit" className="primary" disabled={saving || !canSubmit}>Kaydet</button>
      </div>
    </form>
  </dialog>;
}

export default function ManufacturingOperationsPage({ token, onNavigate }: Props) {
  const [from, setFrom] = useState(isoToday); const [to, setTo] = useState(isoToday);
  const [center, setCenter] = useState(""); const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(() => typeof matchMedia !== "function" || matchMedia("(min-width: 768px)").matches);
  const [resetKey, setResetKey] = useState(0);
  const [items, setItems] = useState<Operation[]>([]); const [centers, setCenters] = useState<Center[]>([]); const [operators, setOperators] = useState<Operator[]>([]);
  const [loading, setLoading] = useState(false); const [error, setError] = useState(""); const [active, setActive] = useState<Operation | null>(null); const [saving, setSaving] = useState(false);
  const viewActive = useContext(ViewActiveContext);
  const [completionError, setCompletionError] = useState("");
  const startDateRef = useRef<HTMLInputElement>(null);
  const owner = useRef<HTMLDivElement>(null);
  const completionFallback = useCallback(() => {
    const date = startDateRef.current;
    return date && !date.closest("[hidden]") ? date : owner.current?.querySelector<HTMLButtonElement>(".list-workspace-filter-toggle") ?? null;
  }, []);
  const completionOpener = useRef<HTMLButtonElement>(null);
  const actionPending = useRef(false);
  const queueRequest = useRef(0);
  const defaultDate = isoToday();
  const [setup, setSetup] = useState(""); const [run, setRun] = useState(""); const [energy, setEnergy] = useState("0"); const [rate, setRate] = useState("0"); const [employeeId, setEmployeeId] = useState("");
  const load = useCallback(async () => { const request = ++queueRequest.current; setLoading(true); setError(""); try { const p = new URLSearchParams({ from, to }); if (center) p.set("workCenterId", center); if (status) p.set("status", status);
    const r = await authenticatedFetch(`/api/manufacturing/operations?${p}`, token); if (!r.ok) throw new Error((await r.json().catch(()=>null))?.error ?? `Kuyruk alınamadı (${r.status}).`); const data = await r.json() as Operation[]; if (request === queueRequest.current) setItems(data);
  } catch(e) { if (request === queueRequest.current) setError((e as Error).message); } finally { if (request === queueRequest.current) setLoading(false); } }, [token, from, to, center, status]);
  useEffect(()=>{ void load(); },[load]);
  useEffect(()=>{ void Promise.all([authenticatedFetch("/api/manufacturing/work-centers",token),authenticatedFetch("/api/manufacturing/operators",token)]).then(async ([a,b])=>{if(a.ok)setCenters(await a.json());if(b.ok)setOperators(await b.json());}).catch(()=>{}); },[token]);
  const act = async (row: Operation, kind: "start"|"complete") => {
    if (actionPending.current || (kind === "start" ? !row.canStart : !row.canComplete || !employeeId)) return;
    actionPending.current = true;
    setSaving(true);
    setError("");
    setCompletionError("");
    try {
      const body = kind === "complete" ? { actualSetupMinutes:Number(setup), actualRunMinutes:Number(run), actualEnergyQuantityKwh:Number(energy), actualEnergyCostPerKwhBase:Number(rate), performedByEmployeeId:employeeId } : undefined;
      const r = await authenticatedFetch(`/api/manufacturing/orders/${row.orderId}/operations/${row.id}/${kind}`,token,{method:"POST",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
      if (!r.ok) {
        const payload = await r.json().catch(() => null);
        throw new Error(payload?.error ?? (payload?.errors ? JSON.stringify(payload.errors) : `İşlem tamamlanamadı (${r.status}).`));
      }
      await load();
      setActive(null);
    } catch(e) {
      (kind === "complete" ? setCompletionError : setError)((e as Error).message);
    } finally {
      actionPending.current = false;
      setSaving(false);
    }
  };
  const beginComplete = (row: Operation, opener: HTMLButtonElement) => {
    if (actionPending.current || !row.canComplete) return;
    completionOpener.current = opener;
    setCompletionError("");
    setActive(row);
    setSetup(String(row.setupMinutes)); setRun(String(row.runMinutes)); setEnergy("0"); setRate("0"); setEmployeeId("");
  };
  const cards = useMemo(()=>[{id:"planned",label:"Bekleyen",value:items.filter(x=>x.status==="Planned").length,icon:ListChecks},{id:"progress",label:"Devam eden",value:items.filter(x=>x.status==="InProgress").length,icon:Activity},{id:"ready",label:"Bugün başlayabilir",value:items.filter(x=>x.canStart).length,icon:CalendarClock,tone:"ok" as const},{id:"minutes",label:"Toplam planlanan",value:decimalText(items.reduce((n,x)=>n+x.setupMinutes+x.runMinutes,0)),icon:Clock3,hint:"dk"}], [items]);
  const visibleItems = useMemo(() => {
    const words = queueText(search.trim()).split(/\s+/).filter(Boolean);
    if (!words.length) return items;
    return items.filter(row => {
      const text = queueText([
        row.scheduledStartDate, row.scheduledEndDate, minute(row.scheduledStartMinuteOfDay), minute(row.scheduledEndMinuteOfDay),
        row.workCenterCode, row.workCenterName, row.orderCode, row.productCode, row.productName, row.sequence,
        decimalText(row.setupMinutes + row.runMinutes), operationLabels[row.status] ?? row.status, row.operatorName,
      ].join(" "));
      return words.every(word => text.includes(word));
    });
  }, [items, search]);
  const activeFilters = Number(!!center) + Number(!!status) + Number(from !== defaultDate) + Number(to !== defaultDate);
  function resetFilters() {
    if (activeFilters) queueRequest.current += 1;
    setCenter(""); setStatus(""); setFrom(defaultDate); setTo(defaultDate); setSearch(""); setResetKey(key => key + 1);
  }
  const statusFilters = <div className="operation-queue-filters" role="group" aria-label="Operasyon kuyruğu süzgeçleri">
    <label>İş merkezi<select value={center} onChange={e => { setCenter(e.target.value); setResetKey(key => key + 1); }}><option value="">Tümü</option>{centers.map(x => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></label>
    <label>Durum<select value={status} onChange={e => { setStatus(e.target.value); setResetKey(key => key + 1); }}><option value="">Bekleyen + devam eden</option><option value="Planned">Bekliyor</option><option value="InProgress">Devam ediyor</option><option value="Completed">Tamamlandı</option></select></label>
    <label>Başlangıç<input ref={startDateRef} aria-label="Başlangıç tarihi" type="date" value={from} onChange={e => { setFrom(e.target.value); setResetKey(key => key + 1); }}/></label>
    <label>Bitiş<input aria-label="Bitiş tarihi" type="date" value={to} onChange={e => { setTo(e.target.value); setResetKey(key => key + 1); }}/></label>
  </div>;
  return <div ref={owner} className="manufacturing-operations">
    <PageCommandsSlot commands={{ refresh: loading ? { disabledReason: "Yükleniyor" } : { run: () => void load() } }} />
    <NativeListWorkspace title="Operasyon kuyruğu"
      search={<NativeListSearch label="Kuyrukta ara" placeholder="Kuyrukta ara" value={search}
        onChange={value => { setSearch(value); setResetKey(key => key + 1); }} />}
      notices={<><ListSummaryCards cards={cards} />{error && <div className="mwb-error" role="alert">{error}</div>}</>}
      filters={{ id: "operation-queue-filters", label: "Filtreler", open: filtersOpen,
        content: statusFilters, count: activeFilters, leadingToggle: () => setFiltersOpen(open => !open),
        reset: { label: "Sıfırla", enabled: !active && !saving && (!!activeFilters || !!search), run: resetFilters } }}>
    <AdvancedDataGrid gridId="manufacturing-operations" aria-label="Operasyon kuyruğu kayıtları" className="mwb-grid"
      initialColumnWidths={[153, 119, 105, 124, 56, 68, 107, 106, 108]}
      initialPinned={{ 8: "right" }}
      fillColumns workspaceSettings retainWorkspaceToolbar wrapToolbarTools hideSearch hideFilters hidePivot hideExport hideExportCommand
      enableRowSelection={false} selectionResetKey={resetKey} clientWorkspaceFooter={{ loading }}>
      <thead><tr><th>Planlanan başlangıç</th><th>İş merkezi</th><th>Emir kodu</th><th>Mamul</th><th className="nx-num">Sıra</th><th className="nx-num">Plan dk</th><th>Durum</th><th>Operatör</th><th>Eylem</th></tr></thead>
      <tbody>{visibleItems.map(x=><tr key={x.id}>
        <td>{x.scheduledStartDate}<small>{minute(x.scheduledStartMinuteOfDay)}–{x.scheduledEndDate} {minute(x.scheduledEndMinuteOfDay)}</small></td>
        <td><b>{x.workCenterCode}</b><small>{x.workCenterName}</small></td>
        <td><button type="button" className="mwb-link" onClick={()=>onNavigate("manufacturing-orders")}>{x.orderCode}</button></td>
        <td><b>{x.productCode}</b><small>{x.productName}</small></td>
        <td className="nx-num">{x.sequence}</td><td className="nx-num">{decimalText(x.setupMinutes+x.runMinutes)}</td>
        <td><StatusTag tone={x.status==="Completed"?"ok":x.status==="InProgress"?"info":"warn"}>{operationLabels[x.status] ?? x.status}</StatusTag></td>
        <td>{x.operatorName??"—"}</td>
        <td><div className="mwb-actions">
          {x.status==="Planned"&&<button type="button" className="secondary small-button" disabled={!x.canStart||saving} title={!x.canStart?x.startBlockedReason??"Başlatılamıyor":undefined} onClick={()=>void act(x,"start")}>Başlat</button>}
          {x.status==="InProgress"&&<button type="button" className="primary small-button" disabled={!x.canComplete || saving} onClick={event => beginComplete(x, event.currentTarget)}>Tamamla</button>}
        </div></td>
      </tr>)}</tbody>
    </AdvancedDataGrid>
    </NativeListWorkspace>
    {active && viewActive && <OperationCompletionDialog orderCode={active.orderCode} opener={completionOpener} fallback={completionFallback}
      saving={saving} canSubmit={!!employeeId} error={completionError}
      onClose={() => { if (!actionPending.current) setActive(null); }}
      onSubmit={event => { event.preventDefault(); void act(active, "complete"); }}>
      <label>Kurulum dk<input type="number" min="0" step="0.01" value={setup} onChange={e=>setSetup(e.target.value)} required/></label>
      <label>Çalışma dk<input type="number" min="0" step="0.01" value={run} onChange={e=>setRun(e.target.value)} required/></label>
      <label>Enerji kWh<input type="number" min="0" step="0.001" value={energy} onChange={e=>setEnergy(e.target.value)} required/></label>
      <label>Baz para / kWh<input type="number" min="0" step="0.000001" value={rate} onChange={e=>setRate(e.target.value)} required/></label>
      <label>Operatör<select aria-label="Operatör" value={employeeId} onChange={e=>setEmployeeId(e.target.value)} required><option value="" hidden disabled>Personel seçin</option>{operators.map(x=><option key={x.id} value={x.id}>{x.personnelCode} · {x.fullName}</option>)}</select></label>
    </OperationCompletionDialog>}
  </div>;
}
