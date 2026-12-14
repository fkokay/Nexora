import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import "./inline-definition-grid.css";

type DataRow = Record<string, unknown>;
export type InlineDefinitionField = {
  key: string;
  label: string;
  kind: "text" | "integer";
  required?: boolean;
  uppercase?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  initial?: string;
  readOnly?: (row: DataRow | null) => boolean;
};

export type InlineDefinitionGrid = {
  fields: readonly InlineDefinitionField[];
  canInsert: boolean;
  canUpdate: boolean;
  onDirty?: (dirty: boolean) => void;
  save: (original: DataRow | null, values: Record<string, string | number | null>) => Promise<void>;
};

type Draft = { original: DataRow | null; values: Record<string, string>; key: string };

function parsedField(field: InlineDefinitionField, raw: string): string | number | null {
  const trimmed = raw.trim();
  if (field.required && !trimmed) throw new Error(field.label + " zorunludur.");
  if (!trimmed) return null;
  if (field.kind === "integer") {
    const number = Number(trimmed);
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(number) || number < (field.min ?? -Infinity) || number > (field.max ?? Infinity))
      throw new Error(field.label + " " + field.min + "–" + field.max + " arasında tam sayı olmalıdır.");
    return number;
  }
  const value = field.uppercase ? trimmed.toUpperCase() : trimmed;
  if (field.maxLength && value.length > field.maxLength)
    throw new Error(field.label + " en fazla " + field.maxLength + " karakter olabilir.");
  return value;
}

/** Opt-in single draft; persisted rows and grid mechanics never receive tentative values. */
export function useInlineDefinitionGrid(spec: InlineDefinitionGrid | undefined) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusBack = () => requestAnimationFrame(() => {
    const target = opener.current?.isConnected ? opener.current : addButton.current;
    target?.focus();
  });
  const canStart = !draft && !pending;
  const start = (row: DataRow | null, key: string) => {
    if (!spec || !canStart || (row ? !spec.canUpdate : !spec.canInsert)) return;
    const active = document.activeElement;
    opener.current = active instanceof HTMLElement ? active : null;
    setNotice(""); setError("");
    setDraft({ original: row, key, values: Object.fromEntries(spec.fields.map((field) => [field.key,
      row ? String(row[field.key] ?? "") : field.initial ?? ""])) });
    spec.onDirty?.(true);
  };
  const clear = () => {
    setDraft(null); setError("");
    spec?.onDirty?.(false);
    focusBack();
  };
  const cancel = () => { if (!lock.current) clear(); };
  const save = async () => {
    if (!spec || !draft || lock.current || (draft.original ? !spec.canUpdate : !spec.canInsert)) return;
    setError("");
    let values;
    try {
      values = Object.fromEntries(spec.fields.map((field) => [field.key, parsedField(field, draft.values[field.key] ?? "")]));
    } catch (cause) { setError((cause as Error).message); return; }
    lock.current = true;
    setPending(true);
    try {
      await spec.save(draft.original, values);
      setNotice(draft.original ? "Satır güncellendi." : "Satır eklendi.");
      clear();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Satır kaydedilemedi.");
    } finally {
      lock.current = false;
      setPending(false);
    }
  };
  const keydown = (event: KeyboardEvent) => {
    // Prevent input key presses changing the current grid row behind the editor.
    event.stopPropagation();
    if (event.key === "Escape") { event.preventDefault(); cancel(); }
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      void save();
    }
  };
  const input = (column: string, fallback: ReactNode, first: boolean) => {
    const field = spec?.fields.find((candidate) => candidate.key === column);
    if (!field || !draft) return fallback;
    return <input type={field.kind === "integer" ? "number" : "text"} aria-label={field.label} autoFocus={first}
      required={field.required} maxLength={field.maxLength} min={field.min} max={field.max}
      step={field.kind === "integer" ? 1 : undefined} disabled={pending} readOnly={field.readOnly?.(draft.original)} value={draft.values[column] ?? ""}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft((current) => current ? { ...current, values: { ...current.values, [column]: field.uppercase ? raw.toUpperCase() : raw } } : null);
      }} />;
  };
  const rowActions = <span className="nx-inline-row-actions">
    <button type="button" title="Satırı kaydet" aria-label="Satırı kaydet" disabled={pending} onClick={() => void save()}><Check size={15} aria-hidden="true" /></button>
    <button type="button" title="Satır düzenlemesini iptal et" aria-label="Satır düzenlemesini iptal et" disabled={pending} onClick={cancel}><X size={15} aria-hidden="true" /></button>
  </span>;
  const toolbar = (chosen: DataRow | null | undefined, chosenKey: string | undefined, blocked: boolean) =>
    !!spec && (spec.canInsert || spec.canUpdate) ? <div className="nx-inline-toolbar-wrap">
      <div className="nx-inline-toolbar" role="group" aria-label="Satırda düzenleme">
        {draft ? <>
          <button type="button" className="secondary" disabled={pending || blocked} onClick={() => void save()}><Check size={15} aria-hidden="true" />{pending ? "Kaydediliyor…" : "Değişiklikleri kaydet"}</button>
          <button type="button" className="secondary" disabled={pending} onClick={cancel}><X size={15} aria-hidden="true" />İptal et</button>
        </> : <>
          {spec.canInsert && <button type="button" className="secondary" ref={addButton} disabled={blocked} onClick={() => start(null, "")}><Plus size={15} aria-hidden="true" />Satır ekle</button>}
          {spec.canUpdate && <button type="button" className="secondary" disabled={blocked || !chosenKey || !chosen} onClick={() => { if (chosenKey && chosen) start(chosen, chosenKey); }}><Pencil size={15} aria-hidden="true" />Seçili satırı düzenle</button>}
        </>}
      </div>
      {error && <p role="alert" className="nx-inline-row-feedback">{error}</p>}
      {notice && <p role="status" className="nx-inline-row-feedback">{notice}</p>}
    </div> : null;
  return { draft, keydown, input, rowActions, toolbar, start };
}
