// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApprovalQueueSection } from "./ApprovalQueueSection";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let mounted: { root: Root; host: HTMLElement }[] = [];
async function render(ui: ReactElement) { const host = document.createElement("div"); document.body.appendChild(host); const root = createRoot(host); mounted.push({ root, host }); await act(async () => root.render(ui)); return host; }
afterEach(() => { mounted.forEach(({ root, host }) => { act(() => root.unmount()); host.remove(); }); mounted = []; });
describe("ApprovalQueueSection", () => {
  it("shows contributor test requests with approve and run and reasoned rejection", async () => {
    const approve = vi.fn(async () => {}); const reject = vi.fn(async () => {});
    const host = await render(<ApprovalQueueSection approvalQueueLoading={false} busy={false} error="" loadPendingApprovals={async () => {}} pendingApprovals={[]} pendingTestApprovals={[{ id: "test-1", projectId: "p", createdByUserId: "contributor", workspaceRequestId: "w", targetPath: "tests/api.csproj", note: "Yeni endpoint testi", createdAt: "2026-11-29T10:00:00Z" }]} pendingApprovalsNextOffset={null} pendingApprovalsOffset={0} reviewNote="Güvenli" reviewPendingApproval={async () => {}} reviewPendingTestApproval={async (_request, outcome) => outcome === "Approve" ? approve() : reject()} setReviewNote={() => {}} />);
    expect(host.textContent).toContain("tests/api.csproj");
    expect(host.textContent).toContain("Yeni endpoint testi");
    const buttons = [...host.querySelectorAll("button")];
    await act(async () => { buttons.find((button) => button.textContent?.includes("Onayla ve çalıştır"))?.click(); });
    await act(async () => { buttons.find((button) => button.textContent?.includes("Reddet"))?.click(); });
    expect(approve).toHaveBeenCalledOnce(); expect(reject).toHaveBeenCalledOnce();
  });
});
