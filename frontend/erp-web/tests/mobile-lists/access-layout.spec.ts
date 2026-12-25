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
  return requests;
}
for(const key of ["qa-access","qa-settings-members"])for(const width of [390,768,1024,1440]){
  test(`${key} ${width}`,async({page})=>{
    await page.setViewportSize({width,height:844});
    const requests=await open(page,key);
    await expect(page.getByText("QA Admin",{exact:true}).first()).toBeVisible();
    const add=page.getByRole("button",{name:"Kullanıcı ekle",exact:true}),search=page.getByRole("button",{name:"Kullanıcıyı bul",exact:true});
    const info=await page.evaluate(()=>{
      const r=(e:Element|null)=>e?{x:Math.round(e.getBoundingClientRect().x),y:Math.round(e.getBoundingClientRect().y),h:Math.round(e.getBoundingClientRect().height),w:Math.round(e.getBoundingClientRect().width)}:null;
      return {heading:r(document.querySelector(".access-control-page h1")),parent:r(document.querySelector(".nx-settings-section-heading")),panel:r(document.querySelector(".access-members-panel")),panelHeader:r(document.querySelector(".access-members-panel>.panel-heading")),search:r(document.querySelector(".access-member-search")),input:r(document.querySelector(".access-member-search input")),scroll:document.documentElement.scrollWidth};
    });
    const addRect=(await add.boundingBox())!,searchRect=(await search.boundingBox())!;
    console.log(key,width,JSON.stringify(info),addRect,searchRect);
    expect(info.scroll).toBe(width);
    expect(addRect.y).toBeLessThan(key==="qa-access"?240:320);
    expect(searchRect.y).toBeLessThan(key==="qa-access"?360:420);
    await expect(page.getByRole("heading",{level:1})).toHaveCount(1);
    await expect(page.getByRole("heading",{name:"Firma üyeleri",level:2})).toBeVisible();
    await expect(add).toHaveCSS("background-color","rgb(246, 194, 62)");
    await expect(search).toBeDisabled();
    await page.getByRole("textbox",{name:"Mevcut platform kullanıcısını e-posta ile bul"}).fill("qa-candidate@example.invalid");
    await expect(search).toBeEnabled();
    await search.click();
    await expect(page.getByText("QA Candidate",{exact:true})).toBeVisible();
    expect(requests.some(url=>url.includes("/members/candidate?email=qa-candidate%40example.invalid"))).toBeTruthy();
    const memberRefresh=()=>requests.filter(url=>url==="/api/access-control/members").length;
    const before=memberRefresh();
    await page.getByRole("button",{name:"Yenile",exact:true}).click();
    await expect.poll(memberRefresh).toBe(before+1);
    await add.click();
    const panel=page.locator(".access-member-create-panel");
    await expect(panel).toBeVisible();
    await expect(panel.getByText("Yeni kullanıcı oluştur",{exact:true}).first()).toBeVisible();
    await expect(panel.locator("input[type=password]")).toHaveAttribute("minlength","12");
    const cancel=panel.getByRole("button",{name:/Vazgeç|İptal|Kapat/}).first();
    await expect(cancel).toBeVisible();
    await cancel.click();
    await expect(panel).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  });
}

for(const key of ["qa-access-policy","qa-settings-policy"])for(const width of [390,768,1024,1440]){
  test(`${key} ${width}: rules remain scoped to their panel`,async({page})=>{
    await page.setViewportSize({width,height:844});
    await open(page,key);
    await expect(page.getByText("qa.read",{exact:true}).first()).toBeVisible();
    await expect(page.getByRole("button",{name:"Politika oluştur",exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Yenile",exact:true})).toBeVisible();
    const search=page.getByPlaceholder("İzin, rol veya koşul ara");
    await search.fill("not-a-policy");
    await expect(page.getByText("Eşleşen izin politikası yok.")).toBeVisible();
    await search.fill("");
    await expect(page.getByText("qa.read",{exact:true}).first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  });
}
