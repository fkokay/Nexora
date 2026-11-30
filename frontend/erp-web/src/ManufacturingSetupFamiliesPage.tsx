import { useCallback, useEffect, useMemo, useState } from "react";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import type { PageCommands } from "./commands/types";
import { api } from "./erpApi";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { DefinitionLayout } from "./list-page/DefinitionLayout";
import { ListToolbar } from "./list-page/ListToolbar";
import { StatusTag } from "./list-page/StatusTag";
import { confirmDialog } from "./confirmDialog";
import "./list-page/list-page-v2.css";
import "./manufacturing-setup-families.css";

type Family = { id: string; code: string; name: string; isActive: boolean; rowVersion: string; recipeOperationCount: number; ruleCount: number; openOrderSnapshotCount: number };
type Draft = { code: string; name: string };
const empty: Draft = { code: "", name: "" };

export default function ManufacturingSetupFamiliesPage({ token }: { token: string }) {
  const [rows, setRows] = useState<Family[]>([]), [query, setQuery] = useState(""), [selected, setSelected] = useState<Family | null>(null),
    [draft, setDraft] = useState<Draft>(empty), [creating, setCreating] = useState(false), [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const load = useCallback(async () => { setLoading(true); try { setRows(await api<Family[]>("/api/manufacturing/setup-families", token)); setError(""); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } }, [token]);
  useEffect(() => { void load(); }, [load]);
  const dirty = creating ? draft.code.trim() !== "" || draft.name.trim() !== "" : !!selected && draft.name.trim() !== selected.name;
  const visible = useMemo(() => rows.filter(x => `${x.code} ${x.name}`.toLocaleLowerCase("tr-TR").includes(query.toLocaleLowerCase("tr-TR"))), [rows, query]);
  const discard = async () => !dirty || window.confirm("Kaydedilmemiş değişiklikler var. Vazgeçilsin mi?");
  const open = async (row: Family) => { if (!(await discard())) return; setSelected(row); setCreating(false); setDraft({ code: row.code, name: row.name }); setError(""); };
  const startNew = async () => { if (!(await discard())) return; setSelected(null); setCreating(true); setDraft(empty); setError(""); document.getElementById("setup-family-code")?.focus(); };
  async function save() {
    setBusy(true); setError("");
    try {
      const family = await api<Family>(creating ? "/api/manufacturing/setup-families" : `/api/manufacturing/setup-families/${selected!.id}`, token,
        { method: creating ? "POST" : "PUT", body: JSON.stringify(creating ? draft : { name: draft.name, rowVersion: selected!.rowVersion }) });
      const savedFamily = { ...family, recipeOperationCount: family.recipeOperationCount ?? selected?.recipeOperationCount ?? 0, ruleCount: family.ruleCount ?? selected?.ruleCount ?? 0, openOrderSnapshotCount: family.openOrderSnapshotCount ?? selected?.openOrderSnapshotCount ?? 0 };
      setRows(prev => creating ? [...prev, savedFamily].sort((a,b) => a.code.localeCompare(b.code)) : prev.map(x => x.id === savedFamily.id ? savedFamily : x));
      setSelected(savedFamily); setCreating(false); setDraft({ code: family.code, name: family.name }); setNotice("Kurulum ailesi kaydedildi.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function setActive(active: boolean) { if (!selected) return; setBusy(true); try { const response = await api<Family>(`/api/manufacturing/setup-families/${selected.id}/${active ? "activate" : "deactivate"}`, token, { method: "POST" }); const family = { ...response, recipeOperationCount: selected.recipeOperationCount, ruleCount: selected.ruleCount, openOrderSnapshotCount: selected.openOrderSnapshotCount }; setRows(r => r.map(x => x.id === family.id ? family : x)); setSelected(family); setDraft({ code: family.code, name: family.name }); } catch(e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function remove() { if (!selected || selected.recipeOperationCount || selected.ruleCount || selected.openOrderSnapshotCount || !(await confirmDialog({ title: "Kurulum ailesini sil", message: `${selected.code} silinsin mi?`, tone: "danger", confirmLabel: "Sil" }))) return; setBusy(true); try { await api(`/api/manufacturing/setup-families/${selected.id}`, token, { method: "DELETE" }); setRows(r => r.filter(x => x.id !== selected.id)); setSelected(null); setCreating(false); } catch(e) { setError((e as Error).message); } finally { setBusy(false); } }
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === "F2") { e.preventDefault(); void startNew(); } if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && (creating || selected)) { e.preventDefault(); void save(); } if (e.key === "Escape" && (creating || selected)) { e.preventDefault(); void discard().then(ok => { if (ok) { setCreating(false); setSelected(null); } }); } }; window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key); });
  const commands: PageCommands = { new: { run: () => void startNew(), primary: !creating && !selected }, save: { run: () => void save(), disabledReason: busy || !dirty ? (busy ? "Kaydediliyor" : "Kaydedilecek değişiklik yok") : undefined, primary: creating || !!selected }, delete: { run: () => void remove(), disabledReason: !selected || creating ? "Kayıt seçin" : selected.recipeOperationCount || selected.ruleCount || selected.openOrderSnapshotCount ? "Kullanılıyor; pasife alın" : undefined }, refresh: { run: () => void load() }, export: { run: async () => { const XLSX = await import("xlsx"); const sheet = XLSX.utils.json_to_sheet(visible.map(x => ({ Kod: x.code, Ad: x.name, "Kullanıldığı reçete operasyonu": x.recipeOperationCount, "Kural sayısı": x.ruleCount, Durum: x.isActive ? "Aktif" : "Pasif" }))); const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, "Kurulum aileleri"); XLSX.writeFileXLSX(book, "kurulum-aileleri.xlsx"); } }, more: selected ? [{ id: "family-active", label: selected.isActive ? "Pasife al" : "Etkinleştir", run: () => void setActive(!selected.isActive), disabledReason: busy ? "İşlem sürüyor" : undefined }] : [] };
  return <main className="manufacturing-setup-families-page list-v2"><PageCommandsSlot commands={commands}/><ListPageHeader title="Kurulum aileleri" description="Reçete rotalarında ve iş merkezi geçiş kurallarında kullanılan aile kodlarını tanımlayın." count={rows.length} countLabel="aile"/>{error && <div className="alert inline-alert" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
    <DefinitionLayout className="setup-family-definition" paneOpen={creating || !!selected} paneLabel="Kurulum ailesi kaydı" list={<><ListToolbar search={query} onSearchChange={setQuery} searchLabel="Kurulum ailesi ara" searchPlaceholder="Kod veya ad" onRefresh={() => void load()}/><section className="panel list-v2-list"><div className="setup-family-grid"><div className="setup-family-head"><span>Kod</span><span>Ad</span><span>Reçete op.</span><span>Kural</span><span>Durum</span></div>{loading ? <p role="status">Yükleniyor…</p> : visible.length ? visible.map(row => <button className={`setup-family-row${selected?.id===row.id?" is-selected":""}`} key={row.id} onClick={() => void open(row)}><span>{row.code}</span><span>{row.name}</span><span>{row.recipeOperationCount}</span><span>{row.ruleCount}</span><StatusTag tone={row.isActive?"ok":"off"}>{row.isActive?"Aktif":"Pasif"}</StatusTag></button>) : <div className="setup-family-empty"><b>{rows.length ? "Eşleşen aile bulunamadı" : "Henüz kurulum ailesi tanımı yok"}</b>{!rows.length && <button className="primary small-button" onClick={() => void startNew()}>Kurulum ailesi ekle</button>}</div>}</div></section></>} pane={(creating || selected) ? <section className="panel setup-family-form"><h2>{creating ? "Yeni kurulum ailesi" : selected?.name}</h2><label>Kod<input id="setup-family-code" value={draft.code} disabled={!creating || busy} maxLength={48} onChange={e => setDraft(d => ({...d, code:e.target.value.toUpperCase()}))}/></label><label>Ad<input value={draft.name} maxLength={160} disabled={busy} onChange={e => setDraft(d => ({...d,name:e.target.value}))}/></label>{selected && <p><StatusTag tone={selected.isActive?"ok":"off"}>{selected.isActive?"Aktif":"Pasif"}</StatusTag></p>}<button className="primary" disabled={busy || !dirty} onClick={() => void save()}>Kaydet</button></section> : <div className="nx-def-empty">Bir kurulum ailesi seçin veya F2 ile yeni kayıt açın.</div>}/>
  </main>;
}
