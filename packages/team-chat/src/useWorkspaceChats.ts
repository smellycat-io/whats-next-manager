import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "life-dashboard-api-client";
import type { WorkspaceChats } from "./summary";

/** How often unread counts refresh (CHAT.md, Delivery). */
const REFRESH_MS = 30_000;

/** What the app tells the chat list: whether it's on screen, and when to refresh at once. */
export interface ChatsHost {
  isActive(): boolean;
  /** Calls `refresh` when the app comes back into focus or a conversation is read; returns the unsubscribe. */
  subscribe(refresh: () => void): () => void;
}

/**
 * Each Workspace's channels and the person's private chats there, with
 * unread counts, kept fresh: every 30 seconds while on screen, and when
 * the host says so.
 */
export function useWorkspaceChats(api: ApiClient, workspaceIds: string[], host: ChatsHost) {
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
    const refresh = setInterval(() => host.isActive() && void reload(), REFRESH_MS);
    const unsubscribe = host.subscribe(() => void reload());
    return () => {
      clearInterval(refresh);
      unsubscribe();
    };
  }, [reload]);

  return { chats, reload };
}
