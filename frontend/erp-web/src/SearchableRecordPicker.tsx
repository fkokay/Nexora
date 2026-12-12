import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, MoreHorizontal, Search, X } from "lucide-react";
import "./searchable-record-picker.css";

export type SearchableRecordOption = {
  id: string;
  label: string;
  description?: string;
  searchText?: string;
};

type Props = {
  options: SearchableRecordOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  title: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage: string;
  onSearchChange?: (query: string) => void;
  required?: boolean;
  disabled?: boolean;
  selectedLabel?: string;
  clearable?: boolean;
  clearLabel?: string;
  id?: string;
  describedBy?: string;
  overlayClassName?: string;
  maxVisibleOptions?: number;
  totalCount?: number;
  triggerVariant?: "dropdown" | "ellipsis";
  triggerLabel?: string;
  locale?: "tr" | "en";
  /** For remote search results that can match server-only fields such as a tax number. */
  serverFiltered?: boolean;
  footer?: ReactNode;
  /** Trap focus and restore it on dismissal when embedded in an editable document. */
  modalKeyboard?: boolean;
  loading?: boolean;
  error?: string;
  paginated?: boolean;
};

export default function SearchableRecordPicker({
  options,
  selectedId,
  onSelect,
  title,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  onSearchChange,
  required = false,
  disabled = false,
  selectedLabel,
  clearable = false,
  clearLabel = "Seçimi kaldır",
  id,
  describedBy,
  overlayClassName,
  maxVisibleOptions = 50,
  totalCount,
  triggerVariant = "dropdown",
  triggerLabel,
  locale = "tr",
  serverFiltered = false,
  footer,
  modalKeyboard = false,
  loading = false,
  error,
  paginated = false,
}: Props) {
  const en = locale === "en";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  const dialogId = useId();
  const searchId = useId();
  const selectedTextId = useId();
  const normalizedQuery = query.trim().toLocaleLowerCase("tr-TR");
  const filtered = useMemo(
    () =>
      serverFiltered ? options : options.filter(
        (option) =>
          !normalizedQuery ||
          `${option.label} ${option.description ?? ""} ${option.searchText ?? ""}`
            .toLocaleLowerCase("tr-TR")
            .includes(normalizedQuery),
      ),
    [options, normalizedQuery, serverFiltered],
  );
  const visible = filtered.slice(0, Math.max(1, maxVisibleOptions));
  const selected = options.find((option) => option.id === selectedId);
  const valueText = selected?.label ?? selectedLabel ?? placeholder;
  const description = [describedBy, modalKeyboard && selectedId ? selectedTextId : undefined].filter(Boolean).join(" ") || undefined;

  useEffect(() => {
    if (modalKeyboard && wasOpen.current && !open) triggerRef.current?.focus();
    wasOpen.current = open;
  }, [open, modalKeyboard]);

  useEffect(() => {
    if (!open || modalKeyboard) return;
    // Esc closes only the picker: preventDefault tells the record form behind it not to cancel.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open, modalKeyboard]);

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === "Tab") {
      const controls = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]),input:not([disabled])") ?? []);
      const next = event.shiftKey ? controls.at(-1) : controls[0];
      const atEdge = event.shiftKey ? controls[0] : controls.at(-1);
      if (next && event.target === atEdge) { event.preventDefault(); next.focus(); }
      return;
    }
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button[role="option"]:not([disabled])') ?? []);
    const active = items.findIndex((item) => item === event.target);
    if (event.target !== searchRef.current && active < 0) return;
    const down = event.key === "ArrowDown";
    const next = active < 0 ? (down ? items[0] : items.at(-1)) :
      down ? items[Math.min(active + 1, items.length - 1)] : active === 0 ? searchRef.current : items[active - 1];
    if (next) { event.preventDefault(); next.focus(); }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`customer-popup-trigger searchable-record-trigger${triggerVariant === "ellipsis" ? " searchable-record-trigger--ellipsis" : ""}`}
        aria-label={triggerLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        aria-describedby={description}
        title={modalKeyboard ? valueText : undefined}
        aria-required={required}
        disabled={disabled}
        onClick={() => {
          setQuery("");
          onSearchChange?.("");
          setOpen(true);
        }}
      >
        <span id={modalKeyboard ? selectedTextId : undefined}>{valueText}</span>
        {triggerVariant === "ellipsis" ? <MoreHorizontal size={18} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
      </button>
      {required && (
        <input
          className="searchable-record-validity"
          tabIndex={-1}
          aria-hidden="true"
          value={selectedId}
          required
          readOnly
          onInvalid={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
            setOpen(true);
          }}
        />
      )}
      {open &&
        createPortal(
          <div
            className={`modal-backdrop customer-picker-backdrop ${overlayClassName ?? ""}`}
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setOpen(false);
            }}
          >
            <section
              ref={dialogRef}
              id={dialogId}
              onKeyDown={modalKeyboard ? onDialogKeyDown : undefined}
              className="modal customer-picker-modal searchable-record-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${dialogId}-title`}
            >
              <div className="modal-head">
                <div>
                  <p className="eyebrow">{en ? "RECORD PICKER" : "KAYIT SEÇİMİ"}</p>
                  <h2 id={`${dialogId}-title`}>{title}</h2>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={en ? "Close picker" : "Seçim penceresini kapat"}
                  onClick={() => setOpen(false)}
                >
                  <X size={19} />
                </button>
              </div>
              <label className="customer-search" htmlFor={searchId}>
                <Search size={15} />
                <input
                  ref={searchRef}
                  id={searchId}
                  aria-label={modalKeyboard ? searchPlaceholder : undefined}
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    onSearchChange?.(event.target.value);
                  }}
                  placeholder={searchPlaceholder}
                />
              </label>
              <div
                className="searchable-record-results-heading"
                aria-live="polite"
              >
                <span>{en ? "Results" : "Sonuçlar"}</span>
                <small>
                  {totalCount ?? filtered.length} {en ? "records" : "kayıt"}
                  {!paginated && (totalCount ?? filtered.length) > visible.length
                    ? en ? ` · first ${visible.length} shown` : ` · ilk ${visible.length} gösteriliyor`
                    : ""}
                </small>
              </div>
              <div
                className="customer-picker-options"
                role="listbox"
                aria-label={title}
                aria-busy={loading || undefined}
              >
                {clearable && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={!selectedId}
                    className="customer-picker-option"
                    onClick={() => {
                      onSelect("");
                      setOpen(false);
                    }}
                  >
                    <span className="searchable-record-option-copy">
                      <b className="searchable-record-option-name">
                        {clearLabel}
                      </b>
                    </span>
                    {!selectedId && (
                      <span className="customer-picker-selected">
                        <Check size={12} /> {en ? "Selected" : "Seçili"}
                      </span>
                    )}
                  </button>
                )}
                {loading && <div className="customer-picker-empty" role="status">{en ? "Searching…" : "Aranıyor…"}</div>}
                {!loading && error && <div className="customer-picker-empty" role="alert">{error}</div>}
                {!loading && !error && visible.map((option) => {
                  const separator = option.label.indexOf(" · ");
                  const code =
                    separator >= 0 ? option.label.slice(0, separator) : "";
                  const name =
                    separator >= 0
                      ? option.label.slice(separator + 3)
                      : option.label;
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={option.id === selectedId}
                      className="customer-picker-option"
                      key={option.id}
                      onClick={() => {
                        onSelect(option.id);
                        setOpen(false);
                      }}
                    >
                      <span className="searchable-record-option-copy">
                        {code && (
                          <small className="searchable-record-code">
                            {code}
                          </small>
                        )}
                        <b className="searchable-record-option-name">{name}</b>
                        {option.description && (
                          <small>{option.description}</small>
                        )}
                      </span>
                      {option.id === selectedId && (
                        <span className="customer-picker-selected">
                          <Check size={12} /> {en ? "Selected" : "Seçili"}
                        </span>
                      )}
                    </button>
                  );
                })}
                {!paginated && !loading && !error && filtered.length > visible.length && (
                  <div className="customer-picker-empty">
                    {en ? `Showing the first ${visible.length} results. Refine your search.` : `İlk ${visible.length} sonuç gösteriliyor. Aramayı daraltın.`}
                  </div>
                )}
                {!loading && !error && filtered.length === 0 && (
                  <div className="customer-picker-empty">{emptyMessage}</div>
                )}
              </div>
              {footer && <div className="searchable-record-footer">{footer}</div>}
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
