// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch } from "./authApi";
import RetailQuickSalePage from "./RetailQuickSalePage";
import { readRetailShortcuts, retailIdentity, retailRegisterKey, retailShortcutStorageKey, writeRetailShortcuts } from "./retailQuickProducts";

vi.mock("./authApi", () => ({ authenticatedFetch: vi.fn() }));
vi.mock("./AdvancedDataGrid", () => ({ default: ({ children }: { children: ReactNode }) => <table>{children}</table> }));
const api=vi.mocked(authenticatedFetch);
const jwt=(sub="operator",tenant_id="tenant")=>`test.${btoa(JSON.stringify({ sub, tenant_id })).replace(/=+$/,"")}.test`;
const register={storeName:"Örnek Mağaza",warehouseId:"depot-a",warehouseName:"Depo A",customerId:"c1",customerName:"Örnek Müşteri",cashAccountId:"cash-a",cashName:"TL kasa",allowManualGrossPrice:false,currency:"TRY"};
const item={id:"stock1",code:"POS-01",name:"Bağlantı seti",barcode:"869000000001",unitCode:"EA",vatPercent:20,grossPrice:250};
const path="/api/sales/quick-sale";
const result=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status});
const key=(token=jwt(),row=register)=>retailShortcutStorageKey(retailIdentity(token),retailRegisterKey(row))!;
let currentRegister:typeof register;
let currentItem:{grossPrice:number|null;availableQuantity?:number}&Omit<typeof item,"grossPrice">;
let storeReads:number;
const lookup=()=>screen.getByRole("textbox",{name:"Barkod veya ürün ara"}) as HTMLInputElement;
const search=(query:string)=>{fireEvent.change(lookup(),{target:{value:query}});fireEvent.submit(lookup().closest("form")!);};
const qty=()=>screen.getByRole("textbox",{name:"POS-01 adet"}) as HTMLInputElement;
const favorite=()=>screen.getByRole("button",{name:"POS-01 sepete ekle"});
const noWrites=()=>expect(api.mock.calls.every(([, ,init])=>!init?.method||init.method==="GET")).toBe(true);

beforeEach(()=>{
  localStorage.clear();api.mockReset();currentRegister=register;currentItem=item;storeReads=0;
  api.mockImplementation(async(url)=>{
    if(url===path+"/register"){storeReads++;return result({register:currentRegister,canConfigure:false});}
    if(url===path+"/intents")return result([]);
    if(url.startsWith(path+"/items?")){
      const q=new URL(url,"http://local.invalid").searchParams.get("q");
      return result(q==="POS-01"||q===item.barcode?[currentItem]:[]);
    }
    throw new Error("Unexpected request: "+url);
  });
});
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});

describe("Hızlı satış kasiyer araması ve hızlı ürünler",()=>{
  it("keeps no-result feedback by the input, clears it on typing/Escape, and restores scanner focus after exact barcode",async()=>{
    render(<RetailQuickSalePage token={jwt()}/>);
    await screen.findByRole("region",{name:"Hızlı ürünler"});
    search("BULUNAMADI");
    const note=await screen.findByRole("status");
    expect(note.textContent).toContain("Eşleşen uygun ürün bulunamadı");
    expect(lookup().getAttribute("aria-describedby")).toBe(note.id);
    fireEvent.change(lookup(),{target:{value:"YENİ"}});
    expect(screen.queryByText(/Eşleşen uygun/)).toBeNull();
    fireEvent.keyDown(lookup(),{key:"Escape"});
    expect(lookup().value).toBe("");
    search(item.barcode);
    await waitFor(()=>expect(qty().value).toBe("1"));
    expect(document.activeElement).toBe(lookup());
    expect(screen.queryByRole("button",{name:"Kart"})).toBeNull();
    expect(screen.queryByRole("button",{name:"Fiş"})).toBeNull();
    noWrites();
  });

  it("does not show an old request result when the input was edited while the search was resolving",async()=>{
    const standard=api.getMockImplementation()!;
    let settle: ((response:Response)=>void)|undefined;
    api.mockImplementation((url,...rest)=>url===path+"/items?q=ESKI"?new Promise(resolve=>{settle=resolve;}):standard(url,...rest));
    render(<RetailQuickSalePage token={jwt()}/>);
    await screen.findByRole("region",{name:"Hızlı ürünler"});
    search("ESKI");
    fireEvent.change(lookup(),{target:{value:"YENI"}});
    await act(async()=>settle?.(result([item])));
    expect(lookup().value).toBe("YENI");
    expect(screen.queryByRole("textbox",{name:"POS-01 adet"})).toBeNull();
    noWrites();
  });

  it("pins real catalog shortcuts and rechecks current price/identity before a one-click increment",async()=>{
    const {unmount}=render(<RetailQuickSalePage token={jwt()}/>);
    await screen.findByRole("region",{name:"Hızlı ürünler"});
    search("POS-01");
    fireEvent.click(await screen.findByRole("button",{name:"POS-01 hızlı ürünlere sabitle"}));
    await waitFor(()=>expect((favorite() as HTMLButtonElement).disabled).toBe(false));
    expect(JSON.parse(localStorage.getItem(key())!)).toEqual([{id:item.id,code:item.code}]);
    const reads=storeReads;
    fireEvent.click(favorite());
    await waitFor(()=>expect(qty().value).toBe("2"));
    expect(storeReads).toBe(reads+1);
    currentItem={...item,grossPrice:275};
    fireEvent.click(favorite());
    await screen.findByText(/Sepetteki fiyat veya birim farklı/);
    expect(qty().value).toBe("2");
    expect(within(screen.getByRole("region",{name:"Hızlı ürünler"})).getByText("275,00 TL")).toBeTruthy();
    unmount();
    render(<RetailQuickSalePage token={jwt()}/>);
    await waitFor(()=>expect((favorite() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(favorite());
    await waitFor(()=>expect(qty().value).toBe("1"));
    expect(within(screen.getByRole("region",{name:"Satış sepeti"})).getAllByText("275,00 TL")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button",{name:"POS-01 hızlı ürünlerden çıkar"}));
    expect(readRetailShortcuts(key())).toEqual([]);
    expect(screen.queryByRole("button",{name:"POS-01 sepete ekle"})).toBeNull();
    noWrites();
  });

  it("blocks cross-user/company/register shortcuts and rechecks changed register on click",async()=>{
    writeRetailShortcuts(key(),[item]);
    const {rerender}=render(<RetailQuickSalePage token={jwt()}/>);
    await waitFor(()=>expect((favorite() as HTMLButtonElement).disabled).toBe(false));
    rerender(<RetailQuickSalePage token={jwt("other")}/>);
    await screen.findByRole("region",{name:"Hızlı ürünler"});
    expect(screen.queryByRole("button",{name:"POS-01 sepete ekle"})).toBeNull();
    rerender(<RetailQuickSalePage token={jwt("operator","another-company")}/>);
    await screen.findByRole("region",{name:"Hızlı ürünler"});
    expect(screen.queryByRole("button",{name:"POS-01 sepete ekle"})).toBeNull();
    rerender(<RetailQuickSalePage token={jwt()}/>);
    await waitFor(()=>expect((favorite() as HTMLButtonElement).disabled).toBe(false));
    currentRegister={...register,storeName:"Başka mağaza",warehouseId:"depot-b",warehouseName:"Depo B"};
    fireEvent.click(favorite());
    await screen.findByText("Başka mağaza",{exact:false});
    expect(screen.queryByRole("button",{name:"POS-01 sepete ekle"})).toBeNull();
    expect(screen.queryByRole("textbox",{name:"POS-01 adet"})).toBeNull();
    noWrites();
  });

  it("does not add a now-unpriced favorite even when it previously showed a valid price",async()=>{
    writeRetailShortcuts(key(),[item]);
    render(<RetailQuickSalePage token={jwt()}/>);
    await waitFor(()=>expect((favorite() as HTMLButtonElement).disabled).toBe(false));
    currentItem={...item,grossPrice:null};
    fireEvent.click(favorite());
    expect((await screen.findByRole("alert")).textContent).toContain("geçerli TRY satış fiyatı yok");
    expect(screen.queryByRole("textbox",{name:"POS-01 adet"})).toBeNull();
    expect((favorite() as HTMLButtonElement).disabled).toBe(true);
    noWrites();
  });

  it("shows sellable stock, rejects the third scan and blocks a manually oversized basket",async()=>{
    currentItem={...item,availableQuantity:2};
    render(<RetailQuickSalePage token={jwt()}/>);
    const basket=await screen.findByRole("region",{name:"Satış sepeti"});
    search("POS-01");
    await waitFor(()=>expect(qty().value).toBe("1"));
    expect(within(basket).getByText("Satılabilir: 2 EA")).toBeTruthy();
    search("POS-01");
    await waitFor(()=>expect(qty().value).toBe("2"));
    search(item.barcode);
    await screen.findByText(/en fazla 2 EA satılabilir/);
    expect(qty().value).toBe("2");
    fireEvent.change(qty(),{target:{value:"3"}});
    expect(qty().getAttribute("aria-invalid")).toBe("true");
    const preview=screen.getByRole("button",{name:"Faturayı oluştur"}) as HTMLButtonElement;
    expect(preview.disabled).toBe(true);
    fireEvent.change(qty(),{target:{value:"2"}});
    expect(preview.disabled).toBe(false);
    noWrites();
  });

  it("does not add a zero-availability item, including a pinned quick product",async()=>{
    currentItem={...item,availableQuantity:0};
    writeRetailShortcuts(key(),[item]);
    render(<RetailQuickSalePage token={jwt()}/>);
    await waitFor(()=>expect((favorite() as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText("Satılabilir: 0 EA")).toBeTruthy();
    fireEvent.click(favorite());
    await screen.findByText(/mağaza deposunda satılabilir stoğu yok/);
    expect(screen.queryByRole("textbox",{name:"POS-01 adet"})).toBeNull();
    noWrites();
  });

  it("can sell fractional stock when less than one base unit remains",async()=>{
    currentItem={...item,availableQuantity:.5};
    render(<RetailQuickSalePage token={jwt()}/>);
    await screen.findByRole("region",{name:"Satış sepeti"});
    search(item.barcode);
    await waitFor(()=>expect(qty().value).toBe("0.5"));
    expect(screen.getByText("Satılabilir: 0,5 EA")).toBeTruthy();
    expect((screen.getByRole("button",{name:"Faturayı oluştur"}) as HTMLButtonElement).disabled).toBe(false);
    noWrites();
  });

  it("shows the new server quantity if stock changes before saving an intent",async()=>{
    currentItem={...item,availableQuantity:2};
    const standard=api.getMockImplementation()!;
    api.mockImplementation((url,token,init,validate)=>url===path+"/intents"&&init?.method==="POST"
      ?Promise.resolve(result({code:"retail_stock_unavailable",stockItemId:item.id,availableQuantity:1,error:"Stok değişti"},409))
      :standard(url,token,init,validate));
    render(<RetailQuickSalePage token={jwt()}/>);
    await screen.findByRole("region",{name:"Satış sepeti"});
    search("POS-01");
    await waitFor(()=>expect(qty().value).toBe("1"));
    fireEvent.change(qty(),{target:{value:"2"}});
    const preview=screen.getByRole("button",{name:"Faturayı oluştur"}) as HTMLButtonElement;
    fireEvent.click(preview);
    await screen.findByText("Stok değişti");
    expect(screen.getByText("Satılabilir: 1 EA")).toBeTruthy();
    expect(preview.disabled).toBe(true);
    expect(screen.queryByRole("button",{name:"Faturayı onayla"})).toBeNull();
    fireEvent.change(qty(),{target:{value:"1"}});
    expect(preview.disabled).toBe(false);
  });

  it("keeps edit, remove and pin controls available in the narrow compact basket",async()=>{
    vi.stubGlobal("ResizeObserver",class {
      constructor(private callback: ResizeObserverCallback){}
      observe(){this.callback([{contentRect:{width:320}} as ResizeObserverEntry],this as unknown as ResizeObserver);}
      disconnect(){}
    });
    render(<RetailQuickSalePage token={jwt()}/>);
    const basket=await screen.findByRole("region",{name:"Satış sepeti"});
    search("POS-01");
    expect(within(basket).getByRole("heading").textContent).toBe("Sepet");
    await waitFor(()=>expect(qty().value).toBe("1"));
    expect(within(basket).getByRole("list",{name:"Sepet satırları"})).toBeTruthy();
    expect(within(basket).getByRole("button",{name:"POS-01 hızlı ürünlere sabitle"})).toBeTruthy();
    fireEvent.change(qty(),{target:{value:"3"}});
    expect(qty().value).toBe("3");
    fireEvent.click(within(basket).getByRole("button",{name:"POS-01 sepetten çıkar"}));
    expect(within(basket).queryByRole("list",{name:"Sepet satırları"})).toBeNull();
    noWrites();
  });
});
