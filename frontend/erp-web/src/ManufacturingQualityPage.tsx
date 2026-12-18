import AdvancedDataGrid, { type GridPageTools } from "./AdvancedDataGrid";
import { NativeSelectEmptyOption } from "./design/NativeSelectEmptyOption";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardList, Maximize2, Percent, Printer } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import type { PageCommands } from "./commands/types";
import { DefinitionLayout } from "./list-page/DefinitionLayout";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { PagedTableFooter } from "./custom-page/PagedTableFooter";
import { ListSummaryCards } from "./list-page/ListSummaryCards";
import { StatusTag } from "./list-page/StatusTag";
import { QualityQuarantineReleasePanel, type QuarantineReleaseState } from "./manufacturing/QualityQuarantineReleasePanel";
import { confirmDialog } from "./confirmDialog";
import SearchableRecordPicker from "./SearchableRecordPicker";
import "./list-page/list-page-v2.css";
import "./manufacturing-workbench-pages.css";
import "./manufacturing-quality.css";
import "./list-page/action-bar-list-pages.css";

type Row={id:string;code:string;stage:number;stockItemId:string;stockCode:string;stockName:string;manufacturingOrderId:string|null;orderCode:string|null;supplierName:string|null;inspectedQuantity:number;acceptedQuantity:number;rejectedQuantity:number;result:number;status:number;createdAt:string;rowVersion:string;inspectedByEmployeeId:string|null;inspectorName:string|null};
type QuarantineTrace={trackingCode:string;quantity:number;expiryDate:string|null;isSerial:boolean};
type Detail=Row&{quarantineRelease?:QuarantineReleaseState|null;quarantineTracking?:QuarantineTrace[];quarantineTrackingRequired?:boolean;quarantineSourceError?:string|null;quarantineTransferCode?:string|null;manufacturingOrderOperationId:string|null;supplierId:string|null;warehouseId:string|null;defectReason:string|null;notes:string|null;cancelReason?:string|null};
type Page={items:Row[];page:number;pageSize:number;totalCount:number;openCount:number;closedCount:number;totalInspectedQuantity:number;totalAcceptedQuantity:number;totalRejectedQuantity:number;rejectionRatePercent:number};
const enumNo=(v:unknown,names:string[])=>typeof v==="number"?v:Math.max(0,names.indexOf(String(v)));
const normRow=<T extends {stage:unknown;status:unknown;result:unknown}>(r:T):T=>({...r,stage:enumNo(r.stage,["","Incoming","InProcess","Final"]),status:enumNo(r.status,["","Open","Closed","Cancelled"]),result:enumNo(r.result,["","Pending","Accepted","Rejected","PartiallyAccepted"])});
const labels={stage:["","Giriş","Ara","Son"],status:["","Açık","Kapalı","İptal"],result:["","Bekliyor","Kabul","Red","Kısmi"]};
const amount=(n:number)=>n.toLocaleString("tr-TR",{maximumFractionDigits:4});
const tone=(r:number)=>r===2?"ok" as const:r===3?"bad" as const:r===4?"warn" as const:"info" as const;
const pageSize = 200;
const defaultStatus = "1";
const qualityColumns = [135, 99, 80, 173, 116, 70, 64, 61, 90, 80];
const noClientQuery = () => {};
export default function ManufacturingQualityPage({token}:{token:string}){
 const [data,setData]=useState<Page|null>(null),[selected,setSelected]=useState<Detail|null>(null),[creating,setCreating]=useState(false),[q,setQ]=useState(""),[stage,setStage]=useState(""),[status,setStatus]=useState(defaultStatus),[draft,setDraft]=useState({stage:1,stockItemId:"",manufacturingOrderId:"",manufacturingOrderOperationId:"",supplierId:"",warehouseId:"",inspectedQuantity:"",notes:""}),[stocks,setStocks]=useState<any[]>([]),[orders,setOrders]=useState<any[]>([]),[people,setPeople]=useState<any[]>([]),[ops,setOps]=useState<any[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[closeOpen,setCloseOpen]=useState(false),[accepted,setAccepted]=useState(""),[rejected,setRejected]=useState(""),[defectReason,setDefectReason]=useState(""),[inspector,setInspector]=useState(""),[cancelOpen,setCancelOpen]=useState(false),[cancelReason,setCancelReason]=useState("");
 const request=useCallback(async<T,>(url:string,init?:RequestInit):Promise<T>=>{const r=await authenticatedFetch(url,token,{...init,headers:{"Content-Type":"application/json",...(init?.headers??{})}});if(!r.ok)throw new Error((await r.json().catch(()=>null))?.error??`İstek başarısız (${r.status})`);return r.status===204?undefined as T:await r.json() as T},[token]);
 const [rejectedTracking,setRejectedTracking]=useState<Record<string,string>>({});
 const finalRejection=selected?.stage===3&&Number(rejected)>0;
 const traceOptions=selected?.quarantineTracking??[];
 const traceRequired=finalRejection&&selected?.quarantineTrackingRequired===true;
 const rejectedTraceLines=traceOptions.flatMap(x=>{
  const quantity=Number(rejectedTracking[x.trackingCode]??"");
  return Number.isFinite(quantity)&&quantity>0?[{trackingCode:x.trackingCode,quantity}]:[];
 });
 const units=(quantity:number)=>Math.round(quantity*10000);
 const sameQuantity=(a:number,b:number)=>units(a)===units(b);
 const balanced=selected!=null&&sameQuantity(Number(accepted)+Number(rejected),selected.inspectedQuantity);
 const traceValid=!traceRequired||(rejectedTraceLines.length>0&&sameQuantity(rejectedTraceLines.reduce((n,x)=>n+x.quantity,0),Number(rejected))&&
  rejectedTraceLines.every(x=>x.quantity<=traceOptions.find(option=>option.trackingCode===x.trackingCode)!.quantity));
 const loadSeq=useRef(0);
 const [page, setPage] = useState(1);
 const [loading, setLoading] = useState(true);
 const [filtersOpen, setFiltersOpen] = useState(true);
 const [settingsHost, setSettingsHost] = useState<HTMLDivElement | null>(null);
 const gridTools = useRef<GridPageTools | null>(null);
 const filterCount = Number(!!stage) + Number(status !== defaultStatus);
 function resetQualityFilters() {
  setPage(1); setQ(""); setStage(""); setStatus(defaultStatus);
 }
 const load=useCallback(async()=>{
  const seq=++loadSeq.current;
  setLoading(true);
  try {
   const p=new URLSearchParams({page:String(page),pageSize:String(pageSize)});
   if(q.trim())p.set("q",q.trim());if(stage)p.set("stage",stage);if(status)p.set("status",status);
   const pg=await request<Page>(`/api/manufacturing/quality-inspections?${p}`);
   if(seq!==loadSeq.current)return;
   const lastPage=Math.max(1,Math.ceil(pg.totalCount/(pg.pageSize||pageSize)));
   if(page>lastPage){setPage(lastPage);return;}
   setData({...pg,items:(pg.items??[]).map(normRow)});
   setError("");
  } catch(e){if(seq===loadSeq.current)setError((e as Error).message);}
  finally{if(seq===loadSeq.current)setLoading(false);}
 },[q,stage,status,request,page]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{void Promise.all([request<any>("/api/stock/items?page=1&pageSize=200"),request<any>("/api/manufacturing/orders/search?q=MO"),request<any>("/api/manufacturing/operators"),request<any>("/api/customers?page=1&pageSize=200")]).then(([s,o,p,c])=>{setStocks(s.items??s);setOrders(o.items??o);setPeople(p);setSuppliers(c.items??c)}).catch(()=>{})},[request]);
 const [suppliers,setSuppliers]=useState<any[]>([]);
 async function searchStock(value:string){if(value.trim().length<2)return;try{const x=await request<any>(`/api/stock/items?q=${encodeURIComponent(value.trim())}&page=1&pageSize=50`);setStocks(x.items??x)}catch{}}
 async function searchOrders(value:string){if(value.trim().length<2)return;try{const x=await request<any>(`/api/manufacturing/orders/search?q=${encodeURIComponent(value.trim())}`);setOrders(x.items??x)}catch{}}
 async function searchSuppliers(value:string){if(value.trim().length<2)return;try{const x=await request<any>(`/api/customers?q=${encodeURIComponent(value.trim())}&page=1&pageSize=50`);setSuppliers(x.items??x)}catch{}}
 useEffect(()=>{if(draft.manufacturingOrderId)void request<any>(`/api/manufacturing/orders/${draft.manufacturingOrderId}`).then(x=>setOps(x.operations??[])).catch(()=>setOps([]));else setOps([])},[draft.manufacturingOrderId,request]);
 async function open(row:Row){try{const x=normRow(await request<Detail>(`/api/manufacturing/quality-inspections/${row.id}`));setSelected(x);setCreating(false);setDraft({stage:x.stage,stockItemId:x.stockItemId,manufacturingOrderId:x.manufacturingOrderId??"",manufacturingOrderOperationId:x.manufacturingOrderOperationId??"",supplierId:x.supplierId??"",warehouseId:x.warehouseId??"",inspectedQuantity:String(x.inspectedQuantity),notes:x.notes??""});setError("")}catch(e){setError((e as Error).message)}}
 function startNew(){setSelected(null);setCreating(true);setDraft({stage:1,stockItemId:"",manufacturingOrderId:"",manufacturingOrderOperationId:"",supplierId:"",warehouseId:"",inspectedQuantity:"",notes:""})}
 async function save(){setBusy(true);try{const body={...draft,stockItemId:draft.stockItemId,manufacturingOrderId:draft.manufacturingOrderId||null,manufacturingOrderOperationId:draft.manufacturingOrderOperationId||null,supplierId:draft.supplierId||null,warehouseId:draft.warehouseId||null,inspectedQuantity:Number(draft.inspectedQuantity),notes:draft.notes||null,rowVersion:selected?.rowVersion};const x=normRow(await request<Detail>(creating?"/api/manufacturing/quality-inspections":`/api/manufacturing/quality-inspections/${selected!.id}`,{method:creating?"POST":"PUT",body:JSON.stringify(body)}));setSelected(x);setCreating(false);if(x.stage===3)await open(x);await load()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 function beginClose(){
  if(!selected)return;
  setError("");setAccepted(String(selected.inspectedQuantity));setRejected("0");
  setDefectReason("");setInspector("");setRejectedTracking({});setCloseOpen(true);
 }
 async function close(){
  if(!selected||!balanced||!traceValid||finalRejection&&selected.quarantineSourceError)return;
  setBusy(true);setError("");
  try{
   await request(`/api/manufacturing/quality-inspections/${selected.id}/close`,{method:"POST",body:JSON.stringify({
    accepted:Number(accepted),rejected:Number(rejected),defectReason:defectReason||null,inspectedByEmployeeId:inspector||null,
    rowVersion:selected.rowVersion,...(traceRequired?{rejectedTracking:rejectedTraceLines}:{})
   })});
   setCloseOpen(false);await open(selected);await load();
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function cancel(){if(!selected)return;try{await request(`/api/manufacturing/quality-inspections/${selected.id}/cancel`,{method:"POST",body:JSON.stringify({reason:cancelReason})});setCancelOpen(false);setSelected(null);await load()}catch(e){setError((e as Error).message)}}
 async function beginCancel(){if(!selected||!(await confirmDialog({title:"Kalite kontrolünü iptal et",message:`${selected.code} iptal edilsin mi?`,tone:"danger",confirmLabel:"Devam et"})))return;setCancelReason("");setCancelOpen(true)}
 useEffect(()=>{const f=(e:KeyboardEvent)=>{if(e.key==="F2"){e.preventDefault();startNew()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"&&(creating||selected?.status===1)){e.preventDefault();void save()}};window.addEventListener("keydown",f);return()=>window.removeEventListener("keydown",f)});
 const commands:PageCommands={new:{run:startNew,primary:!creating&&!selected},save:{run:()=>void save(),disabledReason:busy||(!creating&&selected?.status!==1)?"Kaydedilemez":undefined,primary:creating||selected?.status===1},refresh:{run:()=>void load()},export:{run:async()=>{const x=await import("xlsx");const s=x.utils.json_to_sheet((data?.items??[]).map(r=>({Kod:r.code,Tarih:r.createdAt,Aşama:labels.stage[r.stage],Stok:r.stockCode,Emir:r.orderCode,Kontrol:r.inspectedQuantity,Kabul:r.acceptedQuantity,Red:r.rejectedQuantity,Sonuç:labels.result[r.result],Durum:labels.status[r.status]})));const b=x.utils.book_new();x.utils.book_append_sheet(b,s,"Kalite kontrol");x.writeFileXLSX(b,"kalite-kontrol.xlsx")}},more:selected?.status===1?[{id:"close",label:"Kapat",run:()=>void beginClose()},{id:"cancel",label:"İptal et",run:()=>void beginCancel()}]:[]};
 const paneOpen=creating||!!selected;const isOpen=creating||selected?.status===1;
 const filterFields = <div className="quality-list-filters" role="group" aria-label="Kalite kontrol süzgeçleri">
  <label>Aşama<select value={stage} onChange={event => { setStage(event.target.value); setPage(1); }}><option value="">Tümü</option><option value="1">Giriş</option><option value="2">Ara</option><option value="3">Son</option></select></label>
  <label>Durum<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="1">Açık</option><option value="2">Kapalı</option><option value="3">İptal</option><option value="">Tümü</option></select></label>
 </div>;
 return <main className="manufacturing-page list-v2 nx-quality">
 <PageCommandsSlot commands={commands}/>
 <ListPageHeader title="Kalite kontrol" renderBelowHeading={slot => <>
 {paneOpen && <div className="quality-detail-actions">{slot}</div>}
 {error&&!closeOpen&&<p role="alert" className="mwb-error">{error}</p>}
 <ListSummaryCards cards={[
  {id:"open",label:"Açık kontrol",value:data?.openCount??0,icon:ClipboardList},
  {id:"closed",label:"Kapanan",value:data?.closedCount??0,icon:CheckCircle2,tone:"ok"},
  {id:"rejected",label:"Red miktarı",value:amount(data?.totalRejectedQuantity??0),icon:AlertTriangle,tone:(data?.totalRejectedQuantity??0)>0?"warn":"primary"},
  {id:"rate",label:"Red oranı",value:`%${amount(data?.rejectionRatePercent??0)}`,icon:Percent},
 ]}/>
 <DefinitionLayout className="quality-definition" paneOpen={paneOpen} paneLabel="Kalite kontrol kaydı" list={
  <NativeListWorkspace embedded title="Kalite kontrol" className="quality-native-list"
   commands={<>
    <NativeListSearch label="Arama" placeholder="Kod, stok veya emir" value={q} onChange={value => { setQ(value); setPage(1); }} />
    <div className="quality-list-actions">{!paneOpen && slot}<div ref={setSettingsHost} className="quality-grid-settings" /></div>
   </>}
   filters={{ id:"quality-list-filters", label:"Filtreler", open:filtersOpen, content:filterFields, count:filterCount,
    leadingToggle:() => setFiltersOpen(open => !open), reset:{ label:"Sıfırla", enabled:!!filterCount || !!q, run:resetQualityFilters } }}
   footer={<PagedTableFooter workspace page={page} pageSize={data?.pageSize||pageSize} total={data?.totalCount??0} meta={[]}
    loading={loading} onPage={setPage} unavailable={!!error&&!data}
    settings={<span className="quality-page-size">Her sayfada {data?.pageSize||pageSize} kayıt</span>} />}
  >
  <AdvancedDataGrid gridId="manufacturing-quality" aria-label="Kalite kontrol kayıtları" className="mwb-grid quality-grid"
   initialColumnWidths={qualityColumns} initialPinned={{ 0:"left" }} fillColumns workspaceSettings settingsContainer={settingsHost}
   hideSearch hideFilters hidePivot hideExport hideExportCommand enableRowSelection={false} pageToolsRef={gridTools}
   workspaceAppearanceActions={<div className="quality-view-options">
    <button type="button" onClick={() => window.print()}><Printer size={14} aria-hidden="true" />Yazdır / PDF</button>
    <button type="button" onClick={() => gridTools.current?.toggleFullscreen()}><Maximize2 size={14} aria-hidden="true" />Tam ekran</button>
   </div>}
   serverData={{ page, pageSize:data?.pageSize||pageSize, total:data?.totalCount??0, loading, hideFooter:true,
    supported:{ filters:false, sorting:false }, onQueryChange:noClientQuery }}>
   <thead><tr><th>Kod</th><th>Tarih</th><th>Aşama</th><th>Stok</th><th>Emir</th><th className="nx-num">Kontrol</th><th className="nx-num">Kabul</th><th className="nx-num">Red</th><th>Sonuç</th><th>Durum</th></tr></thead>
   <tbody>{!loading && !error && data?.items.length === 0 && <tr><td className="table-empty" colSpan={10}>Filtrelerle eşleşen kayıt yok.</td></tr>}
   {(data?.items??[]).map(r=><tr key={r.id} onClick={()=>void open(r)} className={selected?.id===r.id?"is-selected":""}>
    <td><button type="button" className="mwb-link" onClick={e=>{e.stopPropagation();void open(r)}}>{r.code}</button></td>
    <td>{new Date(r.createdAt).toLocaleDateString("tr-TR")}</td><td>{labels.stage[r.stage]}</td>
    <td><b>{r.stockCode}</b><small>{r.stockName}</small></td><td>{r.orderCode??"—"}</td>
    <td className="nx-num">{amount(r.inspectedQuantity)}</td><td className="nx-num">{amount(r.acceptedQuantity)}</td><td className="nx-num">{amount(r.rejectedQuantity)}</td>
    <td><StatusTag tone={tone(r.result)}>{labels.result[r.result]}</StatusTag></td><td><span data-quality-status={r.status} className="quality-list-status">{labels.status[r.status]}</span></td>
   </tr>)}</tbody>
  </AdvancedDataGrid>
  </NativeListWorkspace>
 } pane={paneOpen?<section className="panel quality-form"><h2>{creating?"Yeni kalite kontrol":selected?.code}</h2>{selected?.status===3&&<p className="quality-cancelled" role="status">İptal edildi. Gerekçe: {selected.cancelReason||"—"}</p>}<label>Aşama<select disabled={!creating||busy} value={draft.stage} onChange={e=>setDraft({...draft,stage:Number(e.target.value),manufacturingOrderId:"",supplierId:""})}><option value={1}>Giriş</option><option value={2}>Ara</option><option value={3}>Son</option></select></label><label>Stok kartı<SearchableRecordPicker options={stocks.map((x:any)=>({id:x.id,label:`${x.code} · ${x.name}`}))} selectedId={creating?draft.stockItemId:selected?.stockItemId??""} selectedLabel={selected?`${selected.stockCode} · ${selected.stockName}`:undefined} onSelect={id=>setDraft({...draft,stockItemId:id})} onSearchChange={searchStock} title="Stok kartı seçin" placeholder="Stok kartı seçin" searchPlaceholder="Stok kodu veya adı" emptyMessage="Stok kartı bulunamadı" required disabled={!isOpen||busy}/></label>{draft.stage!==1&&<label>Üretim emri<SearchableRecordPicker options={orders.map((x:any)=>({id:x.id,label:x.code}))} selectedId={draft.manufacturingOrderId} selectedLabel={selected?.orderCode??undefined} onSelect={id=>setDraft({...draft,manufacturingOrderId:id,manufacturingOrderOperationId:""})} onSearchChange={searchOrders} title="Üretim emri seçin" placeholder="Üretim emri seçin" searchPlaceholder="Üretim emri kodu" emptyMessage="Üretim emri bulunamadı" required disabled={!isOpen||busy}/></label>}{draft.stage===2&&<label>Operasyon<select disabled={!isOpen||busy||!draft.manufacturingOrderId} value={draft.manufacturingOrderOperationId} onChange={e=>setDraft({...draft,manufacturingOrderOperationId:e.target.value})}><NativeSelectEmptyOption value={draft.manufacturingOrderOperationId}>Seçin</NativeSelectEmptyOption>{ops.map(x=><option key={x.id} value={x.id}>{x.sequence}. {x.workCenterName}</option>)}</select></label>}{draft.stage===1&&<label>Tedarikçi<SearchableRecordPicker options={suppliers.filter((x:any)=>x.type==="Supplier"||x.type==="Both").map((x:any)=>({id:x.id,label:`${x.code} · ${x.name}`}))} selectedId={draft.supplierId} selectedLabel={selected?.supplierName??undefined} onSelect={id=>setDraft({...draft,supplierId:id})} onSearchChange={searchSuppliers} title="Tedarikçi seçin" placeholder="Tedarikçi seçin" searchPlaceholder="Tedarikçi kodu veya adı" emptyMessage="Tedarikçi bulunamadı" disabled={!isOpen||busy}/></label>}<label>Kontrol miktarı<input disabled={!isOpen||busy} type="number" min="0.0001" step="0.0001" value={creating?draft.inspectedQuantity:selected?.inspectedQuantity??""} onChange={e=>setDraft({...draft,inspectedQuantity:e.target.value})}/></label><label>Not<textarea disabled={!isOpen||busy} maxLength={1000} value={creating?draft.notes:selected?.notes??""} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>{selected?.status===2&&<p>Kontrol eden: {selected.inspectorName??"—"}<br/>Red nedeni: {selected.defectReason??"—"}{selected.quarantineTransferCode&&<><br/>Karantinaya ayrılan: {amount(selected.rejectedQuantity)} · {selected.quarantineTransferCode}</>}</p>}{selected?.quarantineRelease&&<QualityQuarantineReleasePanel key={selected.id} state={selected.quarantineRelease} quantity={selected.rejectedQuantity}
   rowVersion={selected.rowVersion} submit={async(action,body)=>{
    await request(`/api/manufacturing/quality-inspections/${selected.id}/quarantine/${action}`,{method:"POST",body:JSON.stringify(body)});
    await open(selected);
   }}/>}{isOpen&&<button className="primary" disabled={busy} onClick={()=>void save()}>Kaydet</button>}</section>:null}/>
 </>} />
 {closeOpen&&<div className="mwb-overlay"><section className="mwb-dialog" role="dialog" aria-modal="true" aria-label="Kontrolü kapat">
  <h2>Kalite kontrolü kapat</h2>
  <p>Kontrol miktarı: {amount(selected?.inspectedQuantity??0)}</p>
  {error&&<p role="alert" className="mwb-error">{error}</p>}
  <label>Kabul<input type="number" min="0" step="0.0001" value={accepted} onChange={e=>setAccepted(e.target.value)}/></label>
  <label>Red<input type="number" min="0" step="0.0001" value={rejected} onChange={e=>setRejected(e.target.value)}/></label>
  <label>Red nedeni<textarea maxLength={500} value={defectReason} onChange={e=>setDefectReason(e.target.value)}/></label>
  {finalRejection&&<p>{selected?.quarantineSourceError??"Reddedilen mamuller kullanılabilir stoktan ayrılarak karantinaya alınır."}</p>}
  {traceRequired&&traceOptions.length>0&&<fieldset>
   <legend>Karantinaya alınacak lot ve seriler</legend>
   {traceOptions.map(option=><label key={option.trackingCode}>
    {option.isSerial?`Seri ${option.trackingCode}`:`Lot ${option.trackingCode} miktarı`}
    {option.isSerial
     ?<input type="checkbox" checked={rejectedTracking[option.trackingCode]==="1"} onChange={e=>setRejectedTracking({...rejectedTracking,[option.trackingCode]:e.target.checked?"1":""})}/>
     :<input type="number" min="0" max={option.quantity} step="0.0001" value={rejectedTracking[option.trackingCode]??""}
          onChange={e=>setRejectedTracking({...rejectedTracking,[option.trackingCode]:e.target.value})}/>}
    {option.expiryDate&&<small>Son kullanma: {option.expiryDate}</small>}
   </label>)}
  </fieldset>}
  {traceRequired&&!traceValid&&<p>Seçilen lot/seri miktarı red miktarına eşit olmalıdır.</p>}
  <label>Kontrol eden<select value={inspector} onChange={e=>setInspector(e.target.value)}><NativeSelectEmptyOption value={inspector}>Seçin</NativeSelectEmptyOption>{people.map(x=><option key={x.id} value={x.id}>{x.fullName}</option>)}</select></label>
  <p>{balanced?"Toplam uygun":"Kabul + red kontrol miktarına eşit olmalı"}</p>
  <div className="mwb-dialog-actions"><button onClick={()=>{setCloseOpen(false);setError("")}} disabled={busy}>Vazgeç</button>
   <button className="primary" disabled={busy||!balanced||!traceValid||!!(finalRejection&&selected?.quarantineSourceError)||(Number(rejected)>0&&!defectReason.trim())} onClick={()=>void close()}>Kapat</button></div>
 </section></div>}
 {cancelOpen&&<div className="mwb-overlay"><section className="mwb-dialog" role="dialog" aria-modal="true"><h2>Kalite kontrolü iptal et</h2><label>Gerekçe<textarea maxLength={500} value={cancelReason} onChange={e=>setCancelReason(e.target.value)}/></label><div className="mwb-dialog-actions"><button onClick={()=>setCancelOpen(false)}>Vazgeç</button><button className="danger" disabled={!cancelReason.trim()||busy} onClick={()=>void cancel()}>İptal et</button></div></section></div>}</main>
}
