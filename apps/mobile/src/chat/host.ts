import { AppState } from "react-native";
import type { ChatsHost, ConversationHost } from "life-dashboard-team-chat";
import { messageOf } from "life-dashboard-api-client";

/** Told when the person reads a conversation, so unread counts refresh at once. */
const readListeners = new Set<() => void>();
const isActive = () => AppState.currentState === "active";

/** On the phone: active while the app is in the foreground. */
export const conversationHost: ConversationHost = {
  isActive,
  onRead: () => readListeners.forEach((listener) => listener()),
  messageOf,
};

/** Refreshes the chat list when the app comes back to the foreground or a conversation is read. */
export const chatsHost: ChatsHost = {
  isActive,
  subscribe(refresh) {
    readListeners.add(refresh);
    // Timers stop while the app is in the background, so catch up on return.
    const subscription = AppState.addEventListener("change", (state) => state === "active" && refresh());
    return () => {
      readListeners.delete(refresh);
      subscription.remove();
    };
  },
};
