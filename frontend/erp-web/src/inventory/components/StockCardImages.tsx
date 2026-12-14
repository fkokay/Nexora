import { useCallback, useEffect, useRef, useState } from "react";
import { authenticatedFetch } from "../../authApi";
import { api } from "../../erpApi";
import { confirmDialog } from "../../confirmDialog";
import { CloudUpload, ImageIcon, Star, Trash2 } from "lucide-react";
import "./stock-card-images.css";

export type StockImage = { id: string; contentType: string; isMain: boolean };

/** Sekmedeki yükleme/silme, aynı kartın başlığındaki resmi de yeniletir. */
export const STOCK_IMAGES_CHANGED = "nexora:stock-images-changed";

/** Shared authenticated image state for the stock card tab and its record header. */
export function useStockCardImages(token: string, itemId?: string, mainOnly = false) {
  const [images, setImages] = useState<StockImage[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const base = itemId ? `/api/stock/items/${itemId}/images` : "";
  const refresh = useCallback(async () => {
    if (!base) return;
    const list = await api<StockImage[]>(base, token);
    setImages(Array.isArray(list) ? list : []);
  }, [base, token]);

  useEffect(() => {
    if (!base) { setImages((current) => (current.length ? [] : current)); return; }
    const load = () => { setError(""); void refresh().catch(() => setError("Görseller yüklenemedi.")); };
    const changed = (event: Event) => { if ((event as CustomEvent<string>).detail === base) load(); };
    load();
    window.addEventListener(STOCK_IMAGES_CHANGED, changed);
    return () => window.removeEventListener(STOCK_IMAGES_CHANGED, changed);
  }, [base, refresh]);
  useEffect(() => {
    if (images.length === 0) return;
    let active = true;
    const urls: Record<string, string> = {};
    void Promise.all(images.filter((image) => !mainOnly || image.isMain).map(async (image) => {
      try {
        const response = await authenticatedFetch(`${base}/${image.id}/content`, token);
        if (response.ok) urls[image.id] = URL.createObjectURL(await response.blob());
      } catch { /* Missing image content uses its placeholder. */ }
    })).then(() => { if (active) setImageUrls(urls); else Object.values(urls).forEach(URL.revokeObjectURL); });
    return () => { active = false; Object.values(urls).forEach(URL.revokeObjectURL); setImageUrls({}); };
  }, [images, base, token, mainOnly]);
  const notify = useCallback(() => { window.dispatchEvent(new CustomEvent(STOCK_IMAGES_CHANGED, { detail: base })); }, [base]);
  return { images, imageUrls, main: images.find((image) => image.isMain), error, setError, notify, base, refresh };
}

export function StockCardImageTab({ token, itemId, isNew = false, readOnly = false }: { token: string; itemId?: string; isNew?: boolean; readOnly?: boolean }) {
  const { images, imageUrls, error, setError, notify, base, refresh } = useStockCardImages(token, itemId);
  const extras = images.filter((image) => !image.isMain);
  const gallery = [...images.filter((image) => image.isMain), ...extras];
  const editable = Boolean(itemId) && !isNew && !readOnly;
  const canUpload = editable && images.length < 9;
  const pending = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const upload = async (files: FileList | null) => {
    if (!canUpload || pending.current || !files?.length) return;
    if (files.length > 1) { setError("Bir seferde bir resim yükleyin."); return; }
    const file = files[0];
    if (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("JPG, PNG veya WebP biçiminde bir resim seçin.");
      return;
    }
    if (file.size === 0 || file.size > 2 * 1024 * 1024) {
      setError("Resim boş olmamalı ve 2 MB sınırını aşmamalıdır.");
      return;
    }
    pending.current = true;
    setError(""); setBusy(true);
    try {
      const data = new FormData(); data.append("file", file);
      const response = await authenticatedFetch(base, token, { method: "POST", body: data });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || "Görsel yüklenemedi."); }
      // Keep the upload locked until the current slot count is refreshed.
      try { await refresh(); } finally { notify(); }
    } catch (e) { setError(e instanceof Error ? e.message : "Görsel yüklenemedi."); }
    finally { pending.current = false; setBusy(false); }
  };
  const action = async (image: StockImage, kind: "main" | "delete") => {
    if (!editable || pending.current) return;
    pending.current = true;
    if (kind === "delete" && !(await confirmDialog({ title: "Bu resim silinsin mi?", message: image.isMain && images.length > 1 ? "Sıradaki en eski resim ana resim olur. Silme geri alınamaz." : "Silme geri alınamaz.", tone: "danger", confirmLabel: "Sil" }))) {
      pending.current = false;
      return;
    }
    setError(""); setBusy(true);
    try {
      const response = await authenticatedFetch(`${base}/${image.id}${kind === "main" ? "/main" : ""}`, token, { method: kind === "main" ? "PUT" : "DELETE" });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || "İşlem tamamlanamadı."); }
      notify();
    } catch (e) { setError(e instanceof Error ? e.message : "İşlem tamamlanamadı."); }
    finally { pending.current = false; setBusy(false); }
  };

  return <section className="stock-image-tab" aria-label="Resimler" aria-busy={busy}>
    <p className="stock-image-help">{readOnly ? "1 ana ve 8 ek resim. Resimler Düzenle ekranından eklenir." : "1 ana ve 8 ek resim. Resimler kaydet düğmesini beklemeden hemen yüklenir."}</p>
    {isNew || !itemId ? <p className="stock-image-new-note" role="status">Resimler kart kaydedildikten sonra eklenebilir.</p> : <>
      {canUpload && <div className="stock-image-upload-section">
        <h3>Yeni bir resim ekle</h3>
        <label className={`stock-image-upload${dragging ? " is-dragging" : ""}`}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = busy ? "none" : "copy";
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void upload(event.dataTransfer.files);
          }}>
          <CloudUpload size={21} aria-hidden="true" />
          <span>{busy ? "İşlem sürüyor…" : "Dosya yükle"}</span>
          <input aria-label="Resim ekle" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
            onChange={(event) => { void upload(event.target.files); event.target.value = ""; }} />
        </label>
        <small className="stock-image-format">JPG, PNG veya WebP · en fazla 2 MB</small>
      </div>}
      {error && <p className="stock-image-error" role="alert">{error}</p>}
      <div className="stock-image-gallery-heading"><h3>Resim galerisi</h3><span>{extras.length}/8 ek resim</span></div>
      {gallery.length ? <div className="stock-image-grid">
        {gallery.map((image) => <article className="stock-image-thumb" key={image.id}>
          <div className="stock-image-preview">
            {image.isMain && <span className="stock-image-main-badge">Ana resim</span>}
            {imageUrls[image.id] ? <img src={imageUrls[image.id]} alt={image.isMain ? "Stok kartı ana resmi" : "Ek stok resmi"} />
              : <span className="stock-image-thumb-empty">Resim</span>}
          </div>
          {editable && <div className="stock-image-actions">
            {!image.isMain && <button type="button" title="Ana resim yap" disabled={busy} onClick={() => void action(image, "main")}>
              <Star size={14} aria-hidden="true" /> Ana resim yap</button>}
            <button type="button" aria-label={image.isMain ? "Ana resmi sil" : "Sil"} title={image.isMain ? "Ana resmi sil" : "Sil"} disabled={busy}
              onClick={() => void action(image, "delete")}><Trash2 size={14} aria-hidden="true" /> Sil</button>
          </div>}
        </article>)}
      </div> : <div className="stock-image-empty"><ImageIcon size={18} aria-hidden="true" /> Henüz resim yok.</div>}
    </>}
  </section>;
}
