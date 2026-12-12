import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../commands/CommandProvider";
import { authenticatedFetch } from "../authApi";
import RetailQuickSalePage from "../RetailQuickSalePage";

vi.mock("../authApi", () => ({ authenticatedFetch: vi.fn() }));
const auth = vi.mocked(authenticatedFetch);
const root = "/api/sales/quick-sale";
const item = { id:"stk1", code:"QA-1", name:"Örnek ürün", barcode:"100", unitCode:"EA", vatPercent:20, grossPrice:50 };
const json = (value:unknown) => new Response(JSON.stringify(value),{status:200,headers:{"Content-Type":"application/json"}});
beforeEach(()=>{auth.mockReset();});
afterEach(cleanup);

describe("retail checkout",()=>{
  it("recovers lost responses without re-creating an invoice or cash collection",async()=>{
    let pendingId="";
    let invoice:{id:string;code:string;grandTotal:number;status:string;outstanding:number}|null=null;
    let cash:{code:string;amount:number;status:string}|null=null;
    let cashRequest:{requestId:string;amount:number}|null=null;
    const invoicePost=vi.fn(),cashPost=vi.fn();
    const view=()=>({id:pendingId,createdAt:"2026-12-12T07:00:00Z",invoice,cash,cashRequest,
      lines:[{stockItemId:item.id,code:item.code,name:item.name,unitCode:item.unitCode,quantity:2,grossPrice:50,vatPercent:20,manual:false,net:83.33,tax:16.67,total:100}]});
    auth.mockImplementation(async (url,_,init)=>{
      const u=new URL(String(url),"http://localhost");
      const path=u.pathname;
      const body=init?.body?JSON.parse(String(init.body)):null;
      if(path===root+"/register")return json({register:{storeName:"Örnek mağaza",warehouseName:"Örnek depo",customerName:"Perakende Müşteri",cashName:"TRY kasa",currency:"TRY",allowManualGrossPrice:false},canConfigure:false});
      if(path===root+"/items")return json([item]);
      if(path===root+"/intents"&&init?.method==="POST"){
        pendingId=body.id;expect(body.lines).toEqual([{stockItemId:item.id,quantity:2,grossPrice:null,expectedGrossPrice:50,expectedVat:20}]);return json(view());
      }
      if(path===root+"/intents")return json(pendingId?[view()]:[]);
      if(path===root+"/intents/"+pendingId+"/invoice"){
        invoicePost();invoice={id:"INV",code:"QA-SATIŞ",grandTotal:100,status:"Posted",outstanding:100};throw new Error("Lost invoice response");
      }
      if(path===root+"/intents/"+pendingId+"/cash"){
        cashPost(body);cashRequest=body;invoice!.outstanding=40;cash={code:"QA-NAKİT",amount:60,status:"Posted"};throw new Error("Lost cash response");
      }
      if(path===root+"/intents/"+pendingId)return json(view());
      throw new Error("Unexpected standalone fixture call: "+path);
    });
    render(<CommandProvider><RetailQuickSalePage token="synthetic" /></CommandProvider>);
    const query=await screen.findByLabelText("Barkod veya ürün ara");
    fireEvent.change(query,{target:{value:"100"}});
    fireEvent.click(screen.getByRole("button",{name:"Ürün ekle"}));
    const quantity=await screen.findByLabelText("QA-1 adet");
    fireEvent.change(quantity,{target:{value:"2"}});
    fireEvent.click(screen.getByRole("button",{name:"Faturayı oluştur"}));
    const confirm=await screen.findByRole("button",{name:"Faturayı onayla"});
    expect(invoicePost).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await screen.findByText("Fatura: QA-SATIŞ");
    const amount=screen.getByLabelText("Nakit tahsilat");
    fireEvent.change(amount,{target:{value:"60"}});
    fireEvent.click(screen.getByRole("button",{name:"Nakit tahsilatı kaydet"}));
    await screen.findByText("Kalan bakiye: 40,00 TL");
    expect(invoicePost).toHaveBeenCalledTimes(1);
    expect(cashPost).toHaveBeenCalledTimes(1);
    expect(cashPost).toHaveBeenCalledWith({requestId:expect.any(String),amount:60});
    fireEvent.click(screen.getByRole("button",{name:"Yeni satış"}));
    expect(screen.getByRole("button",{name:"Faturayı oluştur"})).toHaveProperty("disabled",true);
  });
});
