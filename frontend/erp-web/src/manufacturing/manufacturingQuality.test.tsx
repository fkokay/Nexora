import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../commands/CommandProvider";
import QualityPage from "../ManufacturingQualityPage";

const calls:{url:string;method:string;body:any}[]=[];
const row={id:"qi1",code:"KK-2026-00001",stage:1,stockItemId:"stock1",stockCode:"RM-1",stockName:"Hammadde",manufacturingOrderId:null,orderCode:null,supplierName:null,inspectedQuantity:10,acceptedQuantity:0,rejectedQuantity:0,result:1,status:1,createdAt:"2026-11-30T10:00:00Z",rowVersion:"AQIDBAUGBwg=",inspectedByEmployeeId:null,inspectorName:null};
vi.mock("../commands/PageCommandsSlot",()=>({PageCommandsSlot:({commands}:any)=><nav>{commands.new&&<button onClick={commands.new.run}>Yeni</button>}{commands.save&&<button onClick={commands.save.run}>Kaydet komutu</button>}{commands.more?.map((x:any)=><button key={x.id} onClick={x.run}>{x.label}</button>)}</nav>}));
 vi.mock("../authApi",()=>({authenticatedFetch:vi.fn(async(url:string,_token?:string,init?:RequestInit)=>{const method=init?.method??"GET",body=init?.body?JSON.parse(String(init.body)):null;calls.push({url,method,body});if(url.startsWith("/api/manufacturing/quality-inspections?") )return new Response(JSON.stringify({items:[],page:1,pageSize:200,totalCount:0,openCount:0,closedCount:0,totalInspectedQuantity:0,totalAcceptedQuantity:0,totalRejectedQuantity:0,rejectionRatePercent:0}));if(url.endsWith("/quality-inspections/qi1"))return new Response(JSON.stringify({...row,manufacturingOrderOperationId:null,supplierId:null,warehouseId:null,defectReason:null,notes:null}));if(url==="/api/stock/items?page=1&pageSize=200")return new Response(JSON.stringify({items:[{id:"stock1",code:"RM-1",name:"Hammadde"}]}));if(url.startsWith("/api/manufacturing/orders/search"))return new Response(JSON.stringify({items:[]}));if(url==="/api/manufacturing/operators")return new Response("[]");if(url.startsWith("/api/customers"))return new Response(JSON.stringify({items:[]}));if(method==="POST")return new Response(JSON.stringify({...row,...body,id:"qi-new"}),{status:201});return new Response(JSON.stringify(row));})}));
afterEach(()=>{cleanup();calls.length=0});
const renderPage=()=>render(<CommandProvider><QualityPage token="token"/></CommandProvider>);
describe("manufacturing quality inspections",()=>{
 it("submits a new open inspection with the expected body",async()=>{renderPage();fireEvent.click(screen.getByRole("button",{name:"Yeni"}));fireEvent.click(screen.getByRole("button",{name:"Stok kartı"}));fireEvent.click(await screen.findByRole("option",{name:/RM-1/}));fireEvent.change(screen.getByLabelText("Kontrol miktarı"),{target:{value:"10"}});fireEvent.click(screen.getByRole("button",{name:"Kaydet"}));await waitFor(()=>expect(calls.some(x=>x.method==="POST"&&x.url==="/api/manufacturing/quality-inspections")).toBe(true));expect(calls.find(x=>x.method==="POST")?.body).toMatchObject({stage:1,stockItemId:"stock1",inspectedQuantity:10,notes:null});});
 it("blocks closing when accepted and rejected do not sum to inspected quantity",async()=>{const payload={items:[row],page:1,pageSize:200,totalCount:1,openCount:1,closedCount:0,totalInspectedQuantity:0,totalAcceptedQuantity:0,totalRejectedQuantity:0,rejectionRatePercent:0};vi.mocked((await import("../authApi")).authenticatedFetch).mockImplementation(async(url:string,_token?:string,init?:RequestInit)=>{calls.push({url,method:init?.method??"GET",body:init?.body?JSON.parse(String(init.body)):null});if(url.startsWith("/api/manufacturing/quality-inspections?"))return new Response(JSON.stringify(payload));if(url.endsWith("/quality-inspections/qi1"))return new Response(JSON.stringify({...row,manufacturingOrderOperationId:null,supplierId:null,warehouseId:null,defectReason:null,notes:null}));if(url==="/api/stock/items?page=1&pageSize=200")return new Response('{"items":[]}');if(url.startsWith("/api/manufacturing/orders/search"))return new Response('{"items":[]}');if(url==="/api/manufacturing/operators"||url.startsWith("/api/customers"))return new Response("[]");return new Response("{}")});renderPage();fireEvent.click(await screen.findByText("KK-2026-00001"));fireEvent.click(await screen.findByRole("button",{name:"Kapat"}));const dialog=within(await screen.findByRole("dialog",{name:"Kontrolü kapat"}));fireEvent.change(dialog.getByLabelText("Kabul"),{target:{value:"8"}});fireEvent.change(dialog.getByLabelText("Red"),{target:{value:"1"}});expect((dialog.getByRole("button",{name:"Kapat"}) as HTMLButtonElement).disabled).toBe(true);expect(calls.some(x=>x.url.endsWith("/close"))).toBe(false);});
 it("reads the API's string enums: stage label is shown and an open record offers Kapat",async()=>{const srow={...row,stage:"Incoming",status:"Open",result:"Pending"};const payload={items:[srow],page:1,pageSize:200,totalCount:1,openCount:1,closedCount:0,totalInspectedQuantity:0,totalAcceptedQuantity:0,totalRejectedQuantity:0,rejectionRatePercent:0};vi.mocked((await import("../authApi")).authenticatedFetch).mockImplementation(async(url:string)=>{if(url.startsWith("/api/manufacturing/quality-inspections?"))return new Response(JSON.stringify(payload));if(url.endsWith("/quality-inspections/qi1"))return new Response(JSON.stringify({...srow,manufacturingOrderOperationId:null,supplierId:null,warehouseId:null,defectReason:null,notes:null}));if(url==="/api/stock/items?page=1&pageSize=200")return new Response('{"items":[]}');if(url.startsWith("/api/manufacturing/orders/search"))return new Response('{"items":[]}');if(url==="/api/manufacturing/operators"||url.startsWith("/api/customers"))return new Response("[]");return new Response("{}")});renderPage();expect(await screen.findByText("Giriş",{selector:"td"})).toBeTruthy();fireEvent.click(await screen.findByText("KK-2026-00001"));expect(await screen.findByRole("button",{name:"Kapat"})).toBeTruthy()});
 it("keeps the unselected detail pane hidden",async()=>{vi.mocked((await import("../authApi")).authenticatedFetch).mockImplementationOnce(async()=>new Response(JSON.stringify({items:[],page:1,pageSize:200,totalCount:0})));renderPage();await screen.findByText("Filtrelerle eşleşen kayıt yok.");expect(document.querySelector(".quality-definition:not(.is-pane-open)")).toBeTruthy();expect(document.querySelector(".quality-definition > .nx-def-pane")?.childElementCount).toBe(0);});
 it("shows the cancel reason on a cancelled record and offers no save",async()=>{const crow={...row,status:3};const payload={items:[crow],page:1,pageSize:200,totalCount:1,openCount:0,closedCount:0,totalInspectedQuantity:0,totalAcceptedQuantity:0,totalRejectedQuantity:0,rejectionRatePercent:0};vi.mocked((await import("../authApi")).authenticatedFetch).mockImplementation(async(url:string)=>{if(url.startsWith("/api/manufacturing/quality-inspections?"))return new Response(JSON.stringify(payload));if(url.endsWith("/quality-inspections/qi1"))return new Response(JSON.stringify({...crow,cancelReason:"Yanlış parti"}));return new Response("[]")});renderPage();fireEvent.click(await screen.findByText("KK-2026-00001"));expect(await screen.findByText("İptal edildi. Gerekçe: Yanlış parti")).toBeTruthy();expect(screen.queryByRole("button",{name:"Kaydet"})).toBeNull();expect((screen.getByLabelText("Kontrol miktarı") as HTMLInputElement).disabled).toBe(true);});
 it("uses one server pager and resets the quality list to page one on a filter change",async()=>{
   vi.mocked((await import("../authApi")).authenticatedFetch).mockImplementation(async(url)=>{
     calls.push({url,method:"GET",body:null});
     if(!url.startsWith("/api/manufacturing/quality-inspections?"))return new Response("[]");
     const page=Number(new URL(url,"https://test.invalid").searchParams.get("page"));
     return new Response(JSON.stringify({
       items:[{...row,id:`qi${page}`,code:`KK-${page}`}],page,pageSize:200,totalCount:201,
       openCount:201,closedCount:0,totalInspectedQuantity:0,totalAcceptedQuantity:0,totalRejectedQuantity:0,rejectionRatePercent:0,
     }));
   });
   renderPage();
   expect(await screen.findByRole("button",{name:"KK-1"})).toBeTruthy();
   const table = screen.getByRole("table", { name: "Kalite kontrol kayıtları" });
   const workspace = table.closest(".native-list-page");
   expect(workspace?.querySelectorAll(".advanced-grid")).toHaveLength(1);
   expect(workspace?.querySelectorAll(".list-workspace-pager")).toHaveLength(1);
   expect(screen.getAllByRole("button",{name:"Sonraki"})).toHaveLength(1);
   expect(screen.getByRole("searchbox",{name:"Arama"}).closest(".nx-page-heading")).toBeTruthy();
   expect(document.querySelector(".nx-summary-row")).toBeNull();
   const reload=within(workspace!.querySelector(".list-workspace-pager") as HTMLElement).getByRole("button",{name:"Yenile"});
   const beforeRefresh=calls.length;
   fireEvent.click(reload);
   await waitFor(()=>expect(calls).toHaveLength(beforeRefresh+1));
   await waitFor(()=>expect((reload as HTMLButtonElement).disabled).toBe(false));
   fireEvent.click(screen.getByRole("button",{name:"Sonraki"}));
   expect(await screen.findByRole("button",{name:"KK-2"})).toBeTruthy();
   fireEvent.change(screen.getByRole("searchbox",{name:"Arama"}),{target:{value:"KK"}});
   await waitFor(()=>expect(calls.some(x=>x.url.includes("page=1")&&x.url.includes("q=KK"))).toBe(true));
   expect(await screen.findByRole("button",{name:"KK-1"})).toBeTruthy();
   const filters = screen.getByRole("complementary", { name: "Filtreler" });
   fireEvent.change(within(filters).getByRole("combobox", { name: "Aşama" }), { target: { value: "3" } });
   fireEvent.change(within(filters).getByRole("combobox", { name: "Durum" }), { target: { value: "2" } });
   await waitFor(() => expect(calls.at(-1)?.url).toContain("q=KK&stage=3&status=2"));
   fireEvent.click(within(filters).getByRole("button", { name: "Sıfırla" }));
   await waitFor(() => expect(calls.at(-1)?.url).toBe("/api/manufacturing/quality-inspections?page=1&pageSize=200&status=1"));
   expect((screen.getByRole("searchbox", { name: "Arama" }) as HTMLInputElement).value).toBe("");
   expect(calls.every(call => call.method === "GET")).toBe(true);
 });

 it.each([{isSerial:true,trackingCode:"SER-B",quantity:1},{isSerial:false,trackingCode:"LOT-2",quantity:0.75}])(
   "requires an explicit trace selection in final rejection, and submits only the selected quantity", async option=>{
     const detail={...row,stage:"Final",inspectedQuantity:2,manufacturingOrderId:"mo-1",orderCode:"MO-1",
       quarantineTrackingRequired:true,quarantineTracking:[{...option,expiryDate:null}]};
     let saved=false;
     vi.mocked((await import("../authApi")).authenticatedFetch).mockImplementation(async(url:string,_token?:string,init?:RequestInit)=>{
       const body=init?.body?JSON.parse(String(init.body)):null;
       calls.push({url,method:init?.method??"GET",body});
       if(url.includes("/quality-inspections?"))return Response.json({items:[detail],page:1,pageSize:200,totalCount:1,openCount:1,closedCount:0,totalRejectedQuantity:0,rejectionRatePercent:0});
       if(url.endsWith("/close")){saved=true;return Response.json({});}
       if(url.endsWith("/quality-inspections/qi1"))return Response.json(saved?{...detail,status:"Closed",rejectedQuantity:option.quantity,quarantineTransferCode:"TR-2026-0022"}:detail);
       return Response.json([]);
     });
     renderPage();
     fireEvent.click(await screen.findByRole("button",{name:"KK-2026-00001"}));
     fireEvent.click(await screen.findByRole("button",{name:"Kapat"}));
     const dialog=within(await screen.findByRole("dialog",{name:"Kontrolü kapat"}));
     fireEvent.change(dialog.getByLabelText("Kabul"),{target:{value:String(2-option.quantity)}});
     fireEvent.change(dialog.getByLabelText("Red"),{target:{value:String(option.quantity)}});
     fireEvent.change(dialog.getByLabelText("Red nedeni"),{target:{value:"Yüzey kusuru"}});
     const button=dialog.getByRole("button",{name:"Kapat"}) as HTMLButtonElement;
     expect(button.disabled).toBe(true);
     if(option.isSerial) fireEvent.click(dialog.getByLabelText("Seri SER-B"));
     else fireEvent.change(dialog.getByLabelText("Lot LOT-2 miktarı"),{target:{value:String(option.quantity)}});
     expect(button.disabled).toBe(false);
     fireEvent.click(button);
     await waitFor(()=>expect(calls.find(x=>x.url.endsWith("/close"))?.body.rejectedTracking)
       .toEqual([{trackingCode:option.trackingCode,quantity:option.quantity}]));
     expect(await screen.findByText(/Karantinaya ayrılan:.*TR-2026-0022/)).toBeTruthy();
   });

});
