import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PlatformTenantProvisioningPage, { type PlatformTenantProvisioningPageProps } from "../PlatformTenantProvisioningPage";
import type { PlatformTenantSummary, ProvisioningStatus } from "./types";
import { ConfirmDialogHost } from "../confirmDialog";

afterEach(cleanup);

const companies: PlatformTenantSummary[] = [
  {
    id: "demo-1", name: "Anka", slug: "anka", isActive: true, baseCurrencyCode: "TRY",
    provisioningState: "Ready", licenseStatus: "Unlicensed", licenseTier: null, licenseExpiresAt: null,
  },
  {
    id: "demo-2", name: "Ufuk", slug: "ufuk", isActive: false, baseCurrencyCode: "USD",
    provisioningState: "Provisioning", licenseStatus: "Unlicensed", licenseTier: null, licenseExpiresAt: null,
  },
];

it("opens the searchable registered companies view and preserves an unfinished form", async () => {
  const api = vi.fn().mockResolvedValue(companies);
  render(<PlatformTenantProvisioningPage token="mock-token" api={api as PlatformTenantProvisioningPageProps["api"]} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Firma adı" }), { target: { value: "Örnek AŞ" } });
  expect(within(screen.getByRole("complementary", { name: "Kurulum özeti" })).getByText("Örnek AŞ")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Tanımlı firmalar" }));
  expect(screen.getByRole("heading", { level: 1, name: "Tanımlı firmalar" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Firma oluştur" })).toBeNull();
  expect(await screen.findByText("Anka")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Firmayı sil: Anka" })).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox", { name: "Tanımlı firmalarda ara" }), { target: { value: "ufu" } });
  expect(screen.queryByText("Anka")).toBeNull();
  expect(screen.getByText("Ufuk")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Yeni firma" }));
  expect((screen.getByRole("textbox", { name: "Firma adı" }) as HTMLInputElement).value).toBe("Örnek AŞ");
  expect(api).toHaveBeenCalledExactlyOnceWith("/api/platform/tenants", "mock-token");
});

it("submits the existing normalized payload and can retry a provisioning failure", async () => {
  const failed: ProvisioningStatus = {
    jobId: "mock-job", tenantId: "mock-tenant", status: "Failed", provisioningState: "Failed", attemptCount: 1,
    errorCode: "tenant_database_provisioning_failed", createdAt: "", updatedAt: "", completedAt: "",
    statusUrl: "/api/platform/tenants/mock-tenant/provisioning",
  };
  const completed: ProvisioningStatus = { ...failed, status: "Completed", provisioningState: "Ready", attemptCount: 2, errorCode: null };
  const api = vi.fn(async (_path: string, _token: string, request?: RequestInit) => {
    if (!request) return companies;
    return request.body ? failed : completed;
  });
  render(<PlatformTenantProvisioningPage token="mock-token" api={api as PlatformTenantProvisioningPageProps["api"]} />);
  for (const [label, value] of [
    ["Firma adı", " Örnek AŞ "], ["Firma kısa adı", " ORNEK "], ["Yönetici adı", " Demo "],
    ["Yönetici e-posta adresi", "DEMO@EXAMPLE.COM"],
  ]) {
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
  }
  fireEvent.change(screen.getByRole("combobox", { name: "Sektör profili" }), { target: { value: "service" } });
  fireEvent.click(screen.getByRole("button", { name: "Firma oluştur" }));
  const retryButton = await screen.findByRole("button", { name: "Yeniden dene" });
  const write = api.mock.calls.find(([, , request]) => request?.body)!;
  expect(write.slice(0, 2)).toEqual(["/api/platform/tenants", "mock-token"]);
  expect(write[2]?.method).toBe("POST");
  expect(write[2]?.headers).toEqual({ "Idempotency-Key": expect.any(String) });
  expect(JSON.parse(String(write[2]?.body))).toEqual({
    name: "Örnek AŞ", slug: "ornek", baseCurrencyCode: "TRY",
    adminEmail: "demo@example.com", adminDisplayName: "Demo", sectorProfile: "service",
  });
  fireEvent.click(retryButton);
  expect(await screen.findByRole("heading", { name: "Firma hazır" })).toBeTruthy();
  expect(api).toHaveBeenCalledWith(failed.statusUrl + "/retry", "mock-token", { method: "POST" });
  expect(screen.getByText("Kullanıma açılış").parentElement?.getAttribute("aria-current")).toBe("step");
});

it("only archives the row whose short name was entered, then supports explicit restoration", async () => {
  let isArchived = false;
  const api = vi.fn(async (path: string, _token: string, init?: RequestInit) => {
    const first = companies[0];
    if (path === "/api/platform/tenants") return isArchived ? companies.slice(1) : companies;
    if (path === "/api/platform/tenants?archived=true") return isArchived ? [{ ...first, isActive: false, archivedAt: "2026-12-11T00:00:00Z" }] : [];
    if (path.endsWith("/lifecycle-preview")) return {
      ...first, action: isArchived ? "restore" : "archive", confirmationToken: isArchived ? "restore-proof" : "archive-proof", blockers: [],
    };
    if (path === "/api/platform/tenants/demo-1/archive" && init?.method === "POST") { isArchived = true; return { id: first.id }; }
    if (path === "/api/platform/tenants/demo-1/restore" && init?.method === "POST") { isArchived = false; return { id: first.id }; }
    throw new Error("Unexpected request: " + path);
  });
  render(<><PlatformTenantProvisioningPage token="mock-token" api={api as PlatformTenantProvisioningPageProps["api"]} /><ConfirmDialogHost /></>);
  fireEvent.click(screen.getByRole("button", { name: "Tanımlı firmalar" }));
  fireEvent.click(await screen.findByRole("button", { name: "Firmayı sil: Anka" }));
  let confirm = await screen.findByRole("alertdialog", { name: "Firmayı sil" });
  expect(within(confirm).getByText(/Veriler kalıcı olarak silinmez/)).toBeTruthy();
  const input = within(confirm).getByRole("textbox");
  const button = within(confirm).getByRole("button", { name: "Sil ve arşivle" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.change(input, { target: { value: "ufuk" } });
  expect(button.disabled).toBe(true);
  expect(api.mock.calls.filter(([, , init]) => init?.method === "POST")).toHaveLength(0);
  fireEvent.change(input, { target: { value: "anka" } });
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  expect(await screen.findByText(/Anka arşivlendi/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Firmayı sil: Anka" })).toBeNull();
  expect(await screen.findByRole("button", { name: "Firmayı sil: Ufuk" })).toBeTruthy();
  const writes = () => api.mock.calls.filter(([, , init]) => init?.method === "POST");
  expect(writes()[0][0]).toBe("/api/platform/tenants/demo-1/archive");
  expect(JSON.parse(String(writes()[0][2]?.body))).toEqual({ confirmationToken: "archive-proof", typedSlug: "anka" });

  fireEvent.click(screen.getByRole("button", { name: "Arşivlenen firmalar" }));
  fireEvent.click(await screen.findByRole("button", { name: "Geri yükle: Anka" }));
  confirm = await screen.findByRole("alertdialog", { name: "Firmayı geri yükle" });
  fireEvent.change(within(confirm).getByRole("textbox"), { target: { value: "anka" } });
  fireEvent.click(within(confirm).getByRole("button", { name: "Geri yükle" }));
  expect(await screen.findByText("Anka geri yüklendi.")).toBeTruthy();
  expect(await screen.findByText("Arşivlenen firma yok.")).toBeTruthy();
  expect(writes()).toHaveLength(2);
  expect(writes()[1][0]).toBe("/api/platform/tenants/demo-1/restore");
  expect(JSON.parse(String(writes()[1][2]?.body))).toEqual({ confirmationToken: "restore-proof", typedSlug: "anka" });
});

it("does not offer confirmation when the fresh server preview says provisioning is active", async () => {
  const api = vi.fn(async (path: string, _token: string, _init?: RequestInit) => path.endsWith("/lifecycle-preview")
    ? { ...companies[1], action: "archive", confirmationToken: null, blockers: ["provisioning_in_progress"] }
    : companies);
  render(<><PlatformTenantProvisioningPage token="mock-token" api={api as PlatformTenantProvisioningPageProps["api"]} /><ConfirmDialogHost /></>);
  fireEvent.click(screen.getByRole("button", { name: "Tanımlı firmalar" }));
  fireEvent.click(await screen.findByRole("button", { name: "Firmayı sil: Ufuk" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Firma hazırlığı sürüyor.");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(api.mock.calls.filter(([, , init]) => init?.method === "POST")).toHaveLength(0);
});
