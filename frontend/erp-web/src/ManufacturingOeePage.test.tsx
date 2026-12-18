import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { authenticatedFetch } from "./authApi";
import { CommandProvider } from "./commands/CommandProvider";
import ManufacturingOeePage from "./ManufacturingOeePage";

vi.mock("./authApi", () => ({ authenticatedFetch: vi.fn() }));
beforeAll(() => { HTMLElement.prototype.scrollTo ??= () => {}; });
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
  await within(table).findByRole("rowheader", { name: "İş merkezi toplamı" });
  const action = await within(table).findByRole("button", { name: /IM\.234 Pompa Montaj/ });
  expect(action.getAttribute("aria-pressed")).toBe("false");
  action.focus();
  await userEvent.keyboard("{Enter}");
  const centerFilter = screen.getByRole<HTMLSelectElement>("combobox", { name: "İş merkezi" });
  expect(centerFilter.value).toBe("center-1");
  expect(document.activeElement).toBe(centerFilter);
  const active = await within(table).findByRole("button", { name: /IM\.234 Pompa Montaj/ });
  expect(active.getAttribute("aria-pressed")).toBe("true");
  await waitFor(() => expect(vi.mocked(authenticatedFetch).mock.calls.at(-1)?.[0]).toContain("workCenterId=center-1"));
});

it("keeps the full-period totals and refresh in one native grid footer while paging locally", async () => {
  const stats = { availableMinutes: 480, operatingMinutes: 360, plannedMinutes: 320, goodQuantity: 24,
    scrapQuantity: 1, availabilityPercent: 75, performancePercent: 89, qualityPercent: 96, oeePercent: 64,
    completedOperationCount: 1, orderCount: 1 };
  const workCenters = Array.from({ length: 28 }, (_, index) => ({ id: `center-${index}`, code: `OEE-${String(index + 1).padStart(2, "0")}`,
    name: `Merkez ${index + 1}`, isActive: true, ...stats }));
  vi.mocked(authenticatedFetch).mockImplementation(async () => Response.json({
    workCenters, total: { ...stats, goodQuantity: 672 }, daily: [{ date: "2026-12-01", ...stats }],
  }));
  render(<CommandProvider><ManufacturingOeePage token="test" /></CommandProvider>);
  const results = screen.getByRole("region", { name: "İş merkezleri" });
  const table = within(results).getByRole("table", { name: "İş merkezi verimliliği" });
  await within(table).findByRole("rowheader", { name: "İş merkezi toplamı" });
  expect(results.classList.contains("list-workspace")).toBe(true);
  expect(results.querySelector(".tenant-page-embedded-grid")).toBeNull();
  expect(results.querySelectorAll(".advanced-grid")).toHaveLength(1);
  expect(results.querySelectorAll(".list-workspace-pager")).toHaveLength(1);
  expect(within(table).getByText("672")).toBeTruthy();
  expect(within(results).getByText(/firma üretim toplamı değildir/)).toBeTruthy();
  expect(screen.getByRole("img", { name: "Günlük OEE eğilimi" })).toBeTruthy();
  const before = vi.mocked(authenticatedFetch).mock.calls.length;
  fireEvent.click(within(results).getByRole("button", { name: "Sonraki" }));
  await within(table).findByRole("button", { name: /OEE-26/ });
  expect(within(table).getByText("672")).toBeTruthy();
  expect(vi.mocked(authenticatedFetch).mock.calls).toHaveLength(before);
  const refresh = within(results).getByRole("button", { name: "Yenile" });
  expect(refresh.getAttribute("aria-keyshortcuts")).toBe("F5");
  fireEvent.click(refresh);
  await waitFor(() => expect(vi.mocked(authenticatedFetch).mock.calls).toHaveLength(before + 1));
  const last = vi.mocked(authenticatedFetch).mock.calls.at(-1);
  expect(last?.[0]).toBe(vi.mocked(authenticatedFetch).mock.calls[0][0]);
  expect(last?.[2]?.method).toBeUndefined();
});
