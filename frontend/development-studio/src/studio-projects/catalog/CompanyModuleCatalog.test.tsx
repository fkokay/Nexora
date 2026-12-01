// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { api } from "../../api";
import { activeCatalog } from "./catalogApi";
import { useCatalogWorkspace } from "./catalogWorkspace";
import { CompanyModuleCatalog } from "./CompanyModuleCatalog";
import { render } from "./testUtils";

vi.mock("../../api", () => ({ api: vi.fn() }));
vi.mock("./catalogApi", () => ({ activeCatalog: vi.fn() }));
vi.mock("./catalogWorkspace", () => ({ useCatalogWorkspace: vi.fn() }));
vi.mock("./CatalogReleaseDialog", () => ({ CatalogReleaseDialog: () => null }));

const tenant = { id: "t", name: "Akdeniz Gıda", slug: "akdeniz", role: "TenantAdmin" };
const project = { id: "p", name: "Firma modülü", repositoryUrl: "https://github.com/a/b", defaultBranch: "main", accessLevel: "Maintainer", createdAt: "2026-01-01", githubAuthorized: true };
const request = { id: "w", projectId: "p", developmentRequestId: "214", developmentRequestTitle: "Cari ekranı", developmentRequestDescription: "Cari listesi", requestedByUserId: "Ayşe", branchName: "talep-214", workspaceBranchName: "talep-214-cari", status: "Ready", createdAt: "2026-11-29T12:00:00Z", reviewedByUserId: null, reviewedAt: null, reviewNote: null, canReview: false, canCancel: false, canDelete: false, commitSha: "abc", provisioningError: null, provisionedAt: null };
const entry = { kind: "dataSource" as const, code: "cariler", jsonPath: "modules/firma.cari/veri/cariler.json", sqlPath: null, json: { code: "cariler", label: "Cariler", columns: [] }, sql: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api).mockImplementation(async url => (url.includes("workspace-requests") ? [request] : { entries: [], nextOffset: null }) as never);
  vi.mocked(useCatalogWorkspace).mockReturnValue({
    catalog: { root: "modules/firma.cari", files: [], entries: [entry], errors: [], changedPaths: [], version: 1, fileShas: {}, hasUncommitted: false, headCommitSha: "abc" },
    loadError: "", loading: false, writeFiles: vi.fn(), refresh: vi.fn().mockResolvedValue(true), initialize: vi.fn(),
  } as never);
  vi.mocked(activeCatalog).mockResolvedValue({ releaseId: null, version: null, dataSources: [], actions: [] });
});

describe("CompanyModuleCatalog", () => {
  it("stays inside the Studio shell layout", () => {
    const shellCss = readFileSync("src/studio-projects/catalog/company-module-catalog.css", "utf8");
    expect(shellCss).toContain(".sp-cmc { display: flex; flex: 1");
    expect(shellCss).not.toMatch(/\.sp-cmc\s*\{[^}]*position:\s*fixed/s);
  });

  it("renders the grouped tree for the most recent active workspace", async () => {
    const host = await render(<CompanyModuleCatalog token="t" tenant={tenant} projects={[project]} canDevelop onOpenWorkspaceFlow={vi.fn()} />);
    expect(host.querySelector(".sp-cmc-head h1")?.textContent).toBe("Akdeniz Gıda · firma modülü");
    expect(host.querySelector(".sp-cw-tree")?.textContent).toContain("Veri kaynakları");
    expect(host.querySelector(".sp-cw-tree")?.textContent).toContain("Cariler");
    expect(host.textContent).not.toContain("Varsayılan dal");
    expect(host.querySelector(".sp-cmc-request")?.textContent).toContain("Cari ekranı");
    expect(host.querySelector(".sp-cmc-request")?.textContent).toContain("Talep sahibi: Ayşe");
    expect(host.querySelector(".sp-cmc-branch")?.textContent).toContain("talep-214-cari");
    expect(host.querySelector(".sp-cmc-branch")?.getAttribute("title")).toBe("talep-214-cari");
    expect(activeCatalog).not.toHaveBeenCalled();
  });

  it("shortens workspace branches and hides opaque requester ids", async () => {
    const longRequest = { ...request, developmentRequestId: "d89dc396-0000-0000-0000-000000000000", requestedByUserId: "1ed7be65-0000-0000-0000-000000000000", workspaceBranchName: "aierp/workspace-d89dc396-0000-0000-0000-000000000000" };
    vi.mocked(api).mockImplementation(async url => (url.includes("workspace-requests") ? [longRequest] : { entries: [], nextOffset: null }) as never);
    const host = await render(<CompanyModuleCatalog token="t" tenant={tenant} projects={[project]} canDevelop onOpenWorkspaceFlow={vi.fn()} />);
    expect(host.querySelector(".sp-cmc-request")?.textContent).toContain("Cari ekranı");
    expect(host.querySelector(".sp-cmc-request")?.textContent).toContain("Talep #d89dc396");
    expect(host.querySelector(".sp-cmc-request")?.textContent).not.toContain("1ed7be65");
    expect(host.querySelector(".sp-cmc-request")?.textContent).not.toContain("Talep sahibi");
    expect(host.querySelector(".sp-cmc-branch")?.textContent).toContain("çalışma alanı · d89dc396");
    expect(host.querySelector(".sp-cmc-branch")?.getAttribute("title")).toBe(longRequest.workspaceBranchName);
  });

  it("uses a short request fallback when only its id is available", async () => {
    const idOnlyRequest = { ...request, developmentRequestId: "d89dc396-0000-0000-0000-000000000000", developmentRequestTitle: null, developmentRequestDescription: null, requestedByUserId: "1ed7be65-0000-0000-0000-000000000000" };
    vi.mocked(api).mockImplementation(async url => (url.includes("workspace-requests") ? [idOnlyRequest] : { entries: [], nextOffset: null }) as never);
    const host = await render(<CompanyModuleCatalog token="t" tenant={tenant} projects={[project]} canDevelop onOpenWorkspaceFlow={vi.fn()} />);
    expect(host.querySelector(".sp-cmc-request")?.textContent).toContain("Talep #d89dc396");
    expect(host.querySelector(".sp-cmc-request")?.textContent).not.toContain("1ed7be65");
    expect(host.querySelector(".sp-cmc-request")?.textContent).not.toContain("Talep sahibi");
  });

  it("shows a read-only active catalog and workspace CTA when no workspace is ready", async () => {
    vi.mocked(api).mockResolvedValue([]);
    vi.mocked(activeCatalog).mockResolvedValue({ releaseId: "rel-1", version: "1.2.0", dataSources: [{ code: "cariler", label: "Cariler" }], actions: [] });
    const openFlow = vi.fn();
    const host = await render(<CompanyModuleCatalog token="t" tenant={tenant} projects={[project]} canDevelop onOpenWorkspaceFlow={openFlow} />);
    expect(host.querySelector(".sp-cmc-readonly")).not.toBeNull();
    expect(host.textContent).toContain("Cariler");
    const button = [...host.querySelectorAll("button")].find(item => item.textContent?.includes("Düzenlemek için çalışma alanı aç"));
    expect(button).toBeTruthy();
    button!.click();
    expect(openFlow).toHaveBeenCalledWith(project);
  });

  it("shows the module starter when neither a workspace nor an active catalog exists", async () => {
    vi.mocked(api).mockResolvedValue([]);
    const host = await render(<CompanyModuleCatalog token="t" tenant={tenant} projects={[project]} canDevelop onOpenWorkspaceFlow={vi.fn()} />);
    expect(host.textContent).toContain("Firma modülü henüz başlatılmadı");
    expect([...host.querySelectorAll("button")].some(item => item.textContent?.includes("Modülü başlat"))).toBe(true);
  });

  it("initializes the module in the ready workspace when its folder does not exist yet", async () => {
    const initialize = vi.fn().mockResolvedValue(true);
    vi.mocked(useCatalogWorkspace).mockReturnValue({ catalog: null, loadError: "", loading: false, writeFiles: vi.fn(), refresh: vi.fn(), initialize } as never);
    const listings: string[] = [];
    vi.mocked(api).mockImplementation(async url => {
      if (url.includes("/files?")) { listings.push(decodeURIComponent(url.split("path=")[1].split("&")[0])); return { path: "", entries: [], nextOffset: null } as never; }
      return (url.includes("workspace-requests") ? [request] : []) as never;
    });
    const openFlow = vi.fn();
    const host = await render(<CompanyModuleCatalog token="t" tenant={tenant} projects={[project]} canDevelop onOpenWorkspaceFlow={openFlow} />);
    const button = [...host.querySelectorAll("button")].find(item => item.textContent === "Modülü başlat") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    button.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(initialize).toHaveBeenCalledWith(expect.stringMatching(/^firma\./), "Cari ekranı");
    expect(openFlow).not.toHaveBeenCalled();
    // The module root is not listed before it exists (Runner answers 400 for a missing folder).
    expect(listings).toEqual([""]);
  });
});
