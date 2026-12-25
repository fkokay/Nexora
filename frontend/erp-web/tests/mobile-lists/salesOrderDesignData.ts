import type { BelgeComponent } from "../../src/page-templates/documentTemplateModel";

export const belgeComponents: BelgeComponent[] = [
  { id: "baslik", type: "documentFields", props: { slot: "fields", fields: ["code", "customerId", "orderDate", "requestedDeliveryDate", "salespersonEmployeeId", "projectId"], labels: { customerId: "Cari" } } },
  { id: "satirlar", type: "documentLines", props: { slot: "lines", columns: ["stockItemId", "quantity", "unitCode", "unitPrice", "discountPercent", "vatPercent", "availableQuantity", "lineTotal", "deliveredQuantity"], labels: {}, density: "normal" } },
  { id: "toplamlar", type: "documentSummary", props: { slot: "summary", vatBreakdown: true, activity: true } },
];

export const model = {
  code: "satis.siparis", label: "Satış siparişi",
  fields: [
    { code: "code", label: "Sipariş no", type: "text", required: false, optionsOperation: null, readOnly: true },
    { code: "customerId", label: "Müşteri", type: "lookup", required: true, optionsOperation: "cari.listele", readOnly: false, linkPage: "customer-create", linkIdField: "customerId" },
    { code: "orderDate", label: "Sipariş tarihi", type: "date", required: true, optionsOperation: null, readOnly: false },
    { code: "requestedDeliveryDate", label: "İstenen teslim tarihi", type: "date", required: false, optionsOperation: null, readOnly: false },
    { code: "salespersonEmployeeId", label: "Plasiyer", type: "lookup", required: false, optionsOperation: "ik.personel.listele", readOnly: false },
    { code: "projectId", label: "Proje", type: "lookup", required: false, optionsOperation: "proje.listele", readOnly: false },
  ],
  lineColumns: [
    { code: "stockItemId", label: "Stok", type: "lookup", required: true, calculated: false, optionsOperation: "stok.kart.listele", visibleFrom: null },
    { code: "quantity", label: "Miktar", type: "number", required: true, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "unitCode", label: "Birim", type: "lookup", required: false, calculated: false, optionsOperation: "stok.kart.birimleri", visibleFrom: null },
    { code: "unitPrice", label: "Birim fiyat", type: "number", required: true, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "discountPercent", label: "İsk. %", type: "number", required: false, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "vatPercent", label: "KDV %", type: "number", required: false, calculated: false, optionsOperation: null, visibleFrom: null },
    { code: "availableQuantity", label: "Kullanılabilir", type: "number", required: false, calculated: true, optionsOperation: null, visibleFrom: null },
    { code: "lineTotal", label: "Tutar", type: "money", required: false, calculated: true, optionsOperation: null, visibleFrom: null },
    { code: "deliveredQuantity", label: "Sevk edilen", type: "number", required: false, calculated: true, optionsOperation: null, visibleFrom: "Open" },
  ],
  states: [
    { code: "Draft", label: "Taslak", terminal: false }, { code: "PendingApproval", label: "Onay bekliyor", terminal: false },
    { code: "Open", label: "Onaylı", terminal: false }, { code: "Fulfilled", label: "Sevk edildi", terminal: false },
    { code: "Invoiced", label: "Faturalandı", terminal: false }, { code: "Cancelled", label: "İptal", terminal: true },
  ],
  transitions: [
    { code: "onayla", label: "Onayla", from: ["Draft"], to: "Open", operation: "satis.siparis.onayla", requiresReason: false },
    { code: "onayiGeriAl", label: "Onayı geri al", from: ["Open"], to: "Draft", operation: "satis.siparis.onayiGeriAl", requiresReason: false },
    { code: "iptal", label: "İptal et", from: ["Draft", "Open"], to: "Cancelled", operation: "satis.siparis.iptal", requiresReason: true },
  ],
  fills: { stockItemId: ["unitCode", "unitPrice", "vatPercent", "discountPercent", "currencyCode", "availableQuantity"] },
};

export const ORDER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
export const CUSTOMER = "cccccccc-cccc-cccc-cccc-cccccccccccc";

const line = (n: number, code: string, quantity: number, price: number, vat: number, total: number, delivered = 0) => ({
  lineNumber: n, stockItemId: `0000000${n}-0000-0000-0000-000000000000`, stockCode: code, stockName: `${code} adı`, unitCode: "ADET",
  quantity, unitPrice: price, discountPercent: 0, vatPercent: vat, lineSubtotal: quantity * price, discountAmount: 0,
  taxAmount: total - quantity * price, lineTotal: total, deliveredQuantity: delivered, remainingQuantity: quantity-delivered, enteredCurrencyCode: "TRY", enteredUnitPrice: price,
  enteredUnitCode: "KOLİ", isVatIncluded: false,
});

function orderDocument(status: string, transitions: string[]) {
  return {
    order: { id: ORDER, code: "SO-7", customerId: CUSTOMER, customerName: "Akdeniz Gıda", quoteId: "dddddddd-dddd-dddd-dddd-dddddddddddd", quoteCode: "QA-QUOTE-2", orderDate: "2026-11-26", currencyCode: "TRY", status,
      subtotal: 300, discountTotal: 0, taxTotal: 30, grandTotal: 330, requestedDeliveryDate: null, customFields: [{code:"notes",value:"QA synthetic order note"}],
      lines: [line(1, "ZYT-01", 2, 100, 20, 240, 1), line(2, "BAL-03", 1, 100, 10, 110)] },
    amounts: { currencyCode: "TRY", subtotal: 300, discountTotal: 0, taxTotal: 30, grandTotal: 330,
      vat: [{ rate: 10, taxableAmount: 100, amount: 10 }, { rate: 20, taxableAmount: 200, amount: 40 }] },
    allowedTransitions: transitions, activity: [], activityStartedLate: false,
  };
}


export const savedOrder = orderDocument("Open", []);
