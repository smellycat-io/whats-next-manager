import { useEffect, useState, type FormEvent } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerEngine, ManagerMessage, ManagerSettings } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { ChatView } from "./ChatView";

interface ManagerPageProps {
  space: DriveSpace;
  /** A shared Project or Workspace: its chats start public, and say who asked. */
  shared: boolean;
  canAsk: boolean;
  /** The space's owners choose its model. */
  canChooseModel: boolean;
  currentUserId: string | null;
  /** After the manager's proposal is carried out, to reload the tasks and Projects it added. */
  onMade: () => void;
}

const ENGINE_LABELS: Record<ManagerEngine, string> = { claude: "Claude", ollama: "Ollama on a Mac (private, slower)" };

/** A space's AI manager: its chats, and a box to start a new one (AI-MANAGER.md). */
export function ManagerPage({ space, shared, canAsk, canChooseModel, currentUserId, onMade }: ManagerPageProps) {
  const { kind, id } = space;
  const [chats, setChats] = useState<ManagerChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ chat: ManagerChat; firstMessages?: ManagerMessage[] } | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [settings, setSettings] = useState<ManagerSettings | null>(null);

  useEffect(() => {
    let current = true;
    api
      .listChats({ kind, id })
      .then((loaded) => current && setChats(loaded))
      .catch((loadError) => current && setError(`Couldn't load the chats: ${messageOf(loadError)}`))
      .finally(() => current && setLoading(false));
    api
      .getManagerSettings({ kind, id })
      .then((loaded) => current && setSettings(loaded))
      .catch(() => undefined);
    if (shared && kind !== "area") {
      api
        .listMembers({ kind, id })
        .then((members) => current && setNames(new Map(members.map((member) => [member.userId, member.displayName ?? member.email ?? "Someone"]))))
        .catch(() => undefined);
    }
    return () => {
      current = false;
    };
  }, [kind, id, shared]);

  async function attempt<T>(change: () => Promise<T>, failure: string): Promise<T | null> {
    setError(null);
    try {
      return await change();
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return null;
    }
  }

  async function start(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    const started = await attempt(() => api.startChat(space, text.trim()), "Couldn't ask");
    setSending(false);
    if (!started) return;
    setChats((all) => [started.chat, ...all]);
    setText("");
    setOpen({ chat: started.chat, firstMessages: started.messages });
  }

  async function change(chat: ManagerChat) {
    const updated = await attempt(() => api.updateChat(space, chat.id, { visibility: chat.visibility }), "Couldn't change the chat");
    if (!updated) return;
    setChats((all) => all.map((other) => (other.id === updated.id ? updated : other)));
    setOpen((current) => current && { ...current, chat: updated });
  }

  async function choose(engine: ManagerEngine) {
    const updated = await attempt(() => api.setManagerEngine(space, engine), "Couldn't change the model");
    if (updated) setSettings(updated);
  }

  /** Who answers, in words: whose Mac for Ollama. */
  const answeredBy = !settings || settings.engine === "claude" ? null : !shared || settings.answeredBy === currentUserId ? "your Mac" : `${names.get(settings.answeredBy ?? "") ?? "an owner"}'s Mac`;

  async function remove(chatId: string) {
    if ((await attempt(() => api.deleteChat(space, chatId), "Couldn't delete the chat")) === null) return;
    setChats((all) => all.filter((chat) => chat.id !== chatId));
    setOpen(null);
  }

  if (open) {
    return (
      <>
        {error && <p className="status error">{error}</p>}
        <ChatView
          key={open.chat.id}
          space={space}
          chat={open.chat}
          firstMessages={open.firstMessages}
          canAsk={canAsk}
          shared={shared}
          currentUserId={currentUserId}
          nameOf={(userId) => names.get(userId) ?? "Someone"}
          onChange={(chat) => void change(chat)}
          onDelete={() => void remove(open.chat.id)}
          onMade={onMade}
          onBack={() => setOpen(null)}
        />
      </>
    );
  }

  return (
    <section className="manager" aria-label="AI manager">
      {settings && (
        <p className="manager-model">
          {canChooseModel ? (
            <label>
              Model{" "}
              <select value={settings.engine} onChange={(event) => void choose(event.target.value as ManagerEngine)}>
                {(Object.keys(ENGINE_LABELS) as ManagerEngine[]).map((engine) => (
                  <option key={engine} value={engine}>
                    {ENGINE_LABELS[engine]}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span>Model: {ENGINE_LABELS[settings.engine]}</span>
          )}
          {answeredBy && <span className="chat-meta"> Answered by {answeredBy} when it's on and running the worker.</span>}
        </p>
      )}
      {canAsk && (
        <form className="chat-composer" onSubmit={(event) => void start(event)}>
          <textarea
            aria-label="Ask the manager"
            placeholder="Ask about this space's documents and tasks, or have it turn notes into to-dos."
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={2}
          />
          <button type="submit" disabled={!text.trim() || sending}>
            Ask
          </button>
        </form>
      )}
      {error && <p className="status error">{error}</p>}
      {loading ? (
        <p className="empty">Loading…</p>
      ) : chats.length === 0 ? (
        <p className="empty">No chats yet.{shared ? " Chats here are public to everyone on the space unless made private." : ""}</p>
      ) : (
        <ul className="chat-list">
          {chats.map((chat) => (
            <li key={chat.id}>
              <button type="button" className="quiet" onClick={() => setOpen({ chat })}>
                <span className="chat-title">{chat.title}</span>
                <span className="chat-meta">
                  {shared && chat.visibility === "private" ? "Private · " : ""}
                  {new Date(chat.lastMessageAt).toLocaleDateString()}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
