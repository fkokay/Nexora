import { useEffect, useRef, useState } from "react";
import SearchableRecordPicker from "../SearchableRecordPicker";
import { DOCUMENT_LOOKUP_PAGE_SIZE, lookupLabel, searchOptionsPage, type LookupRow } from "./documentApi";

type Results = { query: string; page: number; rows: LookupRow[]; totalCount?: number; loading: boolean; error?: string };

export function DocumentRecordPicker({ id, label, kind, operation, token, value, selectedLabel, required, disabled, onChange, placeholder, describedBy }: {
  id: string; label: string; kind: "stock" | "customer" | "supplier"; operation: string; token?: string;
  value: string; selectedLabel: string; required: boolean; disabled: boolean;
  placeholder?: string;
  describedBy?: string;
  onChange: (value: string, row: Record<string, unknown> | null, label: string) => void;
}) {
  const [results, setResults] = useState<Results>({ query: "", page: 1, rows: [], loading: false });
  const request = useRef<symbol | undefined>(undefined);
  useEffect(() => () => { request.current = undefined; }, [operation, token]);
  const copy = kind === "stock" ? { title: "Stok seç", search: "Stok kodu veya adıyla ara" }
    : kind === "supplier" ? { title: "Tedarikçi seç", search: "Tedarikçi kodu veya unvanıyla ara" }
      : { title: "Cari seç", search: "Cari kodu veya unvanıyla ara" };

  const search = (query: string, page: number) => {
    const ticket = Symbol();
    request.current = ticket;
    setResults((previous) => ({ query, page, rows: [], totalCount: query === previous.query ? previous.totalCount : undefined, loading: true }));
    void searchOptionsPage(operation, query.trim(), page, token).then(({ rows, totalCount }) => {
      if (request.current === ticket) setResults({ query, page, rows, totalCount, loading: false });
    }).catch((failure: unknown) => {
      if (request.current === ticket) setResults({
        query, page, rows: [], loading: false,
        error: failure instanceof Error ? failure.message : "Arama yapılamadı.",
      });
    });
  };
  const lastPage = results.totalCount === undefined ? undefined : Math.max(1, Math.ceil(results.totalCount / DOCUMENT_LOOKUP_PAGE_SIZE));
  const showPaging = !results.error && (results.page > 1 || (lastPage ?? 1) > 1);
  return <SearchableRecordPicker id={id} title={copy.title} triggerLabel={label}
    triggerVariant="ellipsis" describedBy={describedBy} placeholder={placeholder ?? copy.title} searchPlaceholder={copy.search} emptyMessage="Sonuç bulunamadı."
    options={results.rows.map((row) => ({ id: row.id, label: lookupLabel(row) }))}
    onSelect={(next) => {
      if (!next) { onChange("", null, ""); return; }
      const row = results.rows.find((item) => item.id === next);
      if (row) onChange(next, row as unknown as Record<string, unknown>, lookupLabel(row));
    }}
    onSearchChange={(query) => search(query, 1)}
    selectedId={value} selectedLabel={value ? selectedLabel || value : undefined}
    required={required} clearable={!required && !!value} disabled={disabled}
    loading={results.loading} error={results.error} totalCount={results.totalCount} serverFiltered paginated modalKeyboard
    footer={showPaging ? <div className="document-record-pagination" aria-label="Seçim sonuçları sayfaları">
      <button type="button" disabled={!results.loading && results.page === 1} aria-disabled={results.loading || undefined}
        onClick={() => { if (!results.loading && results.page > 1) search(results.query, results.page - 1); }}>Önceki</button>
      <span role="status">Sayfa {results.page}{lastPage === undefined ? "" : ` / ${lastPage}`}</span>
      <button type="button" disabled={!results.loading && (lastPage === undefined || results.page >= lastPage)} aria-disabled={results.loading || undefined}
        onClick={() => { if (!results.loading && lastPage !== undefined && results.page < lastPage) search(results.query, results.page + 1); }}>Sonraki</button>
    </div> : undefined} />;
}
