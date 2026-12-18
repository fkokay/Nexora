import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import AdvancedDataGrid from "../AdvancedDataGrid";
import { PageCommandsSlot } from "../commands/PageCommandsSlot";
import { api } from "../erpApi";
import { NativeListSearch, NativeListWorkspace } from "../list-page/NativeListWorkspace";
import { activeBooleanCell } from "../list-page/BooleanCell";
import { RecordFormGroup, RecordFormPage, RequiredMark } from "../record-form/RecordForm";
import {
  FINANCING_INSTITUTIONS_CHANGED, FINANCING_INSTITUTIONS_TITLE, FINANCING_INSTITUTIONS_URL,
  institutionKindLabel, useFinancingInstitutions, type FinancingInstitution,
} from "./financingInstitutions";
import "./financing-institutions.css";

type Draft = Pick<FinancingInstitution, "code" | "name" | "kind" | "isActive">;
const blank: Draft = { code: "", name: "", kind: "Bank", isActive: true };
const validCode = /^[A-Z0-9._-]{1,40}$/;

function InstitutionDialog({ row, busy, error, close, save }: {
  row?: FinancingInstitution; busy: boolean; error: string; close: () => void; save: (draft: Draft) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft>(() => row ?? blank);
  const labelId = useId();
  const title = row ? "Finansman kurumunu düzenle" : "Yeni finansman kurumu";
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    first.current?.focus();
    return () => {
      if (element.open) element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  const code = draft.code.trim().toUpperCase();
  const name = draft.name.trim();
  const disabledReason = !validCode.test(code) ? "Kurum kodu 1–40 karakter olmalı; harf, rakam, nokta, alt çizgi ve kısa çizgi kullanılabilir."
    : !name || name.length > 160 ? "Kurum adını girin."
      : row && code === row.code && name === row.name && draft.kind === row.kind && draft.isActive === row.isActive
        ? "Kaydedilecek değişiklik yok." : undefined;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || disabledReason) return;
    save({ code, name, kind: draft.kind, isActive: draft.isActive });
  }

  return <dialog ref={dialog} className="financing-institutions-dialog" aria-labelledby={labelId}
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <span id={labelId} className="page-shell-sr-title">{title}</span>
    <RecordFormPage title={title} mode={row ? "edit" : "create"} variant="dialog" busy={busy}
      saveLabel="Kaydet" saveDisabledReason={disabledReason} onSubmit={submit} onCancel={() => { if (!busy) close(); }} error={error}>
      <RecordFormGroup title="Kurum bilgileri" bodyClassName="financing-institutions-form">
        <label><span>Kurum kodu<RequiredMark /></span><input ref={first} value={draft.code}
          onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })} maxLength={40} required /></label>
        <label><span>Kurum adı<RequiredMark /></span><input value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={160} required /></label>
        <label>Kurum türü<select aria-label="Kurum türü" value={draft.kind} onChange={(e) => {
          if (e.target.value === "Bank" || e.target.value === "Other") setDraft({ ...draft, kind: e.target.value });
        }}><option value="Bank">Banka</option><option value="Other">Diğer</option></select></label>
        {row && <label>Durum<select aria-label="Durum" value={draft.isActive ? "active" : "inactive"} onChange={(e) =>
          setDraft({ ...draft, isActive: e.target.value === "active" })}>
          <option value="active">Etkin</option><option value="inactive">Pasif</option>
        </select></label>}
      </RecordFormGroup>
      {row && <p className="financing-institutions-note">Pasif kurum yeni kredilerde seçilemez; mevcut kredi kayıtları değişmez.</p>}
    </RecordFormPage>
  </dialog>;
}

export default function FinancingInstitutionsPage({ token, role }: { token: string; role: string }) {
  const admin = role === "TenantAdmin";
  const catalog = useFinancingInstitutions(token);
  const [search, setSearch] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ token: string; row?: FinancingInstitution } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const writeLock = useRef(false);
  const currentToken = useRef(token);
  currentToken.current = token;
  const normalized = search.trim().toLocaleLowerCase("tr-TR");
  const rows = catalog.rows.filter((row) => !normalized || `${row.code} ${row.name} ${institutionKindLabel(row.kind)}`.toLocaleLowerCase("tr-TR").includes(normalized));
  const selected = rows.find((row) => row.id === current);
  const available = !catalog.loading && !catalog.error && !busy;
  const visibleEditor = admin && editor?.token === token ? editor : null;
  const userCanEdit = available && admin;
  const open = (row?: FinancingInstitution) => {
    if (!userCanEdit) return;
    setError(""); setNotice(""); setEditor({ token, row });
  };
  async function save(draft: Draft) {
    if (!visibleEditor || writeLock.current || !admin) return;
    writeLock.current = true;
    setBusy(true); setError("");
    try {
      const row = visibleEditor.row;
      const saved = await api<FinancingInstitution>(
        row ? `${FINANCING_INSTITUTIONS_URL}/${encodeURIComponent(row.id)}` : FINANCING_INSTITUTIONS_URL, token, {
          method: row ? "PUT" : "POST",
          body: JSON.stringify(row ? { ...draft, rowVersion: row.rowVersion }
            : { code: draft.code, name: draft.name, kind: draft.kind }),
        },
      );
      if (currentToken.current !== token) return;
      setEditor(null);
      setCurrent(saved.id);
      setNotice("Finansman kurumu kaydedildi.");
      window.dispatchEvent(new Event(FINANCING_INSTITUTIONS_CHANGED));
    } catch (cause) {
      if (currentToken.current === token)
        setError(cause instanceof Error ? cause.message : "Finansman kurumu kaydedilemedi.");
    } finally {
      writeLock.current = false;
      setBusy(false);
    }
  }
  return <main className="list-v2 financing-institutions-page">
    <PageCommandsSlot commands={{
      refresh: { disabledReason: catalog.loading || busy || visibleEditor ? "İşlem sürüyor…" : undefined, run: catalog.reload },
      ...(admin ? {
        new: { primary: true, disabledReason: !userCanEdit || visibleEditor ? "Şu anda yeni kurum açılamıyor." : undefined, run: () => open() },
        open: { disabledReason: !userCanEdit || visibleEditor ? "Şu anda düzenlenemiyor." : selected ? undefined : "Önce bir kurum seçin.",
          run: () => { if (selected) open(selected); } },
      } : {}),
    }} />
    <NativeListWorkspace title={FINANCING_INSTITUTIONS_TITLE}
      description="Kredi ve limitlerde seçilecek banka ve diğer finansman kurumlarını tanımlayın."
      search={<NativeListSearch label="Kurum ara" placeholder="Kurum kodu veya adı ara" value={search} onChange={(value) => {
        setSearch(value); setCurrent(null);
      }} />}
      notices={<>{catalog.error && <div role="alert" className="alert inline-alert">{catalog.error}</div>}
        {notice && <div role="status" className="notice">{notice}</div>}</>}>
      <section className="customer-table-wrap tenant-page-data-grid-wrap" aria-busy={catalog.loading}>
        <AdvancedDataGrid gridId="finance-credit-institutions" aria-label="Finansman kurumu listesi"
          initialColumnWidths={[120, 320, 125, 110]} workspaceSettings currentRowKey={selected?.id ?? null}
          onCurrentRowChange={setCurrent} enableRowSelection={false} hideSearch hideFilters hideExport hideExportCommand hidePivot
          clientWorkspaceFooter={{ loading: catalog.loading }}>
          <thead><tr><th>Kod</th><th>Kurum adı</th><th>Tür</th><th>Durum</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id} onDoubleClick={() => open(row)} tabIndex={0}>
            <td>{row.code}</td><td>{row.name}</td><td>{institutionKindLabel(row.kind)}</td><td>{activeBooleanCell(row.isActive)}</td>
          </tr>)}</tbody>
        </AdvancedDataGrid>
      </section>
    </NativeListWorkspace>
    {visibleEditor && <InstitutionDialog key={visibleEditor.row?.id ?? "new"} row={visibleEditor.row}
      busy={busy} error={error} close={() => setEditor(null)} save={(draft) => void save(draft)} />}
  </main>;
}
