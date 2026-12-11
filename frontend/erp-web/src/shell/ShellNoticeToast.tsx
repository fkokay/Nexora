import { AlertTriangle, Info, X } from "lucide-react";
import type { Locale } from "../WorkspaceComponents";
import { isTabCleanupNotice, isTabLimitNotice } from "../useWorkspaceTabs";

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
 * The warning lists the least recently used tabs. The first closure that frees a slot opens the refused screen;
 * after that the panel stays available to close more tabs. Tabs with unsaved changes cannot be closed from here.
 */
export function ShellNoticeToast({ notice, locale, onDismiss, tabs, onCloseTab, openTabCount }: {
  notice: string; locale: Locale; onDismiss: () => void; tabs?: ToastTab[]; onCloseTab?: (tabId: string) => void; openTabCount?: number;
}) {
  if (!notice) return null;
  const tabLimit = isTabLimitNotice(notice);
  const tabCleanup = isTabCleanupNotice(notice);
  const Icon = tabLimit ? AlertTriangle : Info;
  const en = locale === "en";
  const listed = (tabLimit || tabCleanup) && onCloseTab && tabs
    ? [...tabs].sort((a, b) => a.lastUsed - b.lastUsed).slice(0, MAX_LISTED)
    : [];
  return (
    <div className={`nx-shell-toast${tabLimit ? " is-warn" : ""}`} role="status" aria-live="polite">
      <Icon size={17} className="nx-shell-toast-icon" aria-hidden="true" />
      <div className="nx-shell-toast-text">
        {tabLimit && <b>{en ? "Tab limit reached" : "Sekme sınırına ulaşıldı"}</b>}
        {tabCleanup && <b>{en ? "Workspace tabs" : "Çalışma sekmeleri"}</b>}
        <span>{tabCleanup && openTabCount !== undefined
          ? (en ? `${openTabCount} ${openTabCount === 1 ? "tab" : "tabs"} open. ${notice}` : `${openTabCount} sekme açık. ${notice}`)
          : notice}</span>
        {listed.length > 0 && (
          <ul className="nx-shell-toast-tabs" aria-label={en ? "Tabs you can close" : "Kapatılabilecek sekmeler"}>
            {listed.map((tab) => (
              <li key={tab.id} className={tab.dirty ? "is-dirty" : undefined}>
                <b>{tab.label}</b>
                <small>{tab.dirty ? (en ? "unsaved" : "kaydedilmemiş") : ago(tab.lastUsed, locale)}</small>
                <button type="button" disabled={tab.dirty} aria-label={tabLimit
                  ? (en ? `Close ${tab.label} and open the new screen` : `${tab.label} sekmesini kapat ve yeni ekranı aç`)
                  : (en ? `Close ${tab.label}` : `${tab.label} sekmesini kapat`)} onClick={() => onCloseTab?.(tab.id)}>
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
