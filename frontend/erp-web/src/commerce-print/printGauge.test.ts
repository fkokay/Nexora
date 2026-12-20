import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { normalizePrintGaugeTarget, printGaugeData, type PrintGauge } from "./printGauge";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { samePrintToolbox } from "./printToolbox";

const gauge:PrintGauge={id:"tool-1",type:"gauge",position:{x:18,y:14,width:50,height:34},measure:"grandTotal",target:"250.25",currency:"TRY",color:"#2f8573"};
const doc=preparePrintableDocument("sales-order",{code:"QA-GAUGE",currencyCode:"TRY",subtotal:180.1875,grandTotal:225.225,lines:[]})!;
const design={...newSalesOrderDesign(),toolbox:[gauge]};
const template={...standardPrintTemplate("sales-order"),salesOrderDesign:design};

it("uses the authorized document total exactly at four decimal places and respects currency", () => {
  expect(normalizePrintGaugeTarget(" 000250,2500 ")).toBe("250.25");
  expect(normalizePrintGaugeTarget("0,0001")).toBe("0.0001");
  expect(normalizePrintGaugeTarget("-0,05")).toBeUndefined();
  expect(normalizePrintGaugeTarget("0,0000")).toBeUndefined();
  expect(printGaugeData(gauge,doc)).toEqual({state:"ready",actual:"225,225",target:"250,25",ratio:"%90",arc:90,above:false,negative:false});
  expect(printGaugeData({...gauge,measure:"subtotal"},doc)).toMatchObject({state:"ready",ratio:"%72",actual:"180,1875"});
  expect(printGaugeData({...gauge,currency:"EUR"},doc)).toEqual({state:"currency"});
  expect(printGaugeData(gauge,{...doc,currency:""})).toEqual({state:"unavailable"});
  expect(printGaugeData(gauge,{...doc,formulaAmounts:{}})).toEqual({state:"unavailable"});
  expect(printGaugeData(gauge,{...doc,formulaAmounts:{grandTotal:0}})).toMatchObject({state:"ready",ratio:"%0",arc:0});
});

it("clamps the shape without obscuring negative, above-target, or half-cent percentage values", () => {
  const config={...gauge,target:"200"};
  expect(printGaugeData(config,{...doc,formulaAmounts:{grandTotal:250.25}})).toMatchObject({ratio:"%125,13",arc:100,above:true});
  expect(printGaugeData(config,{...doc,formulaAmounts:{grandTotal:-250.25}})).toMatchObject({ratio:"%-125,13",arc:0,negative:true});
  for(const editor of [false,true]){
    const parsed=new DOMParser().parseFromString(buildCommercePrintHtml(doc,template,false,editor),"text/html");
    const view=parsed.querySelector(".nx-print-gauge")!;
    expect(view.getAttribute("data-gauge-ratio")).toBe("%90");
    expect(view.querySelector("[data-gauge-arc]")?.getAttribute("stroke-dasharray")).toBe("90 100");
    expect(view.textContent).toContain("Hedef: 250,25 TRY");
    expect(view.textContent).toContain("Tutar: 225,225 TRY");
    const base=new DOMParser().parseFromString(buildCommercePrintHtml(doc,{...template,salesOrderDesign:newSalesOrderDesign()},false,editor),"text/html");
    expect(parsed.querySelector(".totals")?.textContent).toBe(base.querySelector(".totals")?.textContent);
  }
  const mismatch=buildCommercePrintHtml({...doc,currency:"EUR"},template);
  expect(mismatch).toContain('data-gauge-unavailable="currency"');
  expect(mismatch).not.toContain('<path data-gauge-needle');
});

it("validates only stored gauge setup and exact API echo", () => {
  expect(isSalesOrderDesign(design)).toBe(true);
  for(const invalid of [{...gauge,target:"0"},{...gauge,target:100},{...gauge,target:"50.00"},{...gauge,currency:"try"},
    {...gauge,currency:"TR"},{...gauge,measure:"discountTotal"},{...gauge,color:"red"},{...gauge,actual:123}]){
    expect(isSalesOrderDesign({...design,toolbox:[invalid]})).toBe(false);
  }
  expect(samePrintToolbox([gauge],[{...gauge}])).toBe(true);
  expect(samePrintToolbox([gauge],[{...gauge,target:"400"}])).toBe(false);
});
