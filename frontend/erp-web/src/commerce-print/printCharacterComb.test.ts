import { expect, it } from "vitest";
import { buildCommercePrintHtml, preparePrintableDocument, standardPrintTemplate } from "./commercePrint";
import { printCharacterCombCells, type PrintCharacterComb } from "./printCharacterComb";
import { newPrintToolboxItem, samePrintToolbox } from "./printToolbox";
import { isSalesOrderDesign, newSalesOrderDesign } from "./salesOrderDesign";

const position = { x: 10, y: 30, width: 60, height: 9 };
const model = newPrintToolboxItem("tool-1", "characterComb", position) as PrintCharacterComb;
const record = preparePrintableDocument("sales-order", { code: "NXR-2100", lines: [{ stockCode: "ÜR-07" }] })!;

it("supports empty cells and canonical graphemes without splitting combining marks, and marks overflow", () => {
  expect(printCharacterCombCells("I\u0307🇹🇷👩‍💻 X", 8)).toEqual({ cells: ["İ", "🇹🇷", "👩‍💻", " ", "X", "", "", ""], overflow: false });
  expect(printCharacterCombCells("123456", 4)).toEqual({ cells: ["1", "2", "3", "…"], overflow: true });
});

it("prints bound and literal text in orderly cells without changing lines or allowing markup", () => {
  const base = standardPrintTemplate("sales-order");
  const read = (item: PrintCharacterComb, editor = false) => new DOMParser().parseFromString(
    buildCommercePrintHtml(record, { ...base, salesOrderDesign: { ...newSalesOrderDesign(), toolbox: [item] } }, false, editor), "text/html");
  const cells = (doc: Document) => [...doc.querySelectorAll("[data-comb-cell]")].map(cell => cell.textContent);
  const placed = { ...model, source: "firstStockCode" as const, columns: 4, rows: 2, gapXmm: 2, gapYmm: 1, fontPt: 11 };
  expect(cells(read(model)).filter(Boolean).join("")).toBe("NXR-2100");
  expect(cells(read(model, true)).filter(Boolean).join("")).toBe("[Belge no]");
  expect(cells(read(placed))).toEqual(["Ü", "R", "-", "0", "7", "", "", ""]);
  expect(read(placed).querySelector(".nx-print-character-comb")?.getAttribute("style")).toContain("font-size:11pt");
  expect(read(placed).querySelector(".nx-print-character-comb")?.hasAttribute("data-join-x")).toBe(false);
  const literal = { ...placed, source: "text" as const, text: "<A>&" };
  expect(cells(read(literal)).slice(0, 4)).toEqual(["<", "A", ">", "&"]);
  expect(read(literal).querySelector(".nx-print-character-comb a")).toBeNull();
  expect(read({ ...placed, rows: 1 }).querySelector("[data-print-comb-overflow]")?.textContent).toBe("ÜR-…");
  const onlyStock = preparePrintableDocument("sales-order", { code: "NXR-2100", lines: [] })!;
  expect(buildCommercePrintHtml(onlyStock, { ...base, salesOrderDesign: { ...newSalesOrderDesign(), toolbox: [placed] } })).not.toContain("data-print-comb-overflow");
});

it("validates saved properties, detects altered API responses and keeps earlier table types compatible", () => {
  const modelDesign = { ...newSalesOrderDesign(), toolbox: [model] };
  expect(isSalesOrderDesign(modelDesign)).toBe(true);
  expect(isSalesOrderDesign({ ...modelDesign, toolbox: [{ ...model, source: "text", text: "" }] })).toBe(true);
  expect(samePrintToolbox([model], [{ ...model }])).toBe(true);
  expect(samePrintToolbox([model], [{ ...model, gapYmm: 2 }])).toBe(false);
  expect(isSalesOrderDesign({ ...modelDesign, toolbox: [newPrintToolboxItem("tool-1", "table", position)] })).toBe(true);
  for (const invalid of [{ ...model, columns: 33 }, { ...model, rows: 0 }, { ...model, gapXmm: .5 },
    { ...model, gapYmm: 5 }, { ...model, fontPt: 21 }, { ...model, text: "" },
    { ...model, source: "text" }, { ...model, source: "text", text: "\n" }, { ...model, source: "text", text: "a".repeat(129) }]) {
    expect(isSalesOrderDesign({ ...modelDesign, toolbox: [invalid] })).toBe(false);
  }
});
