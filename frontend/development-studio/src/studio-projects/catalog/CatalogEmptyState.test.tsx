// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { CatalogEmptyState } from "./CatalogEmptyState";
import { button, click, render } from "./testUtils";

describe("CatalogEmptyState", () => {
  it("guides the developer to start the firm module", async () => {
    const onInitialize = vi.fn();
    const view = await render(<CatalogEmptyState canEdit loading={false} onInitialize={onInitialize} />);
    expect(view.textContent).toContain("Firma modülü henüz başlatılmadı");
    expect(view.textContent).toContain("veri kaynaklarını, eylemleri ve yazılımcı bileşenlerini");
    await click(button(view, "Modülü başlat"));
    expect(onInitialize).toHaveBeenCalledOnce();
  });

  it("disables creation for read-only workspaces", async () => {
    const view = await render(<CatalogEmptyState canEdit={false} loading={false} onInitialize={vi.fn()} />);
    expect(button(view, "Modülü başlat")!.disabled).toBe(true);
  });
});
