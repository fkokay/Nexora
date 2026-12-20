import { useState } from "react";
import { isPrintGaugeCurrency, normalizePrintGaugeTarget } from "./printGauge";

export function PrintGaugeTargetControls({ target, currency, documentCurrency, disabled, onApply }: {
  target: string;
  currency: string;
  documentCurrency: string;
  disabled: boolean;
  onApply: (target: string, currency: string) => void;
}) {
  const [value, setValue] = useState(target.replace(".", ","));
  const [unit, setUnit] = useState(currency);
  const normalized = normalizePrintGaugeTarget(value);
  const validUnit = isPrintGaugeCurrency(unit);
  const changed = value !== target.replace(".", ",") || unit !== currency;
  return <fieldset className="nx-print-rows-form" disabled={disabled} aria-label="Gösterge hedefi">
    <legend>Gösterge hedefi</legend>
    <label>Hedef tutar <input type="text" inputMode="decimal" maxLength={16} aria-label="Hedef tutar" aria-invalid={changed && !normalized}
      value={value} onChange={event => setValue(event.currentTarget.value)} /></label>
    <label>Hedef para birimi <input type="text" maxLength={3} autoCapitalize="characters" aria-label="Hedef para birimi" aria-invalid={changed && !validUnit}
      value={unit} onChange={event => setUnit(event.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3))} /></label>
    <small>Hedef ve belge aynı para biriminde olmalı.{documentCurrency ? " Açık belge: " + documentCurrency + "." : ""}</small>
    {changed && (!normalized || !validUnit) && <small role="status">Pozitif tutar ve üç harfli para birimi girin.</small>}
    {changed && <div className="nx-print-title-actions">
      <button type="button" disabled={!normalized || !validUnit} onClick={() => {
        if (normalized && validUnit) { onApply(normalized, unit); setValue(normalized.replace(".", ",")); }
      }}>Hedefi uygula</button>
      <button type="button" onClick={() => { setValue(target.replace(".", ",")); setUnit(currency); }}>Vazgeç</button>
    </div>}
  </fieldset>;
}
