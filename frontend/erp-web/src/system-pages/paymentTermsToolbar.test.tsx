import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "../commands/CommandProvider";
import { KeepAliveViews } from "../WorkspaceComponents";
import TenantCustomPage from "../TenantCustomPage";
import { loadStandard } from "./purchasingStandardHarness";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("../erpApi", () => ({ api }));

const key = "customer-payment-terms";
const definition = loadStandard(key).definition;
const rows = [
  { id: "41d43ab8-8796-4ace-a5ab-018174c75aa1", code: "V30", name: "30 gün", days: 30, usageCount: 0, isActive: true },
  { id: "41d43ab8-8796-4ace-a5ab-018174c75aa2", code: "V60", name: "60 gün", days: 60, usageCount: 0, isActive: true },
];
const readRoute = "/api/customer-payment-terms";

function mount({ role = "TenantAdmin", update = true, operationAllowed = true, omitOperation = false }: { role?: string; update?: boolean; operationAllowed?: boolean; omitOperation?: boolean } = {}) {
  const token = "x." + btoa(JSON.stringify({ sub: "u1", role })).replace(/=+$/, "") + ".y";
  api.mockImplementation(async (url: string) => {
    if (url === "/api/system-pages/" + key + "/published") return {
      id: "payment-term-standard",
      code: "@" + key,
      name: "Ödeme vadeleri",
      revision: 3,
      rights: { view: true, insert: true, update, delete: false },
      forms: [],
      source: "standard",
      definitionJson: JSON.stringify(definition),
    };
    if (url === "/api/custom-pages/erp-operations") return {
      operations: [
        { name: "tanim.vade.listele", kind: "read", method: "GET", route: readRoute, allowed: true, parameters: [],
          result: { shape: "list", rowsPath: "items", columns: ["id", "code", "name", "days", "usageCount", "isActive"].map(code => ({ code, label: code, dataType: "text" })) } },
        ...(omitOperation ? [] : [{ name: "tanim.vade.guncelle", kind: "update", method: "PUT", route: readRoute + "/{id}", allowed: operationAllowed,
          parameters: [{ name: "id", in: "route", type: "guid", required: true }] }]),
      ],
    };
    if (url === readRoute) return { items: rows };
    throw new Error("Unexpected API request: " + url);
  });
  render(<CommandProvider><KeepAliveViews activeKey={key} openKeys={[key]}>
    <TenantCustomPage token={token} systemScreenKey={key} />
  </KeepAliveViews></CommandProvider>);
}

function edit() { return screen.getByRole("button", { name: "Düzenle", exact: true }) as HTMLButtonElement; }
const disabled = (button: HTMLButtonElement) => button.disabled || button.getAttribute("aria-disabled") === "true";

afterEach(() => { cleanup(); api.mockReset(); localStorage.clear(); });

describe("Ödeme vadeleri liste düzenleme komutu", { timeout: 20000 }, () => {
  it("sits immediately after Yeni and edits the single focused row", async () => {
    mount();
    const cell = await screen.findByRole("cell", { name: "V60" });
    const newButton = screen.getByRole("button", { name: "Yeni", exact: true });
    const next = edit();
    expect(disabled(next)).toBe(true);
    const ordered = Array.from(newButton.closest('[role="toolbar"]')!.querySelectorAll("button"));
    expect(ordered[ordered.indexOf(newButton) + 1]).toBe(next);
    fireEvent.click(cell);
    await waitFor(() => expect(disabled(edit())).toBe(false));
    fireEvent.click(edit());
    const dialog = await screen.findByRole("dialog", { name: /Ödeme vadesi.*V60/ });
    expect((within(dialog).getByLabelText("Vade adı") as HTMLInputElement).value).toBe("60 gün");
    expect(api.mock.calls.every(([url]) => url === readRoute || url.includes("/published") || url.endsWith("/erp-operations"))).toBe(true);
  });

  it("does not use the focused row when multiple rows are checked", async () => {
    mount();
    const v30 = await screen.findByRole("row", { name: /V30/ });
    const v60 = screen.getByRole("row", { name: /V60/ });
    fireEvent.click(within(v30).getByRole("cell", { name: "V30" }));
    const first = within(v30).getByRole("checkbox");
    const second = within(v60).getByRole("checkbox");
    fireEvent.click(first);
    fireEvent.click(second);
    await waitFor(() => expect(disabled(edit())).toBe(true));
    fireEvent.click(first);
    await waitFor(() => expect(disabled(edit())).toBe(false));
    fireEvent.click(edit());
    expect(await screen.findByRole("dialog", { name: /Ödeme vadesi.*V60/ })).toBeTruthy();
  });

  it.each([{ role: "TenantDeveloper" }, { update: false }, { operationAllowed: false }, { omitOperation: true }])(
    "does not open an edit dialog when role, page right or API operation is denied: %j", async (access) => {
      mount(access);
      fireEvent.click(await screen.findByRole("cell", { name: "V30" }));
      expect(disabled(edit())).toBe(true);
      fireEvent.click(edit());
      expect(screen.queryByRole("dialog")).toBeNull();
    });
});
