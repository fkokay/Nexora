import { FileText } from "lucide-react";
import { isEnglishLocale } from "../locale";
import "./workspace-page-loading.css";

/** Placeholder for the workspace route/definition, not for an individual grid request. */
export function WorkspacePageLoading({
  locale = isEnglishLocale() ? "en" : "tr",
  variant = "page",
}: { locale?: "tr" | "en"; variant?: "page" | "document" }) {
  if (variant === "document") {
    return <div className="workspace-page-loading workspace-page-loading--document" role="status">
      <div className="workspace-page-loading__header">
        <span className="workspace-page-loading__document-icon" aria-hidden="true"><FileText size={19} /></span>
        <span>{locale === "en" ? "Loading document…" : "Belge yükleniyor…"}</span>
        <span className="workspace-page-loading__indicator" aria-hidden="true"><span /></span>
      </div>
      <div className="workspace-page-loading__document-body" aria-hidden="true">
        <div className="workspace-page-loading__document-fields">
          {[0, 1, 2, 3].map((field) => <div key={field}><i /><i /></div>)}
        </div>
        <div className="workspace-page-loading__preview">
          <div className="workspace-page-loading__preview-bar"><i /><i /><i /><i /></div>
          {[0, 1, 2].map((line) => <div className="workspace-page-loading__row" key={line}><i /><i /><i /><i /></div>)}
        </div>
      </div>
    </div>;
  }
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
