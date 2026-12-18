import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeepAliveViews } from "../../WorkspaceComponents";
import { CommandProvider } from "../../commands/CommandProvider";
import { setPageParams } from "../../pageNavigation";
import { WORK_CENTER_LIST_API, WORK_CENTER_VIEW } from "../workCenterView";
import WorkCenterReadOnlyPage from "./WorkCenterReadOnlyPage";

const { fetchAuth } = vi.hoisted(() => ({ fetchAuth: vi.fn() }));
vi.mock("../../authApi", () => ({ authenticatedFetch: fetchAuth }));
const A = "55555555-0000-4000-8000-000000000011";
const B = "55555555-0000-4000-8000-000000000012";
const sample = (id: string, name: string) => ({ id, name, code: id === A ? "IM-A" : "IM-B", isActive: true,
  capacityMinutesPerDay: 480, laborCostPerHourBase: 390, overheadCostPerHourBase: 180,
  workingDaysMask: 62, shiftStartMinuteOfDay: 480, shiftEndMinuteOfDay: 960 });
const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const host = (token: string) => <CommandProvider><KeepAliveViews activeKey={WORK_CENTER_VIEW} openKeys={[WORK_CENTER_VIEW]}>
  <WorkCenterReadOnlyPage token={token} navigate={() => {}} />
</KeepAliveViews></CommandProvider>;
afterEach(() => { cleanup(); setPageParams(WORK_CENTER_VIEW, {}); fetchAuth.mockReset(); });

describe("work center read-only workspace", () => {
  it("reads the exact selected ID through the existing GET and renders no editable controls", async () => {
    setPageParams(WORK_CENTER_VIEW, { id: A });
    fetchAuth.mockResolvedValue(respond([sample(B, "Diğer iş merkezi"), sample(A, "Seçili montaj hücresi")]));
    render(host("t"));
    expect(await screen.findByRole("heading", { name: "İş Merkezi Görüntüleme", level: 1 })).toBeTruthy();
    expect(await screen.findByText("Seçili montaj hücresi")).toBeTruthy();
    expect(screen.queryByText("Diğer iş merkezi")).toBeNull();
    for (const label of ["480 dk", "570,00", "4.560,00", "08:00 – 16:00", "Salt okunur"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Kaydet" })).toBeNull();
    expect(fetchAuth.mock.calls).toHaveLength(1);
    expect(fetchAuth.mock.calls[0]?.[0]).toBe(WORK_CENTER_LIST_API);
    expect(fetchAuth.mock.calls[0]?.[2]?.method).toBeUndefined();
  });
  it("does not fall back to a different record and distinguishes denial from a missing record", async () => {
    setPageParams(WORK_CENTER_VIEW, { id: A });
    fetchAuth.mockResolvedValueOnce(respond([sample(B, "Diğer iş merkezi")])).mockResolvedValueOnce(respond({}, 403));
    const page = render(host("tenant-1"));
    expect(await screen.findByText(/artık listede yer almıyor/)).toBeTruthy();
    expect(screen.queryByText("Diğer iş merkezi")).toBeNull();
    page.rerender(host("tenant-2"));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "İş merkezini görüntüleme yetkiniz yok.");
  });
  it("ignores an obsolete response and does not read an invalid record ID", async () => {
    let resolveOld: ((value: Response) => void) | undefined;
    setPageParams(WORK_CENTER_VIEW, { id: A });
    fetchAuth.mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveOld = resolve; })).mockResolvedValueOnce(respond([sample(B, "Güncel kayıt")]));
    const page = render(host("old"));
    expect(await screen.findByText("İş merkezi yükleniyor…")).toBeTruthy();
    act(() => { setPageParams(WORK_CENTER_VIEW, { id: B }); page.rerender(host("new")); });
    await screen.findByText("Güncel kayıt");
    await act(async () => { resolveOld?.(respond([sample(A, "Gecikmiş kayıt")])); });
    await waitFor(() => expect(screen.queryByText("Gecikmiş kayıt")).toBeNull());
    expect(fetchAuth.mock.calls[0]?.[2]?.signal.aborted).toBe(true);
    act(() => { setPageParams(WORK_CENTER_VIEW, { id: "invalid" }); });
    expect(await screen.findByText(/görüntülenecek kaydı seçin/)).toBeTruthy();
    expect(fetchAuth.mock.calls).toHaveLength(2);
  });
});
