import { DropdownSearchSelect, type SelectChoice } from "./SearchSelectControl";

/** Searchable form/filter select: keep the current label visible until the user chooses a value. */
export function SearchableSelect({ inputId, label, ariaLabel, ...control }: {
  inputId: string; label: string; ariaLabel?: string; value: string; choices: readonly SelectChoice[];
  emptyLabel: string; loading?: boolean; disabled?: boolean; required?: boolean; invalid?: boolean; describedBy?: string;
  title?: string; onBlur?: () => void; allowCustom?: boolean; allowClear?: boolean; onChange: (value: string) => void;
}) {
  return <div className="nx-find-select-field">
    {label && <label className="nx-find-select-label" htmlFor={inputId}>{label}</label>}
    <DropdownSearchSelect id={inputId} label={ariaLabel ?? label} {...control} />
  </div>;
}
