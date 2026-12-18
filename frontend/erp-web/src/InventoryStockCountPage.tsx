import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, ClipboardList, LockKeyhole, Plus, RotateCcw, ScanBarcode } from "lucide-react";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { authenticatedFetch } from "./authApi";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { ListPageHeader } from "./list-page/ListPageHeader";
import "./inventory-stock-count.css";

const route = "/api/warehouses/stock-counts";
type Status = "Draft" | "PendingReview" | "Posted" | "Cancelled" | "Stale" | "Reversed";
const states: Record<Status, string> = { Draft:"Taslak", PendingReview:"Onay bekliyor", Posted:"Onaylandı",
  Cancelled:"Vazgeçildi", Stale:"Yeniden sayım gerekli", Reversed:"Geri alındı" };
type Warehouse = { id:string; name:string; code:string; isActive:boolean };
type Bin = { id:string; code:string; name:string };
type ScopeInfo = { mode:"location"|"warehouse"|"unavailable"; locations:Bin[]; reason:string|null };
type WarehouseScope = { warehouse:string; token:string; info:ScopeInfo|null };
type Line = { id:string; itemCode:string; itemName:string; unitCode:string; trackingCode:string; trackingMode:string;
  expectedQuantity:number; countedQuantity:number|null; note:string|null };
type Count = { id:string; warehouseId:string; locationId:string|null; cutoffAt:string; revision:number; status:Status; isOwn:boolean;
  journalEntryId:string|null; focusLine?:string|null; reversalReason?:string|null; lines:Line[] };
type Summary = Omit<Count,"lines"|"journalEntryId"> & { warehouseName:string|null; locationCode:string|null };
type Rights = { create:boolean; update:boolean; execute:boolean };
type Edit = { value:string; note:string };
const noRights: Rights = { create:false, update:false, execute:false };
const format = (n:number) => n.toLocaleString("tr-TR",{maximumFractionDigits:4});
const localTime = (s:string) => new Date(s).toLocaleString("tr-TR",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Istanbul"});
const numeric = (s:string) => s.trim()==="" ? null : /^\d+([.,]\d{1,4})?$/.test(s.trim()) ? Number(s.replace(",",".")) : NaN;
const inputValue = (q:number|null) => q===null ? "" : String(q).replace(".",",");
const noop = () => {};

export default function InventoryStockCountPage({token}:{token:string}) {
  const [warehouses,setWarehouses]=useState<Warehouse[]>([]), [scope,setScope]=useState<WarehouseScope|null>(null);
  const [summaries,setSummaries]=useState<Summary[]>([]), [rights,setRights]=useState<Rights>(noRights);
  const [warehouse,setWarehouse]=useState(""), [bin,setBin]=useState("");
  const [scopeRefresh,setScopeRefresh]=useState(0);
  const scoped=scope?.warehouse===warehouse&&scope.token===token?scope.info:null;
  const bins=scoped?.mode==="location"?scoped.locations:[];
  const rackless=scoped?.mode==="warehouse";
  const [count,setCount]=useState<Count|null>(null), [edits,setEdits]=useState<Record<string,Edit>>({});
  const [code,setCode]=useState(""), [extra,setExtra]=useState(false), [tracking,setTracking]=useState(""), [expiry,setExpiry]=useState("");
  const [reason,setReason]=useState(""), [decision,setDecision]=useState<"approve"|"cancel"|"reverse"|null>(null);
  const [error,setError]=useState(""), [info,setInfo]=useState(""), [busy,setBusy]=useState(false);
  const mutation=useRef(false), pendingFocus=useRef<string|null>(null), formRoot=useRef<HTMLDivElement>(null);
  const stableStart=useRef<{warehouse:string;locationId:string|null;id:string}|null>(null);

  const request=useCallback(async <T,>(path:string,init?:RequestInit):Promise<T>=>{
    const response=await authenticatedFetch(path,token,init);
    const body=await response.json().catch(()=>null);
    if(!response.ok) throw new Error(body?.error || Object.values(body?.errors??{}).flat().join(" ")
      || (response.status===403 ? "Bu işlem için stok sayımı yetkiniz yok." : "Sayım işlemi tamamlanamadı."));
    return body as T;
  },[token]);
  const loadSummaries=useCallback(async(signal?:AbortSignal)=>{
    const results=await request<Summary[]>(route,{signal});
    if(!signal?.aborted) setSummaries(results);
  },[request]);
  useEffect(()=>{
    const c=new AbortController();
    void Promise.all([request<Warehouse[]>("/api/warehouses?activeOnly=true",{signal:c.signal}).then(rows=>{
      if(!c.signal.aborted) setWarehouses(rows.filter(x=>x.isActive));
    }),loadSummaries(c.signal)]).catch(e=>{if(!c.signal.aborted) setError((e as Error).message);});
    return ()=>c.abort();
  },[loadSummaries,request]);
  const countId=count?.id;
  useEffect(()=>{
    const c=new AbortController(); setRights(noRights);
    void request<Rights>(route+"/capabilities"+(countId?"?countId="+encodeURIComponent(countId):""),{signal:c.signal})
      .then(data=>{if(!c.signal.aborted) setRights(data);}).catch(e=>{if(!c.signal.aborted) setError((e as Error).message);});
    return ()=>c.abort();
  },[countId,request]);
  useEffect(()=>{
    // A saved count already has an immutable scope. Do not turn an old,
    // inactive warehouse into a read error by asking if a new count can start.
    if(countId) return;
    setScope(null);
    if(!warehouse) return;
    const c=new AbortController();
    void request<ScopeInfo>(route+"/scope?warehouseId="+encodeURIComponent(warehouse),{signal:c.signal})
      .then(info=>{
        if(!info||!["warehouse","location","unavailable"].includes(info.mode)||!Array.isArray(info.locations)
          ||!info.locations.every(row=>row&&typeof row.id==="string"&&typeof row.code==="string"&&typeof row.name==="string")
          ||(info.mode==="location")!==(info.locations.length>0))
          throw new Error("Depo sayım kapsamı doğrulanamadı.");
        if(!c.signal.aborted) setScope({warehouse,token,info});
      }).catch(e=>{if(!c.signal.aborted){setScope({warehouse,token,info:null});setError((e as Error).message);}});
    return ()=>c.abort();
  },[countId,request,scopeRefresh,token,warehouse]);
  const load=useCallback((loaded:Count)=>{
    setCount(loaded); setWarehouse(loaded.warehouseId); setBin(loaded.locationId??"");
    setEdits(Object.fromEntries(loaded.lines.map(line=>[line.id,{value:inputValue(line.countedQuantity),note:line.note??""}])));
    window.dispatchEvent(new Event("nexora:workspace-clean"));
    if(loaded.focusLine) pendingFocus.current=loaded.focusLine;
  },[]);
  const focusLine=(id:string)=>{
    Array.from(formRoot.current?.querySelectorAll<HTMLInputElement>("[data-sc-line]")??[])
      .find(node=>node.dataset.scLine===id&&node.getClientRects().length)?.focus();
  };
  useEffect(()=>{
    if(!pendingFocus.current||busy) return;
    const id=pendingFocus.current;pendingFocus.current=null;focusLine(id);
  },[count,busy]);
  const run=async(work:()=>Promise<void>)=>{
    if(mutation.current) return;
    mutation.current=true; setBusy(true); setError(""); setInfo("");
    try{await work();}catch(e){
      const message=(e as Error).message;setError(message);
      if(message.includes("raf tanımı veya raflı hareket")) {
        setScope(null);setScopeRefresh(value=>value+1);
      }
      if(count&&message.includes("Yeniden sayım gerekli")){
        try{load(await request<Count>(route+"/"+count.id));await loadSummaries();}catch{ /* original error stays */ }
      }
    }finally{mutation.current=false;setBusy(false);}
  };
  const write=(method:"POST"|"PUT",path:string,data:unknown)=>
    request<Count>(route+path,{method,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const edit=(line:Line)=>edits[line.id]??{value:inputValue(line.countedQuantity),note:line.note??""};
  const dirty=count?.status==="Draft"&&count.lines.some(line=>edit(line).value!==inputValue(line.countedQuantity)||edit(line).note!==(line.note??""));
  useEffect(()=>{
    if(!dirty) return;
    const guard=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true;};
    window.addEventListener("beforeunload",guard);
    return ()=>window.removeEventListener("beforeunload",guard);
  },[dirty]);
  const canLeave=()=>!dirty||window.confirm("Kaydedilmemiş değişiklikler bırakılacak. Devam edilsin mi?");
  const status=count?.status??"Draft";
  const editable=Boolean(count?.isOwn&&status==="Draft"&&rights.update);
  const canReview=Boolean(count&&!count.isOwn&&status==="PendingReview"&&rights.execute);
  const canReverse=Boolean(count&&!count.isOwn&&status==="Posted"&&rights.execute);
  const canCancel=Boolean(count?.isOwn&&rights.update&&(status==="Draft"||status==="PendingReview"));
  const blank=count?.lines.some(line=>numeric(edit(line).value)===null);
  const invalid=count?.lines.some(line=>{
    const n=numeric(edit(line).value);
    return n!==null&&(!Number.isFinite(n)||n>=1e14||line.trackingMode==="Serial"&&n!==0&&n!==1);
  });
  const wantsNote=count?.lines.some(line=>{
    const n=numeric(edit(line).value);
    return n!==null&&n!==line.expectedQuantity&&!edit(line).note.trim();
  });
  function payload(source:Count){
    return {revision:source.revision,lines:source.lines.map(line=>{
      const v=edit(line);const n=numeric(v.value);
      if(n!==null&&!Number.isFinite(n)) throw new Error("Miktar en fazla dört ondalık basamak içermelidir.");
      return {id:line.id,countedQuantity:n,note:v.note};
    })};
  }
  const clearScan=()=>{setCode("");setExtra(false);setTracking("");setExpiry("");setDecision(null);setReason("");};
  const open=(id:string)=>{
    if(!canLeave()) return;
    clearScan();void run(async()=>load(await request<Count>(route+"/"+id)));
  };
  const fresh=()=>{
    if(!canLeave()) return;
    setCount(null);setEdits({});clearScan();setError("");setInfo("");stableStart.current=null;
  };
  const canStart=Boolean(warehouse&&(rackless||bins.some(x=>x.id===bin))&&rights.create);
  const start=()=>void run(async()=>{
    if(!canStart) return;
    const locationId=rackless?null:bin;
    if(!stableStart.current||stableStart.current.warehouse!==warehouse||stableStart.current.locationId!==locationId)
      stableStart.current={warehouse,locationId,id:crypto.randomUUID()};
    load(await write("POST","",{id:stableStart.current.id,warehouseId:warehouse,locationId}));
    stableStart.current=null;await loadSummaries();
    setInfo(locationId===null?"Deponun sistem miktarları alındı. Fiziksel sayımı girebilirsiniz."
      :"Rafın sistem miktarları alındı. Fiziksel sayımı girebilirsiniz.");
  });
  const save=(submit:boolean)=>void run(async()=>{
    if(!count) return;
    load(await write("PUT","/"+count.id+(submit?"/submit":""),payload(count)));await loadSummaries();
    setInfo(submit?"Sayım ikinci yetkilinin onayına gönderildi. Stok henüz değişmedi.":"Taslak kaydedildi.");
  });
  const add=(event:FormEvent)=>{
    event.preventDefault();
    if(!count||!code.trim()||invalid) return;
    void run(async()=>{
      const normal=(s:string)=>s.trim().toLocaleUpperCase("tr-TR");
      const key=normal(code);
      const local=count.lines.filter(x=>normal(x.trackingCode)===key||normal(x.itemCode)===key&&(!tracking||normal(x.trackingCode)===normal(tracking)));
      if(local.length===1){focusLine(local[0].id);setCode("");return;}
      let base=count;
      if(dirty){base=await write("PUT","/"+count.id,payload(count));load(base);}
      try{
        load(await write("PUT","/"+base.id+"/line",{revision:base.revision,code:code.trim(),trackingCode:tracking.trim()||null,expiryDate:expiry||null}));
        clearScan();
      }catch(e){
        if(/lot|seri/i.test((e as Error).message)) setExtra(true);
        throw e;
      }
    });
  };
  const execute=()=>void run(async()=>{
    if(!count||!decision) return;
    load(await write(decision==="cancel"?"PUT":"POST","/"+count.id+"/"+decision,{revision:count.revision,...(decision==="reverse"?{reason}:{})}));
    setInfo(decision==="approve"?"Sayım onaylandı. Yalnızca farklar stok hareketine işlendi."
      :decision==="reverse"?"Sayım bağlı ters kayıtlarla geri alındı.":"Sayım iptal edildi; stok değişmedi.");
    setDecision(null);setReason("");await loadSummaries();
  });
  const refresh=()=>void run(async()=>{
    setScope(null);setScopeRefresh(value=>value+1);
    await loadSummaries();if(count&&!dirty) load(await request<Count>(route+"/"+count.id));
  });
  const warehouseName=warehouses.find(x=>x.id===warehouse)?.name??summaries.find(x=>x.id===countId)?.warehouseName;
  const binName=bins.find(x=>x.id===bin)?.code??summaries.find(x=>x.id===countId)?.locationCode;
  const stage=status==="Draft"?0:status==="PendingReview"?1:2;
  const patch=(line:Line,change:Partial<Edit>)=>setEdits(current=>({...current,[line.id]:{...(current[line.id]??edit(line)),...change}}));
  const label=(line:Line)=>(line.itemCode+(line.trackingCode?" "+line.trackingCode:""));
  const counted=(line:Line)=>editable?<input data-sc-line={line.id} aria-label={label(line)+" sayılan"}
    inputMode={line.trackingMode==="Serial"?"numeric":"decimal"} maxLength={19} placeholder="—" value={edit(line).value}
    onChange={e=>patch(line,{value:e.target.value})}/>:<span>{line.countedQuantity===null?"—":format(line.countedQuantity)}</span>;
  const note=(line:Line)=>editable?<input aria-label={label(line)+" açıklama"} maxLength={240} placeholder="—" value={edit(line).note}
    onChange={e=>patch(line,{note:e.target.value})}/>:<span>{line.note||"—"}</span>;
  const diff=(line:Line)=>{
    const n=numeric(edit(line).value);const d=n===null||!Number.isFinite(n)?null:Math.round((n-line.expectedQuantity)*10000)/10000;
    return <strong className={d===null||d===0?undefined:d<0?"nx-count-down":"nx-count-up"}>{d===null?"—":(d>0?"+":"")+format(d)}</strong>;
  };
  const saveButton=(mobile:boolean)=><button type="button" className={"secondary "+(mobile?"nx-count-mobile-save":"nx-count-header-save")}
    disabled={busy||invalid} onClick={()=>save(false)}>Taslak kaydet</button>;

  const warehouseWide=count?count.locationId===null:rackless;
  const scopeName=warehouseWide?"Tüm depo":binName;
  const scopeHere=warehouseWide?"depoda":"rafta";

  return <div className="nx-count-page list-v2" ref={formRoot} aria-busy={busy}>
    <PageCommandsSlot commands={{refresh:busy?{disabledReason:"İşlem sürüyor"}:{run:refresh},
      ...(editable?{save:busy||invalid?{disabledReason:"Miktarları kontrol edin"}:{run:()=>save(false)}}:{})}}/>
    <ListPageHeader listTitle={false} title="Stok Sayımı" description="Depo veya raf kapsamında fiziksel sayım"
      titleAside={count?<span className="nx-count-status">{states[count.status]}</span>:undefined}>
      {editable?saveButton(false):count&&rights.create?<button type="button" className="secondary" disabled={busy} onClick={fresh}><Plus size={16}/> Yeni sayım</button>:null}
    </ListPageHeader>
    <p className="nx-count-intro">Depo veya raf kapsamında fiziksel sayım</p>
    {count&&warehouseName&&scopeName&&<p className="nx-count-handheld-context">{warehouseName} · {scopeName}</p>}
    <ol className="nx-count-steps" aria-label="Sayım aşaması">
      {["Sayım","Fark inceleme","Onay"].map((step,n)=><li key={step} aria-current={stage===n?"step":undefined}><span>{n+1}</span>{step}</li>)}
    </ol>
    <div className={"nx-count-scope nx-filter-panel"+(count?" has-count":"")} role="group" aria-label="Sayım kapsamı">
      <label>Depo<select aria-label="Depo" value={warehouse} onChange={e=>{setScope(null);setWarehouse(e.target.value);setBin("");setError("");}} disabled={!!count||busy}>
        <option value="" hidden disabled>Depo seçin</option>
        {warehouse&&!warehouses.some(x=>x.id===warehouse)&&<option value={warehouse}>{warehouseName||"Depo"}</option>}
        {warehouses.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
      </select></label>
      {warehouseWide?<label>Kapsam<span className="nx-count-cutoff">Tüm depo (rafsız)</span></label>:
        <label>Raf<select aria-label="Raf" value={bin} onChange={e=>setBin(e.target.value)} disabled={bins.length===0||!!count||busy}>
          <option value="" hidden disabled>Raf seçin</option>
          {bin&&!bins.some(x=>x.id===bin)&&<option value={bin}>{binName||"Raf"}</option>}
          {bins.map(x=><option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}
        </select></label>}
      <label>Kesim zamanı<span className="nx-count-cutoff"><LockKeyhole size={15} aria-hidden="true"/> {count?localTime(count.cutoffAt):"Sayım başlatılırken belirlenir"}</span></label>
      <p>{!count&&scoped?.mode==="unavailable"
        ?scoped.reason||"Bu depoda sayım başlatılamaz."
        :`Kesimden sonra bu ${scopeHere} hareket olursa yeniden sayım gerekir.`}</p>
    </div>
    {error&&<p className="nx-count-error" role="alert">{error}</p>}
    {info&&<p className="nx-count-info" role="status">{info}</p>}
    {status==="Stale"&&<p className="nx-count-error" role="status">Bu {scopeHere} sayımdan sonra stok hareketi var. Önceki sayım korundu; yeni sayım başlatın.</p>}
    {!count&&<><div className="nx-count-start"><button type="button" className="primary" disabled={!canStart||busy}
      onClick={start}><ClipboardList size={17}/> Sayımı başlat</button></div>
      <section className="nx-count-recent" aria-label="Kayıtlı sayımlar"><h2>Kayıtlı sayımlar</h2>
        {summaries.length?<ul>{summaries.map(x=><li key={x.id}><button type="button" onClick={()=>open(x.id)} disabled={busy}>
          <strong>{x.warehouseName??"Depo"} · {x.locationId===null?"Tüm depo":x.locationCode??"Raf"}</strong><span>{localTime(x.cutoffAt)} · {states[x.status]}</span>
        </button></li>)}</ul>:<p>Henüz kayıtlı sayım yok.</p>}</section></>}
    {count&&<>
      {editable&&<form onSubmit={add} className="nx-count-scan">
        <div className="nx-count-scan-main"><label className="nx-count-input-icon"><ScanBarcode size={19} aria-hidden="true"/>
          <input aria-label="Barkod veya stok kodu" placeholder="Barkod veya stok kodu" value={code} maxLength={100}
            onChange={e=>setCode(e.target.value)} autoComplete="off" disabled={busy}/></label>
          <button type="submit" className="secondary" disabled={!code.trim()||busy||invalid}>Kalem ekle</button>
          <button type="button" className="secondary nx-count-toggle" onClick={()=>setExtra(!extra)} aria-expanded={extra}>
            <ChevronDown size={15} aria-hidden="true"/> Lot / seri ayrıntısı
          </button>
          <small>El terminali klavye gibi çalışır.</small>
        </div>
        {extra&&<div className="nx-count-tracking"><label>Lot / seri kodu<input value={tracking} maxLength={80} onChange={e=>setTracking(e.target.value)}/></label>
          <label>Son kullanma (yeni lot)<input type="date" value={expiry} onChange={e=>setExpiry(e.target.value)}/></label></div>}
      </form>}
      {count.lines.length?<><div className="nx-count-desktop">
        <AdvancedDataGrid gridId="inventory-stock-count" aria-label="Stok sayım satırları" initialColumnWidths={[285,138,78,94,106,82,216]} fillColumns
          hideSearch hideFilters hideExport hideExportCommand hidePivot hideFooter hideColumnChooser enableRowSelection={false}
          serverData={{page:1,pageSize:count.lines.length,total:count.lines.length,hideFooter:true,loading:busy,supported:{filters:false,sorting:false},onQueryChange:noop}}>
          <thead><tr><th>Stok</th><th>Lot / seri</th><th>Birim</th><th className="nx-num">Sistem</th><th>Sayılan</th><th className="nx-num">Fark</th><th>Açıklama</th></tr></thead>
          <tbody>{count.lines.map(line=><tr key={line.id}><td>{line.itemCode} · {line.itemName}</td><td>{line.trackingCode||"—"}</td><td>{line.unitCode}</td>
            <td className="nx-num">{format(line.expectedQuantity)}</td><td>{counted(line)}</td><td className="nx-num">{diff(line)}</td><td>{note(line)}</td></tr>)}</tbody>
        </AdvancedDataGrid></div>
        <ul className="nx-count-handheld" aria-label="El terminali sayım satırları">{count.lines.map(line=><li key={line.id}>
          <div><h2>{line.itemName}</h2><p>{line.itemCode}{line.trackingCode&&" · "+line.trackingCode}</p>
            <p>Sistem: <strong>{format(line.expectedQuantity)} {line.unitCode}</strong></p></div>
          <div><span>Sayılan</span>{counted(line)}<span>Fark: {diff(line)}</span></div><div className="nx-count-mobile-note">{note(line)}</div>
        </li>)}</ul></>:<p className="nx-count-empty">Bu {scopeHere} kayıtlı bakiye yok. Bulduğunuz ürünü barkod veya stok koduyla ekleyin.</p>}
      <p className="nx-count-guidance">Boş: sayılmadı <span>0: fiziksel olarak yok</span></p>
      {status==="PendingReview"&&count.isOwn&&<p className="nx-count-info">Sayımı yapan kişi onaylayamaz. İkinci bir yetkili incelemelidir.</p>}
      {status==="Posted"&&<p className="nx-count-info">{count.journalEntryId?"Stok farkı ve muhasebe fişi kaydedildi.":"Sayım kaydedildi. Muhasebe fişi gerektiren bir tutar oluşmadı."}</p>}
      {status==="Reversed"&&<p className="nx-count-info">Geri alma gerekçesi: {count.reversalReason||"—"}</p>}
      {decision&&<div className="nx-count-decision" role="group" aria-label="İşlem onayı"><strong>
        {decision==="approve"?"Sayımı onayla ve farkları işle":decision==="reverse"?"Sayımı ters kayıtla geri al":"Bu sayımdan vazgeç"}</strong>
        <p>{decision==="approve"?(warehouseWide?"Geçerli farklar bu depoya ve muhasebeye işlenir.":"Geçerli farklar bu rafa ve muhasebeye işlenir."):decision==="reverse"?
          `Bu ${scopeHere} yeni hareket yoksa sayım ve bağlı fiş birlikte ters çevrilir.`:"Sayım geçmişte kalır; stok değişmez."}</p>
        {decision==="reverse"&&<label>Geri alma gerekçesi<input value={reason} maxLength={240} onChange={e=>setReason(e.target.value)}/></label>}
        <div><button type="button" className="secondary" onClick={()=>setDecision(null)} disabled={busy}>Kapat</button>
          <button type="button" className="primary" onClick={execute} disabled={busy||decision==="reverse"&&reason.trim().length<3}>Onayla</button></div></div>}
      <div className="nx-count-actions">
        <button type="button" className="secondary" disabled={busy} onClick={fresh}>Sayım listesi</button>
        {canCancel&&<button type="button" className="secondary nx-count-cancel" disabled={busy} onClick={()=>setDecision("cancel")}>Vazgeç</button>}
        {editable&&<>{saveButton(true)}<button type="button" className="primary" disabled={busy||blank||invalid||wantsNote} title={blank?"Sayılmayan bir satır varsa önce miktarı girin.":wantsNote?"Fark olan satırlara açıklama girin.":undefined} onClick={()=>save(true)}>Onaya gönder</button></>}
        {canReview&&<button type="button" className="primary" disabled={busy} onClick={()=>setDecision("approve")}>Farkları onayla</button>}
        {canReverse&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setReason("");setDecision("reverse");}}><RotateCcw size={16}/> Geri al</button>}
      </div>
    </>}
  </div>;
}
