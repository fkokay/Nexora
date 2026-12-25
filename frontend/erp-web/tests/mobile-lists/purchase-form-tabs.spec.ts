import { expect, test } from "@playwright/test";
import { purchaseForms } from "../../src/request-create/purchaseFormNavigation";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const root=resolve(process.cwd(),"../..");
const catalogNames:Record<string,string>={"sales-requests":"purchasingRequests","sales-purchase-quotes":"purchasingQuotes","sales-purchase-delivery-notes":"purchasingDeliveryNotes","sales-purchase-receipts":"purchasingReceipts","sales-purchase-returns":"purchasingReturns","sales-purchasing":"purchasingOrders","sales-purchase-invoices":"purchasingInvoices"};
const id="44444444-0000-0000-0000-000000000001",quoteId="55555555-0000-0000-0000-000000000001";
const record={id,code:"QA-SOURCE",status:"Approved",supplierId:id,supplierName:"QA supplier",requestDate:"2026-12-25",neededByDate:"2026-12-28",currencyCode:"TRY",outstandingAmount:500,lines:[{lineNumber:1,requestLineNumber:1,orderLineNumber:1,quantity:2,remainingQuantity:2,unitCode:"EA",stockCode:"QA-1",stockName:"QA item",unitPrice:10,discountPercent:0,vatPercent:20}]};
for(const form of purchaseForms)for(const width of [390,1440])test(`${form.page} ${width} opens an inline form`,async({page})=>{
 await page.setViewportSize({width,height:900});
 const standard=JSON.parse(readFileSync(`${root}/src/Hosts/AIERP.Api/SystemPages/Standards/${form.screen}.json`,"utf8"));
 const catalog=JSON.parse(readFileSync(`${root}/frontend/erp-web/src/system-pages/${catalogNames[form.screen]}Operations.fixture.json`,"utf8"));
 for(const operation of [form.seed?.operation,form.quoteSeed?"satinalma.teklif.getir":undefined]) if(operation && !catalog.operations.some((item:{name:string})=>item.name===operation)) catalog.operations.push({name:operation,allowed:true});
 let writes=0;
 await page.route("**/api/**",async route=>{
  const path=new URL(route.request().url()).pathname;
  if(route.request().method()!=="GET"){writes++;return route.abort();}
  if(path===`/api/system-pages/${form.screen}/published`)return route.fulfill({json:{id:"qa",code:"@"+form.screen,name:standard.title,description:null,revision:1,forms:[],rights:{view:true,insert:true,update:true,delete:true},screenKey:form.screen,source:"standard",standardVersion:standard.version,definitionJson:JSON.stringify(standard.definition)}});
  if(path==="/api/custom-pages/erp-operations")return route.fulfill({json:catalog});
  if(path.endsWith("/"+id))return route.fulfill({json:record});
  if(path.endsWith("/"+quoteId))return route.fulfill({json:{...record,id:quoteId,purchaseRequestId:id}});
  if(path.endsWith("/supplier-quotes"))return route.fulfill({json:[{...record,id:quoteId,purchaseRequestId:id}]});
  return route.fulfill({json:[]});
 });
 await page.goto(`/tests/mobile-lists/fixture.html?screen=${form.page}`);
 await expect(page.getByRole("heading",{name:form.title,exact:true})).toBeVisible();
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await expect(page.getByRole("button",{name:"Vazgeç",exact:true})).toBeVisible();
 await expect(page.locator(".purchase-request-record-tab button.primary")).toHaveCSS("background-color","rgb(10, 25, 47)");
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
 expect(writes).toBe(0);
});
