import { useCallback, useEffect, useMemo, useState } from "react";
import { History, Plus, RefreshCw, GripVertical, X } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import "./custom-fields.css";

type Entity = { entity: string; label: string; activeCount: number; inactiveCount: number };
type Field = { id: string; code: string; label: string; dataType: string; maxLength: number; version: number; isRequired: boolean; isActive: boolean; sortOrder: number; defaultValue: string | null; helpText: string | null; options: string[] | null };
type PageUse = { name: string; code: string; isDraft: boolean };
type Props = { token: string; role: string; entity?: string };
const base = "/api/custom-field-admin";
const types: Record<string, string> = { Text: "Metin", Decimal: "Sayı", Date: "Tarih", Boolean: "Evet / Hayır", Choice: "Seçim" };
const slug = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
const blank = () => ({ label: "", code: "", dataType: "Text", maxLength: 120, isRequired: false, defaultValue: "", helpText: "", options: [""] });

export function CustomFieldsPage({ token, role, entity: initialEntity }: Props) {
  const [entities, setEntities] = useState<Entity[]>([]);
  const [selected, setSelected] = useState(initialEntity || "");
  const [fields, setFields] = useState<Field[]>([]);
  const [uses, setUses] = useState<PageUse[]>([]);
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [editing, setEditing] = useState<Field | null>(null);
  const [form, setForm] = useState(blank());
  const [history, setHistory] = useState<Field[] | null>(null);
  const [dragId, setDragId] = useState("");
  const canEdit = role === "TenantAdmin" || role === "TenantDeveloper";
  const isAdmin = role === "TenantAdmin";

  const request = useCallback(async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const response = await authenticatedFetch(`${base}${path}`, token, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
    if (!response.ok) { const e = new Error(`İstek başarısız (${response.status})`) as Error & { status: number }; e.status = response.status; throw e; }
    return response.status === 204 ? undefined as T : await response.json() as T;
  }, [token]);

  const loadEntities = useCallback(async () => {
    try { setEntities(await request<Entity[]>("/entities")); setDenied(false); setError(""); }
    catch (e) { const status = (e as Error & { status?: number }).status; setDenied(status === 403); setError(status === 403 ? "Bu özel alanları görüntüleme izniniz yok." : "Kayıt türleri alınamadı. Bağlantınızı kontrol edip yeniden deneyin."); }
  }, [request]);
  const load = useCallback(async (key: string) => {
    if (!key) return;
    setBusy(true); setError(""); setDenied(false);
    try {
      const [rows, pages] = await Promise.all([request<Field[]>(`/${key}/definitions?includeInactive=${includeInactive}`), request<PageUse[]>(`/${key}/usage`)]);
      setFields(rows.sort((a, b) => a.sortOrder - b.sortOrder)); setUses(pages);
    } catch (e) { const status = (e as Error & { status?: number }).status; setDenied(status === 403); setError(status === 403 ? "Bu kayıt türünün özel alanlarını görüntüleme izniniz yok." : "Özel alanlar yüklenemedi. Yeniden deneyin."); }
    finally { setBusy(false); }
  }, [request, includeInactive]);
  useEffect(() => { void loadEntities(); }, [loadEntities]);
  useEffect(() => { if (!selected && entities.length) setSelected(initialEntity && entities.some((e) => e.entity === initialEntity) ? initialEntity : entities[0].entity); }, [entities, initialEntity, selected]);
  useEffect(() => { void load(selected); }, [load, selected]);

  const activeEntity = entities.find((item) => item.entity === selected);
  const visibleEntities = useMemo(() => entities.filter((item, at) => entities.findIndex((other) => other.entity === item.entity || other.label === item.label) === at).filter((item) => item.label.toLocaleLowerCase("tr").includes(search.toLocaleLowerCase("tr"))), [entities, search]);
  const openNew = () => { setEditing(null); setForm(blank()); setDrawer(true); };
  const openEdit = (field: Field) => { setEditing(field); setForm({ label: field.label, code: field.code, dataType: field.dataType, maxLength: field.maxLength || 120, isRequired: field.isRequired, defaultValue: field.defaultValue || "", helpText: field.helpText || "", options: field.options?.length ? field.options : [""] }); setDrawer(true); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = { label: form.label, ...(editing ? {} : { code: form.code || slug(form.label) }), dataType: form.dataType, maxLength: form.dataType === "Text" ? Number(form.maxLength) : 0, isRequired: form.isRequired, defaultValue: form.defaultValue || null, helpText: form.helpText || null, options: form.dataType === "Choice" ? form.options.filter(Boolean) : null, ...(editing ? { expectedVersion: editing.version } : {}) };
    try { await request(`/${selected}/definitions${editing ? `/${editing.id}` : ""}`, { method: editing ? "PUT" : "POST", body: JSON.stringify(body) }); setDrawer(false); setEditing(null); await Promise.all([load(selected), loadEntities()]); }
    catch (e) { if ((e as Error & { status?: number }).status === 409) setError("Bu tanım başka bir işlemle güncellendi. Son durumu yenileyip tekrar deneyin."); else setError((e as Error).message); }
  };
  const toggleActive = async (field: Field) => { try { await request(`/${selected}/definitions/${field.id}/${field.isActive ? "deactivate" : "activate"}`, { method: "POST" }); await Promise.all([load(selected), loadEntities()]); } catch (e) { setError((e as Error).message); } };
  const reorder = async (targetId: string, sourceId = dragId) => {
    if (!sourceId || sourceId === targetId) return;
    const reordered = [...fields]; const from = reordered.findIndex((f) => f.id === sourceId); const to = reordered.findIndex((f) => f.id === targetId); if (from < 0 || to < 0) return; const [item] = reordered.splice(from, 1); reordered.splice(to, 0, item); setFields(reordered); setDragId("");
    try { await request(`/${selected}/order`, { method: "PUT", body: JSON.stringify({ ids: reordered.map((f) => f.id), expectedVersions: Object.fromEntries(reordered.map((f) => [f.id, f.version])) }) }); await load(selected); }
    catch (e) { setError((e as Error & { status?: number }).status === 409 ? "Sıralama başka bir işlemle değişti. Liste yenilendi." : (e as Error).message); await load(selected); }
  };
  const showHistory = async (field: Field) => { try { setEditing(field); setHistory(await request<Field[]>(`/${selected}/definitions/${field.id}/history`)); } catch (e) { setError((e as Error).message); } };
  const restore = async (field: Field, version: number) => { try { await request(`/${selected}/definitions/${field.id}/restore`, { method: "POST", body: JSON.stringify({ version }) }); setHistory(null); await load(selected); } catch (e) { setError((e as Error).message); } };

  return <main className="cf-page"><header className="cf-head"><div><h1>Özel alanlar</h1><p>ERP kayıt türlerine eklenen alanları tek yerden yönetin.</p></div><button className="cf-button" onClick={() => void load(selected)}><RefreshCw size={15}/> Yenile</button></header>
    {error && <div className={denied ? "cf-alert cf-denied" : "cf-alert"} role="alert">{error}{!denied && <button onClick={() => void (selected ? load(selected) : loadEntities())}>Yeniden dene</button>}</div>}
    {entities.length > 0 && <div className="cf-layout"><aside className="cf-card cf-entities"><h2>Kayıt türleri <span>{entities.length} tür</span></h2><input aria-label="Kayıt türü ara" placeholder="Kayıt türü ara" value={search} onChange={(e) => setSearch(e.target.value)}/>{visibleEntities.map((item) => <button key={item.entity} className={selected === item.entity ? "cf-entity selected" : "cf-entity"} onClick={() => setSelected(item.entity)}><b>{item.label}</b><small>{item.activeCount} etkin · {item.inactiveCount} pasif</small></button>)}</aside>
    <section className="cf-card cf-tablecard"><div className="cf-toolbar"><div><h2>{activeEntity?.label || "Alanlar"}</h2><small>{fields.filter((field) => field.isActive).length} etkin · {fields.filter((field) => !field.isActive).length} pasif</small></div><label className="cf-check"><input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)}/> Pasifleri göster</label><button className="cf-primary" disabled={!canEdit} onClick={openNew}><Plus size={15}/> Alan ekle</button></div>
    {busy ? <p className="cf-state" role="status">Alanlar yükleniyor…</p> : denied ? <p className="cf-state">Bu kayıt türüne erişim izniniz yok.</p> : fields.length === 0 ? <div className="cf-state"><h3>Henüz özel alan yok</h3><p>Bu kayıt türüne ilk alanı ekleyin.</p>{canEdit && <button className="cf-primary" onClick={openNew}>İlk alanı ekle</button>}</div> : <div className="cf-scroll"><table><thead><tr><th></th><th>Etiket / Kod</th><th>Tür</th><th>Zorunlu</th><th>Durum</th><th>Kullanan sayfa</th><th></th></tr></thead><tbody>{fields.map((field, index) => <tr key={field.id} draggable={isAdmin} onDragStart={() => setDragId(field.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => void reorder(field.id)}><td><GripVertical size={15}/></td><td><button className="cf-rowlink" onClick={() => openEdit(field)}>{field.label}</button><code>{field.code}</code></td><td>{types[field.dataType] || field.dataType}</td><td>{field.isRequired ? "Evet" : "Hayır"}</td><td><span className={field.isActive ? "cf-status on" : "cf-status"}>{field.isActive ? "Etkin" : "Pasif"}</span></td><td><button className="cf-usage" onClick={() => setEditing(field)}>{uses.length} sayfa</button></td><td className="cf-actions"><button title="Geçmiş" onClick={() => void showHistory(field)}><History size={15}/></button><button aria-label={`Yukarı taşı ${field.label}`} disabled={!isAdmin || index === 0} onClick={() => void reorder(fields[index - 1].id, field.id)}>↑</button><button aria-label={`Aşağı taşı ${field.label}`} disabled={!isAdmin || index === fields.length - 1} onClick={() => void reorder(fields[index + 1].id, field.id)}>↓</button><button disabled={!isAdmin} onClick={() => void toggleActive(field)}>{field.isActive ? "Pasifleştir" : "Etkinleştir"}</button></td></tr>)}</tbody></table><p className="cf-foot">Sıralamayı sürükleyip bırakın veya oklarla taşıyın. Sürüm çakışmasında liste yenilenir. Seçim seçenekleri değiştiğinde eski değerler korunur ve kayıtta uyarı gösterilir.</p></div>}</section></div>}
    {drawer && <div className="cf-shade" onMouseDown={(e) => { if (e.target === e.currentTarget) { setDrawer(false); setEditing(null); } }}><form className="cf-drawer" onSubmit={(e) => void save(e)}><header><div><h2>{editing ? "Alanı düzenle" : "Alan ekle"}</h2><p>Tanım bilgilerini doldurun.</p></div><button type="button" onClick={() => { setDrawer(false); setEditing(null); }} aria-label="Kapat"><X size={18}/></button></header><div className="cf-form"><label>Etiket<input required maxLength={200} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value, ...(editing ? {} : { code: slug(e.target.value) }) })}/></label><label>Kod<input required maxLength={40} value={form.code} readOnly={!!editing} onChange={(e) => setForm({ ...form, code: e.target.value })}/><small>{editing ? "Yayımdan sonra alan kodu değiştirilemez." : "Kod etiketten otomatik oluşturulur; oluşturulduktan sonra değiştirilemez."}</small></label><label>Tür<select value={form.dataType} onChange={(e) => setForm({ ...form, dataType: e.target.value })}>{Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{form.dataType === "Text" && <label>Uzunluk<input type="number" min="1" max="500" value={form.maxLength} onChange={(e) => setForm({ ...form, maxLength: Number(e.target.value) })}/></label>}{form.dataType === "Choice" && <fieldset><legend>Seçenekler</legend>{form.options.map((option, index) => <input key={index} placeholder={`Seçenek ${index + 1}`} value={option} onChange={(e) => setForm({ ...form, options: form.options.map((value, i) => i === index ? e.target.value : value) })}/>)}<button type="button" onClick={() => setForm({ ...form, options: [...form.options, ""] })}>+ Seçenek ekle</button></fieldset>}<label className="cf-inline"><input type="checkbox" checked={form.isRequired} disabled={!isAdmin && (!editing || editing.isRequired !== form.isRequired)} onChange={(e) => setForm({ ...form, isRequired: e.target.checked })}/> Zorunlu</label><label>Varsayılan değer<input value={form.defaultValue} onChange={(e) => setForm({ ...form, defaultValue: e.target.value })}/></label><label>Yardım metni<textarea value={form.helpText} onChange={(e) => setForm({ ...form, helpText: e.target.value })}/></label></div><footer><button type="button" onClick={() => { setDrawer(false); setEditing(null); }}>Vazgeç</button><button className="cf-primary" type="submit">Kaydet</button></footer></form></div>}
    {history && <div className="cf-shade"><section className="cf-drawer cf-history"><header><div><h2>{editing?.label} · Geçmiş</h2><p>Önceki sürümü geri yükleyin.</p></div><button onClick={() => setHistory(null)} aria-label="Kapat"><X size={18}/></button></header>{history.map((row) => <article key={row.version}><b>v{row.version}</b><span>{row.label} · {types[row.dataType] || row.dataType} · {row.isActive ? "Etkin" : "Pasif"}</span><button disabled={!canEdit || row.version === editing?.version} onClick={() => void restore(row, row.version)}>Geri yükle</button></article>)}</section></div>}
    {editing && !drawer && !history && <div className="cf-shade"><section className="cf-drawer cf-history"><header><div><h2>{editing.label} · Kullanan sayfalar</h2><p>Özel alan bloğu bulunan sayfalar.</p></div><button onClick={() => setEditing(null)} aria-label="Kapat"><X size={18}/></button></header>{uses.length ? uses.map((page) => <article key={page.code}><span>{page.name}{page.isDraft && <em>Taslak</em>}</span><code>{page.code}</code></article>) : <p className="cf-state">Bu alanı kullanan sayfa bulunamadı.</p>}</section></div>}
  </main>;
}
