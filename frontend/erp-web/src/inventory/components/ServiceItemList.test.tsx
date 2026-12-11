import { cleanup, fireEvent, render as renderPlain, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ServiceItemList from "./ServiceItemList";
import { api } from "../../erpApi";
import type { StockItem } from "../../erp-types";
import { CommandProvider } from "../../commands/CommandProvider";

const render = (ui: Parameters<typeof renderPlain>[0]) => renderPlain(ui, { wrapper: CommandProvider });

vi.mock("../../erpApi", () => ({ api: vi.fn() }));
afterEach(cleanup);

it("renders service cards in the common grid and keeps keyboard record opening", async () => {
  const item = { id: "service-1", code: "SRV-01", name: "Örnek bakım", unitCode: "SA", salesListPrice: 1000, priceCurrencyCode: "TRY", isActive: true } as StockItem;
  vi.mocked(api).mockResolvedValue({ items: [item] });
  const onOpen = vi.fn();
  const { container } = render(<ServiceItemList token="fixture-only" onOpen={onOpen} />);
  const cell = await screen.findByText("SRV-01");
  const row = cell.closest("tr")!;
  expect(row.closest(".advanced-grid-table")).toBeTruthy();
  expect(row.querySelector(".nx-num")?.textContent).toBe("1.000 TRY");
  expect(container.querySelector(".advanced-grid")?.hasAttribute("data-server-hide-footer")).toBe(true);
  fireEvent.keyDown(row, { key: "Enter" });
  expect(onOpen).toHaveBeenCalledWith(item);
});
