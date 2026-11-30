import { Code2 } from "lucide-react";

export function CatalogEmptyState({
  canEdit,
  loading,
  onInitialize,
  canInitialize = true,
}: {
  canEdit: boolean;
  loading: boolean;
  onInitialize: () => void;
  /** Çalışma alanı yokken başlatma eylemi mevcut çalışma alanı akışını açar. */
  canInitialize?: boolean;
}) {
  return (
    <section className="sp-cw-empty" aria-labelledby="catalog-empty-title">
      <div className="sp-cw-empty-mark"><Code2 size={22} /></div>
      <h3 id="catalog-empty-title">Firma modülü henüz başlatılmadı</h3>
      <p>Firma modülü; veri kaynaklarını, eylemleri ve yazılımcı bileşenlerini bir araya getirerek firmanın ihtiyaçlarına göre ERP ekranlarını genişletir. Başlattığınızda modül manifesti ve yapı taşları için boş klasörler çalışma dalınıza eklenir.</p>
      <button type="button" className="ns-btn ns-btn-primary" disabled={loading || (!canEdit && canInitialize)} onClick={onInitialize}>
        {loading ? "Modül başlatılıyor…" : "Modülü başlat"}
      </button>
      {!canEdit && <small>Bu çalışma alanında düzenleme yetkiniz yok.</small>}
    </section>
  );
}
