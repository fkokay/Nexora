import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, CalendarClock, Clock3, ListChecks } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import { StatusTag } from "./list-page/StatusTag";
import { ManufacturingListGrid } from "./manufacturing/ManufacturingListGrid";
import "./manufacturing-workbench-pages.css";

type Operation = { id: string; orderId: string; orderCode: string; orderStatus: string; productCode: string; productName: string; plannedQuantity: number; sequence: number; workCenterId: string; workCenterCode: string; workCenterName: string; status: string; scheduledStartDate: string; scheduledStartMinuteOfDay: number; scheduledEndDate: string; scheduledEndMinuteOfDay: number; setupMinutes: number; runMinutes: number; actualSetupMinutes: number | null; actualRunMinutes: number | null; startedAt: string | null; completedAt: string | null; operatorName: string | null; canStart: boolean; canComplete: boolean; startBlockedReason: string | null };
type Center = { id: string; code: string; name: string };
type Operator = { id: string; personnelCode: string; fullName: string };
type Props = { token: string; onNavigate: (page: "manufacturing-orders") => void };
const isoToday = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`; };
const minute = (n: number | null) => n == null ? "—" : `${String(Math.floor(n/60)).padStart(2,"0")}:${String(n%60).padStart(2,"0")}`;
const decimalText = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });

export default function ManufacturingOperationsPage({ token, onNavigate }: Props) {
  const [from, setFrom] = useState(isoToday); const [to, setTo] = useState(isoToday);
  const [center, setCenter] = useState(""); const [status, setStatus] = useState("");
  const [items, setItems] = useState<Operation[]>([]); const [centers, setCenters] = useState<Center[]>([]); const [operators, setOperators] = useState<Operator[]>([]);
  const [loading, setLoading] = useState(false); const [error, setError] = useState(""); const [active, setActive] = useState<Operation | null>(null); const [saving, setSaving] = useState(false);
  const [setup, setSetup] = useState(""); const [run, setRun] = useState(""); const [energy, setEnergy] = useState("0"); const [rate, setRate] = useState("0"); const [employeeId, setEmployeeId] = useState("");
  const load = useCallback(async () => { setLoading(true); setError(""); try { const p = new URLSearchParams({ from, to }); if (center) p.set("workCenterId", center); if (status) p.set("status", status);
    const r = await authenticatedFetch(`/api/manufacturing/operations?${p}`, token); if (!r.ok) throw new Error((await r.json().catch(()=>null))?.error ?? `Kuyruk alınamadı (${r.status}).`); setItems(await r.json() as Operation[]);
  } catch(e) { setError((e as Error).message); } finally { setLoading(false); } }, [token, from, to, center, status]);
  useEffect(()=>{ void load(); },[load]);
  useEffect(()=>{ void Promise.all([authenticatedFetch("/api/manufacturing/work-centers",token),authenticatedFetch("/api/manufacturing/operators",token)]).then(async ([a,b])=>{if(a.ok)setCenters(await a.json());if(b.ok)setOperators(await b.json());}).catch(()=>{}); },[token]);
  const act = async (row: Operation, kind: "start"|"complete") => { setSaving(true); setError(""); try { const body = kind === "complete" ? { actualSetupMinutes:Number(setup), actualRunMinutes:Number(run), actualEnergyQuantityKwh:Number(energy), actualEnergyCostPerKwhBase:Number(rate), performedByEmployeeId:employeeId } : undefined;
    const r = await authenticatedFetch(`/api/manufacturing/orders/${row.orderId}/operations/${row.id}/${kind}`,token,{method:"POST",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})}); if(!r.ok) {const payload=await r.json().catch(()=>null); throw new Error(payload?.error ?? (payload?.errors ? JSON.stringify(payload.errors) : `İşlem tamamlanamadı (${r.status}).`));}
    setActive(null); await load();
  } catch(e) { setError((e as Error).message); } finally { setSaving(false); } };
  const beginComplete=(row:Operation)=>{setActive(row);setSetup(String(row.setupMinutes));setRun(String(row.runMinutes));setEnergy("0");setRate("0");setEmployeeId("");};
  const cards = useMemo(()=>[{id:"planned",label:"Bekleyen",value:items.filter(x=>x.status==="Planned").length,icon:ListChecks},{id:"progress",label:"Devam eden",value:items.filter(x=>x.status==="InProgress").length,icon:Activity},{id:"ready",label:"Bugün başlayabilir",value:items.filter(x=>x.canStart).length,icon:CalendarClock,tone:"ok" as const},{id:"minutes",label:"Toplam planlanan",value:decimalText(items.reduce((n,x)=>n+x.setupMinutes+x.runMinutes,0)),icon:Clock3,hint:"dk"}], [items]);
  const label: Record<string,string>={Planned:"Bekliyor",InProgress:"Devam ediyor",Completed:"Tamamlandı"};
  return <div className="manufacturing-page manufacturing-workbench list-v2 manufacturing-operations">
    <PageCommandsSlot commands={{refresh:loading?{disabledReason:"Yükleniyor"}:{run:()=>void load()}}}/>
    <ListPageHeader title="Operasyon kuyruğu" count={items.length} countLabel="operasyon"/>
    <ListSummaryCards cards={cards}/>
    <div className="mwb-toolbar mwb-list-filters nx-filter-panel" role="group" aria-label="Operasyon kuyruğu süzgeçleri">
      <label>İş merkezi<select aria-label="İş merkezi" value={center} onChange={e=>setCenter(e.target.value)}><option value="">Tümü</option>{centers.map(x=><option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></label>
      <label>Durum<select aria-label="Durum" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Bekleyen + devam eden</option><option value="Planned">Bekliyor</option><option value="InProgress">Devam ediyor</option><option value="Completed">Tamamlandı</option></select></label>
      <label>Başlangıç<input aria-label="Başlangıç tarihi" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Bitiş<input aria-label="Bitiş tarihi" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
    </div>
    {error&&<div className="mwb-error" role="alert">{error}</div>}
    <ManufacturingListGrid gridId="manufacturing-operations" label="Operasyon kuyruğu kayıtları"
      widths={[175, 145, 125, 160, 70, 90, 145, 145, 110]}
      page={{page:1,pageSize:Math.max(1,items.length),total:items.length}} loading={loading}>
      <thead><tr><th>Planlanan başlangıç</th><th>İş merkezi</th><th>Emir kodu</th><th>Mamul</th><th className="nx-num">Sıra</th><th className="nx-num">Plan dk</th><th>Durum</th><th>Operatör</th><th>Eylem</th></tr></thead>
      <tbody>{items.map(x=><tr key={x.id}>
        <td>{x.scheduledStartDate}<small>{minute(x.scheduledStartMinuteOfDay)}–{x.scheduledEndDate} {minute(x.scheduledEndMinuteOfDay)}</small></td>
        <td><b>{x.workCenterCode}</b><small>{x.workCenterName}</small></td>
        <td><button type="button" className="mwb-link" onClick={()=>onNavigate("manufacturing-orders")}>{x.orderCode}</button></td>
        <td><b>{x.productCode}</b><small>{x.productName}</small></td>
        <td className="nx-num">{x.sequence}</td><td className="nx-num">{decimalText(x.setupMinutes+x.runMinutes)}</td>
        <td><StatusTag tone={x.status==="Completed"?"ok":x.status==="InProgress"?"info":"warn"}>{label[x.status]??x.status}</StatusTag></td>
        <td>{x.operatorName??"—"}</td>
        <td><div className="mwb-actions">
          {x.status==="Planned"&&<button type="button" className="secondary small-button" disabled={!x.canStart||saving} title={!x.canStart?x.startBlockedReason??"Başlatılamıyor":undefined} onClick={()=>void act(x,"start")}>Başlat</button>}
          {x.status==="InProgress"&&<button type="button" className="primary small-button" disabled={saving} onClick={()=>beginComplete(x)}>Tamamla</button>}
        </div></td>
      </tr>)}</tbody>
    </ManufacturingListGrid>
    {active&&<div className="mwb-overlay" role="presentation"><form className="mwb-dialog" aria-label="Operasyonu tamamla" onSubmit={e=>{e.preventDefault();void act(active,"complete");}}><h2>Operasyonu tamamla · {active.orderCode}</h2><label>Kurulum dk<input type="number" min="0" step="0.01" value={setup} onChange={e=>setSetup(e.target.value)} required/></label><label>Çalışma dk<input type="number" min="0" step="0.01" value={run} onChange={e=>setRun(e.target.value)} required/></label><label>Enerji kWh<input type="number" min="0" step="0.001" value={energy} onChange={e=>setEnergy(e.target.value)} required/></label><label>Baz para / kWh<input type="number" min="0" step="0.000001" value={rate} onChange={e=>setRate(e.target.value)} required/></label><label>Operatör<select value={employeeId} onChange={e=>setEmployeeId(e.target.value)} required><option value="">Personel seçin</option>{operators.map(x=><option key={x.id} value={x.id}>{x.personnelCode} · {x.fullName}</option>)}</select></label><div className="mwb-dialog-actions"><button type="button" className="secondary" onClick={()=>setActive(null)}>İptal</button><button className="primary" disabled={saving||!employeeId}>Kaydet</button></div></form></div>}
  </div>;
}
