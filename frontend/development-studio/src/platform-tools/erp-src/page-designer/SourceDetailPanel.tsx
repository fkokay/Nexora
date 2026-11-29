import { X } from "lucide-react";
import "./panel/component-panel.css";

export type SourceDetail = {
  name: string;
  write: boolean;
  detail: string;
  /** Ne döndürür: sütunların insan etiketleri. */
  columns: string[];
  /** Parametreler: etiket, zorunlu mu ve eşlendiği yer ("Süzgeç › Depo"). */
  parameters: { label: string; required: boolean; from: string }[];
  /** Ne zaman çalışır (kısa metin). */
  runText: string;
  users: { id: string; label: string }[];
  preview?: { columns: string[]; rows: string[][] };
  /** Gelişmiş: teknik adlar yalnız burada. */
  advanced: { operation?: string; parameterNames: string[]; debounceMs?: number };
};

const MAX_COLUMNS = 6;

/** Sağ panelde "Kaynak ayrıntısı" (taslak 19): ne döndürür, parametreler, ne zaman çalışır, kullanan bileşenler, önizleme, gelişmiş. */
export function SourceDetailPanel({ source, canEdit, onSelectUser, onEdit, onClose, onDebounce }: {
  source: SourceDetail; canEdit: boolean;
  onSelectUser: (id: string) => void; onEdit: () => void; onClose: () => void; onDebounce?: (value: number | undefined) => void;
}) {
  const extra = source.columns.length - MAX_COLUMNS;
  return <div className="cpanel cpanel-source-detail" data-part="source-detail">
    <header className="cpanel-head cpanel-inspector-head">
      <div className="cpanel-title"><b>{source.name}</b><small>{source.detail}</small></div>
      <span className="cpanel-kind-pill">{source.write ? "Yazma" : "Okuma"}</span>
      <button type="button" className="pd-icon-button" aria-label="Kaynak ayrıntısını kapat" onClick={onClose}><X size={15}/></button>
    </header>
    <p className="cpanel-note">Kaynak ayrıntısı</p>
    {!source.write && <section className="cpanel-sec" data-part="returns"><h4>Ne döndürür · {source.columns.length} sütun</h4>
      {source.columns.length === 0 ? <p className="cpanel-note">Sütun bilgisi yok.</p>
        : <p className="cpanel-chips">{source.columns.slice(0, MAX_COLUMNS).map((column) => <span className="cpanel-chip" key={column}>{column}</span>)}{extra > 0 && <span className="cpanel-chip is-more">+ tümü ({extra} sütun daha)</span>}</p>}</section>}
    <section className="cpanel-sec" data-part="parameters"><h4>Parametreler</h4>
      {source.parameters.length === 0 ? <p className="cpanel-note">Parametre yok.</p>
        : <ul className="cpanel-param-list">{source.parameters.map((parameter) => <li key={parameter.label}><b>{parameter.label}{parameter.required ? " *" : ""}</b><small>← {parameter.from || "Eşlenmedi"}</small></li>)}</ul>}</section>
    <section className="cpanel-sec" data-part="runs"><h4>Ne zaman çalışır</h4><p className="cpanel-note">{source.runText}</p></section>
    <section className="cpanel-sec" data-part="users"><h4>Kullanan bileşenler</h4>
      {source.users.length === 0 ? <p className="cpanel-note">Hiçbir bileşen bu kaynağı kullanmıyor.</p>
        : <p className="cpanel-chips">{source.users.map((user) => <button type="button" className="cpanel-chip" key={user.id} onClick={() => onSelectUser(user.id)}>{user.label}</button>)}</p>}
      <p className="cpanel-note">Kullanan bileşenler tuvalde halka ile vurgulanır; çipe tıklayarak seçebilirsiniz.</p></section>
    {source.preview && source.preview.rows.length > 0 && <section className="cpanel-sec" data-part="preview"><h4>Önizleme · {source.preview.rows.length} örnek satır</h4>
      <table className="cpanel-preview"><thead><tr>{source.preview.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{source.preview.rows.map((row, index) => <tr key={index}>{row.map((cell, at) => <td key={at}>{cell}</td>)}</tr>)}</tbody></table></section>}
    <section className="cpanel-sec" data-part="advanced"><details><summary>Gelişmiş</summary><div className="cpanel-body">
      {source.advanced.operation && <div>İşlem: <code>{source.advanced.operation}</code></div>}
      {source.advanced.parameterNames.length > 0 && <div>Parametre: {source.advanced.parameterNames.map((name) => <code key={name}>{name} </code>)}</div>}
      <label className="cpanel-q">Bekleme süresi (ms)<input type="number" min="0" max="60000" value={source.advanced.debounceMs ?? ""} placeholder="Varsayılan" disabled={!canEdit || !onDebounce}
        onChange={(event) => onDebounce?.(event.target.value === "" ? undefined : Math.max(0, Math.min(60000, Number(event.target.value) || 0)))}/></label>
      <button type="button" className="pd-button small" onClick={onEdit}>Kaynağı düzenle…</button>
    </div></details></section>
  </div>;
}
