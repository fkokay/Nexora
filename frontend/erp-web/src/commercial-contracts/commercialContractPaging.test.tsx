import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import CommercialContractsPage from "../CommercialContractsPage";
import { CommandProvider } from "../commands/CommandProvider";
import { authenticatedFetch } from "../authApi";

vi.mock("../authApi", async (original) => ({
  ...await original<typeof import("../authApi")>(),
  authenticatedFetch: vi.fn(),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("searches the whole register and does not misreport a failed lookup as no match", async () => {
  const fetch = vi.mocked(authenticatedFetch);
  const record = { id: "00000000-0000-0000-0000-000000000001", code: "İLK", type: "Purchase",
    counterpartyName: "Tedarikçi", effectiveFrom: "2027-01-01", effectiveThrough: "2027-03-01",
    status: "Draft", currencyCode: "TRY", revision: 1 };
  fetch.mockImplementation(async (route) => {
    const url = new URL(String(route), "http://fixture.test");
    const term = url.searchParams.get("search");
    if (term === "ARIZA") return new Response(JSON.stringify({ error: "Deneme hatası" }), { status: 503 });
    const page = Number(url.searchParams.get("page")), pageSize = Number(url.searchParams.get("pageSize"));
    return new Response(JSON.stringify({ items: [{ ...record, code: term ? "ESKİ" : record.code }], page, pageSize, total: term ? 1 : 10001 }));
  });
  render(<CommercialContractsPage token="fixture" role="TenantAdmin" />, { wrapper: CommandProvider });
  await screen.findByRole("button", { name: "İLK", exact: true });
  expect(screen.getByText(/Toplam 10\.001/)).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Son sayfa" }));
  await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).toContain("page=401"));
  const search = screen.getByRole("searchbox", { name: "Sözleşme ara" });
  fireEvent.change(search, { target: { value: "ESKİ" } });
  await screen.findByRole("button", { name: "ESKİ", exact: true });
  expect(fetch.mock.calls.at(-1)?.[0]).toContain("page=1&pageSize=25");
  expect(fetch.mock.calls.at(-1)?.[0]).toContain("search=ESK%C4%B0");
  fireEvent.change(search, { target: { value: "ARIZA" } });
  expect((await screen.findByRole("alert")).textContent).toContain("Deneme hatası");
  expect(screen.queryByRole("button", { name: "ESKİ", exact: true })).toBeNull();
  expect(screen.getByRole("button", { name: "Excel" })).toHaveProperty("disabled", true);
});
