import type { PrintableDocument } from "./commercePrint";
import type { PrintParameters, PrintThresholdParameter } from "./printParameters";
import { normalizePrintFormulaThreshold } from "./printVisibility";

export function PrintRuntimeThresholds({ fields, values, record, invalid, disabled, onChange }: {
  fields: readonly PrintThresholdParameter[];
  values?: PrintParameters["thresholdInputs"];
  record: PrintableDocument;
  invalid: boolean;
  disabled: boolean;
  onChange: (inputs: PrintParameters["thresholdInputs"]) => void;
}) {
  const modified = fields.filter(field => values && Object.hasOwn(values, field.key)).length;
  return <details className="nx-print-runtime-thresholds">
    <summary>Bu baskının eşikleri{modified ? " · " + modified + " değişiklik" : ""}</summary>
    <div className="nx-print-runtime-thresholds-body">
      <p>Değişiklikler yalnızca bu baskı için geçerli. Şablon kaydedilmez.</p>
      <div className="nx-print-runtime-thresholds-grid">
        {fields.map(field => {
          const current = values && Object.hasOwn(values, field.key) ? values[field.key] : undefined;
          const baseline = field.defaultValue.replace(".", ",");
          const unit = field.percent ? "%" : record.currency;
          const label = field.label + " · Varsayılan " + (field.percent ? "%" + baseline : [baseline, unit].filter(Boolean).join(" "));
          const invalidInput = current !== undefined && normalizePrintFormulaThreshold(current) === undefined;
          return <label key={field.key}>{label}
            <input aria-label={label} aria-invalid={invalidInput} type="text" inputMode="decimal" maxLength={21}
              value={current ?? baseline} disabled={disabled} onChange={event => onChange({ ...values, [field.key]: event.currentTarget.value })} />
            <small>{field.labelCount} etiket{field.percent ? " · yüzde işareti yazmayın" : ""}</small>
          </label>;
        })}
      </div>
      {invalid && <p role="alert">Bir eşik geçersiz. Önizleme şablon değerlerini gösteriyor. Yazdırmak için eşikleri düzeltin veya sıfırlayın.</p>}
      {modified > 0 && <button type="button" className="secondary" disabled={disabled} onClick={() => onChange(undefined)}>Şablon eşiklerine dön</button>}
    </div>
  </details>;
}
