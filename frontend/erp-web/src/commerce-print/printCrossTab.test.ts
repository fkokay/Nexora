import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { printCrossTabData, renderPrintCrossTab, type PrintCrossTab } from "./printCrossTab";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { samePrintToolbox } from "./printToolbox";

const item:PrintCrossTab={id:"tool-1",type:"crossTab",position:{x:10,y:20,width:80,height:35},
  rowBy:"stockCode",measure:"gross",rowLimit:3,columnLimit:2,showTotals:true};
const rows=[
  ["A","EA",100.15],["A","BOX",40.1],["B","EA",30.25],["B","BOX",-10.5],["<C>","EA",5],
  ["<C>","PACK",7],["D","PACK",20],["D","BOX",9],["E","EA",3],
] as const;
const doc=preparePrintableDocument("sales-order",{code:"QA-CROSS",currencyCode:"TRY",grandTotal:204,lines:rows.map(
  ([stockCode,unitCode,lineTotal])=>({stockCode,unitCode,lineTotal}))})!;
const design={...newSalesOrderDesign(),toolbox:[item]};
it("preserves every line and exact signed decimal totals when both axes fold into Other",()=>{
  const data=printCrossTabData(item,doc);
  expect(data.rows).toEqual(["<C>","A","Diğer (3)"]);
  expect(data.columns).toEqual(["BOX","Diğer (2)"]);
  expect(data.grandTotal.total).toBe(2040000n);
  expect(data.rowTotals.map(r=>r.total)).toEqual([120000n,1402500n,517500n]);
  expect(data.columnTotals.map(r=>r.total)).toEqual([386000n,1654000n]);
  expect(data.cells[0]![0]!.present).toBe(0);
  expect(data.cells[1]![1]!.total).toBe(1001500n);
  const counts=printCrossTabData({...item,rowBy:"unit",measure:"lineCount",columnLimit:3},doc);
  expect(counts.rows).toEqual(["BOX","EA","PACK"]);
  expect(counts.rowTotals.map(r=>r.total)).toEqual([3n,4n,2n]);
  expect(counts.grandTotal.total).toBe(9n);
});
it("renders no fake zeros for missing money, and keeps unoccupied cells separate",()=>{
  const incomplete={...doc,lines:doc.lines.map((line,i)=>i===0?{...line,groupAmount:undefined}:line)};
  const render=(tool:PrintCrossTab,record:typeof doc=doc)=>new DOMParser().parseFromString(
    buildCommercePrintHtml(record,{...standardPrintTemplate("sales-order"),salesOrderDesign:{...design,toolbox:[tool]}}),"text/html");
  const output=render(item,incomplete);
  const tab=output.querySelector('.nx-print-cross-tab table')!;
  expect(tab.querySelector("tbody tr td")?.textContent).toBe("—");
  expect(tab.querySelector("[data-cross-grand]")?.textContent).toBe("…");
  expect(tab.querySelector("c")).toBeNull();
  expect(tab.querySelector("tbody th")?.textContent).toBe("<C>");
  expect(tab.querySelectorAll("[data-cross-missing]")).toHaveLength(4);
  expect(output.querySelector(".totals")?.textContent).toContain("204 TRY");
  expect(render({...item,showTotals:false}).querySelector(".nx-print-cross-tab tfoot")).toBeNull();
  expect(renderPrintCrossTab(item,doc,20,20)).toContain("ayrılan alana sığmıyor");
  expect(renderPrintCrossTab(item,{...doc,lines:[]},130,80)).toContain("sipariş satırı yok");
});
it("validates only bounded saved settings and forbids nesting in panels",()=>{
  expect(isSalesOrderDesign(design)).toBe(true);
  expect(samePrintToolbox([item],[{...item,showTotals:false}])).toBe(false);
  for(const invalid of [{...item,rowBy:"customer"},{...item,measure:"net"},{...item,rowLimit:11},{...item,columnLimit:1},
    {...item,showTotals:null},{...item,cells:[]}]){
    expect(isSalesOrderDesign({...design,toolbox:[invalid]})).toBe(false);
  }
  expect(isSalesOrderDesign({...design,toolbox:[item,{id:"tool-2",type:"panel",position:item.position,border:true,members:[item.id]}]})).toBe(false);
});
