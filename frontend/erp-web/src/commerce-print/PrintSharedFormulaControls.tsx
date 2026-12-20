import { Pencil, Plus, Sigma, Trash2 } from "lucide-react";
import { useState, type HTMLAttributes } from "react";
import type { PrintableDocument } from "./commercePrint";
import { defaultPrintFormula, isPrintFormulaField, isPrintFormulaOperation, maxSharedPrintFormulaName, maxSharedPrintFormulas,
  printFormulaFields, printFormulaOperations, printFormulaValue, validSharedPrintFormulas, type SharedPrintFormula, type SharedPrintFormulaId } from "./printCalculatedFields";
import "./print-shared-formulas.css";

export function PrintSharedFormulaControls({ fields, record, disabled, canPlace, used, onChange, onPlace, drag }: {
  fields: readonly SharedPrintFormula[];
  record: PrintableDocument;
  disabled: boolean;
  canPlace: boolean;
  used: readonly SharedPrintFormulaId[];
  onChange: (fields: SharedPrintFormula[]) => boolean;
  onPlace: (id: SharedPrintFormulaId) => void;
  drag: (id: SharedPrintFormulaId) => HTMLAttributes<HTMLButtonElement>;
}) {
  const [draft, setDraft] = useState<SharedPrintFormula | null>(null);
  const startNew = () => {
    const n = Array.from({ length: maxSharedPrintFormulas }, (_, i) => i + 1).find(i => !fields.some(field => field.id === "calc-" + i));
    if (n) setDraft({ id: `calc-${n}`, name: "", formula: { ...defaultPrintFormula } });
  };
  const editing = !!draft && fields.some(field => field.id === draft.id);
  const candidate = draft && { ...draft, name: draft.name.trim() };
  const next = candidate ? editing ? fields.map(field => field.id === candidate.id ? candidate : field) : [...fields, candidate] : null;
  const valid = next !== null && validSharedPrintFormulas(next);
  return <div className="nx-print-shared-formulas" aria-label="Ortak hesaplanan alanlar" role="group">
    <button className="nx-print-data-leaf" type="button" disabled={disabled || fields.length >= maxSharedPrintFormulas || !!draft} onClick={startNew}>
      <Plus size={14} aria-hidden="true" /> Yeni ortak hesap
    </button>
    {fields.map(field => {
      const linked = used.filter(id => id === field.id).length;
      return <div className="nx-print-shared-formula-row" key={field.id}>
        <button className="nx-print-data-leaf" type="button" disabled={disabled || !!draft || !canPlace} {...drag(field.id)}
          aria-label={field.name + " alanını ekle"} onClick={() => onPlace(field.id)} title={field.name + " · " + linked + " etiket"}>
          <Sigma size={13} aria-hidden="true" /><span>{field.name}</span>
        </button>
        <button type="button" title="Ortak hesabı düzenle" aria-label={field.name + " hesabını düzenle"} disabled={disabled || !!draft}
          onClick={() => setDraft(field)}><Pencil size={14} aria-hidden="true" /></button>
        <button type="button" title={linked ? linked + " etikette kullanılıyor. Önce alan bağını veya baskı koşulunu kaldırın." : "Ortak hesabı kaldır"}
          aria-label={field.name + " hesabını kaldır"} disabled={disabled || !!draft || linked > 0}
          onClick={() => onChange(fields.filter(other => other.id !== field.id))}><Trash2 size={14} aria-hidden="true" /></button>
      </div>;
    })}
    {draft && <fieldset className="nx-print-rows-form nx-print-shared-formula-edit" disabled={disabled} aria-label="Ortak hesap düzenleyici">
      <legend>{editing ? "Ortak hesabı düzenle" : "Yeni ortak hesap"}</legend>
      <label>Hesap adı <input autoFocus maxLength={maxSharedPrintFormulaName} value={draft.name} placeholder="Örn. KDV oranı"
        onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} /></label>
      {(["left", "right"] as const).map((key, index) => <label key={key}>{index === 0 ? "İlk tutar" : "İkinci tutar"}
        <select aria-label={index === 0 ? "İlk tutar" : "İkinci tutar"} value={draft.formula[key]} onChange={event => {
          const value = event.currentTarget.value;
          if (isPrintFormulaField(value)) setDraft({ ...draft, formula: { ...draft.formula, [key]: value } });
        }}>{Object.entries(printFormulaFields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </label>)}
      <label>Hesaplama işlemi <select aria-label="Hesaplama işlemi" value={draft.formula.operation} onChange={event => {
        const operation = event.currentTarget.value;
        if (isPrintFormulaOperation(operation)) setDraft({ ...draft, formula: { ...draft.formula, operation } });
      }}>{Object.entries(printFormulaOperations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <output aria-label="Hesap sonucu">{printFormulaValue(record, draft.formula)}</output>
      {draft.name.trim() && !valid && <small role="status">Benzersiz ve geçerli bir hesap adı girin.</small>}
      <div className="nx-print-title-actions">
        <button type="button" disabled={!valid} onClick={() => { if (next && onChange(next)) setDraft(null); }}>Uygula</button>
        <button type="button" onClick={() => setDraft(null)}>Vazgeç</button>
      </div>
    </fieldset>}
  </div>;
}
