import type { ReactNode } from "react";
import { Check, FileText, Layers3, Plus, Workflow, X } from "lucide-react";
import { GENERAL, type DocumentSummary, type RuleRowView } from "./rulesModel";

export type DocumentListItem = DocumentSummary & { count: number; hasDraft: boolean };

export function DocumentList({ items, selected, onSelect }: { items: DocumentListItem[]; selected: string; onSelect: (document: string) => void }) {
  return <nav aria-label="Belgeler">
    <div className="rules-nav-label">BELGELER</div>
    {items.map((item) => <button type="button" key={item.document} className={selected === item.document ? "selected" : ""} onClick={() => onSelect(item.document)}>
      <FileText size={16} aria-hidden="true"/><span>{item.label}</span>
      {item.hasDraft && <i className="rules-draft-dot" title="Taslak var" aria-label="taslak var">taslak</i>}
      <b title="Yayındaki kural sayısı">{item.count}</b>
    </button>)}
    <div className="rules-general">
      <button type="button" className={selected === GENERAL ? "selected" : ""} onClick={() => onSelect(GENERAL)}>
        <Layers3 size={16} aria-hidden="true"/><span>{GENERAL}</span>
      </button>
    </div>
  </nav>;
}

/** "Şu olunca · şu koşulda → şunu yap" satırları. */
export function RuleRows({ rows, canWrite, canPublish, busy, onOpen, onPublish, onAdd, addDisabledReason }: {
  rows: RuleRowView[]; canWrite: boolean; canPublish: boolean; busy: boolean;
  onOpen: (id: string) => void; onPublish: (id: string) => void; onAdd: () => void; addDisabledReason?: string;
}) {
  return <div className="rules-rows">
    <div className="rules-rows-head">
      <span>Her satır tetikleyicisini, koşullarını ve çalıştırdığı akışı birlikte gösterir.</span>
      {canWrite && <button type="button" className="rules-add" disabled={!!addDisabledReason} title={addDisabledReason} onClick={onAdd}><Plus size={14} aria-hidden="true"/>Kural ekle</button>}
    </div>
    {rows.length === 0
      ? <p className="rules-empty-inline">Bu belge için otomatik kural yok. Olay ve koşul ekleyerek bir akış başlatabilirsiniz.</p>
      : <ul>{rows.map((row) => <li key={row.id}>
        <button type="button" className="rules-row" onClick={() => onOpen(row.id)}>
          <span className="rules-row-text">Şu olunca <strong>{row.trigger}</strong> · şu koşulda <em className="rules-chip">{row.conditions}</em></span>
          <span className="rules-arrow" aria-hidden="true">→</span>
          <span className="rules-flowlink"><Workflow size={13} aria-hidden="true"/>{row.flow}</span>
          <span className={`rules-badge ${row.draft ? "draft" : "live"}`}>{row.status}</span>
        </button>
        {row.draft && canPublish && <button type="button" className="rules-row-publish" disabled={busy} onClick={() => onPublish(row.id)}><Check size={13} aria-hidden="true"/>Yayınla</button>}
      </li>)}</ul>}
  </div>;
}

export function SidePanel({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  return <div className="rules-drawer-wrap">
    <div className="rules-drawer-shade" onClick={onClose} aria-hidden="true"/>
    <aside className="rules-drawer" role="dialog" aria-modal="true" aria-label={title}>
      <header><div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>
        <button type="button" className="rules-drawer-close" aria-label="Kapat" onClick={onClose}><X size={16}/></button></header>
      <div className="rules-drawer-body">{children}</div>
    </aside>
  </div>;
}
