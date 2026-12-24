import { api } from "../erpApi";

export const approvedReportSources = [
  { id: "salesOrders", label: "Satış siparişi", key: "code", parent: "order", fields: [
    ["customerCode", "Cari kodu"], ["customerName", "Cari adı"], ["orderDate", "Sipariş tarihi"], ["currencyCode", "Para birimi"], ["status", "Durum"], ["grandTotal", "Genel toplam"],
  ] },
  { id: "salesOrderFulfillment", label: "Sipariş satırları ve karşılama", key: "orderCode", parent: "order", fields: [
    ["lineNumber", "Satır"], ["stockCode", "Stok kodu"], ["stockName", "Stok adı"], ["unitCode", "Birim"], ["orderedQuantity", "Sipariş miktarı"], ["reservedQuantity", "Rezerve"], ["fulfilledQuantity", "Sevk edilen"], ["remainingQuantity", "Kalan"],
  ] },
  { id: "salesDeliveries", label: "Sipariş sevk irsaliyeleri", key: "orderCode", parent: "order", fields: [
    ["code", "İrsaliye numarası"], ["deliveryDate", "Sevk tarihi"], ["warehouseCode", "Depo kodu"], ["warehouseName", "Depo adı"], ["status", "Durum"], ["totalQuantity", "Sevk miktarı"], ["invoiceCode", "Fatura numarası"],
  ] },
  { id: "customers", label: "Siparişin cari hesabı", key: "code", parent: "customer", fields: [
    ["name", "Cari adı"], ["type", "Tür"], ["currencyCode", "Para birimi"], ["paymentTermDays", "Vade (gün)"],
  ] },
] as const;
export type ApprovedReportId = typeof approvedReportSources[number]["id"];
export type SourceSelection = Partial<Record<ApprovedReportId, string[]>>;
export type ReportSourceResult = { source: string; columns: { code: string }[]; rows: Record<string, unknown>[]; page: number; pageSize: number; totalCount: number; truncated?: boolean };
export type SourcePreview = { source: ApprovedReportId; rows: Record<string, unknown>[]; columns: string[]; totalCount: number; truncated: boolean };
export type ReportRequest = { source: ApprovedReportId; columns: string[]; filters: { field: string; operator: "equals"; value: string }[]; sortBy: string; descending: false; page: 1; pageSize: 50 };
export type RunReport = (request: ReportRequest, signal: AbortSignal) => Promise<ReportSourceResult>;
const pageSize = 50;

export function validateSourceSelection(selection: SourceSelection) {
  const sources = Object.entries(selection);
  if (sources.length < 1 || sources.length > approvedReportSources.length) throw new Error("En az bir onaylı kaynak seçin.");
  for (const [id, fields] of sources) {
    const source = approvedReportSources.find(item => item.id === id);
    if (!source || !Array.isArray(fields) || !fields.length || new Set(fields).size !== fields.length ||
      fields.some(field => !source.fields.some(([code]) => code === field))) throw new Error("Geçersiz kaynak veya alan.");
  }
}

async function readSource(run: RunReport, source: typeof approvedReportSources[number], fields: string[], key: string, signal: AbortSignal): Promise<SourcePreview> {
  if (!key || key.length > 128) throw new Error("Belge ilişkisi doğrulanamadı.");
  const columns = [...new Set([source.key, ...fields])];
  const result = await run({ source: source.id, columns, filters: [{ field: source.key, operator: "equals", value: key }], sortBy: source.key, descending: false, page: 1, pageSize }, signal);
  if (result.source !== source.id || result.page !== 1 || result.pageSize !== pageSize || !Array.isArray(result.rows) ||
      result.rows.length > pageSize || !Number.isSafeInteger(result.totalCount) || result.totalCount < result.rows.length ||
      result.rows.some(row => row[source.key] !== key || columns.some(column => !Object.hasOwn(row, column))))
    throw new Error("Kaynak ilişkisi doğrulanamadı. Önizleme gösterilmedi.");
  return { source: source.id, columns: fields, rows: result.rows.map(row => Object.fromEntries(fields.map(field => [field, row[field]]))),
    totalCount: result.totalCount, truncated: !!result.truncated || result.totalCount > result.rows.length };
}

export async function previewApprovedSources(orderCode: string, selection: SourceSelection, run: RunReport, signal: AbortSignal): Promise<SourcePreview[]> {
  validateSourceSelection(selection);
  const anchorFields = [...new Set(["customerCode", ...(selection.salesOrders ?? [])])];
  const order = await readSource(run, approvedReportSources[0], anchorFields, orderCode, signal);
  if (order.totalCount !== 1 || order.rows.length !== 1) throw new Error("Açık sipariş yetkisi veya tekil ilişkisi doğrulanamadı.");
  const previews: SourcePreview[] = [];
  if (selection.salesOrders) previews.push({ ...order, columns: selection.salesOrders, rows: order.rows.map(row => Object.fromEntries(selection.salesOrders!.map(field => [field, row[field]]))) });
  for (const source of approvedReportSources.slice(1)) {
    const fields = selection[source.id];
    if (!fields) continue;
    const key = source.parent === "customer" ? order.rows[0].customerCode : orderCode;
    if (typeof key !== "string") throw new Error("Cari ilişkisi doğrulanamadı.");
    const preview = await readSource(run, source, fields, key, signal);
    if (source.parent === "customer" && preview.totalCount > 1) throw new Error("Cari ilişkisi tekil değil.");
    previews.push(preview);
  }
  return previews;
}

export const authorizedReportRunner = (token: string): RunReport => (request, signal) =>
  api<ReportSourceResult>("/api/reports/run", token, { method: "POST", body: JSON.stringify(request), signal });
