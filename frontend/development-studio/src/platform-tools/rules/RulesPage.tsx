import { useCallback, useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { authenticatedFetch } from "../erp-src/authApi";
import DocumentRulesPage from "../document-rules/DocumentRulesPage";
import { loadRules } from "../document-rules/documentRulesClient";
import type { Rule, Trigger } from "../erp-src/business-rules/types";
import type { WorkflowDefinition } from "../erp-src/workflows/types";
import AutomaticRules, { type RulesData } from "./AutomaticRules";
import { DocumentList } from "./RuleRows";
import { apiRequest } from "./rulesApi";
import {
  GENERAL,
  NO_APPROVAL_NOTE,
  documentCount,
  documentHasDraft,
  editDisabled,
  hasApprovalEndpoint,
  liveStatusText,
  selectRuleDocument,
  triggersForDocument,
  visibleRuleSections,
  type DocumentRuleState,
  type DocumentSummary,
  type RuleSection,
} from "./rulesModel";
import "./rules.css";

export { editDisabled, selectRuleDocument, triggersForDocument, visibleRuleSections };

type Capabilities = Record<string, { read: boolean; write: boolean; execute: boolean }>;
type Overview = { documents: DocumentSummary[]; capabilities: Capabilities };

export default function RulesPage({ token }: { token: string; role?: string }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [rules, setRules] = useState<Rule[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [catalog, setCatalog] = useState<Trigger[]>([]);
  const [documentRules, setDocumentRules] = useState<DocumentRuleState | null>(null);
  const [selectedDocument, setSelectedDocument] = useState("satis.siparis");
  const [section, setSection] = useState<RuleSection>("approval");
  const [error, setError] = useState("");

  const caps = overview?.capabilities;
  const canReadRules = !!caps?.businessRules?.read;
  const canReadWorkflows = !!caps?.workflows?.read;
  const canReadDocumentRules = !!caps?.documentRules?.read;

  const reloadData = useCallback(async (): Promise<RulesData> => {
    const [nextRules, nextWorkflows] = await Promise.all([
      canReadRules ? apiRequest<Rule[]>(token, "/api/business-rules/") : Promise.resolve([] as Rule[]),
      canReadWorkflows ? apiRequest<WorkflowDefinition[]>(token, "/api/workflows/definitions") : Promise.resolve([] as WorkflowDefinition[]),
    ]);
    setRules(nextRules);
    setWorkflows(nextWorkflows);
    return { rules: nextRules, workflows: nextWorkflows };
  }, [token, canReadRules, canReadWorkflows]);
  const reloadDocumentRules = useCallback(async () => {
    if (!canReadDocumentRules) return setDocumentRules(null);
    try {
      const view = await loadRules(token);
      setDocumentRules({ published: (view.published?.rules ?? []).filter((rule) => rule.enabled).length, draft: !!view.draft });
    } catch { setDocumentRules(null); }
  }, [token, canReadDocumentRules]);

  useEffect(() => {
    void (async () => {
      const response = await authenticatedFetch("/api/rules/overview", token);
      if (!response.ok) throw new Error("Kurallar özeti yüklenemedi.");
      setOverview((await response.json()) as Overview);
    })().catch((failure) => setError((failure as Error).message));
  }, [token]);
  useEffect(() => {
    if (!overview) return;
    void reloadData().catch((failure) => setError((failure as Error).message));
    if (canReadRules) apiRequest<Trigger[]>(token, "/api/business-rules/catalog").then(setCatalog).catch(() => setCatalog([]));
  }, [overview, reloadData, canReadRules, token]);
  // Onay sekmesinde yapılan taslak/yayın değişikliği sol listeye ve üst özete yansısın.
  useEffect(() => { if (overview) void reloadDocumentRules(); }, [overview, section, reloadDocumentRules]);

  const docs = overview?.documents ?? [];
  const selected = docs.find((item) => item.document === selectedDocument);
  const isGeneral = selectedDocument === GENERAL;
  const approvalAvailable = hasApprovalEndpoint(selectedDocument, docs);
  const approvalTransition = selected?.approvalTransitions?.[0]?.transition ?? "onayla";
  const activeSection = visibleRuleSections(selectedDocument, docs).includes(section) ? section : "automatic";
  const canWriteRules = !!caps?.businessRules?.write;
  const canExecuteRules = !!caps?.businessRules?.execute;
  const canWriteWorkflows = !!caps?.workflows?.write;
  const canExecuteWorkflows = !!caps?.workflows?.execute;
  const sections = visibleRuleSections(selectedDocument, docs);
  const title = isGeneral ? GENERAL : selected?.label ?? "Kurallar";

  function choose(document: string) {
    const next = selectRuleDocument(document, docs);
    setSelectedDocument(next.document);
    setSection(next.section);
  }

  return <main className="rules-page" aria-label="Kurallar">
    <aside className="rules-sidebar">
      <header><span>KURAL KATALOĞU</span><h1>Kurallar</h1></header>
      <DocumentList selected={selectedDocument} onSelect={choose}
        items={docs.map((item) => ({ ...item, count: documentCount(item.document, rules, documentRules, item.ruleCount, catalog), hasDraft: documentHasDraft(item.document, rules, documentRules, catalog) }))} />
    </aside>
    <section className="rules-content">
      <header className="rules-heading">
        <div><span className="rules-kicker">{isGeneral ? "BELGEYE BAĞLI OLMAYAN OLAYLAR" : "BELGE KURALLARI"}</span>
          <h2>{title}</h2>
          <p>{isGeneral ? "Özel formlar, proje görevleri ve doğrudan başlatılan akışlar." : "Belge geçişleri ve bu belgeyle ilgili otomatik işlemler tek yerde."}</p></div>
      </header>
      {error && <p role="alert" className="rules-alert">{error}</p>}
      {!overview && !error && <p role="status" className="rules-loading">Kurallar yükleniyor…</p>}
      {overview && <>
        <section className="rules-live" aria-label="Şu an çalışan">
          <Activity size={16} aria-hidden="true"/><div><b>Şu an çalışan</b><p>{liveStatusText(selectedDocument, rules, documentRules, catalog)}</p></div>
        </section>
        {sections.length > 1 && <nav className="rules-tabs" aria-label="Kural türü">
          {sections.map((id) => <button type="button" key={id}
            aria-current={activeSection === id ? "page" : undefined} className={activeSection === id ? "active" : ""}
            onClick={() => setSection(id)}>{id === "approval" ? "Onay" : id === "automatic" ? "Otomatik kurallar" : "Dene"}</button>)}
        </nav>}
        {!approvalAvailable && !isGeneral && <p className="rules-reason rules-no-approval">{NO_APPROVAL_NOTE}</p>}
        {activeSection === "approval" && approvalAvailable && (!canReadDocumentRules
          ? <p className="rules-reason">Belge onay kurallarını görmek için belge kuralları okuma izni gerekir.</p>
          : <DocumentRulesPage key={`${selectedDocument}/${approvalTransition}`} token={token} document={selectedDocument} transition={approvalTransition} canEdit={!editDisabled(!!caps?.documentRules?.write)} canPublish={!!caps?.documentRules?.execute} embedded />)}
        {activeSection === "try" && approvalAvailable && (!canReadDocumentRules
          ? <p className="rules-reason">Dene bölümü için belge kuralları okuma izni gerekir.</p>
          : <DocumentRulesPage key={`${selectedDocument}/${approvalTransition}`} token={token} document={selectedDocument} transition={approvalTransition} canEdit={false} canExecute={!!caps?.documentRules?.execute} embedded tryOnly />)}
        {activeSection === "automatic" && (!canReadRules
          ? <p className="rules-reason">İş kurallarını görmek için iş kuralları okuma izni gerekir.</p>
          : <AutomaticRules key={selectedDocument} token={token} document={selectedDocument} rules={rules} workflows={workflows} catalog={catalog}
              canWrite={canWriteRules} canPublish={canExecuteRules} canWriteWorkflows={canWriteWorkflows && canReadWorkflows} canPublishWorkflows={canExecuteWorkflows}
              reload={reloadData} />)}
      </>}
    </section>
  </main>;
}
