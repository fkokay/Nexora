import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const root=resolve(process.cwd(),"../..");
test("active definitions accordion remains readable in light and dark",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.route("**/api/**", route=>route.fulfill({json:[]}));
 await page.goto("/tests/mobile-lists/fixture.html?screen=qa-definition-menu");
 const summary=page.locator(".workspace-subnav-inline summary").filter({hasText:"Üretim"});
 await expect(summary).toBeVisible();
 for(const theme of ["light","dark"]){
  await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
  const contrast=await summary.evaluate(el=>{
   const colors=[getComputedStyle(el).color,getComputedStyle(el).backgroundColor].map(value=>value.match(/[\d.]+/g)!.slice(0,3).map(Number));
   const luminance=(rgb:number[])=>rgb.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
   const [a,b]=colors.map(luminance);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
 }
});
test("invoice number and linked delivery and order share color without underline",async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 const standard=JSON.parse(readFileSync(`${root}/src/Hosts/AIERP.Api/SystemPages/Standards/sales-invoices.json`,"utf8"));
 const catalog=JSON.parse(readFileSync(`${root}/frontend/erp-web/src/system-pages/salesInvoicesOperations.fixture.json`,"utf8"));
 const id="44444444-0000-0000-0000-000000000001",deliveryDocumentId="55555555-0000-0000-0000-000000000002",orderDocumentId="66666666-0000-0000-0000-000000000003";
 const record={id,code:"QA-FAT",deliveryCode:"QA-IRS",deliveryDocumentId,orderCode:"QA-SIP",orderDocumentId,customerName:"QA Cari",invoiceDate:"2026-12-25",currencyCode:"TRY",status:"Posted",grandTotal:1200};
 await page.route("**/api/**",route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==="/api/system-pages/sales-invoices/published")return route.fulfill({json:{id:"qa",code:"@sales-invoices",name:standard.title,revision:1,forms:[],rights:{view:true,insert:true,update:true,delete:true},screenKey:"sales-invoices",source:"standard",standardVersion:standard.version,definitionJson:JSON.stringify(standard.definition)}});
  if(path==="/api/custom-pages/erp-operations")return route.fulfill({json:catalog});
  if(path==="/api/sales/invoices")return route.fulfill({json:{items:[record],page:1,pageSize:50,totalCount:1}});
  return route.fulfill({json:[]});
 });
 await page.goto("/tests/mobile-lists/fixture.html?screen=sales-invoices");
 const appearance=page.locator("summary[aria-label=\"Görünüm ayarları\"]");
 await appearance.click();
 const orderToggle=page.getByRole("checkbox",{name:"Sipariş",exact:true});
 if(!await orderToggle.isChecked())await orderToggle.check();
 await appearance.click();
 const links=page.locator(".tenant-page-data-grid :is(.tenant-page-code-open,.tenant-page-cell-row-action)");
 await expect(links).toHaveCount(3);
 const styles=await links.evaluateAll(nodes=>nodes.map(el=>{const s=getComputedStyle(el);return {color:s.color,decoration:s.textDecorationLine}}));
 expect(new Set(styles.map(s=>s.color)).size).toBe(1);
 expect(styles.map(s=>s.decoration)).toEqual(["none","none","none"]);
 await links.nth(1).hover();
 await expect(links.nth(1)).toHaveCSS("text-decoration-line","none");
});
