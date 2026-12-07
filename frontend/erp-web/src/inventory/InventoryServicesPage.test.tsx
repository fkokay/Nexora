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
});
