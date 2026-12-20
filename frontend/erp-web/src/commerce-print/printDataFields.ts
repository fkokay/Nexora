// Only values already authorized and returned as part of the printable document.
export const printDataFieldIds = ["documentNo", "documentDate", "deliveryDate", "project", "linkedOrder",
  "notes", "companyName", "customerName", "currency", "subtotal", "discountTotal", "taxTotal", "grandTotal"] as const;
export type PrintDataField = typeof printDataFieldIds[number];
export const isPrintDataField = (value: unknown): value is PrintDataField =>
  typeof value === "string" && (printDataFieldIds as readonly string[]).includes(value);
