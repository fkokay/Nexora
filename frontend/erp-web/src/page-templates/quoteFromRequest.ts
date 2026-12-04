// Satış talebinden teklif: standart teklif belgesi `salesRequestId` sayfa parametresiyle açılınca başlık ve satırlar talepten dolar.
import { api } from "../erpApi";
import { emptyGridState, type GridDraft, type GridState } from "../custom-page/gridState";
import { fillLine } from "./documentApi";

type RequestDetail = {
  id: string; code: string; customerId: string; customerName: string; currencyCode: string; description: string | null; status: string;
  lines: { lineNumber: number; stockItemId: string; stockCode: string; stockName: string; unitCode: string; quantity: number; quoteCodes?: string[] | null }[];
};

export type QuotePrefill = {
  header: { customerId: string; customerLabel: string; currencyCode: string; values: Record<string, string> };
  grid: GridState; available: Record<string, string>; message: string;
};

/** Karttan alınan satır alanları; birim ve miktar talebin temel biriminden gelir (kart fiyatı temel birime aittir). */
const FILLED = ["unitPrice", "vatPercent", "discountPercent", "currencyCode"] as const;

export async function loadQuotePrefill(requestId: string, token?: string): Promise<QuotePrefill> {
  const request = await api<RequestDetail>(`/api/sales/requests/${encodeURIComponent(requestId)}`, token);
  if (request.status === "Cancelled") throw new Error(`${request.code} talebi iptal edilmiş; teklif hazırlanamaz.`);
  const open = request.lines.filter((line) => !line.quoteCodes?.length);
  // Hepsine teklif verilmişse yeniden teklif için tüm satırlar gelir.
  const used = open.length > 0 ? open : request.lines;
  const skipped = request.lines.length - used.length;
  const available: Record<string, string> = {};
  let unfilled = 0;
  const rows = await Promise.all(used.map(async (line): Promise<GridDraft> => {
    const key = `talep-${line.lineNumber}`;
    const values = await fillLine("satis.teklif", "stockItemId", line.stockItemId, token).then((x) => x.values).catch(() => { unfilled += 1; return {} as Record<string, unknown>; });
    if (values.availableQuantity != null) available[key] = String(values.availableQuantity);
    return {
      key,
      cells: {
        stockItemId: line.stockItemId, quantity: String(line.quantity), unitCode: line.unitCode, salesRequestLineNumber: String(line.lineNumber),
        ...Object.fromEntries(FILLED.filter((code) => values[code] != null).map((code) => [code, String(values[code])])),
      },
      labels: { stockItemId: `${line.stockCode} · ${line.stockName}` },
    };
  }));
  const quoted = [...new Set(request.lines.flatMap((line) => line.quoteCodes ?? []))].join(", ");
  const message = [
    `${request.code} talebinden dolduruldu.`,
    skipped > 0 ? `Daha önce teklif verilen ${skipped} satır eklenmedi (${quoted}).` : "",
    open.length === 0 && quoted ? `Satırların tümüne daha önce teklif verildi (${quoted}).` : "",
    unfilled > 0 ? `${unfilled} satırın stok kartı bilgisi alınamadı; fiyatı elle girin.` : "",
  ].filter(Boolean).join(" ");
  return {
    header: { customerId: request.customerId, customerLabel: request.customerName, currencyCode: request.currencyCode || "TRY",
      values: { notes: request.description ?? "", salesRequestId: request.id } },
    grid: { ...emptyGridState(), rows, nextKey: rows.length + 1 }, available, message,
  };
}
