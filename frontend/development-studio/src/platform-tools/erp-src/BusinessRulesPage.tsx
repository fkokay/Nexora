import { useCallback, useEffect, useMemo, useState } from "react";
import { authenticatedFetch } from "./authApi";
import "./business-rules.css";
import { BusinessRulesHeader } from "./business-rules/components/BusinessRulesHeader";
import { RuleBuilder } from "./business-rules/components/RuleBuilder";
import { BusinessRuleCatalog } from "./business-rules/components/BusinessRuleCatalog";
import { BusinessRuleHistory } from "./business-rules/components/BusinessRuleHistory";
import type {
  Condition,
  Evaluation,
  Rule,
  Trigger,
  Workflow,
} from "./business-rules/types";
import { triggerCodeLabel } from "./business-rules/operatorLabels";

const defaultTrigger = "purchase-request.submitted";
export const operators: Record<string, [string, string][]> = {
  text: [
    ["Equals", "Eşittir"],
    ["NotEquals", "Eşit değildir"],
    ["Contains", "İçerir"],
    ["IsEmpty", "Boş"],
    ["IsNotEmpty", "Dolu"],
  ],
  number: [
    ["Equals", "Eşittir"],
    ["NotEquals", "Eşit değildir"],
    ["GreaterThan", "Büyüktür"],
    ["GreaterThanOrEqual", "En az"],
    ["LessThan", "Küçüktür"],
    ["LessThanOrEqual", "En çok"],
    ["IsEmpty", "Boş"],
    ["IsNotEmpty", "Dolu"],
  ],
  date: [
    ["Equals", "Eşittir"],
    ["NotEquals", "Eşit değildir"],
    ["Before", "Önce"],
    ["OnOrBefore", "En geç"],
    ["After", "Sonra"],
    ["OnOrAfter", "En erken"],
    ["IsEmpty", "Boş"],
    ["IsNotEmpty", "Dolu"],
  ],
};
export function defaultCondition(value: string): Condition {
  if (value === "sales-quote.accepted")
    return { field: "grandTotal", operator: "GreaterThan", value: "10000" };
  if (value === "project.task-completed")
    return {
      field: "plannedHours",
      operator: "GreaterThanOrEqual",
      value: "8",
    };
  return { field: "lineCount", operator: "GreaterThan", value: "5" };
}
export default function BusinessRulesPage({
  token,
  role,
  triggerFilter,
}: {
  token: string;
  role: string;
  triggerFilter?: string[];
}) {
  const admin = role === "TenantAdmin";
  const [rules, setRules] = useState<Rule[]>([]),
    [workflows, setWorkflows] = useState<Workflow[]>([]),
    [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [editing, setEditing] = useState<Rule | null>(null),
    [builderOpen, setBuilderOpen] = useState(false),
    [code, setCode] = useState(""),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [workflowCode, setWorkflowCode] = useState(""),
    [trigger, setTrigger] = useState(defaultTrigger),
    [triggerCatalog, setTriggerCatalog] = useState<Trigger[]>([]),
    [conditions, setConditions] = useState<Condition[]>([
      { field: "lineCount", operator: "GreaterThan", value: "5" },
    ]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [selectedRuleId, setSelectedRuleId] = useState("");
  const request = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const response = await authenticatedFetch(url, token, {
        ...init,
        headers: { "Content-Type": "application/json", ...init?.headers },
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          title?: string;
          errors?: Record<string, string[]>;
        } | null;
        throw new Error(
          body?.error ||
            Object.values(body?.errors ?? {})
              .flat()
              .join(" ") ||
            body?.title ||
            `İstek başarısız (${response.status})`,
        );
      }
      return response.status === 204
        ? (undefined as T)
        : (response.json() as Promise<T>);
    },
    [token],
  );
  const refresh = useCallback(async () => {
    const [r, w, catalog] = await Promise.all([
      request<Rule[]>("/api/business-rules/"),
      request<Workflow[]>("/api/workflows/definitions"),
      request<Trigger[]>("/api/business-rules/catalog"),
    ]);
    setRules(r);
    setWorkflows(w);
    setTriggerCatalog(catalog);
    if (admin)
      setEvaluations(
        await request<Evaluation[]>("/api/business-rules/evaluations"),
      );
  }, [request, admin]);
  useEffect(() => {
    void refresh().catch((e) => setError((e as Error).message));
  }, [refresh]);
  const visibleRules = useMemo(() => triggerFilter ? rules.filter((rule) => triggerFilter.includes(rule.trigger)) : rules, [rules, triggerFilter]);
  const visibleTriggers = useMemo(() => triggerFilter ? triggerCatalog.filter((triggerItem) => triggerFilter.includes(triggerItem.code)) : triggerCatalog, [triggerCatalog, triggerFilter]);
  const publishedWorkflows = useMemo(
      () => workflows.filter((x) => x.status === "Published"),
      [workflows],
    ),
    drafts = useMemo(() => visibleRules.filter((x) => x.status === "Draft"), [visibleRules]),
    published = useMemo(
      () => visibleRules.filter((x) => x.status === "Published"),
      [visibleRules],
    );
  const selectedRule =
    visibleRules.find((rule) => rule.id === selectedRuleId) ??
    published[0] ??
    drafts[0] ??
    null;
  const selectedTrigger = visibleTriggers.find((x) => x.code === trigger),
    fields = visibleTriggers
      .flatMap((x) => x.fields)
      .filter(
        (field, index, array) =>
          array.findIndex((other) => other.code === field.code) === index,
      ),
    selectedFields = selectedTrigger?.fields ?? [];
  const fieldType = (field: string) =>
      selectedFields.find((x) => x.code === field)?.type ?? "text",
    operatorsFor = (field: string) =>
      operators[fieldType(field)] ?? operators.text;
  const triggerLabel = (value: string) =>
    visibleTriggers.find((x) => x.code === value)?.label ?? triggerCodeLabel(value);
  function newRule() {
    const first =
      visibleTriggers.find((x) => x.code === defaultTrigger)?.code ??
      visibleTriggers[0]?.code ??
      defaultTrigger;
    setEditing(null);
    setBuilderOpen(true);
    setCode("");
    setName("");
    setDescription("");
    setTrigger(first);
    setWorkflowCode(publishedWorkflows[0]?.code ?? "");
    setConditions([defaultCondition(first)]);
  }
  function editRule(rule: Rule) {
    setEditing(rule);
    setBuilderOpen(true);
    setCode(rule.code);
    setName(rule.name);
    setDescription(rule.description ?? "");
    setTrigger(rule.trigger);
    setWorkflowCode(rule.workflowCode);
    setConditions(rule.conditions.map((x) => ({ ...x })));
  }
  function updateCondition(index: number, patch: Partial<Condition>) {
    setConditions((current) =>
      current.map((condition, i) =>
        i === index ? { ...condition, ...patch } : condition,
      ),
    );
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await request(
        editing ? `/api/business-rules/${editing.id}` : "/api/business-rules/",
        {
          method: editing ? "PUT" : "POST",
          body: JSON.stringify({
            code,
            name,
            description,
            workflowCode,
            conditions,
            trigger,
          }),
        },
      );
      setNotice("Kural taslağı kaydedildi.");
      setBuilderOpen(false);
      setEditing(null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function post(url: string) {
    setBusy(true);
    setError("");
    try {
      await request(url, { method: "POST" });
      setNotice("İşlem tamamlandı.");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const archived = visibleRules.filter((rule) => rule.status === "Archived");
  return (
    <div className="business-rules-page">
      <BusinessRulesHeader
        admin={admin}
        publishedCount={published.length}
        draftCount={drafts.length}
        evaluationCount={evaluations.length}
        matchedCount={evaluations.filter((item) => item.matched).length}
        canCreate={!!visibleTriggers.length}
        onCreate={newRule}
      />
      {error && <div className="rules-alert error">{error}</div>}
      {notice && (
        <div className="rules-alert success">
          {notice}
          <button onClick={() => setNotice("")}>Kapat</button>
        </div>
      )}
      {admin && builderOpen && (
        <RuleBuilder
          editing={editing}
          code={code}
          name={name}
          description={description}
          workflowCode={workflowCode}
          trigger={trigger}
          triggerCatalog={visibleTriggers}
          publishedWorkflows={publishedWorkflows}
          selectedTrigger={selectedTrigger}
          selectedFields={selectedFields}
          conditions={conditions}
          busy={busy}
          fieldType={fieldType}
          operatorsFor={operatorsFor}
          onCodeChange={setCode}
          onNameChange={setName}
          onDescriptionChange={setDescription}
          onWorkflowChange={setWorkflowCode}
          onTriggerChange={(value) => {
            setTrigger(value);
            setConditions([defaultCondition(value)]);
          }}
          onConditionChange={updateCondition}
          onAddCondition={() => {
            const field = selectedFields[0];
            if (field)
              setConditions((current) => [
                ...current,
                {
                  field: field.code,
                  operator: operatorsFor(field.code)[0][0],
                  value: "",
                },
              ]);
          }}
          onRemoveCondition={(index) =>
            setConditions((current) => current.filter((_, i) => i !== index))
          }
          onCancel={() => setBuilderOpen(false)}
          onSave={() => void save()}
        />
      )}
      <BusinessRuleCatalog
        admin={admin}
        busy={busy}
        published={published}
        drafts={drafts}
        selectedRule={selectedRule}
        fields={fields}
        publishedWorkflows={publishedWorkflows}
        triggerLabel={triggerLabel}
        onSelect={setSelectedRuleId}
        onEdit={editRule}
        onPost={(url) => void post(url)}
      />
      {admin && (
        <BusinessRuleHistory
          busy={busy}
          evaluations={evaluations}
          archived={archived}
          totalRuleCount={visibleRules.length}
          onPost={(url) => void post(url)}
        />
      )}
    </div>
  );
}
