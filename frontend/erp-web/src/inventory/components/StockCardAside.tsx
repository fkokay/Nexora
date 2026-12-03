import { useEffect, useState } from "react";
import { api } from "../../erpApi";
import { authenticatedFetch } from "../../authApi";
import type { AuditEventPage, InventoryBalance } from "../../erp-types";
import { RecordFormGroup } from "../../record-form/RecordForm";
import { stockLevel } from "./InventoryStockGrid";
import { ArrowRight } from "lucide-react";

const quantity = (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 4 });
const money = (value: number) =>
  value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const AUDIT_VERBS: Record<string, string> = {
  "stock-item.created": "kartı oluşturdu",
  "stock-item.updated": "kartı güncelledi",
  "stock-item.deactivated": "kartı devre dışı bıraktı",
  "stock-item.activated": "kartı etkinleştirdi",
};

type StockImage = { id: string; contentType: string; isMain: boolean };
/** Authorized stock-card image manager; content is fetched with the tenant token and held as a temporary URL. */
export function StockCardImage({ token, itemId }: { token: string; itemId?: string }) {
  const [images, setImages] = useState<StockImage[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const base = itemId ? `/api/stock/items/${itemId}/images` : "";
  const refresh = async () => {
    if (!base) return;
    const list = await api<StockImage[]>(base, token);
    setImages(Array.isArray(list) ? list : []);
  };
  useEffect(() => { setImages([]); setError(""); void refresh().catch(() => setError("Görseller yüklenemedi.")); }, [base, token]);
  const main = images.find((image) => image.isMain);
  useEffect(() => {
    let active = true;
    const urls: Record<string, string> = {};
    void Promise.all(images.map(async (image) => {
      try {
        const response = await authenticatedFetch(`${base}/${image.id}/content`, token);
        if (response.ok) urls[image.id] = URL.createObjectURL(await response.blob());
      } catch { /* A missing image falls back to its placeholder. */ }
    })).then(() => { if (active) setImageUrls(urls); else Object.values(urls).forEach(URL.revokeObjectURL); });
    return () => { active = false; Object.values(urls).forEach(URL.revokeObjectURL); setImageUrls({}); };
  }, [images, base, token]);
  if (!itemId) return <span className="inv-card-image-empty">Görsel</span>;
  const upload = async (file?: File) => {
    if (!file) return;
    setError(""); setBusy(true);
    try {
      const data = new FormData(); data.append("file", file);
      const response = await authenticatedFetch(base, token, { method: "POST", body: data });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || "Görsel yüklenemedi."); }
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Görsel yüklenemedi."); }
    finally { setBusy(false); }
  };
  const action = async (image: StockImage, kind: "main" | "delete") => {
    const response = await authenticatedFetch(`${base}/${image.id}${kind === "main" ? "/main" : ""}`, token, { method: kind === "main" ? "PUT" : "DELETE" });
    if (!response.ok) { setError("İşlem tamamlanamadı."); return; }
    await refresh();
  };
  return <div className="inv-card-images">
    {main && imageUrls[main.id] ? <img className="inv-card-image-preview" src={imageUrls[main.id]} alt="Stok kartı ana görseli" /> : <span className="inv-card-image-empty">Görsel</span>}
    <label className="inv-card-image-upload">Görsel ekle<input aria-label="Görsel ekle" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || images.length >= 9}
      onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} /></label>
    <small>{images.length}/9 · JPG, PNG, WebP · en fazla 2 MB</small>
    {images.length > 0 && <div className="inv-card-image-thumbnails">{images.map((image) => <span key={image.id}>
      <button type="button" aria-label={image.isMain ? "Ana görsel" : "Ana görsel yap"} title={image.isMain ? "Ana görsel" : "Ana görsel yap"} onClick={() => void action(image, "main")}>
        {imageUrls[image.id] ? <img src={imageUrls[image.id]} alt="" /> : <span>Görsel</span>}
      </button><button type="button" aria-label="Görseli sil" onClick={() => void action(image, "delete")}>×</button>
    </span>)}</div>}
    {error && <small role="alert">{error}</small>}
  </div>;
}

type HistoryLine ={ id: number; who: string; what: string; when: string };

/**
 * The card's own audit events (who changed it, when). The endpoint is TenantAdmin-only and searches by substring,
 * so only events whose resource is exactly this code, whose action is one of the card actions above (a deletion
 * belongs to an earlier card with the same code) and that are not older than this card are kept.
 */
function useStockCardHistory(token: string, code: string, createdAt: string, enabled: boolean): HistoryLine[] | null {
  const [lines, setLines] = useState<HistoryLine[] | null>(null);
  useEffect(() => {
    setLines(null);
    if (!enabled || !code) return;
    let cancelled = false;
    const params = new URLSearchParams({ page: "1", pageSize: "100", q: code });
    // A minute of slack: the "created" event and the card's creation time are written in the same request.
    const since = Date.parse(createdAt) - 60_000;
    api<AuditEventPage>(`/api/audit-events?${params}`, token)
      .then((page) => {
        if (cancelled) return;
        setLines(
          (page?.items ?? [])
            .filter(
              (event) =>
                event.resource === code &&
                event.action in AUDIT_VERBS &&
                !(Date.parse(event.occurredAt) < since),
            )
            .slice(0, 5)
            .map((event) => ({
              id: event.id,
              who: event.userDisplayName || "Sistem",
              what: AUDIT_VERBS[event.action],
              when: new Date(event.occurredAt).toLocaleDateString("tr-TR"),
            })),
        );
      })
      // History is optional context: a failure leaves the card out and never reaches the form's error.
      .catch(() => {
        if (!cancelled) setLines(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, code, createdAt, enabled]);
  return lines;
}

/**
 * Context panel of an open stock card (mockup 01, record part): "Stok durumu" from the list row the card was opened
 * from, and "Geçmiş" from the audit log for TenantAdmin. Not drawn (no endpoint today): "Açık belgeler" and the
 * stock trend chart.
 */
export function StockCardAside({
  token,
  role,
  code,
  createdAt,
  balance,
  scope,
  onOpenMovements,
}: {
  token: string;
  role: string;
  code: string;
  /** The card's creation time: older events of the same code belong to an earlier card. */
  createdAt: string;
  balance: InventoryBalance | undefined;
  /** Where the balance comes from: the list's warehouse filter. */
  scope: string;
  onOpenMovements?: () => void;
}) {
  const history = useStockCardHistory(token, code, createdAt, role === "TenantAdmin");
  const valued = balance ? balance.quantityOnHand - balance.unvaluedQuantity : 0;
  const unitCost = balance && valued > 0 ? balance.valuationAmountBase / valued : null;
  const short = balance ? stockLevel(balance).shortage > 0 : false;
  return (
    <>
      {balance && (
        <RecordFormGroup title="Stok durumu" hint={scope}>
          <div className="inv-card-tiles">
            <div>
              <small>Bakiye</small>
              <b>{`${quantity(balance.quantityOnHand)} ${balance.unitCode}`}</b>
            </div>
            <div>
              <small>Kullanılabilir</small>
              <b className={short ? "inventory-stock-low" : undefined}>{`${quantity(balance.availableQuantity)} ${balance.unitCode}`}</b>
            </div>
          </div>
        </RecordFormGroup>
      )}
      {balance && (
        <RecordFormGroup title="Değer bilgileri">
          <dl>
            <dt>Birim maliyet</dt>
            <dd>{unitCost == null ? "—" : `${money(unitCost)} ${balance.baseCurrencyCode}`}</dd>
            <dt>Stok değeri</dt>
            <dd>{`${money(balance.valuationAmountBase)} ${balance.baseCurrencyCode}`}</dd>
          </dl>
        </RecordFormGroup>
      )}
      {history && history.length > 0 && (
        <RecordFormGroup title="Geçmiş" hint="denetim kaydı">
          <ol className="inv-card-history">
            {history.map((line) => (
              <li key={line.id}>
                <span>{line.who}</span> <span>{line.what}</span> <small>{`· ${line.when}`}</small>
              </li>
            ))}
          </ol>
        </RecordFormGroup>
      )}
      {onOpenMovements && (
        <RecordFormGroup title="İlgili kayıtlar">
          <button type="button" className="nx-def-link" onClick={onOpenMovements}>
            Stok hareketleri <ArrowRight size={14} aria-hidden="true" />
          </button>
        </RecordFormGroup>
      )}
    </>
  );
}
