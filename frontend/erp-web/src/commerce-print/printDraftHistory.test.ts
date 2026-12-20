import { describe, expect, it } from "vitest";
import { standardPrintTemplate } from "./commercePrint";
import { printDraftHistory, type PrintDraftHistory } from "./printDraftHistory";

const initial = () => ({ draft: standardPrintTemplate("sales-order"), past: [], future: [] }) satisfies PrintDraftHistory;
const undo = (state: PrintDraftHistory) => printDraftHistory(state, { type: "undo" });
const redo = (state: PrintDraftHistory) => printDraftHistory(state, { type: "redo" });
const edit = (state: PrintDraftHistory, title: string) => printDraftHistory(state, { type: "patch", track: true, group: "title", value: { title } });

describe("print draft undo and redo", () => {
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
  it("redoes grouped title edits in order and restores saved snapshot identity", () => {
    const first = initial();
    const grouped = edit(edit(first, "A"), "AB");
    const second = edit(printDraftHistory(grouped, { type: "endGroup" }), "ABC");
    const atStart = undo(undo(second));
    expect(atStart.draft).toBe(first.draft);
    expect(redo(atStart).draft).toBe(grouped.draft);
    const atEnd = redo(redo(atStart));
    expect(atEnd.draft).toBe(second.draft);
    expect(redo(atEnd)).toBe(atEnd);
    expect(redo(first)).toBe(first);
  });
  it("retains redo on an unchanged value and clears it when an edit branches", () => {
    const initialState = initial();
    const changed = edit(initialState, "Updated");
    const undone = undo(changed);
    expect(edit(undone, initialState.draft.title)).toBe(undone);
    expect(edit(undone, "Replacement").future).toEqual([]);
    expect(printDraftHistory(undone, { type: "patch", track: false, value: { footer: "replacement" } }).future).toEqual([]);
    const reopened = printDraftHistory(undone, { type: "open", draft: initialState.draft });
    expect(reopened).toEqual(initialState);
  });
  it("redoes the latest company title, including a grouped clear", () => {
    const named = printDraftHistory(initial(), { type: "companyTitle", text: "First" });
    const cleared = printDraftHistory(named, { type: "companyTitle", text: "" });
    expect(redo(undo(cleared)).companyTitleText).toBe("");
    expect(redo(undo(named)).companyTitleText).toBe("First");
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
