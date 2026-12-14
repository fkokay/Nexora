import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";

type SelectChoice = { value: string; label: string };
const GUTTER = 8;
const MAX_HEIGHT = 252;

/** Select-only combobox for the docked sidebar. The popup lives outside the scrollable filter panel. */
export function WorkspaceFilterSelect({ id, label, value, choices, placeholder, clearable = true, onChange }: {
  id: string; label: string; value: string; choices: readonly SelectChoice[]; placeholder: string; clearable?: boolean; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [position, setPosition] = useState<CSSProperties>();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLUListElement>(null);
  const control = useRef<HTMLDivElement>(null);
  const typeAhead = useRef({ text: "", last: 0 });
  const pool = choices.filter((choice) => choice.value !== "");
  const found = pool.findIndex((choice) => choice.value === value);
  const options = value !== "" && found < 0 ? [...pool, { value, label: value }] : pool;
  const selected = value !== "" ? options.findIndex((choice) => choice.value === value) : -1;
  const canClear = clearable && value !== "";
  const listId = id + "-options";
  const labelId = id + "-label";
  const optionId = (index: number) => listId + "-" + index;
  const close = () => { setOpen(false); setActive(-1); typeAhead.current.text = ""; };
  const show = (last = false) => {
    setActive(selected >= 0 ? selected : last ? options.length - 1 : 0);
    setOpen(true);
  };
  const choose = (choice: SelectChoice) => {
    onChange(choice.value);
    close();
  };

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const topEdge = viewport?.offsetTop ?? 0;
      const bottomEdge = topEdge + (viewport?.height ?? innerHeight);
      if (rect.bottom < topEdge || rect.top > bottomEdge) { setOpen(false); return; }
      const below = bottomEdge - rect.bottom - GUTTER;
      const above = rect.top - topEdge - GUTTER;
      const wanted = Math.min(MAX_HEIGHT, options.length * 33 + 12);
      const up = below < wanted && above > below;
      setPosition({ left: rect.left, width: rect.width, top: up ? rect.top + 1 : rect.bottom - 1,
        maxHeight: Math.min(MAX_HEIGHT, Math.max(24, up ? above : below)), transform: up ? "translateY(-100%)" : undefined });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !control.current?.contains(target) && !popup.current?.contains(target)) {
        setOpen(false);
        setActive(-1);
        typeAhead.current.text = "";
      }
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  useEffect(() => {
    if (open && active >= 0) popup.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = event;
    if (key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); close(); return; }
    if (key === "Tab") { close(); return; }
    if (["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(key)) {
      event.preventDefault();
      if (!open) { show(key === "ArrowUp" || key === "End"); return; }
      if (key === "Enter" || key === " ") { if (options[active]) choose(options[active]); return; }
      if (key === "Home" || key === "End") { setActive(key === "Home" ? 0 : options.length - 1); return; }
      setActive((index) => Math.max(0, Math.min(options.length - 1, index + (key === "ArrowDown" ? 1 : -1))));
      return;
    }
    if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const previous = typeAhead.current;
      const next = (now - previous.last < 650 ? previous.text : "") + key.toLocaleLowerCase("tr-TR");
      typeAhead.current = { text: next, last: now };
      const index = options.findIndex((choice) => choice.label.toLocaleLowerCase("tr-TR").startsWith(next));
      if (index >= 0) { event.preventDefault(); setOpen(true); setActive(index); }
    }
  };

  return <div className="workspace-filter-select" ref={control}>
    <label id={labelId} htmlFor={id}>{label}</label>
    <div className="workspace-filter-select-field" data-selected={canClear || undefined}>
      <button type="button" id={id} ref={trigger} className="workspace-filter-select-trigger" role="combobox"
        aria-labelledby={labelId} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options[active] ? optionId(active) : undefined}
        data-placeholder={value === "" || undefined}
        onClick={() => open ? close() : show()} onKeyDown={onKeyDown} onBlur={close}>
        <span>{options[selected]?.label ?? placeholder}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {canClear && <button type="button" className="workspace-filter-select-clear" aria-label={label + " seçimini temizle"}
        onClick={() => { onChange(""); close(); trigger.current?.focus(); }}><X size={14} aria-hidden="true" /></button>}
    </div>
    {open && position && createPortal(<ul className="workspace-select-popup" role="listbox" id={listId} ref={popup} aria-labelledby={labelId}
      style={position} onMouseDown={(event) => event.preventDefault()}>
      {options.length === 0 ? <li role="presentation" className="workspace-select-option-empty">Seçenek yok</li>
        : options.map((choice, index) => <li role="option" key={choice.value} id={optionId(index)}
          aria-selected={index === selected} data-active={index === active || undefined}
          onMouseMove={() => setActive(index)} onClick={() => choose(choice)}>{choice.label}</li>)}
    </ul>, document.body)}
  </div>;
}
