/** Shared document line dimensions: identifiers/rates stay compact, text has breathing room. */
export function documentLineWidth(code: string, inputType: string): number {
  if (code === "stockCode") return 112;
  if (code === "stockName") return 206;
  if (code === "stockItemId") return 242;
  if (code === "description") return 204;
  if (code === "unitCode" || code === "currencyCode") return 72;
  if (code === "quantity") return 92;
  if (code === "expenseAccountId") return 146;
  if (code === "vatRate" || code.endsWith("Percent")) return 84;
  if (code === "total" || code === "lineTotal") return 138;
  if (inputType === "checkbox") return 90;
  if (inputType === "number" || inputType === "calc") return 110;
  if (inputType === "lookup") return 180;
  return 144;
}
