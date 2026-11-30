// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { WorkspaceToolbarContext } from "./WorkspaceToolbarContext";
import { render } from "./catalog/testUtils";

describe("WorkspaceToolbarContext", () => {
  it("shows the firm module, branch, and request together", async () => {
    const view = await render(<WorkspaceToolbarContext projectName="Akdeniz Gıda" branchName="talep-221-satis-haritasi" requestTitle="Satış haritası" />);
    expect(view.querySelector("h2")?.textContent).toContain("Firma modülü · Akdeniz Gıda");
    expect(view.querySelector(".wx-branch-chip")?.textContent).toContain("talep-221-satis-haritasi");
    expect(view.querySelector(".wx-request-title")?.textContent).toBe("Talep: Satış haritası");
  });
});
