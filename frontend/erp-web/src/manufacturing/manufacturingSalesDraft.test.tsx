import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionBar } from "../action-bar/ActionBar";
import { CommandProvider } from "../commands/CommandProvider";
import { ConfirmDialogHost } from "../confirmDialog";
import { KeepAliveViews } from "../WorkspaceComponents";
import { OPEN_PAGE_EVENT, type WorkspaceOpenRequest } from "../pageNavigation";
import { loadStandard } from "../system-pages/purchasingStandardHarness";
import catalog from "../system-pages/manufacturingOrderCreateOperations.fixture.json";
import { ManufacturingSalesOrderAction } from "./ManufacturingSalesOrderAction";
import ManufacturingSalesDraftPage from "./ManufacturingSalesDraftPage";
import { manufacturingSalesDraftTab } from "./manufacturingSalesDraft";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("../erpApi", () => ({ api }));
const screenKey = "manufacturing-order-create";
const standard = loadStandard(screenKey);
const orderId = "d51a0cd4-0679-43dc-b801-e3d5cee11122";
const productA = "ab1ebc14-4daf-470c-92c6-f2e690120000";
const productB = "ab1ebc14-4daf-470c-92c6-f2e690130000";
const productNoRecipe = "ab1ebc14-4daf-470c-92c6-f2e690140000";
const recipeA = "fcb82560-f831-47db-bc97-8d7b5cff001a";
const recipeAlt = "fcb82560-f831-47db-bc97-8d7b5cff002a";
const recipeB = "fcb82560-f831-47db-bc97-8d7b5cff003a";
const warehouseId = "6cb4f534-21d2-4a6e-98c1-f703de120000";
const tab = manufacturingSalesDraftTab(orderId);
const T = {timeout: 10000};
const token = "q." + btoa(JSON.stringify({sub: "fixture", role: "TenantAdmin"})).replace(/=+$/, "") + ".k";
const recipes = [
  {id: recipeA, name: "Standart vana", code: "R-A", productStockItemId: productA, isActive: true, outputQuantity: 1, lines: [], operations: []},
  {id: recipeAlt, name: "Yedek vana", code: "R-ALT", productStockItemId: productA, isActive: true, outputQuantity: 1, lines: [], operations: []},
  {id: recipeB, name: "Kapak takımı", code: "R-B", productStockItemId: productB, isActive: true, outputQuantity: 1, lines: [], operations: []},
];
const warehouse = {id: warehouseId, code: "D-MAM", name: "Mamul Deposu", isActive: true};
const row = (lineNumber: number, stockItemId: string, stockName: string, remainingQuantity: number) =>
  ({lineNumber, stockItemId, stockCode: "MM-" + lineNumber, stockName, unitCode: "EA", enteredUnitCode: "KOLI", remainingQuantity});
let remaining = 6;
let orderStatus = "Open";
let asOverride = false;
let grant = true;
let writes: { endpoint: string; body: Record<string, unknown> }[] = [];
let reads: string[] = [];
beforeEach(() => {
  remaining = 6; orderStatus = "Open"; asOverride = false; grant = true; writes = []; reads = [];
  api.mockImplementation(async (endpoint: string, _token: string, init?: RequestInit) => {
    const uri = new URL(endpoint, "http://qa.local"); const key = uri.pathname.replace(/\/$/, "");
    if (init?.method && init.method !== "GET") {
      writes.push({endpoint, body: JSON.parse(String(init.body))});
      return {id: "draft-synthetic-1", code: "UE-QA-1701", status: "Planned"};
    }
    reads.push(endpoint);
    if (key === "/api/custom-pages/erp-operations") return { operations: [
      ...catalog.operations.map(op => op.name === "uretim.emir.olustur" ? { ...op, allowed: grant } : op),
      {name: "satis.siparis.getir", allowed: true},
    ] };
    if (key === "/api/system-pages/manufacturing-order-create/published") return {
      id: "native-standard", code: "@manufacturing-order-create", name: standard.title, forms: [], revision: 1,
      source: asOverride ? "override" : "standard", rights: {view: true, insert: true}, definitionJson: JSON.stringify(standard.definition),
    };
    if (key === "/api/sales/orders/" + orderId) return { id: orderId, status: orderStatus, code: "SS-QA-1701", lines: [
      row(1,productA,"Dolum vanası",remaining), row(2,productB,"Kapatma takımı",4), row(3,productA,"Bitmiş satır",0), row(4,productNoRecipe,"Reçetesiz kalem",10),
    ] };
    if (key === "/api/sales/orders") return {items: [], page: 1, totalCount: 0};
    if (key === "/api/manufacturing/boms") return recipes.filter(recipe => !uri.searchParams.has("productStockItemId") || uri.searchParams.get("productStockItemId") === recipe.productStockItemId);
    if (key.startsWith("/api/manufacturing/boms/")) return recipes.find(recipe => key.endsWith(recipe.id));
    if (key === "/api/warehouses") return [warehouse];
    if (key === "/api/projects/lookup") return [];
    if (key === "/api/projects") return { items: [], page: 1, totalCount: 0 };
    throw new Error("Unexpected request: " + endpoint);
  });
});
afterEach(() => { cleanup(); api.mockReset(); });

function mount() {
  return render(<CommandProvider><ActionBar locale="tr" /><KeepAliveViews activeKey="v" openKeys={["v"]}>
    <ManufacturingSalesDraftPage token={token} orderId={orderId} tabKey={tab} />
  </KeepAliveViews><ConfirmDialogHost /></CommandProvider>);
}
const control = (id: string) => document.getElementById("page-input-"+id) as HTMLInputElement;
const choose = async () => {
  const lines = await screen.findByRole("combobox", {name: "Sipariş satırı"}, T);
  expect((lines as HTMLSelectElement).value).toBe("");
  expect(within(lines).queryByRole("option", {name: /Bitmiş|Reçetesiz/})).toBeNull();
  fireEvent.change(lines, {target: {value: "1"}});
  const pick = screen.getByRole("combobox", {name: "Aktif reçete"});
  expect((pick as HTMLSelectElement).value).toBe("");
  expect(within(pick).queryByRole("option", {name: /Kapak takımı/})).toBeNull();
  fireEvent.change(pick, {target: {value: recipeAlt}});
  fireEvent.click(screen.getByRole("button", {name: "Üretim emri formunu aç"}));
};
const fillNative = async (quantity: string) => {
  await waitFor(() => expect(control("emirKodu")).toBeTruthy(), T);
  expect(control("miktar").value).toBe("");
  expect(screen.queryByRole("combobox", {name: "Satış siparişi"})).toBeNull();
  fireEvent.change(control("emirKodu"), {target: {value: "UE-QA-1701"}});
  fireEvent.change(control("miktar"), {target: {value: quantity}});
  fireEvent.click(control("depo"));
  fireEvent.click(await screen.findByRole("option", {name: /Mamul Deposu/}, T));
};
const save = () => {
  const action = screen.getByRole("toolbar", {name: "İşlemler"}).querySelector<HTMLElement>('[data-command="save"]');
  expect(action).toBeTruthy();
  expect(action!.getAttribute("aria-disabled")).not.toBe("true");
  fireEvent.click(action!);
};
describe("Satış siparişinden üretim emri", { timeout: 35000 }, () => {
  it("opens a separate order-scoped tab, without manufacturing writes or clearing existing drafts", async () => {
    const opens: WorkspaceOpenRequest[] = [];
    const listen = (event: Event) => opens.push((event as CustomEvent<WorkspaceOpenRequest>).detail);
    window.addEventListener(OPEN_PAGE_EVENT, listen);
    try {
      render(<ManufacturingSalesOrderAction token={token} id={orderId} />);
      fireEvent.click(await screen.findByRole("button", {name: "Üretim emri hazırla"}, T));
      expect(opens).toEqual([{page:tab,params:{},replace:false}]);
      expect(writes).toEqual([]);
    } finally { window.removeEventListener(OPEN_PAGE_EVENT, listen); }
  });

  it("requires explicit line and recipe selection, then the native Save persists exact linkage", async () => {
    mount();
    await choose();
    await fillNative("3.2500");
    expect(writes).toEqual([]);
    save();
    await waitFor(() => expect(writes).toHaveLength(1), T);
    expect(writes[0].endpoint.replace(/\/$/, "")).toBe("/api/manufacturing/orders");
    expect(writes[0].body).toMatchObject({code:"UE-QA-1701",warehouseId,billOfMaterialId:recipeAlt,
      sourceSalesOrderId:orderId,sourceSalesOrderLineNumber:1,plannedQuantity:3.25});
    expect(reads.some(path => path.includes("productStockItemId="+productA))).toBe(true);
  });

  it("re-reads current remaining immediately before Save and rejects oversized quantity without writing", async () => {
    mount(); await choose(); await fillNative("4");
    remaining = 2.5;
    save();
    await screen.findByText(/Planlanan üretim miktarı güncel kalan satış miktarını aşamaz/,{exact:false},T);
    expect(writes).toEqual([]);
  });

  it("rejects a closed order before opening any native manufacturing form", async () => {
    orderStatus = "Closed";
    mount();
    await screen.findByRole("alert",{},T);
    expect(screen.getByRole("alert").textContent).toContain("Yalnız açık");
    expect(reads.some(path => path.includes("manufacturing-order-create/published"))).toBe(false);
    expect(writes).toEqual([]);
  });

  it("does not silently open a custom override with different source bindings", async () => {
    asOverride=true;
    mount(); await choose();
    const alert=await screen.findByRole("alert",{},T);
    expect(alert.textContent).toContain("standart üretim emri formu");
    expect(writes).toEqual([]);
  });
});
