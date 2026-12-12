import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModuleLauncher, type ModuleLauncherProps } from "./ModuleLauncherPage";
import type { ErpDashboardRecentOrder, ErpDashboardSummary } from "./dashboard/types";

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

it("Ana sayfadaki Son Hareketler sipariş tutarlarını kendi döviziyle, eksik dövizi para simgesiz gösterir", async () => {
  const props: ModuleLauncherProps = {
    tenant, token: "local-test", tenants: [tenant], canDefineCompany: false, actionError: "", onSelectTenant: noop,
    onDefineCompany: noop, userInitial: "T", locale: "tr", query: "", results: [], allItems: [], quickLinks: [], activeIndex: 0,
    inputRef: { current: null }, theme: "light", onLocaleChange: noop, onThemeToggle: noop, onQueryChange: noop,
    onMoveActiveIndex: noop, onOpenResult: noop, onShowModules: noop, editMode: false, quickMenuPageIds: [],
    onToggleEditMode: noop, onToggleQuickLink: noop, onSignOut: noop, onOpenSettings: noop,
    loadSummary: async () => summary, loadExchangeRates: async () => [], loadFinancialAccounts: async () => [],
  };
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
