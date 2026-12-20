import { applyPrintTableCellStyles, printTableCellRange, changePrintTableCell, reorderPrintTablePart, alignPrintTableCellStyles, deletePrintTablePart, deletePrintTableTrack, insertPrintTablePart, resizePrintTableBoundary, type PrintToolboxTable } from "./printToolbox";
import { describe, expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";
import { renderPrintToolboxItem, samePrintToolbox, validPrintToolbox, validPrintToolboxImage, type PrintToolboxItem } from "./printToolbox";

const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ipuoAAAAASUVORK5CYII=";
const position = { x: 5, y: 40, width: 40, height: 10 };
const toolbox: PrintToolboxItem[] = [
  { id:"tool-1", type:"table", position, cells:[["A < B", "Örnek"], ["3", "4"]] },
  { id:"tool-2", type:"picture", position, source:"logo", dataUrl:logo },
  { id:"tool-3", type:"check", position, source:"project" },
  { id:"tool-4", type:"barcode", position, source:"firstStockCode" },
];
const record = preparePrintableDocument("sales-order", { code: "NXR2026000003", projectCode: "QA",
  grandTotal: 22.5, currencyCode: "TRY", lines: [{stockCode:"HM.100-001",quantity:1,lineTotal:22.5}] })!;
const base = newSalesOrderDesign();

describe("safe print toolbox", () => {
  it("round-trips bounded typed components, rejects ambiguous and unsafe content", () => {
    expect(validPrintToolboxImage(logo)).toBe(true);
    expect(validPrintToolboxImage("data:image/png;base64," + btoa(atob(logo.split(",")[1]!).slice(0,33)))).toBe(false);
    expect(validPrintToolboxImage(logo.replace("png", "jpeg"))).toBe(false);
    expect(validPrintToolboxImage("https://example.test/logo.png")).toBe(false);
    expect(isSalesOrderDesign({ ...base, toolbox })).toBe(true);
    for (const invalid of [null, [toolbox[0], toolbox[0]], [{ ...toolbox[0], cells:[["A"],["B","C"]] }],
      [{ ...toolbox[1], dataUrl:"data:image/svg+xml;base64,PHN2Zy8+" }], [{ ...toolbox[3], source:"unsupplied" }],
      [{ ...toolbox[2], position:{ ...position, x:90 } }], [{ ...toolbox[3], unsafe:true }]]) {
      expect(isSalesOrderDesign({ ...base, toolbox:invalid })).toBe(false);
    }
    expect(samePrintToolbox(JSON.parse(JSON.stringify(toolbox)), toolbox)).toBe(true);
    expect(samePrintToolbox(toolbox.slice(0,3), toolbox)).toBe(false);
  });

  it("keeps the original items table and prints all toolbox components as safe markup", () => {
    const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign:{ ...base, toolbox } };
    const reader = new DOMParser();
    const original = reader.parseFromString(buildCommercePrintHtml(record, { ...template, salesOrderDesign:base }), "text/html");
    const printed = reader.parseFromString(buildCommercePrintHtml(record, template), "text/html");
    expect(printed.querySelectorAll("[data-toolbox-object]")).toHaveLength(4);
    expect(printed.querySelector("[data-toolbox-type=table] td")?.textContent).toBe("A < B");
    expect(printed.querySelector("[data-toolbox-type=picture] img")?.getAttribute("src")).toBe(logo);
    expect(printed.querySelector("[data-toolbox-type=check] [role=img]")?.getAttribute("aria-label")).toBe("Proje var: Evet");
    expect(printed.querySelector("svg[data-print-barcode]")?.getAttribute("aria-label")).toBe("Code 39: HM.100-001");
    expect(printed.querySelector("main > table")?.textContent).toBe(original.querySelector("main > table")?.textContent);
    expect(printed.querySelector(".totals")?.textContent).toBe(original.querySelector(".totals")?.textContent);
    expect(printed.querySelector("meta[http-equiv]")?.getAttribute("content")).toContain("img-src data:");
    expect(original.querySelector("meta[http-equiv]")?.getAttribute("content")).not.toContain("img-src");
  });
});

it("deletes precisely the selected table row or column and retains at least one cell", () => {
  const cells = [["A", "B"], ["C", "D"], ["E", "F"]];
  expect(deletePrintTableTrack(cells, "row", 1)).toEqual([["A", "B"], ["E", "F"]]);
  expect(deletePrintTableTrack(cells, "column", 0)).toEqual([["B"], ["D"], ["F"]]);
  expect(deletePrintTableTrack(cells, "column", 2)).toBeNull();
  expect(deletePrintTableTrack([["A"]], "row", 0)).toBeNull();
  expect(deletePrintTableTrack([["A"]], "column", 0)).toBeNull();
  expect(cells[1]).toEqual(["C", "D"]);
});

it("splits only the selected cell, transfers width between adjacent cells, and prints the same tracks", () => {
  const table: PrintToolboxTable = { type:"table", id:"tool-1", position,
    cells: [["A","B"],["C","D"]], bindings: [["documentNo",""],["","customerName"]] };
  const split = insertPrintTablePart(table, 0, 0, "cell")!;
  expect(split.cells).toEqual([["","A","B"],["C","D"]]);
  expect(split.bindings).toEqual([["","documentNo",""],["","customerName"]]);
  expect(split.cellWidths).toEqual([[250,250,500],[500,500]]);
  expect(resizePrintTableBoundary(split, 0, 0, 1000).cellWidths).toEqual([[450,50,500],[500,500]]);
  const resized = resizePrintTableBoundary(split, 0, 1, -90);
  expect(resized.cellWidths).toEqual([[250,160,590],[500,500]]);
  expect(resized.position).toBe(table.position);
  expect(resized.cells).toBe(split.cells);
  const clone = JSON.parse(JSON.stringify(resized));
  expect(samePrintToolbox([clone],[resized])).toBe(true);
  expect(isSalesOrderDesign({ ...base, toolbox:[clone] })).toBe(true);
  for (const widths of [[[250,160,591],[500,500]], [[250,750],[500,500]], [[20,390,590],[500,500]]])
    expect(isSalesOrderDesign({ ...base, toolbox:[{ ...resized, cellWidths: widths }] })).toBe(false);
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign:{ ...base, toolbox:[resized] } };
  const printed = new DOMParser().parseFromString(buildCommercePrintHtml(record, template), "text/html");
  const rows = printed.querySelectorAll<HTMLTableRowElement>("[data-print-table-tracks] tr");
  expect(rows).toHaveLength(2);
  expect(rows[0].getAttribute("style")).toBe("grid-template-columns:minmax(0,250fr) minmax(0,160fr) minmax(0,590fr)");
  expect(rows[0].cells[1].textContent).toBe("NXR2026000003");
  expect(rows[1].cells).toHaveLength(2);
});

it("preserves cell appearance alongside its text and binding through table operations", () => {
  const table: PrintToolboxTable = { type:"table", id:"tool-1", position,
    cells: [["A", "B"], ["C", "D"]], bindings: [["documentNo", ""], ["", "customerName"]] };
  const red = { color: "#a01020", font: "Georgia", fontPt: 12.5, paddingTopMm: 1.25,
    background: "#eeeeee", align: "right", vertical: "bottom", edges: ["top", "right"], borderColor: "#aa0000", borderPt: 2,
    borderStyle: "dashed", wrap: false } as NonNullable<NonNullable<PrintToolboxTable["cellStyles"]>[number][number]>;
  const blue = { color: "#001177" };
  const formatted = alignPrintTableCellStyles(
    alignPrintTableCellStyles(table, table.cells, { row: 0, column: 0, style: red }), table.cells,
    { row: 1, column: 1, style: blue });
  const split = insertPrintTablePart(formatted, 0, 0, "cell")!;
  expect(split.cellStyles).toEqual([[null, red, null], [null, blue]]);
  expect(split.bindings?.[0][1]).toBe("documentNo");
  const addedColumn = insertPrintTablePart(split, 1, 0, "columnRight")!;
  expect(addedColumn.cellStyles).toEqual([[null, null, red, null], [null, null, blue]]);
  const addedRow = insertPrintTablePart(split, 0, 0, "rowAbove")!;
  expect(addedRow.cellStyles).toEqual([[null, null, null], [null, red, null], [null, blue]]);
  const deletedColumn = deletePrintTablePart(addedRow, "column", 1)!;
  expect(deletedColumn.cellStyles).toBeUndefined();
  const deletedRow = deletePrintTablePart(addedRow, "row", 1)!;
  expect(deletedRow.cellStyles).toEqual([[null, null, null], [null, blue]]);
  expect(alignPrintTableCellStyles(deletedRow, [["A"],["B"]]).cellStyles).toBeUndefined();
  expect(isSalesOrderDesign({ ...base, toolbox:[split] })).toBe(true);
  for (const invalid of [[[red, null]], [[red], [null, null]], [[null, { ...red, caption: "unbound" }, null], [null, blue]],
    [[null, { ...red, color: "#eeeeee;position:fixed" }, null], [null, blue]], [[null, { ...red, paddingTopMm: 1.2 }, null], [null, blue]]])
    expect(isSalesOrderDesign({ ...base, toolbox:[{ ...split, cellStyles: invalid }] })).toBe(false);
  const { color, ...rest } = red;
  expect(samePrintToolbox([{ ...split, cellStyles: [[null, {...rest, color }, null], [null, blue]] }], [split])).toBe(true);
  expect(samePrintToolbox([{ ...split, cellStyles: [[null, {...rest, color: "#000000" }, null], [null, blue]] }], [split])).toBe(false);
  const template = { ...standardPrintTemplate("sales-order"), salesOrderDesign: { ...base, toolbox:[split] } };
  const cells = new DOMParser().parseFromString(buildCommercePrintHtml(record, template), "text/html").querySelectorAll("[data-toolbox-type=table] td");
  expect(cells[0].hasAttribute("style")).toBe(false);
  expect(cells[1].textContent).toBe("NXR2026000003");
  expect(cells[1].getAttribute("style")).toContain("font-family:'Georgia',sans-serif;font-size:12.5pt;color:#a01020");
  expect(cells[1].getAttribute("style")).toContain("border-top:2pt dashed #aa0000");
  expect(cells[1].getAttribute("style")).toContain("padding-top:1.25mm;align-items:flex-end");
  expect(cells[4].getAttribute("style")).toBe("color:#001177");
});


it("validates and renders a page info object without a fabricated page number", () => {
  const position = { x: 20, y: 72, width: 25, height: 4 };
  const box = { id: "tool-1", type: "pageInfo", source: "pageTotal", position } as const;
  const record = { code: "QA", project: "", status: "open", lines: [] };
  expect(validPrintToolbox([box], () => true)).toBe(true);
  expect(validPrintToolbox([{ ...box, source: "documentNo" }], () => true)).toBe(false);
  expect(validPrintToolbox([{ ...box, cells: [[""]] }], () => true)).toBe(false);
  const editor = renderPrintToolboxItem(box, record, true, 150);
  expect(editor).toContain("[Sayfa numarası / toplam sayfa]");
  const preview = renderPrintToolboxItem(box, record, false, 150);
  expect(preview).toContain('<span data-nx-placed-page-info="pageTotal"></span>');
  expect(preview).toContain("left:20%;top:72%;width:25%;height:4%");
});


it("merges and splits one row without dropping a value, binding or custom cell style", () => {
  const target = { font: "Georgia", align: "right", background: "#cceecc" } as const;
  const table: PrintToolboxTable = {
    id: "tool-1", type: "table", position: { x: 5, y: 8, width: 29, height: 10 },
    cells: [["", "Sabit", ""], ["Diğer A", "Diğer B"]],
    cellWidths: [[180, 330, 490], [550, 450]],
    bindings: [["", "documentNo", ""], ["", ""]],
    cellStyles: [[null, target, null], [null, null]],
  };
  const left = changePrintTableCell(table, 0, 1, "mergeLeft")!;
  expect(left.cells).toEqual([["Sabit", ""], ["Diğer A", "Diğer B"]]);
  expect(left.cellWidths).toEqual([[510, 490], [550, 450]]);
  expect(left.bindings?.[0]).toEqual(["documentNo", ""]);
  expect(left.cellStyles?.[0]).toEqual([target, null]);
  const right = changePrintTableCell(left, 0, 0, "mergeRight")!;
  expect(right.cells[0]).toEqual(["Sabit"]);
  expect(right.cellWidths).toEqual([[1000], [550, 450]]);
  const split = changePrintTableCell(right, 0, 0, "split")!;
  expect(split.cellWidths).toEqual([[500, 500], [550, 450]]);
  expect(split.bindings?.[0]).toEqual(["documentNo", ""]);
  expect(split.cellStyles?.[0]).toEqual([target, null]);
  expect(split.position).toBe(table.position);
  expect(split.cells[1]).toBe(table.cells[1]);
  expect(validPrintToolbox([split], () => true)).toBe(true);
  expect(table.cellWidths?.[0]).toEqual([180, 330, 490]);
});

it("refuses to consume a nonempty, bound or formatted neighbor", () => {
  const table: PrintToolboxTable = {
    id: "tool-1", type: "table", position: { x: 5, y: 8, width: 29, height: 10 },
    cells: [["Tut", " ", "", ""]], bindings: [["", "", "documentNo", ""]],
    cellStyles: [[null, null, null, { background: "#ffffff" }]],
  };
  for (const column of [0, 1, 2]) expect(changePrintTableCell(table, 0, column, "mergeRight")).toBeNull();
  expect(changePrintTableCell(table, 0, 0, "mergeLeft")).toBeNull();
  expect(changePrintTableCell(table, 0, 0, "split")).toBeNull();
  expect(changePrintTableCell({ id: table.id, type: "table", position: table.position, cells: [["x", "", ""]], cellWidths: [[95, 405, 500]] }, 0, 0, "split")).toBeNull();
});


it("selects geometrically intersecting cells in ragged rows without selecting edge-only neighbors", () => {
  const table: PrintToolboxTable = {
    id: "tool-1", type: "table", position: { x: 5, y: 8, width: 29, height: 10 },
    cells: [["A","B","C"], ["D","E"], ["F","G","H"]],
    cellWidths: [[200,400,400], [600,400], [300,300,400]],
  };
  const first = { row: 0, column: 1 }, last = { row: 2, column: 1 };
  const expected = [{ row: 0, column: 1 }, { row: 1, column: 0 }, { row: 2, column: 0 }, { row: 2, column: 1 }];
  expect(printTableCellRange(table, first, last)).toEqual(expected);
  expect(printTableCellRange(table, last, first)).toEqual(expected);
  expect(printTableCellRange(table, first, first)).toEqual([first]);
  expect(printTableCellRange(table, first, { row: 1, column: 2 })).toEqual([]);
});

it("applies just the edited style attribute to the range, preserving text, binding, width and mixed attributes", () => {
  const table: PrintToolboxTable = {
    id: "tool-1", type: "table", position: { x: 5, y: 8, width: 29, height: 10 },
    cells: [["A","B"], ["C","D"]], bindings: [["documentNo",""], ["",""]],
    cellWidths: [[430,570], [250,750]],
    cellStyles: [[{ font: "Georgia" }, { align: "right" }], [{ color: "#803020" }, null]],
  };
  const next = applyPrintTableCellStyles(table, [{ row: 0, column: 0 }, { row: 1, column: 0 }, { row: 4, column: 4 }],
    style => ({ ...style, background: "#ffeecc" }));
  expect(next.cellStyles).toEqual([
    [{ font: "Georgia", background: "#ffeecc" }, { align: "right" }],
    [{ color: "#803020", background: "#ffeecc" }, null],
  ]);
  expect(next.cells).toBe(table.cells);
  expect(next.bindings).toBe(table.bindings);
  expect(next.cellWidths).toBe(table.cellWidths);
  expect(applyPrintTableCellStyles(table, [], () => ({}))).toBe(table);
});


describe("print table reordering", () => {
  const model: PrintToolboxTable = {
    id: "tool-1", type: "table", position,
    cells: [["A", "", "C"], ["D"]],
    bindings: [["", "documentNo", ""], [""]],
    cellWidths: [[250, 300, 450], [1000]],
    cellStyles: [[null, { fontPt: 9, align: "right" }, null], [{ color: "#123456" }]],
  };
  it("swaps adjacent cells as a unit and selects the destination cell", () => {
    const result = reorderPrintTablePart(model, { row: 0, column: 1 }, "cellRight")!;
    expect(result.cell).toEqual({ row: 0, column: 2 });
    expect(result.table.position).toBe(model.position);
    expect(result.table.cells).toEqual([["A", "C", ""], ["D"]]);
    expect(result.table.bindings).toEqual([["", "", "documentNo"], [""]]);
    expect(result.table.cellStyles).toEqual([[null, null, { fontPt: 9, align: "right" }], [{ color: "#123456" }]]);
    expect(result.table.cellWidths).toEqual([[250, 450, 300], [1000]]);
    expect(isSalesOrderDesign({ ...base, toolbox: [result.table] })).toBe(true);
    expect(reorderPrintTablePart(result.table, result.cell, "cellLeft")?.table).toEqual(model);
  });
  it("swaps whole asymmetric rows while maintaining selection and independent track geometry", () => {
    const result = reorderPrintTablePart(model, { row: 0, column: 2 }, "rowDown")!;
    expect(result.cell).toEqual({ row: 1, column: 2 });
    expect(result.table.cells).toEqual([["D"], ["A", "", "C"]]);
    expect(result.table.bindings).toEqual([[""], ["", "documentNo", ""]]);
    expect(result.table.cellStyles).toEqual([[{ color: "#123456" }], [null, { fontPt: 9, align: "right" }, null]]);
    expect(result.table.cellWidths).toEqual([[1000], [250, 300, 450]]);
    expect(isSalesOrderDesign({ ...base, toolbox: [result.table] })).toBe(true);
    expect(reorderPrintTablePart(result.table, result.cell, "rowUp")?.table).toEqual(model);
  });
  it("refuses bad addresses and boundary moves without emitting a replacement", () => {
    expect(reorderPrintTablePart(model, { row: 0, column: 0 }, "rowUp")).toBeNull();
    expect(reorderPrintTablePart(model, { row: 0, column: 0 }, "cellLeft")).toBeNull();
    expect(reorderPrintTablePart(model, { row: 1, column: 0 }, "rowDown")).toBeNull();
    expect(reorderPrintTablePart(model, { row: 1, column: 0 }, "cellRight")).toBeNull();
    expect(reorderPrintTablePart(model, { row: 1, column: 9 }, "rowUp")).toBeNull();
    expect(reorderPrintTablePart(model, { row: 0.5, column: 0 }, "cellRight")).toBeNull();
  });
});
