import { Bold, Italic, Plus, Scissors, Trash2, Underline } from "lucide-react";
import { useRef, useState } from "react";
import { changePrintRichRange, maxPrintRichLength, maxPrintRichRunLength, maxPrintRichRuns, sanitizePrintRichInput,
  type PrintRichMark, type PrintRichRun } from "./printRichText";
import "./print-rich-text.css";

const marks = [{ flag: "bold", label: "Kalın", Icon: Bold }, { flag: "italic", label: "İtalik", Icon: Italic },
  { flag: "underline", label: "Altı çizili", Icon: Underline }] as const;
export function PrintRichTextControls({ runs, disabled, onChange, onEndEdit }: {
  runs: PrintRichRun[];
  disabled: boolean;
  onChange: (runs: PrintRichRun[], merge?: boolean) => void;
  onEndEdit: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const active = Math.min(index, runs.length - 1);
  const run = runs[active];
  if (!run) return null;
  const remaining = maxPrintRichLength - runs.reduce((length, part) => length + part.text.length, 0);
  function apply(change: { toggle: PrintRichMark } | { color: string | undefined } | { split: true }) {
    const from = input.current?.selectionStart ?? 0, to = input.current?.selectionEnd ?? 0;
    const selected = changePrintRichRange(runs, active, from, to, change);
    if (!selected) {
      setMessage("Ayırmak için bir metin parçası seçin. En fazla " + maxPrintRichRuns + " bölüm kullanılabilir.");
      return;
    }
    setMessage(""); onEndEdit(); onChange(selected.runs); setIndex(selected.active);
    if (from < to) requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.select();
    });
  }
  return <div className="nx-print-rich-controls" aria-label="Zengin metin düzenleyici" role="group">
    <label className="nx-print-title-label">Metin bölümü
      <select aria-label="Metin bölümü" value={active} disabled={disabled} onChange={event => {
        onEndEdit(); setIndex(Number(event.currentTarget.value)); setMessage("");
      }}>{runs.map((part, i) => <option value={i} key={i}>{i + 1}. {part.text.replace(/\s+/g, " ").trim().slice(0, 28) || "Boş bölüm"}</option>)}</select>
    </label>
    <div className="nx-print-rich-actions" role="group" aria-label="Metin biçimi">
      {marks.map(({ flag, label, Icon }) => <button key={flag} type="button" className="secondary"
        disabled={disabled} title={label} aria-label={label} aria-pressed={run[flag] === true} onClick={() => apply({ toggle: flag })}><Icon size={15} aria-hidden="true" /></button>)}
      <label className="nx-print-rich-color"><span>Renk</span><input type="color" aria-label="Yazı rengi" disabled={disabled}
        value={run.color ?? "#0a192f"} onChange={event => apply({ color: event.currentTarget.value })} /></label>
      {run.color && <button type="button" className="secondary" disabled={disabled} onClick={() => apply({ color: undefined })}>Rengi kaldır</button>}
    </div>
    <textarea ref={input} aria-label="Bölüm metni" value={run.text} rows={4} maxLength={Math.min(maxPrintRichRunLength, run.text.length + remaining)}
      disabled={disabled} placeholder="Metin yazın veya düz metin yapıştırın." onBlur={onEndEdit} onChange={event => {
        const text = sanitizePrintRichInput(event.currentTarget.value);
        if (text.length > Math.min(maxPrintRichRunLength, run.text.length + remaining)) return;
        setMessage("");
        onChange(runs.map((part, i) => i === active ? { ...part, text } : part), true);
      }} />
    <div className="nx-print-rich-actions">
      <button type="button" className="secondary" title="Seçili metni ayrı bir bölüm yap" aria-label="Seçimi ayır" disabled={disabled || runs.length >= maxPrintRichRuns}
        onClick={() => apply({ split: true })}><Scissors size={15} aria-hidden="true" /></button>
      <button type="button" className="secondary" disabled={disabled || runs.length >= maxPrintRichRuns || remaining <= 0}
        onClick={() => {
          onEndEdit(); onChange([...runs.slice(0, active + 1), { text: "" }, ...runs.slice(active + 1)]); setIndex(active + 1);
          requestAnimationFrame(() => input.current?.focus());
        }}><Plus size={15} aria-hidden="true" /> Bölüm ekle</button>
      <button type="button" className="secondary" title="Bu metin bölümünü sil" aria-label="Metin bölümünü sil"
        disabled={disabled || runs.length <= 1} onClick={() => {
          onEndEdit(); onChange(runs.filter((_, i) => i !== active)); setIndex(Math.max(0, active - 1)); setMessage("");
        }}><Trash2 size={15} aria-hidden="true" /></button>
    </div>
    <small>Biçimi bir seçime veya tüm bölüme uygulayabilirsiniz.</small>
    {message && <small role="status">{message}</small>}
  </div>;
}
