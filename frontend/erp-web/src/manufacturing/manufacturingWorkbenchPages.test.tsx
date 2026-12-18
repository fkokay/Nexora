import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OperationsPage from "../ManufacturingOperationsPage";
import CompletionsPage from "../ManufacturingCompletionsPage";
import * as XLSX from "xlsx";
vi.mock("xlsx", async (original) => ({ ...await original<typeof XLSX>(), writeFileXLSX: vi.fn() }));
import OeePage from "../ManufacturingOeePage";
import CapacityPage from "../ManufacturingCapacityPage";

const calls: {url:string;method:string;body:unknown}[]=[];
let operationRows: any[]=[];
let completionRequest: (() => Promise<Response>) | null = null;
let completionPayload: any;
let oeePayload: any;
let capacityPayload: unknown;
vi.mock("../commands/PageCommandsSlot",()=>({PageCommandsSlot:()=>null}));
vi.mock("../authApi",async importOriginal=>({...await importOriginal<typeof import("../authApi")>(),authenticatedFetch:vi.fn(async(url:string,_token:string,init?:RequestInit)=>{
  const method=init?.method??"GET";calls.push({url,method,body:init?.body?JSON.parse(String(init.body)):null});
  if(url.endsWith("/complete") && completionRequest) return completionRequest();
  if(url.startsWith("/api/manufacturing/operations")) return new Response(JSON.stringify(operationRows),{status:200});
  if(url.startsWith("/api/manufacturing/oee")) return new Response(JSON.stringify(typeof oeePayload === "function" ? await oeePayload(url) : oeePayload),{status:200});
  if(url.startsWith("/api/manufacturing/capacity-load")) {
    const payload = typeof capacityPayload === "function" ? await capacityPayload(url) : capacityPayload;
    return new Response(JSON.stringify(payload), { status: 200 });
  }
  if(url==="/api/manufacturing/work-centers") return new Response(JSON.stringify([{id:"wc1",code:"WC-1",name:"Kesim"}]),{status:200});
  if(url==="/api/manufacturing/operators") return new Response(JSON.stringify([{id:"emp1",personnelCode:"P-1",fullName:"Ayşe Kaya"}]),{status:200});
  return new Response(JSON.stringify(completionPayload),{status:200});
})}));
const row=(status="Planned",extra={})=>({id:"op1",orderId:"order1",orderCode:"UE-01",orderStatus:"Released",productCode:"M-1",productName:"Mamul",plannedQuantity:20,sequence:1,workCenterId:"wc1",workCenterCode:"WC-1",workCenterName:"Kesim",status,scheduledStartDate:"2026-11-30",scheduledStartMinuteOfDay:480,scheduledEndDate:"2026-11-30",scheduledEndMinuteOfDay:540,setupMinutes:10,runMinutes:50,actualSetupMinutes:null,actualRunMinutes:null,startedAt:null,completedAt:null,operatorName:null,canStart:true,canComplete:status==="InProgress",startBlockedReason:null,...extra});
let dialogMethods: PropertyDescriptorMap;
beforeEach(() => {
  dialogMethods = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute("open", ""); } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute("open"); } },
  });
});
afterEach(()=>{
  cleanup(); calls.length = 0; completionRequest = null;
  for (const key of ["showModal", "close"]) {
    if (dialogMethods[key]) Object.defineProperty(HTMLDialogElement.prototype, key, dialogMethods[key]);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
  }
});
describe("manufacturing workbench pages",()=>{
  it("starts a queued operation at the existing endpoint and reloads the queue",async()=>{
    operationRows=[row()]; const {container}=render(<OperationsPage token="token" onNavigate={()=>{}}/>);
    await screen.findByText("UE-01");
    const grid=screen.getByRole("table",{name:"Operasyon kuyruğu kayıtları"}).closest(".advanced-grid") as HTMLElement;
    const filters=screen.getByRole("group",{name:"Operasyon kuyruğu süzgeçleri"});
    expect(grid.classList.contains("advanced-grid")).toBe(true);
    expect(filters.closest(".list-workspace-filters")).not.toBeNull();
    const workspace = grid.closest(".native-list-page");
    expect(workspace).not.toBeNull();
    expect(workspace?.querySelectorAll(".advanced-grid")).toHaveLength(1);
    expect(container.querySelector(".nx-summary-row")).toBeNull();
    fireEvent.click(within(grid).getByRole("button",{name:"Başlat"}));
    await waitFor(()=>expect(calls.filter(x=>x.url.startsWith("/api/manufacturing/operations")).length).toBeGreaterThanOrEqual(2));
    expect(calls.some(x=>x.method==="POST"&&x.url==="/api/manufacturing/orders/order1/operations/op1/start")).toBe(true);
  });
  it("uses a single searchable shared grid without changing the default queue order or blocked actions", async () => {
    operationRows = [
      row("Planned", { id: "op-locked", orderCode: "UE-LOCK", productName: "İmalat seti", canStart: false, startBlockedReason: "Önceki operasyon bitmedi." }),
      row("InProgress", { id: "op-progress", orderCode: "UE-PROGRESS", productName: "Kesim seti", canComplete: false }),
      row("Completed", { id: "op-completed", orderCode: "UE-DONE" }),
    ];
    render(<OperationsPage token="token" onNavigate={() => {}} />);
    const table = await screen.findByRole("table", { name: "Operasyon kuyruğu kayıtları" });
    await within(table).findByText("UE-LOCK");
    expect(within(table).getAllByRole("button", { name: /UE-/ }).map(button => button.textContent)).toEqual(["UE-LOCK", "UE-PROGRESS", "UE-DONE"]);
    const start = within(table).getByRole("button", { name: "Başlat" }) as HTMLButtonElement;
    const complete = within(table).getByRole("button", { name: "Tamamla" }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    expect(start.title).toBe("Önceki operasyon bitmedi.");
    expect(complete.disabled).toBe(true);
    fireEvent.click(start); fireEvent.click(complete);
    const search = screen.getByRole("searchbox", { name: "Kuyrukta ara" }) as HTMLInputElement;
    fireEvent.change(search, { target: { value: "İMALAT ue-lock" } });
    expect(within(table).queryByText("UE-PROGRESS")).toBeNull();
    expect(within(table).getByText("UE-LOCK")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("complementary", { name: "Filtreler" })).getByRole("button", { name: "Sıfırla" }));
    expect(search.value).toBe("");
    expect(within(table).getByText("UE-DONE")).toBeTruthy();
    expect(calls.filter(call => call.method !== "GET")).toEqual([]);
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
  it("labels the completion dialog, keeps focus inside and restores the opener on cancel", async () => {
    operationRows = [row("InProgress")];
    render(<OperationsPage token="token" onNavigate={() => {}} />);
    const opener = await screen.findByRole("button", { name: "Tamamla" });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Operasyonu tamamla · UE-01" });
    const inside = within(dialog);
    const setup = inside.getByLabelText("Kurulum dk") as HTMLInputElement;
    expect(document.activeElement).toBe(setup);
    fireEvent.keyDown(setup, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(inside.getByRole("button", { name: "İptal" }));
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(document.activeElement).toBe(setup);
    fireEvent.change(setup, { target: { value: "19" } });
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(opener);
    expect((screen.getByLabelText("Kurulum dk") as HTMLInputElement).value).toBe("10");
    expect(calls.some(call => call.method === "POST")).toBe(false);
  });
  it("guards a pending completion against duplicate submit and Escape, and keeps the draft on failure", async () => {
    operationRows = [row("InProgress")];
    let finish: ((response: Response) => void) | undefined;
    completionRequest = () => new Promise(resolve => { finish = resolve; });
    render(<OperationsPage token="token" onNavigate={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tamamla" }));
    const dialog = screen.getByRole("dialog", { name: "Operasyonu tamamla · UE-01" });
    const inside = within(dialog);
    const setup = inside.getByLabelText("Kurulum dk") as HTMLInputElement;
    fireEvent.change(setup, { target: { value: "19" } });
    await inside.findByRole("option", { name: /Ayşe Kaya/ });
    fireEvent.change(inside.getByLabelText("Operatör"), { target: { value: "emp1" } });
    const form = inside.getByRole("form", { name: "Operasyonu tamamla" });
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(calls.filter(call => call.method === "POST")).toHaveLength(1);
    await act(async () => { finish?.(new Response(JSON.stringify({ error: "Test işlemi başarısız." }), { status: 409 })); });
    expect(inside.getByRole("alert").textContent).toBe("Test işlemi başarısız.");
    expect(setup.value).toBe("19");
    expect((inside.getByRole("button", { name: "Kaydet" }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("uses one workspace grid at a time, with keyboard tabs and local-only fire reason search", async () => {
    completionPayload = {
      items: [{ id: "o1", orderCode: "UE-11", completedAt: "2026-11-29T10:00:00Z", productCode: "M-1", productName: "Mamul", warehouseName: "Üretim", plannedQuantity: 100, actualGoodQuantity: 92, scrapQuantity: 8, scrapRatePercent: 8, scrapReason: "Hatalı kesim", unitCostBase: 2.5 }],
      page: 1, pageSize: 25, totalCount: 1, orderCount: 1, totalGoodQuantity: 92, totalScrapQuantity: 8, scrapRatePercent: 8,
      scrapReasons: [{ reason: "Hatalı kesim", orderCount: 1, scrapQuantity: 7 }, { reason: "Ambalaj", orderCount: 1, scrapQuantity: 1 }],
    };
    const onNavigate = vi.fn();
    const { container } = render(<CompletionsPage token="token" onNavigate={onNavigate} />);
    const reportGrid = await screen.findByRole("table", { name: "Üretim bildirimi kayıtları" });
    expect(screen.getByRole("searchbox", { name: "Emir veya mamul ara" }).closest(".nx-page-heading")).toBeTruthy();
    fireEvent.click(await within(reportGrid).findByRole("button", { name: "UE-11" }));
    const excel = () => screen.getByRole<HTMLButtonElement>("button", { name: "Excel" });
    expect(excel().closest(".list-workspace-commands")).toBeTruthy();
    expect(screen.getByLabelText("Görünüm ayarları").closest(".list-workspace-pager")).toBeTruthy();
    vi.mocked(XLSX.writeFileXLSX).mockClear();
    fireEvent.click(excel());
    await waitFor(() => expect(XLSX.writeFileXLSX).toHaveBeenCalledOnce());
    const reportBook = vi.mocked(XLSX.writeFileXLSX).mock.calls[0][0];
    const reportRows = XLSX.utils.sheet_to_json<string[]>(reportBook.Sheets[reportBook.SheetNames[0]], { header: 1 });
    expect(reportRows).toHaveLength(2);
    expect(reportRows[1]).toContain("UE-11");
    expect(onNavigate).toHaveBeenCalledWith("manufacturing-orders");
    const summary = within(screen.getByLabelText("Üretim bildirimi özeti"));
    expect(summary.getByText("92")).toBeTruthy();
    expect(summary.getByText("%8")).toBeTruthy();
    const firstTab = screen.getByRole("tab", { name: "Bildirimler", selected: true });
    firstTab.focus();
    fireEvent.keyDown(firstTab, { key: "ArrowRight" });
    const reasonsTab = screen.getByRole("tab", { name: "Fire nedenleri", selected: true });
    expect(document.activeElement).toBe(reasonsTab);
    expect(screen.getByRole("tabpanel", { name: "Fire nedenleri" })).toBeTruthy();
    const reasonGrid = await screen.findByRole("table", { name: "Fire nedenleri tablosu" });
    expect(screen.getByLabelText("Görünüm ayarları").closest(".nx-list-footer")).toBeTruthy();
    expect(container.querySelectorAll(".advanced-grid")).toHaveLength(1);
    expect(within(reasonGrid).getByText("Hatalı kesim")).toBeTruthy();
    const priorCalls = calls.length;
    const reasonsSearch = screen.getByRole("searchbox", { name: "Fire nedeni ara" });
    expect(reasonsSearch.closest(".nx-page-heading")).toBeTruthy();
    fireEvent.change(reasonsSearch, { target: { value: "amb" } });
    expect(within(reasonGrid).getByText("Ambalaj")).toBeTruthy();
    expect(within(reasonGrid).queryByText("Hatalı kesim")).toBeNull();
    expect(calls).toHaveLength(priorCalls);
    vi.mocked(XLSX.writeFileXLSX).mockClear();
    fireEvent.click(excel());
    await waitFor(() => expect(XLSX.writeFileXLSX).toHaveBeenCalledOnce());
    const reasonsBook = vi.mocked(XLSX.writeFileXLSX).mock.calls[0][0];
    const reasonsRows = XLSX.utils.sheet_to_json<string[]>(reasonsBook.Sheets[reasonsBook.SheetNames[0]], { header: 1 });
    expect(reasonsRows).toHaveLength(2);
    expect(reasonsRows[1][0]).toBe("Ambalaj");
    fireEvent.click(screen.getByRole("checkbox", { name: "Yalnız fireli" }));
    await waitFor(() => expect(calls.some(call => call.url.includes("onlyScrap=true") && !call.url.includes("amb"))).toBe(true));
    fireEvent.click(within(screen.getByRole("complementary", { name: "Filtre" })).getByRole("button", { name: "Sıfırla" }));
    expect((screen.getByRole("searchbox", { name: "Fire nedeni ara" }) as HTMLInputElement).value).toBe("");
    await within(reasonGrid).findByText("Hatalı kesim");
    fireEvent.keyDown(reasonsTab, { key: "Home" });
    await screen.findByRole("table", { name: "Üretim bildirimi kayıtları" });
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Bildirimler", selected: true }));
    expect(calls.every(call => call.method === "GET")).toBe(true);
  });
  it("keeps one server pager and resets it when the completion filter changes",async()=>{
    completionPayload={items:[],page:1,pageSize:25,totalCount:41,orderCount:0,totalGoodQuantity:0,totalScrapQuantity:0,scrapRatePercent:0,scrapReasons:[]};
    render(<CompletionsPage token="token" onNavigate={()=>{}}/>);
    const first = await screen.findByRole("button", { name: "Sayfa 1" });
    expect(first.getAttribute("aria-current")).toBe("page");
    expect(screen.getAllByRole("button",{name:"Sonraki"})).toHaveLength(1);
    fireEvent.click(screen.getByRole("button",{name:"Sonraki"}));
    await waitFor(()=>expect(calls.some(x=>x.url.includes("page=2"))).toBe(true));
    fireEvent.change(screen.getByRole("searchbox",{name:"Emir veya mamul ara"}),{target:{value:"UE-12"}});
    await waitFor(()=>expect(calls.some(x=>x.url.includes("page=1")&&x.url.includes("q=UE-12"))).toBe(true));
    expect(calls.some(x=>x.url.includes("page=2")&&x.url.includes("q=UE-12"))).toBe(false);
  });
  it("shows OEE indicators and work-center metrics, then filters and reloads when a row is selected",async()=>{
    oeePayload={from:"2026-11-01",to:"2026-11-30",workCenters:[{id:"wc1",code:"WC-1",name:"Kesim",isActive:true,availableMinutes:1000,operatingMinutes:400,plannedMinutes:500,goodQuantity:90,scrapQuantity:10,availabilityPercent:40,performancePercent:125,qualityPercent:90,oeePercent:45,completedOperationCount:2,orderCount:1}],total:{availableMinutes:1000,operatingMinutes:400,plannedMinutes:500,goodQuantity:90,scrapQuantity:10,availabilityPercent:40,performancePercent:125,qualityPercent:90,oeePercent:45,completedOperationCount:2,orderCount:1},daily:[{date:"2026-11-30",availableMinutes:1000,operatingMinutes:400,plannedMinutes:500,oeePercent:45,completedOperationCount:2}]};
    const {container}=render(<OeePage token="token"/>);
    expect(await screen.findByText("WC-1")).toBeTruthy();expect(screen.getByText("Verimlilik (OEE)")).toBeTruthy();expect(screen.getAllByText("%45").length).toBeGreaterThanOrEqual(1);expect(screen.getAllByText("%125").length).toBeGreaterThanOrEqual(1);expect(screen.getByText("Kesim")).toBeTruthy();
    const filters=screen.getByRole("group",{name:"OEE süzgeçleri"});
    expect(filters.classList.contains("moee-filters")).toBe(true);
    expect(filters.compareDocumentPosition(container.querySelector(".moee-metrics")!)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("table",{name:"İş merkezi verimliliği"}).closest(".advanced-grid")).not.toBeNull();
    expect(screen.getByText(/aynı üretim birden çok merkezde/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"İş merkezi: WC-1 Kesim"}));
    await waitFor(()=>expect(calls.some(x=>x.url.startsWith("/api/manufacturing/oee")&&x.url.includes("workCenterId=wc1"))).toBe(true));
  });
  it("does not connect null days or clamp values above 100 in the daily trend", async () => {
    const daily = [54, 62, null, 105, 72].map((oeePercent, i)=>({
      date: "2026-11-"+(21 + i), availableMinutes: 480, operatingMinutes: 300, plannedMinutes: 250,
      oeePercent, completedOperationCount: oeePercent===null ? 0 : 1,
    }));
    oeePayload = { workCenters: [], total: { availableMinutes: 2400, operatingMinutes: 1200, plannedMinutes: 1000,
      goodQuantity: 25, scrapQuantity: 0, availabilityPercent: 50, performancePercent: 83.33,
      qualityPercent: 100, oeePercent: 41.67, completedOperationCount: 4 }, daily };
    render(<OeePage token="token"/>);
    const trend=await screen.findByRole("img",{name:"Günlük OEE eğilimi"});
    expect(trend.querySelectorAll("polyline")).toHaveLength(2);
    expect(trend.querySelectorAll("circle")).toHaveLength(4);
    const above=trend.querySelector("circle title")?.parentElement;
    expect(above).toBeTruthy();
    expect(trend.textContent).toContain("%125");
    expect(trend.textContent).toContain("%105");
  });
  it("shows an informative empty trend, not a zero-quality or zero-OEE line", async () => {
    oeePayload = { workCenters: [], total: { availableMinutes: 480, operatingMinutes: 0, plannedMinutes: 0,
      goodQuantity: 0, scrapQuantity: 0, availabilityPercent: 0, performancePercent: null,
      qualityPercent: null, oeePercent: null, completedOperationCount: 0 }, daily: [] };
    const {container}=render(<OeePage token="token"/>);
    await screen.findByText("Bu aralıkta tamamlanan operasyon yok.");
    expect(screen.queryByRole("img",{name:"Günlük OEE eğilimi"})).toBeNull();
    expect(Array.from(container.querySelectorAll(".moee-metrics dd"), item=>item.textContent)).toEqual(["—","%0","—","—"]);
    expect(calls.every(call=>call.method==="GET")).toBe(true);
  });
  it("ignores a stale OEE response after a date changes", async () => {
    let late!: (value: unknown)=>void;
    const buildPayload = (value: number)=>({workCenters: [], daily: [], total: {
      availableMinutes: 480, operatingMinutes: 480, plannedMinutes: 480, goodQuantity: value, scrapQuantity: 100-value,
      availabilityPercent: 100, performancePercent: 100, qualityPercent: value, oeePercent: value, completedOperationCount: 1,
    }});
    oeePayload = (url: string) => url.includes("from=2026-11-10") ? buildPayload(64)
      : new Promise(resolve=>{ late=resolve; });
    const {container}=render(<OeePage token="token"/>);
    await waitFor(()=>expect(late).toBeDefined());
    fireEvent.change(screen.getByLabelText("Başlangıç tarihi"),{target:{value:"2026-11-10"}});
    await waitFor(()=>expect(container.querySelector(".moee-metrics dd")?.textContent).toBe("%64"));
    await act(async()=>late(buildPayload(49)));
    expect(container.querySelector(".moee-metrics dd")?.textContent).toBe("%64");
  });
  it("keeps the capacity calendar and opens its daily allocations in the common grid",async()=>{
    capacityPayload={
      from:"2026-11-30",to:"2026-11-30",
      workCenters:[{id:"wc1",code:"WC-1",name:"Kesim",isActive:true,days:[{date:"2026-11-30",availableMinutes:480,allocatedMinutes:60,utilizationPercent:12.5}]}],
      allocations:[{date:"2026-11-30",workCenterId:"wc1",minutes:60,startMinuteOfDay:480,endMinuteOfDay:540,orderId:"ord",orderCode:"UE-66",productName:"Mamul",operationSequence:1,operationStatus:"Planned"}],
    };
    const onNavigate=vi.fn();
    render(<CapacityPage token="token" onNavigate={onNavigate}/>);
    fireEvent.change(screen.getByLabelText("Başlangıç tarihi"), { target: { value: "2026-11-30" } });
    const calendar=await screen.findByRole("region",{name:"Günlük kapasite tablosu"});
    fireEvent.click(await within(calendar).findByRole("button",{name:/WC-1 2026-11-30/}));
    const table=await screen.findByRole("table",{name:"Günlük tahsis kayıtları"});
    const grid = table.closest<HTMLElement>(".advanced-grid")!;
    const details = screen.getByRole("region", { name: "Günlük tahsisler" });
    const legend = within(details).getByRole("complementary", { name: "Kapasite göstergesi" });
    expect(details.querySelectorAll(".advanced-grid")).toHaveLength(1);
    expect(grid.querySelector(".list-workspace-pager")).not.toBeNull();
    expect(grid.querySelector(".list-workspace-settings-menu")).not.toBeNull();
    expect(grid.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(legend).getAllByRole("listitem")).toHaveLength(4);
    const refresh = screen.getByRole("button", { name: "Yenile" });
    expect(refresh.closest(".list-workspace-pager-refresh")).not.toBeNull();
    expect(refresh.textContent).toBe("");
    const previous = calls.length;
    fireEvent.click(refresh);
    await waitFor(() => expect(calls.length).toBe(previous + 1));
    expect(calls.at(-1)).toEqual({ url: calls.at(-2)?.url, method: "GET", body: null });
    expect(await within(table).findByRole("button", { name: "UE-66" })).toBeTruthy();
    fireEvent.click(within(table).getByRole("button",{name:"UE-66"}));
    expect(onNavigate).toHaveBeenCalledWith("manufacturing-orders");
  });
  it("distinguishes capacity detail states and discards a day outside the new filters", async () => {
    const fullDay = (date: string, allocatedMinutes = 0) => ({ date, availableMinutes: 480, allocatedMinutes, utilizationPercent: allocatedMinutes / 4.8 });
    const result = (from: string, days: ReturnType<typeof fullDay>[], allocations: object[] = []) =>
      ({ from, to: days.at(-1)?.date ?? from, workCenters: [{ id: "wc1", code: "WC-1", name: "Kesim", isActive: true, days }], allocations });
    const initial = result("2026-11-30", [fullDay("2026-11-30", 60), fullDay("2026-12-01")],
      [{ date: "2026-11-30", workCenterId: "wc1", minutes: 60, startMinuteOfDay: 480, endMinuteOfDay: 540,
        orderId: "ord", orderCode: "UE-66", productName: "Mamul", operationSequence: 1, operationStatus: "Planned" }]);
    let returnExcluded: ((payload: unknown) => void) | undefined;
    capacityPayload = (url: string) => {
      const query = new URLSearchParams(url.split("?")[1]);
      if (query.get("from") === "2027-01-01") return new Promise((resolve) => { returnExcluded = resolve; });
      if (query.get("from") === "2027-01-02") return result("2027-01-02", [fullDay("2027-01-02")]);
      return initial;
    };
    render(<CapacityPage token="token" onNavigate={() => {}} />);
    const date = screen.getByLabelText("Başlangıç tarihi");
    fireEvent.change(date, { target: { value: "2026-11-30" } });
    const details = within(await screen.findByRole("region", { name: "Günlük tahsisler" }));
    expect(await details.findByText("Tahsisleri görmek için tablodan bir iş merkezi ve gün seçin.")).toBeTruthy();
    const empty = screen.getByRole("button", { name: /WC-1 2026-12-01/ });
    empty.focus();
    fireEvent.click(empty);
    expect(document.activeElement).toBe(empty);
    expect(empty.getAttribute("aria-pressed")).toBe("true");
    expect(details.getByText("Seçili iş merkezi ve günde çizelgelenmiş operasyon yok.").getAttribute("role")).toBe("status");
    expect(details.getByRole("button", { name: "Yenile" }).closest(".list-workspace-pager-refresh")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /WC-1 2026-11-30/ }));
    await details.findByRole("button", { name: "UE-66" });
    fireEvent.change(date, { target: { value: "2027-01-01" } });
    expect(details.queryByRole("button", { name: "UE-66" })).toBeNull();
    expect(screen.queryByRole("button", { name: /WC-1 2026-11-30/ })).toBeNull();
    fireEvent.change(date, { target: { value: "2027-01-02" } });
    expect(await details.findByText("Bu tarih aralığında çizelgelenmiş operasyon yok.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /WC-1 2027-01-02/, pressed: false })).toBeTruthy();
    await act(async () => returnExcluded?.(result("2027-01-01", [fullDay("2027-01-01")])));
    expect(screen.queryByRole("button", { name: /WC-1 2027-01-01/ })).toBeNull();
    fireEvent.change(date, { target: { value: "2026-11-30" } });
    expect(await screen.findByRole("button", { name: /WC-1 2026-11-30/, pressed: false })).toBeTruthy();
    expect(details.queryByRole("button", { name: "UE-66" })).toBeNull();
  });
  it("reads a complete calendar month including leap February and restores the previous rolling range", async () => {
    const result = (from: string, to: string, workCenterId: string | null) => {
      const dates = Array.from({ length: Number(to.slice(-2)) - Number(from.slice(-2)) + 1 }, (_, i) =>
        from.slice(0, 8) + String(Number(from.slice(-2)) + i).padStart(2, "0"));
      return {
        from, to, allocations: [],
        workCenters: (workCenterId ? [workCenterId] : ["wc1", "wc2"]).map((id) => ({
          id, code: id === "wc1" ? "WC-1" : "WC-2", name: "Kesim", isActive: true,
          days: (dates.length ? dates : [from]).map((date) =>
            ({ date, availableMinutes: 480, allocatedMinutes: 0, utilizationPercent: 0 })),
        })),
      };
    };
    const lastQuery = () => new URLSearchParams(calls.at(-1)?.url.split("?")[1]);
    capacityPayload = (url: string) => {
      const query = new URLSearchParams(url.split("?")[1]);
      return result(query.get("from")!, query.get("to")!, query.get("workCenterId"));
    };
    render(<CapacityPage token="token" onNavigate={() => {}} />);
    fireEvent.change(screen.getByLabelText("Başlangıç tarihi"), { target: { value: "2026-12-21" } });
    const range = screen.getByLabelText("Tarih aralığı");
    fireEvent.change(range, { target: { value: "month" } });
    expect(lastQuery().get("from")).toBe("2026-12-01");
    expect(lastQuery().get("to")).toBe("2026-12-31");
    const decemberEnd = await screen.findByRole("button", { name: /WC-1 2026-12-31/ });
    fireEvent.click(decemberEnd);
    expect(decemberEnd.getAttribute("aria-pressed")).toBe("true");
    const centerPicker = screen.getByRole("button", { name: "İş merkezi" });
    fireEvent.click(centerPicker);
    fireEvent.click(await screen.findByRole("option", { name: /WC-2/ }));
    expect(lastQuery().get("workCenterId")).toBe("wc2");
    const month = screen.getByLabelText("Takvim ayı");
    fireEvent.change(month, { target: { value: "2027-02" } });
    expect(lastQuery().get("from")).toBe("2027-02-01");
    expect(lastQuery().get("to")).toBe("2027-02-28");
    expect(screen.queryByRole("button", { name: /WC-1 2026-12-31/, pressed: true })).toBeNull();
    await screen.findByRole("button", { name: /WC-2 2027-02-28/ });
    fireEvent.change(month, { target: { value: "2028-02" } });
    expect(lastQuery().get("from")).toBe("2028-02-01");
    expect(lastQuery().get("to")).toBe("2028-02-29");
    expect(lastQuery().get("workCenterId")).toBe("wc2");
    await screen.findByRole("button", { name: /WC-2 2028-02-29/ });
    const fetched = calls.length;
    fireEvent.change(month, { target: { value: "" } });
    expect(calls).toHaveLength(fetched);
    expect(screen.getByText("Kapasiteyi görmek için bir takvim ayı seçin.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Günlük kapasite tablosu" })).toBeNull();
    fireEvent.change(range, { target: { value: "7" } });
    expect((screen.getByLabelText("Başlangıç tarihi") as HTMLInputElement).value).toBe("2026-12-21");
    expect(lastQuery().get("from")).toBe("2026-12-21");
    expect(lastQuery().get("to")).toBe("2026-12-27");
    await screen.findByRole("button", { name: /WC-2 2026-12-27/ });
    fireEvent.click(centerPicker);
    // The filtered payload contains only WC-2, but the last authorized catalog still allows WC-1.
    fireEvent.click(await screen.findByRole("option", { name: /WC-1/ }));
    expect(lastQuery().get("workCenterId")).toBe("wc1");
    await screen.findByRole("button", { name: /WC-1 2026-12-27/ });
    fireEvent.click(within(screen.getByRole("group", { name: "Kapasite süzgeçleri" })).getByRole("button", { name: "Sıfırla" }));
    expect(lastQuery().has("workCenterId")).toBe(false);
    expect((screen.getByLabelText("Tarih aralığı") as HTMLSelectElement).value).toBe("14");
    expect(calls.every(({ method }) => method === "GET")).toBe(true);
  });
});
