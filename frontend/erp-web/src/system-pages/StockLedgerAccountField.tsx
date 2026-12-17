import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import SearchableRecordPicker from "../SearchableRecordPicker";

export const STOCK_LEDGER_CHART = "finans.muhasebe.hesap.listele";
const STOCK_ACCOUNT_CODES = new Set(["alisHesabi", "satisHesabi", "maliyetHesabi"]);
export const isStockLedgerCode = (id: string) => STOCK_ACCOUNT_CODES.has(id);

type Account = { code: string; name: string; isActive: boolean };

export function StockLedgerAccountField({ id, label, value, style, disabled, disabledReason, error, load, onChange, onBlur }: {
  id: string; label: string; value: string; style: CSSProperties; disabled: boolean; disabledReason?: string;
  error?: string; load?: () => Promise<unknown>; onChange: (code: string) => void; onBlur: () => void;
}) {
  const [rows, setRows] = useState<Account[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string>();
  const latest = useRef<symbol | undefined>(undefined);
  const hintId = useId();
  useEffect(() => () => { latest.current = undefined; }, []);

  function openChart(query: string) {
    if (query || disabled || !load) return;
    const ticket = Symbol();
    latest.current = ticket;
    setLoading(true);
    setFailure(undefined);
    void load().then((result) => {
      if (latest.current !== ticket) return;
      setRows(Array.isArray(result) ? result.filter((row): row is Account =>
        typeof row?.code === "string" && !!row.code && row.code.length <= 40
        && typeof row.name === "string" && typeof row.isActive === "boolean") : []);
    }).catch((cause: unknown) => {
      if (latest.current !== ticket) return;
      setRows([]);
      setFailure(cause instanceof Error ? cause.message : "Hesap planı yüklenemedi.");
    }).finally(() => { if (latest.current === ticket) setLoading(false); });
  }

  const unavailable = disabledReason || (!load && !disabled ? "Hesap planını görüntüleme yetkiniz yok." : "");
  const selected = rows.find((row) => row.code === value);
  const selectedLabel = selected ? `${selected.code} · ${selected.name}` : value;
  const options = rows.filter((row) => row.isActive).map((row) => ({ id: row.code, label: `${row.code} · ${row.name}` }));
  return <div style={style} onBlur={onBlur} title={unavailable || undefined}
    className={`tenant-page-input tenant-page-input-lookup stock-ledger-account-field${error ? " is-invalid" : ""}`}>
    <label htmlFor={id}>{label}</label>
    <SearchableRecordPicker id={id} title={label} triggerLabel={label} triggerVariant="ellipsis" modalKeyboard
      placeholder="Hesap seçin" searchPlaceholder="Hesap kodu veya adıyla ara" emptyMessage="Eşleşen etkin hesap bulunamadı."
      selectedId={value} selectedLabel={selectedLabel || undefined} disabled={disabled || !load}
      describedBy={error || unavailable ? hintId : undefined} clearable={!!value} clearLabel="Hesap seçimini kaldır"
      loading={loading} error={failure} options={options} onSearchChange={openChart}
      onSelect={(code) => {
        if (!disabled && load && (!code || options.some((row) => row.id === code))) onChange(code);
      }} />
    {error ? <small id={hintId} className="tenant-page-input-error" role="alert">{error}</small>
      : unavailable ? <span id={hintId} className="page-shell-sr-title">{unavailable}</span> : null}
  </div>;
}
