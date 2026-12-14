import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import InventoryServicesPage from "./InventoryServicesPage";

const api = vi.fn();
const setPageParams = vi.fn();
vi.mock("../erpApi", () => ({ api: (...args: unknown[]) => api(...args) }));
vi.mock("../pageNavigation", () => ({ setPageParams: (...args: unknown[]) => setPageParams(...args) }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Hizmet Kartları sayfası", () => {
  it("yalnız hizmet kartlarını ister ve satırdan kartı açar", async () => {
    api.mockResolvedValue({ items: [{ id: "s1", code: "HZM-1", name: "Danışmanlık", unitCode: "EA", isActive: true, salesListPrice: null }] });
    const onNavigate = vi.fn();
    render(<InventoryServicesPage token="t" onNavigate={onNavigate} />);

    fireEvent.click(await screen.findByText("Danışmanlık"));

    expect(api.mock.calls[0][0]).toContain("kind=Service");
    expect(setPageParams).toHaveBeenCalledWith("inventory-stock-create", { id: "s1" });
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
    expect(screen.queryByRole("button", { name: "Filtre paneli" })).toBeNull();
    expect(api.mock.calls.every(([path]) => path.includes("kind=Service"))).toBe(true);
    expect(api.mock.calls).toHaveLength(2);
    fireEvent.change(screen.getByRole("searchbox", { name: "Hizmet ara" }), { target: { value: "özel" } });
    fireEvent.click(screen.getByRole("button", { name: "HZM101" }));
    expect(setPageParams).toHaveBeenLastCalledWith("inventory-stock-create", { id: "s101" });
    fireEvent.click(screen.getByRole("button", { name: "Yeni stok kartı" }));
    expect(setPageParams).toHaveBeenLastCalledWith("inventory-stock-create", {});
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
});
