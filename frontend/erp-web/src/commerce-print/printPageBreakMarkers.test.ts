import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { measurePrintPageBreakTargets, pageBreakAttribute, updatePrintPageBreaks, validPrintPageBreaks } from "./printPageBreaks";
import { newSalesOrderDesign } from "./salesOrderDesign";

it("maps visible guide regions into one anchor for each printable boundary", () => {
  expect(measurePrintPageBreakTargets([
    { section:"title",top:8,height:12 },
    { section:"freeRows",top:42,height:8 },
    { section:"totals",top:80,height:6 },
    { section:"freeHeader",top:37,height:3 },
    { section:"pageFooter",top:87,height:4 },
    { section:"footer",top:99,height:7 },
    { section:"vatDetail",top:70,height:6 },
  ])).toEqual([{section:"rows",top:37,bottom:50},{section:"totals",top:80,bottom:86},{section:"footer",top:99,bottom:100}]);
});
it("moves or removes a marker using only the original canonical page break schema", () => {
  const initial=updatePrintPageBreaks(undefined,undefined,"footer");
  const added=updatePrintPageBreaks(initial,undefined,"rows");
  expect(added).toEqual(["rows","footer"]);
  expect(updatePrintPageBreaks(added,"footer","totals")).toEqual(["rows","totals"]);
  expect(updatePrintPageBreaks(added,undefined,"rows")).toEqual(added);
  expect(updatePrintPageBreaks(initial,"footer")).toEqual([]);
  expect(validPrintPageBreaks(added)).toBe(true);
  expect(initial).toEqual(["footer"]);
});
it("renders only existing section anchors, without adding printable design marker labels", () => {
  const record=preparePrintableDocument("sales-order",{code:"QA-BREAK",currencyCode:"TRY",grandTotal:33,lines:[{stockCode:"TEST",lineTotal:33}]})!;
  const template={...standardPrintTemplate("sales-order"),salesOrderDesign:{...newSalesOrderDesign(),pageBreaks:updatePrintPageBreaks(["rows"],undefined,"totals")}};
  const doc=new DOMParser().parseFromString(buildCommercePrintHtml(record,template),"text/html");
  const native=[...doc.querySelectorAll("main > ["+pageBreakAttribute+"]")];
  expect(native.map(node=>node.tagName)).toEqual(["TABLE","SECTION"]);
  expect(native[1]?.classList.contains("totals")).toBe(true);
  expect(doc.querySelector("[data-page-break-marker]")).toBeNull();
  expect(doc.body.textContent).not.toContain("Sayfa Sonu ayarları");
});
