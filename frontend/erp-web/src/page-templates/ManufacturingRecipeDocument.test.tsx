import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, loadAllPages } from "../erpApi";
import { ManufacturingRecipeDocument } from "./ManufacturingRecipeDocument";

vi.mock("../erpApi", () => ({ api: vi.fn(), loadAllPages: vi.fn() }));
afterEach(cleanup);

describe("ManufacturingRecipeDocument", () => {
  it("draws both editable line groups and sends both with save", async () => {
    vi.mocked(loadAllPages).mockResolvedValue([{ id: "component-1", code: "ST-1", name: "Hammadde", isActive: true }]);
    vi.mocked(api).mockImplementation(async (url) => {
      if (url === "/api/manufacturing/work-centers/") return [{ id: "center-1", code: "IM-1", name: "Montaj", isActive: true }] as never;
      return { id: "new-recipe", code: "R-1", name: "Test", productStockItemId: "p", outputQuantity: 1,
        isActive: true, rowVersion: "", lines: [], operations: [] } as never;
    });
    render(<ManufacturingRecipeDocument id={null} token="tok" />);
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("heading", { name: "Yeni üretim reçetesi", level: 1 })).toBeTruthy();
    expect(within(header).getByText("Aktif")).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Kaydet" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pasife al" })).toBeNull();
    expect(screen.getByRole("region", { name: "Bileşenler" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Rota" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Satır ekle" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Satır ekle" })[1]);
    await screen.findAllByRole("option", { name: "IM-1 · Montaj" });
    const route = screen.getByRole("region", { name: "Rota" });
    expect(within(route).getByRole("button", { name: /^Alternatif iş merkezleri 1:/ }).getAttribute("aria-haspopup")).toBe("listbox");
    expect(within(route).getByRole("button", { name: "Alternatif iş merkezleri 1 seçim penceresi" }).getAttribute("aria-haspopup")).toBe("dialog");
    fireEvent.change(screen.getByLabelText("Stok kartı 1"), { target: { value: "component-1" } });
    fireEvent.change(screen.getByLabelText("Tercih edilen iş merkezi 1"), { target: { value: "center-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(vi.mocked(api).mock.calls.some(([url]) => url === "/api/manufacturing/boms")).toBe(true));
    const request = vi.mocked(api).mock.calls.find(([url]) => url === "/api/manufacturing/boms")?.[2] as RequestInit;
    const body = JSON.parse(String(request.body));
    expect(body.lines).toHaveLength(1);
    expect(body.operations).toHaveLength(1);
    expect(body.lines[0].componentStockItemId).toBe("component-1");
    expect(body.operations[0].workCenterId).toBe("center-1");
    expect(body.operations[0].eligibleWorkCenterIds).toEqual(["center-1"]);
  });

  it("explains that the preferred work center is required and alternatives are optional", async () => {
    vi.mocked(loadAllPages).mockResolvedValue([]);
    vi.mocked(api).mockResolvedValue([] as never);
    render(<ManufacturingRecipeDocument id={null} token="tok" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Satır ekle" })[1]);
    fireEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(await within(screen.getByRole("status")).findByText(/Her operasyon için tercih edilen iş merkezini seçin/)).toBeTruthy();
    expect(vi.mocked(api).mock.calls.some(([url]) => url === "/api/manufacturing/boms")).toBe(false);
  });
});
