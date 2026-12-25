import { expect, test } from "@playwright/test";
import { mockApi } from "./fixtureData.js";
const origin = "http://127.0.0.1:5302";
const screens = [
  ["qa-recipe", "Üretim Reçetesi"],
  ["fixed-asset-depreciation-report", "Amortisman raporu"],
  ["qa-company-settings", "Firma Ayarları"],
  ["qa-workspace-settings", "Ayarlar"],
] as const;
for (const [key,title] of screens) for (const width of [390,768,1024,1440]) {
  test(`${key} ${width} heading`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(!url.pathname.startsWith("/api/"))return route.continue();
      if(route.request().method()!=="GET")return route.abort();
      return route.fulfill({json:mockApi(key,url.href)});
    });
    await page.goto("/tests/mobile-lists/fixture.html?screen="+key);
    const heading=page.getByRole("heading",{name:title,level:1,exact:true});
    await expect(heading).toBeVisible();
    const info=await heading.evaluate(el=>({font:getComputedStyle(el).fontFamily,size:getComputedStyle(el).fontSize,width:el.getBoundingClientRect().width,scroll:document.documentElement.scrollWidth}));
    console.log(key,width,info);
    expect(info.size).toBe("20px");
    expect(info.font).toContain("Segoe UI");
    expect(info.scroll).toBe(width);
    if(key==="qa-company-settings") {
      await expect(page.getByRole("heading",{name:"Firma profili",level:2})).toBeVisible();
      expect(await page.getByRole("heading",{level:2,name:"Firma profili"}).evaluate(el=>getComputedStyle(el).fontSize)).toBe("16px");
      await expect(page.getByRole("button",{name:/Yenile/})).toBeVisible();
    }
    if(key==="qa-workspace-settings") {
      const secondary=page.locator(".nx-settings-section-heading h2").first();
      await expect(secondary).toBeVisible();
      expect(await secondary.evaluate(el=>getComputedStyle(el).fontSize)).toBe("16px");
    }
  });
}
test("customer card labels the numeric value",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    if(route.request().method()!=="GET")return route.abort();
    return route.fulfill({json:mockApi("customers",url.href)});
  });
  await page.goto("/tests/mobile-lists/fixture.html?screen=customers");
  const card=page.locator(".list-card").first();
  await expect(card).toBeVisible();
  console.log(await card.innerText());
  await expect(card.locator(".list-card-amount .list-card-label")).toHaveText("Vade");
  await expect(card.locator(".list-card-amount")).toContainText("30");
  await expect(card.locator(".list-card-sub .list-card-label").first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
