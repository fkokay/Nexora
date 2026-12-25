import { expect, test } from "@playwright/test";
import { mockApi } from "./fixtureData.js";
const origin = "http://127.0.0.1:5302";

test("customer commands stay in their result pane at intermediate desktop widths", async ({page}) => {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if(url.origin !== origin) return route.abort();
    if(!url.pathname.startsWith("/api/")) return route.continue();
    if(route.request().method() !== "GET") return route.abort();
    return route.fulfill({json: mockApi("customers", url.href)});
  });
  await page.setViewportSize({width:1280,height:720});
  await page.goto("/tests/mobile-lists/fixture.html?screen=customers");
  await expect(page.locator(".list-workspace")).toBeVisible();
  const toolbar=page.locator(".list-workspace-commands");
  const remove=toolbar.locator('[data-command="delete"]');
  await expect(remove).toBeVisible();
  for (const width of [1280, 1024, 1440, 1920, 768, 390, 320]) {
    await page.setViewportSize({width,height:720});
    await page.waitForTimeout(300);
    const metrics = await page.evaluate(() => {
      const selectors=[".list-workspace",".list-workspace-results",".list-workspace-commands",".page-shell-bar",".page-shell-bar-left",".page-shell-bar-right",'[data-command="delete"]'];
      return {width:innerWidth, documentWidth:document.documentElement.scrollWidth,
        nodes: selectors.map(selector => {const e=document.querySelector(selector); if(!e)return {selector}; const r=e.getBoundingClientRect(),s=getComputedStyle(e);
          return {selector,x:r.x,right:r.right,width:r.width,scroll:e.scrollWidth,client:e.clientWidth,flex:s.flex,minWidth:s.minWidth,overflow:s.overflowX,compact:e.getAttribute("data-compact")};})};
    });
    console.log("GEOMETRY",JSON.stringify(metrics));
    if(width===1280) {
      await expect(remove).toBeVisible();
      const left=toolbar.locator(".page-shell-bar-left");
      expect(await left.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(2);
    }
    const maxRight = (await toolbar.boundingBox())!.x + (await toolbar.boundingBox())!.width;
    if (await remove.isVisible()) {
      const box = (await remove.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(maxRight+2);
    } else {
      const more=toolbar.getByRole("button",{name:"Diğer işlemler"});
      await more.click();
      await expect(toolbar.getByRole("menuitem",{name:/Sil/})).toBeVisible();
      await more.click();
    }
    expect(metrics.documentWidth).toBeLessThanOrEqual(width+2);
  }
});

test("small-screen sign-in keeps the primary action reachable and permits zoom", async ({page}) => {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if(url.origin !== origin) return route.abort();
    if(!url.pathname.startsWith("/api/")) return route.continue();
    return route.fulfill({json:{}});
  });
  for(const width of [320,390,681,720,760,768,1280,1920]){
    await page.setViewportSize({width,height:width===320?640:844});
    await page.goto("/");
    await expect(page.locator('input[type="email"]')).toBeVisible();
    const viewport=await page.locator('meta[name="viewport"]').getAttribute("content");
    const submit=page.locator('.auth-login-form button.full');
    await expect(submit).toBeVisible();
    const metrics=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth, height:innerHeight, submitBottom:document.querySelector('.auth-login-form button.full')!.getBoundingClientRect().bottom, visibleBrand:[...document.querySelectorAll(".auth-wordmark")].filter(e=>e.checkVisibility({checkVisibilityCSS:true})).length}));
    console.log("LOGIN",JSON.stringify(metrics));
    expect(viewport).not.toMatch(/user-scalable=no|maximum-scale=1(?:\.0)?(?:[,\s]|$)/);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(width+2);
    if(width<=760){expect(metrics.visibleBrand).toBe(1);expect(metrics.submitBottom).toBeLessThanOrEqual(metrics.height);}
  }
});

test("journal voucher keeps its document within the 320px viewport", async ({page}) => {
  const key = "finance-journal-voucher-document";
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if(url.origin !== origin) return route.abort();
    if(!url.pathname.startsWith("/api/")) return route.continue();
    if(route.request().method() !== "GET") return route.abort();
    const path=url.pathname;
    if(path === "/api/document-models/muhasebe.fis"){
      const fields=[["code","Fiş no","text"],["entryDate","Fiş tarihi","date"],["accountingBasis","Muhasebe standardı","select"],["description","Açıklama","text"],["projectId","Proje","select"]].map(([code,label,type])=>({code,label,type,required:!["code","projectId"].includes(code),optionsOperation:null,readOnly:code==="code"}));
      const lineColumns=[["accountId","Hesap","lookup"],["debit","Borç","money"],["credit","Alacak","money"],["description","Satır açıklaması","text"]].map(([code,label,type])=>({code,label,type,required:code==="accountId",calculated:false,optionsOperation:null,visibleFrom:null}));
      return route.fulfill({json:{code:"muhasebe.fis",label:"Yevmiye fişi",fields,lineColumns,states:[{code:"Posted",label:"Kaydedildi",terminal:false}],transitions:[],fills:{}}});
    }
    if(path==="/api/custom-pages/erp-operations") return route.fulfill({json:[]});
    if(path==="/api/finance/general-ledger/accounts"||path==="/api/projects/lookup") return route.fulfill({json:[]});
    return route.fulfill({json:mockApi(key,url.href)});
  });
  await page.setViewportSize({width:320,height:640});
  await page.goto("/tests/mobile-lists/fixture.html?screen="+key);
  await expect(page.getByTestId("fis-denge")).toBeVisible();
  for(const width of [320,390,768,1280,1440,1920]){
    await page.setViewportSize({width,height:640});
    await page.waitForTimeout(300);
    const metrics=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll("body *")].filter(e=>e.checkVisibility({checkVisibilityCSS:true})&&e.getBoundingClientRect().right>innerWidth+2).map(e=>({tag:e.tagName,cls:String(e.className),right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width,scroll:e.scrollWidth,client:e.clientWidth,position:getComputedStyle(e).position,offsetParent:(e as HTMLElement).offsetParent?.className,role:e.getAttribute("role"),insideScroll:!!e.closest(".tenant-page-table-scroll")})).slice(0,20)}));
    console.log("JOURNAL",JSON.stringify(metrics));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(width+2);
    await expect(page.getByTestId("fis-denge")).toHaveText("Dengede değil");
  }
});