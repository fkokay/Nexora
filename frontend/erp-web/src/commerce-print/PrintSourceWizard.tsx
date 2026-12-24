import { useEffect, useRef, useState } from "react";
import { approvedReportSources, relationCardinalityLabels, authorizedReportRunner, previewApprovedSources, sourceSelectionKey, type ApprovedReportId, type RunReport, type SourcePreview, type SourceSelection } from "./approvedReportSources";
import "./print-source-wizard.css";

export function PrintSourceWizard({ token, orderCode, disabled, run, value, onBind }: { token: string; orderCode: string; disabled: boolean; run?: RunReport; value?: SourceSelection; onBind?: (value?: SourceSelection) => void }) {
  const [selection, setSelection] = useState<SourceSelection>({});
  const [results, setResults] = useState<SourcePreview[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<ApprovedReportId | "all">("all");
  const [fieldSearch, setFieldSearch] = useState("");
  const current = useRef<AbortController | null>(null);
  useEffect(() => {
    setSelection(value ?? {}); setResults([]); setError(""); setBusy(false);
    setScope("all"); setFieldSearch("");
    return () => { current.current?.abort(); current.current = null; };
  }, [token, orderCode, sourceSelectionKey(value)]);
  function changeSource(id: ApprovedReportId, fields: string[]) {
    current.current?.abort(); current.current = null;
    setBusy(false); setResults([]); setError("");
    setSelection(previous => {
      const next = { ...previous };
      if (fields.length) next[id] = fields; else delete next[id];
      return next;
    });
  }
  async function preview() {
    current.current?.abort();
    const controller = new AbortController(); current.current = controller;
    setBusy(true); setResults([]); setError("");
    try {
      const data = await previewApprovedSources(orderCode, selection, run ?? authorizedReportRunner(token), controller.signal);
      if (!controller.signal.aborted) setResults(data);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Önizleme alınamadı.");
    } finally {
      if (current.current === controller) { current.current = null; setBusy(false); }
    }
  }
  const normalizedSearch = fieldSearch.trim().toLocaleLowerCase("tr-TR");
  const visibleSources = approvedReportSources.filter(source => scope === "all" || source.id === scope)
    .map(source => ({ ...source, fields: source.fields.filter(([key, label]) =>
      !normalizedSearch || `${key} ${label}`.toLocaleLowerCase("tr-TR").includes(normalizedSearch)) }))
    .filter(source => source.fields.length > 0);
  const selectedFieldCount = Object.values(selection).reduce((count, fields) => count + fields.length, 0);
  return <details className="nx-print-source-wizard">
    <summary>Veri kaynağı sihirbazı</summary>
    <p>Açık sipariş: {orderCode}. Kaynaklar açık belgeye göre ilişkilendirilir. Onaylı seçim rapor sonuna ayrı tablolar olarak eklenir.</p>
    <div className="nx-print-source-context">
      <label>Kaynak kapsamı<select value={scope} onChange={event => setScope(event.currentTarget.value as ApprovedReportId | "all")}>
        <option value="all">Tüm onaylı kaynaklar</option>{approvedReportSources.map(source => <option key={source.id} value={source.id}>{source.label}</option>)}
      </select></label>
      <label>Alan ara<input type="search" value={fieldSearch} onChange={event => setFieldSearch(event.currentTarget.value)} placeholder="Alan adı veya kodu" /></label>
      <p role="status">{selectedFieldCount} alan seçili. İlişkili kaynaklar ayrı tablolar olarak kalır; satırları birleştirilmez.</p>
    </div>
    {!visibleSources.length && <p role="status">Bu kaynak kapsamında eşleşen alan bulunamadı.</p>}
    {visibleSources.map(source => <details className="nx-print-source-choice" key={source.id} open={scope !== "all" || normalizedSearch ? true : undefined}><summary>{source.label} ({selection[source.id]?.length ?? 0})</summary>
      <div className="nx-print-source-relation"><span>İlişki: {source.relation.path}</span><span>{relationCardinalityLabels[source.relation.cardinality]}{source.relation.verifyCustomer && " · Cari eşleşmesi doğrulanır"}</span></div>
      {source.fields.map(([key, label]) => <label key={key}><input type="checkbox" checked={selection[source.id]?.includes(key) ?? false} disabled={disabled || busy}
        onChange={event => changeSource(source.id, event.currentTarget.checked ? [...(selection[source.id] ?? []), key] : (selection[source.id] ?? []).filter(field => field !== key))} />{label}</label>)}
    </details>)}
    <button type="button" className="secondary" disabled={disabled || busy || !Object.keys(selection).length} onClick={() => void preview()}>{busy ? "Yükleniyor…" : "Veri önizlemesi"}</button>
    {error && <p role="alert">{error}</p>}
    {onBind && results.length > 0 && <button type="button" className="secondary" disabled={disabled || busy || results.some(result => result.truncated)} onClick={() => onBind(selection)}>Rapor sonuna bağla</button>}
    {onBind && value && <button type="button" className="secondary" disabled={disabled || busy} onClick={() => onBind(undefined)}>Kaynak bağını kaldır</button>}
    {results.some(result => result.truncated) && <p role="status">50 kayıttan fazla veri var; kısmi kaynak baskıya bağlanamaz.</p>}
    {results.map(result => <section key={result.source} aria-label={approvedReportSources.find(source => source.id === result.source)!.label}>
      <h4>{approvedReportSources.find(source => source.id === result.source)!.label}</h4>
      <p>{result.totalCount} kayıt{result.truncated ? " · İlk 50 kayıt gösteriliyor" : ""}</p>
      <div className="nx-print-source-table"><table><thead><tr>{result.columns.map(column => <th key={column}>{approvedReportSources.find(source => source.id === result.source)?.fields.find(([key]) => key === column)?.[1]}</th>)}</tr></thead>
        <tbody>{result.rows.map((row, index) => <tr key={index}>{result.columns.map(column => <td key={column}>{row[column] == null ? "—" : String(row[column])}</td>)}</tr>)}</tbody></table></div>
    </section>)}
  </details>;
}
