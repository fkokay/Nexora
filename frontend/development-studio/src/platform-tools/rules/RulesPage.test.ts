import { describe, expect, it } from "vitest";
import { editDisabled, selectRuleDocument, triggersForDocument, visibleRuleSections } from "./RulesPage";

describe("unified rules page model", () => {
  it("selects a document and opens its approval rules", () => {
    expect(selectRuleDocument("satis.siparis")).toEqual({ document: "satis.siparis", section: "approval" });
    expect(visibleRuleSections("satis.siparis")).toEqual(["approval", "automatic", "try"]);
  });
  it("hides the approval tab for documents without an approval endpoint", () => {
    expect(visibleRuleSections("satis.teklif")).toEqual(["automatic"]);
    expect(visibleRuleSections("satinalma.talep")).toEqual(["automatic"]);
    expect(selectRuleDocument("satinalma.siparis")).toEqual({ document: "satinalma.siparis", section: "automatic" });
  });
  it("keeps document independent events in Genel", () => {
    expect(selectRuleDocument("Genel")).toEqual({ document: "Genel", section: "automatic" });
    expect(visibleRuleSections("Genel")).toEqual(["automatic"]);
    expect(triggersForDocument("Genel")).toEqual(["project.task-completed", "custom-form.submitted"]);
  });
  it("maps only catalog events to their owning documents", () => {
    expect(triggersForDocument("satis.teklif")).toEqual(["sales-quote.accepted"]);
    expect(triggersForDocument("satis.siparis")).toEqual([]);
  });
  it("disables editing without write capability", () => {
    expect(editDisabled(false)).toBe(true);
    expect(editDisabled(true)).toBe(false);
  });
});
