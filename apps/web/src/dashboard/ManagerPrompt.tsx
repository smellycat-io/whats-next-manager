import { useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerMessage, ManagerQuestion } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { ChatView } from "../manager/ChatView";
import { Composer } from "../manager/Composer";
import { Heading } from "../layout/Heading";

/** Two or three questions to start with, by kind of dashboard. */
const SUGGESTIONS: Record<"home" | "area" | "workspace" | "project", string[]> = {
  home: ["What should I do first?", "Plan my next two weeks", "What did I miss yesterday?"],
  area: ["What should I do first here?", "What is due soon?", "What is blocked?"],
  workspace: ["Who has too much this week?", "What is blocked?", "Draft a client update"],
  project: ["What is left before launch?", "What is blocked?", "Draft an update for the client"],
};

interface ManagerPromptProps {
  /** The space whose manager it asks: Home's manager on Home. */
  space: DriveSpace;
  kind: keyof typeof SUGGESTIONS;
  shared: boolean;
  currentUserId: string | null;
  /** Opens the space's Manager view, with every chat. */
  onOpenChats: () => void;
  /** After the manager changes things. */
  onChanged: () => void;
}

/**
 * "Ask your manager" (BUDGETS.md, Dashboards): a box with an attach
 * button and suggested questions. The reply, with any Do it and Skip
 * buttons, shows under it.
 */
export function ManagerPrompt({ space, kind, shared, currentUserId, onOpenChats, onChanged }: ManagerPromptProps) {
  const [open, setOpen] = useState<{ chat: ManagerChat; firstMessages: ManagerMessage[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask(question: ManagerQuestion): Promise<boolean> {
    setError(null);
    try {
      const started = await api.startChat(space, question);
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
    } catch (deleteError) {
      setError(`Couldn't delete the chat: ${messageOf(deleteError)}`);
    }
  }

  return (
    <section className="dash-card manager-prompt" aria-labelledby="manager-prompt-title">
      <header className="dash-card-header">
        <Heading level={2} id="manager-prompt-title">Ask your manager</Heading>
        <button type="button" className="link-button" onClick={onOpenChats}>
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
      ) : (
        <>
          <Composer space={space} label="Ask your manager" placeholder="Ask about anything, or drop in notes" submitLabel="Ask" onSend={ask} />
          <div className="suggestions">
            {SUGGESTIONS[kind].map((suggestion) => (
              <button key={suggestion} type="button" className="chip" onClick={() => void ask({ text: suggestion })}>
                {suggestion}
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p className="status error">{error}</p>}
    </section>
  );
}
