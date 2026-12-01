import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OperationsPage from "../ManufacturingOperationsPage";
import CompletionsPage from "../ManufacturingCompletionsPage";
import OeePage from "../ManufacturingOeePage";

const calls: {url:string;method:string;body:unknown}[]=[];
let operationRows: any[]=[];
let completionPayload: any;
let oeePayload: any;
vi.mock("../commands/PageCommandsSlot",()=>({PageCommandsSlot:()=>null}));
vi.mock("../authApi",()=>({authenticatedFetch:vi.fn(async(url:string,_token:string,init?:RequestInit)=>{
  const method=init?.method??"GET";calls.push({url,method,body:init?.body?JSON.parse(String(init.body)):null});
  if(url.startsWith("/api/manufacturing/operations")) return new Response(JSON.stringify(operationRows),{status:200});
  if(url.startsWith("/api/manufacturing/oee")) return new Response(JSON.stringify(oeePayload),{status:200});
  if(url==="/api/manufacturing/work-centers") return new Response(JSON.stringify([{id:"wc1",code:"WC-1",name:"Kesim"}]),{status:200});
  if(url==="/api/manufacturing/operators") return new Response(JSON.stringify([{id:"emp1",personnelCode:"P-1",fullName:"Ayşe Kaya"}]),{status:200});
  return new Response(JSON.stringify(completionPayload),{status:200});
})}));
const row=(status="Planned",extra={})=>({id:"op1",orderId:"order1",orderCode:"UE-01",orderStatus:"Released",productCode:"M-1",productName:"Mamul",plannedQuantity:20,sequence:1,workCenterId:"wc1",workCenterCode:"WC-1",workCenterName:"Kesim",status,scheduledStartDate:"2026-11-30",scheduledStartMinuteOfDay:480,scheduledEndDate:"2026-11-30",scheduledEndMinuteOfDay:540,setupMinutes:10,runMinutes:50,actualSetupMinutes:null,actualRunMinutes:null,startedAt:null,completedAt:null,operatorName:null,canStart:true,canComplete:status==="InProgress",startBlockedReason:null,...extra});
afterEach(()=>{cleanup();calls.length=0;});
describe("manufacturing workbench pages",()=>{
  it("starts a queued operation at the existing endpoint and reloads the queue",async()=>{
    operationRows=[row()]; render(<OperationsPage token="token" onNavigate={()=>{}}/>);
    await screen.findByText("UE-01"); fireEvent.click(screen.getByRole("button",{name:"Başlat"}));
    await waitFor(()=>expect(calls.filter(x=>x.url.startsWith("/api/manufacturing/operations")).length).toBeGreaterThanOrEqual(2));
    expect(calls.some(x=>x.method==="POST"&&x.url==="/api/manufacturing/orders/order1/operations/op1/start")).toBe(true);
  });
  it("submits the completion dialog fields in the existing request shape",async()=>{
    operationRows=[row("InProgress")]; render(<OperationsPage token="token" onNavigate={()=>{}}/>);
    fireEvent.click(await screen.findByRole("button",{name:"Tamamla"})); const dialog=screen.getByRole("form",{name:"Operasyonu tamamla"});
    fireEvent.change(within(dialog).getByLabelText("Kurulum dk"),{target:{value:"12"}}); fireEvent.change(within(dialog).getByLabelText("Çalışma dk"),{target:{value:"45"}});
    fireEvent.change(within(dialog).getByLabelText("Enerji kWh"),{target:{value:"2.5"}}); fireEvent.change(within(dialog).getByLabelText("Baz para / kWh"),{target:{value:"4.25"}});
    fireEvent.change(within(dialog).getByLabelText("Operatör"),{target:{value:"emp1"}}); fireEvent.click(within(dialog).getByRole("button",{name:"Kaydet"}));
    await waitFor(()=>expect(calls.some(x=>x.method==="POST"&&x.url.endsWith("/complete"))).toBe(true));
    expect(calls.find(x=>x.method==="POST")?.body).toEqual({actualSetupMinutes:12,actualRunMinutes:45,actualEnergyQuantityKwh:2.5,actualEnergyCostPerKwhBase:4.25,performedByEmployeeId:"emp1"});
  });
  it("shows completion totals and grouped scrap reasons",async()=>{
    completionPayload={items:[{id:"o1",orderCode:"UE-11",completedAt:"2026-11-29T10:00:00Z",productCode:"M-1",productName:"Mamul",warehouseName:"Üretim",plannedQuantity:100,actualGoodQuantity:92,scrapQuantity:8,scrapRatePercent:8,scrapReason:"Hatalı kesim",unitCostBase:2.5}],page:1,pageSize:25,totalCount:1,orderCount:1,totalGoodQuantity:92,totalScrapQuantity:8,scrapRatePercent:8,scrapReasons:[{reason:"Hatalı kesim",orderCount:1,scrapQuantity:8}]};
    render(<CompletionsPage token="token" onNavigate={()=>{}}/>);
    expect((await screen.findAllByText("Hatalı kesim")).length).toBeGreaterThanOrEqual(2); expect((await screen.findAllByText("%8")).length).toBeGreaterThanOrEqual(1); expect((await screen.findAllByText("92")).length).toBeGreaterThanOrEqual(2); expect((await screen.findAllByText("8")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("region",{name:"Fire nedenleri"})).toBeTruthy();
  });
  it("shows OEE indicators and work-center metrics, then filters and reloads when a row is selected",async()=>{
    oeePayload={from:"2026-11-01",to:"2026-11-30",workCenters:[{id:"wc1",code:"WC-1",name:"Kesim",isActive:true,availableMinutes:1000,operatingMinutes:400,plannedMinutes:500,goodQuantity:90,scrapQuantity:10,availabilityPercent:40,performancePercent:125,qualityPercent:90,oeePercent:45,completedOperationCount:2,orderCount:1}],total:{availableMinutes:1000,operatingMinutes:400,plannedMinutes:500,goodQuantity:90,scrapQuantity:10,availabilityPercent:40,performancePercent:125,qualityPercent:90,oeePercent:45,completedOperationCount:2,orderCount:1},daily:[{date:"2026-11-30",availableMinutes:1000,operatingMinutes:400,plannedMinutes:500,oeePercent:45,completedOperationCount:2}]};
    render(<OeePage token="token"/>);
    expect(await screen.findByText("Verimlilik (OEE)")).toBeTruthy();expect(screen.getAllByText("%45").length).toBeGreaterThanOrEqual(1);expect(screen.getAllByText("%125").length).toBeGreaterThanOrEqual(1);expect(screen.getByText("WC-1")).toBeTruthy();expect(screen.getByText("Kesim")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("row")[1]);
    await waitFor(()=>expect(calls.some(x=>x.url.startsWith("/api/manufacturing/oee")&&x.url.includes("workCenterId=wc1"))).toBe(true));
  });
});
