import { useCallback, useEffect, useRef, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerChoice, ManagerMessage, ManagerQuestion } from "life-dashboard-shared-types";
import { isAnswering } from "life-dashboard-task-rules";
import { api } from "../api";
import { messageOf } from "../errors";

// How often to look for the manager's reply while it's being written.
const POLL_MS = 2000;

/**
 * One chat's messages, checked again every couple of seconds while the
 * manager is answering. `onChanged` runs once changes are confirmed or
 * undone, to reload the tasks, Projects and tracker.
 */
export function useChat(space: DriveSpace, chatId: string, firstMessages: ManagerMessage[] = [], onChanged?: () => void) {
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

  // A reply that just finished may have recorded something at once, like a desk's gaps (DESKS.md).
  const wasAnswering = useRef(answering);
  useEffect(() => {
    if (wasAnswering.current && !answering) onChanged?.();
    wasAnswering.current = answering;
  }, [answering]);

  async function attempt<T>(change: () => Promise<T>, failure: string): Promise<T | null> {
    setError(null);
    try {
      return await change();
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return null;
    }
  }

  async function ask(question: ManagerQuestion): Promise<boolean> {
    const added = await attempt(() => api.askManager(space, chatId, question), "Couldn't send that");
    if (added) setMessages((all) => [...all, ...added]);
    return added !== null;
  }

  async function undo(messageId: string, index: number) {
    const updated = await attempt(() => api.undoManagerAction(space, chatId, messageId, index), "Couldn't undo it");
    if (!updated) return;
    setMessages((all) => all.map((message) => (message.id === updated.id ? updated : message)));
    onChanged?.();
  }

  /** Do it or Skip on the changes a reply proposed (AI-MANAGER.md, Confirming changes). */
  async function decide(messageId: string, choice: ManagerChoice, doIt: boolean) {
    const updated = await attempt(() => api.decideManagerActions(space, chatId, messageId, choice, doIt), doIt ? "Couldn't do it" : "Couldn't skip it");
    if (!updated) {
      // Some may have been made before one was refused: show what's there now.
      if (doIt) void load().then(() => onChanged?.());
      return;
    }
    setMessages((all) => all.map((message) => (message.id === updated.id ? updated : message)));
    if (doIt) onChanged?.();
  }

  return { messages, error, answering, ask, undo, decide };
}
