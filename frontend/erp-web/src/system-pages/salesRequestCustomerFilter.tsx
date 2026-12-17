import { useEffect, useState } from "react";
import type { PageQueryDefinition } from "../custom-page/usePageQueries";
import { api } from "../erpApi";
import { DocumentRecordPicker } from "../page-templates/DocumentRecordPicker";
import { lookupLabel, type LookupRow } from "../page-templates/documentApi";

export const salesRequestCustomerFilter = Symbol("salesRequestCustomerFilter");

const parameter = { name: "customerId", binding: "{{suzgec.customerId}}", type: "guid" };
const entry = "customerId|select|row|customerId|Müşteri";

export function adaptSalesRequestCustomerFilter<T extends {
  id: string; name?: string; type: string; props?: Record<string, unknown>; [salesRequestCustomerFilter]?: true;
}>(components: T[], queryDefinitions: PageQueryDefinition[]) {
  const isFilterBar = (item: T) => item.id === "suzgec" && item.name === "suzgec" && item.type === "filterBar"
    && item.props?.table === "liste" && Array.isArray(item.props?.filters);
  const isRequestList = (query: PageQueryDefinition) => query.id === "talepler" && query.name === "talepler"
    && query.kind === "read" && query.operation === "satis.talep.listele";
  if (!components.some(isFilterBar) || !queryDefinitions.some(isRequestList)) return { components, queryDefinitions };
  // This presentation adapter does not rewrite the saved standard or a tenant's customized copy.
  return {
    components: components.map((item) => {
      if (!isFilterBar(item)) return item;
      const filters = item.props!.filters as unknown[];
      if (filters.some((filter) => typeof filter === "string" && filter.startsWith("customerId|"))) return item;
      return { ...item, [salesRequestCustomerFilter]: true as const, props: { ...item.props, filters: [entry, ...filters] } };
    }),
    queryDefinitions: queryDefinitions.map((query) => isRequestList(query) && !query.parameters.some((bound) => bound.name === "customerId")
      ? { ...query, parameters: [parameter, ...query.parameters] } : query),
  };
}

export function SalesRequestCustomerFilterField({ id, label, token, customerId, onChange }: {
  id: string; label: string; token: string; customerId: string; onChange: (value?: string) => void;
}) {
  const [choice, setChoice] = useState<{ id: string; label: string } | null>(null);
  const selectedLabel = choice?.id === customerId ? choice?.label : undefined;
  useEffect(() => {
    if (!customerId || selectedLabel) return;
    let active = true;
    // Restore a saved filter label without changing the persisted exact customer ID.
    void api<{ items?: LookupRow[] }>(`/api/customers?type=Customer%2CBoth&includeId=${encodeURIComponent(customerId)}&page=1&pageSize=1`, token)
      .then(({ items }) => {
        const row = items?.find((item) => item.id === customerId);
        if (active && row) setChoice({ id: customerId, label: lookupLabel(row) });
      }).catch(() => undefined);
    return () => { active = false; };
  }, [customerId, selectedLabel, token]);
  return <div className="tenant-page-input tenant-page-input-lookup tenant-page-filter-searchable">
    <label htmlFor={id}>{label}</label>
    <DocumentRecordPicker id={id} kind="customer" label={label} token={token} operation="satis.talep.musteriFiltresi"
      value={customerId} selectedLabel={selectedLabel || "Seçili müşteri"} required={false} disabled={false}
      onChange={(next, _, nextLabel) => {
        setChoice(next ? { id: next, label: nextLabel } : null);
        onChange(next || undefined);
      }} />
  </div>;
}
