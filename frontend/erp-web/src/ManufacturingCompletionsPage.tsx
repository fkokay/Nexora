import "./custom-page/data-table-grid.css";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, PackageCheck, Scale, Trash2 } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import { ListPagination } from "./list-page/ListPagination";
import { ManufacturingListGrid } from "./manufacturing/ManufacturingListGrid";
import "./manufacturing-workbench-pages.css";

type Row = { id:string; orderCode:string; completedAt:string; productCode:string; productName:string; warehouseName:string; plannedQuantity:number; actualGoodQuantity:number; scrapQuantity:number; scrapRatePercent:number; scrapReason:string|null; actualTotalCostBase:number|null; unitCostBase:number|null };
type Payload = { items:Row[]; page:number; pageSize:number; totalCount:number; orderCount:number; totalGoodQuantity:number; totalScrapQuantity:number; scrapRatePercent:number; scrapReasons:{reason:string;orderCount:number;scrapQuantity:number}[] };
type Props = { token:string; onNavigate:(page:"manufacturing-orders")=>void };
const day = (date:Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const amount = (value:number|null) => value==null ? "—" : value.toLocaleString("tr-TR",{maximumFractionDigits:2});
export default function ManufacturingCompletionsPage({token,onNavigate}:Props) {
  const [to,setTo]=useState(()=>day(new Date())); const [from,setFrom]=useState(()=>{const d=new Date();d.setDate(d.getDate()-29);return day(d);});
  const [q,setQ]=useState("");const [onlyScrap,setOnlyScrap]=useState(false);const [page,setPage]=useState(1);const [data,setData]=useState<Payload|null>(null);const [loading,setLoading]=useState(false);const [error,setError]=useState("");
  const loadSeq = useRef(0);
  const load=useCallback(async()=>{
    const seq=++loadSeq.current;
    setLoading(true);setError("");
    try {
      const p=new URLSearchParams({from,to,page:String(page),pageSize:"25"});
      if(q.trim())p.set("q",q.trim());if(onlyScrap)p.set("onlyScrap","true");
      const r=await authenticatedFetch(`/api/manufacturing/completions?${p}`,token);
      if(!r.ok)throw new Error((await r.json().catch(()=>null))?.error??`Bildirimler alınamadı (${r.status}).`);
      const result=await r.json() as Payload;
      if(seq===loadSeq.current)setData(result);
    } catch(e){if(seq===loadSeq.current)setError((e as Error).message);}
    finally{if(seq===loadSeq.current)setLoading(false);}
  },[token,from,to,q,onlyScrap,page]);
  useEffect(()=>{void load();},[load]);
  const cards=useMemo(()=>[{id:"orders",label:"Tamamlanan emir",value:data?.orderCount??0,icon:CheckCircle2},{id:"good",label:"İyi miktar",value:amount(data?.totalGoodQuantity??0),icon:PackageCheck},{id:"scrap",label:"Fire miktarı",value:amount(data?.totalScrapQuantity??0),icon:Trash2,tone:(data?.totalScrapQuantity??0)>0?"warn" as const:"ok" as const},{id:"rate",label:"Fire oranı",value:`%${amount(data?.scrapRatePercent??0)}`,icon:Scale}], [data]);
  return <div className="manufacturing-page manufacturing-workbench list-v2 manufacturing-completions">
    <PageCommandsSlot commands={{refresh:loading?{disabledReason:"Yükleniyor"}:{run:()=>void load()}}}/><ListPageHeader title="Üretim bildirimleri" count={data?.totalCount??null} countLabel="emir"/>
    <ListSummaryCards cards={cards}/>
    <div className="mwb-toolbar mwb-list-filters nx-filter-panel" role="group" aria-label="Üretim bildirimi süzgeçleri">
      <label>Arama<input aria-label="Emir veya mamul ara" type="search" value={q} placeholder="Emir kodu, mamul kodu veya adı" onChange={e=>{setPage(1);setQ(e.target.value)}}/></label>
      <label>Başlangıç<input aria-label="Başlangıç tarihi" type="date" value={from} onChange={e=>{setPage(1);setFrom(e.target.value)}}/></label>
      <label>Bitiş<input aria-label="Bitiş tarihi" type="date" value={to} onChange={e=>{setPage(1);setTo(e.target.value)}}/></label>
      <label className="mwb-check"><input type="checkbox" checked={onlyScrap} onChange={e=>{setPage(1);setOnlyScrap(e.target.checked)}}/>Yalnız fireli</label>
    </div>
    {error&&<div className="mwb-error" role="alert">{error}</div>}
    <ManufacturingListGrid gridId="manufacturing-completions" label="Üretim bildirimi kayıtları"
      widths={[150, 122, 175, 140, 105, 80, 80, 85, 150, 115]}
      page={{page,pageSize:25,total:data?.totalCount??0}} loading={loading}>
      <thead><tr><th>Tamamlanma</th><th>Emir kodu</th><th>Mamul</th><th>Depo</th><th className="nx-num">Planlanan</th><th className="nx-num">İyi</th><th className="nx-num">Fire</th><th className="nx-num">Fire %</th><th>Neden</th><th className="nx-num">Birim maliyet</th></tr></thead>
      <tbody>{(data?.items??[]).map(x=><tr key={x.id}>
        <td>{new Intl.DateTimeFormat("tr-TR",{dateStyle:"short",timeStyle:"short"}).format(new Date(x.completedAt))}</td>
        <td><button type="button" className="mwb-link" onClick={()=>onNavigate("manufacturing-orders")}>{x.orderCode}</button></td>
        <td><b>{x.productCode}</b><small>{x.productName}</small></td><td>{x.warehouseName}</td>
        <td className="nx-num">{amount(x.plannedQuantity)}</td><td className="nx-num">{amount(x.actualGoodQuantity)}</td>
        <td className="nx-num">{amount(x.scrapQuantity)}</td><td className="nx-num">%{amount(x.scrapRatePercent)}</td>
        <td>{x.scrapReason??"—"}</td><td className="nx-num">{amount(x.unitCostBase)}</td>
      </tr>)}</tbody>
    </ManufacturingListGrid>
    <ListPagination page={page} total={data?.totalCount??0} pageSize={25} loading={loading} onPageChange={setPage}/>
    <section className="mwb-reasons tenant-page-embedded-grid" aria-label="Fire nedenleri"><h2>Fire nedenleri</h2><AdvancedDataGrid gridId="manufacturing-completion-scrap-reasons" aria-label="Fire nedenleri tablosu" embedded workspaceSettings fillColumns initialColumnWidths={[210, 110, 120]} hideFilters hidePivot hideExport hideExportCommand enableRowSelection={false} hideFooter fixedPageSize={Math.max(25,data?.scrapReasons.length ?? 0)}><thead><tr><th>Neden</th><th>Emir sayısı</th><th>Toplam fire</th></tr></thead><tbody>{(data?.scrapReasons??[]).map(x=><tr key={x.reason}><td>{x.reason}</td><td className="nx-num" data-grid-sort-value={x.orderCount}>{x.orderCount}</td><td className="nx-num" data-grid-sort-value={x.scrapQuantity}>{amount(x.scrapQuantity)}</td></tr>)}</tbody></AdvancedDataGrid>{!data?.scrapReasons.length&&<p className="mwb-empty">Fire kaydı yok.</p>}</section>
  </div>;
}
