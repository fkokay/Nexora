import { useState } from "react";
import { X } from "lucide-react";
import { PAGE_CODE_MAX, pageCodeFromName, sanitizePageCode, uniquePageCode } from "./leftPanelModel";
import { PAGE_TEMPLATE_CHOICES, type PageTemplateChoice } from "./pageTemplates";
import "./left-panel.css";

export type TemplateChoice = { id: string; label: string; description: string };
/** Pencerenin kalıp seçimi: yeni sayfa yalnız dört kalıptan biriyle açılır (5b-2); kalıpsız tasarımcı seçimi yoktur. */
export type NewPageChoice = PageTemplateChoice["id"];
export type NewPageResult = { name: string; code: string; templateId: string; pageTemplate?: NewPageChoice };

type Props = {
  /** "create": Yeni özel sayfa (ad, kod, kalıp); "template": var olan boş kalıpsız sayfaya yalnız bileşen ön ayarı ("Şablonla başla"). */
  mode: "create" | "template";
  templates: TemplateChoice[];
  /** Başka sayfalarda kullanılan kodlar (benzersizlik denetimi). */
  takenCodes: string[];
  /** Kayıt kartı seçilince kod kutusuna önerilen kod (katalogdaki sayfası olmayan ilk hedef). */
  suggestedRecordCode?: string | null;
  onCancel: () => void;
  onConfirm: (result: NewPageResult) => void;
};

const PAGE_NAME_MAX = 80;
const CODE_PATTERN = /^[a-z0-9-]+$/;

/** "Yeni özel sayfa" penceresi: Sayfa adı, Sayfa kodu (addan önerilir, düzenlenebilir) ve şablon kartları. */
export default function NewPageDialog({ mode, templates, takenCodes, suggestedRecordCode, onCancel, onConfirm }: Props) {
  const create = mode === "create";
  const taken = (value: string) => takenCodes.includes(value);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeEdited, setCodeEdited] = useState(false);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "blank");
  // Yeni sayfada ilk adım kalıp seçimidir; "template" kipinde (var olan kalıpsız sayfa) yalnız bileşen ön ayarı seçilir.
  const [pageTemplate, setPageTemplate] = useState<NewPageChoice | null>(null);
  const choosing = create && pageTemplate === null;
  const [prefilled, setPrefilled] = useState(false);
  const choose = (id: NewPageChoice) => {
    setPageTemplate(id);
    // Öneri yalnız kod kutusu boşken yazılır; başka kalıba dönülürse (kullanıcı değiştirmediyse) geri alınır.
    if (id === "record" && suggestedRecordCode && !codeEdited && !code) { setCode(suggestedRecordCode); setPrefilled(true); }
    else if (id !== "record" && prefilled) { if (code === suggestedRecordCode) setCode(""); setPrefilled(false); }
  };
  const changeName = (value: string) => {
    setName(value);
    if (!codeEdited && !prefilled) setCode(uniquePageCode(pageCodeFromName(value), taken));
  };
  const nameProblem = create && (name.trim().length === 0 || name.trim().length > PAGE_NAME_MAX)
    ? "Sayfa adı 1–80 karakter olmalı." : null;
  const codeProblem = !create || !code ? (create ? "Sayfa kodu gerekli." : null)
    : !CODE_PATTERN.test(code) ? "Kod yalnız küçük harf, rakam ve tire içerebilir."
    : taken(code) ? "Bu kod başka bir sayfada kullanılıyor; farklı bir kod yazın." : null;
  const ready = !create || (pageTemplate !== null && !nameProblem && !codeProblem);
  const title = create ? "Yeni özel sayfa" : "Şablonla başla";
  const confirm = () => { if (ready) onConfirm({ name: name.trim(), code, templateId, ...(create && pageTemplate ? { pageTemplate } : {}) }); };

  return <div className="pd-lp-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <section className="pd-lp-modal pd-np-modal" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onCancel(); } }}>
      <header className="pd-lp-modal-head"><b>{title}</b><button type="button" className="pd-icon-button" aria-label="Kapat" onClick={onCancel}><X size={15}/></button></header>
      {choosing ? <div className="pd-lp-modal-body">
        <div className="pd-field">Sayfa kalıbı
          <div className="pd-np-templates" role="radiogroup" aria-label="Sayfa kalıbı">
            {PAGE_TEMPLATE_CHOICES.map((choice) => <button type="button" role="radio" aria-checked={false} key={choice.id} className="pd-np-template" onClick={() => choose(choice.id)}>
              <span className="pd-np-preview" aria-hidden="true"/><b>{choice.label}</b><small>{choice.description}</small>
            </button>)}
          </div>
        </div>
        <footer className="pd-lp-modal-foot"><button type="button" className="pd-button" onClick={onCancel}>Vazgeç</button></footer>
      </div> : <form className="pd-lp-modal-body" onSubmit={(event) => { event.preventDefault(); confirm(); }}>
        {create && <div className="pd-np-grid2">
          <label className="pd-field">Sayfa adı<input autoFocus maxLength={PAGE_NAME_MAX} value={name} onChange={(event) => changeName(event.target.value)} placeholder="Masraf merkezleri"/>
            {nameProblem ? <small className="pd-np-problem" role="alert">{nameProblem}</small> : <small>1–80 karakter.</small>}</label>
          <label className="pd-field">Sayfa kodu<input maxLength={PAGE_CODE_MAX} value={code} spellCheck={false} placeholder="masraf-merkezleri"
            onChange={(event) => { setCodeEdited(true); setPrefilled(false); setCode(sanitizePageCode(event.target.value)); }}/>
            {codeProblem ? <small className="pd-np-problem" role="alert">{codeProblem}</small> : <small>Adres olarak kullanılır; kaydedildikten sonra değiştirilemez.</small>}</label>
        </div>}
        {!create && <div className="pd-field">Şablon
          <div className="pd-np-templates" role="radiogroup" aria-label="Şablon">
            {templates.map((template) => <button type="button" role="radio" aria-checked={templateId === template.id} key={template.id} className={`pd-np-template${templateId === template.id ? " is-on" : ""}`}
              onClick={() => setTemplateId(template.id)} onDoubleClick={() => { setTemplateId(template.id); if (ready) onConfirm({ name: name.trim(), code, templateId: template.id }); }}>
              <span className="pd-np-preview" aria-hidden="true"/><b>{template.label}</b><small>{template.description}</small>
            </button>)}
          </div>
        </div>}
        <footer className="pd-lp-modal-foot">
          {create && <button type="button" className="pd-button" onClick={() => setPageTemplate(null)}>Geri</button>}
          <button type="button" className="pd-button" onClick={onCancel}>Vazgeç</button>
          <button type="submit" className="pd-button primary" disabled={!ready}>{create ? "Oluştur ve tasarla" : "Şablonu uygula"}</button>
        </footer>
      </form>}
    </section>
  </div>;
}
