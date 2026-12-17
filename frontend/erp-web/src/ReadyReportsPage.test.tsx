import { cleanup, fireEvent, render, renderHook, screen, waitFor, within, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./erpApi";
import { pageParamsOf, setPageParams } from "./pageNavigation";
import ReadyReportsPage from "./ReadyReportsPage";
import { CustomerReportsPage } from "./CustomerReportsPage";
import { useWorkspaceSearch } from "./useWorkspaceSearch";
import { CommandProvider } from "./commands/CommandProvider";

vi.mock("./erpApi", () => ({ api: vi.fn() }));
const read = vi.mocked(api);
const customerId = "aaaaaaaa-1234-4444-8888-aaaaaaaaaaaa";
const tenant = { id: "company-A", slug: "a", name: "Rota", role: "TenantAdmin" };
const aging = { id: "customer-aging", group: "Cari", page: "customer-aging-report", label: "Vade yaşlandırma", englishLabel: "Receivables and payables aging" };
const balance = { id: "customer-balances", group: "Cari", page: "customer-balance-report", label: "Cari bakiye listesi", englishLabel: "Customer balance list" };
const location = { id: "warehouse-location", group: "Stok ve Depo", page: "warehouse-location-report", label: "Raf ve konum bazında stok", englishLabel: "Stock by shelf and location" };
const options = { token: "opaque", tenantId: tenant.id };

beforeEach(() => read.mockImplementation(async (url) => {
  if (url === "/api/reports/ready-catalog") return [aging, balance, location];
  if (url.startsWith("/api/customers/?")) return { items: [{ id: customerId, code: "320.01.001", name: "Kuzey Rulman", type: "Supplier" }], totalCount: 1 };
  if (url.startsWith("/api/customers/reports/")) return { rows: [], total: 0, page: 1, pageSize: 50, totals: {} };
  if (url === "/api/customers/currency-options") return [];
  throw Error(url);
}));
afterEach(() => {
  cleanup();
  read.mockReset();
  setPageParams("customer-aging-report", {});
  setPageParams("customer-balance-report", {});
  setPageParams("warehouse-location-report", {});
});

describe("approved ready reports", () => {
  it("filters one shared grid by module and accent-insensitive report name, with explicit routes", async () => {
    const navigate = vi.fn();
    render(<ReadyReportsPage {...options} onNavigate={navigate} />);
    const grid = await screen.findByRole("table", { name: "Hazır Raporlar" });
    expect(within(grid).getAllByRole("columnheader").map((cell) => cell.textContent?.trim())).toEqual(["Rapor adı", "Modül", "İşlem"]);
    await within(grid).findByText("Raf ve konum bazında stok");
    fireEvent.change(screen.getByLabelText("Modül", { selector: "select" }), { target: { value: "Stok ve Depo" } });
    expect(within(grid).queryByText("Vade yaşlandırma")).toBeNull();
    fireEvent.click(within(grid).getByRole("button", { name: "Raf ve konum bazında stok: Raporu aç" }));
    expect(navigate).toHaveBeenCalledWith(location.page);
    fireEvent.click(screen.getByRole("button", { name: "Temizle" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Rapor ara" }), { target: { value: "VADE YASLANDIRMA" } });
    expect(within(grid).getByText("Vade yaşlandırma")).toBeTruthy();
    expect(within(grid).queryByText("Raf ve konum bazında stok")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Rapor oluşturucu" }));
    expect(navigate).toHaveBeenCalledWith("reports");
  });

  it("limits the filtered catalog to supported reports and carries exact account ID only to the destination", async () => {
    const navigate = vi.fn();
    render(<ReadyReportsPage {...options} onNavigate={navigate} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cari" }));
    const picker = await screen.findByRole("dialog", { name: "Cari seç" });
    fireEvent.change(within(picker).getByRole("searchbox"), { target: { value: "320.01.001" } });
    fireEvent.click(await within(picker).findByRole("option", { name: /Kuzey Rulman/ }));
    expect(screen.queryByRole("button", { name: /Raf ve konum bazında stok: Raporu aç/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Vade yaşlandırma: Raporu aç" }));
    expect(navigate).toHaveBeenCalledWith(aging.page);
    expect(pageParamsOf(aging.page)).toMatchObject({ customerId, customerTenant: tenant.id, direction: "payables" });
    expect(pageParamsOf(location.page)).toEqual({});
    fireEvent.click(screen.getByRole("button", { name: "Temizle" }));
    fireEvent.click(screen.getByRole("button", { name: "Vade yaşlandırma: Raporu aç" }));
    expect(pageParamsOf(aging.page)).toEqual({});
  });

  it("applies the exact customer to both live report query shapes and can clear it", async () => {
    setPageParams(balance.page, { customerId, customerTenant: tenant.id, customerLabel: "Kuzey Rulman" });
    setPageParams(aging.page, { customerId, customerTenant: tenant.id, customerLabel: "Kuzey Rulman", direction: "payables" });
    const { unmount } = render(<CommandProvider><CustomerReportsPage {...options} report="balances" /></CommandProvider>);
    await waitFor(() => expect(read.mock.calls.some(([url]) => url.includes("/balances?") && url.includes("customerId=" + customerId))).toBe(true));
    unmount();
    render(<CommandProvider><CustomerReportsPage {...options} report="aging" /></CommandProvider>);
    await waitFor(() => expect(read.mock.calls.some(([url]) => url.includes("/aging?") && url.includes("customerId=" + customerId) && url.includes("direction=payables"))).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Cari filtresini kaldır" }));
    await waitFor(() => expect(read.mock.calls.at(-1)?.[0]).not.toContain("customerId"));
  });

  it("shows one authorized global report result, rejects unauthorized fallback, and opens the specialized page", async () => {
    read.mockImplementation(async (url) => url === "/api/reports/ready-catalog" ? [aging] : { items: [], totalCount: 0 });
    const pages = [aging, balance].map((item) => ({ page: item.page, label: item.label, description: "Cari" }));
    const setPage = vi.fn();
    const { result } = renderHook(() => useWorkspaceSearch({
      pages, quickLinks: pages, locale: "tr", token: options.token, tenant, page: "home", setPage, onSelectModule: vi.fn(),
    }));
    act(() => result.current.openSearch());
    act(() => result.current.changeQuery("vade yaslandirma"));
    await waitFor(() => expect(result.current.results.map((entry) => [entry.kind, entry.page])).toEqual([["report", aging.page]]));
    act(() => result.current.openResult(result.current.results[0]));
    expect(setPage).toHaveBeenCalledWith(aging.page);
    act(() => result.current.openSearch());
    act(() => result.current.changeQuery("cari bakiye listesi"));
    await waitFor(() => expect(result.current.authorizedPages.some((entry) => entry.page === aging.page)).toBe(true));
    expect(result.current.results).toEqual([]);
    expect(result.current.authorizedQuickLinks.some((item) => item.page === balance.page)).toBe(false);
  });
});
