import {
  Check,
  ChevronDown,
  ClipboardList,
  FilePlus2,
  History,
  Plus,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Field, Form, Submission } from "../types";
import { getDefaultFieldValues, groupFieldsBySection, isFieldRequired, isFieldVisible } from "../types";
import { ListFooter } from "../../list-page/ListFooter";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";

type Props = {
  forms: Form[];
  published: Form[];
  submissions: Submission[];
  catalogSelection: Form | null;
  selectedId: string | null;
  admin: boolean;
  canManageDrafts: boolean;
  canUpdate: boolean;
  canPublish: boolean;
  canReadHistory: boolean;
  busy: boolean;
  decisionReason: Record<string, string>;
  onSelect: (form: Form) => void;
  onDecisionReasonChange: (values: Record<string, string>) => void;
  onSubmit: (form: Form, values: Record<string, string>) => Promise<boolean>;
  onEdit: (form: Form) => void;
  onOpenHistory: (form: Form) => void;
  onMutate: (url: string, body?: unknown) => void;
  control: (
    field: Field,
    value: string,
    onChange: (value: string) => void,
    required?: boolean,
  ) => ReactNode;
};

export function CustomFormsCatalog({
  forms,
  published,
  submissions,
  catalogSelection,
  selectedId,
  admin,
  canManageDrafts,
  canUpdate,
  canPublish,
  canReadHistory,
  busy,
  decisionReason,
  onSelect,
  onDecisionReasonChange,
  onSubmit,
  onEdit,
  onOpenHistory,
  onMutate,
  control,
}: Props) {
  const [valuesByForm, setValuesByForm] = useState<Record<string, Record<string, string>>>({});
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [activeInspectorTab, setActiveInspectorTab] = useState("summary");
  const drafts = forms.filter((form) => form.status === "Draft");
  const valuesKey = (form: Form) => `${form.id}:${form.version}`;
  const valuesFor = (form: Form) => valuesByForm[valuesKey(form)] ?? getDefaultFieldValues(form.fields);
  const updateValue = (form: Form, code: string, value: string) => {
    const key = valuesKey(form);
    setValuesByForm((current) => ({
      ...current,
      [key]: { ...(current[key] ?? getDefaultFieldValues(form.fields)), [code]: value },
    }));
  };
  const submitForm = async (form: Form) => {
    const submittedValues = valuesFor(form);
    if (await onSubmit(form, submittedValues)) {
      const key = valuesKey(form);
      setValuesByForm((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  };
  return (
    <>
      <section className="forms-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">KULLANIMA HAZIR</p>
            <h2>Yayımlanmış formlar</h2>
          </div>
        </div>
        {published.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <ClipboardList />
            </div>
            <b>Henüz yayımlanmış form yok</b>
            <p>
              {admin
                ? "Yeni form oluşturup yayımladığınızda burada görünür."
                : "Yöneticiniz yayımlanmış bir form eklediğinde burada göreceksiniz."}
            </p>
          </div>
        ) : (
          <div className="published-grid">
            {published.map((form) => {
              const formValues = valuesFor(form);
              return (
              <article
                className={`published-card ${selectedId === form.id ? "is-selected" : ""}`}
                key={form.id}
              >
                <div className="form-card-top">
                  <div className="form-card-icon">
                    <FilePlus2 size={18} />
                  </div>
                  <span className="status-chip published">
                    <i />
                    Yayımlandı · v{form.version}
                  </span>
                </div>
                <h3>{form.name}</h3>
                <p>{form.description || "Açıklama eklenmemiş."}</p>
                <div className="form-card-foot">
                  <span>{form.fields.length} alan</span>
                  <button
                    type="button"
                    className="secondary"
                    aria-pressed={catalogSelection?.id === form.id}
                    onClick={() => { onSelect(form); setInspectorOpen(true); setActiveInspectorTab("summary"); }}
                  >
                    Ayrıntı
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      onSelect(form);
                      setInspectorOpen(true);
                      setActiveInspectorTab("summary");
                      const key = valuesKey(form);
                      setValuesByForm((current) => current[key] ? current : ({
                          ...current,
                          [key]: getDefaultFieldValues(form.fields),
                      }));
                      document
                        .getElementById(`fill-${form.id}`)
                        ?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                    }}
                  >
                    Formu doldur <ChevronDown size={15} />
                  </button>
                </div>
                <div id={`fill-${form.id}`} className="form-fill">
                  {groupFieldsBySection(form.fields.filter((field) => isFieldVisible(field, formValues, form.fields))).map((group, groupIndex) => (
                    <section className="form-field-section" key={`${group.title ?? "general"}-${groupIndex}`}>
                      {group.title && <h4>{group.title}</h4>}
                      <div className="submission-fields">
                        {group.fields.map((field) => (
                          <label key={field.code}>
                            {field.label}
                            {isFieldRequired(field, formValues, form.fields) && <i>*</i>}
                            {field.helpText && <small className="field-help-text">{field.helpText}</small>}
                            {control(field, formValues[field.code] ?? "", (value) =>
                              updateValue(form, field.code, value),
                              isFieldRequired(field, formValues, form.fields),
                            )}
                          </label>
                        ))}
                      </div>
                    </section>
                  ))}
                  <button
                    className="primary full"
                    disabled={busy}
                    onClick={() => void submitForm(form)}
                  >
                    <Send size={15} /> Yanıtı gönder
                  </button>
                </div>
              </article>
              );
            })}
          </div>
        )}
        <ListFooter><span>{published.length} form</span></ListFooter>
      </section>
      {catalogSelection && inspectorOpen && (() => {
        const formSubmissions = submissions.filter((item) => item.formId === catalogSelection.id);
        const requiredCount = catalogSelection.fields.filter((field) => field.isRequired || field.requiredWhenFieldCode).length;
        return <RecordDetailPanel
          className="forms-record-inspector"
          ariaLabel="Seçili form ayrıntısı"
          code={catalogSelection.code}
          kind="Yayımlanmış form"
          title={catalogSelection.name}
          tags={<><span className="nx-detail-tag is-ok">Yayımlandı</span><span className="nx-detail-tag is-info">Sürüm {catalogSelection.version}</span></>}
          metrics={[
            { label: "Alan sayısı", value: catalogSelection.fields.length, unit: "adet" },
            { label: "Form yanıtı", value: formSubmissions.length, unit: "kayıt" },
          ]}
          tabs={[{ id: "summary", label: "Özet" }, { id: "fields", label: "Alanlar" }]}
          activeTab={activeInspectorTab}
          onTabChange={setActiveInspectorTab}
          facts={activeInspectorTab === "summary" ? [
            { label: "Son değişiklik", value: new Date(catalogSelection.updatedAt).toLocaleDateString("tr-TR") },
            { label: "Gerekli alan", value: requiredCount },
            { label: "Durum", value: catalogSelection.status === "Published" ? "Etkin" : catalogSelection.status },
          ] : []}
          relatedLabel="İlgili kayıtlar"
          related={[
            { label: "Form yanıtları", code: String(formSubmissions.length), onClick: () => document.getElementById("custom-form-submissions")?.scrollIntoView({ behavior: "smooth", block: "start" }) },
            { label: "Sürüm geçmişi", code: `v${catalogSelection.version}`, onClick: canReadHistory ? () => onOpenHistory(catalogSelection) : undefined },
          ]}
          note={catalogSelection.description || undefined}
          onClose={() => setInspectorOpen(false)}
        >
          {activeInspectorTab === "fields" && <div className="forms-inspector-fields">
            {catalogSelection.fields.map((field, index) => (
              <span key={field.code}>
                <i>{String(index + 1).padStart(2, "0")}</i>
                {field.label}
                <small>
                  {field.dataType}
                  {field.isRequired ? " · Zorunlu" : field.requiredWhenFieldCode ? " · Koşula bağlı zorunlu" : ""}
                  {field.sectionTitle ? ` · ${field.sectionTitle}` : ""}
                </small>
              </span>
            ))}
          </div>}
        </RecordDetailPanel>;
      })()}
      {canManageDrafts && (
        <section className="forms-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">YÖNETİM</p>
              <h2>Taslaklar ve sürümler</h2>
            </div>
          </div>
          {!admin && (
            <p className="forms-authoring-note" role="note">
              Taslak, yayın ve geçmiş işlemleri size tanımlanan low-code izinlerine göre kullanılabilir.
            </p>
          )}
          <div className="draft-list">
            {drafts.map((form) => (
              <article className="draft-row" key={form.id}>
                <div className="form-card-icon">
                  <FilePlus2 size={17} />
                </div>
                <div className="draft-info">
                  <b>{form.name}</b>
                  <small>
                    {form.code} · Taslak v{form.version} · {form.fields.length}{" "}
                    alan
                  </small>
                </div>
                <div className="draft-actions">
                  {canUpdate && <button className="secondary" onClick={() => onEdit(form)}>
                    Düzenle
                  </button>}
                  {canReadHistory && (
                    <button
                      className="secondary"
                      onClick={() => onOpenHistory(form)}
                    >
                      <History size={15} /> Geçmiş
                    </button>
                  )}
                  {canPublish && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        onMutate(`/api/custom-forms/${form.id}/publish`)
                      }
                    >
                      <Check size={15} /> Yayımla
                    </button>
                  )}
                </div>
              </article>
            ))}
            {published.map((form) => {
              const existingDraft = drafts.find((draft) => draft.code === form.code);
              return (
                <article className="draft-row published-management" key={form.id}>
                  <div className="form-card-icon">
                    <ShieldCheck size={17} />
                  </div>
                  <div className="draft-info">
                    <b>{form.name}</b>
                    <small>
                      {form.code} · Yayımlanmış v{form.version}
                    </small>
                  </div>
                  <div className="draft-actions">
                    {canReadHistory && (
                      <button
                        className="secondary"
                        onClick={() => onOpenHistory(form)}
                      >
                        <History size={15} /> Geçmiş
                      </button>
                    )}
                    {canUpdate && (existingDraft ? (
                      <span className="status-chip">Taslak v{existingDraft.version} mevcut</span>
                    ) : (
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => onMutate(`/api/custom-forms/${form.id}/draft`)}
                      >
                        <Plus size={15} /> Yeni sürüm
                      </button>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
          <ListFooter><span>{drafts.length} taslak</span></ListFooter>
        </section>
      )}
      <section className="forms-section submissions-section" id="custom-form-submissions">
        <div className="section-heading">
          <div>
            <p className="eyebrow">YANITLAR</p>
            <h2>{admin ? "Form yanıtları" : "Gönderdiğim yanıtlar"}</h2>
          </div>
        </div>
        {submissions.length === 0 ? (
          <p className="empty-state compact">Henüz yanıt yok.</p>
        ) : (
          <div className="submission-list">
            {submissions.map((item) => (
              <article className="submission-card" key={item.id}>
                <div className="submission-summary">
                  <div className="form-card-icon">
                    <ClipboardList size={17} />
                  </div>
                  <div>
                    <b>{item.formName}</b>
                    <small>
                      v{item.formVersion} ·{" "}
                      {new Date(item.submittedAt).toLocaleString("tr-TR")}{" "}
                      {admin && `· ${item.submittedByUserId.slice(0, 8)}`}
                    </small>
                  </div>
                  <span className={`status-chip ${item.status.toLowerCase()}`}>
                    <i />
                    {item.status === "Submitted"
                      ? "Onay bekliyor"
                      : item.status === "Approved"
                        ? "Onaylandı"
                        : "Reddedildi"}
                  </span>
                </div>
                <div className="submission-values">
                  {item.fields.map((field) => (
                    <div key={field.code}>
                      <small>{field.label}</small>
                      <b>{item.values[field.code] || "—"}</b>
                    </div>
                  ))}
                </div>
                {item.decisionReason && (
                  <p className="decision-note">
                    Karar notu: {item.decisionReason}
                  </p>
                )}
                {admin && item.status === "Submitted" && (
                  <div className="decision-actions">
                    <input
                      value={decisionReason[item.id] ?? ""}
                      onChange={(event) =>
                        onDecisionReasonChange({
                          ...decisionReason,
                          [item.id]: event.target.value,
                        })
                      }
                      placeholder="Karar notu gerekli"
                      maxLength={500}
                    />
                    <button
                      className="secondary"
                      disabled={busy || !decisionReason[item.id]?.trim()}
                      onClick={() =>
                        onMutate(
                          `/api/custom-forms/submissions/${item.id}/decision`,
                          {
                            decision: "Rejected",
                            reason: decisionReason[item.id],
                          },
                        )
                      }
                    >
                      Reddet
                    </button>
                    <button
                      className="primary"
                      disabled={busy || !decisionReason[item.id]?.trim()}
                      onClick={() =>
                        onMutate(
                          `/api/custom-forms/submissions/${item.id}/decision`,
                          {
                            decision: "Approved",
                            reason: decisionReason[item.id],
                          },
                        )
                      }
                    >
                      <Check size={15} /> Onayla
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        <ListFooter><span>{submissions.length} kayıt</span></ListFooter>
      </section>
    </>
  );
}
