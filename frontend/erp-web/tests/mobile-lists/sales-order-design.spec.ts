import { expect, test } from "@playwright/test";
import { model, ORDER, CUSTOMER, savedOrder } from "./salesOrderDesignData";
import { mockApi } from "./fixtureData.js";

const operations = ["satis.siparis.getir", "satinalma.talep.olustur", "satinalma.siparis.olustur", "uretim.recete.tumunuListele", "uretim.emir.olustur"];
const names = ["Yazd\u0131r", "Sat\u0131nalma talebi a\u00e7", "Sat\u0131nalma sipari\u015fi a\u00e7", "\u00dcretim emri haz\u0131rla"];

test("saved sales order has right aligned primary actions, boxed customer and related links", async ({page}) => {
  await page.route("**/*", route => {
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1:5302") return route.abort();
    if(!url.pathname.startsWith("/api/")) return route.continue();
    if(route.request().method()!=="GET") return route.abort();
    if(url.pathname==="/api/document-models/satis.siparis") return route.fulfill({json:model});
    if(url.pathname===`/api/sales/orders/${ORDER}/document`) return route.fulfill({json:savedOrder});
    if(url.pathname==="/api/custom-pages/erp-operations") return route.fulfill({json:{operations:operations.map(name=>({name,allowed:true}))}});
    if(url.pathname==="/api/sales/orders/custom-fields") return route.fulfill({json:[{code:"notes",label:"Sipari\u015f notu",dataType:"Text",maxLength:1000,isRequired:false,isActive:true}]});
    if(url.pathname===`/api/customers/${CUSTOMER}`) return route.fulfill({json:{id:CUSTOMER,code:"QA-CUSTOMER-1",name:"Akdeniz G\u0131da"}});
    if(url.pathname==="/api/sales/deliveries/") return route.fulfill({json:{items:[],totalCount:0}});
    return route.fulfill({json:mockApi("qa-sales-order-design",url.href)});
  });
  await page.setViewportSize({width:1920,height:900});
  await page.goto("/tests/mobile-lists/fixture.html?screen=qa-sales-order-design");
  const actions=page.locator(".nx-page-heading__actions .belge-heading-actions");
  for(const name of names) await expect(actions.getByRole("button",{name,exact:true})).toBeVisible();
  await expect(page.locator(".belge-field-group")).toHaveCount(3);
  await expect(page.getByLabel("M\u00fc\u015fteri Kodu")).toHaveValue("QA-CUSTOMER-1");
  await expect(page.locator(".belge-order-notes textarea")).toHaveValue("QA synthetic order note");
  await page.getByRole("tab",{name:"\u0130\u015flem G\u00fcnl\u00fc\u011f\u00fc"}).click();
  await expect(page.getByRole("tabpanel",{name:"\u0130\u015flem G\u00fcnl\u00fc\u011f\u00fc"})).toBeVisible();
  await page.getByRole("tab",{name:"Sipari\u015f Bilgileri"}).click();
  const customer=page.locator(".belge-field-link");
  await expect(customer).toBeVisible();
  const customerMetrics=await customer.evaluate(el=>({border:getComputedStyle(el).borderTopWidth,height:el.getBoundingClientRect().height}));
  expect(customerMetrics.border).toBe("1px");
  expect(customerMetrics.height).toBeGreaterThanOrEqual(36);
  await customer.click();
  await expect(page.locator("body")).toHaveAttribute("data-opened-document","customer-create:"+CUSTOMER);
  const status=page.locator(".belge-chain [aria-current=step]");
  await expect(status).toHaveText("Onayl\u0131");
  for(const width of [1920,1440,1280,768,390,320]){
    await page.setViewportSize({width,height:840});
    await expect(actions).toBeVisible();
    const geometry=await actions.evaluate(el=>({container:el.getBoundingClientRect().right, buttons:[...el.querySelectorAll("button")].map(b=>({right:b.getBoundingClientRect().right,left:b.getBoundingClientRect().left,background:getComputedStyle(b).backgroundColor})),page:document.documentElement.scrollWidth}));
    expect(geometry.page).toBeLessThanOrEqual(width+2);
    expect(geometry.buttons).toHaveLength(4);
    expect(Math.max(...geometry.buttons.map(b=>b.right))).toBeGreaterThanOrEqual(geometry.container-2);
    for(const button of geometry.buttons){expect(button.left).toBeGreaterThanOrEqual(0);expect(button.right).toBeLessThanOrEqual(width+2);}
    if(width===1920) expect(new Set(geometry.buttons.map(b=>b.background)).size).toBe(1);
  }
  await page.setViewportSize({width:1440,height:900});
  const lines=page.locator('[data-grid="belge-satirlar"]');
  const add=lines.locator(".nx-document-lines-add");
  await expect(add).toBeDisabled();
  const lineGeometry=await lines.evaluate(el=>{
    const header=el.querySelector(".nx-document-lines-header")!, footer=el.querySelector(".list-workspace-pager, .advanced-grid-footer")!;
    return {padding:getComputedStyle(header).paddingInlineStart, trailing:el.getBoundingClientRect().bottom-footer.getBoundingClientRect().bottom};
  });
  console.log("LINES",JSON.stringify(lineGeometry));
  expect(lineGeometry.padding).toBe("12px");
  expect(lineGeometry.trailing).toBeLessThanOrEqual(2);
  await page.screenshot({path:test.info().outputPath("order-desktop.png"),fullPage:true});
  await page.getByRole("tab",{name:"\u0130lgili Belgeler"}).click();
  const related=page.locator(".belge-related-documents");
  await expect(related.getByRole("table")).toBeVisible();
  const link=related.getByRole("button",{name:"QA-QUOTE-2"});
  await expect(link).toBeVisible();
  expect(await link.evaluate(el=>getComputedStyle(el).borderTopWidth)).toBe("0px");
  await expect(related.locator(".dd-section-count")).toHaveText("1");
  expect(await related.locator("h2").evaluate(el=>getComputedStyle(el).columnGap)).toBe("8px");
  await link.click();
  await expect(page.locator("body")).toHaveAttribute("data-opened-document","sales-quote-document:dddddddd-dddd-dddd-dddd-dddddddddddd");
  await page.screenshot({path:test.info().outputPath("related-desktop.png"),fullPage:true});
  await page.setViewportSize({width:320,height:640});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(322);
  await page.screenshot({path:test.info().outputPath("related-mobile.png"),fullPage:true});
});
