import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RotateCcw, Search } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import "./custom-menus.css";
import type { Entry, MenuItem, MenuLayout, Selection, Target } from "./custom-menus/types";
import {
  CUSTOM_PAGE_PREFIX,
  MAX_CUSTOM_ENTRIES,
  entryCodeFor,
  moveBefore,
  moveStep,
  renameItem,
  resetAll,
  resetItem,
  setHidden,
  toPayload,
} from "./custom-menus/menuTreeModel";
import { MenuInspector } from "./custom-menus/components/MenuInspector";
import { MenuPreview } from "./custom-menus/components/MenuPreview";
import { MenuTree } from "./custom-menus/components/MenuTree";

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export default function CustomMenusPage({ token, role }: { token: string; role: string }) {
  const [layout, setLayout] = useState<MenuLayout | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [previewGroup, setPreviewGroup] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState(false);
  const [addTarget, setAddTarget] = useState("");
  const admin = role === "TenantAdmin";

  const request = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const response = await authenticatedFetch(url, token, {
        ...init,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init?.headers },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string; title?: string; errors?: Record<string, string[]> } | null;
        throw new HttpError(
          body?.error || Object.values(body?.errors ?? {}).flat().join(" ") || body?.title || `İstek başarısız (${response.status})`,
          response.status,
        );
      }
      return response.status === 204 ? (undefined as T) : (response.json() as Promise<T>);
    },
    [token],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setForbidden(false);
    try {
      const [nextLayout, nextEntries, nextTargets] = await Promise.all([
        request<MenuLayout>("/api/custom-menus/standard/"),
        request<Entry[]>("/api/custom-menus/"),
        request<Target[]>("/api/custom-menus/targets"),
      ]);
      setLayout(nextLayout);
      setEntries(nextEntries);
      setTargets(nextTargets);
    } catch (e) {
      if (e instanceof HttpError && e.status === 403) setForbidden(true);
      else setLoadError("Menü bilgileri alınamadı. Bağlantınızı denetleyip yeniden deneyin.");
    } finally {
      setLoading(false);
    }
  }, [request]);
  useEffect(() => { void load(); }, [load]);

  const items = layout?.items ?? [];
  const selectedItem = selection?.kind === "standard" ? items.find((item) => item.page === selection.page) ?? null : null;
  const selectedEntry = selection?.kind === "custom" ? entries.find((entry) => entry.id === selection.id) ?? null : null;
  const shortcutPages = useMemo(() => new Set(entries.map((entry) => entry.targetPage)), [entries]);
  const pageTargets = targets.filter((target) => target.page.startsWith(CUSTOM_PAGE_PREFIX) && !shortcutPages.has(target.page));
  const activeGroup = selectedItem?.group ?? previewGroup;

  async function run(action: () => Promise<void>, success?: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      if (success) setNotice(success);
    } catch (e) {
      setError((e as Error).message);
      await load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  /** Standart menü düzeni anında kaydedilir: ekranda hemen görünür, hata olursa sunucudaki hâl geri yüklenir. */
  function commit(next: MenuItem[], success?: string) {
    if (!layout || next === layout.items) return;
    const before = layout;
    setLayout({ ...layout, items: next });
    void run(async () => {
      try {
        const saved = await request<{ revision: number }>("/api/custom-menus/standard/", { method: "PUT", body: JSON.stringify(toPayload(before.revision, next)) });
        setLayout((current) => (current ? { ...current, revision: saved.revision } : current));
      } catch (e) {
        setLayout(before);
        throw e;
      }
    }, success);
  }

  const refreshEntries = async () => setEntries(await request<Entry[]>("/api/custom-menus/"));

  function toggleShortcut(item: MenuItem) {
    const linked = entries.find((entry) => entry.targetPage === item.page);
    void run(async () => {
      if (linked) await request<void>(`/api/custom-menus/${linked.id}`, { method: "DELETE" });
      else await request<Entry>("/api/custom-menus/", { method: "POST", body: JSON.stringify({ code: entryCodeFor(item.page), label: item.label ?? item.defaultLabel, targetPage: item.page }) });
      await refreshEntries();
    }, linked ? "Kısayol kaldırıldı." : "Kısayol eklendi.");
  }

  function addCustomPage() {
    const target = pageTargets.find((candidate) => candidate.page === addTarget) ?? pageTargets[0];
    if (!target) return;
    void run(async () => {
      const created = await request<Entry>("/api/custom-menus/", { method: "POST", body: JSON.stringify({ code: entryCodeFor(target.page.slice(CUSTOM_PAGE_PREFIX.length)), label: target.label, targetPage: target.page }) });
      await refreshEntries();
      setSelection({ kind: "custom", id: created.id });
      setAdding(false);
      setAddTarget("");
    }, "Özel sayfa menüye eklendi.");
  }

  function updateEntry(entry: Entry, patch: { label?: string; targetPage?: string }) {
    void run(async () => {
      await request<Entry>(`/api/custom-menus/${entry.id}`, { method: "PUT", body: JSON.stringify({ code: entry.code, label: patch.label ?? entry.label, targetPage: patch.targetPage ?? entry.targetPage }) });
      await refreshEntries();
    });
  }

  function removeEntry(entry: Entry) {
    if (!window.confirm(`“${entry.label}” menüden kaldırılsın mı? Sayfanın kendisi silinmez.`)) return;
    void run(async () => {
      await request<void>(`/api/custom-menus/${entry.id}`, { method: "DELETE" });
      await refreshEntries();
      setSelection(null);
    }, "Kısayol kaldırıldı.");
  }

  function moveEntry(id: string, direction: -1 | 1) {
    const index = entries.findIndex((entry) => entry.id === id);
    const other = index + direction;
    if (index < 0 || other < 0 || other >= entries.length) return;
    const next = [...entries];
    [next[index], next[other]] = [next[other], next[index]];
    setEntries(next);
    void run(async () => {
      await request<string[]>("/api/custom-menus/order", { method: "PUT", body: JSON.stringify({ entryIds: next.map((entry) => entry.id) }) });
    });
  }

  function resetStandard() {
    if (!window.confirm("Bütün standart menü adları, görünürlük ve sıralama varsayılana döndürülsün mü? Özel kısayollar korunur.")) return;
    commit(resetAll(items), "Standart menü düzeni geri yüklendi.");
  }

  const pageHead = (
    <header className="menus-head">
      <div>
        <h1>Menüler</h1>
        <p>ERP’de görünen modül ve sayfaları, kullanıcıların göreceği görünüm üzerinden düzenleyin. Değişiklikler anında kaydedilir.</p>
      </div>
      {admin && layout && !forbidden && (
        <div className="menus-actions">
          <button type="button" className="secondary" disabled={busy} aria-expanded={adding} onClick={() => setAdding((value) => !value)}>
            <Plus size={15} /> Özel sayfa ekle
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={resetStandard}>
            <RotateCcw size={15} /> Standarda sıfırla
          </button>
        </div>
      )}
    </header>
  );

  if (forbidden) {
    return (
      <div className="custom-menus-page">
        {pageHead}
        <div className="menus-state" role="alert">
          <h2>Menü düzenleme izniniz yok</h2>
          <p>Menüyü görüntülemek ve değiştirmek için firma yöneticinizden “ERP menüsü · Görüntüle” izni isteyin.</p>
        </div>
      </div>
    );
  }
  if (loading && !layout) {
    return <div className="custom-menus-page">{pageHead}<p className="menus-note" role="status">Menüler yükleniyor…</p></div>;
  }
  if (loadError || !layout) {
    return (
      <div className="custom-menus-page">
        {pageHead}
        <div className="menus-state" role="alert">
          <h2>Menüler yüklenemedi</h2>
          <p>{loadError || "Menü bilgileri alınamadı."}</p>
          <button type="button" className="primary" onClick={() => void load()}>Yeniden dene</button>
        </div>
      </div>
    );
  }

  return (
    <div className="custom-menus-page">
      {pageHead}
      {!admin && <p className="menus-banner" role="status">Menüleri yalnız firma yöneticileri değiştirebilir; burada ERP menüsünü salt okunur görürsünüz.</p>}
      {error && <div className="menus-alert error" role="alert">{error}</div>}
      {notice && <div className="menus-alert success" role="status">{notice}</div>}
      {adding && admin && (
        <div className="menus-add" role="group" aria-label="Özel sayfa ekle">
          {pageTargets.length === 0 ? (
            <p>Menüye eklenebilecek yayımlanmış özel sayfa yok. Önce Sayfalar bölümünde bir sayfa yayımlayın.</p>
          ) : (
            <>
              <label htmlFor="menu-add-target">Yayımlanmış sayfa</label>
              <select id="menu-add-target" value={addTarget || pageTargets[0].page} onChange={(event) => setAddTarget(event.target.value)}>
                {pageTargets.map((target) => <option key={target.page} value={target.page}>{target.label}</option>)}
              </select>
              <button type="button" className="primary" disabled={busy || entries.length >= MAX_CUSTOM_ENTRIES} onClick={addCustomPage}>Menüye ekle</button>
              {entries.length >= MAX_CUSTOM_ENTRIES && <small>En fazla {MAX_CUSTOM_ENTRIES} özel kısayol eklenebilir.</small>}
            </>
          )}
        </div>
      )}
      {items.length === 0 ? (
        <div className="menus-state">
          <h2>Menüde gösterilecek sayfa yok</h2>
          <p>Standart menü öğeleri henüz yüklenmedi. Yeniden deneyin ya da bir özel sayfa ekleyin.</p>
          <button type="button" className="primary" onClick={() => void load()}>Standart menüleri getir</button>
        </div>
      ) : (
        <div className="menus-workspace">
          <MenuPreview items={items} entries={entries} activeGroup={activeGroup} activePage={selectedItem?.page ?? ""} onPickGroup={setPreviewGroup} />
          <section className="menus-panel menus-tree-panel" aria-label="Menü yapısı">
            <header className="menus-panel-head">
              <div>
                <h2>Menü yapısı</h2>
                <p>{admin ? "Sayfaları sürükleyin veya ok düğmeleriyle sıralayın; adı değiştirmek için çift tıklayın." : "Modül ve sayfalar."}</p>
              </div>
            </header>
            <label className="menus-search">
              <Search size={15} aria-hidden="true" />
              <input type="search" value={query} placeholder="Menüde ara" aria-label="Menüde ara" onChange={(event) => setQuery(event.target.value)} />
            </label>
            <MenuTree
              items={items}
              entries={entries}
              query={query}
              selection={selection}
              admin={admin}
              busy={busy}
              shortcutPages={shortcutPages}
              onSelect={setSelection}
              onToggleHidden={(page) => commit(setHidden(items, page, !items.find((item) => item.page === page)?.hidden))}
              onRename={(page, value) => commit(renameItem(items, page, value))}
              onResetItem={(page) => commit(resetItem(items, page))}
              onMoveBefore={(page, target) => commit(moveBefore(items, page, target))}
              onMoveStep={(page, direction) => commit(moveStep(items, page, direction))}
              onMoveEntry={moveEntry}
            />
          </section>
          <MenuInspector
            selection={selection}
            item={selectedItem}
            entry={selectedEntry}
            entries={entries}
            targets={targets}
            admin={admin}
            busy={busy}
            onRename={(page, value) => commit(renameItem(items, page, value))}
            onResetItem={(page) => commit(resetItem(items, page))}
            onToggleShortcut={toggleShortcut}
            onUpdateEntry={updateEntry}
            onRemoveEntry={removeEntry}
          />
        </div>
      )}
    </div>
  );
}
