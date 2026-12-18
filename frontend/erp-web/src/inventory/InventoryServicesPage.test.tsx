import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import InventoryServicesPage from "./InventoryServicesPage";

const api = vi.fn();
const setPageParams = vi.fn();
vi.mock("../erpApi", () => ({ api: (...args: unknown[]) => api(...args) }));
vi.mock("../pageNavigation", async (original) => ({
  ...(await original<typeof import("../pageNavigation")>()),
  setPageParams: (...args: unknown[]) => setPageParams(...args),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Hizmet Kartları sayfası", () => {
  it("yalnız hizmet kartlarını ister ve satırdan kartı açar", async () => {
    api.mockResolvedValue({ items: [{ id: "s1", code: "HZM-1", name: "Danışmanlık", unitCode: "EA", isActive: true, salesListPrice: null }] });
    const onNavigate = vi.fn();
    render(<InventoryServicesPage token="t" onNavigate={onNavigate} />);

    fireEvent.click(await screen.findByText("Danışmanlık"));

    expect(api.mock.calls[0][0]).toContain("kind=Service");
    expect(setPageParams).toHaveBeenCalledWith("inventory-stock-create", { id: "s1", stockList: "inventory-services" });
    expect(onNavigate).toHaveBeenCalledWith("inventory-stock-create");
  });

  it("uses the shared footer and finds a service beyond the first API page", async () => {
    const first = Array.from({ length: 100 }, (_, index) => ({
      id: "s" + index, code: "HZM" + index, name: "Kurulum " + index, unitCode: "EA", isActive: true,
    }));
    api.mockImplementation(async (endpoint: string) => ({
      items: endpoint.includes("page=2") ? [{ id: "s101", code: "HZM101", name: "Özel montaj", unitCode: "EA", isActive: true }] : first,
      totalCount: 101,
    }));
    const onNavigate = vi.fn();
    const { container } = render(<InventoryServicesPage token="t" onNavigate={onNavigate} />);
    expect(await screen.findByText("Kayıtları göster 1–25 / Toplam 101")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Hizmet Kartları$/ })).toBeTruthy();
    expect(container.querySelector(".list-workspace")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filtre paneli" }).getAttribute("aria-expanded")).toBe("false");
    expect(api.mock.calls.every(([path]) => path.includes("kind=Service"))).toBe(true);
    expect(api.mock.calls).toHaveLength(2);
    fireEvent.change(screen.getByRole("searchbox", { name: "Hizmet ara" }), { target: { value: "özel" } });
    fireEvent.click(screen.getByRole("button", { name: "HZM101" }));
    expect(setPageParams).toHaveBeenLastCalledWith("inventory-stock-create", { id: "s101", stockList: "inventory-services" });
    fireEvent.click(screen.getByRole("button", { name: "Yeni Hizmet Kartı" }));
    expect(setPageParams).toHaveBeenLastCalledWith("inventory-stock-create", { stockList: "inventory-services" });
  });
  it("filters status, category and unit before paging; category is an actual grid value", async () => {
    const first = Array.from({ length: 100 }, (_, index) => ({
      id: "m" + index, code: "M" + index, name: "Kurulum " + index, category: "Bakım", unitCode: "EA", isActive: true,
    }));
    const next = [
      { id: "m101", code: "PAS-1", name: "Navlun", category: "Lojistik", unitCode: "HUR", isActive: false },
      { id: "m102", code: "PAS-2", name: "Montaj", category: null, unitCode: "EA", isActive: false },
    ];
    api.mockImplementation(async (url: string) => ({ items: url.includes("page=2") ? next : first, totalCount: 102 }));
    const onNavigate = vi.fn();
    const { container } = render(<InventoryServicesPage token="t" onNavigate={onNavigate} />);
    await waitFor(() => expect(container.querySelector(".tenant-page-pager-range")?.textContent).toContain("Toplam 102"));
    expect(screen.getByRole("columnheader", { name: "Kategori" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Filtre paneli" }));
    const panel = screen.getByRole("complementary", { name: "Filtre" });
    const choose = async (label: string, value: string) => {
      fireEvent.click(within(panel).getByRole("combobox", { name: label }));
      fireEvent.click(await screen.findByRole("option", { name: value }));
    };
    await choose("Durum", "Pasif");
    expect(screen.getByRole("button", { name: "PAS-2" }).closest("tr")?.textContent).toContain("—");
    await choose("Kategori", "Lojistik");
    await choose("Birim", "HUR");
    expect(screen.queryByRole("button", { name: "PAS-2" })).toBeNull();
    expect(screen.getByRole("button", { name: "PAS-1" }).closest("tr")?.textContent).toContain("Lojistik");
    expect(container.querySelector(".tenant-page-pager-range")?.textContent).toMatch(/Toplam 1$/);
    fireEvent.click(screen.getByRole("button", { name: "PAS-1" }));
    expect(setPageParams).toHaveBeenLastCalledWith("inventory-stock-create", { id: "m101", stockList: "inventory-services" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Hizmet ara" }), { target: { value: "does-not-match" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Sıfırla" }));
    expect((screen.getByRole("searchbox", { name: "Hizmet ara" }) as HTMLInputElement).value).toBe("");
    expect(container.querySelector(".tenant-page-pager-range")?.textContent).toMatch(/Toplam 102$/);
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("keeps a single labelled heading search and filters by the service barcode", async () => {
    api.mockResolvedValue({ totalCount: 1, items: [
      { id: "s1", code: "HZ.610.001", name: "Periyodik Bakim", barcode: "8690000001012", unitCode: "EA", isActive: true },
    ] });
    render(<InventoryServicesPage token="t" onNavigate={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "HZ.610.001" })).toBeTruthy();
    const [search] = screen.getAllByRole("searchbox");
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
    expect(search).toBe(screen.getByRole("searchbox", { name: "Hizmet ara" }));
    expect(search.closest(".inventory-services-page .nx-page-heading .list-workspace-search")).toBeTruthy();

    fireEvent.change(search, { target: { value: "no-match" } });
    expect(screen.queryByRole("button", { name: "HZ.610.001" })).toBeNull();
    fireEvent.change(search, { target: { value: "8690000001012" } });
    expect(screen.getByRole("button", { name: "HZ.610.001" })).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("opens the same service editor only when the row menu action is invoked", async () => {
    api.mockResolvedValue({ totalCount: 1, items: [
      { id: "svc-19", code: "HZ-19", name: "Bakım denetimi", category: "Bakım", unitCode: "EA", isActive: true },
    ] });
    const onNavigate = vi.fn();
    render(<InventoryServicesPage token="t" onNavigate={onNavigate} />);
    expect(await screen.findByRole("columnheader", { name: "İşlemler" })).toBeTruthy();
    const button = await screen.findByRole("button", { name: "Bakım denetimi: İşlemler" });
    fireEvent.click(button);
    expect(onNavigate).not.toHaveBeenCalled();
    const action = screen.getByRole("menuitem", { name: "Düzenle" });
    expect(document.activeElement).toBe(action);
    fireEvent.keyDown(action, { key: "Escape" });
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("menuitem", { name: "Düzenle" }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(setPageParams).toHaveBeenCalledWith("inventory-stock-create", { id: "svc-19", stockList: "inventory-services" });
    expect(api).toHaveBeenCalledTimes(1);
  });
});
