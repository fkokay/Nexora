import { expect, it } from "vitest";
import { defaultVerticalPrint, renderVerticalPrint, sameVerticalPrint, validVerticalPrint } from "./printVerticalRows";
import { pageBreakAttribute } from "./printPageBreaks";
import { newSalesOrderDesign } from "./salesOrderDesign";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";

const source = { code: "QA", currencyCode: "TRY", grandTotal: 175.17, lines: ["A-100", "B-101", "C-102"].map(stockCode =>
  ({ stockCode, stockName: stockCode + " Name", quantity: 2, unitCode: "ADET", unitPrice: 10, lineTotal: 20 })) };
const record = preparePrintableDocument("sales-order", source)!;
const band = { ...defaultVerticalPrint, flow: "acrossOnly" as const };
const paper = { widthMm: 130, heightMm: 200 };
const doc = (enabled: boolean) => new DOMParser().parseFromString(buildCommercePrintHtml(record, {
  ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...newSalesOrderDesign(), paper, verticalRows: { ...band, enabled } },
}), "text/html");

it("lays out one detail column per record, breaks by strip, and reserves a trailing summary only once", () => {
  const vertical = doc(true);
  expect(Array.from(vertical.querySelectorAll("[data-nx-vertical-detail]")).map(node => node.textContent)).toEqual(["Kalem 1", "Kalem 2", "Kalem 3"]);
  const strips = [...vertical.querySelectorAll("[data-nx-vertical-strip]")];
  expect(strips).toHaveLength(2);
  expect(strips[0]?.hasAttribute(pageBreakAttribute)).toBe(false);
  expect(strips[1]?.hasAttribute(pageBreakAttribute)).toBe(true);
  expect(strips[0]?.querySelector("[data-nx-vertical-summary]")).toBeNull();
  expect(strips[1]?.querySelector("[data-nx-vertical-summary]")?.textContent).toBe("Kalem sayısı3");
  expect(vertical.querySelector(".totals")?.textContent).toContain("175,17 TRY");
  expect(vertical.querySelector("main > table")).toBeNull();
  expect(doc(false).querySelectorAll("main > table tbody tr")).toHaveLength(3);
});
it("groups vertical strips at two levels without changing original line indexes or double-counting totals", () => {
  const lines = [
    { item:"A", unit:"EA", groupAmount:11 }, { item:"B", unit:"BOX", groupAmount:12 },
    { item:"A", unit:"EA", groupAmount:13 }, { item:"A", unit:"BOX", groupAmount:14 },
    { item:"A", unit:"EA", groupAmount:15 }, { item:"B", unit:"EA", groupAmount:16 },
  ];
  const settings = { config:{ ...band, flow:"acrossThenDown" as const }, paper, lines, currency:"TRY",
    label:(id:string) => id, value:(line:typeof lines[number]) => line.item,
    design:false, firstBreak:false, grouping:"stockCode" as const, innerGrouping:"unit" as const, repeatGroupHeader:true, startGroupsOnNewPage:true };
  const vertical = new DOMParser().parseFromString(renderVerticalPrint(settings),"text/html");
  const strips = [...vertical.querySelectorAll("[data-nx-vertical-strip]")];
  expect(strips.map(el => el.querySelector("[data-nx-vertical-inner-head]")?.textContent)).toEqual(["Birim: EA","Birim: EA","Birim: BOX","Birim: BOX","Birim: EA"]);
  expect(strips.filter(el => el.hasAttribute(pageBreakAttribute))).toEqual([strips[3]]);
  expect([...vertical.querySelectorAll("[data-nx-vertical-detail]")].map(el => el.getAttribute("data-nx-vertical-detail"))).toEqual(["1","3","5","4","2","6"]);
  expect([...vertical.querySelectorAll("[data-nx-vertical-inner-total] strong")].map(el => el.textContent)).toEqual(["39 TRY","14 TRY","12 TRY","16 TRY"]);
  expect([...vertical.querySelectorAll(".nx-print-vertical-group-total:not([data-nx-vertical-inner-total])")].map(el => el.textContent?.split(": ").at(-1))).toEqual(["53 TRY","28 TRY"]);
  expect(vertical.querySelectorAll("[data-nx-vertical-summary]")).toHaveLength(1);
  expect(vertical.querySelector("[data-nx-vertical-summary] strong")?.textContent).toBe("6");
  expect(renderVerticalPrint({ ...settings, groupFooterHidden:true })).not.toContain("data-nx-vertical-inner-total");
});
it("fits a custom total column and reads trusted document totals without mixing in displayed line values", () => {
  const value = { ...band, total: "grandTotal" as const, totalMm: 40 };
  const medium = { ...paper, widthMm: 150 };
  expect(validVerticalPrint(value, paper)).toBe(true);
  expect(validVerticalPrint({ ...value, totalMm: 42 }, paper)).toBe(false);
  expect(validVerticalPrint({ ...value, totalMm: null }, medium)).toBe(false);
  expect(validVerticalPrint({ ...value, totalMm: 18.5 }, medium)).toBe(false);
  expect(validVerticalPrint({ ...value, totalMm: 80, total:"none" }, paper)).toBe(true);
  expect(validVerticalPrint({ ...value, totalMm: 80, enabled:false }, paper)).toBe(true);
  expect(sameVerticalPrint(value, { ...value, totalMm:39 })).toBe(false);
  expect(sameVerticalPrint(band, { ...band, totalMm:24 })).toBe(false);
  const withSummary = (currency: string, total: typeof value.total | "taxTotal" | "discountTotal", amounts?: { grandTotal?: number; taxTotal?: number; discountTotal?: number }) =>
    new DOMParser().parseFromString(renderVerticalPrint({ config:{ ...value,total },paper:medium,lines:record.lines,currency,
      label:id=>id,value:()=> "fake display",design:false,firstBreak:false,amounts }),"text/html");
  const all = withSummary("TRY","grandTotal",{ grandTotal:175.17 });
  expect(all.querySelectorAll("[data-nx-vertical-summary]")).toHaveLength(1);
  expect(all.querySelector("[data-nx-vertical-money] strong")?.textContent).toBe("175,17 TRY");
  expect(all.querySelector('[data-nx-vertical-summary]')?.closest("table")?.querySelector("col:last-child")?.getAttribute("style")).toBe("width:40mm");
  expect(withSummary("TRY","taxTotal",{ taxTotal:0 }).querySelector("[data-nx-vertical-money] strong")?.textContent).toBe("0 TRY");
  expect(withSummary("USD","discountTotal",{ discountTotal:2.5 }).querySelector("[data-nx-vertical-money] strong")?.textContent).toBe("2,5 USD");
  expect(withSummary("TRY","grandTotal",{}).querySelector("[data-nx-vertical-money] strong")?.textContent).toBe("—");
  expect(withSummary("","grandTotal",{ grandTotal:175.17 }).querySelector("[data-nx-vertical-money] strong")?.textContent).toBe("—");
});
it("rejects duplicate or missing fields and measurements that do not fit", () => {
  expect(validVerticalPrint(band, paper)).toBe(true);
  expect(validVerticalPrint({ ...band, fields: ["item","item"] }, paper)).toBe(false);
  expect(validVerticalPrint({ ...band, fields: ["total"] }, paper)).toBe(false);
  expect(validVerticalPrint({ ...band, detailMm: 110 }, paper)).toBe(false);
  expect(validVerticalPrint({ ...band, enabled: false, detailMm: 110 }, paper)).toBe(true);
  const rows = renderVerticalPrint({ config: band, paper, lines: [], currency: "TRY", label: id => id,
    value: () => "", design: false, firstBreak: true });
  expect(rows).toBe("");
});