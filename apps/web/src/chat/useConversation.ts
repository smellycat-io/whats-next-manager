import type { ConversationRef } from "life-dashboard-api-client";
import { type ConversationHost, useConversation as useSharedConversation } from "life-dashboard-team-chat";
import { api } from "../api";
import { messageOf } from "../errors";
import { CHAT_READ_EVENT } from "./chat-hash";
import { pageIsVisible } from "../page-visible";

/** In the browser: active while the tab is visible; reading tells the sidebar's counts. */
const browserHost: ConversationHost = {
  isActive: pageIsVisible,
  onRead: () => window.dispatchEvent(new Event(CHAT_READ_EVENT)),
  messageOf,
};

/** One conversation's messages (life-dashboard-team-chat), polled while the tab is visible. */
export function useConversation(conversation: ConversationRef) {
  return useSharedConversation(api, conversation, browserHost);
}
