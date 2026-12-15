import type { ReactNode } from "react";

/** A native prompt is only a placeholder. Empty remains available as an explicit clear action on optional fields. */
export function NativeSelectEmptyOption({
  value,
  required = false,
  children,
  clearLabel = "Seçimi temizle",
}: {
  value: string | number | null | undefined;
  required?: boolean;
  children: ReactNode;
  clearLabel?: string;
}) {
  const canClear = !required && value != null && value !== "";
  return <option value="" hidden={!canClear} disabled={!canClear}>{canClear ? clearLabel : children}</option>;
}
