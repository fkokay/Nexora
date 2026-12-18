import { useEffect, useState } from "react";
import { DateInput } from "../custom-page/DateInput";
import type { PageQueryDefinition } from "../custom-page/usePageQueries";
import { api } from "../erpApi";
import { DocumentRecordPicker } from "../page-templates/DocumentRecordPicker";
import { lookupLabel, type LookupRow } from "../page-templates/documentApi";

export const receiptListFilter = Symbol("receiptListFilter");
export const receiptListOperation = "satinalma.malKabul.sayfaliListe";
export const receiptSupplierOperation = "satinalma.malKabul.tedarikciler";

export const receiptDocumentRoute = Symbol("receiptDocumentRoute");

const receiptDetailIds = ["acDugmesi", "belgePenceresi", "belgeBasligi", "belgeDurumu", "belgeSekmeleri", "belgeSatirlari"];

const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    return "{" + Object.keys(row).sort().map((key) => JSON.stringify(key) + ":" + canonical(row[key])).join(",") + "}";
  }
  return JSON.stringify(value ?? null);
};

const fingerprint = (value: unknown) => {
  // Presentation-only identity for frozen built-in blocks; saved property order is immaterial.
  const copy = canonical(value);
  let hash = 14695981039346656037n;
  for (let i = 0; i < copy.length; i++) hash = BigInt.asUintN(64, (hash ^ BigInt(copy.charCodeAt(i))) * 1099511628211n);
  return hash.toString(16).padStart(16, "0");
};

/** Recognize untouched stored copies of the standard. Unrelated list column preferences can differ. */
export function canonicalReceiptCopy(components: readonly { id: string; props?: Record<string, unknown> }[], rawQueries: unknown) {
  const queries = Array.isArray(rawQueries) ? rawQueries : [];
  const component = (id: string) => components.find((item) => item.id === id);
  const query = (id: string) => queries.find((item: unknown) => item && typeof item === "object" && "id" in item && item.id === id);
  const sameDetail = fingerprint([...receiptDetailIds.map(component), query("kabul"), query("kabulSatirlari")]);
  const sameFilters = fingerprint([component("suzgec"), query("kabuller"), query("depoSecenekleri")]);
  return {
    // Standard versions 5–8 and 3–4: the actual detail subtree and both source bindings must match.
    document: ["53b2acc96dcad996", "2f793034a2decfd3"].includes(sameDetail)
      && component("liste")?.props?.rowOpenAction === "acDugmesi"
      && component("komutlar")?.props?.openButton === "acDugmesi",
    // Standard versions 4–8 share the same old row filter and warehouse options.
    filters: ["d34ac0b263d7d9de", "4aafc19cdffc8f32"].includes(sameFilters),
  };
}

const params = [["q", "text"], ["supplierId", "guid"], ["warehouseId", "guid"], ["status", "text"],
  ["dateFrom", "date"], ["dateTo", "date"]] as const;

export function adaptReceiptList<T extends {
  id: string; name?: string; type: string; props?: Record<string, unknown>; [receiptListFilter]?: true;
}>(components: T[], queryDefinitions: PageQueryDefinition[]) {
  const bar = components.find((item) => item.id === "suzgec" && item.name === "suzgec"
    && item.type === "filterBar" && item.props?.table === "liste");
  const list = queryDefinitions.find((item) => item.id === "kabuller" && item.name === "kabuller"
    && item.kind === "read" && item.operation === receiptListOperation);
  if (!bar || !list || !Array.isArray(bar.props?.filters)) return { components, queryDefinitions };
  return {
    components: components.map((item) => item !== bar ? item : { ...item, [receiptListFilter]: true as const, props: {
      ...item.props, searchParam: "q", searchPlaceholder: "Mal kabul no, sipariş, tedarikçi veya depo ara",
      filters: [
        "supplierId|select|row|supplierId|Tedarikçi",
        "warehouseId|select|row|warehouseId|Depo|depoSecenekleri:id:code:name|searchable",
        "status|select|row|status|Durum",
        "dateFrom|text|row|dateFrom|Kabul tarihi başlangıç",
        "dateTo|text|row|dateTo|Kabul tarihi bitiş",
      ],
    } }),
    queryDefinitions: queryDefinitions.map((query) => query === list ? { ...query, parameters: [
      ...query.parameters, ...params.filter(([name]) => !query.parameters.some((existing) => existing.name === name))
        .map(([name, type]) => ({ name, type, binding: "{{suzgec." + name + "}}" })),
    ] } : query),
  };
}

export function ReceiptDateFilter({ id, label, value, min, max, change }: {
  id: string; label: string; value: string; min?: string; max?: string; change: (value?: string) => void;
}) {
  return <div className="tenant-page-input tenant-page-input-date">
    <label htmlFor={id}>{label}</label>
    <DateInput id={id} value={value} min={min} max={max} onChange={(next) => change(next || undefined)} />
  </div>;
}

export function ReceiptSupplierFilter({ id, label, token, value, change }: {
  id: string; label: string; token: string; value: string; change: (value?: string) => void;
}) {
  const [choice, setChoice] = useState<{ token: string; id: string; label: string }>();
  const selectedLabel = choice?.token === token && choice.id === value ? choice.label : undefined;
  useEffect(() => {
    if (!value || selectedLabel) return;
    const controller = new AbortController();
    void api<{ items?: LookupRow[] }>("/api/purchasing/receipts/suppliers?includeId=" + encodeURIComponent(value), token,
      { signal: controller.signal }).then(({ items }) => {
      const row = items?.find((item) => item.id === value);
      if (!controller.signal.aborted && row) setChoice({ token, id: value, label: lookupLabel(row) });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [value, selectedLabel, token]);
  return <div className="tenant-page-input tenant-page-input-lookup tenant-page-filter-searchable">
    <label htmlFor={id}>{label}</label>
    <DocumentRecordPicker id={id} label={label} kind="supplier" operation={receiptSupplierOperation} token={token}
      value={value} selectedLabel={selectedLabel || "Seçili tedarikçi"} placeholder="Tümü" required={false} disabled={false}
      onChange={(next, _, nextLabel) => {
        setChoice(next ? { token, id: next, label: nextLabel } : undefined);
        change(next || undefined);
      }} />
  </div>;
}
