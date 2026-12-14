import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionBar } from "../../action-bar/ActionBar";
import { ActionBarSlotProvider } from "../../action-bar/ActionBarSlot";
import { CommandProvider } from "../../commands/CommandProvider";
import OperationalProjectsPage from "../../OperationalProjectsPage";
import { KeepAliveViews } from "../../WorkspaceComponents";

const { requests, fixture } = vi.hoisted(() => ({
  requests: [] as Array<{ url: string; method: string }>,
  fixture: { withOverdue: false },
}));
vi.mock("../../authApi", async (load) => ({
  ...(await load<typeof import("../../authApi")>()),
  authenticatedFetch: async (url: string, _token: string, init?: RequestInit) => {
    requests.push({ url, method: init?.method ?? "GET" });
    const item = { id: "a5000000-0000-4000-8002-000000000001", code: "PRJ-001", name: "Sentetik proje", status: "Active", currencyCode: "TRY", budgetAmount: 100,
      customerAccountId: null, startDate: null, endDate: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
      taskCount: 0, completedTaskCount: 0, overdueTaskCount: 0, allocatedHours: 0, actualHours: 0, nextTaskDate: null,
      timeEntryCount: 0, latestTimeEntryDate: null };
    const late = { ...item, id: "a5000000-0000-4000-8002-000000000002", code: "PRJ-002",
      name: "Geciken proje", taskCount: 2, overdueTaskCount: 1 };
    const items = fixture.withOverdue
      ? (new URLSearchParams(url.split("?")[1]).get("overdueOnly") === "true" ? [late] : [item, late])
      : [item];
    const result = url.startsWith("/api/projects?")
      ? { page: 1, pageSize: 100, total: items.length, items }
      : url.startsWith("/api/projects/dashboard-summary")
        ? { projectCount: 1, activeProjectCount: 1, taskCount: 0, completedTaskCount: 0, overdueTaskCount: 0, projectsEndingIn30Days: 0, timeEntryHours: 0, timeEntryCount: 0 }
        : url.startsWith("/api/screen-views/") ? { fields: [] } : [];
    return new Response(JSON.stringify(result), { status: 200, headers: { "Content-Type": "application/json" } });
  },
}));

afterEach(() => { cleanup(); requests.length = 0; fixture.withOverdue = false; });

describe("project commands in the list workspace", () => {
  it("docks one command bar below the project heading, with working filters and no workbook import", async () => {
    const token = "x." + btoa(JSON.stringify({ role: "TenantAdmin", sub: "synthetic-user", tenant_id: "synthetic-company" })).replace(/=+$/, "") + ".y";
    render(<CommandProvider><ActionBarSlotProvider breadcrumb={<span>Ana Sayfa / Projeler</span>}>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="projects" openKeys={["projects"]}>
        <OperationalProjectsPage token={token} />
      </KeepAliveViews>
    </ActionBarSlotProvider></CommandProvider>);
    await screen.findByText("PRJ-001", { selector: "td .op-project-code" });
    const grid = screen.getByRole("table", { name: "Proje listesi" });
    const columnNames = within(grid).getAllByRole("columnheader").map((header) => header.textContent);
    expect(columnNames.indexOf("Proje kodu") + 1).toBe(columnNames.indexOf("Proje adı"));
    const project = within(grid).getByRole("row", { name: /PRJ-001 Sentetik proje/ });
    expect(within(project).getByText("PRJ-001").closest("td")?.textContent).toBe("PRJ-001");
    expect(within(project).getByText("Sentetik proje").closest("td")?.textContent).toBe("Sentetik proje");
    Object.defineProperty(grid.closest(".advanced-grid-scroll")!, "scrollTo", { value: vi.fn() });
    fireEvent.click(within(grid).getByRole("button", { name: "Proje kodu" }));
    await waitFor(() => expect(requests.some(({ url }) => url.includes("sortBy=code&sortDirection=asc"))).toBe(true));
    await waitFor(() => expect(grid.closest("[inert]")).toBeNull());
    expect(document.querySelector(".list-v2-count")).toBeNull();
    expect(requests.some((request) => request.url.startsWith("/api/projects/dashboard-summary"))).toBe(false);
    const openProject = screen.getByRole("button", { name: "Satır işlemleri" });
    const opened = vi.fn();
    window.addEventListener("nexora:open-page", opened);
    try {
      fireEvent.click(openProject.closest("td")!);
      fireEvent.doubleClick(openProject.closest("td")!);
      fireEvent.doubleClick(openProject);
      expect(opened).not.toHaveBeenCalled();
      fireEvent.click(openProject);
      fireEvent.click(screen.getByRole("menuitem", { name: "Aç" }));
      expect(opened).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener("nexora:open-page", opened);
    }
    const header = screen.getByRole("heading", { name: /^Projeler$/ }).closest("header")!;
    expect(within(header).getByRole("searchbox", { name: "Ara" })).toBeTruthy();
    expect(within(header).queryByRole("button", { name: "Yeni proje" })).toBeNull();
    const actions = within(document.querySelector(".list-workspace-commands") as HTMLElement);
    const create = await actions.findByRole("button", { name: "Yeni proje" });
    expect(create.getAttribute("data-command")).toBe("new");
    expect(create.closest("[data-nx-action-bar-slot]")).toBeTruthy();
    const pager = within(document.querySelector(".list-workspace-pager") as HTMLElement);
    const refresh = pager.getByRole("button", { name: "Yenile" });
    expect(refresh.getAttribute("aria-keyshortcuts")).toBe("F5");
    const refreshCount = () => requests.filter(({ url }) => url.startsWith("/api/projects?")).length;
    const beforeRefresh = refreshCount();
    fireEvent.click(refresh);
    await waitFor(() => expect(refreshCount()).toBe(beforeRefresh + 1));
    await waitFor(() => expect(refresh.hasAttribute("disabled")).toBe(false));
    fireEvent.keyDown(window, { key: "F5" });
    await waitFor(() => expect(refreshCount()).toBe(beforeRefresh + 2));
    const filter = actions.getByRole("button", { name: "Filtre" });
    expect(actions.getAllByRole("button")[0]).toBe(filter);
    expect(filter.getAttribute("aria-keyshortcuts")).toBe("Ctrl+F");
    expect(filter.textContent).toBe("");
    expect(screen.getAllByRole("button", { name: "Filtre" })).toHaveLength(1);
    expect(filter.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(filter);
    await waitFor(() => expect(filter.getAttribute("aria-expanded")).toBe("false"));
    expect(screen.queryByRole("combobox", { name: "Durum" })).toBeNull();
    fireEvent.click(filter);
    await screen.findByRole("combobox", { name: "Durum" });
    expect(screen.getAllByRole("button", { name: /^Excel$/ })).toHaveLength(1);
    expect(actions.getByRole("button", { name: /^Excel$/ }).getAttribute("data-command")).toBe("export");
    fireEvent.click(actions.getByRole("button", { name: /^İşlemler$/ }));
    expect(await screen.findByText("CSV olarak dışa aktar", { exact: true })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Pivot görünümü" }));
    expect(document.querySelector(".advanced-grid-pivot")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Excel.*içe aktar/i })).toBeNull();
    expect(document.querySelector("input[type=file]")).toBeNull();
    fireEvent.click(create);
    await screen.findByRole("dialog", { name: /^Yeni proje$/ });
    await waitFor(() => expect(requests.every((request) => request.method === "GET")).toBe(true));
  });

  it("defaults to Hayır/all and keeps search, workspace state and reset coherent with Evet/overdue", async () => {
    fixture.withOverdue = true;
    const token = "x." + btoa(JSON.stringify({ role: "TenantAdmin", sub: "synthetic-user", tenant_id: "synthetic-company" })).replace(/=+$/, "") + ".y";
    const shell = (activeKey: string) => <CommandProvider><ActionBarSlotProvider breadcrumb={<span>Ana Sayfa / Projeler</span>}>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey={activeKey} openKeys={["projects", "other"]}>
        {activeKey === "projects" ? <OperationalProjectsPage token={token} /> : <p>Diğer sekme</p>}
      </KeepAliveViews>
    </ActionBarSlotProvider></CommandProvider>;
    const { rerender } = render(shell("projects"));
    const control = () => screen.getByRole("combobox", { name: "Yalnız geciken görevi olanlar" });
    const select = (label: string) => {
      fireEvent.click(control());
      fireEvent.click(within(screen.getByRole("listbox", { name: "Yalnız geciken görevi olanlar" })).getByRole("option", { name: label }));
    };
    const query = () => new URL(requests.filter(({ url }) => url.startsWith("/api/projects?")).at(-1)!.url, "https://local.test").searchParams;
    const reset = () => within(screen.getByRole("complementary", { name: "Filtre" })).getByRole<HTMLButtonElement>("button", { name: "Sıfırla" });
    await screen.findByText("PRJ-001", { selector: "td .op-project-code" });
    await screen.findByText("PRJ-002", { selector: "td .op-project-code" });
    const badge = () => screen.getByRole("button", { name: "Filtre" }).querySelector(".nx-filter-count-badge");
    expect(control().textContent).toBe("Hayır");
    expect(badge()).toBeNull();
    expect(reset().disabled).toBe(true);
    expect(query().get("overdueOnly")).toBe("false");

    const search = screen.getByRole("searchbox", { name: "Ara" });
    fireEvent.change(search, { target: { value: "proje" } });
    fireEvent.submit(search.closest("form")!);
    select("Evet");
    await waitFor(() => expect(screen.queryByText("PRJ-001", { selector: "td .op-project-code" })).toBeNull());
    expect(screen.getByText("PRJ-002", { selector: "td .op-project-code" })).toBeTruthy();
    expect(Object.fromEntries(query())).toMatchObject({ overdueOnly: "true", search: "proje", page: "1" });
    expect(reset().disabled).toBe(false);
    expect(badge()?.textContent).toBe("1");

    rerender(shell("other"));
    expect(screen.queryByRole("combobox", { name: "Yalnız geciken görevi olanlar" })).toBeNull();
    rerender(shell("projects"));
    expect(control().textContent).toBe("Evet");
    expect(badge()?.textContent).toBe("1");

    select("Hayır");
    await screen.findByText("PRJ-001", { selector: "td .op-project-code" });
    expect(screen.getByText("PRJ-002", { selector: "td .op-project-code" })).toBeTruthy();
    expect(Object.fromEntries(query())).toMatchObject({ overdueOnly: "false", search: "proje", page: "1" });
    expect(badge()).toBeNull();

    select("Evet");
    await waitFor(() => expect(query().get("overdueOnly")).toBe("true"));
    fireEvent.click(reset());
    await screen.findByText("PRJ-001", { selector: "td .op-project-code" });
    expect(control().textContent).toBe("Hayır");
    expect(reset().disabled).toBe(true);
    expect(Object.fromEntries(query())).toMatchObject({ overdueOnly: "false", page: "1" });
    expect(query().has("search")).toBe(false);
    expect(badge()).toBeNull();
    expect(requests.every(({ method }) => method === "GET")).toBe(true);
  });
});
