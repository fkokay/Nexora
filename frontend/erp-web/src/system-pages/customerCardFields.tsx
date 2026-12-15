import { useId } from "react";
import SearchableRecordPicker from "../SearchableRecordPicker";
import type { LookupOption } from "../custom-page/LookupInput";
import "./customer-card-fields.css";

type Props = {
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

/** Use the standard's scoped company search and leave the selected-ID contract unchanged. */
export function CustomerParentCompanyPicker({ inputId, label, raw, placeholder, disabled, allowClear, options, loading, error, selected, onSearch, onChange }: Props) {
  const id = inputId + "-" + useId();
  const byId = new Map(options.filter((row) => row.value).map((row) => [row.value, row]));
  const shown = selected?.value === raw ? selected.label : byId.get(raw)?.label ?? raw;
  return <div className="customer-parent-company-picker">
    <label htmlFor={id}>{label}</label>
    <SearchableRecordPicker id={id} triggerLabel={label} triggerVariant="ellipsis" modalKeyboard serverFiltered
      title="Ana firma seç" placeholder={placeholder || "Bağımsız firma"}
      searchPlaceholder="Firma kodu veya unvanıyla ara" emptyMessage="Eşleşen firma bulunamadı."
      options={[...byId.values()].map((row) => ({ id: row.value, label: row.description ? row.description + " · " + row.label : row.label }))}
      selectedId={raw} selectedLabel={shown || undefined} disabled={disabled} loading={loading} error={error}
      clearable={allowClear && Boolean(raw)} clearLabel="Ana firma seçimini kaldır"
      onSearchChange={onSearch}
      onSelect={(value) => {
        const row = byId.get(value);
        if (value && !row) return;
        onChange(value, row?.row ?? null, row?.label ?? "");
        onSearch("");
      }} />
  </div>;
}
