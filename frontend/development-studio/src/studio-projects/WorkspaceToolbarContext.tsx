import { GitBranch } from "lucide-react";

export function WorkspaceToolbarContext({
  projectName,
  branchName,
  requestTitle,
}: {
  projectName?: string;
  branchName: string;
  requestTitle: string | null;
}) {
  return (
    <>
      <h2 id="workspace-explorer-title" className="wx-title"><span>Firma modülü · {projectName}</span></h2>
      <code className="wx-branch-chip"><GitBranch size={13} aria-hidden="true" /> {branchName}</code>
      <span className="wx-request-title" title={requestTitle ?? ""}>Talep: {requestTitle}</span>
    </>
  );
}
