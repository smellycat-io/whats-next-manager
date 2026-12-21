import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerMessage, ManagerQuestion } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { ChatView } from "../manager/ChatView";
import { Composer } from "../manager/Composer";
import { Heading } from "../layout/Heading";
import { shortDate } from "../dates";

/** Two or three questions to start with, by kind of dashboard. */
const SUGGESTIONS: Record<"home" | "area" | "workspace" | "project", string[]> = {
  home: ["What should I do first?", "Plan my next two weeks", "What did I miss yesterday?"],
  area: ["What should I do first here?", "What is due soon?", "What is blocked?"],
  workspace: ["Who has too much this week?", "What is blocked?", "Draft a client update"],
  project: ["What is left before launch?", "What is blocked?", "Draft an update for the client"],
};

/** A desk's manager's (DESKS.md, The desk page). */
const DESK_SUGGESTIONS = ["What haven't we covered?", "Write a report on where this stands", "Which tasks need research?"];

/** The desk whose manager it asks, and a line on what that manager reads. */
export interface PromptDesk {
  id: string;
  name: string;
  about: string;
}

interface ManagerPromptProps {
  /** The space whose manager it asks: Home's manager on Home. */
  space: DriveSpace;
  kind: keyof typeof SUGGESTIONS;
  shared: boolean;
  currentUserId: string | null;
  /** Opens the space's Manager view, with every chat. A desk lists its own chats here instead. */
  onOpenChats?: () => void;
  /** Asks a desk's manager instead of the space's (DESKS.md). */
  desk?: PromptDesk;
  /** A chat started elsewhere on the page (a desk's gap check, Research it), to show here. */
  started?: { chat: ManagerChat; firstMessages: ManagerMessage[] } | null;
  /** After the manager changes things. */
  onChanged: () => void;
}

/**
 * "Ask your manager" (BUDGETS.md, Dashboards): a box with an attach
 * button and suggested questions. The reply, with any Do it and Skip
 * buttons, shows under it.
 */
export function ManagerPrompt({ space, kind, shared, currentUserId, onOpenChats, desk, started, onChanged }: ManagerPromptProps) {
  const [open, setOpen] = useState<{ chat: ManagerChat; firstMessages?: ManagerMessage[] } | null>(null);
  useEffect(() => {
    if (!started) return;
    setOpen(started);
    setPastChats(null);
  }, [started]);
  const [error, setError] = useState<string | null>(null);
  // A desk's past chats, listed in the card once asked for.
  const [pastChats, setPastChats] = useState<ManagerChat[] | null>(null);

  async function showPastChats() {
    if (!desk) return onOpenChats?.();
    if (pastChats) return setPastChats(null);
    try {
      setPastChats(await api.listChats(space, desk.id));
    } catch (loadError) {
      setError(`Couldn't load the chats: ${messageOf(loadError)}`);
    }
  }

  async function ask(question: ManagerQuestion): Promise<boolean> {
    setError(null);
    try {
      const started = await api.startChat(space, desk ? { ...question, deskId: desk.id } : question);
      setPastChats(null);
      setOpen({ chat: started.chat, firstMessages: started.messages });
      return true;
    } catch (askError) {
      setError(`Couldn't ask: ${messageOf(askError)}`);
      return false;
    }
  }

  async function change(chat: ManagerChat) {
    try {
      const updated = await api.updateChat(space, chat.id, { visibility: chat.visibility });
      setOpen((current) => current && { ...current, chat: updated });
    } catch (changeError) {
      setError(`Couldn't change the chat: ${messageOf(changeError)}`);
    }
  }

  async function remove(chatId: string) {
    try {
      await api.deleteChat(space, chatId);
      setOpen(null);
      setPastChats(null);
    } catch (deleteError) {
      setError(`Couldn't delete the chat: ${messageOf(deleteError)}`);
    }
  }

  return (
    <section className="dash-card manager-prompt" aria-labelledby="manager-prompt-title">
      <header className="dash-card-header">
        <Heading level={2} id="manager-prompt-title">{desk ? `Ask the ${desk.name} manager` : "Ask your manager"}</Heading>
        <button type="button" className="link-button" aria-expanded={desk ? pastChats !== null : undefined} onClick={() => void showPastChats()}>
          Past chats
        </button>
      </header>
      {open ? (
        <ChatView
          key={open.chat.id}
          space={space}
          chat={open.chat}
          firstMessages={open.firstMessages}
          canAsk
          shared={shared}
          currentUserId={currentUserId}
          nameOf={() => "Someone"}
          onChange={(chat) => void change(chat)}
          onDelete={() => void remove(open.chat.id)}
          onChanged={onChanged}
          onBack={() => setOpen(null)}
        />
      ) : pastChats ? (
        <ul className="past-chats">
          {pastChats.length === 0 && <li className="hint">No chats with this desk yet.</li>}
          {pastChats.map((chat) => (
            <li key={chat.id}>
              <button type="button" className="link-button" onClick={() => setOpen({ chat })}>
                {chat.title}
              </button>{" "}
              <span className="hint">{shortDate(chat.lastMessageAt)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <Composer space={space} label={desk ? `Ask the ${desk.name} manager` : "Ask your manager"} placeholder="Ask about anything, or drop in notes" submitLabel="Ask" onSend={ask} />
          <div className="suggestions">
            {(desk ? DESK_SUGGESTIONS : SUGGESTIONS[kind]).map((suggestion) => (
              <button key={suggestion} type="button" className="chip" onClick={() => void ask({ text: suggestion })}>
                {suggestion}
              </button>
            ))}
          </div>
          {desk && <p className="hint">{desk.about}</p>}
        </>
      )}
      {error && <p className="status error">{error}</p>}
    </section>
  );
}
