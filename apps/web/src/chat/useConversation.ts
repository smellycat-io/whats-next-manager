import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversationRef } from "life-dashboard-api-client";
import type { ChatMessage } from "life-dashboard-shared-types";
import { api } from "../api";
import { messageOf } from "../errors";
import { CHAT_READ_EVENT } from "./chat-hash";

/** How often an open conversation asks for new messages (CHAT.md, Delivery). */
const POLL_MS = 3_000;
const PAGE = 50;

/** Adds messages, replacing any with the same id, in id (time) order. */
function merge(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * One conversation's messages: the newest page, then new ones every few
 * seconds while the page is showing, older ones on request. Reading
 * marks it read.
 */
export function useConversation(conversation: ConversationRef) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const key = JSON.stringify(conversation);

  const markRead = useCallback(
    async (messageId: string) => {
      if (document.visibilityState !== "visible") return;
      await api.markChatRead(conversation, messageId).catch(() => undefined);
      window.dispatchEvent(new Event(CHAT_READ_EVENT));
    },
    [key],
  );

  const take = useCallback(
    (incoming: ChatMessage[]) => {
      if (incoming.length === 0) return;
      setMessages((current) => merge(current ?? [], incoming));
      const last = incoming.at(-1)!.id;
      if (!latest.current || last > latest.current) {
        latest.current = last;
        void markRead(last);
      }
    },
    [markRead],
  );

  useEffect(() => {
    let current = true;
    latest.current = null;
    setMessages(null);
    setError(null);
    api
      .chatMessages(conversation)
      .then((page) => {
        if (!current) return;
        setMessages([]);
        setHasOlder(page.length === PAGE);
        take(page);
      })
      .catch((loadError) => current && setError(`Couldn't load the messages: ${messageOf(loadError)}`));
    const poll = window.setInterval(() => {
      if (document.visibilityState !== "visible" || !latest.current) return;
      api
        .chatMessages(conversation, { after: latest.current })
        .then((page) => current && take(page))
        .catch(() => undefined);
    }, POLL_MS);
    return () => {
      current = false;
      window.clearInterval(poll);
    };
  }, [key]);

  async function attempt<T>(change: () => Promise<T>, failure: string): Promise<T | null> {
    setError(null);
    try {
      return await change();
    } catch (changeError) {
      setError(`${failure}: ${messageOf(changeError)}`);
      return null;
    }
  }

  return {
    messages,
    hasOlder,
    error,
    async loadOlder() {
      const first = messages?.[0];
      if (!first) return;
      const page = await attempt(() => api.chatMessages(conversation, { before: first.id }), "Couldn't load older messages");
      if (!page) return;
      setHasOlder(page.length === PAGE);
      setMessages((current) => merge(current ?? [], page));
    },
    async send(text: string): Promise<boolean> {
      const sent = await attempt(() => api.postChatMessage(conversation, text), "Couldn't send it");
      if (sent) take([sent]);
      return sent !== null;
    },
    async edit(messageId: string, text: string): Promise<boolean> {
      const edited = await attempt(() => api.editChatMessage(conversation, messageId, text), "Couldn't change it");
      if (edited) setMessages((current) => merge(current ?? [], [edited]));
      return edited !== null;
    },
    async remove(messageId: string) {
      if ((await attempt(() => api.deleteChatMessage(conversation, messageId), "Couldn't delete it")) === null) return;
      setMessages((current) => (current ?? []).map((message) => (message.id === messageId ? { ...message, deleted: true, text: "", mentions: [] } : message)));
    },
  };
}
