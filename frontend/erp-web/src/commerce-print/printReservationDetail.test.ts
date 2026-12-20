import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { defaultReservationDetail, readReservationRows, renderReservationDetail, validReservationDetail } from "./printReservationDetail";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

const filled = { lineNumber: 1, stockCode: "QA <A>", unitCode: "ADET", reservationWarehouseName: "Merkez & 1", quantity: 12, reservedQuantity: 3.5, unitPrice:2, lineTotal:24 };
const unfilled = { ...filled, lineNumber: 2, unitCode: "KOLİ", stockCode: "QA-B", reservationWarehouseName: null, reservedQuantity: 0 };

it("uses only present authorized per-line quantities without inferring transfers, stock, bases or units", () => {
  expect(readReservationRows([filled, unfilled])).toMatchObject([{ number:1, code:"QA <A>", unit:"ADET", warehouse:"Merkez & 1", ordered:12, reserved:3.5 },
    { number:2, code:"QA-B", unit:"KOLİ", warehouse:"", ordered:12, reserved:0 }]);
  for (const bad of [{ ...filled, reservationWarehouseName: null }, { ...filled, reservedQuantity: undefined },
    { ...filled, reservedQuantity: -1 }, { ...filled, quantity: "12" }])
    expect(readReservationRows([bad, unfilled])).toBeUndefined();
  expect(readReservationRows([filled, filled])).toBeUndefined();
  expect(readReservationRows(Array(501).fill(filled))).toBeUndefined();
});

it("prints only the selected snapshot lines in an independent table and preserves the order table and totals", () => {
  const record = preparePrintableDocument("sales-order", {code:"QA-1", currencyCode:"TRY", grandTotal:48, lines:[filled,unfilled]})!;
  const design = newSalesOrderDesign();
  const detail = { ...defaultReservationDetail(), title: "<Rezervasyon>", newPage:true };
  for (const bad of [null, {...detail, scope:"outstanding"}, {...detail, value:1}, {...detail,newPage:"true"}])
    expect(validReservationDetail(bad)).toBe(false);
  expect(isSalesOrderDesign({...design,reservationDetail:detail})).toBe(true);
  const template=standardPrintTemplate("sales-order");
  const dom=(html: string)=>new DOMParser().parseFromString(html,"text/html");
  const base=dom(buildCommercePrintHtml(record,{...template,salesOrderDesign:design}));
  const all=dom(buildCommercePrintHtml(record,{...template,salesOrderDesign:{...design,reservationDetail:{...detail,scope:"all"}}}));
  const table=all.querySelector("[data-nx-reservation-detail]")!;
  expect(table.querySelector("thead")?.textContent).toContain("<Rezervasyon>");
  expect(table.querySelectorAll("tbody tr")).toHaveLength(2);
  expect(table.querySelector("tbody")?.textContent).toContain("Merkez & 1");
  expect(all.querySelector("main > table:not([data-nx-reservation-detail])")?.textContent).toBe(base.querySelector("main > table")?.textContent);
  expect(all.querySelector(".totals")?.textContent).toBe(base.querySelector(".totals")?.textContent);
  expect(dom(renderReservationDetail(detail,record.reservationRows)).querySelectorAll("tbody tr")).toHaveLength(1);
  expect(renderReservationDetail(detail,[])).toBe("");
});
