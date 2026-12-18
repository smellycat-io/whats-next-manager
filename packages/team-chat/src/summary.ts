import type { ChatChannel, ChatMessage, PrivateChat } from "life-dashboard-shared-types";
import { badgeCount } from "life-dashboard-task-rules";

/** A Workspace's channels and the person's private chats there, with unread counts. */
export interface WorkspaceChats {
  channels: ChatChannel[];
  privateChats: PrivateChat[];
}

/** Adds messages, replacing any with the same id, in id (time) order. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** Team chat at a glance, for a sidebar link or a tab: whether anything's unread, and the badge's count. */
export function chatSummary(chats: Iterable<WorkspaceChats | undefined>): { unread: boolean; badge: number } {
  const all = [...chats].flatMap((each) =>
    each ? [...each.channels.map((unread) => ({ unread, isPrivate: false })), ...each.privateChats.map((unread) => ({ unread, isPrivate: true }))] : [],
  );
  return {
    unread: all.some(({ unread }) => unread.unread > 0),
    badge: all.reduce((sum, { unread, isPrivate }) => sum + badgeCount(unread, isPrivate), 0),
  };
}
