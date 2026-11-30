import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Rule, Trigger } from "../erp-src/business-rules/types";
import { DocumentList, RuleRows } from "./RuleRows";
import {
  NO_APPROVAL_NOTE, automaticCounts, conditionsSummary, documentCount, documentHasDraft, groupRules, liveStatusText, ruleRowView,
} from "./rulesModel";

const rule = (over: Partial<Rule>): Rule => ({
  id: "r1", code: "buyuk-teklif", name: "Büyük teklif", description: null, trigger: "sales-quote.accepted", version: 1, status: "Published",
  conditions: [{ field: "grandTotal", operator: "GreaterThan", value: "50000" }], workflowCode: "teklif-inceleme", createdAt: "", updatedAt: "", ...over,
});
const catalog: Trigger[] = [{ code: "sales-quote.accepted", label: "Teklif kabul edildi", description: "", fields: [{ code: "grandTotal", label: "Genel toplam", type: "number" }] }];
const flows = [{ code: "teklif-inceleme", name: "Teklif inceleme akışı" }];

describe("rule rows", () => {
  it("uses the Turkish operator select label in generated summaries", () => {
    const fields = [{ code: "plannedHours", label: "Planlanan saat", type: "number" }];
    const summary = conditionsSummary([{ field: "plannedHours", operator: "GreaterThanOrEqual", value: "8" }], fields);
    expect(summary).toBe("Planlanan saat En az 8");
    expect(summary).not.toContain("GreaterThanOrEqual");
  });
  it("summarizes trigger, conditions and linked flow", () => {
    const [group] = groupRules([rule({})], ["sales-quote.accepted"]);
    expect(ruleRowView(group, catalog, flows)).toMatchObject({ trigger: "Teklif kabul edildi", conditions: "Genel toplam Büyüktür 50000", flow: "Teklif inceleme akışı", status: "Yayında" });
    expect(conditionsSummary([], [])).toBe("koşulsuz");
  });
  it("shows the draft over the published version and counts both", () => {
    const rules = [rule({}), rule({ id: "r2", version: 2, status: "Draft" }), rule({ id: "r3", code: "x", status: "Archived" })];
    const groups = groupRules(rules, ["sales-quote.accepted"]);
    expect(groups).toHaveLength(1);
    expect(ruleRowView(groups[0], catalog, flows).status).toBe("Taslak");
    expect(automaticCounts(rules, ["sales-quote.accepted"])).toEqual({ published: 1, draft: 1 });
  });
  it("renders the Şu olunca · şu koşulda → flow row layout with the add button", () => {
    const rows = groupRules([rule({})], ["sales-quote.accepted"]).map((g) => ruleRowView(g, catalog, flows));
    const html = renderToString(<RuleRows rows={rows} canWrite canPublish busy={false} onOpen={() => {}} onPublish={() => {}} onAdd={() => {}} />);
    expect(html).toContain("Şu olunca");
    expect(html).toContain("şu koşulda");
    expect(html).toContain("Teklif inceleme akışı");
    expect(html).toContain("Yayında");
    expect(html).toContain("Kural ekle");
    expect(html).not.toContain("OTOMASYON");
    expect(html).not.toContain("TENANT İŞ AKIŞLARI");
  });
  it("hides the add button without write permission and explains an empty list", () => {
    const html = renderToString(<RuleRows rows={[]} canWrite={false} canPublish={false} busy={false} onOpen={() => {}} onPublish={() => {}} onAdd={() => {}} />);
    expect(html).not.toContain("Kural ekle");
    expect(html).toContain("Bu belge için otomatik kural yok");
  });
});

describe("live status and counts", () => {
  it("describes the order document from built-in checks, published rules and drafts", () => {
    expect(liveStatusText("satis.siparis", [], { published: 0, draft: false })).toBe("4 modül kontrolü çalışıyor · yayında danışman kuralı yok · taslak yok · sipariş kaydeden onaylar");
    expect(liveStatusText("satis.siparis", [], { published: 2, draft: true })).toContain("2 danışman kuralı yayında · taslakta değişiklik var");
  });
  it("describes other documents by automatic rule counts", () => {
    expect(liveStatusText("satis.teklif", [], null, catalog)).toBe("yayında otomatik kural yok · taslak yok");
    expect(liveStatusText("satis.teklif", [rule({}), rule({ id: "d", code: "y", status: "Draft" })], null, catalog)).toBe("1 otomatik kural yayında · 1 taslak var");
  });
  it("counts published rules only and flags drafts in the document list", () => {
    const rules = [rule({}), rule({ id: "d", code: "y", status: "Draft" })];
    expect(documentCount("satis.teklif", rules, null, 9, catalog)).toBe(1);
    expect(documentCount("satis.siparis", rules, { published: 3, draft: false }, 9)).toBe(3);
    expect(documentHasDraft("satis.teklif", rules, null, catalog)).toBe(true);
    const html = renderToString(<DocumentList selected="satis.teklif" onSelect={() => {}} items={[{ document: "satis.teklif", label: "Satış teklifi", ruleCount: 2, count: 1, hasDraft: true }]} />);
    expect(html).toContain("taslak");
    expect(html).toContain("Satış teklifi");
  });
  it("uses the approval-free note text", () => {
    expect(NO_APPROVAL_NOTE).toBe("Bu belgede onay adımı yok; otomatik kurallar kullanılabilir.");
  });
});
