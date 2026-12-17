import SearchableRecordPicker from "../SearchableRecordPicker";
import type { LookupOption } from "../custom-page/LookupInput";

export function EmployeeFilterPicker({ inputId, label, value, placeholder, disabled, lookup }: {
  inputId: string;
  label: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  lookup: {
    options: LookupOption[];
    loading: boolean;
    error?: string;
    selected: { value: string; label: string } | null;
    onSearch: (text: string) => void;
    onChange: (value: string, row: Record<string, unknown> | null, label: string) => void;
  };
}) {
  const rows = new Map(lookup.options.filter((option) => option.value).map((option) => [option.value, option]));
  const selected = rows.get(value);
  const selectedLabel = lookup.selected?.value === value ? lookup.selected.label : selected?.label;
  return <div className="tenant-page-input hr-leave-employee-filter">
    <label htmlFor={inputId}><span>{label}</span></label>
    <SearchableRecordPicker id={inputId} triggerLabel={label} triggerVariant="ellipsis" modalKeyboard serverFiltered
      title="Personel seç" searchPlaceholder="Personel adı veya koduyla ara" emptyMessage="Eşleşen personel bulunamadı."
      placeholder={placeholder || "Tümü"} selectedId={value} selectedLabel={selectedLabel || (value ? "Personel seçili" : undefined)}
      disabled={disabled} loading={lookup.loading} error={lookup.error} clearable={!!value} clearLabel="Personel seçimini kaldır"
      options={[...rows.values()].map(({ value: id, label, description }) => ({ id, label, description }))}
      onSearchChange={lookup.onSearch} onSelect={(id) => {
        const option = rows.get(id);
        if (id && (!option || lookup.loading || lookup.error)) return;
        lookup.onChange(id, option?.row ?? null, option?.label ?? "");
        lookup.onSearch("");
      }} />
  </div>;
}
