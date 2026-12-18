import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerMessage } from "life-dashboard-shared-types";
import { managerActionLabel } from "life-dashboard-task-rules";
import { ConfirmButton } from "../projects/ConfirmButton";
import { Composer } from "./Composer";
import { useChat } from "./useChat";
import { Heading } from "../layout/Heading";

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
  /** After the manager changes things, or a change is undone: reloads tasks, Projects and the tracker. */
  onChanged: () => void;
  onDelete: () => void;
  onBack: () => void;
}

/** One conversation with the manager: its messages, what it proposes, and a box to ask more. */
export function ChatView({ space, chat, firstMessages, canAsk, shared, currentUserId, nameOf, onChange, onChanged, onDelete, onBack }: ChatViewProps) {
  const { messages, error, answering, ask, undo, decide } = useChat(space, chat.id, firstMessages, onChanged);
  const mine = chat.startedBy === currentUserId;

  return (
    <section className="chat" aria-label={chat.title}>
      <header className="chat-header">
        <button type="button" className="quiet" onClick={onBack}>
          ← Chats
        </button>
        <Heading level={2}>{chat.title}</Heading>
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
              <p className="chat-thinking" role="status">
                <span className="thinking-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                {message.actions.length ? `Working… ${message.actions.length} change${message.actions.length === 1 ? "" : "s"} so far` : "Thinking…"}
              </p>
            ) : (
              message.text && <p>{message.text}</p>
            )}
            {message.jobsUsed !== null && (
              <p className="chat-meta">
                This used {message.jobsUsed} AI job{message.jobsUsed === 1 ? "" : "s"}
              </p>
            )}
            {message.attachments.length > 0 && (
              <ul className="chat-attachments">
                {message.attachments.map((attachment) => (
                  <li key={attachment.id}>{attachment.name}</li>
                ))}
              </ul>
            )}
            {message.actions.length > 0 && (
              <ul className="chat-proposals">
                {message.actions.map((action, index) => (
                  <li key={index} className={action.status === "undone" || action.status === "declined" ? "undone" : undefined}>
                    <span>
                      {managerActionLabel(action)}
                      {action.whereName && <span className="chat-where"> in {action.whereName}</span>}
                    </span>
                    {action.status === "undone" ? (
                      <span className="chat-done">Undone</span>
                    ) : action.status === "declined" ? (
                      <span className="chat-done">Skipped</span>
                    ) : action.approvable && (message.replyState === "queued" || message.replyState === "working") ? (
                      <span className="chat-done">Waiting for the manager to finish</span>
                    ) : action.approvable ? (
                      canAsk && (
                        <span className="chat-approve">
                          <button type="button" onClick={() => void decide(message.id, index, "approve")}>
                            Do it
                          </button>
                          {action.alwaysAllowArea && (
                            <button type="button" className="quiet" onClick={() => void decide(message.id, index, "always")}>
                              Always allow in {action.alwaysAllowArea.name}
                            </button>
                          )}
                          <button type="button" className="quiet" onClick={() => void decide(message.id, index, "decline")}>
                            Skip
                          </button>
                        </span>
                      )
                    ) : action.status === "proposed" ? (
                      <span className="chat-done">Not added (suggested before the manager made changes itself)</span>
                    ) : (
                      canAsk &&
                      action.undoable && (
                        <button type="button" className="quiet" onClick={() => void undo(message.id, index)}>
                          Undo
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
      {canAsk && <Composer space={space} label="Message" placeholder="Ask a follow-up, or drop in more notes and files…" submitLabel="Send" onSend={ask} disabled={answering} />}
    </section>
  );
}
