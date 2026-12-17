import { useEffect, useId, useRef, useState } from "react";

const MONTH = /^(?!0000|9999-12$)[0-9]{4}-(0[1-9]|1[0-2])$/;

export function monthStartDate(value: string): string {
  return MONTH.test(value) ? value + "-01" : "";
}

export function reportMonth(value: unknown): string {
  return typeof value === "string" && value.endsWith("-01") && MONTH.test(value.slice(0, -3)) ? value.slice(0, -3) : "";
}

export function DepreciationMonthControl({ id, label, value, onChange, invalid, error }: {
  id: string; label: string; value: string; onChange: (value: string) => void; invalid?: boolean; error?: string;
}) {
  return <div className="tenant-page-input nx-depreciation-month">
    <label htmlFor={id}>{label} <span className="nx-depreciation-required" aria-hidden="true">*</span></label>
    <div className="nx-depreciation-month-control">
      <input id={id} type="month" value={value} onChange={(event) => onChange(monthStartDate(event.currentTarget.value))}
        min="0001-01" max="9999-11" aria-required="true" aria-invalid={invalid || !!error || undefined}
        aria-describedby={error ? id + "-error" : undefined} data-empty={!value} />
      {!value && <span className="nx-depreciation-month-placeholder" aria-hidden="true">Ay / Yıl</span>}
    </div>
    {error && <small id={id + "-error"} role="alert">{error}</small>}
  </div>;
}

export function DepreciationBookControl({ value, options, onChange }: {
  value: string; options: unknown; onChange: (value: string) => void;
}) {
  const entries = Array.isArray(options) ? options.filter((item): item is string => typeof item === "string" && item.includes("=")) : [];
  return <div className="tenant-page-input nx-depreciation-book">
    <label htmlFor="page-input-defter">Defter</label>
    <select id="page-input-defter" value={value} onChange={(event) => onChange(event.currentTarget.value)}>
      {entries.map((item) => {
        const split = item.indexOf("=");
        const code = item.slice(0, split);
        return <option key={code} value={code}>{item.slice(split + 1)}</option>;
      })}
    </select>
  </div>;
}

type Category = { value: string; name: string };

function reportCategories(result: unknown): Category[] {
  if (!Array.isArray(result)) return [];
  const options = new Map<string, Category>();
  for (const item of result) {
    if (!item || typeof item !== "object") continue;
    const { name, code } = item as Record<string, unknown>;
    if (typeof name !== "string" || !name.trim()) continue;
    options.set(name, { value: name, name: typeof code === "string" && code.trim() ? code : name });
  }
  return [...options.values()];
}

/** A searchable, editable choice also permits historic categories no longer in the register. */
export function DepreciationCategoryControl({ id, value, onChange, loadCategories, lookupScope }: {
  id: string; value: string; onChange: (value: string) => void; loadCategories?: () => Promise<unknown>; lookupScope?: string;
}) {
  const listId = useId();
  const [options, setOptions] = useState<Category[]>([]);
  const load = useRef(loadCategories);
  load.current = loadCategories;
  useEffect(() => {
    let current = true;
    setOptions([]);
    if (lookupScope && load.current) void load.current().then((data) => {
      if (current) setOptions(reportCategories(data));
    }, () => { /* Report can still use the previously supported exact category text. */ });
    return () => { current = false; };
  }, [lookupScope]);
  return <div className="tenant-page-input nx-depreciation-category">
    <label htmlFor={id}>Kategori</label>
    <input id={id} list={listId} value={value} placeholder="Tümü" onChange={(event) => onChange(event.currentTarget.value)} autoComplete="off" />
    <datalist id={listId}>{options.map(({ value: code, name }) => <option key={code} value={code} label={name} />)}</datalist>
  </div>;
}
