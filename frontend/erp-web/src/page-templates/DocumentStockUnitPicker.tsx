import { useEffect, useRef, useState } from "react";
import { LookupInput, type LookupOption } from "../custom-page/LookupInput";
import { api } from "../erpApi";

type StockUnits = {
  baseUnitCode: string;
  conversions: { unitCode: string; isActive: boolean }[];
};

export function DocumentStockUnitPicker({ id, label, stockItemId, value, token, disabled, compactFloating, onChange }: {
  id: string; label: string; stockItemId: string; value: string; token?: string; disabled: boolean;
  compactFloating?: boolean; onChange: (value: string) => void;
}) {
  const [result, setResult] = useState<{ options: LookupOption[]; loading: boolean; error?: string }>({ options: [], loading: false });
  const [query, setQuery] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  const open = () => {
    if (!stockItemId || request.current || (result.options.length && !result.error)) return;
    const controller = new AbortController();
    request.current = controller;
    setResult({ options: [], loading: true });
    void api<StockUnits>("/api/stock/items/" + encodeURIComponent(stockItemId) + "/units", token, { signal: controller.signal })
      .then(({ baseUnitCode, conversions }) => {
        if (controller.signal.aborted) return;
        const codes = new Set([baseUnitCode, ...conversions.filter((row) => row.isActive).map((row) => row.unitCode)].filter(Boolean));
        setResult({ options: [...codes].map((code) => ({ value: code, label: code, description: "", row: null })), loading: false });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setResult({ options: [], loading: false,
          error: failure instanceof Error ? failure.message : "Stok birimleri alınamadı." });
      })
      .finally(() => { if (request.current === controller) request.current = null; });
  };
  const needle = query.trim().toLocaleLowerCase("tr-TR");
  return <LookupInput inputId={id} label="" ariaLabel={label} raw={value} placeholder="" allowClear={false}
    disabled={disabled || !stockItemId} onOpen={open} floating compactFloating={compactFloating} appearance="select"
    options={result.options.filter((option) => option.label.toLocaleLowerCase("tr-TR").includes(needle))}
    loading={result.loading} error={result.error} onChange={onChange} onSearch={setQuery} />;
}
