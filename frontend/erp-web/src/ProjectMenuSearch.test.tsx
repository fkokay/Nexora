import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { activeTenantKey, tokenKey } from "./workspace-storage";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("./erpApi", async (importOriginal) => ({
  ...await importOriginal<typeof import("./erpApi")>(),
  api,
}));
// Keep the real App, shell, menu, search dialog, keyboard handling and tab navigation.
// Only the loaded screen bodies are substituted with a route probe.
vi.mock("./WorkspacePageRouter", async () => {
  const { ListPageHeader } = await import("./list-page/ListPageHeader");
  return {
    WorkspacePageRouter: ({ page }: { page: string }) => <>
      {page === "customers" && <ListPageHeader title="Cari Hesaplar" fallbackCrumbs={<nav aria-label="Konum">Cari</nav>} />}
      <div data-testid="route">{page}</div>
    </>,
  };
});
vi.mock("./designer-canvas/DesignerCanvasHost", () => ({ default: () => null }));
vi.mock("./WorkspaceAuthPage", () => ({ WorkspaceAuthPage: () => null }));
vi.mock("./PlatformAdminShellPage", () => ({ PlatformAdminShellPage: () => null }));
vi.mock("./ModuleMarketplacePage", () => ({ TenantModuleNavigation: () => null }));
vi.mock("./locale", () => ({ loadEnglishDictionaries: async () => {}, localizeMountedUi: () => {} }));

const project = "projects";
const activeRoute = () => screen.getAllByTestId("route").find((item) => !item.closest("[hidden]"))?.textContent;

async function setup({
  locale = "tr",
  role = "TenantUser",
  hidden = false,
  revision = 0,
  label = null,
  launch = false,
  withModule = false,
  withReports = true,
}: { launch?: boolean; withModule?: boolean; withReports?: boolean; locale?: "tr" | "en"; role?: string; hidden?: boolean; revision?: number; label?: string | null } = {}) {
  window.history.replaceState(null, "", launch ? "/" : "/?page=customers");
  const tenant = { id: "project-menu-demo", slug: "project-menu-demo", name: "Örnek Firma", role };
  localStorage.setItem(activeTenantKey, JSON.stringify(tenant));
  localStorage.setItem(tokenKey, "local-synthetic-workspace-token");
  localStorage.setItem("aierp.locale", locale);
  localStorage.setItem("nexora.workspace-right-widgets", "closed");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })));
  api.mockReset().mockImplementation(async (path: string, _token?: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw new Error("Unexpected write in menu search");
    if (path === "/api/custom-menus/standard/") return { revision, items: [{ page: project, label, hidden }] };
    if (path === "/api/user-preferences/workspace-rail") return { revision: 0, orderedPageIds: [], hiddenPageIds: [] };
    if (path === "/api/auth/tenants") return [tenant];
    if (path.startsWith("/api/customers/?")) return { items: [], totalCount: 0 };
    if (path === "/api/reports/ready-catalog") return withReports ? [
      { id: "warehouse-location", group: "Stok ve Depo", page: "warehouse-location-report",
        label: "Raf ve konum bazında stok", englishLabel: "Stock by shelf and location" },
    ] : [];
    if (path === "/api/system-pages/runtime") return { screens: {} };
    if (path.startsWith("/api/finance/credit-facilities/securities/alerts")) return { items: [], expiredCount: 0, expiringCount: 0 };
    if (path === "/api/dashboard") return {};
    if (path === "/api/dashboard/erp-summary") return { monthlySalesInvoices: [], recentOpenSalesOrders: [] };
    if (path === "/api/finance/exchange-rates" || path === "/api/finance/accounts/") return [];
    if (path === "/api/tenant/modules/") return withModule ? [
      { moduleCode: "qa.ready", version: "1.0", runtimeStatus: "Ready", manifest: { menuEntries: [{ code: "inventoryqa", label: "Yetkili örnek modül" }] } },
      { moduleCode: "qa.unsupported", version: "1.0", runtimeStatus: "Unsupported", manifest: { menuEntries: [{ code: "unsupported", label: "Çalışmayan örnek modül" }] } },
    ] : [];
    if (path === "/api/low-code/capabilities") return { customForms: { canRead: role === "TenantAdmin" } };
    if (path === "/api/custom-menus/") return [];
    throw new Error("Unexpected workspace request: " + path);
  });
  await act(async () => { render(<App />); });
  const rail = launch ? null : screen.getByRole("navigation", { name: locale === "en" ? "Main navigation" : "Ana menü" });
  return { rail };
}

function searchFromWorkspace(rail: HTMLElement, query: string, en = false) {
  const button = within(rail!).getByRole("button", { name: en ? "Customers" : "Cari" });
  button.focus();
  fireEvent.keyDown(button, { key: "k", ctrlKey: true });
  const dialog = screen.getByRole("dialog", { name: en ? "Module and screen search" : "Modül ve ekran arama" });
  const input = within(dialog).getByRole("textbox");
  fireEvent.change(input, { target: { value: query } });
  return { dialog, input };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("renders no breadcrumb in either a slotted list heading or an unslotted workspace screen", async () => {
  const { rail } = await setup();
  const title = screen.getByRole("heading", { name: "Cari Hesaplar" });
  const heading = title.closest("header")!;
  expect(heading.querySelector("[data-nx-action-bar-slot]")).toBeTruthy();
  expect(heading.querySelector(".nx-page-heading__crumbs")).toBeNull();
  expect(screen.queryByRole("navigation", { name: /^(Sayfa yolu|Konum)$/ })).toBeNull();

  const { input } = searchFromWorkspace(rail!, "Projeler");
  fireEvent.keyDown(input, { key: "Enter" });
  expect(activeRoute()).toBe(project);
  expect(screen.getByRole("tab", { name: "Projeler" }).getAttribute("aria-selected")).toBe("true");
  expect(document.querySelector(".workspace-breadcrumb")).toBeNull();
});

describe("Projeler global menu search", () => {
  it.each(["Projeler", "Proje"])("opens the same Projects route as the rail for a normal company user typing %s", async (query) => {
    const { rail } = await setup();
    expect(within(rail!).getByRole("button", { name: "Projeler" })).toBeTruthy();
    const { dialog, input } = searchFromWorkspace(rail!, query);
    expect(within(dialog).getByRole("option", { name: /^Projeler/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("dialog", { name: "Modül ve ekran arama" })).toBeNull();
    expect(activeRoute()).toBe(project);
    expect(screen.getByRole("tab", { name: "Projeler" }).getAttribute("aria-selected")).toBe("true");
    expect(within(rail!).getByRole("button", { name: "Projeler" }).getAttribute("aria-current")).toBe("page");
  });

  it.each([0, 3])("does not restore a company-hidden Projects shortcut in search (menu revision %s)", async (revision) => {
    const { rail } = await setup({ hidden: true, revision });
    await waitFor(() => expect(within(rail!).queryByRole("button", { name: "Projeler" })).toBeNull());
    const { dialog } = searchFromWorkspace(rail!, "Projeler");
    expect(within(dialog).queryByRole("option")).toBeNull();
    expect(within(dialog).getByText("Eşleşen modül veya kayıt bulunamadı.")).toBeTruthy();
    expect(activeRoute()).toBe("customers");
  });

  it("uses the English catalog label and opens the same route by clicking its result", async () => {
    const { rail } = await setup({ locale: "en", role: "TenantAdmin" });
    expect(within(rail!).getByRole("button", { name: "Projects" })).toBeTruthy();
    const { dialog } = searchFromWorkspace(rail!, "Project", true);
    fireEvent.click(within(dialog).getByRole("option", { name: /^Projects/ }));
    expect(activeRoute()).toBe(project);
    expect(screen.getByRole("tab", { name: "Projects" })).toBeTruthy();
  });

  it("retains the company's existing rename without losing the standard group search term", async () => {
    const { rail } = await setup({ revision: 2, label: "Proje portföyü" });
    const { dialog, input } = searchFromWorkspace(rail!, "Projeler");
    expect(within(dialog).getByRole("option", { name: /^Proje portföyü\b/ })).toBeTruthy();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(activeRoute()).toBe(project);
    expect(screen.getByRole("tab", { name: "Proje portföyü" })).toBeTruthy();
  });
});

describe("Complete workspace menu search", () => {
  it.each([
    ["AI Asistan", "erp-assistant"], ["Hazır raporlar", "ready-reports"],
    ["Raf ve Konum Bazında Stok", "warehouse-location-report"],
    ["Kapasite yükleme", "manufacturing-capacity"], ["Banka Ekstreleri", "finance-statements"],
    ["İşyeri ve takvim", "hr-workplace-calendar"], ["Satış İadeleri", "sales-returns"],
    ["E-Ticaret", ""],
  ])("indexes supported secondary-menu items: %s", async (query, route) => {
    const { rail } = await setup();
    const { dialog, input } = searchFromWorkspace(rail!, query);
    if (!route) {
      expect(within(dialog).queryByRole("option")).toBeNull();
      return;
    }
    expect((await within(dialog).findAllByRole("option")).length).toBeGreaterThan(0);
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(activeRoute()).toBe(route));
  });

  it("does not leak a report from the built-in menu index when the authorized catalog excludes it", async () => {
    const { rail } = await setup({ withReports: false });
    const { dialog } = searchFromWorkspace(rail!, "Raf ve konum bazinda stok");
    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/reports/ready-catalog", expect.any(String), expect.any(Object)));
    expect(within(dialog).queryByRole("option")).toBeNull();
  });

  it("keeps restricted admin tools and record-only editor routes out of a normal user's list", async () => {
    const { rail } = await setup();
    const { dialog, input } = searchFromWorkspace(rail!, "İzin politikaları");
    for (const query of ["İzin politikaları", "Adres tanımları", "Personel görüntüleme", "Stok kartı görüntüleme", "Kredi geri ödemesi", "Form görünümü"]) {
      fireEvent.change(input, { target: { value: query } });
      expect(within(dialog).queryByRole("option")).toBeNull();
    }
  });

  it("finds permission-allowed low-code tools for an administrator", async () => {
    const { rail } = await setup({ role: "TenantAdmin" });
    const { dialog, input } = searchFromWorkspace(rail!, "Özel formlar");
    expect(within(dialog).getByRole("option", { name: /^Özel formlar/i })).toBeTruthy();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(activeRoute()).toBe("custom-forms");
  });

  it("provides all matching screens instead of silently cutting off after ten rows", async () => {
    const { rail } = await setup();
    const { dialog } = searchFromWorkspace(rail!, "Stok");
    expect(within(dialog).getAllByRole("option").length).toBeGreaterThan(10);
  });

  it("opens a built-in screen from the home inline search using the same catalog", async () => {
    await setup({ launch: true });
    const input = screen.getByRole("textbox", { name: "Ekran veya cari hesap ara" });
    fireEvent.change(input, { target: { value: "Projeler" } });
    fireEvent.click(within(screen.getByRole("listbox", { name: "Canlı arama sonuçları" })).getByRole("option", { name: /^Projeler/ }));
    expect(activeRoute()).toBe(project);
  });

  it("loads permitted activated modules even before going from home into the workbench", async () => {
    await setup({ launch: true, withModule: true });
    const input = screen.getByRole("textbox", { name: "Ekran veya cari hesap ara" });
    fireEvent.change(input, { target: { value: "Çalışmayan örnek modül" } });
    const results = screen.getByRole("listbox", { name: "Canlı arama sonuçları" });
    expect(within(results).queryByRole("option")).toBeNull();
    fireEvent.change(input, { target: { value: "Yetkili örnek modül" } });
    fireEvent.click(within(results).getByRole("option", { name: /^Yetkili örnek modül/ }));
    expect(activeRoute()).toBe("module:qa.ready:inventoryqa");
  });
});
