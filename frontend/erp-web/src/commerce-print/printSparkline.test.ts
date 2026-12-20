import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { printSparklineData, renderPrintSparkline, type PrintSparkline } from "./printSparkline";
import { samePrintToolbox } from "./printToolbox";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

const spark: PrintSparkline={id:"tool-1",type:"sparkline",position:{x:20,y:20,width:58,height:22},
  measure:"gross",pointLimit:5,highlights:true,color:"#332f9a"};
const order=preparePrintableDocument("sales-order",{code:"QA-SPARK",currencyCode:"TRY",grandTotal:60,lines:[
  {lineTotal:500,taxAmount:100},{lineTotal:15.01,taxAmount:0},{taxAmount:-1.5},{lineTotal:-7.02},
  {lineTotal:30.05,taxAmount:9},{lineTotal:8.03,vatAmount:-1},
]})!;
const design={...newSalesOrderDesign(),toolbox:[spark]};

it("keeps source order and window size and uses a separate number for tax", () => {
  expect(printSparklineData(spark,order)).toEqual({values:[150100n,null,-70200n,300500n,80300n],
    min:-70200n,max:300500n,total:6,missing:1});
  expect(printSparklineData({...spark,measure:"tax"},order).values).toEqual([0n,-15000n,null,90000n,-10000n]);
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(samePrintToolbox([spark],[{...spark}])).toBe(true);
  expect(samePrintToolbox([spark],[{...spark,highlights:false}])).toBe(false);
});

it("breaks the path at missing data and prints highlights and actual last point", () => {
  const template={...standardPrintTemplate("sales-order"),salesOrderDesign:design};
  for(const editor of [true,false]){
    const doc=new DOMParser().parseFromString(buildCommercePrintHtml(order,template,false,editor),"text/html");
    const el=doc.querySelector(".nx-print-sparkline")!;
    const path=el.querySelector("[data-spark-path]")!;
    expect(path.getAttribute("d")?.match(/M/g)).toHaveLength(2);
    expect(path.getAttribute("d")?.match(/L/g)).toHaveLength(2);
    expect(el.querySelector("[data-spark-zero]")).not.toBeNull();
    expect(el.querySelector('[data-spark-marker="min"]')).not.toBeNull();
    expect(el.querySelector('[data-spark-marker="max"]')).not.toBeNull();
    expect(el.textContent).toContain("Son satır: 8,03");
    expect(el.textContent).toContain("Son 5 / 6 satır. 1 satırda değer yok.");
  }
  expect(renderPrintSparkline({...spark,highlights:false},order)).not.toContain('data-spark-marker="min"');
  expect(renderPrintSparkline({...spark,highlights:false},{...order,lines:[order.lines[0]!]})).toContain('data-spark-marker="isolated"');
  expect(renderPrintSparkline(spark,{...order,currency:""})).toContain("data-sparkline-unavailable");
});
it("rejects unsupported or accidentally persisted series options", () => {
  for(const invalid of [{...spark,measure:"subtotal"},{...spark,pointLimit:4},{...spark,pointLimit:61},{...spark,highlights:null},
    {...spark,color:"#fff;opacity:0"},{...spark,points:[1,2,3]}]){
    expect(isSalesOrderDesign({...design,toolbox:[invalid]})).toBe(false);
  }
});
