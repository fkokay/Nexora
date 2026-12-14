import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../commands/CommandProvider";
import { ActionBarSlotProvider } from "../action-bar/ActionBarSlot";
import { ActionBar } from "../action-bar/ActionBar";
import { KeepAliveViews } from "../WorkspaceComponents";
import { activeTenantKey, tokenKey } from "../workspace-storage";
import { openWorkspacePage, setPageParams } from "../pageNavigation";
import { useWorkspaceTabs } from "../useWorkspaceTabs";
import { subrouteCrumbs } from "../shell/breadcrumb";
import ProjectDetailPage from "./ProjectDetailPage";
import { projectDetailKey, projectIdFromPage } from "./projectWorkspace";

const data = vi.hoisted(() => ({
  project: {id:"a0300000-0000-4000-a000-000000000001", code:"PRJ-QA", name:"Sentetik görevlendirme", startDate:"2026-10-01", endDate:"2026-10-30",
    status:"Active", customerAccountId:null, budgetAmount:1250, currencyCode:"TRY", notes:null},
  requests: [] as Array<{url:string;method:string;body?:Record<string,unknown>}>,
  failSave: false,
  lastName: "",
  taskStatus: "Open",
}));
vi.mock("../authApi", async load => ({
  ...(await load<typeof import("../authApi")>()),
  authenticatedFetch: async (url:string, _token:string, init?:RequestInit) => {
    const method=init?.method ?? "GET";
    const body=typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    data.requests.push({url,method,body});
    if (method === "PUT") {
      if (data.failSave) return new Response(JSON.stringify({error:"Sentetik çakışma"}),{status:409});
      data.lastName=String(body.name);
      return Response.json({...data.project,...body});
    }
    if (method === "POST" && url.endsWith("/status")) { data.taskStatus = String(body.status); return Response.json({}); }
    const p={...data.project, name:data.lastName || data.project.name};
    if (url.includes("screen-views")) return Response.json({fields:[]});
    if (url.endsWith("cost-summary")) return Response.json({budgetAmount:1250,budgetCurrencyCode:"TRY",actualHours:2.5,
      plannedCosts:[],actualLaborCost:null,limitation:"Yalnızca planlama"});
    if (url.endsWith("documents")) return Response.json({baseCurrencyCode:"TRY",salesRevenueBase:0,purchaseCostBase:0,unconvertedRevenue:[],unconvertedCost:[],documents:[{type:"SalesOrder",id:"doc1",code:"SIP-001",date:"2026-10-02",status:"Open",currencyCode:"TRY",amount:20,baseAmount:20,isVoided:false}]});
    return Response.json({project:p,
      tasks:[{id:"task1",code:"G-001",name:"Montaj",status:data.taskStatus,plannedHours:12,startDate:null,endDate:null}],
      allocations:[{id:"alloc1",resourceName:"Atölye Operatörü",plannedHours:12,plannedHourlyCost:50,currencyCode:"TRY"}],
      timeEntries:[{id:"time1",taskId:"task1",hours:2.5,workDate:"2026-10-02",description:"Sentetik kayıt"}]});
  },
}));
const key=projectDetailKey(data.project.id)!;
const noop=()=>{};
const token = (role:string) => "x."+btoa(JSON.stringify({role})).replace(/=+$/,"")+".y";
function editor(role="TenantAdmin",onDirty=noop,onClose=noop) {
  return render(<CommandProvider><ActionBarSlotProvider breadcrumb={<span>Ana Sayfa / Projeler</span>}>
    <ActionBar locale="tr" /><KeepAliveViews activeKey={key} openKeys={[key]}>
      <ProjectDetailPage tabKey={key} projectId={data.project.id} token={token(role)} locale="tr" onBack={noop} onClose={onClose} onDirty={onDirty} />
    </KeepAliveViews>
  </ActionBarSlotProvider></CommandProvider>);
}
afterEach(()=>{
  cleanup(); data.requests.length=0; data.failSave=false; data.lastName=""; data.project.status="Active"; data.taskStatus="Open";
  localStorage.clear(); sessionStorage.clear(); setPageParams(key,{}); window.history.replaceState({},"","/");
});

describe("dedicated project editor", () => {
  it("uses the real shared save command, validates dates, keeps draft on conflict and sends one accepted PUT", async () => {
    const changed=vi.fn(), close=vi.fn();
    editor("TenantAdmin",changed,close);
    const name=await screen.findByRole("textbox",{name:/^Proje adı/});
    const header=screen.getByRole("heading",{name:data.project.name}).closest("header")!;
    const save=await within(header).findByRole("button",{name:/^Kaydet/});
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("tab",{name:"Bağlı belgeler"})).toBeTruthy();
    fireEvent.change(name,{target:{value:"Revize sentetik kayıt"}});
    await waitFor(()=>expect(changed).toHaveBeenLastCalledWith(key,true));
    const start=screen.getByLabelText("Başlangıç tarihi");
    fireEvent.change(start,{target:{value:"2026-10-31"}});
    fireEvent.click(save);
    await screen.findByText("Bitiş tarihi başlangıçtan önce olamaz.");
    expect(data.requests.filter(r=>r.method==="PUT")).toHaveLength(0);
    fireEvent.change(start,{target:{value:"2026-10-01"}});
    data.failSave=true;
    fireEvent.click(save);
    await screen.findByText("Sentetik çakışma");
    expect((name as HTMLInputElement).value).toBe("Revize sentetik kayıt");
    data.failSave=false;
    fireEvent.click(save);
    await screen.findByText("Proje kaydedildi.");
    expect(data.requests.filter(r=>r.method==="PUT")).toHaveLength(2);
    expect(data.requests.filter(r=>r.method==="PUT").at(-1)?.body).toMatchObject({name:"Revize sentetik kayıt",budgetAmount:1250,customerAccountId:null});
    await waitFor(()=>expect(changed).toHaveBeenLastCalledWith(key,false));
    fireEvent.click(screen.getByRole("button",{name:"Vazgeç"}));
    expect(close).toHaveBeenCalledTimes(1);
  });
  it("never displays or fetches admin-only documents and allows staff time entry without project editing", async () => {
    editor("TenantUser");
    expect((await screen.findByRole("textbox",{name:/^Proje adı/})).matches(":disabled")).toBe(true);
    expect(screen.queryByRole("tab",{name:"Bağlı belgeler"})).toBeNull();
    expect(screen.queryByRole("button",{name:"Görev ekle"})).toBeNull();
    fireEvent.click(screen.getByRole("tab",{name:"Süre kayıtları"}));
    fireEvent.click(screen.getByRole("button",{name:"Süre kaydet"}));
    expect(screen.getByRole("dialog",{name:"Süre kaydet"})).toBeTruthy();
    expect(data.requests.some(call=>call.url.endsWith("/documents"))).toBe(false);
  });
  it("keeps cancelled projects read-only", async () => {
    data.project.status="Cancelled";
    editor("TenantAdmin");
    expect((await screen.findByRole("textbox",{name:/^Proje adı/})).matches(":disabled")).toBe(true);
    fireEvent.click(screen.getByRole("tab",{name:"Süre kayıtları"}));
    expect(screen.queryByRole("button",{name:"Süre kaydet"})).toBeNull();
    fireEvent.click(screen.getByRole("tab",{name:"Görevler"}));
    expect(screen.queryByRole("button",{name:"Görev ekle"})).toBeNull();
  });
  it("keeps the draft across tabs and edits task status from the shared grid menu", async () => {
    editor();
    const name=await screen.findByRole("textbox",{name:/^Proje adı/});
    fireEvent.change(name,{target:{value:"Güncel taslak"}});
    const info=screen.getByRole("tab",{name:"Proje bilgileri"});
    fireEvent.keyDown(info,{key:"ArrowRight"});
    expect(screen.getByRole("tab",{name:"Görevler"}).getAttribute("aria-selected")).toBe("true");
    const taskPanel=screen.getByRole("tabpanel",{name:"Görevler"});
    expect(taskPanel.querySelector(".advanced-grid")).toBeTruthy();
    fireEvent.click(within(taskPanel).getByRole("button",{name:"Montaj görevinin durumu"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Devam ediyor"}));
    await waitFor(()=>expect(data.requests.filter(r=>r.method==="POST")).toEqual([
      expect.objectContaining({url:`/api/projects/${data.project.id}/tasks/task1/status`,body:{status:"InProgress"}}),
    ]));
    await within(taskPanel).findByText("Devam ediyor");
    fireEvent.click(screen.getByRole("tab",{name:"Kaynak planı"}));
    const planning=screen.getByRole("tabpanel",{name:"Kaynak planı"});
    expect(planning.querySelector(".advanced-grid")).toBeTruthy();
    expect(within(planning).getByText("Atölye Operatörü")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab",{name:"Bağlı belgeler"}));
    const docs=screen.getByRole("tabpanel",{name:"Bağlı belgeler"});
    expect(docs.querySelector(".advanced-grid")).toBeTruthy();
    expect(within(docs).getByText("SIP-001")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Kaydet"}));
    await waitFor(()=>expect(data.requests.filter(r=>r.method==="PUT")).toHaveLength(1));
    expect(data.requests.find(r=>r.method==="PUT")?.body?.name).toBe("Güncel taslak");
    expect(info.getAttribute("aria-selected")).toBe("true");
  });
  it("keeps independent record tabs, protects the dirty one, and closes back to the launching list", () => {
    localStorage.setItem(tokenKey,"local");
    localStorage.setItem(activeTenantKey, JSON.stringify({id:"qa-company"}));
    const {result}=renderHook(()=>useWorkspaceTabs({standaloneStudio:false,embeddedStudioTool:false,tenantId:"qa-company",platformSession:false,locale:"tr",pageResults:[],onSelectModule:noop}));
    const otherId="a0300000-0000-4000-a000-000000000002";
    const other=projectDetailKey(otherId)!;
    expect(projectIdFromPage(other)).toBe(otherId);
    expect(projectIdFromPage("project-detail:..")).toBeNull();
    act(()=>{result.current.setPage("projects");});
    act(()=>openWorkspacePage({page:key,params:{code:"P1",id:data.project.id},from:"projects",replace:false}));
    act(()=>result.current.setDirtyTabs(new Set([key])));
    act(()=>{result.current.setPage("projects");});
    act(()=>openWorkspacePage({page:other,params:{code:"P2",id:otherId},from:"projects",replace:false}));
    expect(result.current.moduleTabs.map(t=>t.label)).toEqual(["Projeler","P1","P2"]);
    expect(subrouteCrumbs({page:other,locale:"tr",recordTitle:"P2",labelOf:()=> "Projeler"})).toEqual([{label:"Projeler",page:"projects"},{label:"P2"}]);
    act(()=>result.current.closeModuleTab(other));
    expect(result.current.page).toBe("projects");
    act(()=>{result.current.setPage(key);});
    act(()=>result.current.closeModuleTab(key));
    expect(result.current.pendingCloseTab).toBe(key);
    act(()=>result.current.confirmCloseModuleTab());
    expect(result.current.page).toBe("projects");
    expect(result.current.moduleTabs.map(t=>t.id)).toEqual(["projects"]);
    setPageParams(other,{});
  });
});
