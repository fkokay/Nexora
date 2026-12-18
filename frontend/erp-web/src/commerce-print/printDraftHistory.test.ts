import { describe, expect, it } from "vitest";
import { standardPrintTemplate } from "./commercePrint";
import { printDraftHistory, type PrintDraftHistory } from "./printDraftHistory";

const initial = () => ({ draft: standardPrintTemplate("sales-order"), past: [] }) satisfies PrintDraftHistory;
const undo = (state: PrintDraftHistory) => printDraftHistory(state, { type: "undo" });
const edit = (state: PrintDraftHistory, title: string) => printDraftHistory(state, { type: "patch", track: true, group: "title", value: { title } });

describe("print draft undo", () => {
  it("groups each uninterrupted title edit and restores the original draft identity", () => {
    const first = initial();
    const letters = edit(edit(first, "A"), "AB");
    const ended = printDraftHistory(letters, { type: "endGroup" });
    const second = edit(ended, "Next");
    expect(undo(second).draft?.title).toBe("AB");
    expect(undo(undo(second)).draft).toBe(first.draft);
    expect(undo(first)).toBe(first);
  });
  it("restores company-title editing and clearing as part of the same history", () => {
    const first = initial();
    const named = printDraftHistory(first, { type: "companyTitle", text: "New company" });
    const titled = edit(named, "Updated");
    expect(undo(titled).companyTitleText).toBe("New company");
    expect(undo(undo(titled)).companyTitleText).toBeUndefined();
    expect(printDraftHistory(titled, { type: "open", draft: first.draft })).toEqual(first);
  });
  it("keeps the last 50 changes and does not record equal values", () => {
    const first = initial();
    expect(edit(first, first.draft.title)).toBe(first);
    const result = Array.from({ length: 55 }).reduce<PrintDraftHistory>((state, _, i) =>
      printDraftHistory(state, { type: "patch", track: true, value: { title: String(i) } }), first);
    expect(result.past).toHaveLength(50);
    expect(undo(result).draft?.title).toBe("53");
  });
});
