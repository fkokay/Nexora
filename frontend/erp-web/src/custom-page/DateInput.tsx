import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, calendarCells, isoToDisplay, parseDisplayDate, todayIso, toIso } from "./dateInputModel";
import "./date-input.css";

export type DateInputProps = {
  value: string;
  onChange: (iso: string) => void;
  id?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  min?: string;
  max?: string;
  placeholder?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  className?: string;
  onBlur?: () => void;
  title?: string;
  locale?: "tr" | "en";
};

function viewOf(iso: string) {
  const parsed = parseDisplayDate(iso) ?? todayIso();
  return { year: +parsed.slice(0, 4), month: +parsed.slice(5, 7) };
}

const dayMoves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const weekdays = {
  tr: [["P", "Pazartesi"], ["S", "Sal\u0131"], ["\u00c7", "\u00c7ar\u015famba"], ["P", "Per\u015fembe"], ["C", "Cuma"], ["C", "Cumartesi"], ["P", "Pazar"]],
  en: [["M", "Monday"], ["T", "Tuesday"], ["W", "Wednesday"], ["T", "Thursday"], ["F", "Friday"], ["S", "Saturday"], ["S", "Sunday"]],
};

export function DateInput(props: DateInputProps) {
  const { value, onChange, id, disabled, readOnly, required, min, max, className, locale = "tr" } = props;
  const locked = disabled || readOnly;
  const en = locale === "en";
  const [text, setText] = useState(() => isoToDisplay(value));
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => viewOf(value));
  const [seen, setSeen] = useState(value);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState("");
  const [above, setAbove] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const popupId = useId();
  const today = todayIso();
  const valid = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const title = new Intl.DateTimeFormat(en ? "en-GB" : "tr-TR", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(toIso(view.year, view.month, 1) + "T00:00:00Z"));
  if (seen !== value) {
    setSeen(value);
    if ((parseDisplayDate(text) ?? "") !== (value ?? "")) setText(isoToDisplay(value));
  }

  function close(restore = false) {
    setOpen(false);
    if (restore) opener.current?.focus();
  }

  function show(trigger: HTMLElement) {
    if (locked || !rootRef.current) return;
    let initial = parseDisplayDate(value) ?? today;
    if (min && initial < min && parseDisplayDate(min)) initial = min;
    if (max && initial > max && parseDisplayDate(max)) initial = max;
    opener.current = trigger;
    setHost(rootRef.current.closest<HTMLElement>('[role="dialog"], dialog') ?? document.body);
    setView(viewOf(initial));
    setActive(initial);
    focusTarget.current = initial;
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const contains = (target: EventTarget | null) => target instanceof Node &&
      (rootRef.current?.contains(target) || popupRef.current?.contains(target));
    const away = (event: MouseEvent | PointerEvent | FocusEvent) => { if (!contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("mousedown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("mousedown", away);
      document.removeEventListener("focusin", away);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || locked || !host) return;
    const place = () => {
      const popup = popupRef.current;
      const anchor = rootRef.current?.getBoundingClientRect();
      if (!popup || !anchor) return;
      const gap = 7;
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth, height = viewport?.height ?? window.innerHeight;
      popup.style.width = Math.min(260, Math.max(0, width - 16)) + "px";
      popup.style.maxHeight = Math.max(0, height - 16) + "px";
      const w = popup.offsetWidth, h = popup.offsetHeight;
      const fitsAbove = anchor.top - top >= h + gap + 8;
      const useAbove = anchor.bottom + gap + h > top + height - 8 && fitsAbove;
      const x = Math.max(left + 8, Math.min(anchor.right - w, left + width - w - 8));
      const y = Math.max(top + 8, Math.min(useAbove ? anchor.top - gap - h : anchor.bottom + gap, top + height - h - 8));
      popup.style.left = x + "px";
      popup.style.top = y + "px";
      const arrow = Math.max(16, Math.min(w - 16, anchor.right - x - 18));
      popup.style.setProperty("--erp-calendar-pointer", arrow + "px");
      setAbove(useAbove);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  }, [open, locked, host, view]);

  useLayoutEffect(() => {
    if (!open || !focusTarget.current) return;
    const popup = popupRef.current;
    const next = popup?.querySelector<HTMLButtonElement>(`[data-date="${focusTarget.current}"]:not(:disabled)`) ??
      popup?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    focusTarget.current = null;
    next?.focus();
  }, [open, active, host, view]);

  function commit(next: string) {
    setText(next);
    if (next.trim() === "") { onChange(""); return; }
    const iso = parseDisplayDate(next);
    if (iso && valid(iso)) onChange(iso);
  }

  function blur() {
    const iso = parseDisplayDate(text);
    setText(isoToDisplay(iso && valid(iso) ? iso : text.trim() === "" ? "" : value));
    props.onBlur?.();
  }

  function pick(iso: string) {
    if (locked || (iso !== "" && !valid(iso))) return;
    setText(isoToDisplay(iso));
    onChange(iso);
    close(true);
  }

  const monthIndex = (view.year - 1) * 12 + view.month - 1;
  const mayShift = (delta: number) => {
    const index = monthIndex + delta;
    if (index < 0 || index >= 9999 * 12) return false;
    const first = toIso(Math.floor(index / 12) + 1, index % 12 + 1, 1);
    const following = index + 1;
    const next = following < 9999 * 12 ? toIso(Math.floor(following / 12) + 1, following % 12 + 1, 1) : null;
    return (!max || first <= max) && (!min || !next || min < next);
  };
  const shift = (delta: number) => {
    if (!mayShift(delta)) return;
    const index = monthIndex + delta;
    const year = Math.floor(index / 12) + 1, month = index % 12 + 1;
    const first = toIso(year, month, 1);
    setActive(min && first < min && min.slice(0, 7) === first.slice(0, 7) ? min : first);
    setView({ year, month });
  };

  return (
    <div className={`erp-date-input${className ? ` ${className}` : ""}`} ref={rootRef} data-expanded={open && !locked}>
      <input id={id} type="text" inputMode="numeric" autoComplete="off" maxLength={10} value={text}
        disabled={disabled} readOnly={readOnly} required={required} placeholder={props.placeholder ?? (en ? "dd.mm.yyyy" : "gg.aa.yyyy")}
        aria-label={props["aria-label"]} aria-invalid={props["aria-invalid"]} aria-describedby={props["aria-describedby"]} title={props.title} onChange={(event) => commit(event.target.value)} onBlur={blur}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && event.altKey && !locked) { event.preventDefault(); show(event.currentTarget); }
          if (event.key === "Escape" && open) { event.stopPropagation(); close(); }
        }} />
      <button type="button" className="erp-date-input-toggle" disabled={locked}
        aria-label={en ? "Open calendar" : "Takvimi a\u00e7"} aria-haspopup="dialog" aria-expanded={open && !locked}
        aria-controls={open && !locked ? popupId : undefined}
        onClick={(event) => { if (open) close(); else show(event.currentTarget); }}
        onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); close(); } }}>
        <CalendarDays size={15} aria-hidden="true" />
      </button>
      {open && !locked && host && createPortal(
        <div className="erp-date-input-popup" ref={popupRef} id={popupId} role="dialog" aria-label={en ? "Calendar" : "Takvim"}
          data-placement={above ? "above" : "below"}
          onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); } }}>
          <div className="erp-date-input-head">
            <button type="button" disabled={!mayShift(-1)} aria-label={en ? "Previous month" : "\u00d6nceki ay"} onClick={() => shift(-1)}><ChevronLeft size={15} aria-hidden="true" /></button>
            <strong aria-live="polite">{title}</strong>
            <button type="button" disabled={!mayShift(1)} aria-label={en ? "Next month" : "Sonraki ay"} onClick={() => shift(1)}><ChevronRight size={15} aria-hidden="true" /></button>
          </div>
          <div className="erp-date-input-grid">
            {weekdays[locale].map(([short, full]) => <span key={full} title={full} className="erp-date-input-weekday">{short}</span>)}
            {calendarCells(view.year, view.month).map((iso, index) => iso ? (
              <button key={iso} type="button" data-date={iso}
                className={`erp-date-input-day${iso === value ? " is-selected" : ""}${iso === today ? " is-today" : ""}${+iso.slice(5, 7) !== view.month ? " is-adjacent" : ""}`}
                aria-current={iso === today ? "date" : undefined} aria-pressed={iso === value} aria-label={isoToDisplay(iso)}
                disabled={!valid(iso)} tabIndex={iso === active ? 0 : -1} onClick={() => pick(iso)}
                onKeyDown={(event) => {
                  const delta = dayMoves[event.key];
                  if (!delta) return;
                  event.preventDefault();
                  const next = addDays(iso, delta);
                  if (!next || !valid(next)) return;
                  focusTarget.current = next;
                  setView(viewOf(next));
                  setActive(next);
                }}>{Number(iso.slice(8))}</button>
            ) : <span key={`empty-${index}`} />)}
          </div>
          <div className="erp-date-input-foot">
            <button type="button" onClick={() => pick(today)} disabled={!valid(today)}>{en ? "Today" : "Bug\u00fcn"}</button>
            {!required && <button type="button" onClick={() => pick("")}>{en ? "Clear" : "Temizle"}</button>}
          </div>
        </div>, host,
      )}
    </div>
  );
}
