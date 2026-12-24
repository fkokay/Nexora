import { api } from "../erpApi";
import { applySourceRules, validSourceRules, type SourceRules } from "./approvedSourceRules";

export const approvedReportSources = [
  { id: "salesOrders", label: "Satış siparişi", key: "code", parent: "order", relation: { path: "Açık sipariş", cardinality: "one", verifyCustomer: false }, fields: [
    ["customerCode", "Cari kodu"], ["customerName", "Cari adı"], ["orderDate", "Sipariş tarihi"], ["currencyCode", "Para birimi"], ["status", "Durum"], ["grandTotal", "Genel toplam"],
  ] },
  { id: "salesOrderFulfillment", label: "Sipariş satırları ve karşılama", key: "orderCode", parent: "order", relation: { path: "Sipariş numarası → sipariş bağlantısı", cardinality: "many", verifyCustomer: false }, fields: [
    ["lineNumber", "Satır"], ["stockCode", "Stok kodu"], ["stockName", "Stok adı"], ["unitCode", "Birim"], ["orderedQuantity", "Sipariş miktarı"], ["reservedQuantity", "Rezerve"], ["fulfilledQuantity", "Sevk edilen"], ["remainingQuantity", "Kalan"],
  ] },
  { id: "salesDeliveries", label: "Sipariş sevk irsaliyeleri", key: "orderCode", parent: "order", relation: { path: "Sipariş numarası → sipariş bağlantısı", cardinality: "many", verifyCustomer: false }, fields: [
    ["code", "İrsaliye numarası"], ["deliveryDate", "Sevk tarihi"], ["warehouseCode", "Depo kodu"], ["warehouseName", "Depo adı"], ["status", "Durum"], ["totalQuantity", "Sevk miktarı"], ["invoiceCode", "Fatura numarası"],
  ] },
  { id: "customers", label: "Siparişin cari hesabı", key: "code", parent: "customer", relation: { path: "Sipariş cari kodu → cari kartı", cardinality: "optionalOne", verifyCustomer: false }, fields: [
    ["name", "Cari adı"], ["type", "Tür"], ["currencyCode", "Para birimi"], ["paymentTermDays", "Vade (gün)"],
  ] },
  { id: "salesQuotes", label: "Siparişin satış teklifi", key: "orderCode", parent: "order", relation: { path: "Sipariş numarası → siparişe dönüşen teklif", cardinality: "optionalOne", verifyCustomer: true }, fields: [
    ["code", "Teklif numarası"], ["quoteDate", "Teklif tarihi"], ["validUntil", "Geçerlilik tarihi"], ["currencyCode", "Teklif para birimi"],
    ["status", "Teklif durumu"], ["subtotal", "Teklif ara toplamı"], ["discountTotal", "Teklif iskonto toplamı"], ["taxTotal", "Teklif vergi toplamı"], ["grandTotal", "Teklif genel toplamı"],
  ] },
  { id: "salesInvoices", label: "Siparişin satış faturaları", key: "orderCode", parent: "order", relation: { path: "Sipariş numarası → doğrudan fatura belge bağlantısı", cardinality: "many", verifyCustomer: true }, fields: [
    ["code", "Fatura numarası"], ["invoiceDate", "Fatura tarihi"], ["currencyCode", "Fatura para birimi"], ["status", "Fatura durumu"],
    ["subtotal", "Fatura ara toplamı"], ["taxTotal", "Fatura vergi toplamı"], ["grandTotal", "Fatura genel toplamı"],
  ] },
] as const;
export const relationCardinalityLabels = { one: "1 kayıt", optionalOne: "0–1 kayıt", many: "0–çok kayıt" } as const;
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

async function readSource(run: RunReport, source: typeof approvedReportSources[number], fields: string[], key: string, signal: AbortSignal, relatedCustomer?: string): Promise<SourcePreview> {
  if (!key || key.length > 128) throw new Error("Belge ilişkisi doğrulanamadı.");
  const columns = [...new Set([source.key, ...fields, ...(relatedCustomer === undefined ? [] : ["customerCode"])])];
  const result = await run({ source: source.id, columns, filters: [{ field: source.key, operator: "equals", value: key }], sortBy: source.key, descending: false, page: 1, pageSize }, signal);
  if (result.source !== source.id || result.page !== 1 || result.pageSize !== pageSize || !Array.isArray(result.rows) ||
      result.rows.length > pageSize || !Number.isSafeInteger(result.totalCount) || result.totalCount < result.rows.length ||
      result.rows.some(row => row[source.key] !== key || (relatedCustomer !== undefined && row.customerCode !== relatedCustomer) || columns.some(column => !Object.hasOwn(row, column))))
    throw new Error("Kaynak ilişkisi doğrulanamadı. Önizleme gösterilmedi.");
  return { source: source.id, columns: fields, rows: result.rows.map(row => Object.fromEntries(fields.map(field => [field, row[field]]))),
    totalCount: result.totalCount, truncated: !!result.truncated || result.totalCount > result.rows.length };
}

export async function previewApprovedSources(orderCode: string, selection: SourceSelection, run: RunReport, signal: AbortSignal): Promise<SourcePreview[]> {
  validateSourceSelection(selection);
  const anchorFields = [...new Set(["customerCode", ...(selection.salesOrders ?? [])])];
  const order = await readSource(run, approvedReportSources[0], anchorFields, orderCode, signal);
  if (order.truncated || order.totalCount !== 1 || order.rows.length !== 1) throw new Error("Açık sipariş yetkisi veya tekil ilişkisi doğrulanamadı.");
  const previews: SourcePreview[] = [];
  if (selection.salesOrders) previews.push({ ...order, columns: selection.salesOrders, rows: order.rows.map(row => Object.fromEntries(selection.salesOrders!.map(field => [field, row[field]]))) });
  for (const source of approvedReportSources.slice(1)) {
    const fields = selection[source.id];
    if (!fields) continue;
    const key = source.parent === "customer" ? order.rows[0].customerCode : orderCode;
    if (typeof key !== "string") throw new Error("Cari ilişkisi doğrulanamadı.");
    const requiresCustomer = source.relation.verifyCustomer;
    const relatedCustomer = requiresCustomer ? order.rows[0].customerCode : undefined;
    if (requiresCustomer && (typeof relatedCustomer !== "string" || !relatedCustomer)) throw new Error("Belgenin cari ilişkisi doğrulanamadı.");
    const preview = await readSource(run, source, fields, key, signal, typeof relatedCustomer === "string" ? relatedCustomer : undefined);
    if (source.relation.cardinality === "optionalOne" && preview.totalCount > 1) throw new Error(`${source.label}: ilişki tekil değil.`);
    previews.push(preview);
  }
  return previews;
}

export const authorizedReportRunner = (token: string): RunReport => (request, signal) =>
  api<ReportSourceResult>("/api/reports/run", token, { method: "POST", body: JSON.stringify(request), signal });

export function isApprovedSourceSelection(value: unknown): value is SourceSelection {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  try { validateSourceSelection(value as SourceSelection); return true; }
  catch { return false; }
}

export function sourceSelectionKey(selection?: SourceSelection) {
  return JSON.stringify(approvedReportSources.flatMap(source =>
    selection?.[source.id] ? [[source.id, selection[source.id]]] : []));
}
export const sameApprovedSources = (left?: SourceSelection, right?: SourceSelection) =>
  sourceSelectionKey(left) === sourceSelectionKey(right);

export type SourcePrintData = { documentCode: string; selection: SourceSelection; sources: SourcePreview[] };

export function completeApprovedSourceData(documentCode: string, selection: SourceSelection, sources: SourcePreview[]): SourcePrintData {
  validateSourceSelection(selection);
  const ids = approvedReportSources.filter(source => selection[source.id]).map(source => source.id);
  if (sources.length !== ids.length || sources.some((source, index) =>
    source.source !== ids[index] || source.truncated || source.totalCount !== source.rows.length ||
    JSON.stringify(source.columns) !== JSON.stringify(selection[source.source]) ||
    source.rows.some(row => source.columns.some(column => !Object.hasOwn(row, column) ||
      !(row[column] === null || ["string", "number", "boolean"].includes(typeof row[column]))))))
    throw new Error("Kaynak verisinin tamamı doğrulanamadı. Baskı engellendi.");
  return { documentCode, selection, sources };
}

const escapeHtml = (value: unknown) => String(value ?? "—").replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

export function renderApprovedSources(documentCode: string, selection: SourceSelection | undefined, data: SourcePrintData | undefined, editor: boolean, rules?: SourceRules): string {
  if (!selection) return "";
  const selected = approvedReportSources.filter(source => selection[source.id]);
  if (editor) return selected.map(source => `<table data-nx-approved-source><thead><tr><th colspan="${selection[source.id]!.length}">${escapeHtml(source.label)}</th></tr><tr>${selection[source.id]!.map(field => `<th>${escapeHtml(source.fields.find(([key]) => key === field)?.[1])}</th>`).join("")}</tr></thead><tbody><tr>${selection[source.id]!.map(field => `<td>[${escapeHtml(source.fields.find(([key]) => key === field)?.[1])}]</td>`).join("")}</tr></tbody></table>`).join("");
  if (!data || data.documentCode !== documentCode || !sameApprovedSources(selection, data.selection))
    return '<p data-nx-approved-source-unavailable>Onaylı veri kaynağı doğrulanamadı. Baskı engellendi.</p>';
  let sources: SourcePreview[];
  try {
    completeApprovedSourceData(documentCode, selection, data.sources);
    if (rules && !validSourceRules(rules, selection)) throw new Error("Geçersiz kaynak filtresi veya sıralaması.");
    sources = data.sources.map(source => applySourceRules(source, rules?.[source.source]));
  }
  catch { return '<p data-nx-approved-source-unavailable>Onaylı veri kaynağı doğrulanamadı. Baskı engellendi.</p>'; }
  return sources.map(result => {
    const source = approvedReportSources.find(candidate => candidate.id === result.source)!;
    const header = result.columns.map(field => `<th>${escapeHtml(source.fields.find(([key]) => key === field)?.[1])}</th>`).join("");
    const rows = result.rows.map(row => `<tr>${result.columns.map(column => `<td>${escapeHtml(row[column])}</td>`).join("")}</tr>`).join("");
    return `<table data-nx-approved-source><thead><tr><th colspan="${result.columns.length}">${escapeHtml(source.label)}</th></tr><tr>${header}</tr></thead><tbody>${rows || `<tr><td colspan="${result.columns.length}">Kayıt yok</td></tr>`}</tbody></table>`;
  }).join("");
}
