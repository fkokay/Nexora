import { useEffect, useMemo, useState } from "react";
import { activeCatalog } from "./catalogApi";
import { CatalogEmptyState } from "./CatalogEmptyState";
import { CatalogReleaseDialog } from "./CatalogReleaseDialog";
import { CatalogWorkbench } from "./CatalogWorkbench";
import { useCatalogWorkspace } from "./catalogWorkspace";
import type { DevelopmentProject, Tenant, WorkspaceFileListing, WorkspaceRequest } from "../types";
import { api } from "../../api";
import "./company-module-catalog.css";

type Props = {
  token: string;
  tenant: Tenant;
  projects: DevelopmentProject[];
  canDevelop: boolean;
  onOpenWorkspaceFlow: (project: DevelopmentProject) => void;
};

function moduleCode(request: WorkspaceRequest | null) {
  const code = /\bModül kodu:\s*([a-z][a-z0-9]*(?:[.-][a-z0-9]+)*)/i.exec(request?.developmentRequestDescription ?? "")?.[1]?.toLowerCase();
  if (code) return code;
  const title = request?.developmentRequestTitle ?? "firma-modulu";
  const slug = title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `firma.${slug || "modulu"}`;
}

function moduleDisplayName(request: WorkspaceRequest | null) {
  return /\bModül adı:\s*([^\r\n]+)/i.exec(request?.developmentRequestDescription ?? "")?.[1]?.trim() || request?.developmentRequestTitle?.trim() || moduleCode(request);
}

function latestReady(items: WorkspaceRequest[]) {
  return [...items].filter(item => item.status === "Ready").sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
}

function shortId(value: string) {
  return value.replace(/-/g, "").slice(0, 8);
}

function isOpaqueId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(value);
}

export function CompanyModuleCatalog({ token, tenant, projects, canDevelop, onOpenWorkspaceFlow }: Props) {
  const [workspace, setWorkspace] = useState<{ project: DevelopmentProject; request: WorkspaceRequest } | null>(null);
  const [active, setActive] = useState<Awaited<ReturnType<typeof activeCatalog>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [extensions, setExtensions] = useState<string[]>([]);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    let live = true;
    setLoading(true); setError("");
    void (async () => {
      try {
        const projectRequests = await Promise.all(projects.map(async project => {
          try {
            return { project, requests: await api<WorkspaceRequest[]>(`/studio/projects/${project.id}/workspace-requests`, token) };
          } catch {
            return { project, requests: [] as WorkspaceRequest[] };
          }
        }));
        const candidates = projectRequests.flatMap(({ project, requests }) => {
          const request = latestReady(requests);
          return request ? [{ project, request }] : [];
        }).sort((a, b) => Date.parse(b.request.createdAt) - Date.parse(a.request.createdAt));
        if (!live) return;
        const ready = candidates[0] ?? null;
        setWorkspace(ready);
        if (!ready) setActive(await activeCatalog(token));
      } catch (cause) {
        if (live) setError((cause as Error).message || "Firma modülü okunamadı.");
      } finally { if (live) setLoading(false); }
    })();
    return () => { live = false; };
  }, [projects, token]);

  const code = moduleCode(workspace?.request ?? null);
  const catalogWorkspace = useCatalogWorkspace(token, workspace?.project.id ?? null, workspace?.request.id ?? null, code);
  const catalog = catalogWorkspace.catalog;

  useEffect(() => {
    let live = true;
    if (!workspace) { setExtensions([]); return; }
    const root = `modules/${moduleCode(workspace.request)}`;
    const read = async (path: string): Promise<string[]> => {
      const listing = await api<WorkspaceFileListing>(`/studio/projects/${workspace.project.id}/workspace-requests/${workspace.request.id}/files?path=${encodeURIComponent(path)}&offset=0`, token);
      const nested = await Promise.all(listing.entries.map(entry => entry.kind === "Directory" ? read(entry.path) : Promise.resolve(/^uzantilar\//.test(entry.path.slice(root.length + 1)) ? [entry.path] : [])));
      return nested.flat();
    };
    // Olmayan klasör Runner'da 400 döndürür; önce kökte uzantilar klasörü var mı bak, konsolu hatayla doldurma.
    const load = async (): Promise<string[]> => {
      const list = (path: string) => api<WorkspaceFileListing>(`/studio/projects/${workspace.project.id}/workspace-requests/${workspace.request.id}/files?path=${encodeURIComponent(path)}&offset=0`, token);
      // Modül henüz başlatılmadıysa kök klasör de yoktur; önce modules klasöründe kökü ara.
      const top = await list("");
      if (!top.entries.some(entry => entry.kind === "Directory" && entry.path === "modules")) return [];
      const modules = await list("modules");
      if (!modules?.entries.some(entry => entry.kind === "Directory" && entry.path === root)) return [];
      const listing = await list(root);
      return listing.entries.some(entry => entry.kind === "Directory" && entry.path === `${root}/uzantilar`) ? read(`${root}/uzantilar`) : [];
    };
    void load().then(files => { if (live) setExtensions(files); }).catch(() => { if (live) setExtensions([]); });
    return () => { live = false; };
  }, [workspace, token]);

  const activeEntries = useMemo(() => {
    if (!active) return [];
    const root = active.sourcePath || "modules/etkin-katalog";
    const entries: any[] = [];
    for (const [kind, items] of [["dataSource", active.dataSources], ["action", active.actions]] as const) {
      for (const raw of items) {
        if (!raw || typeof raw !== "object") continue;
        const item = raw as Record<string, unknown>;
        const itemCode = typeof item.code === "string" ? item.code : "";
        if (!itemCode) continue;
        const holder = (kind === "dataSource" ? item.source : item.run) as Record<string, unknown> | undefined;
        const sql = typeof holder?.sql === "string" ? holder.sql : null;
        entries.push({ kind, code: itemCode, jsonPath: `${root}/${kind === "dataSource" ? "veri" : "eylemler"}/${itemCode}.json`, sqlPath: sql ? `${root}/${kind === "dataSource" ? "veri" : "eylemler"}/${itemCode}.sql` : null, json: item, sql });
      }
    }
    for (const raw of active.components ?? []) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Record<string, unknown>;
      const itemCode = typeof item.code === "string" ? item.code : "";
      if (itemCode) entries.push({ kind: "component", code: itemCode, jsonPath: `${root}/bilesenler/${itemCode}/bilesen.json`, cssPath: `${root}/bilesenler/${itemCode}/stil.css`, jsPath: `${root}/bilesenler/${itemCode}/kod.js`, json: item, css: typeof item.css === "string" ? item.css : "", javascript: typeof item.javascript === "string" ? item.javascript : "" });
    }
    return entries;
  }, [active]);

  const noActiveCatalog = !active?.releaseId && !active?.version && activeEntries.length === 0;
  const request = workspace?.request;
  const branch = request?.workspaceBranchName ?? request?.branchName ?? "Etkin sürüm";
  const shortBranch = branch.startsWith("aierp/workspace-")
    ? `çalışma alanı · ${shortId(branch.slice("aierp/workspace-".length))}`
    : branch;
  const requestId = request?.developmentRequestId || request?.id;
  const requestTitle = request?.developmentRequestTitle?.trim();
  const requester = request?.requestedByUserId && !isOpaqueId(request.requestedByUserId)
    ? request.requestedByUserId
    : null;
  const changedCount = catalog?.changedPaths.length ?? 0;
  const initializeModule = async () => {
    if (!workspace) return;
    setInitializing(true);
    setError("");
    try {
      await catalogWorkspace.initialize(code, moduleDisplayName(workspace.request));
    } catch (cause) {
      setError((cause as Error).message || "Firma modülü başlatılamadı.");
    } finally { setInitializing(false); }
  };

  return (
    <main className="sp-cmc" aria-label="Firma modülü yapı taşları">
      <header className="sp-cmc-head">
        <h1>{tenant.name} · firma modülü</h1><span className="sp-cmc-branch" title={branch}>⎇ {shortBranch}</span>
        <span className="sp-cmc-spacer" />
        <span className="sp-cmc-count">{changedCount} değişiklik</span>
        <button type="button" className="ns-btn ns-btn-sm" disabled={!workspace}>Deneme ortamında aç</button>
        <button type="button" className="ns-btn ns-btn-sm ns-btn-primary" disabled={!workspace || !catalog || !canDevelop} onClick={() => setReleaseOpen(true)}>Sürüm yayınla</button>
      </header>
      {request && <div className="sp-cmc-request"><div><b>{requestTitle || `Talep #${shortId(requestId ?? request.id)}`}</b>{requestTitle && <> · Talep #{shortId(requestId ?? request.id)}</>}{requester && <> · Talep sahibi: {requester}</>}{request.developmentRequestDescription ? ` — ${request.developmentRequestDescription}` : ""}</div><span className="sp-cmc-spacer"/><button type="button" className="ns-btn ns-btn-sm" onClick={() => { window.location.hash = "#incoming-requests"; }}>Talebe yanıt yaz</button></div>}
      {error && <div className="alert" role="alert">{error}</div>}
      {loading || (workspace && catalogWorkspace.loading) ? <div className="st-loading" role="status">Yapı taşları yükleniyor…</div> : workspace && catalog ? (
        <CatalogWorkbench root={catalog.root} entries={catalog.entries} errors={catalog.errors} changedPaths={catalog.changedPaths} fileShas={catalog.fileShas} version={catalog.version} canEdit={workspace.project.accessLevel !== "Viewer"} canDevelop={canDevelop} token={token} writeFiles={catalogWorkspace.writeFiles} onPublish={() => { void catalogWorkspace.refresh().then(ok => ok && setReleaseOpen(true)); }} showToolbar={false} extensionFiles={extensions}/>
      ) : workspace && !catalogWorkspace.loadError ? (
        <section className="sp-cmc-empty"><CatalogEmptyState canEdit={workspace.project.accessLevel !== "Viewer"} loading={initializing} onInitialize={() => void initializeModule()} /></section>
      ) : noActiveCatalog ? (
        <section className="sp-cmc-empty"><CatalogEmptyState canEdit canInitialize={false} loading={false} onInitialize={() => projects[0] && onOpenWorkspaceFlow(projects[0])} /></section>
      ) : active ? (
        <div className="sp-cmc-readonly">
          <aside className="sp-cmc-tree" aria-label="Yapı taşları">
            {([["Veri kaynakları", activeEntries.filter(e => e.kind === "dataSource")], ["Eylemler", activeEntries.filter(e => e.kind === "action")], ["Uzantılar", []], ["Bileşenler", activeEntries.filter(e => e.kind === "component")]] as [string, any[]][]).map(([label, entries]) => <section key={label}><h2>{label}</h2>{entries.map(entry => <button type="button" className={selected === entry.code ? "is-active" : ""} key={entry.code} onClick={() => setSelected(entry.code)}>{entry.json.label || entry.code}</button>)}{label === "Uzantılar" && <small>Etkin katalogda uzantı dosyası bulunmuyor.</small>}</section>)}
            <section><h2>Dosyalar</h2><p>Etkin sürüm · {active.version}</p></section>
          </aside>
          <article className="sp-cmc-editor"><h2>{activeEntries.find(e => e.code === selected)?.json.label || "Etkin firma modülü"}</h2><p>Etkin katalog sürümü {active.version}. Bu görünüm salt okunurdur.</p>{selected && <pre>{JSON.stringify(activeEntries.find(e => e.code === selected)?.json ?? {}, null, 2)}</pre>}<button type="button" className="ns-btn ns-btn-primary" onClick={() => workspace ? undefined : projects[0] && onOpenWorkspaceFlow(projects[0])}>Düzenlemek için çalışma alanı aç</button></article>
        </div>
      ) : (
        <section className="sp-cmc-empty"><CatalogEmptyState canEdit={false} loading={false} onInitialize={() => projects[0] && onOpenWorkspaceFlow(projects[0])}/></section>
      )}
      {workspace && catalog && releaseOpen && <CatalogReleaseDialog token={token} root={catalog.root} files={catalog.files} hasUncommittedCatalogChanges={catalog.hasUncommitted} headCommitSha={catalog.headCommitSha} repositoryUrl={workspace.project.repositoryUrl} canDevelop={canDevelop} isTenantAdmin={tenant.role === "TenantAdmin"} onClose={() => setReleaseOpen(false)}/>}
    </main>
  );
}
