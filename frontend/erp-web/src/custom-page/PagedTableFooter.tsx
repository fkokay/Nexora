import { useEffect, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RotateCw } from "lucide-react";

import type { ShellAction } from "../page-templates/PageShell";

/**
 * Sunucu sayfalı listenin alt satırı: "{from}–{to} / {total}", üst bilgiler ve Önceki/Sonraki düğmeleri. Toplam küçülüp
 * geçerli sayfa son sayfanın ötesinde kalırsa (ör. kayıtlar silindi) son sayfaya geçilir; sayfa değişince sorgu yeniden çalışır.
 */
export function PagedTableFooter({ page, pageSize, total, meta, onPage, loading = false, onPageSize, settings, refresh, unavailable = false, workspace = false, locale = "tr" }: {
  page: number; pageSize: number; total: number; meta: { label: string; value: string }[]; onPage: (page: number) => void; loading?: boolean;
  onPageSize?: (size: number) => void; settings?: ReactNode; refresh?: ShellAction; unavailable?: boolean; workspace?: boolean; locale?: "tr" | "en";
}) {
  const tr = (turkish: string, english: string) => locale === "tr" ? turkish : english;
  const numberText = (value: number) => new Intl.NumberFormat(locale === "tr" ? "tr-TR" : "en-US").format(value);
  const pages = Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
  const beyond = page > pages;
  useEffect(() => { if (beyond && !loading && !unavailable) onPage(pages); }, [beyond, loading, pages, unavailable]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const range = beyond ? tr("Son sayfaya geçiliyor…", "Going to the last page…")
    : total <= 0 || from > total ? `0 / ${numberText(Math.max(0, total))}` : `${numberText(from)}–${numberText(to)} / ${numberText(total)}`;
  const shownPage = Math.min(page, pages);
  const workspacePages = [...new Set([1, shownPage - 1, shownPage, shownPage + 1, pages])]
    .filter((value) => value >= 1 && value <= pages).sort((a, b) => a - b);
  const workspaceNav = (name: string, target: number, disabled: boolean, Icon: typeof ChevronLeft) =>
    <button type="button" aria-label={name} title={name} disabled={loading || unavailable || disabled} onClick={() => onPage(target)}><Icon size={15} aria-hidden="true" /></button>;
  const workspaceRange = unavailable ? (loading ? tr("Kayıtlar yükleniyor…", "Loading records…") : tr("Kayıt bilgisi yok", "Record count unavailable")) : beyond ? range
    : total > 0 && from <= total ? tr("Kayıtları göster ", "Showing ") + numberText(from) + "–" + numberText(to) + tr(" / Toplam ", " / Total ") + numberText(total)
      : tr("Kayıtları göster ", "Showing ") + "0-0" + tr(" / Toplam ", " / Total ") + numberText(Math.max(0, total));
  if (workspace || onPageSize) return <div className="tenant-page-pager list-workspace-pager">
    <nav className="list-workspace-pagination" aria-label={tr("Sayfalama", "Pagination")}>
      {refresh && <span className="list-workspace-pager-refresh">
        <button type="button" aria-label={refresh.label} title={refresh.disabled ? refresh.disabledReason : refresh.label}
          aria-keyshortcuts={refresh.shortcut} disabled={refresh.disabled || loading} onClick={(event) => refresh.run(event.currentTarget)}>
          <RotateCw size={15} aria-hidden="true" className={loading ? "list-workspace-refresh-spinning" : undefined} />
        </button>
      </span>}
      {workspaceNav(tr("İlk sayfa", "First page"), 1, shownPage <= 1, ChevronsLeft)}
      {workspaceNav(tr("Önceki", "Previous"), shownPage - 1, shownPage <= 1, ChevronLeft)}
      {total > 0 && workspacePages.map((candidate, index) => <span key={candidate}>
        {index > 0 && candidate - workspacePages[index - 1] > 1 && <span className="list-workspace-pager-gap" aria-hidden="true">…</span>}
        <button type="button" aria-label={tr("Sayfa ", "Page ") + candidate} aria-current={candidate === shownPage ? "page" : undefined}
          disabled={loading || unavailable || candidate === shownPage} onClick={() => onPage(candidate)}>{numberText(candidate)}</button>
      </span>)}
      {workspaceNav(tr("Sonraki", "Next"), shownPage + 1, shownPage >= pages, ChevronRight)}
      {workspaceNav(tr("Son sayfa", "Last page"), pages, shownPage >= pages, ChevronsRight)}
    </nav>
    <span className="tenant-page-pager-range" role="status" title={workspaceRange}>{workspaceRange}</span>
    {onPageSize && <div className="list-workspace-page-size">
      <select aria-label={tr("Sayfa başına", "Per page")} value={pageSize} disabled={unavailable || loading} onChange={(event) => onPageSize(Number(event.target.value))}>
        {[...new Set([10, 25, 50, 100, pageSize])].sort((a, b) => a - b).map((size) => <option key={size} value={size}>{tr("Her sayfada ", "")}{numberText(size)}{tr(" kayıt", " records per page")}</option>)}
      </select>
      <ChevronDown size={15} aria-hidden="true" />
    </div>}
    {meta.length > 0 && <span className="tenant-page-pager-meta">
      {meta.map((item, index) => <span key={index} title={item.label + ": " + item.value}>{item.label}: {item.value}</span>)}
    </span>}
    {settings}
  </div>;
  return <div className="tenant-page-pager">
    <span className="tenant-page-pager-range" role="status">{range}</span>
    {meta.length > 0 && <span className="tenant-page-pager-meta">
      {meta.map((item, index) => <span key={`${index}-${item.label}`}>{`${item.label}: ${item.value}`}</span>)}
    </span>}
    <span className="tenant-page-pager-nav">
      <button type="button" className={`tenant-page-button${shownPage <= 1 ? " is-disabled" : ""}`} disabled={shownPage <= 1} onClick={() => onPage(shownPage - 1)}>Önceki</button>
      <span>{`Sayfa ${numberText(shownPage)} / ${numberText(pages)}`}</span>
      <button type="button" className={`tenant-page-button${shownPage >= pages ? " is-disabled" : ""}`} disabled={shownPage >= pages} onClick={() => onPage(shownPage + 1)}>Sonraki</button>
    </span>
  </div>;
}
