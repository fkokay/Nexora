import type { Dispatch } from "react";
import { Dialog } from "../ui/Dialog";
import { X, Folder, RefreshCw, Code2, FileCode, FolderTree } from "lucide-react";
import type { DevelopmentProject, WorkspaceAnalysis, WorkspaceRequest } from "./types";

export type ProjectMapDialogProps = {
  analysisCompletedAt: string | null; analysisLoading: boolean; analysisWorkspace: WorkspaceRequest; error: string;
  inventoryLayout: "grid" | "list"; loadWorkspaceAnalysis: (request: WorkspaceRequest) => Promise<void>;
  setAnalysisWorkspace: Dispatch<React.SetStateAction<WorkspaceRequest | null>>; setInventoryLayout: Dispatch<React.SetStateAction<"grid" | "list">>;
  setWorkspaceAnalysis: Dispatch<React.SetStateAction<WorkspaceAnalysis | null>>; workspaceAnalysis: WorkspaceAnalysis | null; workspaceProject: DevelopmentProject | null;
};
export function ProjectMapDialog({ analysisCompletedAt, analysisLoading, analysisWorkspace, error, loadWorkspaceAnalysis, setAnalysisWorkspace, setWorkspaceAnalysis, workspaceAnalysis, workspaceProject }: ProjectMapDialogProps) {
  return <Dialog onClose={() => { setAnalysisWorkspace(null); setWorkspaceAnalysis(null); }} className="studio-inventory-modal" labelledBy="studio-inventory-title">
    <header className="modal-head"><div><small className="eyebrow">Proje haritası</small><h2 id="studio-inventory-title">{workspaceProject?.name}</h2><p>{analysisWorkspace.branchName}</p></div><button className="icon-button" aria-label="Kapat" onClick={() => { setAnalysisWorkspace(null); setWorkspaceAnalysis(null); }}><X size={19} /></button></header>
    {error && <div className="alert" role="alert">{error}</div>}
    {analysisLoading ? <div className="empty-small">Dosya envanteri hazırlanıyor…</div> : workspaceAnalysis && <>
      <section className="studio-inventory-summary" aria-label="Toplam dosya">
        <div className="studio-inventory-file-total"><Folder size={18}/><strong>{workspaceAnalysis.scannedFiles.toLocaleString("tr-TR")}</strong><span>Dosya</span></div>
        <small>{analysisCompletedAt ? `Son tarama · ${new Date(analysisCompletedAt).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" })}` : "Son tarama bilgisi yok"}</small>
        <span className={`studio-inventory-status${workspaceAnalysis.truncated ? " is-partial" : ""}`}>{workspaceAnalysis.truncated ? "Kısmi envanter" : "Tam envanter"}</span>
        <button className="secondary studio-inventory-rescan" disabled={analysisLoading} onClick={() => void loadWorkspaceAnalysis(analysisWorkspace)}><RefreshCw size={15}/>{analysisLoading ? "Tarama sürüyor…" : "Yeniden tara"}</button>
      </section>
      <section className="studio-inventory-section"><div className="studio-inventory-section-heading"><div><Code2 size={18}/><h3>Dosya t?rleri</h3></div><small>t?r da??l?m?</small></div>
        <div className="studio-inventory-type-grid is-list" role="list">
          {workspaceAnalysis.technologies.map((item) => { const percent = workspaceAnalysis.scannedFiles ? item.fileCount / workspaceAnalysis.scannedFiles * 100 : 0; return <article className="studio-inventory-type-card" key={item.name} role="listitem"><b>{item.name}</b><span>{item.fileCount.toLocaleString("tr-TR")} dosya</span><div className="studio-inventory-progress"><i style={{ width: `${Math.max(percent, 1)}%` }}/></div><small>{percent.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}%</small></article>; })}
          {!workspaceAnalysis.technologies.length && <div className="empty-small">dosya türü bulunamadı.</div>}
        </div>
      </section>
      <section className="studio-inventory-section"><div className="studio-inventory-section-heading"><FolderTree size={18}/><h3>Solution ve proje girişleri</h3><span>{workspaceAnalysis.entryPoints.length} kay?t</span></div>
        <div className="studio-inventory-entry-list">{workspaceAnalysis.entryPoints.map((path) => <article className="studio-inventory-entry" key={path}><FileCode size={16}/><div><b>{path.split(/[\/]/).pop()}</b><small>{path.startsWith("/") ? path : `/${path}`}</small></div><span>{path.toLowerCase().endsWith(".sln") ? "Solution" : "Project"}</span></article>)}{!workspaceAnalysis.entryPoints.length && <div className="empty-small">Tanıma uyan proje girişi yok.</div>}</div>
      </section>
      <small className="studio-inventory-note">Teknik envanter: Dosya adlarından hesaplanır. Kod veya test ?al??t?r?lmaz.</small>
    </>}
  </Dialog>;
}
