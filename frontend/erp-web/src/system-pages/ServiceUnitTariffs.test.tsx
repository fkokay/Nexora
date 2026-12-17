import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialogHost } from "../confirmDialog";
import { api } from "../erpApi";
import { ServiceUnitTariffs, serviceTariffDecimal, serviceTariffRequest } from "./ServiceUnitTariffs";
import { ActionBar } from "../action-bar/ActionBar";
import { CommandProvider } from "../commands/CommandProvider";
import { setPageParams } from "../pageNavigation";
import TenantCustomPage from "../TenantCustomPage";
import { KeepAliveViews } from "../WorkspaceComponents";
import { jwt, loadStandard, T } from "./purchasingStandardHarness";
import catalog from "./inventoryStockOperations.fixture.json";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
const request = vi.mocked(api);
const ID = "11111111-0000-4000-8000-000000000001";
const path = `/api/stock/items/${ID}/service-tariffs`;
const model = (version = "captured-version") => ({
  version, baseUnitCode: "EA", priceCurrencyCode: "TRY", basePurchaseListPrice: "34.12", baseSalesListPrice: "66.02",
  options: [{ unitCode: "SAAT", name: "Saat" }, { unitCode: "GUN", name: "Gün" }],
  tariffs: [{ unitCode: "SAAT", priceCurrencyCode: "TRY", purchaseListPrice: "15.125", salesListPrice: null, applicable: true }],
});
const show = (props: Partial<React.ComponentProps<typeof ServiceUnitTariffs>> = {}) => render(<>
  <ServiceUnitTariffs stockId={ID} token="test" canEdit cardDirty={false} stockCurrency="TRY" {...props} />
  <ConfirmDialogHost />
</>);
const save = () => screen.getByRole("button", { name: "Tarifeleri kaydet" });
const updateCalls = () => request.mock.calls.filter(([, , init]) => init?.method === "PUT");
const change = (label: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
beforeEach(() => request.mockReset());
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe("service tariff editor", () => {
  it("preserves exact amounts up to four decimals and never joins unvalidated JSON tokens", () => {
    expect(["", "0", "15,3250", "99999999999999,9999", "1,00001", "-0.1", "100000000000000"].map(serviceTariffDecimal))
      .toEqual([null, "0", "15.325", "99999999999999.9999", undefined, undefined, undefined]);
    expect(() => serviceTariffRequest("v", [{ unitCode: "SAAT", purchase: "1e5", sales: null }])).toThrow();
  });

  it("explicitly saves an exact price, a zero price and a null without changing the base prices", async () => {
    const next = { ...model("next-version"), tariffs: [{ ...model().tariffs[0], purchaseListPrice: "99999999999999.9999", salesListPrice: "0" },
      { unitCode: "GUN", priceCurrencyCode: "TRY", purchaseListPrice: null, salesListPrice: "10.1254", applicable: true }] };
    request.mockImplementation(async (_url, _token, init) => (init?.method === "PUT" ? next : model()) as never);
    show();
    await screen.findByRole("textbox", { name: "Saat alış fiyatı" }, T);
    expect(screen.getByText("34,12 TRY")).toBeTruthy();
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    change("Saat alış fiyatı", "99999999999999,9999");
    change("Saat satış fiyatı", "0");
    change("Gün satış fiyatı", "10,1254");
    expect(updateCalls()).toEqual([]);
    fireEvent.click(save());
    await screen.findByText("Hizmet tarifeleri kaydedildi.", {}, T);
    expect(updateCalls()).toHaveLength(1);
    expect(updateCalls()[0][2]?.body).toBe('{"version":"captured-version","tariffs":[{"unitCode":"SAAT","purchaseListPrice":99999999999999.9999,"salesListPrice":0},{"unitCode":"GUN","purchaseListPrice":null,"salesListPrice":10.1254}]}');
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Saat alış fiyatı" }).value).toBe("99999999999999,9999");
    expect(screen.getByText("66,02 TRY")).toBeTruthy();
  });

  it("keeps the draft on optimistic conflict and waits for explicit reload", async () => {
    request.mockImplementation(async (_url, _token, init) => {
      if (init?.method === "PUT") throw Object.assign(new Error("stale"), { status: 409 });
      return model() as never;
    });
    show();
    await screen.findByRole("textbox", { name: "Saat alış fiyatı" }, T);
    change("Saat alış fiyatı", "23,5678");
    fireEvent.click(save());
    await screen.findByRole("alert", {}, T);
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Saat alış fiyatı" }).value).toBe("23,5678");
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Taslağı bırakıp yenile" }));
    await waitFor(() => expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Saat alış fiyatı" }).value).toBe("15,125"), T);
    expect(updateCalls()).toHaveLength(1);
  });

  it("shows stale currency as read-only and clears only with confirmation", async () => {
    const stale = { ...model(), priceCurrencyCode: "EUR", tariffs: [{ ...model().tariffs[0], applicable: false }] };
    request.mockImplementation(async (_url, _token, init) => (init?.method === "PUT" ? { ...stale, tariffs: [] } : stale) as never);
    show({ stockCurrency: "EUR" });
    await screen.findByText(/15,125 TRY/);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tarifeleri kaldır" }));
    const first = await screen.findByRole("alertdialog");
    fireEvent.click(within(first).getByRole("button", { name: "Vazgeç" }));
    expect(updateCalls()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Tarifeleri kaldır" }));
    const second = await screen.findByRole("alertdialog");
    fireEvent.click(within(second).getByRole("button", { name: "Tarifeleri kaldır" }));
    await screen.findByText("Hizmet tarifeleri kaldırıldı.", {}, T);
    expect(updateCalls()[0][2]?.body).toBe('{"version":"captured-version","tariffs":[]}');
  });

  it("blocks writes while the base card has unsaved changes", async () => {
    request.mockResolvedValue(model() as never);
    show({ cardDirty: true });
    const input = await screen.findByRole<HTMLInputElement>("textbox", { name: "Saat alış fiyatı" });
    expect(input.matches(":disabled")).toBe(true);
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    expect(updateCalls()).toEqual([]);
  });
});

describe("service tariff placement", () => {
  const key = "inventory-stock-create";
  const standard = loadStandard(key);
  function renderEditor(itemKind: "Goods" | "Service", id: string) {
    setPageParams(key, id ? { id } : {});
    request.mockImplementation(async (url) => {
      if (!url) return [] as never;
      switch (url.split("?")[0]) {
        case `/api/system-pages/${key}/published`: return {
          id: "service-stock-fixture", screenKey: key, code: `@${key}`, name: standard.title, revision: 1, forms: [],
          rights: { view: true, insert: true, update: true }, source: "standard", standardVersion: standard.version,
          definitionJson: JSON.stringify(standard.definition),
        } as never;
        case "/api/custom-pages/erp-operations": return catalog as never;
        case `/api/stock/items/${ID}`: return {
          id: ID, itemKind, code: "QA-SERVICE", name: "Sentetik servis", unitCode: "EA", priceCurrencyCode: "TRY", rowVersion: "v",
        } as never;
        case path: return model() as never;
        default: return [] as never;
      }
    });
    render(<CommandProvider><ActionBar locale="tr" />
      <KeepAliveViews activeKey="v" openKeys={["v"]}>
        <TenantCustomPage systemScreenKey={key} token={jwt("TenantAdmin")} onOpenLegacy={() => {}} />
      </KeepAliveViews><ConfirmDialogHost />
    </CommandProvider>);
  }
  const reads = () => request.mock.calls.filter(([url, , init]) => url === path && !init?.method);
  afterEach(() => { setPageParams(key, {}); });

  it.each([
    ["false", "Service", ID],
    ["true", "Goods", ID],
    ["true", "Service", ""],
  ] as const)("does not read tariffs for flag %s, kind %s, id %s", async (flag, kind, id) => {
    vi.stubEnv("VITE_SERVICE_UNIT_TARIFFS_ENABLED", flag);
    renderEditor(kind, id);
    const tab = await screen.findByRole("tab", { name: "Fiyat ve vergi" }, T);
    fireEvent.click(tab);
    expect(screen.queryByRole("region", { name: "Hizmet tarifeleri" })).toBeNull();
    expect(reads()).toHaveLength(0);
  });

  it("shows tariffs only in the saved Service pricing tab and preserves the draft across internal tabs", async () => {
    vi.stubEnv("VITE_SERVICE_UNIT_TARIFFS_ENABLED", "true");
    renderEditor("Service", ID);
    await screen.findByDisplayValue("Sentetik servis", {}, T);
    const pricing = await screen.findByRole("tab", { name: "Fiyat ve vergi" }, T);
    fireEvent.click(pricing);
    expect(await screen.findByRole("region", { name: "Hizmet tarifeleri" }, T)).toBeTruthy();
    await screen.findByRole("textbox", { name: "Saat alış fiyatı" }, T);
    change("Saat alış fiyatı", "13,42");
    fireEvent.click(screen.getByRole("tab", { name: "Lojistik ve muhasebe" }));
    expect(screen.queryByRole("region", { name: "Hizmet tarifeleri" })).toBeNull();
    fireEvent.click(pricing);
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Saat alış fiyatı" }).value).toBe("13,42");
    expect(reads()).toHaveLength(1);
    expect(updateCalls()).toEqual([]);
  });
});
