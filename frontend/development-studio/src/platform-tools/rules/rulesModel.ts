import type { Condition, Rule, Trigger, TriggerField, Workflow } from "../erp-src/business-rules/types";
import { OPERATOR_LABELS } from "../erp-src/business-rules/operatorLabels";

export type RuleSection = "approval" | "automatic" | "try";
export type DocumentSummary = { document: string; label: string; ruleCount: number; approvalTransitions?: { transition: string; label: string }[] };

export const GENERAL = "Genel";
/** Satış siparişindeki dört yerleşik modül kontrolü (cari risk, stok, geçiş ve yetki denetimleri). */
export const BUILT_IN_CHECKS = 4;
export const NO_APPROVAL_NOTE = "Bu belgede onay adımı yok; otomatik kurallar kullanılabilir.";

/** Belge onay kuralı (Onayla geçişi) uç noktası yalnız satış siparişinde var. */
export function hasApprovalEndpoint(document: string, documents: DocumentSummary[] = []): boolean {
  return (documents.find((item) => item.document === document)?.approvalTransitions?.length ?? (document === "satis.siparis" ? 1 : 0)) > 0;
}

export function visibleRuleSections(document: string, documents: DocumentSummary[] = []): RuleSection[] {
  return hasApprovalEndpoint(document, documents) ? ["approval", "automatic", "try"] : ["automatic"];
}
export function editDisabled(canWrite: boolean): boolean { return !canWrite; }
export function selectRuleDocument(document: string, documents: DocumentSummary[] = []): { document: string; section: RuleSection } {
  return { document, section: hasApprovalEndpoint(document, documents) ? "approval" : "automatic" };
}
const triggerPrefixes: [string, string][] = [
  ["sales-order.", "satis.siparis"], ["sales-quote.", "satis.teklif"],
  ["purchase-order.", "satinalma.siparis"], ["purchase-request.", "satinalma.talep"],
];

/** Catalog-driven routing keeps newly supported backend events visible automatically. */
export function triggersForDocument(document: string, catalog: Trigger[] = []): string[] {
  return catalog.filter((item) => {
    const target = triggerPrefixes.find(([prefix]) => item.code.startsWith(prefix))?.[1] ?? GENERAL;
    return target === document;
  }).map((item) => item.code);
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

export const OPERATOR_TEXT = OPERATOR_LABELS;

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

export function documentCount(document: string, rules: Rule[], documentRules: DocumentRuleState | null, fallback: number, catalog: Trigger[] = []): number {
  const automatic = automaticCounts(rules, triggersForDocument(document, catalog)).published;
  if (hasApprovalEndpoint(document)) return documentRules ? documentRules.published + automatic : fallback;
  return automatic;
}

export function documentHasDraft(document: string, rules: Rule[], documentRules: DocumentRuleState | null, catalog: Trigger[] = []): boolean {
  return automaticCounts(rules, triggersForDocument(document, catalog)).draft > 0 || (hasApprovalEndpoint(document) && !!documentRules?.draft);
}

/** Sayfanın üstündeki "Şu an çalışan" cümlesi; yalnız mevcut yüklü verilerden hesaplanır. */
export function liveStatusText(document: string, rules: Rule[], documentRules: DocumentRuleState | null, catalog: Trigger[] = []): string {
  const automatic = automaticCounts(rules, triggersForDocument(document, catalog));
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
