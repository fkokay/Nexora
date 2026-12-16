import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { authenticatedFetch } from "./authApi";
import { CommandProvider } from "./commands/CommandProvider";
import ManufacturingOeePage from "./ManufacturingOeePage";

vi.mock("./authApi", () => ({ authenticatedFetch: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("lets keyboard users filter OEE by the work center in the grid", async () => {
  const totals = { availableMinutes: 480, operatingMinutes: 360, plannedMinutes: 320, goodQuantity: 24,
    scrapQuantity: 1, availabilityPercent: 75, performancePercent: 89, qualityPercent: 96, oeePercent: 64,
    completedOperationCount: 1, orderCount: 1 };
  vi.mocked(authenticatedFetch).mockImplementation(async () => Response.json({
    workCenters: [{ id: "center-1", code: "IM.234", name: "Pompa Montaj", isActive: true, ...totals }],
    total: totals,
    daily: [],
  }));

  render(<CommandProvider><ManufacturingOeePage token="test" /></CommandProvider>);
  const table = screen.getByRole("table", { name: "İş merkezi verimliliği" });
  expect(table.classList.contains("advanced-grid-table")).toBe(true);
  expect(table.querySelector("tfoot")?.textContent).toContain("Toplam");
  const action = await within(table).findByRole("button", { name: /IM\.234 Pompa Montaj/ });
  expect(action.getAttribute("aria-pressed")).toBe("false");
  action.focus();
  await userEvent.keyboard("{Enter}");
  expect(action.getAttribute("aria-pressed")).toBe("true");
  expect((screen.getByRole("combobox", { name: "İş merkezi" }) as HTMLSelectElement).value).toBe("center-1");
  await waitFor(() => expect(vi.mocked(authenticatedFetch).mock.calls.at(-1)?.[0]).toContain("workCenterId=center-1"));
});
