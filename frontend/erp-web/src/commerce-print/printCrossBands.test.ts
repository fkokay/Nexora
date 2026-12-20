import { expect, it } from "vitest";
import { crossBandFragments, crossBandsAttribute, sameCrossBands, validCrossBands, type CrossBand } from "./printCrossBands";
import { newSalesOrderDesign, isSalesOrderDesign } from "./salesOrderDesign";
import { buildCommercePrintHtml, standardPrintTemplate, type PrintableDocument } from "./commercePrint";

const item: CrossBand = { id: "cross-test", kind: "line", startBand: "header", endBand: "totals", startOffsetMm: 2,
  endOffsetMm: 1, xMm: 3, widthMm: 0, stroke: "#451280", strokePt: 1.5 };
const space = { left: 12, right: 188, top: 12, bottom: 285 };

it("validates exact controls and preserves legacy designs", () => {
  expect(isSalesOrderDesign(newSalesOrderDesign())).toBe(true);
  expect(isSalesOrderDesign({ ...newSalesOrderDesign(), crossBands: [item] })).toBe(true);
  for (const value of [null, [], [item, item], [{ ...item, startBand: "footer" }], [{ ...item, widthMm: 5 }],
    [{ ...item, stroke: "red" }], [{ ...item, strokePt: Infinity }], [{ ...item, endOffsetMm: null }],
    [{ ...item, kind: "box", xMm: 490, widthMm: 11 }], [{ ...item, text: "" }]]) expect(validCrossBands(value)).toBe(false);
  expect(sameCrossBands([item], [{ ...item }])).toBe(true);
  expect(sameCrossBands([item], [{ ...item, xMm: 5 }])).toBe(false);
});

it("connects first start with last end across sheets and omits absent or out-of-paper anchors", () => {
  const measured = [{ header: { top: 12, bottom: 19 } }, { totals: { top: 82, bottom: 93 } }, { totals: { top: 21, bottom: 37 } }];
  expect(crossBandFragments(item, measured, space)).toEqual([
    { page: 0, left: 15, top: 14, width: 0, height: 271, first: true, last: false },
    { page: 1, left: 15, top: 12, width: 0, height: 273, first: false, last: false },
    { page: 2, left: 15, top: 12, width: 0, height: 24, first: false, last: true },
  ]);
  expect(crossBandFragments(item, measured.slice(0, 1), space)).toEqual([]);
  expect(crossBandFragments({ ...item, xMm: 190 }, measured, space)).toEqual([]);
});

it("writes validated config without putting components in normal print flow", () => {
  const record = { kind: "sales-order", code: "QA", status: "draft", company: "", party: "", date: "", lines: [], totals: [] } as unknown as PrintableDocument;
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...newSalesOrderDesign(), crossBands: [item] } };
  const source = new DOMParser().parseFromString(buildCommercePrintHtml(record, template), "text/html");
  expect(JSON.parse(source.querySelector("main")!.getAttribute(crossBandsAttribute)!)).toEqual([item]);
  expect(source.querySelector("[data-nx-cross-band-segment]")).toBeNull();
});
