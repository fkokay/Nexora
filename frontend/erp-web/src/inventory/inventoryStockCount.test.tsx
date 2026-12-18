import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InventoryStockCountPage from "../InventoryStockCountPage";
import { CommandProvider } from "../commands/CommandProvider";
import { authenticatedFetch } from "../authApi";

vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn() }));
const auth = vi.mocked(authenticatedFetch);
const route = "/api/warehouses/stock-counts";
const countId = "13d86f7a-1148-4f10-a07d-a53abc9ec57e";
function fixture(isOwn = true, status = "Draft") {
  return { id:countId, warehouseId:"W1", locationId:"B1", cutoffAt:"2026-12-12T06:00:00Z", revision:1, status, isOwn,
    journalEntryId:null, lines:[
      { id:"L1", itemCode:"HM.310.004", itemName:"Pnömatik pompa", unitCode:"Adet", trackingMode:"Lot", trackingCode:"LOT-2612",
        expectedQuantity:12, countedQuantity:null, note:null },
      { id:"L2", itemCode:"HM.320.001", itemName:"Servo motor", unitCode:"Adet", trackingMode:"Serial", trackingCode:"SRV-0032",
        expectedQuantity:1, countedQuantity:null, note:null },
    ] };
}
function json(data:unknown,status=200) {
  return new Response(JSON.stringify(data),{ status,headers:{"Content-Type":"application/json"} });
}
function install(initial:ReturnType<typeof fixture>, onApprove?:(body:unknown)=>Response) {
  let saved=initial;
  auth.mockImplementation(async (url,_,init)=>{
    const target=new URL(String(url),"http://localhost"); const path=target.pathname;
    if(path===route+"/capabilities") return json({create:true,update:true,execute:true});
    if(path==="/api/warehouses") return json([{id:"W1",code:"WH",name:"Merkez Hammadde",isActive:true}]);
    if(path===route+"/scope"&&target.searchParams.get("warehouseId")==="W1")
      return json({mode:"location",locations:[{id:"B1",code:"A-03-02",name:"Raf"}],reason:null});
    const body=init?.body ? JSON.parse(String(init.body)) : null;
    if(path===route&&init?.method==="POST") return json(saved);
    if(path===route) return json([{...saved,warehouseName:"Merkez Hammadde",locationCode:"A-03-02"}]);
    if(path===route+"/"+countId+"/submit") {
      saved={...saved,status:"PendingReview",revision:2,lines:saved.lines.map(x=>({...x,...body.lines.find((l:{id:string})=>l.id===x.id)}))};
      return json(saved);
    }
    if(path===route+"/"+countId+"/approve") return onApprove ? onApprove(body) : json({...saved,status:"Posted",revision:2});
    if(path===route+"/"+countId) return json(saved);
    throw new Error(path);
  });
  return render(<CommandProvider><InventoryStockCountPage token="fixture"/></CommandProvider>);
}

beforeEach(()=>{auth.mockReset();});
afterEach(cleanup);
describe("physical stock count",()=>{
  it("shows warehouse and shelf prompts without making them selectable", async()=>{
    install(fixture());
    await screen.findByRole("option",{name:"Merkez Hammadde"});
    const warehouse=screen.getByLabelText<HTMLSelectElement>("Depo");
    const shelf=screen.getByLabelText<HTMLSelectElement>("Raf");
    expect(warehouse.options[0]).toMatchObject({textContent:"Depo seçin",hidden:true,disabled:true});
    expect(shelf.options[0]).toMatchObject({textContent:"Raf seçin",hidden:true,disabled:true});
    expect(shelf.disabled).toBe(true);
    fireEvent.change(warehouse,{target:{value:"W1"}});
    await screen.findByRole("option",{name:"A-03-02 · Raf"});
    expect(shelf.disabled).toBe(false);
    expect(auth.mock.calls.every(call=>!call[2]?.method)).toBe(true);
  });
  it("starts a confirmed rackless warehouse with a null location and displays that scope",async()=>{
    let started:unknown;
    const saved={...fixture(),locationId:null};
    auth.mockImplementation(async (url,_,init)=>{
      const path=new URL(String(url),"http://localhost").pathname;
      if(path===route+"/capabilities") return json({create:true,update:true,execute:false});
      if(path==="/api/warehouses") return json([{id:"W1",name:"Rafsız depo",isActive:true}]);
      if(path===route+"/scope") return json({mode:"warehouse",locations:[],reason:null});
      if(path===route&&init?.method==="POST"){started=JSON.parse(String(init.body));return json(saved);}
      if(path===route) return json([]);
      throw new Error(path);
    });
    render(<CommandProvider><InventoryStockCountPage token="fixture"/></CommandProvider>);
    await screen.findByRole("option",{name:"Rafsız depo"});
    fireEvent.change(screen.getByLabelText("Depo"),{target:{value:"W1"}});
    await screen.findByText("Tüm depo (rafsız)");
    expect(screen.queryByLabelText("Raf")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Sayımı başlat"}));
    await screen.findByText("Deponun sistem miktarları alındı. Fiziksel sayımı girebilirsiniz.");
    expect(started).toEqual({id:expect.any(String),warehouseId:"W1",locationId:null});
    expect(screen.getByText("Tüm depo (rafsız)")).toBeTruthy();
  });

  it("does not confuse a pending, failed or inactive rack response with rackless scope",async()=>{
    let finishEmpty!:(result:Response)=>void;
    const delayed=new Promise<Response>(resolve=>{finishEmpty=resolve;});
    auth.mockImplementation(async (url)=>{
      const target=new URL(String(url),"http://localhost"), path=target.pathname, warehouse=target.searchParams.get("warehouseId");
      if(path===route+"/capabilities") return json({create:true,update:true,execute:false});
      if(path==="/api/warehouses") return json([{id:"W1",name:"Yüklenen depo",isActive:true},
        {id:"W2",name:"Pasif raflı depo",isActive:true},{id:"W3",name:"Bilgisi alınamayan depo",isActive:true},
        {id:"W4",name:"Geçmişte raflı depo",isActive:true}]);
      if(path===route+"/scope"&&warehouse==="W1") return delayed;
      if(path===route+"/scope"&&warehouse==="W2") return json({mode:"unavailable",locations:[],reason:"Bu depoda raf tanımı var ancak etkin raf yok. Sayım başlatılamaz."});
      if(path===route+"/scope"&&warehouse==="W3") return json({error:"Raf sorgusu başarısız"},503);
      if(path===route+"/scope"&&warehouse==="W4") return json({mode:"unavailable",locations:[],reason:"Bu deponun raflı hareket geçmişi var. Rafsız sayım başlatılamaz."});
      if(path===route) return json([]);
      throw new Error(path);
    });
    render(<CommandProvider><InventoryStockCountPage token="fixture"/></CommandProvider>);
    await screen.findByRole("option",{name:"Yüklenen depo"});
    const warehouse=screen.getByLabelText("Depo");
    const start=screen.getByRole("button",{name:"Sayımı başlat"});
    fireEvent.change(warehouse,{target:{value:"W1"}});
    expect(start).toHaveProperty("disabled",true);
    fireEvent.change(warehouse,{target:{value:"W2"}});
    await screen.findByText("Bu depoda raf tanımı var ancak etkin raf yok. Sayım başlatılamaz.");
    finishEmpty(json({mode:"warehouse",locations:[],reason:null}));
    expect(start).toHaveProperty("disabled",true);
    fireEvent.change(warehouse,{target:{value:"W3"}});
    await screen.findByRole("alert",{name:""}).then(alert=>expect(alert.textContent).toContain("Raf sorgusu başarısız"));
    expect(start).toHaveProperty("disabled",true);
    expect(screen.queryByText("Tüm depo (rafsız)")).toBeNull();
    fireEvent.change(warehouse,{target:{value:"W4"}});
    await screen.findByText("Bu deponun raflı hareket geçmişi var. Rafsız sayım başlatılamaz.");
    expect(start).toHaveProperty("disabled",true);
    expect(screen.queryByText("Tüm depo (rafsız)")).toBeNull();
    expect(auth.mock.calls.every(call=>!call[2]?.method)).toBe(true);
  });

  it("distinguishes blank, zero, invalid serial fractions and missing variance reasons",async()=>{
    install(fixture());
    await screen.findByRole("option",{name:"Merkez Hammadde"});
    fireEvent.change(screen.getByLabelText("Depo"),{target:{value:"W1"}});
    await screen.findByRole("option",{name:"A-03-02 · Raf"});
    fireEvent.change(screen.getByLabelText("Raf"),{target:{value:"B1"}});
    fireEvent.click(screen.getByRole("button",{name:"Sayımı başlat"}));
    const submit=await screen.findByRole("button",{name:"Onaya gönder"});
    expect(submit).toHaveProperty("disabled",true);
    const lot=await screen.findAllByLabelText("HM.310.004 LOT-2612 sayılan");
    const sn=await screen.findAllByLabelText("HM.320.001 SRV-0032 sayılan");
    fireEvent.change(lot[0],{target:{value:"12"}});
    fireEvent.change(sn[0],{target:{value:"0,5"}});
    expect(submit).toHaveProperty("disabled",true);
    fireEvent.change(sn[0],{target:{value:"0"}});
    expect(submit).toHaveProperty("disabled",true);
    const reason=await screen.findAllByLabelText("HM.320.001 SRV-0032 açıklama");
    fireEvent.change(reason[0],{target:{value:"Bulunamadı"}});
    expect(submit).toHaveProperty("disabled",false);
    fireEvent.click(submit);
    await screen.findByText("Sayımı yapan kişi onaylayamaz. İkinci bir yetkili incelemelidir.");
    expect(screen.queryByRole("button",{name:"Farkları onayla"})).toBeNull();
    const call=auth.mock.calls.find(([url])=>String(url).endsWith("/submit"));
    const body=JSON.parse(String(call?.[2]?.body));
    expect(body.lines).toEqual([{id:"L1",countedQuantity:12,note:""},{id:"L2",countedQuantity:0,note:"Bulunamadı"}]);
  });

  it("uses the second reviewer action only after explicit confirmation",async()=>{
    const approver=vi.fn(()=>json({...fixture(false,"Posted"),revision:2}));
    install(fixture(false,"PendingReview"),approver);
    fireEvent.click(await screen.findByRole("button",{name:/Merkez Hammadde · A-03-02/}));
    fireEvent.click(await screen.findByRole("button",{name:"Farkları onayla"}));
    expect(auth.mock.calls.some(([url])=>String(url).includes("/scope?"))).toBe(false);
    expect(approver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:/^Onayla$/}));
    await waitFor(()=>expect(approver).toHaveBeenCalledWith({revision:1}));
    await screen.findByText("Sayım onaylandı. Yalnızca farklar stok hareketine işlendi.");
  });
});
