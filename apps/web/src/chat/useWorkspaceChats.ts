import { useCallback, useEffect, useState } from "react";
import type { ChatChannel, PrivateChat } from "life-dashboard-shared-types";
import { badgeCount } from "life-dashboard-task-rules";
import { api } from "../api";
import { CHAT_READ_EVENT } from "./chat-hash";

/** How often unread counts refresh (CHAT.md, Delivery). */
const REFRESH_MS = 30_000;

export interface WorkspaceChats {
  channels: ChatChannel[];
  privateChats: PrivateChat[];
}

/** A Workspace's chat at a glance, for the sidebar: whether anything's unread, and the badge's count. */
export function chatSummary(chats: WorkspaceChats | undefined): { unread: boolean; badge: number } {
  if (!chats) return { unread: false, badge: 0 };
  const all = [...chats.channels.map((channel) => ({ unread: channel, isPrivate: false })), ...chats.privateChats.map((chat) => ({ unread: chat, isPrivate: true }))];
  return {
    unread: all.some(({ unread }) => unread.unread > 0),
    badge: all.reduce((sum, { unread, isPrivate }) => sum + badgeCount(unread, isPrivate), 0),
  };
}

/**
 * Each Workspace's channels and the person's private chats there, with
 * unread counts, kept fresh: every 30 seconds, when the app comes back into
 * focus, and as soon as a conversation is read.
 */
export function useWorkspaceChats(workspaceIds: string[]) {
  const [chats, setChats] = useState<Map<string, WorkspaceChats>>(new Map());
  const key = workspaceIds.join(",");

  const reload = useCallback(async () => {
    const loaded = await Promise.all(
      workspaceIds.map(async (id) => {
        try {
          const [channels, privateChats] = await Promise.all([api.listChannels(id), api.listPrivateChats(id)]);
          return [id, { channels, privateChats }] as const;
        } catch {
          return null;
        }
      }),
    );
    setChats(new Map(loaded.filter((entry) => entry !== null)));
  }, [key]);

  useEffect(() => {
    void reload();
    const refresh = window.setInterval(() => document.visibilityState === "visible" && void reload(), REFRESH_MS);
    const onFocus = () => void reload();
    window.addEventListener("focus", onFocus);
    window.addEventListener(CHAT_READ_EVENT, onFocus);
    return () => {
      window.clearInterval(refresh);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(CHAT_READ_EVENT, onFocus);
    };
  }, [reload]);

  return { chats, reload };
}
