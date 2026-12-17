import { useCallback, useEffect, useRef, useState } from "react";
import type { DriveSpace } from "life-dashboard-api-client";
import type { ManagerMessage, ManagerQuestion } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";

// How often to look for the manager's reply while it's being written.
const POLL_MS = 2000;

export function isAnswering(messages: ManagerMessage[]): boolean {
  const state = messages.at(-1)?.replyState;
  return state === "queued" || state === "working";
}

/**
 * One chat's messages, checked again every couple of seconds while the
 * manager is answering. `onChanged` runs once a reply that changed things
 * is done, and after an undo, to reload the tasks, Projects and tracker.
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

  // A reply that just finished having changed things.
  const wasAnswering = useRef(answering);
  useEffect(() => {
    if (wasAnswering.current && !answering && (messages.at(-1)?.actions.length ?? 0) > 0) onChanged?.();
    wasAnswering.current = answering;
  }, [answering, messages, onChanged]);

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

  /** Approves or declines one of Home's proposals. */
  async function decide(messageId: string, index: number, decision: "approve" | "always" | "decline") {
    const updated = await attempt(
      () =>
        decision === "decline"
          ? api.declineManagerAction(space, chatId, messageId, index)
          : api.approveManagerAction(space, chatId, messageId, index, decision === "always"),
      decision === "decline" ? "Couldn't skip it" : "Couldn't do it",
    );
    if (!updated) return;
    setMessages((all) => all.map((message) => (message.id === updated.id ? updated : message)));
    if (decision !== "decline") onChanged?.();
  }

  return { messages, error, answering, ask, undo, decide };
}
