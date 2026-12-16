import { useCallback, useEffect, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerMessage } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

// How often to look for the manager's reply while it's being written.
const POLL_MS = 2000;

export function isAnswering(messages: ManagerMessage[]): boolean {
  const state = messages.at(-1)?.replyState;
  return state === "queued" || state === "working";
}

/** One chat's messages, checked again every couple of seconds while the manager is answering. */
/** `onMade` runs after a proposal is carried out, to reload what it added. */
export function useChat(space: DriveSpace, chatId: string, firstMessages: ManagerMessage[] = [], onMade?: () => void) {
  const { kind, id } = space;
  const [messages, setMessages] = useState<ManagerMessage[]>(firstMessages);
  const [error, setError] = useState<string | null>(null);
  const answering = isAnswering(messages);

  const load = useCallback(
    () =>
      api
        .listChatMessages({ kind, id }, chatId)
        .then(setMessages)
        .catch((loadError) => setError(`Couldn't load the chat: ${messageOf(loadError)}`)),
    [kind, id, chatId],
  );

  // A chat opened from the list loads its messages; one just started has them.
  const seeded = firstMessages.length > 0;
  useEffect(() => {
    if (!seeded) void load();
  }, [load, seeded]);

  useEffect(() => {
    if (!answering) return;
    const timer = setTimeout(() => void load(), POLL_MS);
    return () => clearTimeout(timer);
  }, [answering, messages, load]);

  async function attempt<T>(change: () => Promise<T>, failure: string): Promise<T | null> {
    setError(null);
    try {
      return await change();
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return null;
    }
  }

  async function ask(text: string): Promise<boolean> {
    const added = await attempt(() => api.askManager(space, chatId, text), "Couldn't send that");
    if (added) setMessages((all) => [...all, ...added]);
    return added !== null;
  }

  async function confirm(messageId: string, index: number) {
    const updated = await attempt(() => api.confirmProposal(space, chatId, messageId, index), "Couldn't make it");
    if (!updated) return;
    setMessages((all) => all.map((message) => (message.id === updated.id ? updated : message)));
    onMade?.();
  }

  return { messages, error, answering, ask, confirm };
}
