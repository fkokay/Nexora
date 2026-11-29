import type { Condition, Rule, Trigger, TriggerField, Workflow } from "../erp-src/business-rules/types";

export type RuleSection = "approval" | "automatic" | "try";
export type DocumentSummary = { document: string; label: string; ruleCount: number };

export const GENERAL = "Genel";
/** Satış siparişindeki dört yerleşik modül kontrolü (cari risk, stok, geçiş ve yetki denetimleri). */
export const BUILT_IN_CHECKS = 4;
export const NO_APPROVAL_NOTE = "Bu belgede onay adımı yok; otomatik kurallar kullanılabilir.";

/** Belge onay kuralı (Onayla geçişi) uç noktası yalnız satış siparişinde var. */
export function hasApprovalEndpoint(document: string): boolean {
  return document === "satis.siparis";
}

export function visibleRuleSections(document: string): RuleSection[] {
  return hasApprovalEndpoint(document) ? ["approval", "automatic", "try"] : ["automatic"];
}
export function editDisabled(canWrite: boolean): boolean { return !canWrite; }
export function selectRuleDocument(document: string): { document: string; section: RuleSection } {
  return { document, section: hasApprovalEndpoint(document) ? "approval" : "automatic" };
}
export function triggersForDocument(document: string): string[] {
  if (document === GENERAL) return ["project.task-completed", "custom-form.submitted"];
  const mapping: Record<string, string[]> = {
    "satis.teklif": ["sales-quote.accepted"],
    "satinalma.siparis": ["purchase-order.created"],
    "satinalma.talep": ["purchase-request.submitted"],
  };
  return mapping[document] ?? [];
}

/** Aynı koddaki kural sürümleri tek satırda toplanır: taslak varsa o gösterilir, yayımlı sürüm yine çalışır. */
export type RuleGroup = { code: string; current: Rule; published: Rule | null; draft: Rule | null };

export function groupRules(rules: Rule[], triggers: string[]): RuleGroup[] {
  const byCode = new Map<string, Rule[]>();
  for (const rule of rules) {
    if (!triggers.includes(rule.trigger) || (rule.status !== "Published" && rule.status !== "Draft")) continue;
    byCode.set(rule.code, [...(byCode.get(rule.code) ?? []), rule]);
  }
  const latest = (items: Rule[], status: string) =>
    items.filter((item) => item.status === status).sort((a, b) => b.version - a.version)[0] ?? null;
  return [...byCode.entries()]
    .map(([code, items]) => {
      const published = latest(items, "Published");
      const draft = latest(items, "Draft");
      return { code, current: (draft ?? published)!, published, draft };
    })
    .sort((a, b) => a.current.name.localeCompare(b.current.name, "tr-TR"));
}

export function automaticCounts(rules: Rule[], triggers: string[]): { published: number; draft: number } {
  const groups = groupRules(rules, triggers);
  return { published: groups.filter((g) => g.published).length, draft: groups.filter((g) => g.draft).length };
}

const OPERATOR_TEXT: Record<string, string> = {
  Equals: "=", NotEquals: "≠", GreaterThan: ">", GreaterThanOrEqual: "≥", LessThan: "<", LessThanOrEqual: "≤",
  Contains: "içerir", IsEmpty: "boş", IsNotEmpty: "dolu", Before: "öncesi", OnOrBefore: "en geç", After: "sonrası", OnOrAfter: "en erken",
};

export function conditionsSummary(conditions: Condition[], fields: TriggerField[]): string {
  if (conditions.length === 0) return "koşulsuz";
  return conditions.map((condition) => {
    const label = fields.find((field) => field.code === condition.field)?.label ?? condition.field;
    const op = OPERATOR_TEXT[condition.operator] ?? condition.operator;
    return ["IsEmpty", "IsNotEmpty"].includes(condition.operator) ? `${label} ${op}` : `${label} ${op} ${condition.value}`;
  }).join(" ve ");
}

export type RuleRowView = { id: string; code: string; trigger: string; conditions: string; flow: string; status: "Yayında" | "Taslak"; draft: boolean };

export function ruleRowView(group: RuleGroup, catalog: Trigger[], workflows: Pick<Workflow, "code" | "name">[]): RuleRowView {
  const rule = group.current;
  const trigger = catalog.find((item) => item.code === rule.trigger);
  return {
    id: rule.id,
    code: rule.code,
    trigger: trigger?.label ?? rule.trigger,
    conditions: conditionsSummary(rule.conditions, trigger?.fields ?? []),
    flow: workflows.find((item) => item.code === rule.workflowCode)?.name ?? rule.workflowCode,
    status: group.draft ? "Taslak" : "Yayında",
    draft: !!group.draft,
  };
}

export type DocumentRuleState = { published: number; draft: boolean };

export function documentCount(document: string, rules: Rule[], documentRules: DocumentRuleState | null, fallback: number): number {
  const automatic = automaticCounts(rules, triggersForDocument(document)).published;
  if (hasApprovalEndpoint(document)) return documentRules ? documentRules.published + automatic : fallback;
  return automatic;
}

export function documentHasDraft(document: string, rules: Rule[], documentRules: DocumentRuleState | null): boolean {
  return automaticCounts(rules, triggersForDocument(document)).draft > 0 || (hasApprovalEndpoint(document) && !!documentRules?.draft);
}

/** Sayfanın üstündeki "Şu an çalışan" cümlesi; yalnız mevcut yüklü verilerden hesaplanır. */
export function liveStatusText(document: string, rules: Rule[], documentRules: DocumentRuleState | null): string {
  const automatic = automaticCounts(rules, triggersForDocument(document));
  if (hasApprovalEndpoint(document)) {
    const published = documentRules?.published ?? 0;
    return [
      `${BUILT_IN_CHECKS} modül kontrolü çalışıyor`,
      published > 0 ? `${published} danışman kuralı yayında` : "yayında danışman kuralı yok",
      documentRules?.draft ? "taslakta değişiklik var" : "taslak yok",
      published > 0 ? "eşleşmezse sipariş kaydeden onaylar" : "sipariş kaydeden onaylar",
    ].join(" · ");
  }
  return [
    automatic.published > 0 ? `${automatic.published} otomatik kural yayında` : "yayında otomatik kural yok",
    automatic.draft > 0 ? `${automatic.draft} taslak var` : "taslak yok",
  ].join(" · ");
}
