import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionBar } from "./action-bar/ActionBar";
import { ActionBarSlotProvider } from "./action-bar/ActionBarSlot";
import { CommandProvider } from "./commands/CommandProvider";
import ManufacturingOperationsPage from "./ManufacturingOperationsPage";
import { KeepAliveViews } from "./WorkspaceComponents";

const calls: { url: string; method: string }[] = [];
const base = {
  id: "queue-1", orderId: "oid-1", orderCode: "QA-001", orderStatus: "Released",
  productCode: "MM-QA", productName: "Yapay dolum makinesi", plannedQuantity: 1,
  sequence: 10, workCenterId: "ctr-1", workCenterCode: "IM-QA", workCenterName: "Yapay Montaj",
  status: "Planned", scheduledStartDate: "2026-12-18", scheduledEndDate: "2026-12-18",
  scheduledStartMinuteOfDay: 480, scheduledEndMinuteOfDay: 520,
  setupMinutes: 20, runMinutes: 20, actualSetupMinutes: null, actualRunMinutes: null,
  startedAt: null, completedAt: null, operatorName: null,
  canStart: false, canComplete: false, startBlockedReason: "Önceki operasyon tamamlanmadı",
};
const center = { id: "ctr-1", code: "IM-QA", name: "Yapay Montaj" };
function harness() {
  const onNavigate = vi.fn();
  render(<CommandProvider><ActionBarSlotProvider>
    <ActionBar locale="tr" />
    <KeepAliveViews activeKey="manufacturing-operations" openKeys={["manufacturing-operations"]}>
      <ManufacturingOperationsPage token="queue-fixture" onNavigate={onNavigate} />
    </KeepAliveViews>
  </ActionBarSlotProvider></CommandProvider>);
  return onNavigate;
}

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET" });
    const request = new URL(url, "https://fixture.invalid");
    const status = request.searchParams.get("status");
    const data = request.pathname.endsWith("/work-centers") ? [center]
      : request.pathname.endsWith("/operators") ? []
      : status === "Completed" ? [] : [base];
    return Promise.resolve(new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } }));
  }));
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Operation queue standard workspace", () => {
  it("keeps one command row and one footer with no summary cards in the native list", async () => {
    const onNavigate = harness();
    const order = await screen.findByRole("button", { name: "QA-001" });
    const grid = screen.getByRole("table", { name: "Operasyon kuyruğu kayıtları" });
    const workspace = grid.closest(".list-workspace")!;
    const toolbar = workspace.querySelector(".list-workspace-commands")! as HTMLElement;
    expect(workspace.querySelectorAll(".list-workspace-commands")).toHaveLength(1);
    expect(toolbar.querySelectorAll(".advanced-grid-toolbar")).toHaveLength(1);
    expect(within(toolbar).getByRole("button", { name: "Yenile" })).toBeTruthy();
    expect(workspace.querySelectorAll(".tenant-page-pager")).toHaveLength(1);
    expect(document.querySelector(".nx-summary-row")).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Başlat" }).disabled).toBe(true);
    fireEvent.click(order);
    expect(onNavigate).toHaveBeenCalledWith("manufacturing-orders");
    expect(calls.every(call => call.method === "GET")).toBe(true);
  });

  it("preserves local search, remote filter parameters, reset, and the actual reload", async () => {
    harness();
    await screen.findByRole("button", { name: "QA-001" });
    const count = calls.length;
    const search = screen.getByRole("searchbox", { name: "Kuyrukta ara" });
    fireEvent.change(search, { target: { value: "bulunmayan" } });
    expect(screen.queryByRole("button", { name: "QA-001" })).toBeNull();
    expect(calls).toHaveLength(count);
    const filters = screen.getByRole("group", { name: "Operasyon kuyruğu süzgeçleri" });
    fireEvent.change(within(filters).getByLabelText("İş merkezi"), { target: { value: "ctr-1" } });
    fireEvent.change(within(filters).getByLabelText("Durum"), { target: { value: "Completed" } });
    await waitFor(() => expect(calls.at(-1)?.url).toMatch(/workCenterId=ctr-1&status=Completed/));
    fireEvent.click(within(screen.getByRole("complementary", { name: "Filtreler" })).getByRole("button", { name: "Sıfırla" }));
    await screen.findByRole("button", { name: "QA-001" });
    expect((search as HTMLInputElement).value).toBe("");
    expect(calls.at(-1)?.url).not.toMatch(/workCenterId|status=/);
    const resetCount = calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Yenile" }));
    await waitFor(() => expect(calls).toHaveLength(resetCount + 1));
    expect(calls.every(call => call.method === "GET")).toBe(true);
  });
});

