import { forwardRef, useRef, type CSSProperties, type KeyboardEventHandler, type ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import "./list-page-v2.css";
import { useVisibleContentTab } from "../design/useVisibleContentTab";

export type RecordDetailTag = { label: ReactNode; tone?: "ok" | "warn" | "bad" | "off" | "info" };
export type RecordDetailMetric = {
  label: string;
  value: ReactNode;
  unit?: ReactNode;
  subline?: ReactNode;
  tone?: "default" | "warn" | "bad" | "ok";
};
export type RecordDetailTab = { id: string; label: string };
export type RecordDetailFact = { label: string; value?: ReactNode };
export type RecordDetailRelated = { label: string; code?: string; onClick?: () => void; disabled?: boolean; title?: string };
export type RecordDetailPanelProps = {
  ariaLabel: string;
  className?: string;
  style?: CSSProperties;
  code?: ReactNode;
  kind?: ReactNode;
  subtitle?: ReactNode;
  title: ReactNode;
  tags?: ReactNode;
  metrics?: RecordDetailMetric[];
  tabs?: RecordDetailTab[];
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  facts?: RecordDetailFact[];
  relatedLabel?: string;
  related?: RecordDetailRelated[];
  actions?: ReactNode;
  note?: ReactNode;
  danger?: { label: string; onClick: () => void; disabled?: boolean };
  onOpen?: () => void;
  openDisabled?: boolean;
  showClose?: boolean;
  onClose: () => void;
  children?: ReactNode;
  error?: ReactNode;
  emptyMessage?: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLElement>;
  tabIndex?: number;
};

/** Shared right-hand summary for list records. Screens supply data and keep ownership of their drawer behavior. */
export const RecordDetailPanel = forwardRef<HTMLElement, RecordDetailPanelProps>(function RecordDetailPanel(
  { ariaLabel, className, style, code, kind, subtitle, title, tags, metrics = [], tabs, activeTab, onTabChange, facts = [], relatedLabel, related = [], actions, note, danger, onOpen, openDisabled, showClose = true, onClose, children, error, emptyMessage, onKeyDown, tabIndex },
  ref,
) {
  const strip = useRef<HTMLDivElement>(null);
  useVisibleContentTab(strip, emptyMessage == null ? (activeTab ?? "") : "");
  return (
    <aside ref={ref} className={`nx-detail${className ? ` ${className}` : ""}`} style={style} aria-label={ariaLabel} tabIndex={tabIndex} onKeyDown={onKeyDown}>
      {emptyMessage != null ? <p className="nx-detail-empty">{emptyMessage}</p> : <>
      <header className="nx-detail-head">
        <div className="nx-detail-top">
          <h3>{title}</h3>
          <div className="nx-detail-actions">
            {onOpen && <button type="button" className="nx-detail-open" aria-label="Aç (Enter)" onClick={onOpen} disabled={openDisabled}><Maximize2 size={13} aria-hidden="true" /><span>Aç</span><kbd>Enter</kbd></button>}
            {showClose && <button type="button" className="nx-detail-close" aria-label="Detay panelini kapat" title="Detay panelini kapat (Ctrl+.)" onClick={onClose}><X size={15} aria-hidden="true" /></button>}
          </div>
        </div>
        {(subtitle != null || code != null || kind != null) && <div className="nx-detail-subtitle">{subtitle ?? <>{code != null && <span className="nx-code">{code}</span>}{kind != null && <>{code != null ? " · " : ""}<span className="nx-detail-kind">{kind}</span></>}</>}</div>}
        {tags && <div className="nx-detail-tags">{tags}</div>}
      </header>
      {metrics.length > 0 && <div className={`nx-detail-metrics nx-detail-metrics-${metrics.length === 1 ? "one" : "two"}`}>
        {metrics.map((metric, index) => <div className={`nx-detail-metric${metric.tone && metric.tone !== "default" ? ` is-${metric.tone}` : ""}`} key={`${metric.label}-${index}`}>
          <small>{metric.label}</small><b>{metric.value}{metric.unit != null && <span className="nx-detail-unit"> {metric.unit}</span>}</b>{metric.subline != null && <span className="nx-detail-subline">{metric.subline}</span>}
        </div>)}
      </div>}
      {tabs && tabs.length > 0 && <div className="nx-detail-tabs" role="tablist" ref={strip} aria-label={`${ariaLabel} sekmeleri`}>
        {tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? "is-active" : undefined} onClick={() => onTabChange?.(tab.id)}>{tab.label}</button>)}
      </div>}
      {error && <div className="nx-detail-error" role="alert">{error}</div>}
      {facts.length > 0 && <dl className="nx-detail-facts">{facts.map((fact, index) => <div key={`${fact.label}-${index}`}><dt>{fact.label}</dt><dd>{fact.value == null || fact.value === "" ? "—" : fact.value}</dd></div>)}</dl>}
      {children}
      {related.length > 0 && <section className="nx-detail-related"><h4>{relatedLabel ?? "İlgili kayıtlar"}</h4>{related.map((item, index) => <button type="button" key={`${item.label}-${index}`} onClick={item.onClick} disabled={item.disabled || !item.onClick} title={item.title}><span>{item.label}</span>{item.code && <span className="nx-detail-related-code nx-code">{item.code}</span>}<span className="nx-detail-chevron" aria-hidden="true">›</span></button>)}</section>}
      {note != null && <div className="nx-detail-note">{note}</div>}
      {(actions != null || danger) && <footer className="nx-detail-foot">{actions}{danger && <button type="button" className="is-danger" disabled={danger.disabled} onClick={danger.onClick}>{danger.label}</button>}</footer>}
      </>}
    </aside>
  );
});
