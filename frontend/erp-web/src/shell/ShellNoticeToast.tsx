import { AlertTriangle, Info, X } from "lucide-react";
import type { Locale } from "../WorkspaceComponents";
import { isTabLimitNotice } from "../useWorkspaceTabs";

export type ToastTab = { id: string; label: string; dirty: boolean; lastUsed: number };

const MAX_LISTED = 5;

function ago(lastUsed: number, locale: Locale): string {
  if (!lastUsed) return "";
  const minutes = Math.max(1, Math.round((Date.now() - lastUsed) / 60000));
  if (locale === "en") return minutes < 60 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
  return minutes < 60 ? `${minutes} dk önce` : `${Math.round(minutes / 60)} sa önce`;
}

/**
 * The shell's notice (e.g. the tab-limit warning) as a floating toast under the top bar, top right: it stays in view
 * however far the page is scrolled, where the old in-page box at the top of the content could be out of sight.
 * The tab-limit warning also lists the least recently used tabs with a Close button; closing one opens the refused screen.
 * A tab with unsaved changes is listed but cannot be closed from here.
 */
export function ShellNoticeToast({ notice, locale, onDismiss, tabs, onCloseTab }: {
  notice: string; locale: Locale; onDismiss: () => void; tabs?: ToastTab[]; onCloseTab?: (tabId: string) => void;
}) {
  if (!notice) return null;
  const tabLimit = isTabLimitNotice(notice);
  const Icon = tabLimit ? AlertTriangle : Info;
  const en = locale === "en";
  const listed = tabLimit && onCloseTab && tabs
    ? [...tabs].sort((a, b) => a.lastUsed - b.lastUsed).slice(0, MAX_LISTED)
    : [];
  return (
    <div className={`nx-shell-toast${tabLimit ? " is-warn" : ""}`} role="status" aria-live="polite">
      <Icon size={17} className="nx-shell-toast-icon" aria-hidden="true" />
      <div className="nx-shell-toast-text">
        {tabLimit && <b>{en ? "Tab limit reached" : "Sekme sınırına ulaşıldı"}</b>}
        <span>{notice}</span>
        {listed.length > 0 && (
          <ul className="nx-shell-toast-tabs" aria-label={en ? "Tabs you can close" : "Kapatılabilecek sekmeler"}>
            {listed.map((tab) => (
              <li key={tab.id} className={tab.dirty ? "is-dirty" : undefined}>
                <b>{tab.label}</b>
                <small>{tab.dirty ? (en ? "unsaved" : "kaydedilmemiş") : ago(tab.lastUsed, locale)}</small>
                <button type="button" disabled={tab.dirty} aria-label={en ? `Close ${tab.label} and open the new screen` : `${tab.label} sekmesini kapat ve yeni ekranı aç`} onClick={() => onCloseTab?.(tab.id)}>
                  {en ? "Close" : "Kapat"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="button" className="nx-shell-toast-close" aria-label={en ? "Close" : "Kapat"} onClick={onDismiss}>
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
