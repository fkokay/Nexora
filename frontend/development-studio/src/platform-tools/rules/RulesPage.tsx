import { useCallback, useEffect, useState } from "react";
import { FileText, Layers3, ShieldCheck, Workflow } from "lucide-react";
import { authenticatedFetch } from "../erp-src/authApi";
import DocumentRulesPage from "../document-rules/DocumentRulesPage";
import BusinessRulesPage from "../erp-src/BusinessRulesPage";
import WorkflowPage from "../erp-src/WorkflowPage";
import "./rules.css";

type DocumentSummary = { document: string; label: string; ruleCount: number };
type Capabilities = Record<string, { read: boolean; write: boolean; execute: boolean }>;
type Overview = { documents: DocumentSummary[]; capabilities: Capabilities };
type RuleSection = "approval" | "automatic" | "try";

export function visibleRuleSections(document: string): RuleSection[] {
  return document === "Genel" ? ["automatic"] : ["approval", "automatic", "try"];
}
export function editDisabled(canWrite: boolean): boolean { return !canWrite; }
export function selectRuleDocument(document: string): { document: string; section: RuleSection } {
  return { document, section: document === "Genel" ? "automatic" : "approval" };
}
export function triggersForDocument(document: string): string[] {
  if (document === "Genel") return ["project.task-completed", "custom-form.submitted"];
  const mapping: Record<string, string[]> = {
    "satis.teklif": ["sales-quote.accepted"],
    "satinalma.siparis": ["purchase-order.created"],
    "satinalma.talep": ["purchase-request.submitted"],
  };
  return mapping[document] ?? [];
}

export default function RulesPage({ token, role }: { token: string; role: string }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [selectedDocument, setSelectedDocument] = useState("satis.siparis");
  const [section, setSection] = useState<RuleSection>("approval");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const response = await authenticatedFetch("/api/rules/overview", token);
    if (!response.ok) throw new Error("Kurallar özeti yüklenemedi.");
    setOverview((await response.json()) as Overview);
  }, [token]);
  useEffect(() => { void load().catch((failure) => setError((failure as Error).message)); }, [load]);
  const docs = overview?.documents ?? [];
  const selected = docs.find((item) => item.document === selectedDocument);
  const isGeneral = selectedDocument === "Genel";
  const hasApprovalRules = selectedDocument === "satis.siparis";
  const documentTriggers = triggersForDocument(selectedDocument);
  const activeSection = visibleRuleSections(selectedDocument).includes(section) ? section : "automatic";
  const canReadRules = !!overview?.capabilities.businessRules?.read;
  const canReadDocumentRules = !!overview?.capabilities.documentRules?.read;
  const canWriteRules = !!overview?.capabilities.businessRules?.write;
  const canExecuteRules = !!overview?.capabilities.businessRules?.execute;
  const canReadWorkflows = !!overview?.capabilities.workflows?.read;
  const canWriteWorkflows = !!overview?.capabilities.workflows?.write;
  const canExecuteWorkflows = !!overview?.capabilities.workflows?.execute;
  const readReason = "İş kurallarını görmek için iş kuralları okuma izni gerekir.";
  const writeReason = "Düzenleme için iş kuralları oluşturma veya güncelleme izni gerekir.";

  return <main className="rules-page" aria-label="Kurallar">
    <aside className="rules-sidebar">
      <header><span>KURAL KATALOĞU</span><h1>Kurallar</h1></header>
      <nav aria-label="Belgeler">
        <div className="rules-nav-label">BELGELER</div>
        {docs.map((item) => <button type="button" key={item.document}
          className={selectedDocument === item.document ? "selected" : ""}
          onClick={() => { const next = selectRuleDocument(item.document); setSelectedDocument(next.document); setSection(next.section); }}>
          <FileText size={16} aria-hidden="true"/><span>{item.label}</span><b>{item.ruleCount}</b>
        </button>)}
        <div className="rules-general">
          <button type="button" className={isGeneral ? "selected" : ""}
            onClick={() => { const next = selectRuleDocument("Genel"); setSelectedDocument(next.document); setSection(next.section); }}>
            <Layers3 size={16} aria-hidden="true"/><span>Genel</span>
          </button>
        </div>
      </nav>
    </aside>
    <section className="rules-content">
      <header className="rules-heading">
        <div><span className="rules-kicker">{isGeneral ? "BELGEYE BAĞLI OLMAYAN OLAYLAR" : "BELGE KURALLARI"}</span>
          <h2>{isGeneral ? "Genel" : selected?.label ?? "Kurallar"}</h2>
          <p>{isGeneral ? "Özel formlar, proje görevleri ve doğrudan başlatılan akışlar." : "Onay adımları ve bu belgeyle ilişkili otomatik kurallar."}</p></div>
        {!isGeneral && selected && <span className="rules-total"><ShieldCheck size={15}/>{selected.ruleCount} kural</span>}
      </header>
      {error && <p role="alert" className="rules-alert">{error}</p>}
      {!overview && !error && <p role="status" className="rules-loading">Kurallar yükleniyor…</p>}
      {overview && <>
        <nav className="rules-tabs" aria-label="Kural türü">
          {visibleRuleSections(selectedDocument).map((id) => <button type="button" key={id}
            aria-current={activeSection === id ? "page" : undefined} className={activeSection === id ? "active" : ""}
            onClick={() => setSection(id)}>{id === "approval" ? "Onay" : id === "automatic" ? "Otomatik kurallar" : "Dene"}</button>)}
        </nav>
        {activeSection === "approval" && !isGeneral && (hasApprovalRules && !canReadDocumentRules
          ? <p className="rules-reason">Belge onay kurallarını görmek için belge kuralları okuma izni gerekir.</p>
          : hasApprovalRules
            ? <DocumentRulesPage token={token} canEdit={!editDisabled(!!overview.capabilities.documentRules?.write)} canPublish={!!overview.capabilities.documentRules?.execute} embedded />
          : <p className="rules-reason">Bu belge için henüz Onay kuralları uç noktası bulunmuyor.</p>)}
        {activeSection === "try" && !isGeneral && (hasApprovalRules && !canReadDocumentRules
          ? <p className="rules-reason">Dene bölümü için belge kuralları okuma izni gerekir.</p>
          : hasApprovalRules
          ? <DocumentRulesPage token={token} canEdit={false} canExecute={!!overview.capabilities.documentRules?.execute} embedded tryOnly />
          : <p className="rules-reason">Bu belge için denenebilir bir Onay kuralı tanımlanmamış.</p>)}
        {activeSection === "automatic" && <div className="rules-automation">
          <section className="rules-panel">
            <header><div><Workflow size={17}/><h3>Otomatik kurallar</h3></div>
            {(!canWriteRules || !canExecuteRules) && <span title={!canWriteRules ? writeReason : "Yayınlama için iş kuralları yürütme izni gerekir."}
              aria-label={!canWriteRules ? writeReason : "Yayınlama için iş kuralları yürütme izni gerekir."}>Salt okunur</span>}</header>
            {!canReadRules ? <p className="rules-reason">{readReason}</p> : documentTriggers.length === 0
              ? <p className="rules-reason">Bu belgeye bağlı otomatik olay kuralı yok.</p>
              : <BusinessRulesPage token={token} role={canWriteRules && canExecuteRules ? role : "TenantUser"} triggerFilter={documentTriggers} />}
          </section>
          <section className="rules-panel workflow-panel">
            <header><div><Workflow size={17}/><h3>Bağlı iş akışları</h3></div>
              {(!canWriteWorkflows || !canExecuteWorkflows) && <span title={!canWriteWorkflows ? "Akış düzenleme için iş akışları güncelleme izni gerekir." : "Yayınlama için iş akışları yürütme izni gerekir."}
                aria-label={!canWriteWorkflows ? "Akış düzenleme için iş akışları güncelleme izni gerekir." : "Yayınlama için iş akışları yürütme izni gerekir."}>Salt okunur</span>}</header>
            {!canReadWorkflows ? <p className="rules-reason">İş akışlarını görmek için iş akışları okuma izni gerekir.</p>
              : <WorkflowPage token={token} role={canWriteWorkflows && canExecuteWorkflows ? role : "TenantUser"} />}
          </section>
        </div>}
      </>}
    </section>
  </main>;
}
