import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerAction, ManagerChat, ManagerMessage } from "life-dashboard-shared-types";
import { TRACKER_TEMPLATE, type TrackerTab } from "life-dashboard-shared-types";
import { ConfirmButton } from "../projects/ConfirmButton";
import { Composer } from "./Composer";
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
  /** After the manager changes things, or a change is undone: reloads tasks, Projects and the tracker. */
  onChanged: () => void;
  onDelete: () => void;
  onBack: () => void;
}

/** What the manager did, in words: "Added task: Call Sam (due 2027-01-05)". */
function actionLabel({ kind, fields }: ManagerAction): string {
  const details = (parts: unknown[]) => {
    const shown = parts.filter(Boolean);
    return shown.length ? ` (${shown.join(", ")})` : "";
  };
  switch (kind) {
    case "task":
      return `Added task: ${fields.name}${details([
        fields.deadline && `due ${fields.deadline}`,
        fields.assigneeEmail && `for ${fields.assigneeEmail}`,
        typeof fields.estimatedCost === "number" && `costs $${fields.estimatedCost}`,
        fields.costUnknown && "cost unknown",
      ])}`;
    case "note":
      return `Saved note: ${fields.name}`;
    case "folder":
      return `Made folder: ${fields.name}${details([fields.parentName && `in ${fields.parentName}`])}`;
    case "move":
      return `Filed ${fields.name} in ${fields.folderName ?? "the top of Documents"}`;
    case "project":
      return `Made ${fields.personal ? "project" : "Project"}: ${fields.name}`;
    case "area":
      return `Made Area: ${fields.name}`;
    case "workspace":
      return `Made Workspace: ${fields.name}`;
    case "tracker_row":
      return `${fields.change === "added" ? "Added" : "Updated"} ${TRACKER_TEMPLATE[fields.tab as TrackerTab]?.label ?? "tracker"} row: ${fields.name}`;
    case "tracker_import":
      return `Imported ${fields.rows} tracker rows from ${fields.document}`;
  }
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
                      {actionLabel(action)}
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
