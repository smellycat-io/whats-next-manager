import { useState, type FormEvent } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerMessage, ManagerProposal } from "life-dashboard-shared-types";
import { ConfirmButton } from "../projects/ConfirmButton";
import { useChat } from "./useChat";

interface ChatViewProps {
  space: DriveSpace;
  chat: ManagerChat;
  /** The messages the chat was started with, so the first reply shows without a reload. */
  firstMessages?: ManagerMessage[];
  /** False for a shared space's viewers: they read, and ask nothing. */
  canAsk: boolean;
  shared: boolean;
  currentUserId: string | null;
  nameOf: (userId: string) => string;
  onChange: (chat: ManagerChat) => void;
  /** After a proposal is carried out, to reload the tasks and Projects it added. */
  onMade: () => void;
  onDelete: () => void;
  onBack: () => void;
}

const PROPOSAL_ACTIONS: Record<ManagerProposal["kind"], { title: string; make: string; made: string }> = {
  task: { title: "New task", make: "Add it", made: "Added" },
  note: { title: "New note", make: "Save it", made: "Saved" },
  project: { title: "New Project", make: "Make it", made: "Made" },
};

function proposalLabel({ kind, fields }: ManagerProposal, proposals: ManagerProposal[]): string {
  const title = `${PROPOSAL_ACTIONS[kind].title}: ${fields.name}`;
  if (kind !== "task") return title;
  // A task proposed with a new Project names it, since the Project isn't made yet.
  const newProject = typeof fields.projectId === "string" && fields.projectId.startsWith("proposal:") ? proposals[Number(fields.projectId.slice("proposal:".length))] : undefined;
  const details = [newProject && `in ${newProject.fields.name}`, fields.deadline && `due ${fields.deadline}`, fields.assigneeEmail && `for ${fields.assigneeEmail}`].filter(Boolean);
  return `${title}${details.length ? ` (${details.join(", ")})` : ""}`;
}

/** One conversation with the manager: its messages, what it proposes, and a box to ask more. */
export function ChatView({ space, chat, firstMessages, canAsk, shared, currentUserId, nameOf, onChange, onMade, onDelete, onBack }: ChatViewProps) {
  const { messages, error, answering, ask, confirm } = useChat(space, chat.id, firstMessages, onMade);
  const [text, setText] = useState("");
  const mine = chat.startedBy === currentUserId;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (await ask(text.trim())) setText("");
  }

  return (
    <section className="chat" aria-label={chat.title}>
      <header className="chat-header">
        <button type="button" className="quiet" onClick={onBack}>
          ← Chats
        </button>
        <h2>{chat.title}</h2>
        {shared && mine && (
          <label className="chat-private">
            <input type="checkbox" checked={chat.visibility === "private"} onChange={(event) => onChange({ ...chat, visibility: event.target.checked ? "private" : "public" })} />
            Private
          </label>
        )}
        {mine && (
          <ConfirmButton confirmLabel="Delete the chat" onConfirm={onDelete}>
            Delete
          </ConfirmButton>
        )}
      </header>
      <ol className="chat-messages">
        {messages.map((message) => (
          <li key={message.id} className={`chat-message ${message.role}${message.replyState === "failed" ? " failed" : ""}`}>
            <span className="chat-sender">{message.role === "manager" ? "Manager" : message.sentBy === currentUserId ? "You" : nameOf(message.sentBy ?? "")}</span>
            {message.replyState === "queued" && message.engine === "ollama" ? (
              <p className="chat-thinking">Waiting for the Mac to pick this up…</p>
            ) : message.replyState === "queued" || message.replyState === "working" ? (
              <p className="chat-thinking">Thinking…</p>
            ) : (
              <p>{message.text}</p>
            )}
            {message.proposals.length > 0 && (
              <ul className="chat-proposals">
                {message.proposals.map((proposal, index) => (
                  <li key={index}>
                    <span>{proposalLabel(proposal, message.proposals)}</span>
                    {proposal.kind === "note" && <pre>{proposal.fields.body}</pre>}
                    {proposal.status === "done" ? (
                      <span className="chat-done">{PROPOSAL_ACTIONS[proposal.kind].made}</span>
                    ) : (
                      canAsk && (
                        <button type="button" onClick={() => void confirm(message.id, index)}>
                          {PROPOSAL_ACTIONS[proposal.kind].make}
                        </button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {error && <p className="status error">{error}</p>}
      {canAsk && (
        <form className="chat-composer" onSubmit={(event) => void send(event)}>
          <textarea aria-label="Message" placeholder="Ask a follow-up…" value={text} onChange={(event) => setText(event.target.value)} rows={2} />
          <button type="submit" disabled={!text.trim() || answering}>
            Send
          </button>
        </form>
      )}
    </section>
  );
}
