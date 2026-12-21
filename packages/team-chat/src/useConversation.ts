import { useCallback, useEffect, useRef, useState } from "react";
import type { ApiClient, ConversationRef } from "life-dashboard-api-client";
import type { ChatMessage, ManagerChoice } from "life-dashboard-shared-types";
import { mergeMessages } from "./summary";

/** How often an open conversation asks for new messages (CHAT.md, Delivery). */
const POLL_MS = 3_000;
const PAGE = 50;

/** What the app running a conversation tells it: whether it's on screen, and how to word an error. */
export interface ConversationHost {
  /** False while the page is hidden or the app is in the background: no polling, no marking read. */
  isActive(): boolean;
  /** Called once a conversation is marked read, so unread counts can refresh. */
  onRead(): void;
  messageOf(error: unknown): string;
}

/**
 * One conversation's messages, on web and phone: the newest page, then new
 * ones every few seconds while it's showing, older ones on request.
 * Reading marks it read.
 */
export function useConversation(api: ApiClient, conversation: ConversationRef, host: ConversationHost) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<string | null>(null);
  const key = JSON.stringify(conversation);

  const markRead = useCallback(
    async (messageId: string) => {
      if (!host.isActive()) return;
      await api.markChatRead(conversation, messageId).catch(() => undefined);
      host.onRead();
    },
    [key],
  );

  const take = useCallback(
    (incoming: ChatMessage[]) => {
      if (incoming.length === 0) return;
      setMessages((current) => mergeMessages(current ?? [], incoming));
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
      .catch((loadError) => current && setError(`Couldn't load the messages: ${host.messageOf(loadError)}`));
    const poll = setInterval(() => {
      if (!host.isActive() || !latest.current) return;
      api
        .chatMessages(conversation, { after: latest.current })
        .then((page) => current && take(page))
        .catch(() => undefined);
    }, POLL_MS);
    return () => {
      current = false;
      clearInterval(poll);
    };
  }, [key]);

  async function attempt<T>(change: () => Promise<T>, failure: string): Promise<T | null> {
    setError(null);
    try {
      return await change();
    } catch (changeError) {
      setError(`${failure}: ${host.messageOf(changeError)}`);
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
      setMessages((current) => mergeMessages(current ?? [], page));
    },
    async send(text: string): Promise<boolean> {
      const sent = await attempt(() => api.postChatMessage(conversation, text), "Couldn't send it");
      if (sent) take([sent]);
      return sent !== null;
    },
    async edit(messageId: string, text: string): Promise<boolean> {
      const edited = await attempt(() => api.editChatMessage(conversation, messageId, text), "Couldn't change it");
      if (edited) setMessages((current) => mergeMessages(current ?? [], [edited]));
      return edited !== null;
    },
    /** Do it or Skip on a report's proposed changes, by the person it acted for (AI-MANAGER.md, Confirming changes). */
    async decideReport(messageId: string, choice: ManagerChoice, doIt: boolean) {
      const decided = await attempt(() => api.decideChatReport(conversation, messageId, choice, doIt), doIt ? "Couldn't do it" : "Couldn't skip it");
      if (decided) setMessages((current) => mergeMessages(current ?? [], [decided]));
      // Some may have been made before one was refused: show what's there now.
      else if (doIt) {
        const fresh = await attempt(() => api.chatMessages(conversation), "Couldn't load the chat");
        if (fresh) setMessages((current) => mergeMessages(current ?? [], fresh));
      }
    },
    /** Undoes one of the manager's reports. */
    async undoReport(messageId: string) {
      const undone = await attempt(() => api.undoChatReport(conversation, messageId), "Couldn't undo it");
      if (undone) setMessages((current) => mergeMessages(current ?? [], [undone]));
    },
    async remove(messageId: string) {
      if ((await attempt(() => api.deleteChatMessage(conversation, messageId), "Couldn't delete it")) === null) return;
      setMessages((current) => (current ?? []).map((message) => (message.id === messageId ? { ...message, deleted: true, text: "", mentions: [] } : message)));
    },
  };
}
