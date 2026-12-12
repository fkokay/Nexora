import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Banknote, Plus, ScanBarcode, X } from "lucide-react";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import "./retail-quick-sale.css";

const path="/api/sales/quick-sale";
type Option={id:string;name:string;code?:string};
type Register={storeName:string;warehouseName:string;customerName:string;cashName:string;allowManualGrossPrice:boolean;currency:string};
type Options={warehouses:Option[];customers:Option[];cashAccounts:Option[];operators:Option[]};
type Item={id:string;code:string;name:string;barcode?:string;unitCode:string;vatPercent:number;grossPrice:number|null};
type Basket={item:Item;quantity:string;price:string;manual:boolean};
type Frozen={stockItemId:string;code:string;name:string;unitCode:string;quantity:number;grossPrice:number;vatPercent:number;manual:boolean;net:number;tax:number;total:number};
type Intent={id:string;createdAt:string;lines:Frozen[];invoice:{id:string;code:string;grandTotal:number;status:string;outstanding:number}|null;
  cashRequest:{requestId:string;amount:number}|null;cash:{code:string;amount:number;status:string}|null};
const money=(n:number)=>n.toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2})+" TL";
function read(value:string, decimals=2){
  if(!new RegExp("^\\d+(?:[.,]\\d{1,"+decimals+"})?$").test(value.trim())) return NaN;
  return Number(value.replace(",","."));
}
const round=(v:number)=>Math.round((v+Number.EPSILON)*100)/100;
const noUpdate=()=>{};
class WriteError extends Error { constructor(message:string, readonly code?:string){super(message);} }

export default function RetailQuickSalePage({token}:{token:string}){
  const [register,setRegister]=useState<Register|null>(null), [configured,setConfigured]=useState(false), [canConfigure,setCanConfigure]=useState(false);
  const [options,setOptions]=useState<Options|null>(null), [config,setConfig]=useState({storeName:"",warehouseId:"",customerId:"",cashAccountId:"",operatorId:"",allowManualGrossPrice:false});
  const [query,setQuery]=useState(""), [matches,setMatches]=useState<Item[]>([]), [basket,setBasket]=useState<Basket[]>([]);
  const [intent,setIntent]=useState<Intent|null>(null), [history,setHistory]=useState<Intent[]>([]);
  const [cash,setCash]=useState(""), [error,setError]=useState(""), [info,setInfo]=useState(""), [busy,setBusy]=useState(false);
  const [invoiceAttempted,setInvoiceAttempted]=useState(false), [canReplace,setCanReplace]=useState(false);
  const work=useRef(false), id=useRef<string|null>(null), cashKey=useRef<{requestId:string;amount:number}|null>(null);
  const scan=useRef<HTMLInputElement>(null);
  const api=useCallback(async <T,>(suffix:string,init?:RequestInit):Promise<T>=>{
    const res=await authenticatedFetch(path+suffix,token,init);
    const body=await res.json().catch(()=>null);
    if(!res.ok) throw new WriteError(body?.error||Object.values(body?.errors??{}).flat().join(" ")||
      (res.status===403?"Bu satış işlemi için yetkiniz yok.":"İşlem doğrulanamadı."),body?.code);
    return body as T;
  },[token]);
  const send=(suffix:string,body:unknown,method:"POST"|"PUT"="POST")=>api<unknown>(suffix,{method,body:JSON.stringify(body),headers:{"Content-Type":"application/json"}});
  const load=useCallback(async(signal?:AbortSignal)=>{
    const r=await api<{register:Register|null;canConfigure:boolean}>("/register",{signal});
    if(!signal?.aborted){setRegister(r.register);setCanConfigure(r.canConfigure);setConfigured(true);}
    const list=await api<Intent[]>("/intents",{signal});if(!signal?.aborted)setHistory(list);
  },[api]);
  useEffect(()=>{
    const c=new AbortController();void load(c.signal).catch(e=>{if(!c.signal.aborted)setError((e as Error).message);});
    return()=>c.abort();
  },[load]);
  const run=async(fn:()=>Promise<void>)=>{
    if(work.current)return;
    work.current=true;setBusy(true);setInfo("");setError("");
    try{await fn();}catch(e){setError((e as Error).message);}finally{work.current=false;setBusy(false);}
  };
  const adopt=(row:Intent)=>{
    setIntent(row);
    if(row.cashRequest)cashKey.current=row.cashRequest;
    else if(intent?.id!==row.id)cashKey.current=null;
    setCash(row.cashRequest?String(row.cashRequest.amount).replace(".",","):row.invoice?.outstanding?String(row.invoice.outstanding).replace(".",","):"");
  };
  const choose=(item:Item)=>{
    if(item.grossPrice===null&&!register?.allowManualGrossPrice){setError("Bu ürünün TRY fiyatı tanımlı değil.");return;}
    setBasket(now=>now.some(x=>x.item.id===item.id)?now.map(x=>x.item.id===item.id?{...x,quantity:String((read(x.quantity,4)||0)+1)}:x):
      [...now,{item,quantity:"1",price:item.grossPrice===null?"":String(item.grossPrice).replace(".",","),manual:item.grossPrice===null}]);
    setMatches([]);setQuery("");id.current=null;scan.current?.focus();
  };
  const find=(e:FormEvent)=>{
    e.preventDefault();if(!query.trim()||intent||!register)return;
    void run(async()=>{
      const items=await api<Item[]>("/items?q="+encodeURIComponent(query.trim()));
      const lower=query.trim().toLocaleLowerCase("tr-TR");
      const exact=items.filter(x=>x.code.toLocaleLowerCase("tr-TR")===lower||x.barcode?.toLocaleLowerCase("tr-TR")===lower);
      if(exact.length===1)choose(exact[0]);
      else if(items.length===1)choose(items[0]);
      else setMatches(items);
      if(!items.length)setInfo("Eşleşen uygun ürün bulunamadı.");
    });
  };
  const change=(stockId:string, patch:Partial<Basket>)=>{
    id.current=null;setBasket(rows=>rows.map(row=>row.item.id===stockId?{...row,...patch}:row));
  };
  const reset=()=>{
    if((intent&&!intent.invoice&&invoiceAttempted&&!canReplace)||busy)return;
    setBasket([]);setIntent(null);setQuery("");setMatches([]);setCash("");setInfo("");setError("");setInvoiceAttempted(false);setCanReplace(false);
    id.current=null;cashKey.current=null;scan.current?.focus();
  };
  const preview=()=>void run(async()=>{
    if(!basket.length)return;
    id.current??=crypto.randomUUID();
    await send("/intents",{id:id.current,lines:basket.map(x=>({
      stockItemId:x.item.id,quantity:read(x.quantity,4),grossPrice:x.manual?read(x.price):null,
      expectedGrossPrice:read(x.price),expectedVat:x.item.vatPercent,
    }))});
    adopt(await api<Intent>("/intents/"+id.current));
    setInfo("Tutarlar doğrulandı. Fatura onayından önce stok düşmez.");
  });
  const fetchIntent=(intentId:string)=>api<Intent>("/intents/"+intentId);
  const post=()=>void run(async()=>{
    if(!intent)return;
    const at=intent.id;setInvoiceAttempted(true);setCanReplace(false);
    try{await send("/intents/"+at+"/invoice",{});}
    catch(e){
      const actual=await fetchIntent(at).catch(()=>null);
      if(actual?.invoice){adopt(actual);setInfo("Fatura bulunup aynı satışa bağlandı. İkinci fatura oluşturulmadı.");return;}
      if(e instanceof WriteError&&e.code==="sales_invoice_not_posted")setCanReplace(true);
      throw e;
    }
    adopt(await fetchIntent(at));await load();
    setInfo("Fatura kaydedildi. Nakit tahsilat ayrı adımdır.");
  });
  const collect=()=>void run(async()=>{
    if(!intent?.invoice)return;
    const at=intent.id;
    const amount=read(cash);
    if(!Number.isFinite(amount)||amount<=0)throw new Error("Geçerli bir nakit tutarı girin.");
    const key=intent.cashRequest??cashKey.current??{requestId:crypto.randomUUID(),amount};
    if(key.amount!==amount)throw new Error("Bekleyen tahsilatı aynı tutarla yeniden deneyin.");
    cashKey.current=key;
    try{await send("/intents/"+at+"/cash",key);}
    catch(e){
      const actual=await fetchIntent(at).catch(()=>null);
      if(actual){adopt(actual);if(actual.cash){setInfo("Mevcut nakit tahsilat bulundu. İkinci tahsilat yapılmadı.");return;}}
      throw e;
    }
    adopt(await fetchIntent(at));await load();
    setInfo("Nakit tahsilat kasaya işlendi.");
  });
  const open=(value:Intent)=>void run(async()=>{
    adopt(await fetchIntent(value.id));setBasket([]);setQuery("");setMatches([]);setInvoiceAttempted(!value.invoice);setCanReplace(false);
  });
  const setup=()=>void run(async()=>setOptions(await api<Options>("/setup-options")));
  const saveRegister=(e:FormEvent)=>{
    e.preventDefault();void run(async()=>{
      await send("/register",{...config,operatorId:config.operatorId||null},"PUT");setOptions(null);await load();
      setInfo("Hızlı Satış mağaza ataması kaydedildi.");
    });
  };
  const selectable=(title:string,list:Option[],key:"warehouseId"|"customerId"|"cashAccountId"|"operatorId",optional=false)=>
    <label>{title}<select aria-label={title} value={config[key]} onChange={e=>setConfig({...config,[key]:e.target.value})} required={!optional}>
      <option value="">{optional?"Ben":"Seçin"}</option>
      {list.map(x=><option key={x.id} value={x.id}>{(x.code?x.code+" · ":"")+x.name}</option>)}
    </select></label>;
  const provisional=basket.map(x=>{
    const qty=read(x.quantity,4),price=read(x.price), amount=Number.isFinite(qty)&&Number.isFinite(price)?round(qty*price):0;
    const net=round(amount/(1+x.item.vatPercent/100)),tax=round(net*x.item.vatPercent/100);
    return {...x,net,tax,total:net+tax};
  });
  const sums=(lines:{net:number;tax:number;total:number}[])=>lines.reduce((a,b)=>({net:a.net+b.net,tax:a.tax+b.tax,total:a.total+b.total}),{net:0,tax:0,total:0});
  const totals=sums(intent?.lines??provisional);
  const invalid=basket.length===0||basket.length>50||basket.some(x=>!(read(x.quantity,4)>0)||read(x.quantity,4)>99999||!(read(x.price)>=0)||read(x.price)>9999999);
  return <div className="nx-pos list-v2" aria-busy={busy}>
    <ListPageHeader title="Hızlı Satış" description="Tek mağaza için iç satış ve nakit tahsilatı">
      {canConfigure&&<button className="secondary" type="button" onClick={setup} disabled={busy||!!intent&&!intent.invoice}>Mağaza ataması</button>}
      {intent&&(intent.invoice||canReplace||!invoiceAttempted)&&<button className="secondary" type="button" disabled={busy} onClick={reset}><Plus size={16}/> Yeni satış</button>}
    </ListPageHeader>
    {error&&<p className="nx-pos-error" role="alert">{error}</p>}
    {info&&<p className="nx-pos-note" role="status">{info}</p>}
    {options&&<form className="nx-pos-register nx-filter-panel" onSubmit={saveRegister}>
      <label>Mağaza adı<input aria-label="Mağaza adı" value={config.storeName} maxLength={100} required onChange={e=>setConfig({...config,storeName:e.target.value})}/></label>
      {selectable("Depo",options.warehouses,"warehouseId")}{selectable("Perakende müşterisi",options.customers,"customerId")}
      {selectable("TRY kasası",options.cashAccounts,"cashAccountId")}{selectable("Satış personeli",options.operators,"operatorId",true)}
      <label className="nx-pos-check"><input type="checkbox" checked={config.allowManualGrossPrice} onChange={e=>setConfig({...config,allowManualGrossPrice:e.target.checked})}/> Elle fiyat girişine izin ver</label>
      <div><button type="button" className="secondary" onClick={()=>setOptions(null)}>Kapat</button><button type="submit" className="primary" disabled={busy}>Atamayı kaydet</button></div>
    </form>}
    {configured&&!register&&!options&&<p className="nx-pos-note">Hızlı Satış için yönetici bir mağaza, depo, perakende müşterisi ve TRY kasası atamalıdır.</p>}
    {register&&<>
      <div className="nx-pos-scope nx-filter-panel">
        <span><b>Mağaza:</b> {register.storeName}</span><span><b>Depo:</b> {register.warehouseName}</span>
        <span><b>Müşteri:</b> {register.customerName}</span><span><b>Para birimi:</b> TRY</span>
      </div>
      <div className="nx-pos-body">
        <div className="nx-pos-left">
          {!intent&&<form className="nx-pos-lookup" onSubmit={find}>
            <label><ScanBarcode size={18} aria-hidden="true"/><input ref={scan} aria-label="Barkod veya ürün ara" placeholder="Barkod veya ürün ara"
              value={query} onChange={e=>setQuery(e.target.value)} maxLength={100}/></label>
            <button className="secondary" type="submit" disabled={!query.trim()||busy}>Ürün ekle</button>
            {matches.length>0&&<ul aria-label="Ürün sonuçları">{matches.map(x=><li key={x.id}><button className="secondary" type="button" onClick={()=>choose(x)}>{x.code} · {x.name}</button></li>)}</ul>}
          </form>}
          <section className="nx-pos-basket" aria-label="Satış sepeti"><h2>Sepet</h2>
            {intent?.lines.length||basket.length?<AdvancedDataGrid gridId="retail-quick-sale" aria-label="Sepet satırları"
              initialColumnWidths={[240,90,120,70,105,55]} fillColumns enableRowSelection={false} hideSearch hideFilters hideExport hideExportCommand
              hidePivot hideColumnChooser hideFooter serverData={{page:1,pageSize:intent?.lines.length??basket.length,total:intent?.lines.length??basket.length,onQueryChange:noUpdate,supported:{filters:false,sorting:false}}}>
              <thead><tr><th>Ürün</th><th>Adet</th><th>Birim fiyat</th><th>KDV</th><th>Tutar</th><th>İşlem</th></tr></thead>
              <tbody>{intent?intent.lines.map(x=><tr key={x.stockItemId}><td>{x.code} · {x.name}</td><td>{x.quantity}</td><td>{money(x.grossPrice)}</td>
                <td>%{x.vatPercent}</td><td>{money(x.total)}</td><td>—</td></tr>):provisional.map(x=><tr key={x.item.id}>
                <td>{x.item.code} · {x.item.name}</td><td><input aria-label={x.item.code+" adet"} inputMode="decimal" value={x.quantity}
                  onChange={e=>change(x.item.id,{quantity:e.target.value})}/></td>
                <td>{register.allowManualGrossPrice?<input aria-label={x.item.code+" birim fiyat"} inputMode="decimal" value={x.price}
                  onChange={e=>change(x.item.id,{price:e.target.value,manual:true})}/>:money(read(x.price)||0)}</td>
                <td>%{x.item.vatPercent}</td><td>{money(x.total)}</td><td><button type="button" aria-label={x.item.code+" sepetten çıkar"}
                  className="secondary nx-pos-remove" disabled={busy} onClick={()=>{id.current=null;setBasket(rows=>rows.filter(row=>row.item.id!==x.item.id));}}><X size={17}/></button></td>
              </tr>)}</tbody>
            </AdvancedDataGrid>:<p>Barkod okutarak veya ürün arayarak sepete ekleyin.</p>}
            <footer><span>Birim fiyatlar KDV dâhil</span><span>Fiyat kaynağı: {basket.some(x=>x.manual)||intent?.lines.some(x=>x.manual)?"Yetkili kullanıcı girişi":"Stok kartı"}</span></footer>
          </section>
        </div>
        <section className="nx-pos-summary" aria-label="Satış özeti"><h2>Satış özeti</h2>
          <dl><div><dt>Ara toplam</dt><dd>{money(totals.net)}</dd></div><div><dt>KDV</dt><dd>{money(totals.tax)}</dd></div>
            <div className="nx-pos-total"><dt>Genel toplam</dt><dd>{money(intent?.invoice?.grandTotal??totals.total)}</dd></div></dl>
          {!intent?<button type="button" className="primary" disabled={busy||invalid||totals.total<=0} onClick={preview}>Faturayı oluştur</button>:
            !intent.invoice?<button type="button" className="primary" disabled={busy || canReplace} onClick={post}>{invoiceAttempted?"Aynı faturayı doğrula ve yeniden dene":"Faturayı onayla"}</button>:
              <><div className="nx-pos-invoice"><strong>Fatura: {intent.invoice.code}</strong><span>Kalan bakiye: {money(intent.invoice.outstanding)}</span></div>
                {intent.cash?<p>Kasa kaydı: {intent.cash.code} · {money(intent.cash.amount)}</p>:
                  intent.invoice.outstanding>0&&intent.invoice.status==="Posted"?<>
                    <label>Nakit tahsilat <input aria-label="Nakit tahsilat" inputMode="decimal" value={cash}
                      disabled={busy||!!intent.cashRequest||!!cashKey.current} onChange={e=>setCash(e.target.value)}/></label>
                    <button type="button" className="primary" disabled={busy||!(read(cash)>0)||!intent.cashRequest&&read(cash)>intent.invoice.outstanding}
                      onClick={collect}><Banknote size={16}/> {intent.cashRequest?"Aynı tahsilatı yeniden dene":"Nakit tahsilatı kaydet"}</button></>:null}</>}
          <p>Tahsilat, fatura kaydından sonra ayrı adımda. Dış gönderim yapılmaz.</p>
        </section>
      </div>
    </>}
    {history.length>0&&<section className="nx-pos-recent" aria-label="Son satışlar"><h2>Son satışlar</h2>
      <ul>{history.map(row=><li key={row.id}><button type="button" className="secondary" disabled={busy} onClick={()=>open(row)}>
        {row.invoice?.code??"Bekleyen satış"} · {new Date(row.createdAt).toLocaleString("tr-TR",{dateStyle:"short",timeStyle:"short"})}
        {row.invoice?" · "+money(row.invoice.outstanding)+" açık":""}</button></li>)}</ul></section>}
  </div>;
}
