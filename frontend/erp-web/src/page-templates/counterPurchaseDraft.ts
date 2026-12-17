import { api } from "../erpApi";
import { openWorkspacePage, pageParamsOf, recordIdOf } from "../pageNavigation";

export const COUNTER_PURCHASE_SOURCE_PARAM = "counterPurchaseSalesOrderId";
export const COUNTER_PURCHASE_REQUEST_PAGE = "purchase-request-create";
export const COUNTER_PURCHASE_ORDER_PAGE = "purchase-order-document";
export const counterPurchaseOperations = { request: "satinalma.talep.olustur", order: "satinalma.siparis.olustur" } as const;

type SourceLine = {
  stockItemId: string; stockCode: string; stockName: string; unitCode: string; enteredUnitCode?: string | null;
  quantity: number; remainingQuantity: number;
};
export type CounterPurchaseLine = Pick<SourceLine, "stockItemId" | "stockCode" | "stockName" | "unitCode"> & { quantity: number; purchaseVatPercent?: number };
export type CounterPurchaseSeed = { sourceCode: string; note: string; lines: CounterPurchaseLine[]; usesBaseUnits: boolean };

function positiveRemaining(line: SourceLine) {
  return typeof line.remainingQuantity === "number" && Number.isFinite(line.remainingQuantity) && line.remainingQuantity > 0;
}

export function counterPurchaseSeed(result: unknown, sourceId: string, maxLines: number): CounterPurchaseSeed {
  const record = result as { id?: unknown; code?: unknown; status?: unknown; lines?: SourceLine[] } | null;
  if (!record || !recordIdOf(record.id) || recordIdOf(record.id) !== recordIdOf(sourceId) || record.status !== "Open"
    || typeof record.code !== "string" || !record.code.trim() || !Array.isArray(record.lines))
    throw new Error("Kaynak satış siparişi açık değil veya okunamadı.");
  // The sales API exposes normalized base quantities; entered packaging has no persisted quantity.
  // Never multiply by today's conversion or reconstruct historical quantity from selling prices.
  if (record.lines.some((line) => !line || typeof line.remainingQuantity !== "number" || !Number.isFinite(line.remainingQuantity)
    || line.remainingQuantity < 0 || typeof line.quantity !== "number" || !Number.isFinite(line.quantity)
    || line.remainingQuantity > line.quantity)) throw new Error("Kaynak siparişin kalan miktarları doğrulanamadı.");
  const pending = record.lines.filter(positiveRemaining);
  if (!pending.length) throw new Error("Satış siparişinde teslim edilmemiş satır kalmadı.");
  if (pending.length > maxLines) throw new Error(`Hedef belge en fazla ${maxLines} satır alıyor. Hiçbir satır aktarılmadı.`);
  if (pending.some((line) => !recordIdOf(line.stockItemId) || typeof line.stockCode !== "string" || typeof line.stockName !== "string"
    || typeof line.unitCode !== "string" || !line.unitCode.trim() || !/^\d{1,11}(?:\.\d{1,4})?$/.test(String(line.remainingQuantity))))
    throw new Error("Kaynak kalemlerin stok, temel birim veya miktar bilgisi doğrulanamadı.");
  const sourceCode = record.code.trim();
  return { sourceCode, note: `Kaynak satış siparişi: ${sourceCode}`,
    usesBaseUnits: pending.some(line => typeof line.enteredUnitCode === "string" && !!line.enteredUnitCode && line.enteredUnitCode.toUpperCase() !== line.unitCode.toUpperCase()),
    lines: pending.map(({ stockItemId, stockCode, stockName, unitCode, remainingQuantity }) =>
      ({ stockItemId, stockCode, stockName, unitCode, quantity: remainingQuantity })),
  };
}

export async function loadCounterPurchaseSeed(sourceId: string, maxLines: number, token: string, signal: AbortSignal): Promise<CounterPurchaseSeed> {
  if (!recordIdOf(sourceId) || !token) throw new Error("Kaynak satış siparişi doğrulanamadı.");
  const result = await api<unknown>(`/api/sales/orders/${encodeURIComponent(sourceId)}`, token, { signal });
  const seed = counterPurchaseSeed(result, sourceId, maxLines);
  const distinct = [...new Map(seed.lines.map(line => [line.stockItemId, line])).values()];
  const accounts = new Map<string, number>();
  // Use the normal purchase VAT from the current active stock card, not the sale VAT or generic 20 default.
  // Read in small batches and never call the ordinary stock-selection POST fill or calculate endpoints.
  for (let i = 0; i < distinct.length; i += 8) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    await Promise.all(distinct.slice(i, i + 8).map(async line => {
      const item = await api<{ id?: string; isActive?: boolean; unitCode?: string; purchaseVatPercent?: number }>(
        "/api/stock/items/" + encodeURIComponent(line.stockItemId), token, { signal });
      if (!item || recordIdOf(item.id) !== recordIdOf(line.stockItemId) || item.isActive !== true
        || item.unitCode?.toUpperCase() !== line.unitCode.toUpperCase()
        || !Number.isFinite(item.purchaseVatPercent) || item.purchaseVatPercent! < 0 || item.purchaseVatPercent! > 100)
        throw new Error("Stok kartı, temel birim veya alış KDV bilgisi değişmiş. Satırlar aktarılmadı: " + line.stockCode);
      accounts.set(line.stockItemId, item.purchaseVatPercent!);
    }));
  }
  if (seed.lines.some(line => distinct.find(stock => stock.stockItemId === line.stockItemId)?.unitCode.toUpperCase() !== line.unitCode.toUpperCase()))
    throw new Error("Kaynak satırlarda aynı stok kartı için farklı temel birimler var. Satırlar aktarılmadı.");
  return { ...seed, lines: seed.lines.map(line => ({ ...line, purchaseVatPercent: accounts.get(line.stockItemId) })) };
}

export const counterPurchaseMessage = (seed: CounterPurchaseSeed) =>
  `${seed.note}. Kalan miktarlar aktarıldı. ${seed.usesBaseUnits ? "Farklı ambalajla girilen satırlar temel birimde gösterilir. " : ""}Kaydetmeden belge oluşmaz; kaynak numarası bilgi amaçlıdır.`;

export function openCounterPurchaseDraft(kind: keyof typeof counterPurchaseOperations, sourceId: string, from: string) {
  if (!recordIdOf(sourceId)) return;
  const page = kind === "order" ? COUNTER_PURCHASE_ORDER_PAGE : COUNTER_PURCHASE_REQUEST_PAGE;
  const current = pageParamsOf(page);
  if (current.id) {
    openWorkspacePage({ page, from, params: {}, replace: false, keepParams: true, notice: "Açık belge korundu. Yeni taslak için önce bu belgeyi kapatın." });
    return;
  }
  openWorkspacePage({ page, from, params: { ...current, [COUNTER_PURCHASE_SOURCE_PARAM]: sourceId }, replace: false });
}
