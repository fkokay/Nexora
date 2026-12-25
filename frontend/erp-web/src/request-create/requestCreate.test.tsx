import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../commands/CommandProvider";
import { ConfirmDialogHost } from "../confirmDialog";
import { CLOSE_PAGE_EVENT, OPEN_PAGE_EVENT, pageParamsOf, setPageParams, type WorkspaceOpenRequest } from "../pageNavigation";
import RequestCreatePage from "./RequestCreatePage";
import ContractCreatePage from "./ContractCreatePage";
import { openRequestCreate, requestCreateKind, requestCreatePages, standardRequestCreateKind } from "./requestCreateNavigation";
import { subrouteCrumbs } from "../shell/breadcrumb";
import { knownPageTitle } from "../workspace-navigation";

const api = vi.hoisted(() => vi.fn());
vi.mock("../erpApi", () => ({ api }));
const token = (sub: string) => `a.${btoa(JSON.stringify({ sub })).replace(/=+$/, "")}.b`;
const stock = { id: "s1", code: "MM-01", name: "Dolum makinesi", unitCode: "ADET", isActive: true };
const client = { id: "c1", code: "120.01", name: "Rota Makine", currencyCode: "TRY" };
const project = { id: "p1", code: "PRJ-26-041", name: "Montaj hattı" };
const navigation: WorkspaceOpenRequest[] = [];
const closed: string[] = [];
const onOpen = (event: Event) => navigation.push((event as CustomEvent<WorkspaceOpenRequest>).detail);
const onClose = (event: Event) => closed.push((event as CustomEvent<{ page: string }>).detail.page);

beforeEach(() => {
  setPageParams(requestCreatePages.sales, {});
  navigation.length = 0; closed.length = 0; sessionStorage.clear(); api.mockReset();
  window.addEventListener(OPEN_PAGE_EVENT, onOpen); window.addEventListener(CLOSE_PAGE_EVENT, onClose);
  api.mockImplementation(async (url: string, _token: string, init?: RequestInit) => {
    if (url === "/api/custom-pages/erp-operations") return { operations: ["satis.talep.olustur", "satinalma.talep.olustur"].map(name => ({ name, allowed: true })) };
    if (url === "/api/settings/request-entry-policy") return { salesCustomerRequired: true, salesEstimatedUnitPriceRequired: false, purchaseSupplierRequired: false, purchaseEstimatedUnitPriceRequired: false, purchaseProjectRequired: false };
    if (init?.method === "POST") return { id: "saved", code: "ST-0001" };
    if (url === "/api/customers/c1") return { ...client, type: "Customer", isActive: true };
    if (url.startsWith("/api/customers/")) return { items: url.includes("type=Both") ? [] : [client] };
    if (url.startsWith("/api/stock/items/?")) return { items: [stock] };
    if (url.startsWith("/api/stock/items/s1/units")) return { conversions: [{ id: "u2", unitCode: "PAK", factorToBase: 5, isActive: true }] };
    if (url.startsWith("/api/projects/lookup")) return [project];
    if (url.endsWith("custom-fields")) return [{ id: "f1", code: "acil", label: "Acil", dataType: "Boolean", isRequired: true }];
    if (url.includes("/counterparties?")) return { items: [{ ...client, type: "Customer" }], total: 1, page: 1, pageSize: 25 };
    if (url.includes("/sources?")) return { items: [{ id: "so1", code: "SO-2026-17", counterpartyName: client.name, counterpartyId: client.id, currencyCode: "TRY" }], total: 1, page: 1, pageSize: 25 };
    throw new Error(`Unexpected mock URL: ${url}`);
  });
});
afterEach(() => { cleanup(); window.removeEventListener(OPEN_PAGE_EVENT, onOpen); window.removeEventListener(CLOSE_PAGE_EVENT, onClose); });
const posts = () => api.mock.calls.filter((call) => call[2]?.method === "POST");
const body = () => JSON.parse(posts()[0][2].body);
const getRequest = (kind: "sales" | "purchase", dirty = vi.fn(), tenantId = "company1", user = "user1") =>
  <CommandProvider><RequestCreatePage kind={kind} token={token(user)} tenantId={tenantId} locale="tr" onDirty={dirty} /><ConfirmDialogHost /></CommandProvider>;
function input(name: RegExp | string) { return screen.getByLabelText(name, { selector: "input, textarea, select" }); }
async function choose(trigger: RegExp, option: RegExp) {
  fireEvent.click(screen.getByRole("button", { name: trigger }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(await within(dialog).findByRole("option", { name: option }));
}
async function canSubmit() {
  await waitFor(() => expect((screen.getByRole("button", { name: "Gönder" }) as HTMLButtonElement).disabled).toBe(false));
}

describe("full-page entry workflows", () => {
  it("totals purchase estimates in the selected price unit, updates live and keeps empty distinct from zero", async () => {
    render(getRequest("purchase"));
    const totals = () => screen.getByRole("status", { name: "Tahmini toplam" });
    const line = (index: number) => within(screen.getByRole("table", { name: "İstenen kalemler" })).getAllByRole("row")[index];
    expect(totals().textContent).toBe("—");
    await choose(/Satır 1: Stok/, /MM-01/);
    const unit = input(/Satır 1: Birim/);
    await within(unit).findByRole("option", { name: "PAK (×5)" });
    fireEvent.change(unit, { target: { value: "PAK" } });
    fireEvent.change(input(/Satır 1: Miktar/), { target: { value: "2.5" } });
    fireEvent.change(input(/Satır 1: Tahmini birim fiyat/), { target: { value: "12.5" } });
    expect(within(line(1)).getByText("31,25")).toBeTruthy();
    expect(totals().textContent).toBe("31,25");

    fireEvent.click(screen.getByRole("button", { name: "Satır ekle" }));
    await choose(/Satır 2: Stok/, /MM-01/);
    expect(within(line(2)).getByText("—")).toBeTruthy();
    expect(screen.getByText(/1\/2 kalem toplamda/)).toBeTruthy();
    fireEvent.change(input(/Satır 2: Tahmini birim fiyat/), { target: { value: "0" } });
    expect(within(line(2)).getByText("0,00")).toBeTruthy();
    expect(totals().textContent).toBe("31,25");

    await choose(/Satır 1: Stok/, /MM-01/);
    expect((unit as HTMLSelectElement).value).toBe("PAK");
    expect(totals().textContent).toBe("31,25");
    fireEvent.change(unit, { target: { value: "ADET" } });
    expect((input(/Satır 1: Tahmini birim fiyat/) as HTMLInputElement).value).toBe("");
    expect(totals().textContent).toBe("0,00");
    fireEvent.click(screen.getByRole("button", { name: "Satır 2 sil" }));
    expect(totals().textContent).toBe("—");
    expect(posts()).toEqual([]);
  });

  it("does not assign a currency or combine earlier prices in a local draft", async () => {
    sessionStorage.setItem("nexora.request-create.v1:company1:user1:purchase", JSON.stringify({
      code: "", date: "2026-12-17", due: "", description: "", party: null, project: null, custom: {},
      lines: [{ key: "old-1", stockItemId: "s1", stockLabel: "MM-01 · Dolum makinesi", baseUnit: "ADET", unitCode: "ADET", quantity: "2", estimatedUnitPrice: "10" }],
    }));
    render(getRequest("purchase"));
    expect(within(screen.getByRole("row", { name: /MM-01/ })).getByText("20,00")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Tahmini toplam" }).textContent).toBe("—");
    expect(screen.getByText(/önceki fiyatların para birimi bilinmediği için/)).toBeTruthy();
    fireEvent.change(input(/Satır 1: Tahmini birim fiyat/), { target: { value: "" } });
    fireEvent.change(input(/Satır 1: Tahmini birim fiyat/), { target: { value: "9" } });
    expect(screen.getByRole("status", { name: "Tahmini toplam" }).textContent).toBe("18,00");
    expect(posts()).toEqual([]);
  });

  it("prefills the exact customer from the accounts shortcut and does not submit", async () => {
    setPageParams(requestCreatePages.sales, { customerId: "c1" });
    render(getRequest("sales"));
    await waitFor(() => expect(screen.getByRole("button", { name: /Müşteri/ }).textContent).toContain("Rota Makine"));
    expect(pageParamsOf(requestCreatePages.sales)).toEqual({});
    expect(posts()).toEqual([]);
  });

  it("keeps an existing browser request draft instead of replacing it with the shortcut", async () => {
    sessionStorage.setItem("nexora.request-create.v1:company1:user1:sales", JSON.stringify({
      code: "TALEP-42", date: "2026-12-16", due: "", description: "Korunacak metin",
      party: null, project: null, lines: [{ key: "draft", stockItemId: "", quantity: "1" }], custom: {}
    }));
    setPageParams(requestCreatePages.sales, { customerId: "c1" });
    render(getRequest("sales"));
    await screen.findByText("Açık taslak korundu.");
    expect(api.mock.calls.some(([path]) => path === "/api/customers/c1")).toBe(false);
    expect(posts()).toEqual([]);
  });

  it("maps only standard create actions, sets route parents, and opens a distinct tab", () => {
    expect(standardRequestCreateKind("sales-customer-requests", "yeniDugmesi", "yeniPenceresi")).toBe("sales");
    expect(standardRequestCreateKind("sales-requests", "yeniTalepDugmesi", "yeniTalepPenceresi")).toBe("purchase");
    expect(standardRequestCreateKind("custom-page:x", "yeniDugmesi", "yeniPenceresi")).toBeUndefined();
    expect(standardRequestCreateKind("sales-requests", "custom", "yeniTalepPenceresi")).toBeUndefined();
    for (const [kind, page] of Object.entries(requestCreatePages)) {
      expect(requestCreateKind(page)).toBe(kind);
      expect(subrouteCrumbs({ page, locale: "tr", labelOf: (key) => knownPageTitle(key, "tr") ?? "" })).toHaveLength(2);
    }
    openRequestCreate("purchase", "sales-purchasing");
    expect(navigation[0]).toMatchObject({ page: requestCreatePages.purchase, from: "sales-purchasing", replace: false });
  });

  it("draft saves locally without a POST, preserves tenant/user boundaries, and protects cancel", async () => {
    const dirty = vi.fn();
    const first = render(getRequest("sales", dirty));
    expect(screen.getByRole("heading", { name: "Yeni satış talebi" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await canSubmit();
    fireEvent.change(input(/Talep no/), { target: { value: "ST-SESSION-1" } });
    expect(dirty).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Taslak kaydet" }));
    expect(screen.getByRole("status").textContent).toContain("henüz gönderilmedi");
    expect(dirty).toHaveBeenLastCalledWith(false);
    expect(posts()).toHaveLength(0);
    first.unmount();
    const reopened = render(getRequest("sales"));
    await canSubmit();
    expect((input(/Talep no/) as HTMLInputElement).value).toBe("ST-SESSION-1");
    fireEvent.change(input(/Talep no/), { target: { value: "ST-UNSAVED" } });
    fireEvent.click(screen.getByRole("button", { name: "Listeye dön" }));
    const cancelDialog = screen.getByRole("alertdialog", { name: /Kaydedilmemiş değişiklikler/ });
    fireEvent.click(within(cancelDialog).getByRole("button", { name: "Düzenlemeye devam et" }));
    expect(closed).toEqual([]);
    expect((input(/Talep no/) as HTMLInputElement).value).toBe("ST-UNSAVED");
    reopened.unmount();
    const otherTenant = render(getRequest("sales", vi.fn(), "company2"));
    expect((input(/Talep no/) as HTMLInputElement).value).toBe("");
    otherTenant.unmount();
    render(getRequest("sales", vi.fn(), "company1", "user2"));
    expect((input(/Talep no/) as HTMLInputElement).value).toBe("");
  });

  it.each(["sales", "purchase"] as const)("adds to the %s grid from the shared header without submitting", async kind => {
    render(getRequest(kind));
    await canSubmit();
    const add = screen.getByRole("button", { name: "Satır ekle" });
    const header = add.closest(".nx-document-lines-header");
    expect(header?.textContent).toContain(kind === "sales" ? "Talep kalemleri" : "İstenen kalemler");
    expect((header!.compareDocumentPosition(screen.getByRole("table")) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
    expect(add.getAttribute("data-line-add-shortcut")).toBe("true");
    fireEvent.click(add);
    expect(screen.getByRole("button", { name: /Satır 2: Stok/ })).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it("a direct route cannot POST when the operation catalog denies creation", async () => {
    const respond = api.getMockImplementation()!;
    api.mockImplementation((url, ...args) => url === "/api/custom-pages/erp-operations" ? Promise.resolve({ operations: [{ name: "satis.talep.olustur", allowed: false }] }) : respond(url, ...args));
    render(getRequest("sales"));
    await screen.findByText("Bu talebi oluşturma yetkiniz yok.");
    expect((screen.getByRole("button", { name: "Gönder" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Taslak kaydet" })).toBeNull();
    fireEvent.submit(screen.getByRole("form", { name: "Yeni satış talebi" }));
    expect(posts()).toHaveLength(0);
  });

  it("uses the sales document ellipsis affordance to open and search the stock/service dialog", async () => {
    render(getRequest("sales"));
    await canSubmit();
    const trigger = screen.getByRole("button", { name: "Satır 1: Stok / Hizmet" });
    expect(trigger.classList.contains("searchable-record-trigger--ellipsis")).toBe(true);
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(screen.getByRole("button", { name: /^Müşteri/ }).classList.contains("searchable-record-trigger--ellipsis")).toBe(true);
    expect(screen.getByRole("combobox", { name: "Satır 1: Birim" }).tagName).toBe("SELECT");
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Satır 1: Stok / Hizmet" });
    const search = within(dialog).getByRole("searchbox");
    fireEvent.change(search, { target: { value: "Dolum" } });
    fireEvent.click(await within(dialog).findByRole("option", { name: /Dolum makinesi/ }));
    expect(trigger.textContent).toContain("Dolum makinesi");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("sales submits a customer, manual code, delivery date and stock using the current API", async () => {
    render(getRequest("sales"));
    await canSubmit();
    fireEvent.change(input(/Talep no/), { target: { value: "ST-QA-01" } });
    fireEvent.change(input(/Teslim tarihi/), { target: { value: "2099-01-02" } });
    await choose(/^Müşteri/, /Rota Makine/);
    await choose(/Satır 1: Stok/, /Dolum makinesi/);
    fireEvent.change(input(/Satır 1: Miktar/), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await waitFor(() => expect(closed).toContain(requestCreatePages.sales));
    expect(posts()[0][0]).toBe("/api/sales/requests/");
    expect(body()).toMatchObject({ code: "ST-QA-01", customerId: "c1", neededByDate: "2099-01-02", lines: [{ stockItemId: "s1", quantity: 2 }] });
    expect(navigation.at(-2)).toMatchObject({ page: "sales-customer-requests", refresh: true, keepParams: true });
    expect(navigation.at(-1)).toMatchObject({ page: "sales-customer-request-view", params: { id: "saved" } });
  });

  it("submits a blank sales request code for server numbering", async () => {
    render(getRequest("sales"));
    await canSubmit();
    expect(input(/Talep no/).hasAttribute("required")).toBe(false);
    fireEvent.change(input(/Talep no/), { target: { value: "   " } });
    await choose(/^Müşteri/, /Rota Makine/);
    await choose(/Satır 1: Stok/, /Dolum makinesi/);
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await waitFor(() => expect(closed).toContain(requestCreatePages.sales));
    expect(posts()).toHaveLength(1);
    expect(posts()[0][0]).toBe("/api/sales/requests/");
    expect(body()).not.toHaveProperty("code");
  });

  it("purchase uses server numbering, project, alternate units and required custom fields; sends exactly once", async () => {
    render(getRequest("purchase"));
    await canSubmit();
    expect(screen.getByRole("button", { name: /^Proje$/ }).classList.contains("searchable-record-trigger--ellipsis")).toBe(true);
    expect(screen.getByRole("combobox", { name: "Satır 1: Birim" }).tagName).toBe("SELECT");
    await choose(/^Proje$/, /Montaj hattı/);
    await choose(/Satır 1: Stok/, /Dolum makinesi/);
    await screen.findByRole("option", { name: "PAK (×5)" });
    fireEvent.change(input(/Satır 1: Birim/), { target: { value: "PAK" } });
    fireEvent.change(input(/Satır 1: Miktar/), { target: { value: "3" } });
    fireEvent.change(input(/Açıklama/), { target: { value: "Montaj planı" } });
    fireEvent.change(input(/Acil/), { target: { value: "true" } });
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await waitFor(() => expect(closed).toContain(requestCreatePages.purchase));
    expect(posts()).toHaveLength(1);
    expect(posts()[0][0]).toBe("/api/purchasing/requests/");
    expect(body()).not.toHaveProperty("code");
    expect(body()).toMatchObject({ projectId: "p1", description: "Montaj planı", lines: [{ stockItemId: "s1", quantity: 3, unitCode: "PAK" }], customFields: { acil: "true" } });
  });

  it("allows a sales request without a customer or price only when its company allows it", async () => {
    const respond = api.getMockImplementation()!;
    api.mockImplementation((url, ...args) => url === "/api/settings/request-entry-policy"
      ? Promise.resolve({ ...{ salesCustomerRequired: true, salesEstimatedUnitPriceRequired: false, purchaseSupplierRequired: false, purchaseEstimatedUnitPriceRequired: false, purchaseProjectRequired: false }, salesCustomerRequired: false }) : respond(url, ...args));
    render(getRequest("sales"));
    await canSubmit();
    await choose(/Satır 1: Stok/, /Dolum makinesi/);
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body().customerId).toBeNull();
    expect(body().lines[0]).not.toHaveProperty("estimatedUnitPrice");
  });

  it("enforces supplier and estimated price independently from sales and sends explicit zero", async () => {
    const respond = api.getMockImplementation()!;
    api.mockImplementation((url, ...args) => url === "/api/settings/request-entry-policy"
      ? Promise.resolve({ ...{ salesCustomerRequired: true, salesEstimatedUnitPriceRequired: false, purchaseSupplierRequired: false, purchaseEstimatedUnitPriceRequired: false, purchaseProjectRequired: false }, purchaseSupplierRequired: true, purchaseEstimatedUnitPriceRequired: true }) : respond(url, ...args));
    render(getRequest("purchase"));
    await canSubmit();
    const purchase = screen.getByRole("form", { name: "Yeni satınalma talebi" });
    await choose(/Satır 1: Stok/, /Dolum makinesi/);
    fireEvent.submit(purchase);
    expect(await screen.findByText("Tedarikçi seçilmelidir.")).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await choose(/^Tedarikçi/, /Rota Makine/);
    fireEvent.submit(purchase);
    expect(await screen.findByText("Her kalem için tahmini birim fiyatı girin.")).toBeTruthy();
    expect(posts()).toHaveLength(0);
    expect(input(/Satır 1: Tahmini birim fiyat/).hasAttribute("required")).toBe(true);
    fireEvent.change(input(/Satır 1: Tahmini birim fiyat/), { target: { value: "0" } });
    fireEvent.change(input(/Açıklama/), { target: { value: "Montaj planı" } });
    fireEvent.change(input(/Acil/), { target: { value: "true" } });
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body()).toMatchObject({ preferredSupplierId: "c1", lines: [{ estimatedUnitPrice: 0 }] });
    expect(api.mock.calls.some(([url]) => url.startsWith("/api/customers/?type=Supplier"))).toBe(true);
  });

  it("requires a project only for purchase when the firm enables it", async () => {
    const respond = api.getMockImplementation()!;
    api.mockImplementation((url, ...args) => url === "/api/settings/request-entry-policy"
      ? Promise.resolve({ salesCustomerRequired: false, salesEstimatedUnitPriceRequired: false, purchaseSupplierRequired: false, purchaseEstimatedUnitPriceRequired: false, purchaseProjectRequired: true })
      : respond(url, ...args));
    render(getRequest("purchase"));
    await canSubmit();
    await choose(/Satır 1: Stok/, /Dolum makinesi/);
    const purchase = screen.getByRole("form", { name: "Yeni satınalma talebi" });
    fireEvent.submit(purchase);
    expect(await screen.findByText("Proje seçilmelidir.")).toBeTruthy();
    expect(posts()).toHaveLength(0);
    await choose(/^Proje/, /Montaj hattı/);
    fireEvent.change(input(/Açıklama/), { target: { value: "Montaj planı" } });
    fireEvent.change(input(/Acil/), { target: { value: "true" } });
    fireEvent.click(screen.getByRole("button", { name: "Gönder" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body().projectId).toBe("p1");
    expect(body()).not.toHaveProperty("preferredSupplierId");
  });

  it("blocks writes rather than guessing when the company's request policy is unavailable", async () => {
    const respond = api.getMockImplementation()!;
    api.mockImplementation((url, ...args) => url === "/api/settings/request-entry-policy"
      ? Promise.reject(new Error("Unavailable")) : respond(url, ...args));
    render(getRequest("sales"));
    await screen.findByText("Firma talep ayarları yüklenemedi.");
    expect((screen.getByRole("button", { name: "Gönder" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByRole("form", { name: "Yeni satış talebi" }));
    expect(posts()).toHaveLength(0);
  });

  it("contract creates a draft with the tenant lookup and currency-matched optional source, never a stock grid", async () => {
    render(<CommandProvider><ContractCreatePage token={token("user1")} role="TenantAdmin" locale="tr" onDirty={vi.fn()} /></CommandProvider>);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("heading", { name: "Yeni ticari sözleşme" })).toBeTruthy();
    fireEvent.change(input(/Sözleşme kodu/), { target: { value: "soz-17" } });
    await choose(/^Cari hesap$/, /Rota Makine/);
    fireEvent.change(input("Kaynak belge türü"), { target: { value: "sales-order" } });
    await waitFor(() => expect(api.mock.calls.some(([url]) => url.includes("kind=SalesOrder") && url.includes("counterpartyId=c1") && url.includes("currencyCode=TRY"))).toBe(true));
    const sourceTrigger = screen.getByRole("button", { name: "Kaynak belge" });
    fireEvent.click(sourceTrigger);
    fireEvent.click(await within(await screen.findByRole("dialog", { name: "Kaynak belge seçin" })).findByRole("option", { name: /SO-2026-17/ }));
    fireEvent.click(screen.getByRole("button", { name: "Taslak oluştur" }));
    await waitFor(() => expect(closed).toContain(requestCreatePages.contract));
    expect(posts()[0][0]).toBe("/api/commercial-contracts");
    expect(body()).toMatchObject({ code: "SOZ-17", type: "Sales", currencyCode: "TRY", counterpartyId: "c1", salesOrderId: "so1", purchaseOrderId: null, idempotencyKey: expect.any(String) });
  });
});


describe("purchase request edit records",()=>{
  it("preserves the immutable request number and submits an exact revision in a PUT",async()=>{
    const original = api.getMockImplementation()!;
    api.mockImplementation(async(url:string,token:string,init?:RequestInit)=>{
      if(url==="/api/custom-pages/erp-operations")return {operations:[{name:"satinalma.talep.guncelle",allowed:true}]};
      if(init?.method==="PUT")return {id:"request-1",code:"TLP-001"};
      return original(url,token,init);
    });
    const done=vi.fn();
    render(<CommandProvider><RequestCreatePage kind="purchase" token={token("user1")} tenantId="company1" locale="tr" onDirty={vi.fn()} onEditClose={done}
      purchaseEditing={{id:"request-1",code:"TLP-001",requestDate:"2026-12-25",neededByDate:null,description:"QA talep",editRevision:"revision-one",customFields:[{code:"acil",value:"true"}],lines:[{stockItemId:"s1",stockCode:"MM-01",stockName:"QA",unitCode:"ADET",quantity:2,estimatedUnitPrice:10}]}}/><ConfirmDialogHost/></CommandProvider>);
    const code=input(/Talep no/) as HTMLInputElement;
    expect(code.value).toBe("TLP-001");expect(code.readOnly).toBe(true);
    const save=screen.getByRole("button",{name:"Talebi kaydet"});
    await waitFor(()=>expect((save as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(save);
    await waitFor(()=>expect(done).toHaveBeenCalledWith(true));
    const write=api.mock.calls.find(call=>call[2]?.method==="PUT")!;
    expect(write[0]).toBe("/api/purchasing/requests/request-1");
    expect(JSON.parse(write[2].body)).toMatchObject({code:"TLP-001",expectedRevision:"revision-one",lines:[{stockItemId:"s1",quantity:2,estimatedUnitPrice:10,unitCode:"ADET"}]});
    expect(posts()).toHaveLength(0);
  });
});
