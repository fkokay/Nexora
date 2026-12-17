import { useCallback, useEffect, useId, useRef, useState } from "react";
import { api } from "../erpApi";
import { confirmDialog } from "../confirmDialog";
import "./service-unit-tariffs.css";

export const serviceUnitTariffsEnabled = () => import.meta.env.VITE_SERVICE_UNIT_TARIFFS_ENABLED === "true";

type Price = string | number | null;
type UnitOption = { unitCode: string; name: string };
type Tariff = { unitCode: string; priceCurrencyCode: string; purchaseListPrice: Price; salesListPrice: Price; applicable: boolean };
type TariffCard = { version: string; baseUnitCode: string; priceCurrencyCode: string; basePurchaseListPrice: Price;
  baseSalesListPrice: Price; options: UnitOption[]; tariffs: Tariff[] };
type DraftPrice = { purchase: string; sales: string };
type EncodedTariff = { unitCode: string; purchase: string | null; sales: string | null };
const emptyPrice = { purchase: "", sales: "" };

/** Keep an exact decimal token: a JS number cannot carry the full allowed 18 digits. */
export function serviceTariffDecimal(text: string): string | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const match = /^(\d*)(?:[.,](\d{1,4}))?$/.exec(trimmed);
  if (!match || (!match[1] && !match[2])) return undefined;
  const whole = match[1].replace(/^0+/, "") || "0";
  if (whole.length > 14) return undefined;
  const fraction = match[2]?.replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** Price tokens above are decimal digits only; strings such as the version/unit are JSON escaped. */
export function serviceTariffRequest(version: string, tariffs: EncodedTariff[]): string {
  if (tariffs.some((row) => [row.purchase, row.sales].some((amount) => amount !== null && serviceTariffDecimal(amount) !== amount)))
    throw new Error("Geçersiz tarife fiyatı.");
  return `{"version":${JSON.stringify(version)},"tariffs":[${tariffs.map((tariff) =>
    `{"unitCode":${JSON.stringify(tariff.unitCode)},"purchaseListPrice":${tariff.purchase ?? "null"},"salesListPrice":${tariff.sales ?? "null"}}`
  ).join(",")}]}`;
}

const localized = (amount: Price) => amount === null ? "" : String(amount).replace(".", ",");
const shown = (amount: Price, currency: string) => amount === null ? "—" : `${localized(amount)} ${currency}`;
const failureStatus = (error: unknown) => (error as { status?: number } | null)?.status;
const failureText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const asCard = (result: TariffCard) => {
  if (!result || typeof result.version !== "string" || !result.version
    || !Array.isArray(result.options) || !Array.isArray(result.tariffs))
    throw new Error("Hizmet tarife yanıtı okunamadı.");
  return result;
};
const editableDraft = (card: TariffCard) => Object.fromEntries(card.options.map(({ unitCode }) => {
  const row = card.tariffs.find((tariff) => tariff.unitCode === unitCode && tariff.applicable);
  return [unitCode, row ? { purchase: localized(row.purchaseListPrice), sales: localized(row.salesListPrice) } : { ...emptyPrice }];
}));

export function ServiceUnitTariffs({ stockId, token, canEdit, cardDirty, stockCurrency }: {
  stockId: string; token: string; canEdit: boolean; cardDirty: boolean; stockCurrency: string;
}) {
  const url = `/api/stock/items/${encodeURIComponent(stockId)}/service-tariffs`;
  const titleId = useId();
  const mounted = useRef(false);
  const ticket = useRef<symbol | undefined>(undefined);
  const writeBusy = useRef(false);
  const [card, setCard] = useState<TariffCard | null>(null);
  const [draft, setDraft] = useState<Record<string, DraftPrice>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const accept = (next: TariffCard) => {
    setCard(next);
    setDraft(editableDraft(next));
    setConflict(false);
  };
  const reload = useCallback(async () => {
    const latest = Symbol();
    ticket.current = latest;
    setLoading(true);
    setError("");
    setNotice("");
    setUnavailable(false);
    try {
      const result = asCard(await api<TariffCard>(url, token));
      if (ticket.current === latest) accept(result);
    } catch (cause) {
      if (ticket.current !== latest) return;
      if (failureStatus(cause) === 404) setUnavailable(true);
      else setError(failureText(cause, "Hizmet tarifeleri yüklenemedi."));
    } finally {
      if (ticket.current === latest) setLoading(false);
    }
  }, [token, url]);
  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => { mounted.current = false; ticket.current = undefined; };
  }, [reload]);

  if (unavailable) return null;
  const currency = card?.priceCurrencyCode ?? "";
  const cardBlocked = cardDirty || !!(stockCurrency && currency && stockCurrency !== currency);
  const stale = card?.tariffs.filter((tariff) => !tariff.applicable) ?? [];
  const oldDraft = card ? editableDraft(card) : {};
  const rows = (card?.options ?? []).map(({ unitCode, name }) => {
    const value = draft[unitCode] ?? emptyPrice;
    const baseline = oldDraft[unitCode] ?? emptyPrice;
    const purchase = serviceTariffDecimal(value.purchase);
    const sales = serviceTariffDecimal(value.sales);
    return { unitCode, name, value, purchase, sales, invalid: purchase === undefined || sales === undefined,
      changed: purchase !== serviceTariffDecimal(baseline.purchase) || sales !== serviceTariffDecimal(baseline.sales) };
  });
  const changed = rows.some((row) => row.changed);
  const valid = rows.every((row) => !row.invalid);
  const explicitPrices = rows.flatMap(({ unitCode, purchase, sales }) =>
    purchase === undefined || sales === undefined || (purchase === null && sales === null) ? [] : [{ unitCode, purchase, sales }]);
  const canWrite = !!card?.version && canEdit && !cardBlocked && !conflict && !loading && !saving;
  const canSave = canWrite && stale.length === 0 && changed && valid && explicitPrices.length > 0;
  const updateDraft = (unitCode: string, field: keyof DraftPrice, value: string) => {
    setNotice("");
    setDraft((current) => ({ ...current, [unitCode]: { ...(current[unitCode] ?? emptyPrice), [field]: value } }));
  };

  async function write(tariffs: EncodedTariff[], clear = false) {
    if (!canWrite || writeBusy.current || !card || (!clear && (!canSave || !tariffs.length))) return;
    writeBusy.current = true;
    const latest = Symbol();
    ticket.current = latest;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = asCard(await api<TariffCard>(url, token, { method: "PUT", headers: { "Content-Type": "application/json" },
        body: serviceTariffRequest(card.version, tariffs) }));
      if (ticket.current !== latest) return;
      accept(result);
      setNotice(clear ? "Hizmet tarifeleri kaldırıldı." : "Hizmet tarifeleri kaydedildi.");
    } catch (cause) {
      if (ticket.current !== latest) return;
      if (failureStatus(cause) === 409) {
        setConflict(true);
        setError("Tarife veya kart ayarları değişti. Taslak gönderilmedi; güncel tarifeyi açmadan önce girişlerinizi not edin.");
      } else setError(failureText(cause, "Hizmet tarifeleri kaydedilemedi."));
    } finally {
      writeBusy.current = false;
      if (ticket.current === latest) setSaving(false);
    }
  }

  async function confirmClear() {
    const accepted = await confirmDialog({ title: "Hizmet tarifeleri kaldırılsın mı?",
      message: "Yalnızca bu hizmetin ek birim fiyatları kaldırılır. Ana birim ve kart fiyatları değişmez.",
      confirmLabel: "Tarifeleri kaldır", tone: "warning" });
    if (accepted && mounted.current) await write([], true);
  }

  return <section className="tenant-page-block service-unit-tariffs" aria-labelledby={titleId} aria-busy={loading || saving}>
    <h3 id={titleId}>Hizmet tarifeleri</h3>
    {loading && <p role="status">Tarifeler yükleniyor…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {card && <>
      <dl className="service-unit-tariffs-base">
        <div><dt>Ana birim</dt><dd>{card.baseUnitCode}</dd></div>
        <div><dt>Kayıtlı ana alış fiyatı</dt><dd>{shown(card.basePurchaseListPrice, currency)}</dd></div>
        <div><dt>Kayıtlı ana satış fiyatı</dt><dd>{shown(card.baseSalesListPrice, currency)}</dd></div>
      </dl>
      {cardBlocked && canEdit && <p>Tarifeyi değiştirmeden önce stok kartındaki değişiklikleri kaydedin veya geri alın.</p>}
      {stale.length > 0 ? <>
        <p>Geçerli olmayan tarifeler otomatik çevrilmez veya kullanılmaz. Yeni tarife girmek için önce mevcut tarifeleri kaldırın.</p>
        <ul>{stale.map((row) => <li key={row.unitCode}>{row.unitCode} · Alış: {shown(row.purchaseListPrice, row.priceCurrencyCode)} · Satış: {shown(row.salesListPrice, row.priceCurrencyCode)}</li>)}</ul>
      </> : rows.length ? <>
        <p>Fiyatlar {currency} cinsindendir. Boş alan tarifesiz, 0 sıfır fiyat anlamına gelir.</p>
        <fieldset className="service-unit-tariffs-fields" disabled={!canWrite}>
          <legend className="page-shell-sr-title">Ek birim fiyatları</legend>
          {rows.map(({ unitCode, name, value, purchase, sales }) => <div className="service-unit-tariffs-row" key={unitCode}>
            <strong>{name}</strong>
            <label>Alış fiyatı<input aria-label={`${name} alış fiyatı`} inputMode="decimal" placeholder="—"
              aria-invalid={purchase === undefined || undefined} value={value.purchase} onChange={(e) => updateDraft(unitCode, "purchase", e.target.value)} /></label>
            <label>Satış fiyatı<input aria-label={`${name} satış fiyatı`} inputMode="decimal" placeholder="—"
              aria-invalid={sales === undefined || undefined} value={value.sales} onChange={(e) => updateDraft(unitCode, "sales", e.target.value)} /></label>
          </div>)}
        </fieldset>
        {!valid && <p role="alert">Negatif olmayan, en fazla dört ondalık basamaklı bir fiyat girin.</p>}
        {changed && valid && !explicitPrices.length && <p>Mevcut tarifelerin tamamını boşaltmak için Tarifeleri kaldır’ı kullanın.</p>}
      </> : <p>Kullanılabilir ek saat veya gün birimi bulunamadı.</p>}
    </>}
    <div className="service-unit-tariffs-actions">
      {canEdit && card && stale.length === 0 && rows.length > 0 &&
        <button type="button" className="tenant-page-button primary" disabled={!canSave} onClick={() => void write(explicitPrices)}>Tarifeleri kaydet</button>}
      {canEdit && card && card.tariffs.length > 0 &&
        <button type="button" className="tenant-page-button" disabled={!canWrite} onClick={() => void confirmClear()}>Tarifeleri kaldır</button>}
      {(conflict || (!card && error)) && <button type="button" className="tenant-page-button" disabled={loading || saving}
        onClick={() => void reload()}>{conflict ? "Taslağı bırakıp yenile" : "Yeniden dene"}</button>}
    </div>
  </section>;
}
