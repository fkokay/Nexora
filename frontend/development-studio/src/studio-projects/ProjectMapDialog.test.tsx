// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectMapDialog, type ProjectMapDialogProps } from "./ProjectMapDialog";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); host?.remove(); root = null; host = null; });
describe("ProjectMapDialog", () => {
  it("renders each inventory type name, count, and percentage as separate aligned items", async () => {
    host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
    const props = { analysisCompletedAt: null, analysisLoading: false, analysisWorkspace: { id: "w", branchName: "studio/test" }, error: "", inventoryLayout: "list", loadWorkspaceAnalysis: vi.fn(), setAnalysisWorkspace: vi.fn(), setInventoryLayout: vi.fn(), setWorkspaceAnalysis: vi.fn(), workspaceAnalysis: { scannedFiles: 10, truncated: false, technologies: [{ name: "TypeScript", fileCount: 4 }], entryPoints: [] }, workspaceProject: { name: "Demo" } } as unknown as ProjectMapDialogProps;
    await act(async () => root!.render(<ProjectMapDialog {...props} />));
    const row = host!.querySelector(".studio-inventory-type-card")!;
    expect(row.querySelector("b")?.textContent).toBe("TypeScript");
    expect(row.querySelectorAll(":scope > span")[0]?.textContent).toBe("4 dosya");
    expect(row.querySelector(":scope > small")?.textContent).toBe("40%");
  });
});
