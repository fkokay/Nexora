import { useState } from "react";
import { Workflow as WorkflowIcon } from "lucide-react";
import { RuleBuilder } from "../erp-src/business-rules/components/RuleBuilder";
import { WorkflowBuilder } from "../erp-src/workflows/components/WorkflowBuilder";
import { defaultCondition, operators } from "../erp-src/BusinessRulesPage";
import type { Condition, Rule, Trigger } from "../erp-src/business-rules/types";
import type { WorkflowDefinition, WorkflowStep } from "../erp-src/workflows/types";
import { RuleRows, SidePanel } from "./RuleRows";
import { apiRequest } from "./rulesApi";
import { conditionsSummary, groupRules, ruleRowView, triggersForDocument } from "./rulesModel";
import "../erp-src/business-rules.css";
import "../erp-src/workflow.css";

const flowRoles = ["TenantAdmin", "TenantDeveloper", "TenantUser"];
const firstStep = (): WorkflowStep => ({ name: "Yönetici onayı", approverRole: "TenantAdmin" });
export type RulesData = { rules: Rule[]; workflows: WorkflowDefinition[] };

type Props = {
  token: string;
  document: string;
  rules: Rule[];
  workflows: WorkflowDefinition[];
  catalog: Trigger[];
  canWrite: boolean;
  canPublish: boolean;
  canWriteWorkflows: boolean;
  canPublishWorkflows: boolean;
  reload: () => Promise<RulesData>;
};

export default function AutomaticRules({ token, document, rules, workflows, catalog, canWrite, canPublish, canWriteWorkflows, canPublishWorkflows, reload }: Props) {
  const [panel, setPanel] = useState<"rule" | "flow" | null>(null);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [viewing, setViewing] = useState<Rule | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [workflowCode, setWorkflowCode] = useState("");
  const [trigger, setTrigger] = useState("");
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [flowEditing, setFlowEditing] = useState<WorkflowDefinition | null>(null);
  const [inlineFlow, setInlineFlow] = useState(false);
  const [fCode, setFCode] = useState("");
  const [fName, setFName] = useState("");
  const [fDescription, setFDescription] = useState("");
  const [fSteps, setFSteps] = useState<WorkflowStep[]>([firstStep()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const triggers = triggersForDocument(document, catalog);
  const visibleTriggers = catalog.filter((item) => triggers.includes(item.code));
  const groups = groupRules(rules, triggers);
  const rows = groups.map((group) => ruleRowView(group, catalog, workflows));
  const publishedWorkflows = workflows.filter((item) => item.status === "Published");
  const selectedTrigger = visibleTriggers.find((item) => item.code === trigger);
  const selectedFields = selectedTrigger?.fields ?? [];
  const fieldType = (field: string) => selectedFields.find((item) => item.code === field)?.type ?? "text";
  const operatorsFor = (field: string) => operators[fieldType(field)] ?? operators.text;
  const flowOf = (value: string) =>
    workflows.find((item) => item.code === value && item.status === "Published") ?? workflows.find((item) => item.code === value);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function loadRule(rule: Rule | null) {
    const first = rule?.trigger ?? visibleTriggers[0]?.code ?? "";
    setEditing(rule);
    setViewing(null);
    setCode(rule?.code ?? "");
    setName(rule?.name ?? "");
    setDescription(rule?.description ?? "");
    setTrigger(first);
    setWorkflowCode(rule?.workflowCode ?? publishedWorkflows[0]?.code ?? "");
    setConditions(rule ? rule.conditions.map((item) => ({ ...item })) : [defaultCondition(first)]);
    setPanel("rule");
  }
  function openRow(id: string) {
    const group = groups.find((item) => item.current.id === id);
    if (!group) return;
    if (canWrite && group.draft) loadRule(group.draft);
    else {
      setViewing(group.current);
      setEditing(null);
      setPanel("rule");
    }
  }
  async function newDraftFrom(rule: Rule) {
    await run(async () => {
      await apiRequest(token, `/api/business-rules/${rule.id}/draft`, { method: "POST" });
      const fresh = await reload();
      const draft = fresh.rules.filter((item) => item.code === rule.code && item.status === "Draft").sort((a, b) => b.version - a.version)[0];
      if (draft) loadRule(draft);
    });
  }
  async function saveRule() {
    if (!workflowCode.trim()) {
      setError("Kural taslağını kaydetmek için geçerli bir akış kodu gerekir. Yayımlanmış bir akış seçin veya Yeni akış ile taslak oluşturun.");
      return;
    }
    await run(async () => {
      await apiRequest(token, editing ? `/api/business-rules/${editing.id}` : "/api/business-rules/", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({ code, name, description, workflowCode, conditions, trigger }),
      });
      setNotice("Kural taslağı kaydedildi.");
      setPanel(null);
      setEditing(null);
      await reload();
    });
  }
  async function publishRule(id: string) {
    await run(async () => {
      await apiRequest(token, `/api/business-rules/${id}/publish`, { method: "POST" });
      setNotice("Kural yayımlandı.");
      await reload();
    });
  }
  function loadFlow(def: WorkflowDefinition | null) {
    setInlineFlow(false);
    setFlowEditing(def);
    setFCode(def?.code ?? "");
    setFName(def?.name ?? "");
    setFDescription(def?.description ?? "");
    setFSteps(def ? def.steps.map((item) => ({ ...item })) : [firstStep()]);
    setPanel("flow");
  }
  function newFlowForRule() {
    if (!canWriteWorkflows) {
      setError("Akış oluşturmak için iş akışları yazma izni gerekir. Bir yöneticiden izin isteyin veya mevcut bir yayımlanmış akışı seçin.");
      return;
    }
    setFlowEditing(null);
    setInlineFlow(true);
    setFCode(""); setFName(""); setFDescription(""); setFSteps([firstStep()]);
    setError("");
    setPanel("flow");
  }
  async function editFlow(def: WorkflowDefinition) {
    if (def.status === "Draft") return loadFlow(def);
    const existing = workflows.find((item) => item.code === def.code && item.status === "Draft");
    if (existing) return loadFlow(existing);
    await run(async () => {
      await apiRequest(token, `/api/workflows/definitions/${def.id}/draft`, { method: "POST" });
      const fresh = await reload();
      loadFlow(fresh.workflows.find((item) => item.code === def.code && item.status === "Draft") ?? null);
    });
  }
  async function saveFlow() {
    await run(async () => {
      const saved = await apiRequest<WorkflowDefinition>(token, flowEditing ? `/api/workflows/definitions/${flowEditing.id}` : "/api/workflows/definitions", {
        method: flowEditing ? "PUT" : "POST",
        body: JSON.stringify({ code: fCode, name: fName, description: fDescription, steps: fSteps }),
      });
      const fresh = await reload();
      const draft = fresh.workflows.find((item) => item.code === fCode && item.status === "Draft") ?? saved;
      if (inlineFlow && canPublishWorkflows) {
        await apiRequest(token, `/api/workflows/definitions/${draft.id}/publish`, { method: "POST" });
        const published = await reload();
        const active = published.workflows.find((item) => item.code === fCode && item.status === "Published");
        if (!active) throw new Error("Akış yayımlandı ancak listede bulunamadı. Akış listesini yenileyip yeniden seçin.");
        setWorkflowCode(active.code);
        setFlowEditing(null); setInlineFlow(false); setPanel("rule");
        setNotice("Yeni akış oluşturuldu, yayımlandı ve kurala seçildi.");
      } else if (inlineFlow) {
        setWorkflowCode(draft.code);
        setFlowEditing(null); setInlineFlow(false); setPanel("rule");
        setNotice("Akış taslağı oluşturuldu ve kurala seçildi. Kural taslak olarak kaydedilebilir; kuralı yayımlamak için önce iş akışını yayımlama yetkisi olan bir kullanıcı akışı yayımlamalıdır.");
      } else {
        setFlowEditing(draft);
        setNotice("Akış taslağı kaydedildi.");
      }
    });
  }
  async function publishFlow() {
    if (!flowEditing) return;
    await run(async () => {
      await apiRequest(token, `/api/workflows/definitions/${flowEditing.id}/publish`, { method: "POST" });
      await reload();
      setWorkflowCode(flowEditing.code);
      setFlowEditing(null);
      setPanel("rule");
      setNotice("Akış yayımlandı.");
    });
  }

  const flow = flowOf(viewing ? viewing.workflowCode : workflowCode);
  const flowManaged = !!flow?.code.startsWith("belge-kurali-");
  const viewTrigger = viewing ? catalog.find((item) => item.code === viewing.trigger) : undefined;

  return (
    <section className="rules-panel rules-auto">
      <header>
        <div><WorkflowIcon size={17} /><h3>Otomatik kurallar</h3></div>
        {!canWrite && <span>Salt okunur</span>}
      </header>
      {error && <p role="alert" className="rules-alert">{error}</p>}
      {notice && <p role="status" className="rules-notice">{notice}<button type="button" onClick={() => setNotice("")}>Kapat</button></p>}
      {triggers.length === 0 ? (
        <p className="rules-reason">Bu belgeye bağlı otomatik olay kuralı yok. Onayla geçişindeki kararlar Onay sekmesinde yönetilir.</p>
      ) : (
        <RuleRows rows={rows} canWrite={canWrite} canPublish={canPublish} busy={busy} onOpen={openRow}
          onPublish={(id) => void publishRule(id)} onAdd={() => loadRule(null)}
          addDisabledReason={visibleTriggers.length === 0 ? "Olay kataloğu yüklenemedi." : undefined} />
      )}

      {panel === "rule" && (
        <SidePanel title={viewing ? viewing.name : editing ? "Kuralı düzenle" : "Yeni kural"}
          subtitle={viewing ? `${viewing.code} · v${viewing.version} · Yayında` : undefined}
          onClose={() => { setPanel(null); setViewing(null); }}>
          <div className="business-rules-page rules-embed">
            {viewing ? (
              <section className="rules-view">
                <p><b>Şu olunca</b> {viewTrigger?.label ?? viewing.trigger}</p>
                <p><b>Şu koşulda</b> {conditionsSummary(viewing.conditions, viewTrigger?.fields ?? [])}</p>
                {canWrite && <button type="button" className="primary" disabled={busy} onClick={() => void newDraftFrom(viewing)}>Yeni sürüm düzenle</button>}
              </section>
            ) : (
              <RuleBuilder editing={editing} code={code} name={name} description={description} workflowCode={workflowCode} trigger={trigger}
                triggerCatalog={visibleTriggers} publishedWorkflows={publishedWorkflows} workflowOptions={[...publishedWorkflows, ...workflows.filter((item) => item.status === "Draft")]} selectedTrigger={selectedTrigger} selectedFields={selectedFields}
                conditions={conditions} busy={busy} fieldType={fieldType} operatorsFor={operatorsFor}
                onCodeChange={setCode} onNameChange={setName} onDescriptionChange={setDescription} onWorkflowChange={setWorkflowCode}
                onTriggerChange={(value) => { setTrigger(value); setConditions([defaultCondition(value)]); }}
                onConditionChange={(index, patch) => setConditions((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))}
                onAddCondition={() => {
                  const field = selectedFields[0];
                  if (field) setConditions((current) => [...current, { field: field.code, operator: operatorsFor(field.code)[0][0], value: "" }]);
                }}
                onRemoveCondition={(index) => setConditions((current) => current.filter((_, i) => i !== index))}
                onCancel={() => setPanel(null)} onSave={() => void saveRule()} />
            )}
            <section className="rules-flow-summary" aria-label="Bağlı akış">
              <h4>Çalıştırdığı akış</h4>
              {flow ? (
                <>
                  <p><b>{flow.name}</b> <small>{flow.code} · v{flow.version} · {flow.steps.length} adım</small></p>
                  <ol>{flow.steps.map((step, index) => <li key={index}><span>{String(index + 1).padStart(2, "0")}</span>{step.name}<em>{step.approverRole}</em></li>)}</ol>
                </>
              ) : (
                <p className="rules-muted">{publishedWorkflows.length === 0 ? "Yayımlanmış akış yok; önce bir akış oluşturup yayımlayın." : "Akış seçilmedi."}</p>
              )}
              <div className="rules-flow-actions">
                {canWriteWorkflows && flow && !flowManaged && <button type="button" className="secondary" disabled={busy} onClick={() => void editFlow(flow)}>Akışı düzenle</button>}
                {!viewing && <button type="button" className="secondary" disabled={busy || !canWriteWorkflows} title={!canWriteWorkflows ? "Akış oluşturmak için iş akışları yazma izni gerekir." : undefined} onClick={newFlowForRule}>Yeni akış</button>}
                {!canWriteWorkflows && !viewing && <small className="rules-muted">Yeni akış oluşturmak için iş akışları yazma izni gerekir; mevcut bir yayımlanmış akışı seçin.</small>}
                {!canPublishWorkflows && !viewing && workflows.some((item) => item.status === "Draft" && item.code === workflowCode) && <small className="rules-muted">Seçili akış taslak. Yayımlamak için iş akışları yürütme izni gerekir.</small>}
                {flowManaged && <small className="rules-muted">Sistemce yönetilen akış; buradan düzenlenmez.</small>}
              </div>
            </section>
          </div>
        </SidePanel>
      )}

      {panel === "flow" && (
        <SidePanel title={flowEditing ? "Akışı düzenle" : "Yeni akış"} subtitle="Akış, kuralın taslağından ayrı yayımlanır." onClose={() => setPanel("rule")}>
          <div className="workflow-page rules-embed">
            <WorkflowBuilder editing={flowEditing} busy={busy} code={fCode} name={fName} description={fDescription} steps={fSteps} roles={flowRoles}
              onCodeChange={setFCode} onNameChange={setFName} onDescriptionChange={setFDescription}
              onClose={() => setPanel("rule")} onSave={() => void saveFlow()}
              onAddStep={() => setFSteps((current) => [...current, { name: `Onay adımı ${current.length + 1}`, approverRole: "TenantAdmin" }])}
              onUpdateStep={(index, patch) => setFSteps((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)))}
              onRemoveStep={(index) => setFSteps((current) => current.filter((_, i) => i !== index))} />
            {flowEditing && canPublishWorkflows && <button type="button" className="primary rules-flow-publish" disabled={busy} onClick={() => void publishFlow()}>Akışı yayımla</button>}
          </div>
        </SidePanel>
      )}
    </section>
  );
}
