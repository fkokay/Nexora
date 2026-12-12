import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InventoryReportsPage } from "./InventoryReportsPage";
import { CommandProvider } from "./commands/CommandProvider";

const apiMock = vi.hoisted(() => vi.fn());
vi.mock("./erpApi", async (importOriginal) => ({ ...(await importOriginal<typeof import("./erpApi")>()), api: apiMock }));
vi.mock("./list-page/ListPageHeader", () => ({ ListPageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("./commands/PageCommandsSlot", () => ({ PageCommandsSlot: () => null }));
afterEach(() => { cleanup(); apiMock.mockReset(); });
apiMock.mockImplementation((path: string) => path.startsWith("/api/") && !path.includes("/reports/") ? Promise.resolve([]) : Promise.resolve({ rows: [], total: 0 }));

describe("Inventory reports", () => {
  it("loads stock balance filters and renders direct grid headers and totals", async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/warehouses/")) return [{ id: "wh1", code: "MRK", name: "Merkez" }];
      if (path.startsWith("/api/stock/categories/")) return [{ id: "cat1", name: "Hammadde" }];
      return {
        rows: [
          { stockItemId: "i1", stockCode: "ST-1", stockName: "Parça", warehouseName: "Merkez", quantity: 4, unitCode: "EA", unitCost: 3, value: 12 },
          { stockItemId: "i2", stockCode: "ST-2", stockName: "Çelik", warehouseName: "Merkez", quantity: 8, unitCode: "KG", unitCost: 10, value: 80 },
        ],
        total: 2, totalQuantity: 12, totalValue: path.includes("hideZero=false") ? 105 : 92,
      };
    });
    const { container } = render(<InventoryReportsPage token="token" kind="balance" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText("ST-1")).toBeTruthy());
    expect(apiMock.mock.calls.find(([path]) => String(path).includes("/api/stock/reports/balances?"))).toBeTruthy();
    expect(container.querySelectorAll("table thead tr > th")).toHaveLength(7);
    const summary = screen.getByText("Toplam stok değeri").closest(".nx-summary-item") as HTMLElement;
    const filters = screen.getByRole("group", { name: "Stok bakiyesi süzgeçleri" });
    expect(filters.classList.contains("nx-filter-panel")).toBe(true);
    expect(summary.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(summary).getByText("92,00")).toBeTruthy();
    expect(within(summary).queryByText("12,00")).toBeNull();
    expect(container.querySelector(".inventory-report-totals")).toBeNull();
    fireEvent.change(within(filters).getByLabelText("Tarih itibarıyla"), { target: { value: "2026-11-30" } });
    fireEvent.change(within(filters).getByLabelText("Depo"), { target: { value: "wh1" } });
    fireEvent.change(within(filters).getByLabelText("Kategori"), { target: { value: "Hammadde" } });
    fireEvent.click(within(filters).getByLabelText("Sıfır bakiyeleri gizle"));
    await waitFor(() => expect(within(summary).getByText("105,00")).toBeTruthy());
    expect(apiMock.mock.calls.at(-1)?.[0]).toBe("/api/stock/reports/balances?asOfDate=2026-11-30&warehouseId=wh1&category=Hammadde&hideZero=false");
  });

  it("loads warehouse transfer reports with search filters", async () => {
    apiMock.mockImplementation((path: string) => path.startsWith("/api/") && !path.includes("/reports/") ? Promise.resolve([]) : Promise.resolve({ rows: [{ id: "t1", code: "TR-1", transferDate: "2026-12-01", sourceWarehouseName: "Merkez", targetWarehouseName: "Şube" }], total: 1 }));
    const { container } = render(<InventoryReportsPage token="token" kind="transfer" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText("TR-1")).toBeTruthy());
    expect(apiMock.mock.calls.find(([path]) => String(path).includes("/api/warehouses/reports/transfers?"))).toBeTruthy();
    expect(container.querySelectorAll("table thead tr > th")).toHaveLength(4);
    expect(container.querySelector(".inventory-report-filters.nx-filter-panel")).toBeNull();
    expect(screen.queryByText("Toplam stok değeri")).toBeNull();
  });
});
