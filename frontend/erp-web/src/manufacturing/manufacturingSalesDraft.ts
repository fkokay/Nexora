import { api } from "../erpApi";
import { recordIdOf } from "../pageNavigation";

const tabPrefix = "manufacturing-order-sales:";
export const manufacturingSalesDraftTab = (orderId: string) => tabPrefix + orderId;
export const manufacturingSalesDraftId = (tab: string) => tab.startsWith(tabPrefix) ? recordIdOf(tab.slice(tabPrefix.length)) : null;
export const SALES_ORDER_OPERATION = "satis.siparis.getir";
export const RECIPE_LIST_OPERATION = "uretim.recete.tumunuListele";
export const PRODUCTION_CREATE_OPERATION = "uretim.emir.olustur";
export const MAX_SOURCE_QUANTITY = Number.MAX_SAFE_INTEGER / 10_000;

export type ProductionSourceLine = { lineNumber: number; stockItemId: string; stockCode: string; stockName: string; unitCode: string; remainingQuantity: number };
type SourceOrder = { id: string; code: string; status: string; lines: ProductionSourceLine[] };
export type ProductionSourceRecipe = { id: string; code: string; name: string; productStockItemId: string; isActive: boolean; productTrackingMode?: string };
export type ProductionDraft = { orderId: string; orderCode: string; line: ProductionSourceLine; recipe: ProductionSourceRecipe };

function quantityOf(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > MAX_SOURCE_QUANTITY) return null;
  const scaled = Math.round(value * 10_000);
  return Number.isSafeInteger(scaled) && Math.abs(value - scaled / 10_000) < 0.0000001 ? scaled : null;
}

const usable = (line: ProductionSourceLine) =>
  Number.isSafeInteger(line?.lineNumber) && line.lineNumber > 0 && recordIdOf(line.stockItemId) !== null
  && typeof line.unitCode === "string" && line.unitCode.trim() !== "" && quantityOf(line.remainingQuantity) !== null;

const recipeMatches = (recipe: ProductionSourceRecipe, productId: string) =>
  recipe?.isActive === true && Boolean(recordIdOf(recipe.id)) && recipe.productStockItemId === productId;

export async function fetchManufacturingSource(token: string, orderId: string, signal?: AbortSignal) {
  if (!recordIdOf(orderId)) throw new Error("Satış siparişi kimliği geçersiz.");
  const order = await api<SourceOrder>("/api/sales/orders/" + encodeURIComponent(orderId), token, { signal, cache: "no-store" });
  if (order?.id !== orderId || order.status !== "Open" || !Array.isArray(order.lines))
    throw new Error("Yalnız açık satış siparişleri üretime bağlanabilir.");
  const lines = order.lines.filter(usable);
  if (!lines.length) throw new Error("Bu siparişte üretim için kalan miktarı doğrulanabilen satır yok.");
  return { order, lines };
}

export async function fetchManufacturingRecipes(token: string, signal?: AbortSignal, productId?: string) {
  const query = new URLSearchParams({ isActive: "true", ...(productId ? { productStockItemId: productId } : {}) });
  const rows = await api<ProductionSourceRecipe[]>("/api/manufacturing/boms/?" + query, token, { signal, cache: "no-store" });
  if (!Array.isArray(rows)) throw new Error("Aktif reçeteler doğrulanamadı.");
  return rows;
}

export async function loadManufacturingOptions(token: string, orderId: string, signal?: AbortSignal) {
  const { order, lines } = await fetchManufacturingSource(token, orderId, signal);
  const recipes = await fetchManufacturingRecipes(token, signal);
  return {
    orderCode: order.code,
    lines: lines.flatMap(line => {
      const matches = recipes.filter(recipe => recipeMatches(recipe, line.stockItemId));
      return matches.length ? [{ line, recipes: matches }] : [];
    }),
  };
}

/** A front-end preflight, not a server-side reservation/remaining-quantity lock. */
export async function assertManufacturingSalesDraft(token: string, draft: ProductionDraft, values: Record<string, unknown>) {
  if (values.sourceSalesOrderId !== draft.orderId || values.sourceSalesOrderLineNumber !== draft.line.lineNumber ||
      values.billOfMaterialId !== draft.recipe.id)
    throw new Error("Kaynak satış siparişi, satırı veya reçete değişti. Üretim taslağını yeniden açın.");
  const amount = quantityOf(values.plannedQuantity);
  if (amount === null) throw new Error("Planlanan miktarı en fazla dört ondalık basamakla girin.");
  const { lines } = await fetchManufacturingSource(token, draft.orderId);
  const source = lines.find(line => line.lineNumber === draft.line.lineNumber);
  if (!source || source.stockItemId !== draft.line.stockItemId || source.unitCode !== draft.line.unitCode)
    throw new Error("Satış siparişi satırı veya stok birimi değişti. Üretim taslağını yeniden açın.");
  const remaining = quantityOf(source.remainingQuantity);
  if (remaining === null || amount > remaining)
    throw new Error("Planlanan üretim miktarı güncel kalan satış miktarını aşamaz: " + source.remainingQuantity.toLocaleString("tr-TR") + " " + source.unitCode + ".");
  const recipe = (await fetchManufacturingRecipes(token, undefined, source.stockItemId))
    .find(row => row.id === draft.recipe.id && recipeMatches(row, source.stockItemId));
  if (!recipe) throw new Error("Seçilen aktif reçete artık sipariş satırındaki mamulle eşleşmiyor.");
  if (recipe.productTrackingMode === "Serial" && amount % 10_000 !== 0)
    throw new Error("Seri izlemeli mamulün üretim miktarı tam sayı olmalıdır.");
}
