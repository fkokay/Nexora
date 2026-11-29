// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../api", () => ({ api: vi.fn() }));
import { api } from "../api";
import { ReleaseDialog, type ReleaseDialogProps } from "./ReleaseDialog";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const mockApi = vi.mocked(api);
let mounted: { root: Root; host: HTMLElement }[] = [];
async function render(ui: ReactElement) { const host = document.createElement("div"); document.body.appendChild(host); const root = createRoot(host); mounted.push({ root, host }); await act(async () => root.render(ui)); return host; }
afterEach(() => { mounted.forEach(({ root, host }) => { act(() => root.unmount()); host.remove(); }); mounted = []; });
beforeEach(() => { vi.resetAllMocks(); mockApi.mockRejectedValue(new Error("Sunucu hatası")); });
const props = (over: Partial<ReleaseDialogProps> = {}) => ({
  assignReleaseVersion: vi.fn(async () => {}), commitApprovedWorkspaceChanges: vi.fn(async () => {}), createPullRequestDraft: vi.fn(async () => {}), createReleaseCandidate: vi.fn(async () => {}), createReleasePackage: vi.fn(async () => {}), deployProduction: vi.fn(async () => {}), deployStaging: vi.fn(async () => {}), destroyStaging: vi.fn(async () => {}), downloadReleasePackage: vi.fn(async () => {}), error: "", gitDiffLoading: false, gitStatusLoading: false,
  gitStatusWorkspace: { id: "w1", requestedByUserId: "requester", branchName: "studio/a" }, importGitHubReviewComments: vi.fn(async () => {}), loadWorkspaceGitStatus: vi.fn(async () => {}), markGitHubPullRequestReady: vi.fn(async () => {}), openWorkspaceGitDiff: vi.fn(async () => {}), productionApprovals: [], productionDeployments: [], publishPullRequest: vi.fn(async () => {}), publishedPullRequest: null, pullRequestDraft: null, pullRequestDraftLoading: false, pullRequestPublishLoading: false, pullRequestReadyLoading: null, releaseCandidateSaving: false, releaseCandidates: [], releaseDeploymentLoading: false, releaseDeployments: [], releasePackageDownloadLoading: null, releasePackageLoading: null, releasePackages: [], releaseTestEvidence: null, releaseVersions: [], requestGitHubReviewers: vi.fn(async () => {}), requestProductionApproval: vi.fn(async () => {}), restoreProductionDatabase: vi.fn(async () => {}), reviewProductionApproval: vi.fn(async () => {}), reviewReleaseCandidate: vi.fn(async () => {}), setGitStatusWorkspace: vi.fn(), setWorkspaceGitStatus: vi.fn(), setReleaseVersions: vi.fn(), setReleasePackages: vi.fn(), setReleaseDeployments: vi.fn(), setStagingCredentials: vi.fn(), stagingCredentials: null, submitGitHubReview: vi.fn(async () => {}), syncGitHubReviewComments: vi.fn(async () => {}), tenant: { id: "t", name: "Tenant", slug: "tenant", role: "TenantAdmin" }, token: "token", workspaceCommitLoading: false, workspaceGitStatus: { branchName: "studio/a", headCommitSha: "abcdef123456", totalChangedFiles: 1, truncated: false, files: [{ path: "src/a.cs", status: "modified" }] }, workspaceProject: { id: "p1", name: "Proje", accessLevel: "Maintainer" }, ...over
} as unknown as ReleaseDialogProps);
const button = (host: HTMLElement, text: string) => [...host.querySelectorAll("button")].find((item) => item.textContent?.includes(text));
const click = async (el: Element) => act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
describe("ReleaseDialog", () => {
  it("sends the message and explicit commit and candidate flags from one dialog", async () => {
    const p = props(); const host = await render(<ReleaseDialog {...p} />);
    const checks = [...host.querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[];
    await act(async () => { checks[0].click(); checks[1].click(); });
    await click(button(host, "Onaylı değişiklikleri commit et")!);
    expect(p.commitApprovedWorkspaceChanges).toHaveBeenCalledWith("Onaylı Studio değişikliklerini uygula", true, true);
    expect(host.textContent).toContain("src/a.cs");
    expect(host.textContent).toContain("Test kanıtı");
  });
  it("shows the four numbered release stages", async () => {
    const candidate = { id: "c1", decision: "Approved", commitSha: "abcdef123456", testJobId: "j1", testTargetPath: "tests", testSnapshotSha256: "x", testCompletedAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z", createdByUserId: "u1", workspaceRequestId: "w1", branchName: "studio/a", reviewNote: null, reviewedAt: null, reviewedByUserId: null, canReview: false, githubPullRequestNumber: null, githubPullRequestUrl: null, githubPullRequestState: null };
    const host = await render(<ReleaseDialog {...props({ releaseCandidates: [candidate as never] })} />);
    const steps = host.querySelectorAll(".studio-release-steps > li");
    expect([...steps].map((step) => step.querySelector("small")?.textContent)).toEqual(["01", "02", "03", "04"]);
  });
  it("halts the release wizard at a failed step and offers retry", async () => {
    const candidate = { id: "c1", decision: "Approved", commitSha: "abcdef123456", testJobId: "j", testTargetPath: "tests", testSnapshotSha256: "x", testCompletedAt: "2026-01-01", createdAt: "2026-01-01", createdByUserId: "u", workspaceRequestId: "w1", branchName: "b", reviewNote: null, reviewedAt: null, reviewedByUserId: null, canReview: false, githubPullRequestNumber: null, githubPullRequestUrl: null, githubPullRequestState: null };
    const host = await render(<ReleaseDialog {...props({ releaseCandidates: [candidate as never] })} />);
    await act(async () => { ((host.querySelectorAll('input[type="checkbox"]')[2]) as HTMLInputElement).click(); });
    await click(button(host, "Sürüm ata")!);
    expect(mockApi).toHaveBeenCalledTimes(2); // admin list and version assignment only
    expect(host.textContent).toContain("Adım 1: Sunucu hatası");
    expect(button(host, "Yeniden dene")).toBeTruthy();
  });
});

