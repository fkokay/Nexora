import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuditLogPage } from "./AuditLogPage";
import MasterDataImportDialog from "./MasterDataImportDialog";
import { CommandProvider } from "./commands/CommandProvider";

const { api, authenticatedFetch } = vi.hoisted(() => ({ api: vi.fn(), authenticatedFetch: vi.fn() }));
vi.mock("./erpApi", () => ({ api }));
vi.mock("./authApi", () => ({ authenticatedFetch }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("shows the full server page of audit rows and opens the row from the second half", async () => {
  const items = Array.from({ length: 51 }, (_, i) => ({
    id: i + 1, occurredAt: "2026-12-13T09:00:00Z", userDisplayName: "Denetçi " + (i + 1), action: "record.read", resource: "Stok",
  }));
  api.mockImplementation(async (route: string) => {
    if (route.startsWith("/api/audit-events?")) {
      const page = new URLSearchParams(route.split("?")[1]).get("page");
      return { items: page === "1" ? items.slice(0, 50) : items.slice(50), totalCount: 51 };
    }
    if (route === "/api/audit-retention") return { retentionDays: 365 };
    if (route === "/api/screen-views/audit-events/active") return {};
    throw Error(route);
  });
  render(<CommandProvider><AuditLogPage token="fixture" /></CommandProvider>);
  const grid = screen.getByRole("region", { name: "Denetim kayıtları" });
  const row = await within(grid).findByText("Denetçi 50");
  fireEvent.click(row);
  expect(within(screen.getByRole("complementary", { name: "Denetim kaydı özeti" })).getByText("Denetçi 50")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Sonraki" }));
  await within(grid).findByText("Denetçi 51");
  await waitFor(() => expect(within(grid).queryByText("Denetçi 50")).toBeNull());
  expect(api.mock.calls.every(([, , init]) => !init?.method || init.method === "GET")).toBe(true);
});

it("previews only the first six import rows in the shared grid without submitting the file", async () => {
  render(<MasterDataImportDialog kind="customers" token="fixture" onClose={() => void 0} onImported={() => void 0} />);
  const input = screen.getByLabelText(/CSV veya Excel dosyası seçin/);
  const csv = "code,name,type,currencyCode\n" + Array.from({ length: 7 }, (_, index) => `C-${index + 1},Deniz Ticaret ${index + 1},Customer,TRY`).join("\n");
  const file = Object.assign(new File([csv], "cariler.csv", { type: "text/csv" }), { text: async () => csv });
  fireEvent.change(input, { target: { files: [file] } });
  const grid = await screen.findByRole("table", { name: "İçe aktarma önizlemesi" });
  expect(grid.closest(".advanced-grid")).toBeTruthy();
  expect(within(grid).getByText("Deniz Ticaret 6")).toBeTruthy();
  expect(within(grid).queryByText("Deniz Ticaret 7")).toBeNull();
  expect(screen.getByRole("button", { name: "7 kaydı aktar" })).toBeTruthy();
  expect(authenticatedFetch).not.toHaveBeenCalled();
});