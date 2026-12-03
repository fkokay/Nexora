import { useCallback, useEffect, useState } from "react";
import { authenticatedFetch } from "../../authApi";
import { api } from "../../erpApi";
import { confirmDialog } from "../../confirmDialog";
import { ImagePlus, Star, Trash2 } from "lucide-react";
import "./stock-card-images.css";

export type StockImage = { id: string; contentType: string; isMain: boolean };

/** Sekmedeki yükleme/silme, aynı kartın başlığındaki resmi de yeniletir. */
const CHANGED = "nexora:stock-images-changed";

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
    window.addEventListener(CHANGED, changed);
    return () => window.removeEventListener(CHANGED, changed);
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
  const notify = useCallback(() => { window.dispatchEvent(new CustomEvent(CHANGED, { detail: base })); }, [base]);
  return { images, imageUrls, main: images.find((image) => image.isMain), error, setError, notify, base };
}

export function StockCardImageTab({ token, itemId, isNew = false, readOnly = false }: { token: string; itemId?: string; isNew?: boolean; readOnly?: boolean }) {
  const { images, imageUrls, main, error, setError, notify, base } = useStockCardImages(token, itemId);
  const [busy, setBusy] = useState(false);
  const upload = async (file?: File) => {
    if (!file || !itemId) return;
    setError(""); setBusy(true);
    try {
      const data = new FormData(); data.append("file", file);
      const response = await authenticatedFetch(base, token, { method: "POST", body: data });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || "Görsel yüklenemedi."); }
      notify();
    } catch (e) { setError(e instanceof Error ? e.message : "Görsel yüklenemedi."); }
    finally { setBusy(false); }
  };
  const action = async (image: StockImage, kind: "main" | "delete") => {
    if (kind === "delete" && !(await confirmDialog({ title: "Bu resim silinsin mi?", message: image.isMain && images.length > 1 ? "Sıradaki en eski resim ana resim olur. Silme geri alınamaz." : "Silme geri alınamaz.", tone: "danger", confirmLabel: "Sil" }))) return;
    setError(""); setBusy(true);
    try {
      const response = await authenticatedFetch(`${base}/${image.id}${kind === "main" ? "/main" : ""}`, token, { method: kind === "main" ? "PUT" : "DELETE" });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || "İşlem tamamlanamadı."); }
      notify();
    } catch (e) { setError(e instanceof Error ? e.message : "İşlem tamamlanamadı."); }
    finally { setBusy(false); }
  };

  return <section className="stock-image-tab" aria-label="Resimler">
    <p className="stock-image-help">{readOnly ? "1 ana ve 8 ek resim. Resimler Düzenle ekranından eklenir." : "1 ana ve 8 ek resim. Resimler kaydet düğmesini beklemeden hemen yüklenir."}</p>
    {isNew || !itemId ? <p className="stock-image-new-note" role="status">Resimler kart kaydedildikten sonra eklenebilir.</p> : <>
      <div className="stock-image-layout">
        <div className="stock-image-main"><h3>Ana resim</h3>{main && imageUrls[main.id]
          ? <img src={imageUrls[main.id]} alt="Stok kartı ana resmi" /> : <div className="stock-image-main-empty">Ana resim yok</div>}
          {!readOnly && main && <button type="button" className="stock-image-main-delete" aria-label="Ana resmi sil" title="Ana resmi sil" disabled={busy} onClick={() => void action(main, "delete")}><Trash2 size={14} /> Sil</button>}</div>
        <div className="stock-image-extras"><h3>Ek resimler <span>{images.filter((image) => !image.isMain).length}/8</span></h3><div className="stock-image-grid">
          {images.filter((image) => !image.isMain).map((image) => <article className="stock-image-thumb" key={image.id}>
            {imageUrls[image.id] ? <img src={imageUrls[image.id]} alt="Ek stok resmi" /> : <span className="stock-image-thumb-empty">Resim</span>}
            {!readOnly && <div><button type="button" aria-label="Ana resim yap" title="Ana resim yap" disabled={busy} onClick={() => void action(image, "main")}><Star size={14} /> Ana resim yap</button>
              <button type="button" aria-label="Sil" title="Sil" disabled={busy} onClick={() => void action(image, "delete")}><Trash2 size={14} /> Sil</button></div>}
          </article>)}
          {!readOnly && images.length < 9 && <label className="stock-image-upload"><ImagePlus size={22} /><span>Resim ekle</span><input aria-label="Resim ekle" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
            onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} /></label>}
        </div></div>
      </div>
      {!readOnly && <small className="stock-image-format">JPG, PNG veya WebP · en fazla 2 MB</small>}
      {error && <p className="stock-image-error" role="alert">{error}</p>}
    </>}
  </section>;
}
