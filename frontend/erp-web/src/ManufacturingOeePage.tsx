import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Gauge, ShieldCheck, Timer } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import "./manufacturing-workbench-pages.css";
import "./manufacturing-oee.css";

type Center = { id:string; code:string; name:string; isActive:boolean; availableMinutes:number; operatingMinutes:number; plannedMinutes:number; goodQuantity:number; scrapQuantity:number; availabilityPercent:number|null; performancePercent:number|null; qualityPercent:number|null; oeePercent:number|null; completedOperationCount:number; orderCount:number };
type Daily = { date:string; availableMinutes:number; operatingMinutes:number; plannedMinutes:number; oeePercent:number|null; completedOperationCount:number };
type Totals = Omit<Center,"id"|"code"|"name"|"isActive">;
type Payload = { from:string; to:string; workCenters:Center[]; total:Totals; daily:Daily[] };
const dateText=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const fmt=(n:number)=>n.toLocaleString("tr-TR",{maximumFractionDigits:2});
const percent=(n:number|null)=>n==null?"—":`%${fmt(n)}`;
const pctTone=(n:number|null)=>n==null?"":n<40?" is-bad":n<60?" is-warn":" is-ok";
function Trend({days}:{days:Daily[]}) {
  const width=900,height=150,pad=24, usable=width-pad*2, points=days.map((d,i)=>({x:pad+(days.length<2?usable/2:i*usable/(days.length-1)),y:d.oeePercent==null?null:height-pad-(Math.min(100,d.oeePercent)/100)*(height-pad*2),d}));
  const segments:string[]=[];let current:string[]=[];for(const p of points){if(p.y==null){if(current.length)segments.push(current.join(" "));current=[];}else current.push(`${p.x},${p.y}`)}if(current.length)segments.push(current.join(" "));
  const dates=days.length?[days[0].date,days[Math.floor((days.length-1)/2)].date,days.at(-1)!.date]:[];
  return <div className="moee-chart-wrap"><svg className="moee-chart" viewBox={`0 0 ${width} ${height+25}`} role="img" aria-label="Günlük OEE eğilimi"><line x1={pad} x2={width-pad} y1={height-pad} y2={height-pad}/><line x1={pad} x2={width-pad} y1={pad} y2={pad}/><text x="0" y={pad+4}>100%</text><text x="0" y={height-pad+4}>0%</text>{segments.map((s,i)=><polyline key={i} points={s} fill="none"/>)}{points.map((p,i)=>p.y==null?null:<circle key={i} cx={p.x} cy={p.y} r="2.5"/>)}{dates.map((d,i)=><text key={`${d}-${i}`} x={i===0?pad:i===2?width-pad:width/2} y={height+16} textAnchor={i===0?"start":i===2?"end":"middle"}>{new Date(`${d}T12:00:00`).toLocaleDateString("tr-TR",{day:"2-digit",month:"short"})}</text>)}</svg></div>;
}
export default function ManufacturingOeePage({token}:{token:string}) {
  const [to,setTo]=useState(()=>dateText(new Date()));const [from,setFrom]=useState(()=>{const d=new Date();d.setDate(d.getDate()-29);return dateText(d)});
  const [workCenterId,setWorkCenterId]=useState("");const [data,setData]=useState<Payload|null>(null);const [centerOptions,setCenterOptions]=useState<Center[]>([]);const [loading,setLoading]=useState(false);const [error,setError]=useState("");
  const load=useCallback(async()=>{setLoading(true);setError("");try{const q=new URLSearchParams({from,to});if(workCenterId)q.set("workCenterId",workCenterId);const r=await authenticatedFetch(`/api/manufacturing/oee?${q}`,token);if(!r.ok)throw new Error((await r.json().catch(()=>null))?.error??`OEE raporu alınamadı (${r.status}).`);const result=await r.json() as Payload;setData(result);setCenterOptions(previous=>{const merged=new Map(previous.map(c=>[c.id,c]));result.workCenters.forEach(c=>merged.set(c.id,c));return [...merged.values()]})}catch(e){setError((e as Error).message)}finally{setLoading(false)}},[token,from,to,workCenterId]);
  useEffect(()=>{void load()},[load]);
  const cards=useMemo(()=>[{id:"oee",label:"OEE",value:percent(data?.total.oeePercent??null),icon:Gauge,tone:(data?.total.oeePercent??100)<40?"bad" as const:(data?.total.oeePercent??100)<60?"warn" as const:"primary" as const},{id:"availability",label:"Kullanılabilirlik",value:percent(data?.total.availabilityPercent??null),icon:Timer},{id:"performance",label:"Performans",value:percent(data?.total.performancePercent??null),icon:Activity},{id:"quality",label:"Kalite",value:percent(data?.total.qualityPercent??null),icon:ShieldCheck}], [data]);
  const rows=data?.workCenters??[];
  return <div className="manufacturing-page manufacturing-workbench list-v2 manufacturing-oee"><PageCommandsSlot commands={{refresh:loading?{disabledReason:"Yükleniyor"}:{run:()=>void load()}}}/><ListPageHeader title="Verimlilik (OEE)" count={data?.total.orderCount??null} countLabel="emir"/>
    <ListSummaryCards cards={cards}/>
    <div className="mwb-toolbar mwb-list-filters nx-filter-panel" role="group" aria-label="OEE süzgeçleri"><label>Başlangıç<input aria-label="Başlangıç tarihi" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Bitiş<input aria-label="Bitiş tarihi" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><label>İş merkezi<select aria-label="İş merkezi" value={workCenterId} onChange={e=>setWorkCenterId(e.target.value)}><option value="">Tümü</option>{centerOptions.map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label></div>
    {error&&<div className="mwb-error" role="alert">{error}</div>}
    <div className="mwb-table-wrap"><table className="mwb-table"><thead><tr><th>İş merkezi</th><th>Kullanılabilir dk</th><th>Çalışma dk</th><th>Planlanan dk</th><th>İyi</th><th>Fire</th><th>Kullanılabilirlik %</th><th>Performans %</th><th>Kalite %</th><th>OEE %</th><th>Tamamlanan operasyon</th></tr></thead><tbody>{rows.map(c=><tr key={c.id} className="moee-row" onClick={()=>setWorkCenterId(c.id)}><td><b>{c.code}</b><small>{c.name}{!c.isActive?" · Pasif":""}</small></td><td>{fmt(c.availableMinutes)}</td><td>{fmt(c.operatingMinutes)}</td><td>{fmt(c.plannedMinutes)}</td><td>{fmt(c.goodQuantity)}</td><td>{fmt(c.scrapQuantity)}</td>{[c.availabilityPercent,c.performancePercent,c.qualityPercent,c.oeePercent].map((v,i)=><td key={i}><span className={`moee-percent${pctTone(v)}`}>{percent(v)}<i><u style={{width:`${Math.max(0,Math.min(100,v??0))}%`}}/></i></span></td>)}<td>{c.completedOperationCount}</td></tr>)}</tbody><tfoot><tr><th>Toplam</th><td>{fmt(data?.total.availableMinutes??0)}</td><td>{fmt(data?.total.operatingMinutes??0)}</td><td>{fmt(data?.total.plannedMinutes??0)}</td><td>{fmt(data?.total.goodQuantity??0)}</td><td>{fmt(data?.total.scrapQuantity??0)}</td>{[data?.total.availabilityPercent??null,data?.total.performancePercent??null,data?.total.qualityPercent??null,data?.total.oeePercent??null].map((v,i)=><td key={i}><span className={`moee-percent${pctTone(v)}`}>{percent(v)}<i><u style={{width:`${Math.max(0,Math.min(100,v??0))}%`}}/></i></span></td>)}<td>{data?.total.completedOperationCount??0}</td></tr></tfoot></table>{data?.total.completedOperationCount===0&&!loading&&<p className="mwb-empty">Bu aralıkta tamamlanan operasyon yok.</p>}</div>
    <section className="moee-trend"><h2>Günlük eğilim</h2><Trend days={data?.daily??[]}/></section><p className="moee-note">OEE = Kullanılabilirlik × Performans × Kalite. Kullanılabilirlik çalışma takvimine göre hesaplanır.</p>
  </div>;
}
