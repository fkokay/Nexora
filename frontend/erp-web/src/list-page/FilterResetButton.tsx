import { FilterX } from "lucide-react";

/** A reset is supplied by the owning screen, which knows its actual filter defaults. */
export function FilterResetButton({ label = "Sıfırla", enabled, run }: { label?: string; enabled: boolean; run: () => void }) {
  return <button className="secondary list-workspace-filter-reset" type="button" disabled={!enabled} onClick={run}><FilterX size={14} aria-hidden /> {label}</button>;
}
