import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, PackageCheck, Scale, Trash2 } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import { ListPagination } from "./list-page/ListPagination";
import "./manufacturing-workbench-pages.css";

type Row = { id:string; orderCode:string; completedAt:string; productCode:string; productName:string; warehouseName:string; plannedQuantity:number; actualGoodQuantity:number; scrapQuantity:number; scrapRatePercent:number; scrapReason:string|null; actualTotalCostBase:number|null; unitCostBase:number|null };
type Payload = { items:Row[]; page:number; pageSize:number; totalCount:number; orderCount:number; totalGoodQuantity:number; totalScrapQuantity:number; scrapRatePercent:number; scrapReasons:{reason:string;orderCount:number;scrapQuantity:number}[] };
type Props = { token:string; onNavigate:(page:"manufacturing-orders")=>void };
const day = (date:Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const amount = (value:number|null) => value==null ? "—" : value.toLocaleString("tr-TR",{maximumFractionDigits:2});
export default function ManufacturingCompletionsPage({token,onNavigate}:Props) {
  const [to,setTo]=useState(()=>day(new Date())); const [from,setFrom]=useState(()=>{const d=new Date();d.setDate(d.getDate()-29);return day(d);});
  const [q,setQ]=useState("");const [onlyScrap,setOnlyScrap]=useState(false);const [page,setPage]=useState(1);const [data,setData]=useState<Payload|null>(null);const [loading,setLoading]=useState(false);const [error,setError]=useState("");
  const load=useCallback(async()=>{setLoading(true);setError("");try{const p=new URLSearchParams({from,to,page:String(page),pageSize:"25"});if(q.trim())p.set("q",q.trim());if(onlyScrap)p.set("onlyScrap","true");const r=await authenticatedFetch(`/api/manufacturing/completions?${p}`,token);if(!r.ok)throw new Error((await r.json().catch(()=>null))?.error??`Bildirimler alınamadı (${r.status}).`);setData(await r.json() as Payload);}catch(e){setError((e as Error).message);}finally{setLoading(false);}},[token,from,to,q,onlyScrap,page]);
  useEffect(()=>{void load();},[load]); useEffect(()=>{setPage(1);},[from,to,q,onlyScrap]);
  const cards=useMemo(()=>[{id:"orders",label:"Tamamlanan emir",value:data?.orderCount??0,icon:CheckCircle2},{id:"good",label:"İyi miktar",value:amount(data?.totalGoodQuantity??0),icon:PackageCheck},{id:"scrap",label:"Fire miktarı",value:amount(data?.totalScrapQuantity??0),icon:Trash2,tone:(data?.totalScrapQuantity??0)>0?"warn" as const:"ok" as const},{id:"rate",label:"Fire oranı",value:`%${amount(data?.scrapRatePercent??0)}`,icon:Scale}], [data]);
  return <div className="manufacturing-page manufacturing-workbench list-v2 manufacturing-completions">
    <PageCommandsSlot commands={{refresh:loading?{disabledReason:"Yükleniyor"}:{run:()=>void load()}}}/><ListPageHeader title="Üretim bildirimleri" count={data?.totalCount??null} countLabel="emir"/>
    <div className="mwb-toolbar" role="group" aria-label="Üretim bildirimi süzgeçleri"><label>Arama<input aria-label="Emir veya mamul ara" type="search" value={q} placeholder="Emir kodu, mamul kodu veya adı" onChange={e=>setQ(e.target.value)}/></label><label>Başlangıç<input aria-label="Başlangıç tarihi" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Bitiş<input aria-label="Bitiş tarihi" type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><label className="mwb-check"><input type="checkbox" checked={onlyScrap} onChange={e=>setOnlyScrap(e.target.checked)}/>Yalnız fireli</label></div>
    {error&&<div className="mwb-error" role="alert">{error}</div>}<ListSummaryCards cards={cards}/>
    <div className="mwb-table-wrap"><table className="mwb-table"><thead><tr><th>Tamamlanma</th><th>Emir kodu</th><th>Mamul</th><th>Depo</th><th>Planlanan</th><th>İyi</th><th>Fire</th><th>Fire %</th><th>Neden</th><th>Birim maliyet</th></tr></thead><tbody>{(data?.items??[]).map(x=><tr key={x.id}><td>{new Intl.DateTimeFormat("tr-TR",{dateStyle:"short",timeStyle:"short"}).format(new Date(x.completedAt))}</td><td><button className="mwb-link" onClick={()=>onNavigate("manufacturing-orders")}>{x.orderCode}</button></td><td><b>{x.productCode}</b><small>{x.productName}</small></td><td>{x.warehouseName}</td><td>{amount(x.plannedQuantity)}</td><td>{amount(x.actualGoodQuantity)}</td><td>{amount(x.scrapQuantity)}</td><td>%{amount(x.scrapRatePercent)}</td><td>{x.scrapReason??"—"}</td><td>{amount(x.unitCostBase)}</td></tr>)}</tbody></table>{!data?.items.length&&!loading&&<p className="mwb-empty">Bu süzgeçlerle eşleşen üretim bildirimi yok.</p>}</div>
    <section className="mwb-reasons" aria-label="Fire nedenleri"><h2>Fire nedenleri</h2><table className="mwb-table"><thead><tr><th>Neden</th><th>Emir sayısı</th><th>Toplam fire</th></tr></thead><tbody>{(data?.scrapReasons??[]).map(x=><tr key={x.reason}><td>{x.reason}</td><td>{x.orderCount}</td><td>{amount(x.scrapQuantity)}</td></tr>)}</tbody></table>{!data?.scrapReasons.length&&<p className="mwb-empty">Fire kaydı yok.</p>}</section>
    <ListPagination page={page} total={data?.totalCount??0} pageSize={25} loading={loading} onPageChange={setPage}/>
  </div>;
}
