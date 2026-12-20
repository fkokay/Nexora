import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { newSalesOrderDesign, isSalesOrderDesign } from "./salesOrderDesign";
import { pageBreakAttribute } from "./printPageBreaks";

const vat = [{ rate: 10, taxableAmount: 50.1, amount: 5.01 }, { rate: 20, taxableAmount: 100.05, amount: 20.01 }];
const fixture = { code: "TEST-1", currencyCode: "TRY", subtotal: 150.15, taxTotal: 25.02, grandTotal: 175.17,
  lines: [{ stockCode: "LINE-A" }, { stockCode: "LINE-B" }], totals: { vat } };
const design = { ...newSalesOrderDesign(), vatDetail: { title: "Özel KDV", newPage: false,
  subBand: { text: "<em>Not</em>", when: "zeroTax" as const, newPage: true } } };
const dom = (value = fixture, visible = false) => new DOMParser().parseFromString(buildCommercePrintHtml(
  preparePrintableDocument("sales-order", value)!, { ...standardPrintTemplate("sales-order"), salesOrderDesign: visible
    ? { ...design, vatDetail: { ...design.vatDetail, subBand: { ...design.vatDetail.subBand, when: "hasTax" } } } : design }), "text/html");

it("prints authorized KDV rows with kuruş, never recalculates, and excludes hidden break nodes", () => {
  expect(isSalesOrderDesign(design)).toBe(true);
  const doc = dom();
  expect(doc.querySelectorAll("main > table:not([data-nx-vat-detail]) tbody tr")).toHaveLength(2);
  expect(doc.querySelectorAll("[data-vat-row]")).toHaveLength(2);
  expect(doc.querySelector("[data-nx-vat-detail]")?.textContent).toContain("50,10 TRY");
  expect(doc.querySelector("[data-nx-vat-detail]")?.textContent).toContain("20,01 TRY");
  expect(doc.querySelector(".totals")?.textContent).toContain("175,17 TRY");
  expect(doc.querySelector("[" + pageBreakAttribute + "]")).toBeNull();
  expect(doc.querySelector("[data-nx-vat-sub-band]")).toBeNull();
  const shown = dom(fixture, true);
  expect(shown.querySelector("[data-nx-vat-sub-band]")?.textContent).toBe("<em>Not</em>");
  expect(shown.querySelector("[data-nx-vat-sub-band]")?.hasAttribute(pageBreakAttribute)).toBe(true);
  expect(shown.querySelector("em")).toBeNull();
});
it("suppresses the whole child report when the authorized child set is empty, absent or invalid", () => {
  for (const rows of [[], [{ ...vat[0], amount: Number.NaN }], [vat[0], vat[0]]]) {
    const doc = dom({ ...fixture, totals: { vat: rows } }, true);
    expect(doc.querySelector("[data-nx-vat-detail]")).toBeNull();
    expect(doc.querySelector("[data-nx-vat-sub-band]")).toBeNull();
    expect(doc.querySelectorAll("main > table tbody tr")).toHaveLength(2);
    expect(doc.querySelector(".totals")?.textContent).toContain("175,17 TRY");
  }
});