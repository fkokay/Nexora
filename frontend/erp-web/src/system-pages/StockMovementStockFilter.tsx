import { useEffect, useRef, useState } from "react";
import SearchableRecordPicker, { type SearchableRecordOption } from "../SearchableRecordPicker";
import type { QueryState } from "../custom-page/usePageQueries";

export const movementStockFilter = Symbol("movementStockFilter");
const PAGE_SIZE = 25;

export function movementStockOption(row: Record<string, unknown>): SearchableRecordOption | null {
  const balance = row.balance as { stockItemId?: unknown; code?: unknown; name?: unknown } | null | undefined;
  if (typeof balance?.stockItemId !== "string" || !balance.stockItemId) return null;
  const label = [balance.code, balance.name].filter((value) => typeof value === "string" && value).join(" · ");
  return { id: balance.stockItemId, label: label || "Seçili stok" };
}

export function StockMovementStockFilter({ id, label, value, selectedLabel, disabled, load, onChange }: {
  id: string; label: string; value: string; selectedLabel?: string; disabled: boolean;
  load: (parameters: { q: string; page: number; pageSize: number }) => Promise<QueryState>;
  onChange: (value?: string) => void;
}) {
  const [results, setResults] = useState<{ q: string; page: number; options: SearchableRecordOption[]; count: number; loading: boolean; error: string }>(
    { q: "", page: 1, options: [], count: 0, loading: false, error: "" });
  const [picked, setPicked] = useState<SearchableRecordOption | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<symbol | undefined>(undefined);
  useEffect(() => () => { latest.current = undefined; window.clearTimeout(timer.current); }, []);

  function search(q: string, page: number, debounce = false) {
    const ticket = Symbol();
    latest.current = ticket;
    window.clearTimeout(timer.current);
    setResults((previous) => ({
      q, page, options: [], count: q === previous.q ? previous.count : 0, loading: true, error: "",
    }));
    timer.current = window.setTimeout(() => {
      void load({ q: q.trim(), page, pageSize: PAGE_SIZE }).then((result) => {
        if (ticket !== latest.current) return;
        const options = result.rows.flatMap((row) => {
          const option = movementStockOption(row);
          return option ? [option] : [];
        });
        setResults({ q, page, options, count: result.rowCount, loading: false, error: result.error });
      });
    }, debounce ? 180 : 0);
  }

  const pageCount = Math.max(1, Math.ceil(results.count / PAGE_SIZE));
  return <div className="tenant-page-input tenant-page-input-lookup tenant-page-filter-searchable">
    <label htmlFor={id}>{label}</label>
    <SearchableRecordPicker id={id} title="Stok seç" triggerLabel={label} triggerVariant="ellipsis"
      placeholder="Stok seçin" searchPlaceholder="Stok kodu veya adıyla ara" emptyMessage="Eşleşen stok bulunamadı."
      options={results.options} selectedId={value}
      selectedLabel={value ? picked?.id === value ? picked.label : selectedLabel || "Seçili stok" : undefined}
      clearable={Boolean(value)} clearLabel="Stok seçimini kaldır" disabled={disabled}
      serverFiltered paginated modalKeyboard loading={results.loading} error={results.error} totalCount={results.count}
      onSearchChange={(q) => search(q, 1, q !== "")}
      onSelect={(next) => {
        const option = results.options.find((item) => item.id === next);
        if (next && !option) return;
        setPicked(option ?? null);
        onChange(next || undefined);
      }}
      footer={!results.error && pageCount > 1 ? <div className="document-record-pagination" aria-label="Stok sonuçları sayfaları">
        <button type="button" disabled={results.loading || results.page <= 1} onClick={() => search(results.q, results.page - 1)}>Önceki</button>
        <span role="status">Sayfa {results.page} / {pageCount}</span>
        <button type="button" disabled={results.loading || results.page >= pageCount} onClick={() => search(results.q, results.page + 1)}>Sonraki</button>
      </div> : undefined} />
  </div>;
}
