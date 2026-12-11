import { useRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationMenu } from "./NotificationMenu";
import { ModuleLauncher } from "./ModuleLauncherPage";
import { api } from "./erpApi";
import type { GlobalSearchResult } from "./WorkspaceComponents";

vi.mock("./erpApi", () => ({ api: vi.fn() }));
vi.mock("./LauncherAgendaPanel", () => ({ LauncherAgendaPanel: () => null }));
vi.mock("./LauncherAssistantWidget", () => ({ LauncherAssistantWidget: () => null }));
vi.mock("./LauncherBackgroundPicker", () => ({ LauncherBackgroundPicker: () => null }));

const mockApi = vi.mocked(api);
const empty = { items: [], expiringCount: 0, expiredCount: 0 };
const summary = {
  items: [{ id: "expiry-test", facilityCode: "KL-1", code: "TEM-1", amount: 1250, currencyCode: "TRY", expiryDate: "2026-12-20", alert: "Expiring" }],
  expiringCount: 1,
  expiredCount: 0,
};
const noop = () => {};
const tenant = { id: "demo", slug: "demo", name: "Demo", role: "TenantAdmin" };
const credit = { page: "finance-credit-facilities", label: "Krediler & Finansman", description: "Finans" };

function Launcher({ openResult }: { openResult: (value: GlobalSearchResult) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  return <ModuleLauncher tenant={tenant} token="synthetic-token" tenants={[tenant]} canDefineCompany={false}
    actionError="" onSelectTenant={noop} onDefineCompany={noop} userInitial="D" locale="tr" query="" results={[]}
    allItems={[credit]} quickLinks={[]} activeIndex={0} inputRef={inputRef} theme="light"
    onLocaleChange={noop} onThemeToggle={noop} onQueryChange={noop} onMoveActiveIndex={noop} onOpenResult={openResult}
    onShowModules={noop} editMode={false} quickMenuPageIds={[]} onToggleEditMode={noop} onToggleQuickLink={noop}
    onSignOut={noop} onOpenSettings={noop} loadSummary={() => new Promise<never>(() => {})}
    loadExchangeRates={async () => []} loadFinancialAccounts={async () => []} />;
}

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockResolvedValue(empty);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No external network in tests")));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ERP notification menu", () => {
  it("opens the working workspace alerts menu directly from the home bell", async () => {
    const openResult = vi.fn();
    mockApi.mockResolvedValue(summary);
    render(<Launcher openResult={openResult} />);
    const bell = await screen.findByRole("button", { name: "Bildirimler (1)" });
    expect(bell.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(bell);
    const dialog = screen.getByRole("dialog", { name: "Bildirimler" });
    expect(bell.getAttribute("aria-controls")).toBe(dialog.id);
    expect((await within(dialog).findByText("TEM-1 · KL-1")).textContent).toBe("TEM-1 · KL-1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Krediler ve finansmanı aç" }));
    expect(openResult).toHaveBeenCalledWith(credit);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the genuine empty result without a badge and restores focus on Escape", async () => {
    render(<NotificationMenu locale="tr" token="synthetic" launcher />);
    const bell = screen.getByRole("button", { name: "Bildirimler" });
    fireEvent.click(bell);
    const panel = screen.getByRole("dialog", { name: "Bildirimler" });
    expect(document.activeElement).toBe(panel);
    expect(await within(panel).findByText("Etkin vade uyarısı yok.")).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Krediler ve finansmanı aç" })).toBeNull();
    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(bell);
  });

  it("shows a loading error rather than an empty list and closes on outside click", async () => {
    mockApi.mockRejectedValue(new Error("Test connection unavailable"));
    render(<><NotificationMenu locale="en" token="synthetic" /><button>Outside</button></>);
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Test connection unavailable");
    expect(screen.queryByText("No active expiry alerts.")).toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("dismisses only the selected alert through the existing service", async () => {
    mockApi.mockImplementation(async (path) => path.endsWith("/dismiss") ? undefined : summary);
    render(<NotificationMenu locale="tr" token="synthetic" />);
    fireEvent.click(await screen.findByRole("button", { name: "Bildirimler (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "TEM-1 uyarısını kapat" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Bildirimler" })).toBeTruthy());
    expect(mockApi).toHaveBeenCalledWith("/api/finance/credit-facilities/securities/expiry-test/alerts/Expiring/dismiss", "synthetic", { method: "POST" });
    expect(screen.queryByText("TEM-1 · KL-1")).toBeNull();
  });
});