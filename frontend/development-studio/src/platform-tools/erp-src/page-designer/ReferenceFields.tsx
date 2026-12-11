import { useEffect, useState } from "react";
import { idList } from "./layoutRefs";
import type { ModelComponent } from "./panel/listPanelModel";

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((item, index) => item === b[index]);

type ReferenceComponent = Pick<ModelComponent, "id" | "type" | "name" | "props">;
export type DetailCardKey = "subtitleFields" | "actionIds";
const MAX_DETAIL_CARD_ENTRIES = 12;
// Sunucu alt başlık alanları ve eylem kimliklerinde yalnız harf ve rakam kabul eder.
const DETAIL_CARD_ENTRY = /^[\p{L}\p{Nd}]{1,64}$/u;

/** Satır dizisi yazılırken boş satırlar korunur; sunucunun sınırını aşan girdiler kaydedilmez. */
export function StaticOptionsField({ value, onChange, ariaLabel, className, max = 20, disabled = false, validateLine }: { value: string[]; onChange: (next: string[]) => void; ariaLabel?: string; className?: string; max?: number; disabled?: boolean; validateLine?: (line: string) => boolean }) {
  const [draft, setDraft] = useState(() => value.join("\n"));
  const linesOf = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);
  const joined = value.join("\n");
  // Yalnız dış değer değişince eşitlenir (yazarken taslaktaki boş satırlar korunur).
  useEffect(() => {
    if (!sameList(value, linesOf(draft).slice(0, max))) setDraft(joined);
  }, [joined]);
  const tooMany = linesOf(draft).length > max;
  const invalidLine = !!validateLine && linesOf(draft).slice(0, max).some((line) => !validateLine(line));
  return <>
    <textarea rows={3} aria-label={ariaLabel} className={className} value={draft} spellCheck={false} disabled={disabled} aria-invalid={invalidLine || undefined} onChange={(event) => {
      setDraft(event.target.value);
      const next = linesOf(event.target.value).slice(0, max);
      if ((!validateLine || next.every(validateLine)) && !sameList(value, next)) onChange(next);
    }}/>
    {tooMany && <small className="pd-query-warning">En fazla {max} satır; fazlası kaydedilmez.</small>}
    {invalidLine && <small className="pd-query-warning">Kodlar yalnız harf ve rakam içerebilir (en fazla 64 karakter). Geçersiz düzenleme kaydedilmez.</small>}
  </>;
}

export function DetailCardFields({ card, onChange, disabled, className = "pd-field", controlClassName }: {
  card: ReferenceComponent; onChange: (key: DetailCardKey, value: string[]) => void; disabled?: boolean; className?: string; controlClassName?: string;
}) {
  if (card.type !== "card" || (card.props.variant !== "panel" && card.props.slot !== "detail" && !("subtitleFields" in card.props) && !("actionIds" in card.props))) return null;
  return (["subtitleFields", "actionIds"] as const).map((key) => {
    const label = key === "subtitleFields" ? "Alt başlık alanları" : "Alt eylem düğmeleri";
    return <label key={key} className={className}>{label}
      <small>{key === "subtitleFields" ? "Seçili satırdan gösterilecek alan kodlarını istenen sıraya göre yazın." : "Panelin altında gösterilecek düğmelerin bileşen kimliklerini istenen sıraya göre yazın."} Her satıra bir kod (en fazla {MAX_DETAIL_CARD_ENTRIES}).</small>
      <StaticOptionsField key={card.id + "-" + key} ariaLabel={label} className={controlClassName} value={idList(card.props[key], MAX_DETAIL_CARD_ENTRIES)}
        max={MAX_DETAIL_CARD_ENTRIES} disabled={disabled} validateLine={(line) => DETAIL_CARD_ENTRY.test(line)} onChange={(next) => onChange(key, next)}/>
    </label>;
  });
}

export function FillsInputField({ input, components, onChange, disabled, className = "pd-field" }: {
  input: ReferenceComponent; components: ReferenceComponent[]; onChange: (value: string) => void; disabled?: boolean; className?: string;
}) {
  if (input.type !== "input" || input.props.inputType !== "select") return null;
  return <label className={className}>Seçimi bu girişe yaz
    <small>Seçenek seçildiğinde hedef girişin değeri güncellenir. Seçim boşaltılırsa hedef değer korunur.</small>
    <select aria-label="Seçimi bu girişe yaz" value={String(input.props.fillsInput ?? "")} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
      <option value="">Bağlı giriş yok</option>
      {components.filter((component) => component.type === "input" && component.id !== input.id)
        .map((component) => <option key={component.id} value={component.id}>{String(component.props.label || component.name || component.id)}</option>)}
    </select>
  </label>;
}
