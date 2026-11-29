import { describe, expect, it } from "vitest";
import { editDisabled, selectRuleDocument, triggersForDocument, visibleRuleSections } from "./RulesPage";
import type { Trigger } from "../erp-src/business-rules/types";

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
  it("takes approval transitions from the overview catalog", () => {
    const documents = [
      { document: "satinalma.siparis", label: "Satın alma siparişi", ruleCount: 0, approvalTransitions: [{ transition: "onayla", label: "Onayla" }] },
      { document: "satinalma.talep", label: "Satın alma talebi", ruleCount: 0, approvalTransitions: [{ transition: "onayla", label: "Onayla" }] },
      { document: "satis.teklif", label: "Satış teklifi", ruleCount: 0, approvalTransitions: [{ transition: "kabul", label: "Kabul" }] },
    ];
    for (const item of documents) expect(visibleRuleSections(item.document, documents)).toEqual(["approval", "automatic", "try"]);
    expect(selectRuleDocument("satis.teklif", documents)).toEqual({ document: "satis.teklif", section: "approval" });
  });
  it("keeps document independent events in Genel", () => {
    expect(selectRuleDocument("Genel")).toEqual({ document: "Genel", section: "automatic" });
    expect(visibleRuleSections("Genel")).toEqual(["automatic"]);
    const catalog: Trigger[] = [{ code: "project.task-completed", label: "", description: "", fields: [] }, { code: "custom-form.submitted", label: "", description: "", fields: [] }];
    expect(triggersForDocument("Genel", catalog)).toEqual(["project.task-completed", "custom-form.submitted"]);
  });
  it("maps only catalog events to their owning documents", () => {
    const catalog: Trigger[] = ["sales-order.created", "sales-quote.accepted", "purchase-order.created", "purchase-request.submitted", "new-domain.changed"]
      .map((code) => ({ code, label: code, description: "", fields: [] }));
    expect(triggersForDocument("satis.siparis", catalog)).toEqual(["sales-order.created"]);
    expect(triggersForDocument("satis.teklif", catalog)).toEqual(["sales-quote.accepted"]);
    expect(triggersForDocument("satinalma.siparis", catalog)).toEqual(["purchase-order.created"]);
    expect(triggersForDocument("satinalma.talep", catalog)).toEqual(["purchase-request.submitted"]);
    expect(triggersForDocument("Genel", catalog)).toEqual(["new-domain.changed"]);
  });
  it("disables editing without write capability", () => {
    expect(editDisabled(false)).toBe(true);
    expect(editDisabled(true)).toBe(false);
  });
});
