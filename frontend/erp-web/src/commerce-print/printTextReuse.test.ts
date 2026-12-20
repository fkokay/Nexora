import { describe, expect, it } from "vitest";
import { standardPrintTemplate } from "./commercePrint";
import { printDraftHistory, type PrintDraftHistory } from "./printDraftHistory";
import { isSalesOrderDesign, maxPrintTextBoxes, newSalesOrderDesign, type SalesOrderDesign } from "./salesOrderDesign";
import { copyPrintTextBox, insertPrintTextCopy } from "./printTextReuse";

const setup = (): SalesOrderDesign => ({
  ...newSalesOrderDesign(),
  textBoxes: [{ id: "text-3", text: "Özel ödeme notu", position: { x: 72, y: 93, width: 28, height: 7 } }],
  fieldStyles: { "text-3": { font: "Georgia", fontPt: 17, color: "#123456", edges: ["left", "bottom"], borderPt: 1, borderColor: "#123456" } },
});

describe("print designer internal text reuse", () => {
  it("copies only a free text box, generates a fresh valid ID and geometry, and preserves appearance", () => {
    const original = setup();
    expect(copyPrintTextBox(original, "documentTitle")).toBeNull();
    const copied = copyPrintTextBox(original, "text-3")!;
    const next = insertPrintTextCopy(original, copied)!;
    const again = insertPrintTextCopy(next.design, copied)!;
    expect(next.id).toBe("text-1");
    expect(again.id).toBe("text-2");
    expect(isSalesOrderDesign(next.design)).toBe(true);
    expect(next.design.textBoxes?.[0]).toBe(original.textBoxes?.[0]);
    expect(next.design.textBoxes?.[1].text).toBe(original.textBoxes?.[0].text);
    const placement = next.design.textBoxes![1].position;
    expect(placement.y + placement.height).toBeLessThan(original.textBoxes![0].position.y);
    expect(again.design.textBoxes?.[2].position).not.toEqual(next.design.textBoxes?.[1].position);
    expect(next.design.fieldStyles?.["text-1"]).toEqual(original.fieldStyles?.["text-3"]);
    expect(next.design.fieldStyles?.["text-1"]?.edges).not.toBe(copied.style?.edges);
    expect(original.textBoxes).toHaveLength(1);
  });

  it("does not exceed the text box limit and treats a duplicate as a single undoable change", () => {
    const original = setup();
    const copied = copyPrintTextBox(original, "text-3")!;
    const next = insertPrintTextCopy(original, copied)!;
    const initial: PrintDraftHistory = { draft: { ...standardPrintTemplate("sales-order"), salesOrderDesign: original }, past: [], future: [] };
    const changed = printDraftHistory(initial, { type: "patch", value: { salesOrderDesign: next.design }, track: true });
    const undone = printDraftHistory(changed, { type: "undo" });
    expect(changed.past).toHaveLength(1);
    expect(undone.draft).toBe(initial.draft);
    expect(printDraftHistory(undone, { type: "redo" }).draft).toBe(changed.draft);
    const full = { ...original, textBoxes: Array.from({ length: maxPrintTextBoxes }, (_, i) =>
      ({ ...original.textBoxes![0], id: "text-" + (i + 1) })) };
    expect(insertPrintTextCopy(full, copied)).toBeNull();
  });
});
