import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { isoToDisplay, MONTH_NAMES, monthGrid, parseDisplayDate, todayIso, toIso, WEEKDAY_NAMES } from "./dateInputModel";
import "./date-input.css";

export type DateInputProps = {
  value: string;
  /** Her zaman ISO (yyyy-MM-dd) ya da boş metin. */
  onChange: (iso: string) => void;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
  placeholder?: string;
  "aria-label"?: string;
  className?: string;
  onBlur?: () => void;
  title?: string;
};

function viewOf(iso: string) {
  const parsed = parseDisplayDate(iso) ?? todayIso();
  return { year: +parsed.slice(0, 4), month: +parsed.slice(5, 7) };
}

/** ERP tarih girişi: gg.aa.yyyy yazılır ya da takvimden seçilir; modele ISO gider. */
export function DateInput(props: DateInputProps) {
  const { value, onChange, id, disabled, required, min, max, className } = props;
  const [text, setText] = useState(() => isoToDisplay(value));
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => viewOf(value));
  const rootRef = useRef<HTMLDivElement>(null);
  const popupId = useId();

  // Dışarıdan gelen değer değişince (kayıt yükleme, sıfırlama) metni aynı çizimde eşitle; yazım sürerken aynı tarihse dokunma.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if ((parseDisplayDate(text) ?? "") !== (value ?? "")) setText(isoToDisplay(value));
  }

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const commit = (next: string) => {
    setText(next);
    if (next.trim() === "") { onChange(""); return; }
    const iso = parseDisplayDate(next);
    if (iso) onChange(iso);
  };
  // Çıkışta geçerli metin biçimlenir; geçersiz yazım son geçerli değere döner.
  const blur = () => { props.onBlur?.(); setText(isoToDisplay(parseDisplayDate(text) ?? (text.trim() === "" ? "" : value))); };
  const outOfRange = (iso: string) => (!!min && iso < min) || (!!max && iso > max);
  const pick = (iso: string) => { setText(isoToDisplay(iso)); onChange(iso); setOpen(false); };
  const shift = (delta: number) => setView((v) => {
    const index = v.year * 12 + (v.month - 1) + delta;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
  });

  return (
    <div className={`erp-date-input${className ? ` ${className}` : ""}`} ref={rootRef}>
      <input id={id} type="text" inputMode="numeric" autoComplete="off" maxLength={10} value={text} disabled={disabled} required={required}
        placeholder={props.placeholder ?? "gg.aa.yyyy"} aria-label={props["aria-label"]} title={props.title}
        onChange={(event) => commit(event.target.value)} onBlur={blur}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && event.altKey && !disabled) { setView(viewOf(value)); setOpen(true); }
          if (event.key === "Escape") setOpen(false);
        }} />
      <button type="button" className="erp-date-input-toggle" disabled={disabled} aria-label="Takvimi aç" aria-haspopup="dialog"
        aria-expanded={open} aria-controls={open ? popupId : undefined}
        onClick={() => { setView(viewOf(value)); setOpen((o) => !o); }}>
        <CalendarDays size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="erp-date-input-popup" id={popupId} role="dialog" aria-label="Takvim">
          <div className="erp-date-input-head">
            <button type="button" aria-label="Önceki ay" onClick={() => shift(-1)}><ChevronLeft size={14} aria-hidden="true" /></button>
            <strong aria-live="polite">{MONTH_NAMES[view.month - 1]} {view.year}</strong>
            <button type="button" aria-label="Sonraki ay" onClick={() => shift(1)}><ChevronRight size={14} aria-hidden="true" /></button>
          </div>
          <div className="erp-date-input-grid">
            {WEEKDAY_NAMES.map((name) => <span key={name} className="erp-date-input-weekday">{name}</span>)}
            {monthGrid(view.year, view.month).map((day, index) => {
              if (day === null) return <span key={`e${index}`} />;
              const iso = toIso(view.year, view.month, day);
              return (
                <button key={iso} type="button" className={`erp-date-input-day${iso === value ? " is-selected" : ""}${iso === todayIso() ? " is-today" : ""}`}
                  aria-pressed={iso === value} aria-label={isoToDisplay(iso)} disabled={outOfRange(iso)} onClick={() => pick(iso)}>{day}</button>
              );
            })}
          </div>
          <div className="erp-date-input-foot">
            <button type="button" onClick={() => pick(todayIso())} disabled={outOfRange(todayIso())}>Bugün</button>
            {!required && <button type="button" onClick={() => { setText(""); onChange(""); setOpen(false); }}>Temizle</button>}
          </div>
        </div>
      )}
    </div>
  );
}
