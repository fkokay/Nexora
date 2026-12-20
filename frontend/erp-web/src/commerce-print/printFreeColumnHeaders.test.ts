import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { addFreeRowHeader, defaultRowsLayout, freeRowHeaderField, freeRowHeightBounds, moveFreeRowHeaderField, newFreeRowBand } from "./printRowsLayout";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

it("shows one editable sample but prints all rows with independently positioned headers", () => {
  const order = preparePrintableDocument("sales-order", { code: "QA", lines: [
    { stockCode: "QA-001", quantity: 1 }, { stockCode: "QA-002", quantity: 1 }, { stockCode: "QA-003", quantity: 1 },
  ] })!;
  const design = newSalesOrderDesign();
  const freeBand = { ...newFreeRowBand(design.lineColumns, defaultRowsLayout),
    headerFields: { item: { x: 14, y: 2, width: 27, height: 5 } } };
  const rowsLayout = { ...defaultRowsLayout, freeBand };
  const configured = { ...design, rowsLayout };
  expect(isSalesOrderDesign(configured)).toBe(true);
  expect(freeRowHeightBounds(freeBand, "header")).toEqual({ min: 7, max: 25 });
  expect(freeRowHeightBounds(freeBand, "body")).toEqual({ min: 14, max: 80 });
  const narrow = { ...freeBand, heightMm: 9, fields: { item: { x: 0, y: 2, width: 40, height: 6 } } };
  expect(freeRowHeightBounds(narrow, "body")).toEqual({ min: 8, max: 80 });
  expect(isSalesOrderDesign({ ...configured, rowsLayout: { ...rowsLayout, freeBand: narrow } })).toBe(true);
  expect(isSalesOrderDesign({ ...configured, rowsLayout: { ...rowsLayout, freeBand: { ...narrow, heightMm: 7 } } })).toBe(false);
  expect(freeRowHeightBounds({ ...freeBand, fields: {} }, "body")).toEqual({ min: 4, max: 80 });
  expect(freeRowHeightBounds({ ...freeBand, headerFields: {} }, "header")).toEqual({ min: 4, max: 25 });
  expect(isSalesOrderDesign({ ...configured, rowsLayout: { ...rowsLayout, headerMm: 5 } })).toBe(false);
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: configured };
  const read = (editor: boolean) => new DOMParser().parseFromString(buildCommercePrintHtml(order, template, false, editor), "text/html");
  const canvas = read(true), output = read(false);
  expect(canvas.querySelectorAll(".nx-free-rows tbody tr")).toHaveLength(1);
  expect(output.querySelectorAll(".nx-free-rows tbody tr")).toHaveLength(3);
  expect(output.querySelector(".nx-free-rows thead .nx-free-row-field")?.getAttribute("style")).toContain("left:14%;top:2mm;width:27%;height:5mm");
  expect(output.querySelector(".nx-free-rows tbody .nx-free-row-field")?.getAttribute("style")).toContain("left:0%;top:0mm");
  expect(output.querySelector(".nx-free-rows tbody")?.textContent).toContain("QA-003");
  expect(output.querySelector("[data-editor-row-header-band]")).toBeNull();
});
it("releases blank height on the first vertical header move without changing detail fields", () => {
  const header = { x: 34, y: 0, width: 20, height: 8 };
  expect(moveFreeRowHeaderField(header, 38, 0, 8)).toEqual({ ...header, x: 38 });
  const moved = moveFreeRowHeaderField(header, 38, 2, 8);
  expect(moved).toEqual({ x: 38, y: 2, width: 20, height: 4 });
  expect(moveFreeRowHeaderField(moved, 39, 8, 8)).toEqual({ ...moved, x: 39, y: 4 });
  expect(header).toEqual({ x: 34, y: 0, width: 20, height: 8 });
});

it("never creates headers for newly added detail fields without a user action", () => {
  const band = { heightMm: 18, fields: {
    item: { x: 0, y: 0, width: 45, height: 5 },
    stockName: { x: 0, y: 7, width: 45, height: 5 },
    quantity: { x: 45, y: 0, width: 20, height: 5 },
  } };
  const rows = { ...defaultRowsLayout, freeBand: band };
  expect(freeRowHeaderField(band, "item")).toBeUndefined();
  expect(freeRowHeaderField(band, "stockName")).toBeUndefined();
  const first = addFreeRowHeader(rows, "item")!;
  const second = addFreeRowHeader(first, "stockName")!;
  expect(second.headerMm).toBe(10);
  expect(second.freeBand?.headerFields).toEqual({
    item: { x: 0, y: 0, width: 45, height: 5 }, stockName: { x: 0, y: 5, width: 45, height: 5 },
  });
  expect(second.freeBand?.fields).toBe(band.fields);
  expect(addFreeRowHeader(second, "item")).toBeNull();
  expect(addFreeRowHeader(second, "description")).toBeNull();
});

it("adds no empty header band to the editor or print and preserves user-written legacy captions", () => {
  const order = preparePrintableDocument("sales-order", { code: "QA", lines: [{ stockCode: "QA-001", quantity: 1 }] })!;
  const design = newSalesOrderDesign();
  const freeBand = { ...newFreeRowBand(design.lineColumns, defaultRowsLayout),
    fields: { item: { x: 0, y: 0, width: 45, height: 5 }, stockName: { x: 0, y: 7, width: 45, height: 5 } } };
  const render = (editing: boolean, caption?: string) => new DOMParser().parseFromString(buildCommercePrintHtml(order, {
    ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...design, rowsLayout: { ...defaultRowsLayout, freeBand,
      ...(caption && { headers: { item: { caption } } }) } },
  }, false, editing), "text/html");
  for (const editing of [true, false]) {
    expect(render(editing).querySelector(".nx-free-rows thead")).toBeNull();
    expect(render(editing, "Malzeme").querySelector(".nx-free-rows thead")?.textContent).toBe("Malzeme");
  }
});
