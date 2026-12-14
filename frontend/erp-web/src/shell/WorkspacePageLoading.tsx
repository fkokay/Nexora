import "./workspace-page-loading.css";

/** Placeholder for the workspace route/definition, not for an individual grid request. */
export function WorkspacePageLoading({ locale = "tr" }: { locale?: "tr" | "en" }) {
  return <div className="workspace-page-loading" role="status">
    <div className="workspace-page-loading__header">
      <span className="workspace-page-loading__indicator" aria-hidden="true"><span /></span>
      <span>{locale === "en" ? "Loading page…" : "Sayfa yükleniyor…"}</span>
    </div>
    <div className="workspace-page-loading__preview" aria-hidden="true">
      <div className="workspace-page-loading__preview-bar"><i /><i /></div>
      {[0, 1, 2, 3].map((row) => <div className="workspace-page-loading__row" key={row}><i /><i /><i /></div>)}
    </div>
  </div>;
}
