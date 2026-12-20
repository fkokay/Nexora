import { expect, it } from "vitest";
import { defaultFulfillmentDetail, renderFulfillmentDetail, readFulfillmentRows, validFulfillmentDetail } from "./printFulfillmentDetail";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { measureCrossBandBounds } from "./printCrossBands";

const complete = { lineNumber: 1, stockCode: "QA<&001", unitCode: "BASE", enteredUnitCode: "COLI", enteredUnitPrice: 500, enteredQuantity: 1,
  quantity: 12, deliveredQuantity: 10.5, remainingQuantity: 1.5, unitPrice: 40 };
const fulfilled = { ...complete, lineNumber: 2, stockCode: "QA-002", deliveredQuantity: 12, remainingQuantity: 0 };
const tableDoc = (html: string) => new DOMParser().parseFromString(html, "text/html");

it("fails closed for partial reads and renders actual stored values in the base unit", () => {
  expect(readFulfillmentRows([complete, { ...fulfilled, deliveredQuantity: undefined }])).toBeUndefined();
  expect(readFulfillmentRows([complete, complete])).toBeUndefined();
  expect(readFulfillmentRows([{ ...complete, remainingQuantity: -1 }])).toBeUndefined();
  const rows = readFulfillmentRows([complete, fulfilled]);
  const options = { ...defaultFulfillmentDetail(), scope: "outstanding" as const, newPage: true };
  const source = tableDoc(renderFulfillmentDetail(options, rows));
  expect(source.querySelector("[data-nx-print-break-before]")?.hasAttribute("data-nx-fulfillment-detail")).toBe(true);
  expect([...source.querySelectorAll("tbody td")].map(cell => cell.textContent)).toEqual(["1","QA<&001","BASE","12","10,5","1,5"]);
  expect(renderFulfillmentDetail(options, [rows![1]!])).toBe("");
  expect(renderFulfillmentDetail(options, undefined)).toBe("");
});

it("prints both separately sourced details after lines without mixing their semantics", () => {
  const document = preparePrintableDocument("sales-order", { code: "TEST", currencyCode: "TRY", lines: [complete, fulfilled],
    totals: { vat: [{ rate: 20, taxableAmount: 200, amount: 40 }] } })!;
  const design = { ...newSalesOrderDesign(), vatDetail: { title: "KDV dağılımı", newPage: false }, fulfillmentDetail: defaultFulfillmentDetail() };
  expect(isSalesOrderDesign(design)).toBe(true);
  const tpl = { ...standardPrintTemplate("sales-order"), salesOrderDesign: design };
  const source = tableDoc(buildCommercePrintHtml(document, tpl));
  expect([...source.querySelectorAll("main > table")].map(e => [e.hasAttribute("data-nx-vat-detail"),e.hasAttribute("data-nx-fulfillment-detail")]))
    .toEqual([[false,false],[true,false],[false,true]]);
  const table = source.querySelector("[data-nx-fulfillment-detail]")!;
  expect(table.querySelectorAll("tbody tr")).toHaveLength(2);
  expect(tableDoc(buildCommercePrintHtml(document, tpl, false, true)).querySelectorAll("[data-nx-fulfillment-detail] tbody tr")).toHaveLength(1);
  // A fulfillment appendix is not part of the primary row anchor used by contents/cross-band controls.
  const main = source.querySelector("main")!;
  (main.querySelector("table") as Element).getBoundingClientRect = () => new DOMRect(0,10,50,20);
  table.getBoundingClientRect = () => new DOMRect(0,80,50,400);
  expect(measureCrossBandBounds(main).rows?.bottom).toBeCloseTo(30 * 25.4 / 96);
  expect(validFulfillmentDetail({ ...defaultFulfillmentDetail(), source: "https://invalid.example" })).toBe(false);
});
