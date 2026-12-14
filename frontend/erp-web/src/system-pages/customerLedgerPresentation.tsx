import { ArrowRight, FileText } from "lucide-react";
import { useId, type CSSProperties } from "react";
import SearchableRecordPicker from "../SearchableRecordPicker";
import type { LookupOption } from "../custom-page/LookupInput";
import "./customer-ledger-presentation.css";

// Client-side presentation only. The API's published definition, query bindings and
// company overrides remain untouched.
export const customerLedgerPresentation = Symbol("customerLedgerPresentation");

type PickerProps = {
  inputId: string;
  label: string;
  raw: string;
  placeholder: string;
  disabled: boolean;
  allowClear: boolean;
  options: LookupOption[];
  loading: boolean;
  error?: string;
  selected?: { value: string; label: string } | null;
  onSearch: (text: string) => void;
  onChange: (value: string, row: Record<string, unknown> | null, label: string) => void;
};

export function CustomerLedgerPicker({ inputId, label, raw, placeholder, disabled, allowClear, options, loading, error, selected, onSearch, onChange }: PickerProps) {
  const rows = new Map(options.filter((row) => row.value).map((row) => [row.value, row]));
  const selectedRow = rows.get(raw);
  const selectedLabel = selected?.value === raw ? selected.label : selectedRow?.label ?? raw;
  return <div className="customer-ledger-picker">
    <label htmlFor={inputId}><span>{label}</span></label>
    <SearchableRecordPicker id={inputId} triggerLabel={label} triggerVariant="ellipsis" modalKeyboard
      title="Cari hesap seç" placeholder="Cari seçin"
      searchPlaceholder={placeholder || "Cari kodu veya unvanıyla ara"} emptyMessage="Eşleşen cari hesap bulunamadı."
      options={[...rows.values()].map((row) => ({ id: row.value, label: row.description ? `${row.description} · ${row.label}` : row.label }))}
      selectedId={raw} selectedLabel={selectedLabel || undefined} disabled={disabled} loading={loading} error={error}
      clearable={allowClear || !!raw} clearLabel="Cari seçimini kaldır" serverFiltered
      onSearchChange={onSearch}
      onSelect={(value) => {
        const row = rows.get(value);
        if (value && !row) return;
        onChange(value, row?.row ?? null, row?.label ?? "");
        onSearch("");
      }} />
  </div>;
}

export function CustomerLedgerEmptyList({ title, columns }: { title: string; columns: { key: string; label: string }[] }) {
  const titleId = useId();
  return <section className="customer-ledger-empty-list" aria-labelledby={titleId}>
    <span id={titleId} className="page-shell-sr-title">{title}</span>
    <div className="customer-ledger-empty-columns" role="region" aria-labelledby={titleId} tabIndex={0}>
      <table aria-labelledby={titleId}>
        <thead><tr>{columns.map((column) => column.key === "row-actions"
          ? <th key={column.key} scope="col" aria-label={column.label} />
          : <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
      </table>
    </div>
    <CustomerLedgerEmptyState />
  </section>;
}

export function CustomerLedgerEmptyState({ style }: { style?: CSSProperties }) {
  return <div className="customer-ledger-empty" style={style}>
    <span className="customer-ledger-empty-mark" aria-hidden="true"><FileText size={20} /></span>
    <div className="customer-ledger-empty-copy" role="status">
      <strong>Bir cari hesap seçin</strong>
      <p>Seçtiğiniz dönemin hesap hareketleri ve bakiyesi burada gösterilir.</p>
    </div>
    <button type="button" className="customer-ledger-empty-action" onClick={(event) => {
      // Scope to this page instance so an open workspace tab cannot activate another's picker.
      const trigger = event.currentTarget.closest(".tenant-custom-page")?.querySelector<HTMLButtonElement>(".customer-ledger-picker button[aria-haspopup='dialog']");
      trigger?.click();
    }}>Cari seç <ArrowRight size={15} aria-hidden="true" /></button>
  </div>;
}
