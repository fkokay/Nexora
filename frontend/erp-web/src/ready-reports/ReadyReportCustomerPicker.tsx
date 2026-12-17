import { useEffect, useRef, useState } from "react";
import SearchableRecordPicker from "../SearchableRecordPicker";
import { api } from "../erpApi";
import type { Locale } from "../WorkspaceComponents";

export type ReportCustomer = { id: string; code: string; name: string; type?: string };
type CustomerPage = { items: ReportCustomer[]; totalCount: number };
const pageSize = 25;
export const reportCustomerLabel = (row: ReportCustomer) => [row.code, row.name].filter(Boolean).join(" · ");

export function ReadyReportCustomerPicker({ id, token, locale, disabled, selected, onChange }: { id: string; token: string; locale: Locale;
  disabled?: boolean; selected: ReportCustomer | null; onChange: (customer: ReportCustomer | null) => void }) {
  const en = locale === "en";
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<{ token: string; query: string; page: number; items: ReportCustomer[]; totalCount?: number;
    loading: boolean; error?: string }>();
  const current = state?.token === token ? state : undefined;
  useEffect(() => () => request.current?.abort(), [token]);
  function search(query: string, page: number) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState((previous) => ({ token, query, page, items: [], loading: true,
      totalCount: previous?.token === token && previous.query === query ? previous.totalCount : undefined }));
    const params = new URLSearchParams({ q: query.trim(), page: String(page), pageSize: String(pageSize) });
    void api<CustomerPage>("/api/customers/?" + params, token, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setState({ token, query, page, items: result.items, totalCount: result.totalCount, loading: false });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ token, query, page, items: [], loading: false,
        error: error instanceof Error ? error.message : en ? "Account search failed." : "Cari araması yapılamadı." });
    });
  }
  const last = Math.max(1, Math.ceil((current?.totalCount ?? 0) / pageSize));
  return <SearchableRecordPicker id={id} locale={locale} title={en ? "Select an account" : "Cari seç"}
    triggerLabel={en ? "Account" : "Cari"} triggerVariant="ellipsis" placeholder={en ? "All accounts" : "Tüm cariler"}
    selectedId={selected?.id ?? ""} selectedLabel={selected ? reportCustomerLabel(selected) : undefined}
    clearable={!!selected} disabled={disabled} modalKeyboard serverFiltered paginated
    options={(current?.items ?? []).map((item) => ({ id: item.id, label: reportCustomerLabel(item) }))}
    searchPlaceholder={en ? "Account code or name" : "Cari kodu veya unvanıyla ara"}
    emptyMessage={en ? "No matching accounts." : "Eşleşen cari bulunamadı."}
    totalCount={current?.totalCount} loading={current?.loading} error={current?.error}
    onSearchChange={(query) => search(query, 1)} onSelect={(next) => {
      if (!next) { onChange(null); return; }
      const item = current?.items.find((row) => row.id === next);
      if (item) onChange(item);
    }}
    footer={current && !current.error && last > 1 ? <div className="document-record-pagination" aria-label={en ? "Account pages" : "Cari sonuç sayfaları"}>
      <button type="button" disabled={current.loading || current.page === 1} onClick={() => search(current.query, current.page - 1)}>{en ? "Previous" : "Önceki"}</button>
      <span aria-live="polite">{current.page} / {last}</span>
      <button type="button" disabled={current.loading || current.page >= last} onClick={() => search(current.query, current.page + 1)}>{en ? "Next" : "Sonraki"}</button>
    </div> : undefined} />;
}
