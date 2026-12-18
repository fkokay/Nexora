import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CommandProvider } from "../commands/CommandProvider";
import { KeepAliveViews } from "../WorkspaceComponents";
import { api } from "../erpApi";
import { OPEN_PAGE_EVENT, pageParamsOf, setPageParams, type WorkspaceOpenRequest } from "../pageNavigation";
import EmployeeProfileView from "./EmployeeProfileView";
import { EMPLOYEE_LEAVE_DRAFT } from "./employeeProfile";

vi.mock("../erpApi", () => ({ api: vi.fn() }));
const call = vi.mocked(api);
const ID = "11111111-0000-4000-8000-000000000001", OTHER = "22222222-0000-4000-8000-000000000001";
const employee = { id: ID, personnelCode: "PER-ÖR-014", fullName: "Selin Ilgın", department: "Üretim Planlama",
  jobTitle: "Üretim Planlama Uzmanı", employmentCategory: "Tam zamanlı", status: "Active", hireDate: "2026-11-02" };
const base = "/api/hr/employees/" + ID;
const synthetic = {
  employeeId: ID,
  access: { leaveHistory: true, createLeaveDraft: true, assetAssignments: true, finalizedPayroll: true, editEmployee: true },
  annualLeave: { available: false, remainingDays: null }, employeeDebt: { available: false, amount: null, currencyCode: null },
  assetAssignments: [{ id: "asset-1", assetCode: "ZM-021", assetName: "Dizüstü bilgisayar", assignedAt: "2026-11-04", status: "Assigned" }],
  finalizedPayroll: [{ periodStart: "2026-11-01", periodEnd: "2026-11-30", netPay: 38750, currencyCode: "TRY" }],
};
const line = { id: "leave-1", employeeId: ID, leaveType: "Excuse", startDate: "2026-11-24", endDate: "2026-11-25", requestedDays: 2, status: "Approved" };
const wait = { timeout: 15000 };
function fixture({ profile = synthetic, employeeOverride = employee, leave = [line] }: {
  profile?: unknown; employeeOverride?: unknown; leave?: unknown[];
} = {}) {
  call.mockImplementation(async (url, _token, init) => {
    if (init?.method && init.method !== "GET") throw new Error("Unexpected write " + url);
    if (url === base) return employeeOverride as never;
    if (url === base + "/profile-overview") return profile as never;
    if (url.startsWith("/api/hr/leave-requests?")) return { items: leave, totalCount: leave.length } as never;
    throw new Error("Unexpected read " + url);
  });
}
const renderView = (editorOpen = false) => render(<EmployeeProfileView employeeId={ID} token="test" locale="tr" editorOpen={editorOpen} leavePageEnabled />);
afterEach(() => { cleanup(); vi.resetAllMocks(); setPageParams("hr-employee-create", {}); setPageParams("hr-leave-requests", {}); });

it("shows only verified employee assets and finalized net payroll with no payment or debt claim", async () => {
  fixture();
  renderView();
  expect(await screen.findByRole("heading", { name: "Selin Ilgın" }, wait)).toBeTruthy();
  const assets = await screen.findByRole("table", { name: "Zimmetler" }, wait);
  await waitFor(() => expect(within(assets).getByText("ZM-021")).toBeTruthy(), wait);
  expect(within(screen.getByRole("table", { name: "Maaş Hareketleri" })).getByText("38.750,00 TL")).toBeTruthy();
  expect(screen.getByText("Kesinleşti")).toBeTruthy();
  expect(screen.getByText(/ödeme yapıldığını göstermez/)).toBeTruthy();
  expect(screen.queryByRole("tab", { name: "Personel Borçları" })).toBeNull();
  expect(screen.queryByText(/Açık borç/)).toBeNull();
  expect(call.mock.calls.some(([url]) => url.includes("/leave-requests"))).toBe(false);
});

it("loads exact employee only on keyboard activation of Leave, uses dash balance, and opens a draft without writing", async () => {
  fixture();
  const action = vi.fn();
  window.addEventListener(OPEN_PAGE_EVENT, action);
  try {
    renderView();
    const general = await screen.findByRole("tab", { name: "Genel Bakış" }, wait);
    general.focus();
    fireEvent.keyDown(general, { key: "ArrowRight" });
    await screen.findByText("Mazeret izni", {}, wait);
    expect(screen.getByRole("tab", { name: "İzinler" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText(/Doğrulanmış bakiye bulunamadı/)).toBeTruthy();
    expect(screen.getByText("2 gün")).toBeTruthy();
    expect(call.mock.calls.some(([url]) => url === "/api/hr/leave-requests?employeeId=" + ID + "&page=1&pageSize=25")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "İzin Talebi Oluştur" }));
    expect((action.mock.calls[0][0] as CustomEvent<WorkspaceOpenRequest>).detail).toMatchObject({ page: "hr-leave-requests", params: { [EMPLOYEE_LEAVE_DRAFT]: ID }, replace: false });
    expect(call.mock.calls.filter(([, , init]) => init?.method && init.method !== "GET")).toEqual([]);
  } finally { window.removeEventListener(OPEN_PAGE_EVENT, action); }
});

it("does not render data leaked in an unpermitted section, and does not read leave", async () => {
  fixture({ profile: { ...synthetic, access: {}, employeeDebt: { available: true, amount: 700, currencyCode: "TRY" } } });
  renderView();
  await screen.findByRole("heading", { name: "Selin Ilgın" }, wait);
  await waitFor(() => expect(call.mock.calls.some(([url]) => url.endsWith("/profile-overview"))).toBe(true), wait);
  expect(screen.queryByText("ZM-021")).toBeNull();
  expect(screen.queryByText("38.750,00 TL")).toBeNull();
  expect(screen.queryByRole("tab", { name: "Personel Borçları" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Düzenle" })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "İzinler" }));
  expect(screen.queryByRole("button", { name: "İzin Talebi Oluştur" })).toBeNull();
  expect(call.mock.calls.some(([url]) => url.includes("/leave-requests"))).toBe(false);
});

it("keeps authorized empty and unavailable panels distinct and focuses the selected detail tab", async () => {
  fixture({ profile: { ...synthetic, access: { ...synthetic.access, finalizedPayroll: false }, assetAssignments: [] } });
  renderView();
  await screen.findByText("Zimmet kaydı bulunamadı.", {}, wait);
  expect(screen.getByText("Bordro bilgisi görüntülenemiyor.")).toBeTruthy();
  expect(screen.queryByText("38.750,00 TL")).toBeNull();
  const assetsCard = screen.getByRole("table", { name: "Zimmetler" }).closest("section")!;
  fireEvent.click(within(assetsCard).getByRole("button", { name: "Tümünü gör" }));
  const selected = screen.getByRole("tab", { name: "Zimmetler" });
  expect(selected.getAttribute("aria-selected")).toBe("true");
  expect(document.activeElement).toBe(selected);
  expect(screen.getByRole("tabpanel", { name: "Zimmetler" })).toBeTruthy();
});

it("keeps the extra debt tab and its amount conditional on verified delegated access", async () => {
  fixture({ profile: { ...synthetic, access: { ...synthetic.access, employeeDebt: true },
    employeeDebt: { available: true, amount: 700, currencyCode: "TRY" } } });
  renderView();
  const link = await screen.findByRole("button", { name: "Borç ayrıntıları" }, wait);
  expect(screen.getByText("700,00 TL")).toBeTruthy();
  fireEvent.click(link);
  expect(within(screen.getByRole("tabpanel", { name: "Personel Borçları" })).getByText("700,00 TL")).toBeTruthy();
});

it("reloads profile access and exposes an overview read failure rather than empty data", async () => {
  fixture();
  renderView();
  await screen.findByText("38.750,00 TL", {}, wait);
  call.mockImplementation(async url => {
    if (url === base) return employee as never;
    throw new Error("Unavailable");
  });
  fireEvent.click(screen.getByRole("button", { name: "Yenile" }));
  await screen.findByText("Ek personel bilgileri şu anda görüntülenemiyor.", {}, wait);
  expect(screen.queryByText("38.750,00 TL")).toBeNull();
  expect(screen.queryByText("Zimmet kaydı bulunamadı.")).toBeNull();
  expect(screen.queryByRole("button", { name: "Düzenle" })).toBeNull();
  expect(call.mock.calls.filter(([url]) => url === base)).toHaveLength(2);
});

it("refreshes by F5 only while that profile tab owns the workspace and no dialog is open", async () => {
  fixture();
  const tree = (activeKey: string, modal: boolean) => <CommandProvider>
    <KeepAliveViews activeKey={activeKey} openKeys={["profile", "other"]}>
      {activeKey === "profile" ? <EmployeeProfileView employeeId={ID} token="test" locale="tr" editorOpen={false} leavePageEnabled /> : <span>Başka sekme</span>}
    </KeepAliveViews>
    <dialog open={modal} />
  </CommandProvider>;
  const reads = () => call.mock.calls.filter(([url]) => url === base).length;
  const { rerender } = render(tree("profile", false));
  await screen.findByText("38.750,00 TL", {}, wait);
  fireEvent.keyDown(document.body, { key: "F5" });
  await waitFor(() => expect(reads()).toBe(2), wait);
  await screen.findByText("38.750,00 TL", {}, wait);
  rerender(tree("profile", true));
  fireEvent.keyDown(document.body, { key: "F5" });
  expect(reads()).toBe(2);
  rerender(tree("other", false));
  fireEvent.keyDown(document.body, { key: "F5" });
  expect(reads()).toBe(2);
});

it("fails closed on mismatched employee identity and never queries another surface", async () => {
  fixture({ employeeOverride: { ...employee, id: OTHER } });
  renderView();
  expect(await screen.findByRole("alert", {}, wait)).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Selin Ilgın" })).toBeNull();
  expect(call.mock.calls.map(([url]) => url)).toEqual([base]);
});

it("never renders an unexpected employee’s leave and retains an existing edit tab", async () => {
  fixture({ leave: [{ ...line, employeeId: OTHER }] });
  setPageParams("hr-employee-create", { employeeId: OTHER });
  renderView(true);
  fireEvent.click(await screen.findByRole("button", { name: "Düzenle" }, wait));
  expect(pageParamsOf("hr-employee-create")).toEqual({ employeeId: OTHER });
  fireEvent.click(screen.getByRole("tab", { name: "İzinler" }));
  expect(await screen.findByText("İzin geçmişi alınamadı.", {}, wait)).toBeTruthy();
  expect(screen.queryByText("Mazeret izni")).toBeNull();
});
