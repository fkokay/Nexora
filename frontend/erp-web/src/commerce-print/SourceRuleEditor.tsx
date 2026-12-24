import { isNumericSourceField, type SourceRule } from "./approvedSourceRules";

type Props = { fields: readonly (readonly [string, string])[]; rule?: SourceRule; disabled: boolean; onChange: (rule: SourceRule) => void };
export function SourceRuleEditor({ fields, rule = {}, disabled, onChange }: Props) {
  const filter = rule.filter;
  const sort = rule.sort;
  const numeric = filter && isNumericSourceField(filter.field);
  return <fieldset className="nx-print-source-rules" disabled={disabled}>
    <legend>Kaynağa özel filtre ve sıralama</legend>
    <label>Filtre alanı<select aria-label="Filtre alanı" value={filter?.field ?? ""} onChange={event => {
      const field = event.currentTarget.value;
      onChange({ ...rule, filter: field ? { field, operator: "equals", value: "" } : undefined });
    }}><option value="">Filtre yok</option>{fields.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    {filter && <>
      <label>Karşılaştırma<select aria-label="Karşılaştırma" value={filter.operator} onChange={event => onChange({ ...rule, filter: { ...filter, operator: event.currentTarget.value as typeof filter.operator } })}>
        <option value="equals">Eşittir</option>{numeric && <><option value="greaterThan">Büyüktür</option><option value="lessThan">Küçüktür</option></>}
      </select></label>
      <label>Filtre değeri<input aria-label="Filtre değeri" type={numeric ? "number" : "text"} step={numeric ? "any" : undefined} maxLength={numeric ? undefined : 128} value={filter.value} onChange={event => {
        const raw = event.currentTarget.value;
        onChange({ ...rule, filter: { ...filter, value: numeric && raw !== "" ? Number(raw) : raw } });
      }}/></label>
    </>}
    <label>Sıralama alanı<select aria-label="Sıralama alanı" value={sort?.field ?? ""} onChange={event => {
      const field = event.currentTarget.value; onChange({ ...rule, sort: field ? { field, direction: "asc" } : undefined });
    }}><option value="">Varsayılan</option>{fields.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    {sort && <label>Sıralama yönü<select aria-label="Sıralama yönü" value={sort.direction} onChange={event => onChange({ ...rule, sort: { ...sort, direction: event.currentTarget.value as typeof sort.direction } })}><option value="asc">Artan</option><option value="desc">Azalan</option></select></label>}
    <small>Yalnızca seçili alanlar. Tam doğrulanmış kayıtlar filtrelenir; 50 kayıt sınırı değişmez.</small>
  </fieldset>;
}
