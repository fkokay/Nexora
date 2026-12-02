import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
    apiMock.mockImplementation((path: string) => path.startsWith("/api/") && !path.includes("/reports/") ? Promise.resolve([]) : Promise.resolve({ rows: [{ stockItemId: "i1", stockCode: "ST-1", stockName: "Parça", warehouseName: "Merkez", quantity: 4, unitCode: "EA", unitCost: 3, value: 12 }], total: 1, totalQuantity: 4, totalValue: 12 }));
    const { container } = render(<InventoryReportsPage token="token" kind="balance" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText("ST-1")).toBeTruthy());
    expect(apiMock.mock.calls.find(([path]) => String(path).includes("/api/stock/reports/balances?"))).toBeTruthy();
    expect(container.querySelectorAll("table thead tr > th")).toHaveLength(7);
    expect(screen.getByText(/Toplamlar/)).toBeTruthy();
  });

  it("loads warehouse transfer reports with search filters", async () => {
    apiMock.mockImplementation((path: string) => path.startsWith("/api/") && !path.includes("/reports/") ? Promise.resolve([]) : Promise.resolve({ rows: [{ id: "t1", code: "TR-1", transferDate: "2026-12-01", sourceWarehouseName: "Merkez", targetWarehouseName: "Şube" }], total: 1 }));
    const { container } = render(<InventoryReportsPage token="token" kind="transfer" />, { wrapper: CommandProvider });
    await waitFor(() => expect(screen.getByText("TR-1")).toBeTruthy());
    expect(apiMock.mock.calls.find(([path]) => String(path).includes("/api/warehouses/reports/transfers?"))).toBeTruthy();
    expect(container.querySelectorAll("table thead tr > th")).toHaveLength(4);
  });
});
