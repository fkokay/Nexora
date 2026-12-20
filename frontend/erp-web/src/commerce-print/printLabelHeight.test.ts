import { expect, it } from "vitest";
import { printLabelBottom } from "./printLabelHeight";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

it("stops at the nearest object or page edge without penalizing a side-by-side label", () => {
  const box = { left: 10, right: 110, top: 15, bottom: 35 };
  const side = { left: 110, right: 140, top: 38, bottom: 90 };
  const below = { left: 90, right: 190, top: 55, bottom: 90 };
  const frame = { left: 0, right: 120, top: 0, bottom: 80, allowInside: true };
  const crossing = { left: 90, right: 150, top: 30, bottom: 150 };
  expect(printLabelBottom(box,120,[side])).toBe(120);
  expect(printLabelBottom(box,120,[side,frame])).toBe(80);
  expect(printLabelBottom(box,120,[below,side,frame])).toBe(55);
  expect(printLabelBottom(box,120,[crossing,frame])).toBe(35);
  expect(printLabelBottom(box,120,[{...frame,allowInside:false}])).toBe(35);
});

it("keeps automatic height mutually exclusive with changing the text size", () => {
  const box = { id:"text-1",text:"Not",position:{x:10,y:10,width:20,height:5} };
  const check = (extra: object) => isSalesOrderDesign({ ...newSalesOrderDesign(), textBoxes:[{...box,...extra}] });
  for(const mode of ["grow","shrink","both"]) expect(check({autoHeight:mode})).toBe(true);
  expect(check({autoHeight:true})).toBe(false);
  expect(check({autoHeight:"auto"})).toBe(false);
  expect(check({autoHeight:"grow",fitText:true})).toBe(false);
});
