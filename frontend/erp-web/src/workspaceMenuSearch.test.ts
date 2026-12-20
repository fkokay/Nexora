import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GlobalSearchResult } from "./WorkspaceComponents";
import { moduleMenus, subNavRows } from "./shell/moduleMenus";
import { buildWorkspaceMenuSearch } from "./workspaceMenuSearch";
import { useWorkspaceMenuData } from "./useWorkspaceMenuData";
import { CUSTOM_MENUS_CHANGED } from "./custom-menus/changeEvent";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("./erpApi", () => ({ api }));

const labels = moduleMenus.flatMap((menu) => menu.pages.map((page) => ({
  page, label: page, description: menu.title[0],
})));

describe("canonical workspace search navigation", () => {
  it("covers every accessible submenu under its canonical key exactly once", () => {
    for (const tenantRole of ["TenantUser", "TenantAdmin"]) {
      const rows = buildWorkspaceMenuSearch({ tenantRole, locale: "tr", labels, standardMenu: null });
      const keys = rows.map((item) => item.page);
      const authorizedMenus = moduleMenus.filter((menu) => menu.railId !== "modules" || tenantRole === "TenantAdmin");
      for (const menu of authorizedMenus) for (const key of subNavRows(menu)) expect(keys).toContain(key);
      expect(keys).toContain("launcher");
      expect(keys).toContain("projects");
      expect(keys).toContain("erp-assistant");
      expect(keys).toContain("settings");
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.includes("address-definitions")).toBe(tenantRole === "TenantAdmin");
      expect(keys.includes("access")).toBe(tenantRole === "TenantAdmin");
      for (const deepLink of ["customer-card", "inventory-stock-card", "hr-employee-view", "fixed-asset-card",
        "finance-credit-movement-create", "sales-purchase-invoice-entry", "inventory-transfer-document"]) {
        expect(keys).not.toContain(deepLink);
      }
    }
  });

  it("finds Number Series once under Settings even with an existing standard menu layout", () => {
    const settingsSavedByTenant = { revision: 1, items: [{ page: "settings-series", label: "Belge numaraları" }] };
    for (const [locale, group, canonical] of [
      ["tr", "Ayarlar", "Numara Serileri"], ["en", "Settings", "Number series"],
    ] as const) {
      const base = { locale, labels, standardMenu: settingsSavedByTenant };
      const admin = buildWorkspaceMenuSearch({ ...base, tenantRole: "TenantAdmin" });
      expect(admin.filter(row => row.page === "settings-series")).toEqual([
        { page: "settings-series", label: "Belge numaraları", description: group, searchTerms: [canonical] },
      ]);
      const regular = buildWorkspaceMenuSearch({ ...base, tenantRole: "TenantUser" });
      expect(regular.some(row => row.page === "settings-series")).toBe(false);
    }
  });

  it("keeps company renames searchable and excludes hidden screens, aliases and child actions", () => {
    const standardMenu = { revision: 3, items: [
      { page: "projects", label: "Portföy" },
      { page: "customers", label: null, hidden: true },
    ] };
    const customMenus: GlobalSearchResult[] = [
      { kind: "custom-menu", page: "customers", label: "Gizli cari bağlantı", description: "Özel" },
      { kind: "custom-menu", page: "custom-page:izinli", label: "İzinli özel sayfa", description: "Özel" },
      { kind: "custom-menu", page: "customer-card", label: "Kimliksiz cari kart", description: "Özel" },
    ];
    const base = { locale: "tr", labels, standardMenu, customMenus } as const;
    expect(buildWorkspaceMenuSearch(base)).toEqual([]);
    const rows = buildWorkspaceMenuSearch({ ...base, tenantRole: "TenantUser" });
    expect(rows.find((item) => item.page === "projects")).toMatchObject({ label: "Portföy", searchTerms: ["Projeler"] });
    expect(rows.map((item) => item.page)).toContain("custom-page:izinli");
    expect(rows.some((item) => ["customers", "customer-create", "customer-card"].includes(item.page!))).toBe(false);
  });
});

const modules = (code: string) => [{
  moduleCode: code, version: "1.0", runtimeStatus: "Ready",
  manifest: { menuEntries: [{ code: "read", label: code }] },
}];

describe("tenant-scoped activated menu feed", () => {
  it("does not publish the old company's late menu or a previous permission response", async () => {
    let finishFormer: ((value: ReturnType<typeof modules>) => void) | undefined;
    let finishEarlier: ((value: ReturnType<typeof modules>) => void) | undefined;
    let moduleRequests = 0;
    api.mockReset().mockImplementation((path: string, token: string) => {
      if (path !== "/api/tenant/modules/") return Promise.resolve(path === "/api/custom-menus/" ? [] : { revision: 0, items: [] });
      if (token === "company-a-token") return new Promise((resolve) => { finishFormer = resolve; });
      moduleRequests++;
      return moduleRequests === 1
        ? new Promise((resolve) => { finishEarlier = resolve; })
        : Promise.resolve(modules("newly-allowed"));
    });
    const { result, rerender, unmount } = renderHook(({ token, id }) => useWorkspaceMenuData(token, id, "tr"), {
      initialProps: { token: "company-a-token", id: "a" },
    });
    await waitFor(() => expect(finishFormer).toBeDefined());
    rerender({ token: "company-b-token", id: "b" });
    expect(result.current.activated).toEqual([]);
    await waitFor(() => expect(finishEarlier).toBeDefined());
    act(() => { window.dispatchEvent(new Event("aierp-modules-changed")); });
    await waitFor(() => expect(result.current.activated.map((item) => item.page)).toEqual(["module:newly-allowed:read"]));
    await act(async () => {
      finishFormer!(modules("former-company"));
      finishEarlier!(modules("previous-authorization"));
    });
    expect(result.current.activated.map((item) => item.page)).toEqual(["module:newly-allowed:read"]);
    unmount();
  });
});

it("refreshes only the custom workspace menu after its persisted entries change", async () => {
  let custom = [{ label: "Before", targetPage: "customers" }];
  api.mockReset().mockImplementation(async (path: string) =>
    path === "/api/custom-menus/" ? custom : path === "/api/tenant/modules/" ? [] : {},
  );
  const { result, unmount } = renderHook(() => useWorkspaceMenuData("valid-token", "company", "tr"));
  await waitFor(() => expect(result.current.custom.map((row) => row.label)).toEqual(["Before"]));
  api.mockClear();
  custom = [{ label: "After", targetPage: "sales-orders" }];
  act(() => { window.dispatchEvent(new Event(CUSTOM_MENUS_CHANGED)); });
  await waitFor(() => expect(result.current.custom).toMatchObject([{ label: "After", page: "sales-orders" }]));
  expect(api.mock.calls.map(([path, token]) => [path, token])).toEqual([["/api/custom-menus/", "valid-token"]]);
  unmount();
  api.mockClear();
  act(() => { window.dispatchEvent(new Event(CUSTOM_MENUS_CHANGED)); });
  expect(api).not.toHaveBeenCalled();
});
