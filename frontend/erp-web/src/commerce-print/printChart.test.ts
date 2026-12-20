import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { printChartData, type PrintChart } from "./printChart";
import { samePrintToolbox } from "./printToolbox";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

const chart: PrintChart = { id:"tool-1", type:"chart", position:{x:22,y:18,width:65,height:30},
  groupBy:"stockCode", measure:"gross", maxCategories:3, color:"#123456" };
const lines = [{ stockCode:"A", unitCode:"EA", lineTotal:0.1 }, { stockCode:"A", unitCode:"EA", lineTotal:0.2 },
  { stockCode:"B", unitCode:"BOX", lineTotal:-0.25 }, { stockCode:"<C>", unitCode:"EA", lineTotal:0.001 },
  { stockCode:"D", unitCode:"EA", lineTotal:0 }];
const record=preparePrintableDocument("sales-order",{code:"QA-CHART",currencyCode:"TRY",grandTotal:.051,lines})!;
const design={...newSalesOrderDesign(),toolbox:[chart]};
const template={...standardPrintTemplate("sales-order"),salesOrderDesign:design};

it("sums fractional and negative line prices exactly and shows the grade limit and signed axis", () => {
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(printChartData(chart,record)).toEqual({points:[{label:"A",amount:3000n},{label:"B",amount:-2500n},{label:"<C>",amount:10n}],omitted:1});
  for (const editor of [true,false]) {
    const doc=new DOMParser().parseFromString(buildCommercePrintHtml(record,template,false,editor),"text/html");
    const plot=doc.querySelector(".nx-print-column-chart")!;
    expect([...plot.querySelectorAll("[data-chart-value]")].map(el=>el.getAttribute("data-chart-value"))).toEqual(["0,3","-0,25","0,001"]);
    expect(plot.querySelector('[data-chart-label="<C>"]')?.textContent).toContain("<C>");
    expect(plot.querySelector("c")).toBeNull();
    expect(plot.textContent).toContain("1 grup gösterilmedi.");
    expect(plot.getAttribute("style")).not.toContain("--chart-zero:100%");
    const bare = new DOMParser().parseFromString(buildCommercePrintHtml(record,{...template,salesOrderDesign:newSalesOrderDesign()},false,editor),"text/html");
    expect(doc.querySelector(".totals")?.textContent).toBe(bare.querySelector(".totals")?.textContent);
  }
});

it("counts rows separately for each unit and never silently turns unavailable money into zero", () => {
  const count: PrintChart={...chart,measure:"lineCount",groupBy:"unit"};
  expect(printChartData(count,record).points).toEqual([{label:"EA",amount:4n},{label:"BOX",amount:1n}]);
  const missing={...record,lines:[...record.lines,{...record.lines[0]!,groupAmount:undefined}]};
  expect(printChartData(chart,missing).unavailable).toBe("amount");
  expect(printChartData(count,missing).points[0]?.amount).toBe(5n);
  expect(printChartData(chart,{...record,lines:[]}).unavailable).toBe("empty");
  expect(buildCommercePrintHtml(missing,template)).not.toContain('data-chart-value=');
});

it("stores only validated chart settings and detects a changed API response", () => {
  for (const invalid of [{...chart,measure:"cost"},{...chart,groupBy:"unitPrice"},{...chart,maxCategories:0},{...chart,maxCategories:8.5},
    {...chart,color:"#fff;background:red"},{...chart,points:[]},{...chart,formatter:"expr"}]) {
    expect(isSalesOrderDesign({...design,toolbox:[invalid]})).toBe(false);
  }
  expect(samePrintToolbox([chart],[{...chart}])).toBe(true);
  expect(samePrintToolbox([chart],[{...chart,maxCategories:6}])).toBe(false);
});
