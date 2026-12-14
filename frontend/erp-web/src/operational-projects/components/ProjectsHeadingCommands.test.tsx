import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionBar } from "../../action-bar/ActionBar";
import { ActionBarSlotProvider } from "../../action-bar/ActionBarSlot";
import { CommandProvider } from "../../commands/CommandProvider";
import OperationalProjectsPage from "../../OperationalProjectsPage";
import { KeepAliveViews } from "../../WorkspaceComponents";

const requests = vi.hoisted(() => [] as Array<{ url: string; method: string }>);
vi.mock("../../authApi", async (load) => ({
  ...(await load<typeof import("../../authApi")>()),
  authenticatedFetch: async (url: string, _token: string, init?: RequestInit) => {
    requests.push({ url, method: init?.method ?? "GET" });
    const item = { id: "a5000000-0000-4000-8002-000000000001", code: "PRJ-001", name: "Sentetik proje", status: "Active", currencyCode: "TRY", budgetAmount: 100,
      customerAccountId: null, startDate: null, endDate: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
      taskCount: 0, completedTaskCount: 0, overdueTaskCount: 0, allocatedHours: 0, actualHours: 0, nextTaskDate: null,
      timeEntryCount: 0, latestTimeEntryDate: null };
    const result = url.startsWith("/api/projects?")
      ? { page: 1, pageSize: 100, total: 1, items: [item] }
      : url.startsWith("/api/projects/dashboard-summary")
        ? { projectCount: 1, activeProjectCount: 1, taskCount: 0, completedTaskCount: 0, overdueTaskCount: 0, projectsEndingIn30Days: 0, timeEntryHours: 0, timeEntryCount: 0 }
        : url.startsWith("/api/screen-views/") ? { fields: [] } : [];
    return new Response(JSON.stringify(result), { status: 200, headers: { "Content-Type": "application/json" } });
  },
}));

afterEach(() => { cleanup(); requests.length = 0; });

describe("project commands in the list workspace", () => {
  it("docks one command bar below the project heading, with working filters and no workbook import", async () => {
    const token = "x." + btoa(JSON.stringify({ role: "TenantAdmin", sub: "synthetic-user", tenant_id: "synthetic-company" })).replace(/=+$/, "") + ".y";
    render(<CommandProvider><ActionBarSlotProvider breadcrumb={<span>Ana Sayfa / Projeler</span>}>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="projects" openKeys={["projects"]}>
        <OperationalProjectsPage token={token} />
      </KeepAliveViews>
    </ActionBarSlotProvider></CommandProvider>);
    await screen.findByText("PRJ-001", { selector: "small" });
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
});
