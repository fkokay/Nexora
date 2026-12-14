import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandProvider } from "./commands/CommandProvider";
import { CustomFormsCatalog } from "./custom-forms/components/CustomFormsCatalog";
import { CustomMenuSummary } from "./custom-menus/components/CustomMenuSummary";
import FxRevaluationPage from "./FxRevaluationPage";
import type { Form, Submission } from "./custom-forms/types";

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("./erpApi", async (importOriginal) => ({ ...await importOriginal<typeof import("./erpApi")>(), api }));
afterEach(() => { cleanup(); api.mockReset(); localStorage.clear(); });

describe("native list heading counts", () => {
  it("keeps FX voucher counts in the grid footer, not in its secondary list heading", async () => {
    api.mockImplementation(async (path) => path === "/api/finance/fx-revaluations"
      ? ["KD-01", "KD-02"].map((code) => ({ id: code, code, asOfDate: "2026-11-30", lineCount: 2, totalDebit: 125, totalCredit: 125, baseCurrencyCode: "TRY" }))
      : { fields: [] });
    render(<FxRevaluationPage token="synthetic" role="TenantUser" />, { wrapper: CommandProvider });
    expect(await screen.findByText("KD-02")).toBeTruthy();
    const title = screen.getByRole("heading", { name: "Dönem sonu kur değerleme fişleri" });
    expect(title.closest(".list-v2-heading")?.textContent?.trim()).toBe("Dönem sonu kur değerleme fişleri");
    expect(document.querySelector(".advanced-grid-status")?.textContent).toMatch(/2 kayıt/);
  });

  it("keeps the custom-menu usage and free-slot summary below the unchanged page title", () => {
    render(<CustomMenuSummary entryCount={3} targetCount={10} developerEdit />);
    expect(screen.getByRole("heading", { name: "Özel menüler" }).closest(".page-heading")?.textContent).not.toMatch(/3\s*\/\s*30/);
    const summary = within(screen.getByRole("region", { name: "Özel menü özeti" }));
    expect(summary.getByText("Özel kısayol").nextElementSibling?.textContent).toBe("3");
    expect(summary.getByText("Kullanılabilir alan").nextElementSibling?.textContent).toBe("27");
  });

  it("keeps published, draft and submission counts in their own bottom lines", () => {
    const published: Form = { id: "fp", code: "FP", name: "Örnek yayında", description: null, version: 1, status: "Published", fields: [], createdAt: "2026-12-11", updatedAt: "2026-12-11" };
    const draft: Form = { ...published, id: "fd", code: "FD", name: "Örnek taslak", status: "Draft" };
    const submission: Submission = { id: "s1", formId: published.id, formCode: published.code, formName: published.name, formVersion: 1, fields: [], values: {}, status: "Approved", submittedByUserId: "demo-owner", submittedAt: "2026-12-11", decisionReason: null };
    render(<CustomFormsCatalog forms={[published, draft]} published={[published]} submissions={[submission]} catalogSelection={null}
      selectedId={null} admin canManageDrafts canUpdate canPublish canReadHistory busy={false} decisionReason={{}}
      onSelect={vi.fn()} onDecisionReasonChange={vi.fn()} onSubmit={async () => true} onEdit={vi.fn()} onOpenHistory={vi.fn()}
      onMutate={vi.fn()} control={() => null} />);
    for (const [name, count] of [["Yayımlanmış formlar", "1 form"], ["Taslaklar ve sürümler", "1 taslak"], ["Form yanıtları", "1 kayıt"]]) {
      const title = screen.getByRole("heading", { name });
      expect(title.closest(".section-heading")?.textContent).not.toContain(count);
      expect(title.closest("section")?.querySelector(".nx-list-footer")?.textContent).toBe(count);
    }
  });
});
