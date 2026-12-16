import type { OrderPreview, PreviewLineRequest, PreviewTax } from "./documentApi";

/** A customerless order can show an estimate, but never combine unlike currencies. */
export function estimateOrderBeforeCustomer(lines: readonly PreviewLineRequest[]): OrderPreview | null {
  const codeOf = (line: PreviewLineRequest) => line.currencyCode?.trim().toUpperCase() ?? "";
  const currencyCode = lines[0] ? codeOf(lines[0]) : "";
  if (!/^[A-Z]{3}$/.test(currencyCode) || lines.some(line => codeOf(line) !== currencyCode ||
    line.exchangeRateToQuoteCurrency !== undefined || !Number.isFinite(line.quantity) || line.quantity <= 0 ||
    !Number.isFinite(line.unitPrice) || line.unitPrice < 0 || !Number.isFinite(line.discountPercent) ||
    line.discountPercent < 0 || line.discountPercent > 100 || !Number.isFinite(line.vatPercent) ||
    line.vatPercent < 0 || line.vatPercent > 100)) return null;

  const round = (value: number) => Math.round(value + Number.EPSILON * value);
  const vat = new Map<number, { base: number; amount: number }>();
  let netTotal = 0, discountTotal = 0, taxTotal = 0, grandTotal = 0;
  const amounts = [];
  for (const line of lines) {
    const entered = round(line.quantity * line.unitPrice * 100);
    const subtotal = line.isVatIncluded ? round(entered / (1 + line.vatPercent / 100)) : entered;
    const discount = round(subtotal * line.discountPercent / 100);
    const taxable = subtotal - discount;
    const tax = round(taxable * line.vatPercent / 100);
    const total = taxable + tax;
    netTotal += subtotal; discountTotal += discount; taxTotal += tax; grandTotal += total;
    if (![netTotal, discountTotal, taxTotal, grandTotal].every(Number.isSafeInteger)) return null;
    const group = vat.get(line.vatPercent) ?? { base: 0, amount: 0 };
    vat.set(line.vatPercent, { base: group.base + taxable, amount: group.amount + tax });
    amounts.push({ rowKey: line.rowKey, lineSubtotal: subtotal / 100, discountAmount: discount / 100,
      taxAmount: tax / 100, lineTotal: total / 100, enteredCurrencyCode: currencyCode });
  }
  const taxes: PreviewTax[] = [...vat].map(([rate, row]) => ({ code: "VAT", name: "KDV", rate, treatment: "Additive",
    taxableAmount: row.base / 100, amount: row.amount / 100 }));
  return { currencyCode, subtotal: netTotal / 100, discountTotal: discountTotal / 100, taxTotal: taxTotal / 100,
    grandTotal: grandTotal / 100, lines: amounts, taxes };
}
