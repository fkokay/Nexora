import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BusinessRulesHeader } from "../business-rules/components/BusinessRulesHeader";
import ContractsPageHeader from "../commercial-contracts/components/ContractsPageHeader";
import { PlatformLicensePageHeader } from "../platform-license-issuance/components/PlatformLicensePageHeader";
import { WorkflowPageHeader } from "../workflows/components/WorkflowPageHeader";
import { SettingsPageHeader } from "../workspace-settings/components/SettingsPageHeader";

afterEach(cleanup);

describe("native shared ERP headings", () => {
  it("retains the shared settings heading and one localized, draft-aware Save action", () => {
    const onSave = vi.fn();
    const { container, rerender } = render(<SettingsPageHeader title="Workspace settings" english dirty
      description={<span>Preferences</span>} onSave={onSave} />);
    const heading = container.querySelector<HTMLElement>(".nx-page-heading")!;
    expect(within(heading).getByRole("heading", { level: 1, name: "Workspace settings" })).toBeTruthy();
    expect(within(heading).getByRole("status").textContent).toBe("You have unsaved changes");
    fireEvent.click(within(heading).getByRole("button", { name: "Save changes" }));
    expect(onSave).toHaveBeenCalledOnce();
    rerender(<SettingsPageHeader title="Firma ayarları" english={false} dirty={false} description="Ayarlar" onSave={onSave} />);
    expect(screen.getByRole("heading", { level: 1, name: "Firma ayarları" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Değişiklikleri kaydet" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<SettingsPageHeader title="Firma ayarları" english={false} dirty={false} description="Ayarlar" />);
    expect(screen.queryByRole("button", { name: "Değişiklikleri kaydet" })).toBeNull();
  });

  it("retains contract result count, translated toolbar, disabled export and refresh", () => {
    const onRefresh = vi.fn(), onExportXlsx = vi.fn();
    const { container } = render(<ContractsPageHeader canEdit={false} canExport={false} tx={text => text}
      onCreate={vi.fn()} onRefresh={onRefresh} onExportXlsx={onExportXlsx} onExportCsv={vi.fn()} />);
    expect(container.querySelector(".list-v2-count")).toBeNull();
    const toolbar = screen.getByRole("toolbar", { name: "İşlemler" });
    expect(toolbar.closest(".nx-page-heading__actions")).toBeTruthy();
    expect(within(toolbar).queryByRole("button", { name: "Yeni sözleşme" })).toBeNull();
    expect((within(toolbar).getByRole("button", { name: "XLSX" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(toolbar).getByRole("button", { name: "Yenile" }));
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(onExportXlsx).not.toHaveBeenCalled();
  });

  it("retains workflow creation and leaves business rule indicators outside the heading", () => {
    const onNew = vi.fn();
    const { container } = render(<>
      <WorkflowPageHeader canDesign onNew={onNew} />
      <BusinessRulesHeader admin publishedCount={1} draftCount={2} evaluationCount={3} matchedCount={4} canCreate={false} onCreate={vi.fn()} />
      <PlatformLicensePageHeader />
    </>);
    expect(container.querySelectorAll(".nx-page-heading")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Yeni iş akışı" }));
    expect(onNew).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Yeni kural" })).toBeNull();
    expect(screen.getByRole("region", { name: "İş kuralları özeti" }).closest(".nx-page-heading")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Lisans oluştur" })).toBeTruthy();
  });
});
