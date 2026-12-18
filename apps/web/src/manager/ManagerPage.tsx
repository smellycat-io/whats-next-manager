import { useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChat, ManagerEngine, ManagerJobs, ManagerMessage, ManagerQuestion, ManagerSettings } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { ChatView } from "./ChatView";
import { Composer } from "./Composer";

interface ManagerPageProps {
  space: DriveSpace;
  /** A shared Project or Workspace: its chats start public, and say who asked. */
  shared: boolean;
  canAsk: boolean;
  /** The space's owners choose its model. */
  canChooseModel: boolean;
  currentUserId: string | null;
  /** After the manager changes things, or a change is undone: reloads tasks, Projects and the tracker. */
  onChanged: () => void;
}

const ENGINE_LABELS: Record<ManagerEngine, string> = { claude: "Claude", ollama: "Ollama on a Mac (private, slower)" };

/** A space's AI manager: its chats, and a box to start a new one (AI-MANAGER.md). */
export function ManagerPage({ space, shared, canAsk, canChooseModel, currentUserId, onChanged }: ManagerPageProps) {
  const { kind, id } = space;
  const [chats, setChats] = useState<ManagerChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ chat: ManagerChat; firstMessages?: ManagerMessage[] } | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [settings, setSettings] = useState<ManagerSettings | null>(null);
  const [jobs, setJobs] = useState<ManagerJobs | null>(null);

  /** Re-read after a chat closes, since its replies may have used jobs. */
  function loadJobs() {
    api
      .getManagerJobs()
      .then(setJobs)
      .catch(() => undefined);
  }
  useEffect(loadJobs, []);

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
    if (shared && (kind === "project" || kind === "workspace")) {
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

  async function start(question: ManagerQuestion): Promise<boolean> {
    const started = await attempt(() => api.startChat(space, question), "Couldn't ask");
    if (!started) return false;
    setChats((all) => [started.chat, ...all]);
    setOpen({ chat: started.chat, firstMessages: started.messages });
    return true;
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
          onChanged={onChanged}
          onBack={() => {
            setOpen(null);
            loadJobs();
          }}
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
          {settings.engine === "claude" && jobs && (
            <span className="chat-meta">
              {" "}
              {Math.max(jobs.limit - jobs.used, 0)} of {jobs.limit} AI jobs left this month. Each file the manager files is one.
            </span>
          )}
        </p>
      )}
      {canAsk && (
        <Composer
          space={space}
          label="Ask the manager"
          placeholder="Ask about this space, or drop in meeting notes, transcripts and files: it files them into the tracker, tasks and Documents."
          submitLabel="Send"
          onSend={start}
        />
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
