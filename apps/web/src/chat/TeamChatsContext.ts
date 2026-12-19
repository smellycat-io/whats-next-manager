import { createContext, useContext } from "react";
import type { WorkspaceChats } from "life-dashboard-team-chat";

/** Every Workspace's chats with unread counts, loaded once for the signed-in app (useWorkspaceChats). */
export interface TeamChats {
  chats: Map<string, WorkspaceChats>;
  reload: () => Promise<void>;
}

const TeamChatsContext = createContext<TeamChats>({ chats: new Map(), reload: async () => undefined });

export const TeamChatsProvider = TeamChatsContext.Provider;

/** The sidebar's, the dashboards' and the chat page's shared view of team chat. */
export function useTeamChats(): TeamChats {
  return useContext(TeamChatsContext);
}
