import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModuleLauncher, type ModuleLauncherProps } from "./ModuleLauncherPage";
import type { ErpDashboardRecentOrder, ErpDashboardSummary } from "./dashboard/types";
import { saveWeatherLocation } from "./weather-location";

vi.mock("./weather-location", () => ({
  getSavedWeatherLocation: () => ({ name: "Test", latitude: 0, longitude: 0 }),
  loadSavedWeatherLocation: async () => null,
  saveWeatherLocation: vi.fn(),
}));
vi.mock("./LauncherAgendaPanel", () => ({ LauncherAgendaPanel: () => null }));
vi.mock("./LauncherAssistantWidget", () => ({ LauncherAssistantWidget: () => null }));

const noop = () => {};
const tenant = { id: "fx-test", name: "Test Firma", slug: "test", role: "TenantAdmin" };
const baseOrder = { orderDate: "2026-12-12", customerName: "Test cari" };
const row = (id: string, currencyCode: string, grandTotal: number): ErpDashboardRecentOrder =>
  ({ ...baseOrder, id, code: id, currencyCode, grandTotal });
const summary: ErpDashboardSummary = {
  baseCurrencyCode: "TRY", canReadSalesInvoices: true, salesInvoiceTotals: [], monthlySalesInvoices: [],
  canReadSalesOrders: true, openSalesOrderCount: 3,
  recentOpenSalesOrders: [
    row("NXR-EUR", "EUR", 24900), row("NXR-TRY", "TRY", 1226325),
    { ...row("NXR-UNKNOWN", "", 17), currencyCode: undefined as unknown as string },
  ],
  canReadPurchaseInvoices: false, monthlyPurchaseInvoices: [], canReadPurchaseOrders: false,
  openPurchaseOrderCount: null, openPurchaseOrderTotals: [],
  canReadInventory: false, inventoryValueBase: null, activeStockItemCount: null, activeWarehouseCount: null, topStockItems: [],
  canReadManufacturing: false, openManufacturingOrderCount: null, plannedManufacturingOrderCount: null,
  overdueManufacturingOrderCount: null, completedManufacturingOrderCountThisMonth: null,
};

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("nexora.launcher-layout:fx-test:user:widgets", JSON.stringify(["activity"]));
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });

const props: ModuleLauncherProps = {
  tenant, token: "local-test", tenants: [tenant], canDefineCompany: false, actionError: "", onSelectTenant: noop,
  onDefineCompany: noop, userInitial: "T", locale: "tr", query: "", results: [], allItems: [], quickLinks: [], activeIndex: 0,
  inputRef: { current: null }, theme: "light", onLocaleChange: noop, onThemeToggle: noop, onQueryChange: noop,
  onMoveActiveIndex: noop, onOpenResult: noop, onShowModules: noop, editMode: false, quickMenuPageIds: [],
  onToggleEditMode: noop, onToggleQuickLink: noop, onSignOut: noop, onOpenSettings: noop,
  loadSummary: async () => summary, loadExchangeRates: async () => [], loadFinancialAccounts: async () => [],
};

it("Ana sayfadaki Son Hareketler sipariş tutarlarını kendi döviziyle, eksik dövizi para simgesiz gösterir", async () => {
  render(<ModuleLauncher {...props} />);
  const eur = await screen.findByRole("button", { name: /NXR-EUR/ });
  const tryRow = screen.getByRole("button", { name: /NXR-TRY/ });
  const unknown = screen.getByRole("button", { name: /NXR-UNKNOWN/ });
  expect(within(eur).getByText(/€\s*24\.900|24\.900\s*€/)).toBeTruthy();
  expect(eur.textContent).not.toContain("₺");
  expect(within(tryRow).getByText(/₺\s*1\.226\.325|1\.226\.325\s*₺/)).toBeTruthy();
  expect(within(unknown).getByText("17")).toBeTruthy();
  expect(unknown.textContent).not.toMatch(/₺|€|TRY|EUR/);
});

function openLocationPicker() {
  window.localStorage.setItem("nexora.launcher-layout:fx-test:user:widgets", JSON.stringify(["weather"]));
  vi.stubGlobal("isSecureContext", true);
  render(<ModuleLauncher {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Test" }));
  return screen.getByRole("button", { name: "Tarayıcı konumumu kullan" });
}

it("explains a page policy block without prompting or removing the saved city", async () => {
  const previousPolicy = Object.getOwnPropertyDescriptor(document, "featurePolicy");
  Object.defineProperty(document, "featurePolicy", {
    configurable: true,
    value: { allowsFeature: (name: string) => name !== "geolocation" },
  });
  const getCurrentPosition = vi.fn();
  vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
  try {
    const useLocation = openLocationPicker();
    fireEvent.click(useLocation);
    expect(await screen.findByText(/Bu sayfa konum erişimine izin vermiyor/)).toBeTruthy();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Test" })).toBeTruthy();
    expect((useLocation as HTMLButtonElement).disabled).toBe(false);
    expect(saveWeatherLocation).not.toHaveBeenCalled();
  } finally {
    if (previousPolicy) Object.defineProperty(document, "featurePolicy", previousPolicy);
    else Reflect.deleteProperty(document, "featurePolicy");
  }
});

it("uses rounded browser coordinates only in this session when location is available", async () => {
  const getCurrentPosition = vi.fn((success: PositionCallback) => {
    success({ coords: { latitude: 39.937, longitude: 32.859 } } as GeolocationPosition);
  });
  vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
  fireEvent.click(openLocationPicker());
  expect(screen.getByRole("button", { name: "Tarayıcı konumu" })).toBeTruthy();
  await waitFor(() => {
    const urls = vi.mocked(fetch).mock.calls.map(([input]) => String(input));
    const currentForecast = urls.find((url) => url.includes("latitude=39.94") && url.includes("longitude=32.86"));
    expect(currentForecast).toBeTruthy();
  });
  expect(getCurrentPosition.mock.calls).toHaveLength(1);
  expect(saveWeatherLocation).not.toHaveBeenCalled();
});


it("closes the all-modules dialog when Home is selected on the launcher itself", async () => {
  const home = { page: "launcher" as const, label: "Ana Sayfa", description: "Çalışma alanı" };
  const onOpenResult = vi.fn();
  render(<ModuleLauncher {...props} allItems={[home]} onOpenResult={onOpenResult} />);
  fireEvent.click(screen.getByRole("button", { name: "Tüm modülleri görüntüle" }));
  const dialog = await screen.findByRole("dialog", { name: "Modül ve ekran arama" });
  fireEvent.click(within(dialog).getByRole("option", { name: /Ana Sayfa/ }));
  expect(onOpenResult).toHaveBeenCalledWith(home);
  expect(screen.queryByRole("dialog", { name: "Modül ve ekran arama" })).toBeNull();
});
