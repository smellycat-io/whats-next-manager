import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ConversationRef } from "life-dashboard-api-client";
import { type ChatMessage, NOTIFY_LEVELS, type NotifyLevel } from "life-dashboard-shared-types";
import { AI_ON_NOTICE, NOTIFY_LABELS, canUndoReport, groupMessages, senderName } from "life-dashboard-task-rules";
import { ConfirmButton } from "../projects/ConfirmButton";
import { ManagerActions } from "../manager/ManagerActions";
import { useConversation } from "./useConversation";
import { Heading } from "../layout/Heading";

interface ConversationViewProps {
  conversation: ConversationRef;
  title: string;
  /** Shown under the title: who's in it, or who reads it. */
  about: string;
  currentUserId: string | null;
  nameOf: (userId: string) => string;
  /** False for a viewer in #general: they read but don't post. */
  canPost: boolean;
  /** Owners delete anyone's message in #general. */
  moderates: boolean;
  /** Extra controls in the header, like adding someone or leaving. */
  actions?: ReactNode;
  /** The AI switch: whether it's on, and how to flip it when the person may (CHAT.md). */
  ai: boolean;
  onSwitchAi?: (on: boolean) => void;
  /** What notifies the person here, and changing it. */
  notify: NotifyLevel;
  onNotify: (level: NotifyLevel) => void;
}

const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** A conversation in team chat: its messages by sender and day, and a box to write in (CHAT.md, In the apps). */
export function ConversationView({ conversation, title, about, currentUserId, nameOf, canPost, moderates, actions, ai, onSwitchAi, notify, onNotify }: ConversationViewProps) {
  const { messages, hasOlder, error, loadOlder, send, edit, remove, undoReport, decideReport } = useConversation(conversation);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const lastId = messages?.at(-1)?.id;

  // Follows new messages down.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lastId]);

  async function submit() {
    if (!text.trim() || sending) return;
    setSending(true);
    if (await send(text)) setText("");
    setSending(false);
  }

  // Enter sends; Shift+Enter starts a new line.
  const sendOnEnter = (action: () => void) => (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      action();
    }
  };

  async function saveEdit() {
    if (editing && editing.text.trim() && (await edit(editing.id, editing.text))) setEditing(null);
  }

  const messageBody = (message: ChatMessage) => {
    if (message.deleted) return <p className="team-message-text deleted">Message deleted</p>;
    if (editing?.id === message.id) {
      return (
        <div className="team-message-edit">
          <textarea aria-label="Edit message" value={editing.text} rows={2} onChange={(event) => setEditing({ id: message.id, text: event.target.value })} onKeyDown={sendOnEnter(() => void saveEdit())} />
          <span>
            <button type="button" onClick={() => void saveEdit()}>
              Save
            </button>
            <button type="button" className="quiet" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </span>
        </div>
      );
    }
    const mine = message.sentBy === currentUserId;
    return (
      <div className="team-message">
        <p className={`team-message-text${currentUserId && message.mentions.includes(currentUserId) ? " mentions-me" : ""}`}>
          {message.text}
          {message.editedAt && <span className="chat-meta"> (edited)</span>}
        </p>
        {message.report && (
          <div className="team-report">
            <ManagerActions
              actions={message.report.actions}
              decides={canPost && message.report.askedBy === currentUserId}
              askerName={nameOf(message.report.askedBy ?? "")}
              onDecide={(choice, doIt) => void decideReport(message.id, choice, doIt)}
            />
            {message.report.undone ? (
              <span className="chat-meta">Undone</span>
            ) : (
              canPost &&
              canUndoReport(message.report) && (
                <button type="button" className="outline-button small" onClick={() => void undoReport(message.id)}>
                  Undo
                </button>
              )
            )}
          </div>
        )}
        {canPost && (mine || moderates) && (
          <span className="team-message-actions">
            {mine && (
              <button type="button" className="quiet" onClick={() => setEditing({ id: message.id, text: message.text })}>
                Edit
              </button>
            )}
            <ConfirmButton confirmLabel="Delete it" onConfirm={() => void remove(message.id)}>
              Delete
            </ConfirmButton>
          </span>
        )}
      </div>
    );
  };

  return (
    <section className="team-conversation" aria-label={title}>
      <header className="team-conversation-header">
        <div>
          <Heading level={2}>{title}</Heading>
          <p className="chat-meta">{about}</p>
        </div>
        <select className="chat-notify" aria-label="Notify me about" value={notify} onChange={(event) => onNotify(event.target.value as NotifyLevel)}>
          {NOTIFY_LEVELS.map((level) => (
            <option key={level} value={level}>
              {NOTIFY_LABELS[level]}
            </option>
          ))}
        </select>
        {onSwitchAi && (
          <label className="ai-switch">
            <input type="checkbox" role="switch" checked={ai} onChange={(event) => onSwitchAi(event.target.checked)} /> AI
          </label>
        )}
        {actions}
      </header>
      {ai && (
        <p className="ai-notice" role="status">
          {AI_ON_NOTICE}
        </p>
      )}
      <div className="team-messages">
        {hasOlder && (
          <button type="button" className="quiet team-older" onClick={() => void loadOlder()}>
            Show earlier messages
          </button>
        )}
        {messages === null && !error && <p className="empty">Loading…</p>}
        {messages?.length === 0 && <p className="empty">No messages yet. Say hello.</p>}
        {messages &&
          groupMessages(messages).map((group) => (
            <div key={group.messages[0].id} className="team-group">
              {group.day && <p className="team-day">{dayLabel(group.day)}</p>}
              <p className="team-sender">
                <strong>{senderName(group.sentBy, currentUserId, nameOf)}</strong> <span className="chat-meta">{timeOf(group.messages[0].createdAt)}</span>
              </p>
              {group.messages.map((message) => (
                <div key={message.id}>{messageBody(message)}</div>
              ))}
            </div>
          ))}
        <div ref={bottom} />
      </div>
      {error && <p className="status error">{error}</p>}
      {canPost ? (
        <div className="team-composer">
          <textarea
            aria-label={`Message ${title}`}
            placeholder={`Message ${title}. Enter sends, Shift+Enter for a new line. @name mentions someone.`}
            rows={2}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={sendOnEnter(() => void submit())}
          />
          <button type="button" disabled={sending || !text.trim()} onClick={() => void submit()}>
            Send
          </button>
        </div>
      ) : (
        <p className="chat-meta">Viewers read #general but don't post in it.</p>
      )}
    </section>
  );
}
