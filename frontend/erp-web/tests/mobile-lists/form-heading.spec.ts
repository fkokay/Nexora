import { expect,test } from "@playwright/test";
const origin="http://127.0.0.1:5302";
const screens=[["qa-create-form","Yeni satış talebi"],["qa-record-form","Yeni stok kartı"],["qa-budget-draft","Yeni bütçe taslağı"],["qa-cash-draft","Doğrudan Nakit Bütçesi"]] as const;
for(const [key,title] of screens)for(const width of [390,768,1024,1440]){
 test(`${key} ${width}: page heading and action hierarchy`,async({page})=>{
   await page.setViewportSize({width,height:844});
   await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin||url.pathname.startsWith("/api/"))return route.abort();
      return route.continue();
   });
   await page.goto("/tests/mobile-lists/fixture.html?screen="+key);
   const heading=page.getByRole("heading",{name:title,level:1,exact:true});
   await expect(heading).toBeVisible();
   expect(await heading.evaluate(e=>getComputedStyle(e).fontSize)).toBe("20px");
   expect(await heading.evaluate(e=>getComputedStyle(e).fontFamily)).toContain("Segoe UI");
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
   if(key==="qa-create-form"){
     const save=page.locator(".nx-create-actions").getByRole("button",{name:"Kaydet",exact:true});
     await expect(save).toHaveCSS("background-color","rgb(246, 194, 62)");
     await save.hover();
     await expect(save).toHaveCSS("background-color","rgb(231, 177, 50)");
   }
   if(key==="qa-record-form"){
     const save=page.locator(".record-form").getByRole("button",{name:"Kaydet",exact:true}).first();
     await expect(save).toHaveCSS("background-color","rgb(246, 194, 62)");
   }
 });
}
