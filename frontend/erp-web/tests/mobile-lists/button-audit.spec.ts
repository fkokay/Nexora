import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockApi } from "./fixtureData.js";
const origin = "http://127.0.0.1:5302";
const PRIMARY="rgb(10, 25, 47)", INK="rgb(255, 255, 255)", HOVER="rgb(32, 54, 80)";
async function open(page:Page,key:string){
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    if(route.request().method()!=="GET")return route.abort();
    return route.fulfill({json:mockApi(key,url.href)});
  });
  await page.goto("/tests/mobile-lists/fixture.html?screen="+key);
  await page.getByRole("heading",{level:1}).first().waitFor();
}
async function measure(button:Locator) {
  return button.evaluate(e=>{
    const s=getComputedStyle(e),r=e.getBoundingClientRect();
    return {bg:s.backgroundColor,color:s.color,border:s.borderTopColor,shadow:s.boxShadow,outline:s.outlineStyle,outlineColor:s.outlineColor,outlineWidth:s.outlineWidth,visible:r.width>0&&r.height>0,disabled:e.hasAttribute("disabled")||e.getAttribute("aria-disabled")==="true"};
  });
}
async function look(button:Locator,bg:string,color:string){
  await expect(button).toBeVisible();
  await expect.poll(async()=>{const s=await measure(button); return [s.bg,s.color,s.shadow]}).toEqual([bg,color,"none"]);
}
const flows=[
  ["customers","Yeni"],["sales-quotes","Yeni"],["native-bank","Yeni"],["qa-budget","Yeni"],
  ["qa-recipe","Kaydet"],["address-definitions","Yeni ilçe"],["qa-company-settings","Profili kaydet"]
] as const;
for(const [key,name] of flows)for(const width of [390,768,1024,1440]){
  test(`${key} ${width}: primary, hover and focus in light and dark`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await open(page,key);
    const button=page.getByRole("button",{name,exact:true}).first();
    if(key==="qa-company-settings"){
      await expect(button).toBeDisabled();
      await page.getByRole("textbox",{name:/^Ticari unvan/}).fill("QA Firma Taslak");
      await expect(button).toBeEnabled();
    }
    for (const theme of ["light","dark"]){
      await page.evaluate(theme=>{document.documentElement.dataset.theme=theme},theme);
      await page.mouse.move(0,0);
      await look(button,PRIMARY,INK);
      const secondary=key==="qa-recipe"?page.getByRole("button",{name:"Pasife al",exact:true}):key==="address-definitions"?page.getByRole("button",{name:"Excel",exact:true}).first():key==="qa-company-settings"?page.getByRole("button",{name:"Lisans ve kota",exact:true}):page.getByRole("button",{name:"Excel",exact:true}).first();
      if(await secondary.isVisible()){
        const s=await measure(secondary);
        expect(s.bg).not.toBe(PRIMARY);
        expect(s.shadow).toBe("none");
      }
      await button.hover();
      await look(button,HOVER,INK);
      await page.mouse.move(0,0);
      await page.keyboard.press("Tab");
      await button.focus();
      const geometry=await button.evaluate(e=>{const s=getComputedStyle(e);return {outline:s.outlineStyle,width:s.outlineWidth,shadow:s.boxShadow}});
      console.log(key,width,theme,JSON.stringify(await measure(button)),geometry);
      expect(geometry.outline).toBe("solid");
      expect(geometry.width).toBe("2px");
      expect((await measure(button)).outlineColor).toBe(theme==="dark"?"rgb(255, 227, 147)":"rgb(130, 88, 0)");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    }
  });
}

test("standard customer list keeps delete red and secondary neutral without writing data",async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await open(page,"customers");
  const remove=page.locator(".list-workspace-commands .page-shell-action--danger");
  await expect(remove).toBeDisabled();
  const row=page.locator(".tenant-page-data-grid tbody tr").filter({hasText:"QA-1001-1"}).first();
  await expect(row).toBeVisible();
  await row.getByText("QA Cari",{exact:true}).click();
  await expect(remove).toBeEnabled();
  for(const theme of ["light","dark"]){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await page.mouse.move(0,0);
    const danger=theme==="dark"?"rgb(242, 122, 105)":"rgb(196, 50, 31)";
    await expect.poll(async()=>(await measure(remove)).color).toBe(danger);
    await remove.hover();
    await look(remove,theme==="dark"?"rgb(58, 26, 22)":"rgb(253, 233, 230)",danger);
    const excel=page.getByRole("button",{name:"Excel",exact:true}).first();
    await excel.hover();
    await look(excel,theme==="dark"?"rgb(31, 42, 59)":"rgb(248, 249, 250)",theme==="dark"?"rgb(229, 234, 242)":"rgb(27, 36, 48)");
  }
});
test("depreciation report keeps invalid form disabled and enables primary action only after valid dates",async({page})=>{
  await page.setViewportSize({width:1024,height:900});
  await open(page,"fixed-asset-depreciation-report");
  const run=page.getByRole("button",{name:"Raporu getir",exact:true});
  await expect(run).toBeDisabled();
  await page.locator("#page-input-donem").fill("2026-01");
  await page.locator("#page-input-bitis").fill("2026-02");
  await page.locator("#page-input-bitis").blur();
  await expect(run).toBeEnabled();
  await look(run,PRIMARY,INK);
});
