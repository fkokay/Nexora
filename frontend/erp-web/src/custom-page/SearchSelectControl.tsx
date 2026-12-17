import { Check, ChevronDown, Ellipsis, Search, X } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./search-select-control.css";
import "./search-select-empty-choice.css";

export type SelectChoice = Readonly<{ value: string; label: string }>;
const fold = (term: string) => term.trim().toLocaleLowerCase("tr-TR");
export const isSelectPrompt = (label: string) => ["", "seçin", "select"].includes(fold(label));
type ChoiceListProps = {
  label: string; choices: readonly SelectChoice[]; values: readonly string[]; multi?: boolean;
  select: (value: string) => void; maximum?: number;
  close?: () => void; allowCustom?: boolean; listId?: string;
};

/** Typed text remains search-only unless a published field explicitly allows custom values. */
function ChoiceList({ label, choices, values, multi, select, maximum, close, allowCustom, listId }: ChoiceListProps) {
  const ownId = useId();
  const id = listId ?? ownId;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const needle = fold(query);
  const results = choices.filter((choice) => !needle || (choice.value !== "" && (
    fold(choice.label).includes(needle) || fold(choice.value).includes(needle)))).slice(0, 200);
  if (allowCustom && needle && !choices.some((choice) => fold(choice.label) === needle || fold(choice.value) === needle)) {
    results.unshift({ value: query.trim(), label: query.trim() });
  }
  const blocked = (value: string) => Boolean(multi && maximum !== undefined && values.length >= maximum && !values.includes(value));
  useEffect(() => { search.current?.focus(); }, []);
  useEffect(() => {
    const scroller = list.current;
    const row = scroller?.children[active] as HTMLElement | undefined;
    if (!scroller || !row) return;
    if (row.offsetTop < scroller.scrollTop) scroller.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > scroller.scrollTop + scroller.clientHeight) {
      scroller.scrollTop = row.offsetTop + row.offsetHeight - scroller.clientHeight;
    }
  }, [active]);
  function key(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && close) { event.stopPropagation(); event.preventDefault(); close(); }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      let next = active < 0 && direction < 0 ? results.length - 1 : active + direction;
      while (results[next] && blocked(results[next].value)) next += direction;
      if (results[next]) setActive(next);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      // An untouched search must not replace or clear the saved value.
      if (!multi && active < 0 && !needle) return;
      const choice = results[active < 0 ? 0 : active];
      if (choice && !blocked(choice.value)) select(choice.value);
    }
  }
  return <>
    <div className="nx-find-select-search">
      <Search size={15} aria-hidden="true" />
      <input ref={search} role="combobox" aria-label={label + " ara"} aria-autocomplete="list" aria-expanded="true" aria-controls={id}
        aria-activedescendant={results[active] ? id + "-" + active : undefined}
        autoComplete="off" placeholder="Ara…" value={query} onKeyDown={key}
        onChange={(event) => { setQuery(event.currentTarget.value); setActive(-1); if (list.current) list.current.scrollTop = 0; }} />
    </div>
    <div className="nx-find-select-options" id={id} role="listbox" aria-label={label} aria-multiselectable={multi || undefined} ref={list}>
      {results.map((choice, index) => {
        const selected = values.includes(choice.value);
        return <div id={id + "-" + index} key={choice.value} role="option" aria-selected={selected} aria-disabled={blocked(choice.value) || undefined}
          className={active === index ? "is-highlighted" : undefined}
          onMouseDown={(event) => event.preventDefault()} onClick={() => { if (!blocked(choice.value)) select(choice.value); }}>
          <span>{choice.label}</span>{selected && <Check size={15} aria-hidden="true" />}
        </div>;
      })}
    </div>
    {!results.length && <p className="nx-find-select-empty" role="status">Sonuç bulunamadı.</p>}
  </>;
}

function useAnchoredDropdown(open: boolean, close: () => void) {
  const shell = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>();
  const closeRef = useRef(close);
  closeRef.current = close;
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const position = () => {
      const box = trigger.current?.getBoundingClientRect();
      if (!box) return;
      const viewport = document.documentElement;
      const width = Math.max(0, Math.min(Math.max(box.width, 190), viewport.clientWidth - 16));
      const below = viewport.clientHeight - box.bottom - 10;
      const above = box.top - 10;
      const up = below < 216 && above > below;
      setStyle({ left: Math.max(8, Math.min(box.left, viewport.clientWidth - width - 8)), width,
        top: up ? undefined : box.bottom + 4, bottom: up ? viewport.clientHeight - box.top + 4 : undefined,
        "--nx-find-select-max": Math.max(52, Math.min(224, (up ? above : below) - 49)) + "px" } as CSSProperties);
    };
    const outside = (event: Event) => {
      const node = event.target;
      if (node instanceof Node && !shell.current?.contains(node) && !popup.current?.contains(node)) closeRef.current();
    };
    position();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [open]);
  const host = trigger.current?.closest("dialog[open], .tenant-page-filter-popover") ?? (typeof document !== "undefined" ? document.body : undefined);
  const panel = (children: ReactNode) => open && host && createPortal(
    <div ref={popup} style={style} className="nx-find-select-popup">{children}</div>, host);
  const restore = () => { close(); trigger.current?.focus(); };
  return { shell, trigger, panel, restore, inside: (node: EventTarget | null) =>
    node instanceof Node && (shell.current?.contains(node) || popup.current?.contains(node)) };
}

export function DropdownSearchSelect({ id, label, value, choices, emptyLabel = "Seçin", loading, disabled, required, invalid, describedBy, title, onBlur, onChange, allowCustom, allowClear = true }: {
  id: string; label: string; value: string; choices: readonly SelectChoice[]; emptyLabel?: string; loading?: boolean; disabled?: boolean;
  required?: boolean; allowCustom?: boolean; allowClear?: boolean; invalid?: boolean; describedBy?: string; title?: string; onBlur?: () => void; onChange: (value: string) => void;
}) {
  const panelId = useId();
  const selectedId = useId();
  const [open, setOpen] = useState(false);
  const active = open && !disabled && !loading;
  const ui = useAnchoredDropdown(active, () => setOpen(false));
  const options = [...new Map(choices.filter((choice) => choice.value !== "").map((choice) => [choice.value, choice])).values()];
  // Preserve previously saved inactive / unavailable codes, even if the option request failed.
  if (value && !options.some((choice) => choice.value === value)) options.push({ value, label: value });
  // Generic prompts are never selectable rows. Keep explicitly labeled domain values (including filter "Tümü").
  const emptyChoice = choices.find((choice) => choice.value === "" && !isSelectPrompt(choice.label))
    ?? (emptyLabel === "Tümü" ? { value: "", label: emptyLabel } : undefined);
  if (emptyChoice) options.unshift(emptyChoice);
  const selected = options.find((choice) => choice.value === value)?.label ?? emptyLabel;
  return <div className="nx-find-select" ref={ui.shell} onBlur={(event) => { if (!ui.inside(event.relatedTarget)) onBlur?.(); }}>
    <button ref={ui.trigger} type="button" id={id} className="nx-find-select-trigger" aria-label={label}
      aria-haspopup="listbox" aria-expanded={active} aria-controls={active ? panelId : undefined} aria-invalid={invalid || undefined}
      aria-describedby={[selectedId, describedBy].filter(Boolean).join(" ")} title={title} data-required={required || undefined} disabled={disabled || loading} onClick={() => setOpen(!active)}
      onKeyDown={(event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); } }}>
      <span id={selectedId}>{loading ? "Yükleniyor…" : selected}</span><ChevronDown size={14} aria-hidden="true" />
    </button>
    {ui.panel(<>
      <ChoiceList label={label} choices={options} values={[value]} close={ui.restore} allowCustom={allowCustom} listId={panelId}
        select={(next) => { onChange(next); ui.restore(); }} />
      {allowClear && !emptyChoice && value !== "" && !required && <button type="button" className="nx-find-select-clear-choice"
        aria-label={label + " seçimini temizle"}
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); ui.restore(); } }}
        onClick={() => { onChange(""); ui.restore(); }}>Seçimi temizle</button>}
    </>)}
  </div>;
}

export function SearchMultiSelect({ label, values, choices, onChange, mode = "inline", disabled, maximum }: {
  label: string; values: readonly string[]; choices: readonly SelectChoice[]; onChange: (values: string[]) => void;
  mode?: "inline" | "popup" | "both"; disabled?: boolean; maximum?: number;
}) {
  const id = useId();
  const [surface, setSurface] = useState<"inline" | "popup" | null>(null);
  const [draft, setDraft] = useState<readonly string[]>([]);
  const modal = useRef<HTMLDialogElement>(null);
  const shortcut = useRef<HTMLButtonElement>(null);
  const mainMode = mode === "popup" ? "popup" : "inline";
  const inlineOpen = surface === "inline" && !disabled;
  const popupOpen = surface === "popup" && !disabled;
  const mainOpen = mainMode === "inline" ? inlineOpen : popupOpen;
  const ui = useAnchoredDropdown(inlineOpen, () => setSurface(null));
  const labels = new Map(choices.map((choice) => [choice.value, choice.label]));
  // Keep unavailable selections auditable and removable (do not silently discard existing IDs).
  const options = [...new Set([...labels.keys(), ...values])].filter(Boolean).map((value) => ({ value, label: labels.get(value) ?? value }));
  const toggle = (current: readonly string[], value: string) =>
    current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value];
  const remove = (value: string) => { ui.trigger.current?.focus(); onChange(values.filter((entry) => entry !== value)); };
  const openPopup = () => { setDraft([...values]); setSurface("popup"); };
  const cancelPopup = () => {
    modal.current?.close();
    setSurface(null);
    (mode === "both" ? shortcut : ui.trigger).current?.focus();
  };
  useLayoutEffect(() => {
    const dialog = modal.current;
    if (popupOpen && dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [popupOpen]);
  const caption = values.length ? values.length + (maximum === undefined ? " seçildi" : "/" + maximum + " seçildi") : "Seçin";
  return <div className={"nx-find-select nx-find-select-multi is-" + mainMode} ref={ui.shell}>
    <div className="nx-find-select-content" onClick={(event) => {
      if (!disabled && mainMode === "inline" && event.target instanceof Element && !event.target.closest("button")) {
        if (inlineOpen) ui.restore(); else setSurface("inline");
      }
    }}>
      {values.length > 0 ? <ul aria-label={label + " seçimleri"} className="nx-find-select-pills">
        {values.map((value) => <li key={value}><span>{labels.get(value) ?? value}</span>
          {!disabled && <button type="button" aria-label={(labels.get(value) ?? value) + " seçimini kaldır"} onClick={() => remove(value)}><X size={12} aria-hidden="true" /></button>}
        </li>)}
      </ul> : <span className="nx-find-select-placeholder">Seçin</span>}
      <button ref={ui.trigger} type="button" className="nx-find-select-trigger" aria-label={label + ": " + caption}
        aria-haspopup={mainMode === "popup" ? "dialog" : "listbox"} aria-expanded={mainOpen}
        aria-controls={mainOpen ? id : undefined} disabled={disabled}
        onClick={() => {
          if (mainMode === "popup") { if (popupOpen) cancelPopup(); else openPopup(); }
          else if (inlineOpen) ui.restore();
          else setSurface("inline");
        }}>
        {mainMode === "popup" ? <Ellipsis size={16} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
      {mode === "both" && <button ref={shortcut} type="button" className="nx-find-select-trigger nx-find-select-shortcut"
        aria-label={label + " seçim penceresi"} title="Seçim penceresi" aria-haspopup="dialog" aria-expanded={popupOpen}
        aria-controls={popupOpen ? id : undefined} disabled={disabled} onClick={openPopup}>
        <Ellipsis size={16} aria-hidden="true" />
      </button>}
    </div>
    {ui.panel(<ChoiceList label={label} choices={options} values={values} multi maximum={maximum} listId={id}
      close={ui.restore} select={(value) => onChange(toggle(values, value))} />)}
    {popupOpen && createPortal(<dialog ref={modal} className="nx-find-select-dialog" id={id} aria-labelledby={id + "-title"}
      onCancel={(event) => { event.preventDefault(); cancelPopup(); }}
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancelPopup(); } }}>
      <header><h2 id={id + "-title"}>{label}</h2><button type="button" aria-label="Kapat" onClick={cancelPopup}><X size={16} aria-hidden="true" /></button></header>
      <ChoiceList label={label} choices={options} multi values={draft} maximum={maximum} select={(value) => setDraft(toggle(draft, value))} />
      <footer><span aria-live="polite">{draft.length} seçildi</span><button type="button" onClick={cancelPopup}>Vazgeç</button>
        <button type="button" className="is-confirm" onClick={() => { onChange([...draft]); cancelPopup(); }}>Seçimi uygula</button></footer>
    </dialog>, document.body)}
  </div>;
}
