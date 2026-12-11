import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PlatformTenantProvisioningPage, { type PlatformTenantProvisioningPageProps } from "../PlatformTenantProvisioningPage";
import type { PlatformTenantSummary, ProvisioningStatus } from "./types";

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
  expect(screen.queryByRole("button", { name: /sil/i })).toBeNull();
  expect(await screen.findByText("Anka")).toBeTruthy();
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
