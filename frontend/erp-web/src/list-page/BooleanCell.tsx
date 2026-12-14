import { Check, X } from "lucide-react";
import "./boolean-cell.css";

/** Display-only boolean value. Keep the label as text for readers, sorting, and copying. */
export function BooleanCell({ value, children }: { value: boolean; children: string }) {
  const Icon = value ? Check : X;
  return <span className="nx-grid-boolean" data-value={value}>
    <Icon size={13} strokeWidth={2.3} aria-hidden="true" focusable="false" />
    {children}
  </span>;
}

// Give AdvancedDataGrid's text extractor a literal child, not a prop hidden behind a renderer.
export function activeBooleanCell(value: boolean) {
  return <BooleanCell value={value}>{value ? "Aktif" : "Pasif"}</BooleanCell>;
}
