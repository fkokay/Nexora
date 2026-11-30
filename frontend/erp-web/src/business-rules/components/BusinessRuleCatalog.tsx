import { Check, RotateCcw, Zap } from "lucide-react";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import type { Rule, TriggerField, Workflow } from "../types";

type Props = {
  admin: boolean;
  canDesign: boolean;
  canManageDrafts: boolean;
  canUpdate: boolean;
  canPublish: boolean;
  busy: boolean;
  published: Rule[];
  drafts: Rule[];
  selectedRule: Rule | null;
  fields: TriggerField[];
  publishedWorkflows: Workflow[];
  triggerLabel: (trigger: string) => string;
  onSelect: (id: string) => void;
  onEdit: (rule: Rule) => void;
  onPost: (url: string) => void;
};

export function BusinessRuleCatalog({
  admin,
  canDesign,
  canManageDrafts,
  canUpdate,
  canPublish,
  busy,
  published,
  drafts,
  selectedRule,
  fields,
  publishedWorkflows,
  triggerLabel,
  onSelect,
  onEdit,
  onPost,
}: Props) {
  return (
    <>
      <div className="rule-columns">
        <section className="rule-panel">
          <div className="rule-panel-heading">
            <div>
              <p className="eyebrow">AKTİF KURAL</p>
              <h2>Yayımlanmış olay kuralları</h2>
            </div>
            <span>{published.length}</span>
          </div>
          {published.length === 0 ? (
            <p className="rules-empty">
              Yayımlanmış kural yok. Olay ve onay akışı seçerek bir kural
              oluşturun.
            </p>
          ) : (
            published.map((rule) => {
              const existingDraft = drafts.find((draft) => draft.code === rule.code);
              return (
                <article
                  className={`rule-card active-rule ${selectedRule?.id === rule.id ? "is-selected" : ""}`}
                  key={rule.id}
                >
                  <div className="rule-card-top">
                    <div className="rules-badge">
                      <Zap size={16} />
                    </div>
                    <span className="active-pill">
                      <i />
                      Yayımlandı · v{rule.version}
                    </span>
                  </div>
                  <h3>{rule.name}</h3>
                  <p>
                    {triggerLabel(rule.trigger)} ·{" "}
                    {rule.description || "Açıklama eklenmemiş."}
                  </p>
                  <button
                    className="rule-select"
                    type="button"
                    aria-pressed={selectedRule?.id === rule.id}
                    onClick={() => onSelect(rule.id)}
                  >
                    Ayrıntıyı aç
                  </button>
                  <div className="rule-readable">
                    <b>EĞER</b>
                    {rule.conditions.map((condition, index) => (
                      <span key={index}>
                        {index ? "VE " : ""}
                        {fields.find((field) => field.code === condition.field)
                          ?.label ?? condition.field}{" "}
                        {condition.operator} “{condition.value}”
                      </span>
                    ))}
                    <b>İSE</b>
                    <span>
                      {publishedWorkflows.find(
                        (flow) => flow.code === rule.workflowCode,
                      )?.name ?? rule.workflowCode}{" "}
                      akışını başlat
                    </span>
                  </div>
                  {canUpdate && (
                    <div className="rule-card-actions">
                      {existingDraft ? (
                        <span className="active-pill">
                          Taslak v{existingDraft.version} mevcut
                        </span>
                      ) : (
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => onPost(`/api/business-rules/${rule.id}/draft`)}
                        >
                          <RotateCcw size={14} /> Yeni sürüm düzenle
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
        {canManageDrafts && (
          <section className="rule-panel">
            <div className="rule-panel-heading">
              <div>
                <p className="eyebrow">KURAL TASLAKLARI</p>
                <h2>Yayımlamaya hazır</h2>
              </div>
              <span>{drafts.length}</span>
            </div>
            {!admin && (
              <p className="rules-authoring-note" role="note">
                Taslak ve yayın işlemleri size tanımlanan low-code izinlerine göre kullanılabilir.
              </p>
            )}
            {drafts.length === 0 ? (
              <p className="rules-empty">Henüz taslak kural yok.</p>
            ) : (
              <div className="rule-draft-list">
                {drafts.map((rule) => (
                  <article className="rule-draft" key={rule.id}>
                    <div>
                      <b>{rule.name}</b>
                      <small>
                        {triggerLabel(rule.trigger)} · {rule.code} · v
                        {rule.version} · {rule.conditions.length} koşul
                      </small>
                    </div>
                    {canUpdate && <button className="secondary" onClick={() => onEdit(rule)}>
                      Düzenle
                    </button>}
                    {canPublish && (
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() =>
                          onPost(`/api/business-rules/${rule.id}/publish`)
                        }
                      >
                        <Check size={14} /> Yayımla
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
      {canDesign && selectedRule && (
        <RecordDetailPanel ariaLabel="Seçili kural ayrıntısı" className="rule-inspector" code={selectedRule.code}
          kind="İş kuralı" title={selectedRule.name} tags={<><span>{selectedRule.status === "Published" ? "Yayımlandı" : "Taslak"}</span><span>Sürüm {selectedRule.version}</span></>}
          metrics={[{ label: "Koşul", value: selectedRule.conditions.length, unit: "adet" }, { label: "Bağlı iş akışı", value: 1, unit: "akış" }]}
          facts={[
            { label: "Açıklama", value: selectedRule.description },
            { label: "Tetikleyici", value: triggerLabel(selectedRule.trigger) },
            { label: "İş akışı", value: publishedWorkflows.find((flow) => flow.code === selectedRule.workflowCode)?.name ?? selectedRule.workflowCode },
          ]}
          onClose={() => onSelect("")} />
      )}
    </>
  );
}
