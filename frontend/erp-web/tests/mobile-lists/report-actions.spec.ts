import { test,expect,type Page } from "@playwright/test";
import { mockApi } from "./fixtureData.js";
const origin="http://127.0.0.1:5302";
async function open(page:Page,key:string){
  const requests:string[]=[];
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    if(route.request().method()!=="GET")return route.abort();
    requests.push(url.pathname+url.search);
    return route.fulfill({json:mockApi(key,url.href)});
  });
  await page.goto("/tests/mobile-lists/fixture.html?screen="+key);
  await expect(page.getByRole("heading",{level:1}).first()).toBeVisible();
  return requests;
}
const reports=[
  ["qa-customer-balance","Tarih itibarıyla","asOfDate","/api/customers/reports/balances","QA-1001"],
  ["qa-customer-aging","Tarih itibarıyla","asOfDate","/api/customers/reports/aging","QA-1001"],
  ["qa-stock-movement","Başlangıç tarihi","fromDate","/api/stock/reports/movements","QA-STOCK"],
  ["qa-stock-location","Tarih itibarıyla","asOfDate","/api/warehouses/reports/locations","QA-STOCK"]
] as const;
for(const [key,dateLabel,param,endpoint,row] of reports)for(const width of [390,768,1024,1440]){
  test(`${key} ${width}: report controls stay above filters`,async({page})=>{
    await page.setViewportSize({width,height:844});
    const requests=await open(page,key);
    await expect(page.locator(".advanced-grid-scroll").getByText(row,{exact:false}).first()).toBeVisible();
    const toggle=page.getByRole("button",{name:"Filtre paneli",exact:true});
    const panel=page.locator(".list-workspace-filters");
    const toolbar=page.locator(".list-workspace-commands");
    await expect(toggle).toHaveAttribute("aria-expanded",width>=880?"true":"false");
    if(width<880)await expect(panel).toBeHidden();
    const before=(await toolbar.boundingBox())!;
    expect(before.y).toBeLessThan(220);
    if(width<880)await toggle.click();
    await expect(panel).toBeVisible();
    const after=(await toolbar.boundingBox())!, filter=(await panel.boundingBox())!;
    expect(Math.abs(before.y-after.y)).toBeLessThanOrEqual(5);
    if(width<880){
      expect(filter.y).toBeGreaterThanOrEqual(after.y+after.height-2);
      expect(filter.height).toBeLessThanOrEqual(221);
    }else{
      expect(Math.abs(filter.y-after.y)).toBeLessThanOrEqual(2);
      expect(filter.x+filter.width).toBeLessThanOrEqual(after.x+2);
    }
    const date=panel.getByRole("textbox",{name:dateLabel,exact:true});
    await expect(date).not.toHaveValue("");
    await date.fill("15.12.2026");
    await date.blur();
    await expect.poll(()=>requests.some(url=>url.startsWith(endpoint)&&new URL(url,origin).searchParams.get(param)==="2026-12-15")).toBe(true);
    await toggle.click();
    await expect(panel).toBeHidden();
    await toggle.click();
    await expect(date).toHaveValue("15.12.2026");
    await date.fill("");
    await date.blur();
    await expect(page.getByRole("alert").filter({hasText:/tarih alan/})).toBeVisible();
    expect(requests.filter(url=>url.startsWith(endpoint)).every(url=>new URL(url,origin).searchParams.get(param))).toBeTruthy();
    await date.fill("15.12.2026");
    await date.blur();
    await expect(page.getByRole("alert").filter({hasText:/tarih alan/})).toHaveCount(0);
    await toggle.click();
    await expect(panel).toBeHidden();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    console.log(key,width,{toolbar:before.y,opened:after.y,filter:filter.height});
  });
}
for(const width of [390,768,1024,1440]){
  test(`standard HR ${width}: required dates, early run, explicit request`,async({page})=>{
    await page.setViewportSize({width,height:844});
    const requests=await open(page,"hr-period-summary");
    const run=page.getByRole("button",{name:"Çalıştır",exact:true});
    await expect(run).toBeVisible();
    const filter=page.locator(".list-workspace-filters"), toolbar=page.locator(".list-workspace-commands");
    await expect(filter).toBeVisible();
    const t=(await toolbar.boundingBox())!, f=(await filter.boundingBox())!;
    expect(t.y).toBeLessThan(240);
    if(width<880)expect(f.y).toBeGreaterThanOrEqual(t.y+t.height-2);
    else expect(Math.abs(f.y-t.y)).toBeLessThanOrEqual(2);
    const start=filter.locator("#page-input-baslangic"),end=filter.locator("#page-input-bitis");
    await expect(start).not.toHaveValue("");await expect(end).not.toHaveValue("");
    const runs=()=>requests.filter(x=>x.startsWith("/api/hr/period-summary?"));
    expect(runs()).toHaveLength(0);
    await start.fill("");await start.blur();
    if(await run.isEnabled())await run.click();
    expect(runs()).toHaveLength(0);
    await start.fill("01.12.2026");await start.blur();
    await end.fill("15.12.2026");await end.blur();
    expect(runs()).toHaveLength(0);
    await run.click();
    await expect.poll(()=>runs().length).toBe(1);
    expect(new URL(runs()[0],origin).searchParams.get("from")).toBe("2026-12-01");
    expect(new URL(runs()[0],origin).searchParams.get("to")).toBe("2026-12-15");
    await expect(page.getByText("Dönem sonu personel",{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    console.log("standard HR",width,{toolbar:t.y,filter:f.y});
  });
  test(`legacy HR ${width}: compact period and explicit run`,async({page})=>{
    await page.setViewportSize({width,height:844});
    const requests=await open(page,"qa-hr-report");
    const run=page.getByRole("button",{name:/Raporu çalıştır/});
    await expect(run).toBeVisible();
    const before=(await run.boundingBox())!;
    if(width<1100)expect(before.y).toBeLessThan(410);
    const from=page.locator("#hr-report-params input").first(),to=page.locator("#hr-report-params input").last();
    await expect(from).toBeVisible();await expect(to).toBeVisible();
    if(width<1100)expect(Math.abs((await from.boundingBox())!.y-(await to.boundingBox())!.y)).toBeLessThan(5);
    await from.fill("");await run.click();
    const runs=()=>requests.filter(x=>x.startsWith("/api/hr/period-summary?"));
    expect(runs()).toHaveLength(0);
    await from.fill("2026-12-01");await to.fill("2026-12-15");
    await run.click();
    await expect.poll(()=>runs().length).toBe(1);
    await expect(page.getByRole("heading",{name:"Personel ve puantaj"})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    console.log("legacy HR",width,{run:before.y});
  });
  test(`cost variance ${width}: report toolbar before required parameters`,async({page})=>{
    await page.setViewportSize({width,height:844});
    await open(page,"manufacturing-cost-variance");
    const toolbar=page.locator(".list-workspace-commands"), filter=page.locator(".list-workspace-filters");
    await expect(toolbar).toBeVisible();
    await expect(filter).toBeVisible();
    const t=(await toolbar.boundingBox())!,f=(await filter.boundingBox())!;
    expect(t.y).toBeLessThan(240);
    if(width<880)expect(f.y).toBeGreaterThanOrEqual(t.y+t.height-2);
    else expect(Math.abs(f.y-t.y)).toBeLessThanOrEqual(2);
    await expect(page.getByText("QA-URE",{exact:true}).first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    console.log("cost variance",width,{toolbar:t.y,filter:f.y});
  });
}

test("resize preserves report date and filter visibility",async({page})=>{
  await page.setViewportSize({width:1440,height:844});
  await open(page,"qa-customer-balance");
  const toolbar=page.locator(".list-workspace-commands"), panel=page.locator(".list-workspace-filters"), toggle=page.getByRole("button",{name:"Filtre paneli",exact:true});
  const date=panel.getByRole("textbox",{name:"Tarih itibarıyla",exact:true});
  await expect(panel).toBeVisible();
  await date.fill("15.12.2026");await date.blur();
  await page.setViewportSize({width:390,height:844});
  await expect(panel).toBeVisible();
  await expect(date).toHaveValue("15.12.2026");
  await expect.poll(async()=>{const t=(await toolbar.boundingBox())!,f=(await panel.boundingBox())!;return f.y>=t.y+t.height-2}).toBe(true);
  await toggle.click();await expect(panel).toBeHidden();
  await page.setViewportSize({width:1440,height:844});
  await expect(panel).toBeHidden();
  await toggle.click();await expect(date).toHaveValue("15.12.2026");
});
