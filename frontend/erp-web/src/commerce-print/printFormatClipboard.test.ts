import { expect, it } from "vitest";
import { applyPrintFormat, capturePrintFormat } from "./printFormatClipboard";
import { newSalesOrderDesign, isSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
const position = { x: 8, y: 10, width: 34, height: 6 };
const fixture = (): SalesOrderDesign => ({
  ...newSalesOrderDesign(), pagePositions: { documentNo: position, documentDate: { ...position, x: 50 } },
  textBoxes: [{ id: "text-1", text: "Metin", position }],
  hiddenFields: ["customerLabel"], layerOrder: ["text-1", "documentNo"],
  fieldStyles: { documentNo: { font: "Georgia", fontPt: 14, color: "#194760", edges: ["bottom"], vertical: "middle" },
    documentDate: { font: "Arial", background: "#EEEEEE" } },
});
it("captures only validated custom appearance and replaces format for several targets without copying text, placement or layers", () => {
  const input = fixture();
  const saved = capturePrintFormat(input, "documentNo")!;
  expect(saved.edges).not.toBe(input.fieldStyles!.documentNo.edges);
  const result = applyPrintFormat(input, ["documentDate", "text-1", "text-1"], saved)!;
  expect(result.count).toBe(2);
  expect(result.design.pagePositions).toBe(input.pagePositions);
  expect(result.design.textBoxes).toBe(input.textBoxes);
  expect(result.design.layerOrder).toBe(input.layerOrder);
  expect(result.design.fieldStyles.documentDate).toEqual(saved);
  expect(result.design.fieldStyles["text-1"]).toEqual(saved);
  expect(result.design.fieldStyles["text-1"].edges).not.toBe(saved.edges);
  expect(input.fieldStyles!.documentDate).toEqual({ font: "Arial", background: "#EEEEEE" });
  expect(isSalesOrderDesign(result.design)).toBe(true);
  expect(applyPrintFormat(result.design, ["documentDate", "text-1"], saved)).toBeNull();
});
it("does not copy defaults or partly apply to protected, hidden, unknown or shape ids", () => {
  const input = fixture();
  const format = capturePrintFormat(input, "documentNo");
  expect(capturePrintFormat(input, "text-1")).toBeNull();
  for (const id of ["copyStatus", "documentTitle", "customerLabel", "shape-1", "text-20", "__proto__"]) {
    expect(applyPrintFormat(input, ["text-1", id], format)).toBeNull();
  }
  expect(applyPrintFormat(input, ["text-1"], { color: "invalid" })).toBeNull();
});
