import React, { useId, useRef, useState } from "react";
import { ArrowRight, LockKeyhole, Send } from "lucide-react";
import { api } from "./erpApi";
import type * as AppTypes from "./erp-types";
import { AssistantTemplate } from "./page-templates/AssistantTemplate";
type ERPAssistantTurn = AppTypes.ERPAssistantTurn;

const EXAMPLES = [
  "Depoları listele",
  "STK-001 kodlu ürünün stok durumunu göster",
  "CR-001 kodlu cari hesabı bul",
  "CR-001 kodlu cari hesabın bakiyesi nedir?",
];

export function ERPAssistantPage({ token }: { token: string }) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<ERPAssistantTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const questionId = useId();
  const promptHeadingId = useId();
  const guidanceId = useId();
  const lengthId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  async function sendQuestion(event: React.FormEvent) {
    event.preventDefault();
    const content = question.trim();
    if (!content || busy) return;
    const history = turns
      .slice(-10)
      .map((turn) => ({ role: turn.role, content: turn.content }));
    setBusy(true);
    setError("");
    setQuestion("");
    setTurns((previous) => [...previous, { role: "user", content }]);
    try {
      const result = await api<{ answer: string; readOnly: boolean }>(
        "/api/ai-settings/erp-assistant",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            question: content,
            aiSharingConfirmed: true,
            history,
          }),
        },
      );
      setTurns((previous) => [
        ...previous,
        { role: "assistant", content: result.answer },
      ]);
    } catch (e) {
      setError(
        (e as Error).message,
      );
      setQuestion(content);
    } finally {
      setBusy(false);
    }
  }
  return <AssistantTemplate
    title="AI ERP Asistanı"
    description="Stok, depo ve cari hesaplar hakkında soru sorun."
    status={<span className="assistant-template-status"><LockKeyhole size={15} aria-hidden="true" /> Salt okunur</span>}
    hasConversation={turns.length > 0 || busy}
    conversation={<>
      {turns.map((turn, index) => <article key={index} className={`assistant-template-message ${turn.role}`}>
        <small>{turn.role === "assistant" ? "Nexora AI" : "Siz"}</small>
        <p>{turn.content}</p>
      </article>)}
      {busy && <article className="assistant-template-message assistant" role="status">
        <small>Nexora AI</small>
        <p>Yetkili ERP kayıtları inceleniyor…</p>
      </article>}
    </>}
    composer={<form className="assistant-template-composer" onSubmit={sendQuestion}>
      {error && <div className="alert" role="alert">{error}</div>}
      <label className="assistant-template-label" htmlFor={questionId}>Sorunuz</label>
      <div className="assistant-template-editor">
        <textarea id={questionId} ref={inputRef} value={question} onChange={(event) => setQuestion(event.target.value)}
          placeholder="ERP verileriniz hakkında bir soru yazın…" maxLength={2000} rows={4} disabled={busy}
          aria-describedby={`${guidanceId} ${lengthId}`} />
      </div>
      <div className="assistant-template-editor-actions">
        <p id={guidanceId} className="assistant-template-footnote">Yalnızca erişebildiğiniz kayıtlar okunur; değişiklik yapılmaz.</p>
        <div className="assistant-template-editor-controls">
          <span id={lengthId} className="assistant-template-counter">{question.length}/2000</span>
          <button className="assistant-template-submit" type="submit" disabled={busy || !question.trim()}>
            <Send size={15} aria-hidden="true" /> {busy ? "Gönderiliyor…" : "Gönder"}
          </button>
        </div>
      </div>
    </form>}
    prompts={<section className="assistant-template-examples" aria-labelledby={promptHeadingId}>
      <h2 id={promptHeadingId}>Örnek sorular</h2>
      <div className="assistant-template-prompts">
        {EXAMPLES.map((item) => <button type="button" key={item} onClick={() => { setQuestion(item); inputRef.current?.focus(); }}>
          <span>{item}</span><ArrowRight size={16} aria-hidden="true" />
        </button>)}
      </div>
    </section>}
  />;
}
