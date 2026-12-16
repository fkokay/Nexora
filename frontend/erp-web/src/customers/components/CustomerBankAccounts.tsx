import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Landmark, Plus, X } from "lucide-react";
import { api } from "../../erpApi";
import { confirmDialog } from "../../confirmDialog";
import { isValidIban, normalizeIban } from "../identifierValidation";
import "./customer-bank-accounts.css";

type BankFields = { bankName?: string | null; bankBranchCode?: string | null; iban?: string | null };
export type CustomerBankAccount = BankFields & { id: string; isPrimary: boolean; isActive: boolean };
type BankDraft = { bankName: string; bankBranchCode: string; iban: string; isPrimary: boolean };
type State = { phase: "loading" | "legacy" | "forbidden" | "error" } | { phase: "ready"; rows: CustomerBankAccount[] };
export type CustomerBankAccess = {
  state: State;
  managed: boolean;
  reload: () => void;
  write: (draft: BankDraft, id?: string) => Promise<void>;
  deactivate: (id: string) => Promise<void>;
};

const loading: State = { phase: "loading" };
const statusOf = (error: unknown) => (error as { status?: number } | null)?.status;
const failureText = (error: unknown) => error instanceof Error && error.message ? error.message : "Banka hesabı kaydedilemedi.";
const bankIban = (value?: string | null) => value?.trim().replace(/\s/g, "").match(/.{1,4}/g)?.join(" ") ?? "";
const draftFor = (row?: CustomerBankAccount): BankDraft => ({
  bankName: row?.bankName ?? "", bankBranchCode: row?.bankBranchCode ?? "", iban: bankIban(row?.iban), isPrimary: row?.isPrimary ?? false,
});

export function useCustomerBankAccounts(customerId: string | null, token: string): CustomerBankAccess {
  const path = customerId ? "/api/customers/" + encodeURIComponent(customerId) + "/bank-accounts" : null;
  const confirmed = useRef<{ path: string; token: string } | null>(null);
  const [result, setResult] = useState<{ key: string; token: string; state: State }>();
  const [version, setVersion] = useState(0);
  const key = path + ":" + version;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void api<CustomerBankAccount[]>(path, token, { signal: controller.signal }).then((rows) => {
      if (!Array.isArray(rows)) throw new Error("Unexpected bank accounts response");
      if (!controller.signal.aborted) {
        confirmed.current = { path, token };
        setResult({ key, token, state: { phase: "ready", rows } });
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const status = statusOf(error);
      if (status === 404 && confirmed.current?.path === path && confirmed.current.token === token) confirmed.current = null;
      setResult({ key, token, state: { phase: status === 404 ? "legacy" : status === 401 || status === 403 ? "forbidden" : "error" } });
    });
    return () => controller.abort();
  }, [key, path, token]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const state = path && result?.key === key && result.token === token ? result.state : loading;
  const ensurePath = () => {
    if (!path || state.phase !== "ready") throw new Error("Banka hesapları yüklenmeden bu işlem yapılamaz.");
    return path;
  };
  return {
    state,
    managed: !!path && confirmed.current?.path === path && confirmed.current.token === token,
    reload,
    write: async (draft, id) => {
      const base = ensurePath();
      await api(id ? base + "/" + encodeURIComponent(id) : base, token, {
        method: id ? "PUT" : "POST",
        body: JSON.stringify({ bankName: draft.bankName.trim(), bankBranchCode: draft.bankBranchCode.trim() || null,
          iban: normalizeIban(draft.iban), isPrimary: draft.isPrimary }),
      });
    },
    deactivate: async (id) => {
      const base = ensurePath();
      await api(base + "/" + encodeURIComponent(id) + "/deactivate", token, { method: "POST" });
    },
  };
}

export function CustomerBankRows({ access, canEdit = false, busy = false, onEdit, onDeactivate }: {
  access: CustomerBankAccess; canEdit?: boolean; busy?: boolean; onEdit?: (row: CustomerBankAccount) => void; onDeactivate?: (row: CustomerBankAccount) => void;
}) {
  const { state } = access;
  if (state.phase === "loading") return <p className="cari-bank-note" role="status">Banka hesapları yükleniyor…</p>;
  if (state.phase === "forbidden") return <p className="cari-bank-note">Banka hesaplarını görüntüleme yetkiniz yok.</p>;
  if (state.phase === "error") return <p className="cari-bank-note" role="alert">Banka hesapları alınamadı. <button type="button" className="tenant-page-button" onClick={access.reload}>Tekrar dene</button></p>;
  if (state.phase !== "ready") return null;
  if (!state.rows.length) return <p className="cari-bank-note">Bu cariye ait kayıtlı banka hesabı yok.</p>;

  return <table className="cari-bank-grid" aria-label="Banka hesapları">
    <thead><tr><th scope="col">Banka adı</th><th scope="col">Şube kodu</th><th scope="col">IBAN</th><th scope="col">Durum</th>{canEdit && <th scope="col">İşlemler</th>}</tr></thead>
    <tbody>{state.rows.map((row) => <tr key={row.id}>
      <td data-label="Banka adı"><strong>{row.bankName || "—"}</strong></td>
      <td data-label="Şube kodu">{row.bankBranchCode || "—"}</td>
      <td data-label="IBAN" className="cari-bank-iban">{bankIban(row.iban) || "—"}</td>
      <td data-label="Durum"><span className="cari-bank-status" data-primary={row.isActive && row.isPrimary || undefined}>
        {!row.isActive ? "Pasif" : row.isPrimary ? "Birincil" : "Aktif"}</span></td>
      {canEdit && <td data-label="İşlemler"><div className="cari-bank-actions">{row.isActive && <>
        <button type="button" className="tenant-page-button" disabled={busy} onClick={() => onEdit?.(row)}>Düzenle</button>
        <button type="button" className="tenant-page-button" disabled={busy} onClick={() => onDeactivate?.(row)}>Pasife al</button>
      </>}</div></td>}
    </tr>)}</tbody>
  </table>;
}

function BankAccountDialog({ row, first, close, save }: {
  row?: CustomerBankAccount; first: boolean; close: () => void; save: (draft: BankDraft) => Promise<void>;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(() => draftFor(row));
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const forcePrimary = first || row?.isPrimary === true;
  useEffect(() => {
    const dialog = modal.current;
    if (dialog && !dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    return () => { if (dialog?.open && dialog.close) dialog.close(); };
  }, []);
  const set = (patch: Partial<BankDraft>) => { setError(""); setDraft((prev) => ({ ...prev, ...patch })); };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    if (!draft.bankName.trim()) { setError("Banka adı zorunludur."); return; }
    if (!isValidIban(draft.iban)) { setError("Geçerli bir IBAN girin."); return; }
    submitting.current = true;
    setBusy(true);
    setError("");
    try { await save({ ...draft, isPrimary: forcePrimary || draft.isPrimary }); }
    catch (error) { setError(failureText(error)); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <dialog ref={modal} className="cari-bank-dialog" aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}
    onKeyDown={(event) => { if (event.ctrlKey || event.metaKey) event.stopPropagation(); }}>
    <header><h2 id={titleId}>{row ? "Banka hesabını düzenle" : "Banka hesabı ekle"}</h2>
      <button type="button" className="tenant-page-button" aria-label="Kapat" disabled={busy} onClick={close}><X size={16} /></button></header>
    <form onSubmit={submit}>
      <div className="cari-bank-form-fields">
        <label>Banka adı <input autoFocus required maxLength={120} value={draft.bankName} onChange={(event) => set({ bankName: event.target.value })} /></label>
        <label>Şube kodu <input maxLength={40} value={draft.bankBranchCode} onChange={(event) => set({ bankBranchCode: event.target.value })} /></label>
        <label className="cari-bank-field-wide">IBAN <input required maxLength={42} autoCapitalize="characters" spellCheck={false} value={draft.iban}
          onChange={(event) => set({ iban: bankIban(normalizeIban(event.target.value).slice(0, 34)) })} /></label>
        <label className="cari-bank-field-wide cari-bank-check"><input type="checkbox" checked={forcePrimary || draft.isPrimary}
          disabled={forcePrimary || busy} onChange={(event) => set({ isPrimary: event.target.checked })} /> Birincil hesap</label>
        {error && <p className="cari-bank-field-wide cari-bank-error" role="alert">{error}</p>}
      </div>
      <footer><button type="button" className="tenant-page-button" disabled={busy} onClick={close}>Vazgeç</button>
        <button type="submit" className="tenant-page-button is-primary" disabled={busy}>{busy ? "Kaydediliyor…" : "Banka hesabını kaydet"}</button></footer>
    </form>
  </dialog>;
}

export function CustomerBankEditor({ access, editable, blockedByCard, onAfterWrite }: {
  access: CustomerBankAccess; editable: boolean; blockedByCard: () => boolean; onAfterWrite: () => Promise<void>;
}) {
  const headingId = useId();
  const [editing, setEditing] = useState<{ row?: CustomerBankAccount } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean }>();
  if (access.state.phase === "legacy") return null;
  const ready = access.state.phase === "ready";
  const canEdit = ready && editable;
  const requiresSave = "Banka hesabını değiştirmeden önce cari karttaki değişiklikleri kaydedin veya geri alın.";
  function start(row?: CustomerBankAccount) {
    if (blockedByCard()) { setNotice({ text: requiresSave, error: true }); return; }
    setNotice(undefined);
    setEditing({ row });
  }
  async function refreshAfterWrite(text: string) {
    setNotice({ text, error: false });
    try { await onAfterWrite(); }
    catch { setNotice({ text: text + " Kartın güncel halini görmek için Yenile’yi kullanın.", error: false }); }
    finally { setEditing(null); access.reload(); }
  }
  async function deactivate(row: CustomerBankAccount) {
    if (blockedByCard()) { setNotice({ text: requiresSave, error: true }); return; }
    if (!(await confirmDialog({ title: "Banka hesabı pasife alınsın mı?", message: row.bankName || undefined, confirmLabel: "Pasife al" }))) return;
    if (blockedByCard()) { setNotice({ text: requiresSave, error: true }); return; }
    setBusy(true);
    setNotice(undefined);
    try {
      await access.deactivate(row.id);
      await refreshAfterWrite("Banka hesabı pasife alındı.");
    } catch (error) { setNotice({ text: failureText(error), error: true }); }
    finally { setBusy(false); }
  }
  return <section className="tenant-page-block cari-bank-editor" aria-labelledby={headingId}>
    <header className="cari-bank-heading"><h2 id={headingId}><Landmark size={16} aria-hidden="true" />Banka hesapları</h2>
      {canEdit && <button type="button" className="tenant-page-button" disabled={busy} onClick={() => start()}><Plus size={15} /> Hesap ekle</button>}
    </header>
    <CustomerBankRows access={access} canEdit={canEdit} busy={busy || !!editing} onEdit={start} onDeactivate={(row) => void deactivate(row)} />
    {notice && <p className={"cari-bank-note" + (notice.error ? " cari-bank-error" : "")} role={notice.error ? "alert" : "status"}>{notice.text}</p>}
    {editing && access.state.phase === "ready" && <BankAccountDialog row={editing.row} first={!access.state.rows.some((row) => row.isActive)}
      close={() => setEditing(null)} save={async (draft) => {
        if (blockedByCard()) throw new Error(requiresSave);
        await access.write(draft, editing.row?.id);
        await refreshAfterWrite("Banka hesabı kaydedildi.");
      }} />}
  </section>;
}
