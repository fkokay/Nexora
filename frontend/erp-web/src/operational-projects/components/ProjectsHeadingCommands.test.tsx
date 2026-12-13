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
    const item = { id: "p1", code: "PRJ-001", name: "Sentetik proje", status: "Active", currencyCode: "TRY", budgetAmount: 100,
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

describe("project commands in the workspace heading", () => {
  it("portals the common commands into the project header with one Excel, a CSV menu option, and New project", async () => {
    const token = "x." + btoa(JSON.stringify({ role: "TenantAdmin", sub: "synthetic-user", tenant_id: "synthetic-company" })).replace(/=+$/, "") + ".y";
    render(<CommandProvider><ActionBarSlotProvider breadcrumb={<span>Ana Sayfa / Projeler</span>}>
      <ActionBar locale="tr" />
      <KeepAliveViews activeKey="projects" openKeys={["projects"]}>
        <OperationalProjectsPage token={token} />
      </KeepAliveViews>
    </ActionBarSlotProvider></CommandProvider>);
    await screen.findByText("PRJ-001", { selector: "small" });
    const header = screen.getByRole("heading", { name: "Projeler", exact: true }).closest("header")!;
    const actions = within(header);
    const create = await actions.findByRole("button", { name: "Yeni proje" });
    expect(create.getAttribute("data-command")).toBe("new");
    expect(create.closest("[data-nx-action-bar-slot]")).toBeTruthy();
    expect(actions.getByRole("button", { name: "Yenile" }).getAttribute("data-command")).toBe("refresh");
    expect(actions.getByRole("button", { name: "Filtre" }).getAttribute("data-command")).toBe("filter");
    expect(screen.getAllByRole("button", { name: "Excel", exact: true })).toHaveLength(1);
    expect(actions.getByRole("button", { name: "Excel", exact: true }).getAttribute("data-command")).toBe("export");
    fireEvent.click(actions.getByRole("button", { name: "İşlemler", exact: true }));
    expect(await screen.findByText("CSV olarak dışa aktar", { exact: true })).toBeTruthy();
    fireEvent.click(create);
    await screen.findByRole("dialog", { name: "Yeni proje", exact: true });
    await waitFor(() => expect(requests.every((request) => request.method === "GET")).toBe(true));
  });
});
