import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { ActionBar } from "../action-bar/ActionBar";
import { CommandProvider } from "../commands/CommandProvider";
import { KeepAliveViews } from "../WorkspaceComponents";
import TenantCustomPage from "../TenantCustomPage";
import catalog from "./customersOperations.fixture.json";
import { shellCommand } from "./shellCommand";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("../erpApi", () => ({ api }));
vi.mock("xlsx", async (original) => ({ ...(await original<typeof import("xlsx")>()), writeFileXLSX: vi.fn() }));

const standard = JSON.parse(readFileSync(resolve(process.cwd(), "../../src/Hosts/AIERP.Api/SystemPages/Standards/customers.json"), "utf8"));
const gridId = "custom-page.@customers.liste";
const prefKey = "nexora.grid.user.v1:" + JSON.stringify([JSON.stringify(["t1", "u1"]), gridId]);
const token = "x." + btoa(JSON.stringify({ sub: "u1", tenant_id: "t1", role: "TenantAdmin" })).replace(/=+$/,"") + ".y";

afterEach(() => { cleanup(); localStorage.clear(); api.mockReset(); vi.restoreAllMocks(); });

it.each([
  { marker: undefined, priorLedgerShown: false },
  { marker: "customer-ledger-totals-v10", priorLedgerShown: true },
])("exports only the visibly opted-in columns with previous migration $marker", async ({ marker, priorLedgerShown }) => {
  vi.mocked(XLSX.writeFileXLSX).mockClear();
  const copied = structuredClone(standard.definition);
  const props = copied.components.find((item: { id: string }) => item.id === "liste").props;
  const newColumns = ["parentCompanyName", "createdAt"];
  props.columns = [...new Set([...props.columns, ...newColumns])];
  props.optionalColumns = [...new Set([...props.optionalColumns, ...newColumns])];
  props.optionalColumnsRollout = newColumns;
  localStorage.setItem(prefKey, JSON.stringify({
    hiddenDefaultsKey: marker, hiddenSet: true,
    hidden: marker ? props.columns.flatMap((code: string, index: number) =>
      ["groupName", "taxNumber", "ledgerDebitText", "ledgerCreditText"].includes(code) ? [index] : []) : [],
  }));
  api.mockImplementation(async (url: string) => {
    if (url === "/api/system-pages/customers/published") return {
      id: "fixture", code: "@customers", name: "Cari kartları", source: "standard", screenKey: "customers", standardVersion: 11,
      forms: [], rights: { view: true, update: true, insert: true, delete: true }, definitionJson: JSON.stringify(copied),
    };
    if (url === "/api/custom-pages/erp-operations") return catalog;
    if (url.startsWith("/api/customers?")) return {
      items: [{ id: "11111111-0000-0000-0000-000000000001", code: "HES-102", name: "Katmanlı Döküm", type: "Both", isActive: true,
        currencyCode: "TRY", ledgerBalanceText: "123 TRY", ledgerDebitText: "456 TRY", ledgerCreditText: "333 TRY",
        parentCompanyName: "Marmara Hat Teknolojileri", createdAt: "2026-01-01T00:00:00.000Z" }],
      totalCount: 1, page: 1, pageSize: 25,
    };
    return [];
  });
  const blobs: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => { blobs.push(blob as Blob); return "blob:optional-test"; });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  render(<CommandProvider><ActionBar locale="tr" /><KeepAliveViews activeKey="v" openKeys={["v"]}>
    <TenantCustomPage systemScreenKey="customers" token={token} onOpenLegacy={() => {}} />
  </KeepAliveViews></CommandProvider>);
  await screen.findByRole("cell", { name: "Katmanlı Döküm" }, { timeout: 15000 });
  const read = async (n: number) => {
    // A previously rendered row may remain while the command is still disabled during refresh.
    // Click once, only after the actual export command is registered and enabled.
    const excel = await waitFor(() => {
      const button = screen.getByRole("toolbar", { name: "İşlemler" }).querySelector<HTMLButtonElement>('[data-command="export"]');
      expect(button).not.toBeNull();
      expect(button?.disabled).toBe(false);
      expect(button?.getAttribute("aria-disabled")).not.toBe("true");
      expect(document.querySelector('.list-workspace-data-surface[aria-busy="true"]')).toBeNull();
      return button!;
    }, { timeout: 15000 });
    fireEvent.click(excel);
    await waitFor(() => expect(XLSX.writeFileXLSX).toHaveBeenCalledTimes(n), { timeout: 10000 });
    const book = vi.mocked(XLSX.writeFileXLSX).mock.calls[n - 1][0];
    const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const parsed = XLSX.read(bytes, { type: "array" });
    const sheet = XLSX.utils.sheet_to_json<unknown[]>(parsed.Sheets[parsed.SheetNames[0]], { header: 1 });
    fireEvent.click(await shellCommand(/CSV/, () => fireEvent.click(screen.getByRole("button", { name: "Diğer işlemler" }))));
    return { sheet, csv: await blobs[n - 1].text() };
  };
  const assertSensitive = ({ sheet, csv }: Awaited<ReturnType<typeof read>>, showNew: boolean) => {
    expect(sheet[0]).toContain("Ünvan");
    expect(sheet[0].includes("Cari Bakiye")).toBe(priorLedgerShown);
    expect(csv.includes('"123 TRY"')).toBe(priorLedgerShown);
    for (const field of ["Cari Borç", "Cari Alacak"]) {
      expect(sheet[0]).not.toContain(field);
      expect(csv).not.toContain(field);
    }
    expect(sheet[0].includes("Ana firma")).toBe(showNew);
    expect(csv.includes('"Marmara Hat Teknolojileri"')).toBe(showNew);
    expect(sheet[0]).not.toContain("Oluşturulma tarihi");
  };
  assertSensitive(await read(1), false);
  const optIn = () => screen.getByLabelText("Ana firma", { selector: 'input[type="checkbox"]' });
  fireEvent.click(optIn());
  assertSensitive(await read(2), true);
  fireEvent.click(optIn());
  assertSensitive(await read(3), false);
}, 45000);
