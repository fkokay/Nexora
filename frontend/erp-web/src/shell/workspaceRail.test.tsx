import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceRail } from "../WorkspaceShellPage";

vi.mock("../erpApi", async (load) => ({
  ...await load<typeof import("../erpApi")>(),
  api: vi.fn().mockResolvedValue({ revision: 1, orderedPageIds: [], hiddenPageIds: [] }),
}));
vi.mock("../TenantCustomMenuNavigation", () => ({ TenantCustomMenuNavigation: () => null }));

afterEach(() => {
  cleanup();
  localStorage.removeItem("nexora.workspace-menu");
});

function show(role = "TenantAdmin") {
  const onNavigate = vi.fn();
  const props = {
    page: "customers", locale: "tr" as const, token: "synthetic", role,
    hiddenPages: new Set(["customer-aging-report"]), pageLabels: [],
    activatedModuleMenuItems: [], onSelectModule: vi.fn(), onNavigate,
  };
  return { ...render(<WorkspaceRail {...props} />), onNavigate };
}

describe("workspace rail", () => {
  it("expands inside the same panel and preserves the origin of a shared page", () => {
    const { onNavigate } = show();
    fireEvent.click(screen.getByRole("button", { name: "Cari" }), { detail: 1 });
    const menu = screen.getByRole("navigation", { name: "Cari Hesaplar" });
    expect(within(menu).queryByRole("button", { name: /yaşlandırma/i })).toBeNull();
    expect(onNavigate).not.toHaveBeenCalled();
    const groups = within(menu).getByRole("button", { name: /cari grupları/i });
    fireEvent.click(groups);
    expect(onNavigate).toHaveBeenCalledWith("customer-groups", undefined, "customers");
  });

  it("remembers compact mode, opens a nested group without navigating and restores the trigger on Escape", () => {
    const first = show();
    fireEvent.click(screen.getByRole("button", { name: "Menüyü kapat" }));
    first.unmount();
    const { onNavigate } = show("TenantUser");
    expect(screen.getByRole("button", { name: "Menüyü aç" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Tanımlar" })).toBeNull();
    const finance = screen.getByRole("button", { name: "Finans" });
    fireEvent.click(finance, { detail: 1 });
    const group = screen.getByRole("button", { name: "Kasa ve banka" });
    fireEvent.click(group, { detail: 1 });
    expect(screen.getByRole("navigation", { name: "Kasa ve banka" })).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).toBe(finance);
    expect(screen.queryByRole("navigation", { name: "Kasa ve banka" })).toBeNull();
  });
});
