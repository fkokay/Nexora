import { useId, type ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { PageHeadingFrame, PageHeadingIdentity } from "../page-header/PageHeadingFrame";
import "./assistant-template.css";

type Props = {
  title: string;
  description: string;
  status?: ReactNode;
  composer: ReactNode;
  conversation?: ReactNode;
  hasConversation: boolean;
  prompts?: ReactNode;
};

/** Shared assistant layout; the consumer owns all messages, examples, permissions, and model calls. */
export function AssistantTemplate({ title, description, status, composer, conversation, hasConversation, prompts }: Props) {
  const titleId = useId();
  const showPrompts = !hasConversation && !!prompts;
  return <section className="assistant-template" aria-labelledby={titleId}>
    <PageHeadingFrame
      className="assistant-template-heading"
      identity={<div className="assistant-template-heading-content">
        <span className="assistant-template-mark"><Sparkles size={21} aria-hidden="true" /></span>
        <div className="assistant-template-heading-copy">
          <PageHeadingIdentity title={title} id={titleId} />
          <p className="assistant-template-intro">{description}</p>
        </div>
      </div>}
      actions={status}
    />
    <div className={`assistant-template-body${showPrompts ? " has-prompts" : ""}`}>
      {composer}
      {showPrompts && prompts}
    </div>
    <div className={`assistant-template-thread${hasConversation ? " is-active" : ""}`}>
      {hasConversation && <h2>Yanıt</h2>}
      <div className="assistant-template-conversation" role="log" aria-label="Sohbet" aria-live="polite">{conversation}</div>
    </div>
  </section>;
}
