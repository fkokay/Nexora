import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Banknote, Pin, PinOff, Plus, ScanBarcode, X } from "lucide-react";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { authenticatedFetch } from "./authApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { readRetailShortcuts, retailIdentity, retailRegisterKey, retailShortcutLimit, retailShortcutStorageKey, writeRetailShortcuts, type RetailShortcut } from "./retailQuickProducts";
import "./retail-quick-sale.css";

const path="/api/sales/quick-sale";
type Option={id:string;name:string;code?:string};
type Register={storeName:string;warehouseId:string;warehouseName:string;customerId:string;customerName:string;cashAccountId:string;cashName:string;allowManualGrossPrice:boolean;currency:string};
type Options={warehouses:Option[];customers:Option[];cashAccounts:Option[];operators:Option[]};
type Item={id:string;code:string;name:string;barcode?:string;unitCode:string;vatPercent:number;grossPrice:number|null;availableQuantity?:number};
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
class WriteError extends Error {
  constructor(message:string,readonly code?:string,readonly stock?:{id:string;amount:number}){super(message);}
}

export default function RetailQuickSalePage({token}:{token:string}){
  const identity=retailIdentity(token);
  return <RetailQuickSaleSession key={identity??"unscoped"} token={token} identity={identity}/>;
}
const stockPrice=(item:Item)=>typeof item.grossPrice==="number"&&Number.isFinite(item.grossPrice)&&item.grossPrice>=0&&item.grossPrice<=9999999;
const sellable=(item:Item)=>typeof item.availableQuantity==="number"&&Number.isFinite(item.availableQuantity)
  ?Math.max(0,item.availableQuantity):undefined;
const quantityLabel=(amount:number)=>amount.toLocaleString("tr-TR",{maximumFractionDigits:4});
const overStock=(line:Basket)=>read(line.quantity,4)>(sellable(line.item)??Infinity);
const sameCode=(a:string,b:string)=>a.toLocaleLowerCase("tr-TR")===b.toLocaleLowerCase("tr-TR");
type LookupNote={text:string;error?:boolean};
type FavoriteResult={pin:RetailShortcut;item:Item|null};

function RetailQuickSaleSession({token,identity}:{token:string;identity:string|null}){
  const [register,setRegister]=useState<Register|null>(null), [configured,setConfigured]=useState(false), [canConfigure,setCanConfigure]=useState(false);
  const [options,setOptions]=useState<Options|null>(null), [config,setConfig]=useState({storeName:"",warehouseId:"",customerId:"",cashAccountId:"",operatorId:"",allowManualGrossPrice:false});
  const [query,setQuery]=useState(""), [matches,setMatches]=useState<Item[]>([]), [basket,setBasket]=useState<Basket[]>([]);
  const [intent,setIntent]=useState<Intent|null>(null), [history,setHistory]=useState<Intent[]>([]);
  const [lookupNote,setLookupNote]=useState<LookupNote|null>(null), [shortcutNote,setShortcutNote]=useState("");
  const [shortcuts,setShortcuts]=useState<{scope:string|null;pins:RetailShortcut[]}>({scope:null,pins:[]});
  const [shortcutCatalog,setShortcutCatalog]=useState<{scope:string|null;items:FavoriteResult[]}>({scope:null,items:[]});
  const currentQuery=useRef("");
  const queryGeneration=useRef(0);
  const [cash,setCash]=useState(""), [error,setError]=useState(""), [info,setInfo]=useState(""), [busy,setBusy]=useState(false);
  const [invoiceAttempted,setInvoiceAttempted]=useState(false), [canReplace,setCanReplace]=useState(false);
  const work=useRef(false), id=useRef<string|null>(null), cashKey=useRef<{requestId:string;amount:number}|null>(null);
  const scan=useRef<HTMLInputElement>(null);
  const basketRegion=useRef<HTMLElement>(null);
  const [compactBasket,setCompactBasket]=useState(false);
  useEffect(()=>{
    if(!basketRegion.current||typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(([entry])=>setCompactBasket(entry.contentRect.width<680));
    observer.observe(basketRegion.current);
    return()=>observer.disconnect();
  },[register]);
  const api=useCallback(async <T,>(suffix:string,init?:RequestInit):Promise<T>=>{
    const res=await authenticatedFetch(path+suffix,token,init,identity?current=>{
      if(!current||retailIdentity(current)!==identity)throw new WriteError("Firma veya oturum değişti. Hızlı Satış ekranını yeniden açın.");
      return true;
    }:undefined);
    const body=await res.json().catch(()=>null);
    if(!res.ok) throw new WriteError(body?.error||Object.values(body?.errors??{}).flat().join(" ")||
      (res.status===403?"Bu satış işlemi için yetkiniz yok.":"İşlem doğrulanamadı."),body?.code,
      body?.code==="retail_stock_unavailable"&&typeof body.stockItemId==="string"&&typeof body.availableQuantity==="number"&&Number.isFinite(body.availableQuantity)
        ?{id:body.stockItemId,amount:body.availableQuantity}:undefined);
    return body as T;
  },[token,identity]);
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
  const registerKey=retailRegisterKey(register);
  const shortcutScope=retailShortcutStorageKey(identity,registerKey);
  const loadedScope=useRef(registerKey);
  const pins=shortcuts.scope===shortcutScope?shortcuts.pins:[];
  const catalog=shortcutCatalog.scope===shortcutScope?shortcutCatalog.items:[];
  const catalogLookup=useCallback((code:string,signal?:AbortSignal)=>
    api<Item[]>("/items?q="+encodeURIComponent(code),{signal}),[api]);
  useEffect(()=>{
    setShortcuts({scope:shortcutScope,pins:readRetailShortcuts(shortcutScope)});
    setShortcutNote("");
  },[shortcutScope]);
  useEffect(()=>{
    if(loadedScope.current&&loadedScope.current!==registerKey){
      queryGeneration.current++;currentQuery.current="";setQuery("");setMatches([]);setLookupNote(null);setBasket([]);id.current=null;
    }
    loadedScope.current=registerKey;
  },[registerKey]);
  useEffect(()=>{
    if(!shortcutScope||shortcuts.scope!==shortcutScope||!shortcuts.pins.length)return;
    const controller=new AbortController();
    void Promise.all(shortcuts.pins.map(async pin=>{
      try{
        const rows=await catalogLookup(pin.code,controller.signal);
        const item=rows.find(row=>row.id===pin.id&&sameCode(row.code,pin.code));
        return {pin,item:item&&stockPrice(item)?item:null};
      }catch{return {pin,item:null};}
    })).then(items=>{if(!controller.signal.aborted)setShortcutCatalog({scope:shortcutScope,items});});
    return()=>controller.abort();
  },[catalogLookup,shortcuts,shortcutScope]);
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
  const updateQuery=(value:string)=>{
    queryGeneration.current++;currentQuery.current=value;setQuery(value);setMatches([]);setLookupNote(null);
  };
  const choose=(item:Item,fromShortcut=false)=>{
    if(!stockPrice(item)&&(fromShortcut||!register?.allowManualGrossPrice)){
      setLookupNote({text:"Bu ürünün geçerli TRY satış fiyatı yok.",error:true});return;
    }
    const line=basket.find(row=>row.item.id===item.id);
    const old=line?read(line.quantity,4):0;
    const newQuantity=Number.isFinite(old)?Math.round((old+1)*10000)/10000:1;
    if((!line&&basket.length>=50)||newQuantity>99999){
      setLookupNote({text:"Sepetteki satır veya miktar sınırına ulaşıldı.",error:true});return;
    }
    if(line&&(line.item.unitCode!==item.unitCode||line.item.vatPercent!==item.vatPercent||
      (!line.manual&&read(line.price)!==item.grossPrice)||(fromShortcut&&line.manual))){
      setLookupNote({text:"Sepetteki fiyat veya birim farklı. Satırı çıkarıp ürünü yeniden ekleyin.",error:true});return;
    }
    const available=sellable(item);
    if(available!==undefined&&(available===0||!!line&&newQuantity>available)){
      if(line)setBasket(rows=>rows.map(row=>row.item.id===item.id?{...row,item:{...row.item,availableQuantity:available}}:row));
      setLookupNote({text:available===0?"Bu ürünün mağaza deposunda satılabilir stoğu yok."
        :item.code+": mağaza deposunda en fazla "+quantityLabel(available)+" "+item.unitCode+" satılabilir.",error:true});
      return;
    }
    const firstQuantity=available===undefined?1:Math.min(1,available);
    setBasket(now=>line?now.map(row=>row.item.id===item.id?{...row,item,quantity:String(newQuantity)}:row):
      [...now,{item,quantity:String(firstQuantity),price:stockPrice(item)?String(item.grossPrice).replace(".",","):"",manual:!stockPrice(item)}]);
    updateQuery("");id.current=null;scan.current?.focus();
  };
  const lookup=async(fn:()=>Promise<void>)=>{
    if(work.current)return;
    work.current=true;setBusy(true);setLookupNote(null);
    try{await fn();}catch(e){setLookupNote({text:(e as Error).message,error:true});}
    finally{work.current=false;setBusy(false);}
  };
  const find=(e:FormEvent)=>{
    e.preventDefault();
    const generation=queryGeneration.current,text=currentQuery.current.trim();
    if(!text||intent||!register)return;
    void lookup(async()=>{
      try{
        const items=await catalogLookup(text);
        if(queryGeneration.current!==generation)return;
        const exact=items.filter(x=>sameCode(x.code,text)||!!x.barcode&&sameCode(x.barcode,text));
        if(exact.length===1)choose(exact[0]);
        else if(items.length===1)choose(items[0]);
        else setMatches(items);
        if(!items.length)setLookupNote({text:"Eşleşen uygun ürün bulunamadı. Barkodu veya ürün adını kontrol edin."});
      }catch(e){if(queryGeneration.current===generation)throw e;}
    });
  };
  const changePin=(item:RetailShortcut)=>{
    if(!shortcutScope||busy||intent)return;
    const has=pins.some(x=>x.id===item.id);
    if(!has&&pins.length>=retailShortcutLimit){setShortcutNote("En fazla 4 ürün sabitlenir. Önce bir sabitlemeyi kaldırın.");return;}
    const next=has?pins.filter(x=>x.id!==item.id):[...pins,{id:item.id,code:item.code}];
    if(!writeRetailShortcuts(shortcutScope,next)){
      setShortcutNote("Bu tarayıcı hızlı ürünleri saklayamadı.");return;
    }
    setShortcuts({scope:shortcutScope,pins:next});
    setShortcutNote(has?"Ürün sabitlemesi kaldırıldı.":"Ürün bu mağaza için bu tarayıcıya sabitlendi.");
  };
  const addFavorite=(pin:RetailShortcut)=>{
    if(intent||!registerKey||!shortcutScope||!pins.some(x=>x.id===pin.id))return;
    void lookup(async()=>{
      const r=await api<{register:Register|null;canConfigure:boolean}>("/register");
      if(retailRegisterKey(r.register)!==registerKey){
        setRegister(r.register);setCanConfigure(r.canConfigure);
        setLookupNote({text:"Mağaza ataması değişti. Hızlı ürünler yenilendi."});return;
      }
      const items=await catalogLookup(pin.code);
      const item=items.find(x=>x.id===pin.id&&sameCode(x.code,pin.code));
      const valid=item&&stockPrice(item)?item:null;
      setShortcutCatalog(now=>now.scope===shortcutScope?{scope:shortcutScope,items:now.items.map(x=>x.pin.id===pin.id?{pin,item:valid}:x)}:now);
      if(!valid){setLookupNote({text:"Sabitlenen ürün uygun değil veya geçerli TRY satış fiyatı yok.",error:true});return;}
      choose(valid,true);
    });
  };
  const change=(stockId:string, patch:Partial<Basket>)=>{
    id.current=null;setBasket(rows=>rows.map(row=>row.item.id===stockId?{...row,...patch}:row));
  };
  const reset=()=>{
    if((intent&&!intent.invoice&&invoiceAttempted&&!canReplace)||busy)return;
    setBasket([]);setIntent(null);updateQuery("");setCash("");setInfo("");setError("");setInvoiceAttempted(false);setCanReplace(false);
    id.current=null;cashKey.current=null;scan.current?.focus();
  };
  const preview=()=>void run(async()=>{
    if(!basket.length)return;
    id.current??=crypto.randomUUID();
    try{
      await send("/intents",{id:id.current,lines:basket.map(x=>({
        stockItemId:x.item.id,quantity:read(x.quantity,4),grossPrice:x.manual?read(x.price):null,
        expectedGrossPrice:read(x.price),expectedVat:x.item.vatPercent,
      }))});
    }catch(e){
      if(e instanceof WriteError&&e.stock){
        const {id:stockId,amount}=e.stock;
        setBasket(rows=>rows.map(row=>row.item.id===stockId?{...row,item:{...row.item,availableQuantity:amount}}:row));
      }
      throw e;
    }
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
    adopt(await fetchIntent(value.id));setBasket([]);updateQuery("");setInvoiceAttempted(!value.invoice);setCanReplace(false);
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
      <option value="" hidden={!optional} disabled={!optional}>{optional ? "Ben" : "Seçin"}</option>
      {list.map(x=><option key={x.id} value={x.id}>{(x.code?x.code+" · ":"")+x.name}</option>)}
    </select></label>;
  const provisional=basket.map(x=>{
    const qty=read(x.quantity,4),price=read(x.price), amount=Number.isFinite(qty)&&Number.isFinite(price)?round(qty*price):0;
    const net=round(amount/(1+x.item.vatPercent/100)),tax=round(net*x.item.vatPercent/100);
    return {...x,net,tax,total:net+tax};
  });
  const sums=(lines:{net:number;tax:number;total:number}[])=>lines.reduce((a,b)=>({net:a.net+b.net,tax:a.tax+b.tax,total:a.total+b.total}),{net:0,tax:0,total:0});
  const totals=sums(intent?.lines??provisional);
  const stockExceeded=basket.some(overStock);
  const invalid=stockExceeded||basket.length===0||basket.length>50||basket.some(x=>!(read(x.quantity,4)>0)||read(x.quantity,4)>99999||!(read(x.price)>=0)||read(x.price)>9999999);
  const pinButton=(item:Item)=>{
    if(!shortcutScope||!stockPrice(item))return null;
    const pinned=pins.some(x=>x.id===item.id);
    return <button type="button" className="secondary nx-pos-pin" disabled={busy} aria-pressed={pinned}
      aria-label={pinned?item.code+" sabitlemesini kaldır":item.code+" hızlı ürünlere sabitle"}
      onClick={()=>changePin(item)}>{pinned?<PinOff size={17}/>:<Pin size={17}/>}</button>;
  };
  const stockHint=(item:Item,invalid=false)=>{
    const available=sellable(item);
    return available===undefined?null:<small className={"nx-pos-availability"+(invalid?" is-error":"")}>Satılabilir: {quantityLabel(available)} {item.unitCode}</small>;
  };
  const lineQuantity=(x:Basket)=><input aria-label={x.item.code+" adet"} inputMode="decimal" disabled={busy} aria-invalid={overStock(x)||undefined}
    value={x.quantity} onChange={e=>change(x.item.id,{quantity:e.target.value})}/>;
  const linePrice=(x:Basket)=>register?.allowManualGrossPrice?<input aria-label={x.item.code+" birim fiyat"} inputMode="decimal" value={x.price} disabled={busy}
    onChange={e=>change(x.item.id,{price:e.target.value,manual:true})}/>:<span>{money(read(x.price)||0)}</span>;
  const lineActions=(x:Basket)=><span className="nx-pos-line-actions">{pinButton(x.item)}
    <button type="button" aria-label={x.item.code+" sepetten çıkar"} className="secondary nx-pos-remove" disabled={busy}
      onClick={()=>{id.current=null;setBasket(rows=>rows.filter(row=>row.item.id!==x.item.id));}}><X size={17}/></button></span>;
  return <div className="nx-pos list-v2" aria-busy={busy}>
    <ListPageHeader listTitle={false} title="Hızlı Satış" description="Tek mağaza için iç satış ve nakit tahsilatı">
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
          {!intent&&<>
            <form className="nx-pos-lookup" onSubmit={find}>
              <label><span className="nx-pos-lookup-icon"><ScanBarcode size={21} aria-hidden="true"/></span><input ref={scan}
                aria-label="Barkod veya ürün ara" aria-describedby={lookupNote?"retail-lookup-note":undefined}
                placeholder="Barkod veya ürün ara" value={query} onChange={e=>updateQuery(e.target.value)}
                onKeyDown={e=>{if(e.key==="Escape"&&(query||lookupNote||matches.length)){e.preventDefault();e.stopPropagation();updateQuery("");}}} maxLength={100}/></label>
              <button className="secondary" type="submit" disabled={!query.trim()||busy}>Ürün ekle</button>
              {lookupNote&&<p id="retail-lookup-note" className={"nx-pos-lookup-note"+(lookupNote.error?" is-error":"")}
                role={lookupNote.error?"alert":"status"}>{lookupNote.text}</p>}
              {matches.length>0&&<ul aria-label="Ürün sonuçları">{matches.map(x=><li key={x.id}>
                <button className="secondary" type="button" disabled={busy} onClick={()=>choose(x)}>{x.code} · {x.name}{stockHint(x)}</button>{pinButton(x)}
              </li>)}</ul>}
            </form>
            {shortcutScope&&<section className="nx-pos-shortcuts" aria-label="Hızlı ürünler">
              <div className="nx-pos-section-heading"><h2>Hızlı ürünler</h2><span>Bu mağaza · Bu tarayıcı</span></div>
              {pins.length===0?<p>Arama sonucundan veya sepetten en fazla dört ürün sabitleyin.</p>:
                <ul>{pins.map(pin=>{
                  const found=catalog.find(x=>x.pin.id===pin.id);
                  return <li key={pin.id} className="nx-pos-shortcut">
                    <button type="button" className="nx-pos-shortcut-add" disabled={!found?.item||busy}
                      aria-label={pin.code+" sepete ekle"} onClick={()=>addFavorite(pin)}>
                      <span>{found?.item?.name??pin.code}</span>
                      <small>{found?.item?.grossPrice!=null?money(found.item.grossPrice):found?"Ürün uygun değil":"Ürün doğrulanıyor"}</small>
                      {found?.item&&stockHint(found.item)}
                    </button>
                    <button type="button" className="nx-pos-shortcut-remove" disabled={busy}
                      aria-label={pin.code+" hızlı ürünlerden çıkar"} onClick={()=>changePin(pin)}><PinOff size={16}/></button>
                  </li>;
                })}</ul>}
              {shortcutNote&&<p role="status">{shortcutNote}</p>}
            </section>}
          </>}
          <section className="nx-pos-basket" aria-label="Satış sepeti" ref={basketRegion}><h2>Sepet</h2>
            {intent?.lines.length||basket.length?compactBasket?
              <ul className="nx-pos-mobile-lines" aria-label="Sepet satırları">{intent?intent.lines.map(x=><li key={x.stockItemId}>
                <div><strong>{x.name}</strong><small>{x.code} · {x.quantity} × {money(x.grossPrice)} · KDV %{x.vatPercent}</small></div>
                <strong>{money(x.total)}</strong>
              </li>):provisional.map(x=><li key={x.item.id}>
                <div className="nx-pos-mobile-product"><strong>{x.item.name}</strong><small>{x.item.code} · KDV %{x.item.vatPercent}</small>{stockHint(x.item,overStock(x))}</div>
                <strong className="nx-pos-mobile-total">{money(x.total)}</strong>
                <div className="nx-pos-mobile-edit"><label>Adet{lineQuantity(x)}</label><label>Birim fiyat{linePrice(x)}</label></div>
                {lineActions(x)}
              </li>)}</ul>:<AdvancedDataGrid gridId="retail-quick-sale" aria-label="Sepet satırları"
              initialColumnWidths={[220,80,106,58,94,98]} fillColumns enableRowSelection={false} hideSearch hideFilters hideExport hideExportCommand
              hidePivot hideColumnChooser hideFooter serverData={{page:1,pageSize:intent?.lines.length??basket.length,total:intent?.lines.length??basket.length,onQueryChange:noUpdate,supported:{filters:false,sorting:false}}}>
              <thead><tr><th>Ürün</th><th>Adet</th><th>Birim fiyat</th><th>KDV</th><th>Tutar</th><th>İşlem</th></tr></thead>
              <tbody>{intent?intent.lines.map(x=><tr key={x.stockItemId}><td>{x.code} · {x.name}</td><td>{x.quantity}</td><td>{money(x.grossPrice)}</td>
                <td>%{x.vatPercent}</td><td>{money(x.total)}</td><td>—</td></tr>):provisional.map(x=><tr key={x.item.id}>
                <td>{x.item.code} · {x.item.name}{stockHint(x.item,overStock(x))}</td><td>{lineQuantity(x)}</td><td>{linePrice(x)}</td>
                <td>%{x.item.vatPercent}</td><td>{money(x.total)}</td><td>{lineActions(x)}</td>
              </tr>)}</tbody>
            </AdvancedDataGrid>:<p>Barkod okutun, ürün arayın veya sabit bir hızlı ürün seçin.</p>}
            <footer><span>Birim fiyatlar KDV dâhil</span><span>Fiyat kaynağı: {basket.some(x=>x.manual)||intent?.lines.some(x=>x.manual)?"Yetkili kullanıcı girişi":"Stok kartı"}</span></footer>
          </section>
        </div>
        <section className="nx-pos-summary" aria-label="Satış özeti"><h2>Satış özeti</h2>
          <dl><div><dt>Ara toplam</dt><dd>{money(totals.net)}</dd></div><div><dt>KDV</dt><dd>{money(totals.tax)}</dd></div>
            <div className="nx-pos-total"><dt>Genel toplam</dt><dd>{money(intent?.invoice?.grandTotal??totals.total)}</dd></div></dl>
          {!intent&&stockExceeded&&<p className="nx-pos-stock-warning" role="status">Sepette satılabilir stoku aşan miktar var. Miktarı azaltın veya ürünü yeniden arayın.</p>}
          {!intent?<button type="button" className="primary" disabled={busy||invalid||totals.total<=0} onClick={preview}>Faturayı oluştur</button>:
            !intent.invoice?<button type="button" className="primary" disabled={busy || canReplace} onClick={post}>{invoiceAttempted?"Aynı faturayı doğrula ve yeniden dene":"Faturayı onayla"}</button>:
              <><div className="nx-pos-invoice"><strong>Fatura: {intent.invoice.code}</strong><span>Kalan bakiye: {money(intent.invoice.outstanding)}</span></div>
                {intent.cash?<p>Kasa kaydı: {intent.cash.code} · {money(intent.cash.amount)}</p>:
                  intent.invoice.outstanding>0&&intent.invoice.status==="Posted"?<>
                    <label>Nakit tahsilat <input aria-label="Nakit tahsilat" inputMode="decimal" value={cash}
                      disabled={busy||!!intent.cashRequest||!!cashKey.current} onChange={e=>setCash(e.target.value)}/></label>
                    <button type="button" className="primary" disabled={busy||!(read(cash)>0)||!intent.cashRequest&&read(cash)>intent.invoice.outstanding}
                      onClick={collect}><Banknote size={16}/> {intent.cashRequest?"Aynı tahsilatı yeniden dene":"Nakit tahsilatı kaydet"}</button></>:null}</>}
          <p>Stok, fatura onayında yeniden doğrulanır. Tahsilat, fatura kaydından sonra ayrı adımda. Dış gönderim yapılmaz.</p>
        </section>
      </div>
    </>}
    {history.length>0&&<section className="nx-pos-recent" aria-label="Son satışlar"><h2>Son satışlar</h2>
      <ul>{history.map(row=><li key={row.id}><button type="button" className="secondary" disabled={busy} onClick={()=>open(row)}>
        {row.invoice?.code??"Bekleyen satış"} · {new Date(row.createdAt).toLocaleString("tr-TR",{dateStyle:"short",timeStyle:"short"})}
        {row.invoice?" · "+money(row.invoice.outstanding)+" açık":""}</button></li>)}</ul></section>}
  </div>;
}
