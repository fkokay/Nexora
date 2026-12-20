import { expect, it } from "vitest";
import { groupedPrintRows, splitPrintGroupTables } from "./printRowGrouping";
import { newSalesOrderDesign, isSalesOrderDesign } from "./salesOrderDesign";
import { defaultVerticalPrint } from "./printVerticalRows";
import { runningHeaderHtml as escape } from "./printRunningHeader";

const data = [
  { item: "A", unit: "EA", groupAmount: 30 },
  { item: "C", unit: "BOX", groupAmount: 9 },
  { item: "A", unit: "BOX", groupAmount: 18 },
  { item: "A", unit: "EA", groupAmount: 11 },
];
const render = (footerHidden = false) => groupedPrintRows(data, "stockCode", 2, "TRY", escape,
  (_line, i) => `<tr><td>${i + 1}</td></tr>`, true, undefined, footerHidden, "unit");
const body = (html: string) => new DOMParser().parseFromString("<body>" + html + "</body>", "text/html");

it("orders nested groups without replacing original line indexes or duplicating totals", () => {
  const source = body("<table><tbody>" + render() + "</tbody></table>");
  expect([...source.querySelectorAll("[data-preflight-line-number]")].map(node => node.getAttribute("data-preflight-line-number"))).toEqual(["1","4","3","2"]);
  expect([...source.querySelectorAll('[data-print-inner-group="foot"] strong')].map(node => node.textContent)).toEqual(["41 TRY","18 TRY","9 TRY"]);
  expect([...source.querySelectorAll('[data-print-group-row="foot"]:not([data-print-inner-group]) strong')].map(node => node.textContent)).toEqual(["59 TRY","9 TRY"]);
  const split = body(splitPrintGroupTables("<table><tbody>" + render() + "</tbody></table>", true, true));
  expect(split.querySelectorAll("table")).toHaveLength(2);
  expect(split.querySelectorAll("table[data-nx-print-break-before]")).toHaveLength(1);
  expect(split.querySelectorAll('thead [data-print-inner-group]')).toHaveLength(0);
  expect(body("<table><tbody>" + render(true) + "</tbody></table>").querySelector('[data-print-group-row="foot"]')).toBeNull();
});

it("requires a distinct outer level in both horizontal and vertical layouts", () => {
  const base = newSalesOrderDesign();
  expect(isSalesOrderDesign({ ...base, rowGrouping:"stockCode", innerRowGrouping:"unit" })).toBe(true);
  expect(isSalesOrderDesign({ ...base, rowGrouping:"unit", innerRowGrouping:"stockCode", verticalRows:{ ...defaultVerticalPrint, enabled:false } })).toBe(true);
  expect(isSalesOrderDesign({ ...base, rowGrouping:"unit", innerRowGrouping:"unit" })).toBe(false);
  expect(isSalesOrderDesign({ ...base, innerRowGrouping:"unit" })).toBe(false);
  expect(isSalesOrderDesign({ ...base, rowGrouping:"stockCode", innerRowGrouping:"unit", verticalRows:{ ...defaultVerticalPrint, enabled:true } })).toBe(true);
});
