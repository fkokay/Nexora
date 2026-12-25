import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const root=resolve(process.cwd(),"../..");
const standard=JSON.parse(readFileSync(`${root}/src/Hosts/AIERP.Api/SystemPages/Standards/crm-opportunities.json`,"utf8"));
const catalog=JSON.parse(readFileSync(`${root}/frontend/erp-web/src/system-pages/crmOpportunitiesOperations.fixture.json`,"utf8"));
catalog.operations.push({name:"crm.firsat.getir",allowed:true},{name:"crm.firsat.guncelle",allowed:true});
const row={id:"44444444-0000-0000-0000-000000000001",code:"QA-CRM",name:"Test fırsatı",customerId:"55555555-0000-0000-0000-000000000001",customerName:"QA müşteri",stage:"Prospecting",estimatedValue:125000,currencyCode:"TRY",probabilityPercent:25,expectedCloseDate:"2026-12-28"};
for(const width of [390,1440])test(`CRM complete row menu ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});
 let writes=0;
 await page.route("**/api/**",async route=>{
  const path=new URL(route.request().url()).pathname;
  if(route.request().method()!=="GET"){writes++;return route.abort();}
  if(path==="/api/system-pages/crm-opportunities/published")return route.fulfill({json:{id:"qa",code:"@crm-opportunities",name:standard.title,revision:1,forms:[],rights:{view:true,insert:true,update:true,delete:true},screenKey:"crm-opportunities",source:"standard",standardVersion:standard.version,definitionJson:JSON.stringify(standard.definition)}});
  if(path==="/api/custom-pages/erp-operations")return route.fulfill({json:catalog});
  if(path==="/api/crm/opportunities")return route.fulfill({json:{items:[row],page:1,pageSize:50,totalCount:1}});
  return route.fulfill({json:{}});
 });
 await page.goto("/tests/mobile-lists/fixture.html?screen=crm-opportunities");
 await page.getByRole(width<600?"option":"row").filter({hasText:"QA-CRM"}).getByRole("button",{name:"Satır işlemleri"}).click();
 const menu=page.getByRole("menu");
 for(const name of ["Görüntüle","Düzenle","Nitelikliye taşı","Teklife taşı","Müzakereye taşı","Kazanıldı","Kaybedildi","Sil"])await expect(menu.getByRole("menuitem",{name,exact:true})).toBeVisible();
 await expect(menu.getByRole("menuitem",{name:"Nitelikliye taşı"})).toBeEnabled();
 await expect(menu.getByRole("menuitem",{name:"Teklife taşı"})).toBeDisabled();
 await expect(menu.getByRole("menuitem",{name:"Kazanıldı"})).toBeDisabled();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
 await page.screenshot({path: test.info().outputPath(`crm-menu-${width}.png`)});
 await menu.getByRole("menuitem",{name:"Sil",exact:true}).click();
 await expect(page.getByRole("alertdialog")).toContainText("QA-CRM");
 expect(writes).toBe(0);
});
