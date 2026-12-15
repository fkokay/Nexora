import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ForeignTradeReportsPage from "./ForeignTradeReportsPage";
import { CommandProvider } from "./commands/CommandProvider";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("./erpApi", () => ({ api }));
const mockCase = {
  id: "case-1", referenceCode: "QA-TRADE-001", direction: "Import", status: "Draft",
  originCountryCode: "TR", destinationCountryCode: "DE", customsReference: "QA-CUSTOMS-01",
  currencyCode: "TRY", declaredValue: 1250, plannedShipDate: "2026-11-12",
  actualShipDate: null, plannedArrivalDate: "2026-11-18", actualArrivalDate: null,
};
const mockCost = {
  id: "cost-1", caseCode: "QA-TRADE-001", invoiceNumber: "QA-COST-01", invoiceDate: "2026-11-12",
  supplier: "Örnek tedarikçi", costType: "Taşıma", currencyCode: "TRY",
  amountTransaction: 450, exchangeRate: 1, amountBase: 450,
};
function respond(endpoint: string) {
  const path = endpoint.split("?")[0];
  if (path === "/api/foreign-trade/reports/cases") return [mockCase];
  if (path === "/api/foreign-trade/reports/import-costs") return [mockCost];
  if (path === "/api/foreign-trade/reports/cost-types") return [{id: 1, code: "QA-EXP-01"}];
  throw new Error("Unexpected route "+path);
}

beforeEach(() => {
  localStorage.clear();
  api.mockReset().mockImplementation(async (endpoint: string) => respond(endpoint));
});
afterEach(cleanup);

it("keeps the filter and all 12 report columns in their own layout without changing queries", async () => {
  const { container } = render(<CommandProvider><ForeignTradeReportsPage token="mock-token" onNavigate={vi.fn()} /></CommandProvider>);
  expect(await screen.findByText(mockCase.referenceCode)).toBeTruthy();
  const filters = within(container.querySelector(".foreign-trade-report-filters.nx-filter-panel") as HTMLElement);
  expect(container.querySelector(".foreign-trade-report-grid .customer-table thead th")).toBeTruthy();
  const visibleHeaders = screen.getAllByRole("columnheader");
  expect(visibleHeaders).toHaveLength(12);
  expect(visibleHeaders.some(header => header.textContent?.includes("Fiili varış"))).toBe(true);
  fireEvent.change(filters.getByRole("textbox", { name: /^Ara$/ }), { target: { value: "QA-TRADE" } });
  fireEvent.change(filters.getByRole("combobox", { name: /^Durum$/ }), { target: { value: "Draft" } });
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/foreign-trade/reports/cases?q=QA-TRADE&status=Draft", "mock-token", expect.objectContaining({ signal: expect.any(AbortSignal) })));
});

it("preserves tab switching, the refresh action, and the separate cases navigation", async () => {
  const onNavigate = vi.fn();
  render(<CommandProvider><ForeignTradeReportsPage token="mock-token" onNavigate={onNavigate} /></CommandProvider>);
  await screen.findByText(mockCase.referenceCode);
  fireEvent.click(screen.getByRole("tab", { name: "Masraf dağılımı" }));
  expect(screen.getByRole("heading", { name: "İthalat masraf dağılımı" })).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Masraf dağılımı" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.queryByRole("combobox", { name: "Durum" })).toBeNull();
  expect(await screen.findByText(mockCost.invoiceNumber)).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "Masraf türleri" }));
  expect(await screen.findByText("QA-EXP-01")).toBeTruthy();
  api.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Yenile" }));
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/foreign-trade/reports/cost-types", "mock-token", expect.objectContaining({ signal: expect.any(AbortSignal) })));
  fireEvent.click(screen.getByRole("button", { name: "Dosyalar" }));
  expect(onNavigate).toHaveBeenCalledWith("foreign-trade");
});


it("isolates report searches and switches tabs with the keyboard", async () => {
  render(<CommandProvider><ForeignTradeReportsPage token="mock-token" onNavigate={vi.fn()} /></CommandProvider>);
  await screen.findByText(mockCase.referenceCode);
  const tab = screen.getByRole("tab", { name: "Durum raporu" });
  const cost = screen.getByRole("tab", { name: "Masraf dağılımı" });
  fireEvent.change(screen.getByRole("textbox", { name: "Ara" }), { target: { value: "DOSYA" } });
  fireEvent.keyDown(tab, { key: "ArrowRight" });
  expect(document.activeElement).toBe(cost);
  expect(screen.getByRole("tabpanel").id).toBe(cost.getAttribute("aria-controls"));
  expect(screen.getByRole("textbox", { name: "Ara" })).toHaveProperty("value", "");
  await screen.findByText(mockCost.invoiceNumber);
  expect(api.mock.calls.some(([path]) => path === "/api/foreign-trade/reports/import-costs?q=DOSYA")).toBe(false);
  fireEvent.change(screen.getByRole("textbox", { name: "Ara" }), { target: { value: "MASRAF" } });
  fireEvent.keyDown(cost, { key: "Home" });
  expect(document.activeElement).toBe(tab);
  expect(screen.getByRole("textbox", { name: "Ara" })).toHaveProperty("value", "DOSYA");
  expect(api.mock.calls.some(([path]) => path === "/api/foreign-trade/reports/cases?q=MASRAF")).toBe(false);
});
