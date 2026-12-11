import type { ReactNode } from "react";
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
  return <section className="assistant-template">
    <PageHeadingFrame
      identity={<>
        <PageHeadingIdentity title={title} />
        <p className="assistant-template-intro">{description}</p>
      </>}
      actions={status}
    />
    <div className="assistant-template-body">
      <div className={`assistant-template-conversation${hasConversation ? " is-active" : ""}`} role="log" aria-label="Sohbet" aria-live="polite">{conversation}</div>
      {composer}
      {!hasConversation && prompts}
    </div>
  </section>;
}
