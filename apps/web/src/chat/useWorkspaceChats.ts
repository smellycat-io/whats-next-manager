import { type ChatsHost, useWorkspaceChats as useSharedWorkspaceChats } from "life-dashboard-team-chat";
import { api } from "../api";
import { CHAT_READ_EVENT } from "./chat-hash";
import { pageIsVisible } from "../page-visible";

/** In the browser: refresh when the window regains focus or a conversation is read. */
const browserHost: ChatsHost = {
  isActive: pageIsVisible,
  subscribe(refresh) {
    window.addEventListener("focus", refresh);
    window.addEventListener(CHAT_READ_EVENT, refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener(CHAT_READ_EVENT, refresh);
    };
  },
};

/** Each Workspace's chats with unread counts (life-dashboard-team-chat), for the sidebar and the chat page. */
export function useWorkspaceChats(workspaceIds: string[]) {
  return useSharedWorkspaceChats(api, workspaceIds, browserHost);
}
