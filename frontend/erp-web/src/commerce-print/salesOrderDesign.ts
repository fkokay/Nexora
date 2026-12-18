export const salesOrderFields = {
  documentNo: "Belge no", documentDate: "Belge tarihi", customerName: "Müşteri",
  deliveryDate: "Teslim tarihi", project: "Proje", currency: "Para birimi",
} as const;
export const salesOrderColumns = { item: "Stok / Hizmet", quantity: "Miktar / Birim", price: "Birim fiyat", total: "Tutar" } as const;
export type SalesOrderField = keyof typeof salesOrderFields;
export type SalesOrderColumn = keyof typeof salesOrderColumns;
export type SalesOrderFieldBand = "headerFields" | "footerFields";
export type SalesOrderDesign = { version: 1; headerFields: SalesOrderField[]; footerFields: SalesOrderField[]; lineColumns: SalesOrderColumn[] };
export const salesOrderFieldIds = Object.keys(salesOrderFields) as SalesOrderField[];
export const salesOrderColumnIds = Object.keys(salesOrderColumns) as SalesOrderColumn[];
const designKeys = ["version", "headerFields", "footerFields", "lineColumns"];
export const newSalesOrderDesign = (): SalesOrderDesign => ({ version: 1, headerFields: [], footerFields: [], lineColumns: [...salesOrderColumnIds] });

export function isSalesOrderDesign(value: unknown): value is SalesOrderDesign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== designKeys.length || !keys.every(key => designKeys.includes(key))) return false;
  const design = value as Partial<SalesOrderDesign>;
  if (design.version !== 1 || !Array.isArray(design.headerFields) || !Array.isArray(design.footerFields)
    || !Array.isArray(design.lineColumns) || design.lineColumns.length !== salesOrderColumnIds.length) return false;
  const fields = [...design.headerFields, ...design.footerFields];
  return fields.length <= salesOrderFieldIds.length && new Set(fields).size === fields.length
    && fields.every(field => salesOrderFieldIds.includes(field))
    && new Set(design.lineColumns).size === salesOrderColumnIds.length && design.lineColumns.every(column => salesOrderColumnIds.includes(column));
}

export function moveSalesOrderItem<T>(order: readonly T[], item: T, before: T | null): T[] {
  if (item === before) return [...order];
  const result = order.filter(candidate => candidate !== item);
  const index = before === null ? -1 : result.indexOf(before);
  if (index < 0) result.push(item);
  else result.splice(index, 0, item);
  return result;
}
