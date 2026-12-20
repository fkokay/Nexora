import { useState } from "react";
import type { SharedPrintFormula, SharedPrintFormulaId } from "./printCalculatedFields";
import { isPrintFormulaThresholdOperator, normalizePrintFormulaThreshold, printFormulaThresholdOperators, type PrintFormulaThresholdOperator } from "./printVisibility";

export function PrintFormulaThresholdControls({ fields, current, disabled, onApply }: {
  fields: readonly SharedPrintFormula[];
  current?: [SharedPrintFormulaId, PrintFormulaThresholdOperator, string];
  disabled: boolean;
  onApply: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [id, setId] = useState<SharedPrintFormulaId | undefined>(current?.[0] ?? fields[0]?.id);
  const [operator, setOperator] = useState<PrintFormulaThresholdOperator>(current?.[1] ?? "gte");
  const [threshold, setThreshold] = useState(current?.[2].replace(".", ",") ?? "");
  const selected = fields.find(field => field.id === id);
  const normalized = normalizePrintFormulaThreshold(threshold);
  return <div className="nx-print-formula-threshold">
    <button type="button" className="secondary" aria-expanded={editing} disabled={disabled}
      onClick={() => setEditing(open => !open)}>{current ? "Eşik koşulunu düzenle" : "Eşik koşulu ekle"}</button>
    {editing && <fieldset className="nx-print-rows-form" aria-label="Eşik koşulu" disabled={disabled}>
      <legend>Ortak hesabı bir sayıyla karşılaştır</legend>
      <label>Ortak hesap <select aria-label="Ortak hesap" value={id ?? ""}
        onChange={event => setId(fields.find(field => field.id === event.currentTarget.value)?.id)}>
        {fields.map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
      </select></label>
      <label>Karşılaştırma <select aria-label="Karşılaştırma" value={operator} onChange={event => {
        const value = event.currentTarget.value;
        if (isPrintFormulaThresholdOperator(value)) setOperator(value);
      }}>{Object.entries(printFormulaThresholdOperators).map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label>
      <label>Eşik değeri <input aria-label="Eşik değeri" type="text" inputMode="decimal" maxLength={21} value={threshold}
        onChange={event => setThreshold(event.currentTarget.value)} placeholder={selected?.formula.operation === "percent" ? "Örn. 20" : "Örn. 1500,25"}
        aria-invalid={threshold !== "" && normalized === undefined} /></label>
      <small>{selected?.formula.operation === "percent" ? "Yüzde işareti yazmayın: 20, %20 demektir." : "Eşik, belgenin para birimindedir."}</small>
      {threshold !== "" && normalized === undefined && <small role="status">Binlik ayırıcı kullanmadan en çok 4 ondalık basamak girin.</small>}
      <div className="nx-print-title-actions">
        <button type="button" disabled={!selected || normalized === undefined} onClick={() => {
          if (selected && normalized !== undefined) { onApply(selected.id + ":" + operator + ":" + normalized); setEditing(false); }
        }}>Eşiği uygula</button>
        <button type="button" onClick={() => { setThreshold(current?.[2].replace(".", ",") ?? ""); setId(current?.[0] ?? fields[0]?.id); setOperator(current?.[1] ?? "gte"); setEditing(false); }}>Vazgeç</button>
      </div>
    </fieldset>}
  </div>;
}
