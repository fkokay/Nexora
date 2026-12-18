import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MutableRefObject } from "react";
import { ArrowLeft, ChevronRight, Database, Plus, Search, X } from "lucide-react";
import { localizedText as tx } from "../../locale";
import type { SqlSchemaTable } from "../reportTypes";
import "./report-sql-schema-dialog.css";

const tableKey = ({ schema, name }: SqlSchemaTable) => JSON.stringify([schema, name]);
const identifier = (part: string) => "[" + part.replaceAll("]", "]]") + "]";
const RESULT_LIMIT = 20;
const NARROW_QUERY = "(max-width: 650px)";

export function ReportSqlSchemaDialog({ tables, english, opener, onClose, onInsert }: {
  tables: readonly SqlSchemaTable[];
  english: boolean;
  opener: MutableRefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onInsert: (token: string) => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const rowButtons = useRef(new Map<string, HTMLButtonElement>());
  const [text, setText] = useState("");
  const [selectedKey, setSelectedKey] = useState("");
  const [mobilePane, setMobilePane] = useState<"tables" | "fields">("tables");
  const focusNext = useRef<"back" | "table" | null>(null);
  const locale = english ? "en-US" : "tr-TR";
  const visibleTables = useMemo(() => {
    const query = text.trim().toLocaleLowerCase(english ? "en" : "tr");
    return tables.flatMap(table => {
      const columns = table.columns.filter(column =>
        !query || `${table.schema}.${table.name} ${column.name}`.toLocaleLowerCase(english ? "en" : "tr").includes(query));
      return columns.length ? [{ ...table, columns }] : [];
    }).slice(0, RESULT_LIMIT);
  }, [english, tables, text]);
  const current = visibleTables.find(table => tableKey(table) === selectedKey) ?? visibleTables[0];
  const key = current && tableKey(current);

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    const returnTo = opener.current;
    modal.showModal();
    search.current?.focus();
    return () => {
      if (modal.open) modal.close();
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    };
  }, [opener]);

  useLayoutEffect(() => {
    if (focusNext.current === "back" && mobilePane === "fields") back.current?.focus();
    else if (focusNext.current === "table" && mobilePane === "tables" && key) rowButtons.current.get(key)?.focus();
    focusNext.current = null;
  }, [key, mobilePane]);

  function preview(table: SqlSchemaTable) {
    setSelectedKey(tableKey(table));
    if (window.matchMedia?.(NARROW_QUERY).matches) focusNext.current = "back";
    setMobilePane("fields");
  }

  function tableNavigation(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === "Home" ? 0 : event.key === "End" ? visibleTables.length - 1
      : event.key === "ArrowUp" ? Math.max(0, index - 1)
      : event.key === "ArrowDown" ? Math.min(visibleTables.length - 1, index + 1) : -1;
    if (next < 0) return;
    event.preventDefault();
    const nextKey = tableKey(visibleTables[next]);
    setSelectedKey(nextKey);
    rowButtons.current.get(nextKey)?.focus();
  }
  const count = visibleTables.length;
  return <dialog ref={dialog} className="report-sql-schema-dialog" aria-modal="true" aria-labelledby={id + "-title"}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) {
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    } }}>
    <header className="report-schema-head">
      <span className="report-schema-heading-icon" aria-hidden="true"><Database size={17} /></span>
      <div><h2 id={id + "-title"}>{tx("Tablo ve alanlar", "Tables and fields")}</h2>
        <p>{tx("Bir tablo veya alan seçin; adı sorgu alanına eklenir.", "Select a table or field to insert its name into the query.")}</p></div>
      <button type="button" className="report-schema-icon-button report-schema-close" aria-label={tx("Kapat", "Close")} onClick={onClose}><X size={17} aria-hidden="true" /></button>
    </header>

    <label className="report-schema-search">
      <Search size={16} aria-hidden="true" />
      <input ref={search} type="search" aria-label={tx("Tablo veya alan ara", "Search table or field")}
        placeholder={tx("Tablo veya alan ara…", "Search table or field…")} value={text} onChange={event => {
          setText(event.target.value);
          setMobilePane("tables");
        }} />
      <span aria-live="polite">{count.toLocaleString(locale)}{count !== tables.length ? " / " + tables.length.toLocaleString(locale) : ""} {tx("tablo", "tables")}</span>
    </label>

    {current ? <div className="report-schema-browser" data-mobile-pane={mobilePane}>
      <section className="report-schema-catalog" aria-label={tx("Tablolar", "Tables")}>
        <h3>{tx("Tablolar", "Tables")}</h3>
        <ul>
          {visibleTables.map((table, index) => {
            const candidate = tableKey(table);
            return <li key={candidate}>
              <button type="button" aria-pressed={candidate === key}
                ref={node => { if (node) rowButtons.current.set(candidate, node); else rowButtons.current.delete(candidate); }}
                onClick={() => preview(table)} onKeyDown={event => tableNavigation(event, index)}>
                <span><small>{table.schema}</small><strong>{table.name}</strong></span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </li>;
          })}
        </ul>
      </section>
      <section className="report-schema-fields" aria-label={tx("Seçili tablonun alanları", "Fields of the selected table")}>
        <header>
          <button ref={back} type="button" className="report-schema-icon-button report-schema-back"
            aria-label={tx("Tablolara dön", "Back to tables")} onClick={() => {
              focusNext.current = "table"; setMobilePane("tables");
            }}><ArrowLeft size={15} aria-hidden="true" /></button>
          <div className="report-schema-table-id"><strong>{current.schema}.{current.name}</strong>
            <span>{current.columns.length.toLocaleString(locale)} {tx("alan", "fields")}</span></div>
          <button type="button" className="report-schema-text-button"
            onClick={() => onInsert(`${identifier(current.schema)}.${identifier(current.name)}`)}><Plus size={15} aria-hidden="true" />{tx("Tabloyu ekle", "Insert table")}</button>
        </header>
        <div className="report-schema-field-scroll">
          <table aria-label={tx(`${current.name} alanları`, `${current.name} fields`)}>
            <thead><tr><th scope="col">{tx("Alan adı", "Field name")}</th><th scope="col">{tx("Veri türü", "Data type")}</th><th scope="col">{tx("Ekle", "Insert")}</th></tr></thead>
            <tbody>{current.columns.map(column => <tr key={column.name}>
              <td>{column.name}</td><td>{column.dataType}</td><td><button className="report-schema-icon-button report-schema-insert" type="button"
                aria-label={tx(`${column.name} alanını ekle`, `Insert ${column.name} field`)} onClick={() => onInsert(identifier(column.name))}><Plus size={15} aria-hidden="true" /></button></td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
    </div> : <div className="report-schema-no-results" role="status">{tx("Eşleşen tablo veya alan yok.", "No matching tables or fields.")}</div>}

    <footer className="report-schema-footer"><span>{tx("Eklenen ad SQL sorgusuna yazılır. Sorgu çalıştırılmaz.", "The name is inserted into the SQL editor. No query is run.")}</span>
      <button className="report-schema-text-button report-schema-done" type="button" onClick={onClose}>{tx("Tamam", "Done")}</button></footer>
  </dialog>;
}
