import { useEffect, useId, useState } from "react";
import { api } from "../../erpApi";
import { DocumentRecordPicker } from "../../page-templates/DocumentRecordPicker";
import { lookupLabel, type LookupRow } from "../../page-templates/documentApi";

export function ForeignTradeCounterpartyFilter({ id, label, token, value, onChange }: {
  id: string; label: string; token: string; value: string; onChange: (id?: string) => void;
}) {
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null);
  const labelForId = selected?.id === value ? selected.label : "";
  const hint = useId();
  useEffect(() => {
    if (!value || labelForId) return;
    let current = true;
    void api<{ items: LookupRow[] }>(`/api/customers?type=Customer%2CSupplier%2CBoth%2CDealer&includeId=${encodeURIComponent(value)}&page=1&pageSize=1`, token)
      .then(({ items }) => {
        const match = items.find((row) => row.id === value);
        if (current && match) setSelected({ id: value, label: lookupLabel(match) });
      }).catch(() => undefined);
    return () => { current = false; };
  }, [value, labelForId, token]);
  return <div className="tenant-page-input tenant-page-input-lookup tenant-page-filter-searchable">
    <label htmlFor={id}>{label}</label>
    <DocumentRecordPicker id={id} label={label} token={token} operation="disTicaret.cariFiltresi" kind="customer"
      value={value} selectedLabel={labelForId || "Seçili cari"} required={false} disabled={false} placeholder="Tüm cariler" describedBy={hint}
      onChange={(next, _, caption) => {
        setSelected(next ? { id: next, label: caption } : null);
        onChange(next || undefined);
      }} />
    <small id={hint} className="tenant-page-filter-hint">Kod veya ad ile cari seçin</small>
  </div>;
}
