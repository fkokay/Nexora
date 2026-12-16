import { expect, it } from "vitest";
import { estimateOrderBeforeCustomer } from "./orderDraftEstimate";

const line = { rowKey: "a", quantity: 2, unitPrice: 252, discountPercent: 0, vatPercent: 20, currencyCode: "TRY" };
it("rounds line tax and handles VAT-inclusive discounted amounts", () => {
  expect(estimateOrderBeforeCustomer([line])).toMatchObject({ subtotal: 504, taxTotal: 100.8, grandTotal: 604.8 });
  expect(estimateOrderBeforeCustomer([{ ...line, quantity: 1, unitPrice: 120, isVatIncluded: true, discountPercent: 10 }]))
    .toMatchObject({ subtotal: 100, discountTotal: 10, taxTotal: 18, grandTotal: 108 });
  expect(estimateOrderBeforeCustomer([{ ...line, quantity: 1, unitPrice: 1.005, vatPercent: 0 }])?.grandTotal).toBe(1.01);
});
it("does not produce a misleading single total from mixed or unknown currencies", () => {
  expect(estimateOrderBeforeCustomer([line, { ...line, currencyCode: "EUR" }])).toBeNull();
  expect(estimateOrderBeforeCustomer([{ ...line, currencyCode: undefined }])).toBeNull();
  expect(estimateOrderBeforeCustomer([{ ...line, exchangeRateToQuoteCurrency: 1 }])).toBeNull();
});
