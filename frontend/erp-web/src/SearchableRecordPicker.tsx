import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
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
}: Props) {
  const en = locale === "en";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();
  const searchId = useId();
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

  useEffect(() => {
    if (!open) return;
    // Esc closes only the picker: preventDefault tells the record form behind it not to cancel.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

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
        aria-describedby={describedBy}
        aria-required={required}
        disabled={disabled}
        onClick={() => {
          setQuery("");
          onSearchChange?.("");
          setOpen(true);
        }}
      >
        <span>{selected?.label ?? selectedLabel ?? placeholder}</span>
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
              id={dialogId}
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
                  id={searchId}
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
                  {(totalCount ?? filtered.length) > visible.length
                    ? en ? ` · first ${visible.length} shown` : ` · ilk ${visible.length} gösteriliyor`
                    : ""}
                </small>
              </div>
              <div
                className="customer-picker-options"
                role="listbox"
                aria-label={title}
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
                {visible.map((option) => {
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
                {filtered.length > visible.length && (
                  <div className="customer-picker-empty">
                    {en ? `Showing the first ${visible.length} results. Refine your search.` : `İlk ${visible.length} sonuç gösteriliyor. Aramayı daraltın.`}
                  </div>
                )}
                {filtered.length === 0 && (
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
