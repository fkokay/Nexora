import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { FileSpreadsheet, Filter, Pencil, Plus, RefreshCw, X } from "lucide-react";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { ViewActiveContext } from "./commands/CommandProvider";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import type { PageCommands } from "./commands/types";
import { api } from "./erpApi";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { FilterResetButton } from "./list-page/FilterResetButton";
import { activeBooleanCell } from "./list-page/BooleanCell";
import "./list-page/list-page-v2.css";
import "./manufacturing-setup-families.css";

type Family = { id: string; code: string; name: string; isActive: boolean; rowVersion: string; recipeOperationCount: number; ruleCount: number; openOrderSnapshotCount: number };
type Draft = { code: string; name: string };
type Editor = { mode: "new" } | { mode: "edit"; family: Family };
type Confirmation = "discard" | "delete" | null;

const empty: Draft = { code: "", name: "" };
const endpoint = "/api/manufacturing/setup-families";
const codePattern = /^[A-Z0-9][A-Z0-9._-]{0,47}$/;
const familyInUse = (family: Family) => !!(family.recipeOperationCount || family.ruleCount || family.openOrderSnapshotCount);

function FamilyDialog({ editor, draft, dirty, busy, error, opener, fallbackFocus, onDraft, onClose, onSave, onToggle, onDelete }: {
  editor: Editor; draft: Draft; dirty: boolean; busy: boolean; error: string; opener: HTMLElement | null;
  fallbackFocus: () => HTMLElement | null; onDraft: (draft: Draft) => void; onClose: () => void; onSave: () => void;
  onToggle: () => void; onDelete: () => void;
}) {
  const headingId = useId();
  const codeId = useId();
  const codesHelpId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focusStart = useRef<HTMLInputElement>(null);
  const safeAction = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const family = editor.mode === "edit" ? editor.family : null;
  const creating = editor.mode === "new";
  const title = creating ? "Yeni kurulum ailesi" : "Kurulum ailesini düzenle";
  const valid = draft.name.trim().length > 0 && (!creating || codePattern.test(draft.code.trim()));
  const canSave = valid && dirty && !busy;
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      queueMicrotask(() => {
        if (dialog.isConnected && dialog.open) return;
        const usable = (element: HTMLElement | null) => !!element?.isConnected && !element.closest("[hidden]") && !element.matches(":disabled");
        const target = usable(opener) ? opener : fallbackFocus();
        if (usable(target)) target?.focus({ preventScroll: true });
      });
    };
  }, [opener, fallbackFocus]);
  useLayoutEffect(() => {
    if (confirmation) safeAction.current?.focus();
    else focusStart.current?.focus();
  }, [confirmation]);
  useLayoutEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function cancel() {
    if (busy) return;
    if (confirmation) { setConfirmation(null); return; }
    if (dirty) setConfirmation("discard");
    else onClose();
  }
  function handleKeys(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") { event.stopPropagation(); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      if (!confirmation && canSave) onSave();
      return;
    }
    if (event.key !== "Tab" || event.defaultPrevented) return;
    const fields = [...event.currentTarget.querySelectorAll<HTMLElement>("input:not(:disabled):not([readonly]), button:not(:disabled)")];
    const first = fields[0], last = fields.at(-1);
    if (event.shiftKey ? event.target === first : event.target === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  return <dialog ref={dialogRef} className="setup-family-dialog" aria-labelledby={headingId} onKeyDown={handleKeys}
    onCancel={event => { event.preventDefault(); cancel(); }}>
    <div className="setup-family-dialog-header">
      <h2 id={headingId}>{confirmation === "discard" ? "Değişikliklerden vazgeçilsin mi?" : confirmation === "delete" ? "Kurulum ailesini sil" : title}</h2>
      <button className="secondary small-button setup-family-close" type="button" aria-label="Kapat" disabled={busy} onClick={cancel}><X size={16} aria-hidden="true" /></button>
    </div>
    {confirmation ? <div className="setup-family-fields">
      <p>{confirmation === "discard" ? "Kaydedilmemiş değişiklikler kaybolacak." : `${family?.code} kodlu kurulum ailesi silinecek.`}</p>
      <div className="setup-family-dialog-footer">
        <button className="secondary" type="button" ref={safeAction} onClick={() => setConfirmation(null)}>Geri dön</button>
        <button className={confirmation === "delete" ? "danger" : "secondary"} type="button" onClick={() => {
          if (confirmation === "discard") onClose();
          else { setConfirmation(null); onDelete(); }
        }}>{confirmation === "discard" ? "Değişiklikleri at" : "Sil"}</button>
      </div>
    </div> :
      <form aria-label={title} className="setup-family-fields" onSubmit={event => { event.preventDefault(); if (canSave) onSave(); }}>
        <label><span id={codeId}>Kod</span><input ref={creating ? focusStart : undefined} value={draft.code} readOnly={!creating} disabled={busy}
          aria-labelledby={codeId}
          required={creating} maxLength={48} spellCheck={false} aria-describedby={creating ? codesHelpId : undefined}
          onChange={event => onDraft({ ...draft, code: event.target.value.toUpperCase() })} />
          {creating && <small id={codesHelpId}>Harf veya rakamla başlayın. Nokta, alt çizgi ve kısa çizgi de kullanılabilir.</small>}</label>
        <label><span>Ad</span><input ref={creating ? undefined : focusStart} value={draft.name} required maxLength={160} disabled={busy}
          onChange={event => onDraft({ ...draft, name: event.target.value })} /></label>
        {family && <div className="setup-family-status"><span>Durum</span>{activeBooleanCell(family.isActive)}</div>}
        {error && <p ref={errorRef} className="alert inline-alert" role="alert" tabIndex={-1}>{error}</p>}
        <div className="setup-family-dialog-footer">
          {family && <div className="setup-family-maintenance">
            <button className="secondary" type="button" disabled={busy || dirty} onClick={onToggle}>{family.isActive ? "Pasife al" : "Etkinleştir"}</button>
            <button className="secondary" type="button" disabled={busy || dirty || familyInUse(family)} onClick={() => setConfirmation("delete")}
              title={familyInUse(family) ? "Kullanılıyor; pasife alın" : undefined}>Sil</button>
          </div>}
          <div className="setup-family-save-actions">
            <button className="secondary" type="button" disabled={busy} onClick={cancel}>Vazgeç</button>
            <button className="primary" type="submit" disabled={!canSave}>{busy ? "İşlem sürüyor…" : "Kaydet"}</button>
          </div>
        </div>
      </form>}
  </dialog>;
}

export default function ManufacturingSetupFamiliesPage({ token }: { token: string }) {
  const [rows, setRows] = useState<Family[]>([]);
  const [query, setQuery] = useState("");
  const [searchRevision, setSearchRevision] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [draft, setDraft] = useState<Draft>(empty);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState("");
  const [editorError, setEditorError] = useState("");
  const [notice, setNotice] = useState("");
  const viewActive = useContext(ViewActiveContext);
  const root = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const writes = useRef(false);
  const currentLoad = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    currentLoad.current?.abort();
    const controller = new AbortController();
    currentLoad.current = controller;
    setLoading(true);
    setListError("");
    try {
      const families = await api<Family[]>(endpoint, token, { signal: controller.signal });
      if (!controller.signal.aborted) setRows(families);
    } catch (error) {
      if (!controller.signal.aborted) setListError((error as Error).message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [token]);
  useEffect(() => { void load(); return () => currentLoad.current?.abort(); }, [load]);
  const fallbackFocus = useCallback(() => root.current?.querySelector<HTMLInputElement>('input[type="search"]') ?? null, []);
  const focusSearch = () => { const search = fallbackFocus(); search?.focus(); search?.select(); };
  const applySearch = (value: string) => { setQuery(value); setSearchRevision(revision => revision + 1); };
  const normalizedQuery = query.trim().toLocaleLowerCase("tr-TR");
  const visible = useMemo(() => rows.filter(row =>
    [row.code, row.name].some(value => value.toLocaleLowerCase("tr-TR").includes(normalizedQuery)
      || value.toLowerCase().includes(query.trim().toLowerCase()))), [rows, normalizedQuery, query]);
  const family = editor?.mode === "edit" ? editor.family : null;
  const dirty = editor?.mode === "new" ? !!(draft.code.trim() || draft.name.trim()) : !!family && draft.name.trim() !== family.name;
  function open(next: Editor, trigger?: HTMLElement) {
    if (editor || busy || loading) return;
    opener.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setEditor(next);
    setEditorError("");
    setNotice("");
    setDraft(next.mode === "edit" ? { code: next.family.code, name: next.family.name } : empty);
  }
  function close() { setEditor(null); setEditorError(""); }
  function update(result: Family, previous: Family | null) {
    const row: Family = {
      ...result,
      recipeOperationCount: result.recipeOperationCount ?? previous?.recipeOperationCount ?? 0,
      ruleCount: result.ruleCount ?? previous?.ruleCount ?? 0,
      openOrderSnapshotCount: result.openOrderSnapshotCount ?? previous?.openOrderSnapshotCount ?? 0,
    };
    setRows(list => [...list.filter(entry => entry.id !== row.id), row].sort((a, b) => a.code.localeCompare(b.code)));
    return row;
  }
  async function runWrite(action: () => Promise<void>) {
    if (writes.current) return;
    writes.current = true;
    // Avoid a slower list response replacing a freshly saved local row.
    if (loading) { currentLoad.current?.abort(); setLoading(false); }
    setBusy(true);
    setEditorError("");
    try { await action(); } catch (error) { setEditorError((error as Error).message); }
    finally { setBusy(false); writes.current = false; }
  }
  function save() {
    if (!editor || !dirty || !draft.name.trim() || (!family && !codePattern.test(draft.code.trim()))) return;
    void runWrite(async () => {
      const result = await api<Family>(family ? `${endpoint}/${family.id}` : endpoint, token, {
        method: family ? "PUT" : "POST", body: JSON.stringify(family
          ? { name: draft.name, rowVersion: family.rowVersion }
          : { code: draft.code.trim(), name: draft.name }),
      });
      update(result, family);
      close();
      setNotice("Kurulum ailesi kaydedildi.");
    });
  }
  function toggle() {
    if (!family || dirty) return;
    void runWrite(async () => {
      const result = await api<Family>(`${endpoint}/${family.id}/${family.isActive ? "deactivate" : "activate"}`, token, { method: "POST" });
      setEditor({ mode: "edit", family: update(result, family) });
    });
  }
  function remove() {
    if (!family || familyInUse(family) || dirty) return;
    void runWrite(async () => {
      await api(`${endpoint}/${family.id}`, token, { method: "DELETE" });
      setRows(list => list.filter(row => row.id !== family.id));
      close();
      setNotice("Kurulum ailesi silindi.");
    });
  }
  const commands: PageCommands = {
    shell: true,
    new: { run: () => open({ mode: "new" }), primary: true, disabledReason: loading || !!editor ? "Şu anda kayıt açılamıyor" : undefined },
    refresh: { run: load, disabledReason: loading || !!editor ? "Şu anda yenilenemez" : undefined },
    filter: { run: focusSearch },
    export: { disabledReason: !visible.length ? "Dışa aktarılacak kayıt yok" : undefined, run: async () => {
      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.json_to_sheet(visible.map(x => ({ Kod: x.code, Ad: x.name, "Kullanıldığı reçete operasyonu": x.recipeOperationCount, "Kural sayısı": x.ruleCount, Durum: x.isActive ? "Aktif" : "Pasif" })));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Kurulum aileleri");
      XLSX.writeFileXLSX(book, "kurulum-aileleri.xlsx");
    } },
  };

  return <main className="manufacturing-setup-families-page list-v2" ref={root}>
    <PageCommandsSlot commands={commands} />
    <NativeListWorkspace title="Kurulum aileleri" description="Reçete rotalarında ve iş merkezi geçiş kurallarında kullanılan aile kodlarını tanımlayın."
      notices={<>{listError && <div className="alert inline-alert" role="alert">{listError}</div>}
        {notice && <div className="notice" role="status">{notice}</div>}</>}
      commands={<div className="page-shell-bar setup-family-toolbar" role="toolbar" aria-label="Kurulum aileleri işlemleri">
        <div className="page-shell-bar-left">
          <button className="page-shell-action page-shell-action--normal" type="button" disabled={!!commands.new?.disabledReason}
            onClick={event => open({ mode: "new" }, event.currentTarget)}><Plus size={15} aria-hidden="true" /> Yeni</button>
          <button className="page-shell-action page-shell-action--normal" type="button" disabled={!!commands.refresh?.disabledReason}
            onClick={() => void load()}><RefreshCw size={15} aria-hidden="true" /> Yenile</button>
          <button className="page-shell-action page-shell-action--normal" type="button" onClick={focusSearch}><Filter size={15} aria-hidden="true" /> Filtre</button>
          <button className="page-shell-action page-shell-action--normal" type="button" disabled={!!commands.export?.disabledReason}
            onClick={() => void commands.export?.run?.()}><FileSpreadsheet size={15} aria-hidden="true" /> Excel</button>
        </div>
        <div className="setup-family-toolbar-search">
          <NativeListSearch label="Kurulum ailesi ara" placeholder="Kod veya ad" value={query} onChange={applySearch} />
          {query && <FilterResetButton enabled run={() => { applySearch(""); fallbackFocus()?.focus(); }} />}
        </div>
      </div>}>
      <div className="tenant-page-data-grid" aria-busy={loading}>
        <AdvancedDataGrid gridId="manufacturing-setup-families" aria-label="Kurulum aileleri" initialColumnWidths={[135, 305, 140, 90, 103, 110]}
          minimumColumnWidths={[100, 190, 120, 68, 88, 98]} fillColumns workspaceSettings hideSearch hideFilters hidePivot hideExport hideExportCommand
          enableRowSelection={false} selectionResetKey={searchRevision} clientWorkspaceFooter={{ loading }}>
          <thead><tr><th>Kod</th><th>Ad</th><th className="nx-num">Reçete op.</th><th className="nx-num">Kural</th><th>Durum</th><th>İşlem</th></tr></thead>
          <tbody>
            {!loading && !listError && !visible.length && <tr><td colSpan={6} className="advanced-grid-empty">
              {rows.length ? "Filtrelerle eşleşen kayıt yok." : "Henüz kurulum ailesi yok."}
            </td></tr>}
            {visible.map(row => <tr key={row.id}>
              <td className="setup-family-code">{row.code}</td><td>{row.name}</td>
              <td className="nx-num">{row.recipeOperationCount}</td><td className="nx-num">{row.ruleCount}</td><td>{activeBooleanCell(row.isActive)}</td>
              <td><button type="button" className="secondary small-button setup-family-edit" aria-label={`${row.code} düzenle`} disabled={loading}
                onClick={event => open({ mode: "edit", family: row }, event.currentTarget)}><Pencil size={14} aria-hidden="true" /> Düzenle</button></td>
            </tr>)}
          </tbody>
        </AdvancedDataGrid>
      </div>
    </NativeListWorkspace>
    {viewActive && editor && <FamilyDialog editor={editor} draft={draft} dirty={dirty} busy={busy} error={editorError} opener={opener.current}
      fallbackFocus={fallbackFocus} onDraft={setDraft} onClose={close} onSave={save} onToggle={toggle} onDelete={remove} />}
  </main>;
}
