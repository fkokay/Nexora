import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./fixtureData.js";
const origin="http://127.0.0.1:5302";
const screens=[
  ["customers","QA-1001-1"],
  ["qa-projects","QA-PROJECT-1"],
  ["qa-maturity","QA-INVOICE-1"],
  ["qa-transfer","QA-STOCK-1"],
  ["qa-budget","QA-BUDGET-1"]
] as const;
async function openPriority(page:Page,key:string){
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    if(route.request().method()!=="GET")return route.abort();
    return route.fulfill({json:mockApi(key,url.href)});
  });
  await page.goto("/tests/mobile-lists/fixture.html?screen="+key);
}
for(const [key,identity] of screens)for(const width of [390,768,1024,1440]){
  test(`${key} ${width}: identity stays visible when there is room`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await openPriority(page,key);
    await expect(page.getByText(identity,{exact:true}).first()).toBeVisible();
    const grid=page.locator(".advanced-grid-scroll").filter({hasText:identity}).first();
    if(key==="customers" && !(await grid.count())){
      expect(await page.locator(".list-template-list").first().evaluate(el=>el.getBoundingClientRect().width)).toBeLessThan(480);
      await expect(page.locator(".list-card-title").first()).toBeVisible();
      return;
    }
    await expect(grid).toBeVisible();
    const cell=grid.locator("tbody td").filter({hasText:identity}).first();
    await expect(cell).toBeVisible();
    const info=await cell.evaluate(el=>{
      const scroll=el.closest<HTMLElement>(".advanced-grid-scroll")!;
      const row=el.closest("tr")!;
      const others=[...row.querySelectorAll<HTMLElement>("td")].filter(e=>e!==el);
      const right=others.filter(e=>getComputedStyle(e).position==="sticky"&&getComputedStyle(e).right!=="auto").reduce((sum,e)=>sum+e.getBoundingClientRect().width,0);
      const left=others.filter(e=>getComputedStyle(e).position==="sticky"&&getComputedStyle(e).left!=="auto").reduce((sum,e)=>sum+e.getBoundingClientRect().width,0);
      return {viewport:scroll.clientWidth,identityWidth:el.getBoundingClientRect().width,right,left,position:getComputedStyle(el).position,offset:el.getBoundingClientRect().left-scroll.getBoundingClientRect().left,overflow:scroll.scrollWidth-scroll.clientWidth};
    });
    console.log(key,width,JSON.stringify(info));
    const canPin=info.viewport>=480&&info.viewport-info.identityWidth-info.right-info.left>=240;
    if(canPin) {
      expect(info.position).toBe("sticky");
      if(info.overflow>10) {
        await grid.evaluate(el=>{el.scrollLeft=el.scrollWidth-el.clientWidth});
        const after=await cell.evaluate(el=>el.getBoundingClientRect().left-el.closest(".advanced-grid-scroll")!.getBoundingClientRect().left);
        expect(Math.abs(after-info.offset)).toBeLessThanOrEqual(3);
      }
    } else expect(info.position).not.toBe("sticky");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  });
}

test("customer saved wide table can scroll with its identity visible and explicit unpin persists", async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  const key="nexora.grid.user.v1:"+JSON.stringify([JSON.stringify(["qa","qa"]),"custom-page.@customers.liste"]);
  await page.addInitScript(storageKey=>{
    if(!localStorage.getItem(storageKey))localStorage.setItem(storageKey,JSON.stringify({hiddenSet:true,hidden:[],hiddenDefaultsKey:"customer-ledger-totals-v10",widths:{0:168,1:280}}));
  },key);
  await openPriority(page,"customers");
  const grid=page.locator(".advanced-grid-scroll").filter({hasText:"QA-1001-1"}).first();
  const cell=grid.locator("tbody td").filter({hasText:"QA-1001-1"}).first();
  await expect(cell).toBeVisible();
  await expect.poll(()=>cell.evaluate(el=>getComputedStyle(el).position)).toBe("sticky");
  const scroll=await grid.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
  expect(scroll.scroll).toBeGreaterThan(scroll.width+100);
  const before=await cell.evaluate(el=>el.getBoundingClientRect().left-el.closest(".advanced-grid-scroll")!.getBoundingClientRect().left);
  await grid.evaluate(el=>{el.scrollLeft=el.scrollWidth-el.clientWidth});
  const after=await cell.evaluate(el=>el.getBoundingClientRect().left-el.closest(".advanced-grid-scroll")!.getBoundingClientRect().left);
  expect(Math.abs(before-after)).toBeLessThanOrEqual(3);
  await page.evaluate(storageKey=>{
    const current=JSON.parse(localStorage.getItem(storageKey)!);
    localStorage.setItem(storageKey,JSON.stringify({...current,pinned:{...current.pinned,0:"none"}}));
  },key);
  await page.reload();
  await expect(cell).toBeVisible();
  await expect.poll(()=>cell.evaluate(el=>getComputedStyle(el).position)).not.toBe("sticky");
  const stored=await page.evaluate(storageKey=>JSON.parse(localStorage.getItem(storageKey)!),key);
  expect(stored.widths[0]).toBe(168);
  expect(stored.widths[1]).toBe(280);
  expect(stored.pinned[0]).toBe("none");
});
