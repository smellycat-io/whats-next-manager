import { CHAT_MANAGER_ID, type ChatMessage, type ChatReport, type ChatUnread, type ManagerAction, type NotifyLevel, type PrivateChat } from "life-dashboard-shared-types";

/**
 * How team chat reads in both apps (CHAT.md): messages grouped by sender
 * and day, private chats named for the other people, and unread badges.
 */

/** A sender's messages run together while each follows the last within this long. */
const GROUP_GAP_MS = 5 * 60 * 1000;
const BADGE_MAX = 99;

/** One sender's run of messages, under the day they were sent. */
export interface MessageGroup {
  sentBy: string;
  /** The day, as yyyy-mm-dd in local time, when it starts a new day; otherwise null. */
  day: string | null;
  messages: ChatMessage[];
}

const localDay = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

/** Groups messages, oldest first, by sender, starting afresh each day and after a pause. */
export function groupMessages(messages: ChatMessage[]): MessageGroup[] {
  const groups: MessageGroup[] = [];
  let lastDay: string | null = null;
  for (const message of messages) {
    const day = localDay(message.createdAt);
    const group = groups.at(-1);
    const previous = group?.messages.at(-1);
    const continues = group && previous && group.sentBy === message.sentBy && day === lastDay && Date.parse(message.createdAt) - Date.parse(previous.createdAt) <= GROUP_GAP_MS;
    if (continues) group.messages.push(message);
    else groups.push({ sentBy: message.sentBy, day: day === lastDay ? null : day, messages: [message] });
    lastDay = day;
  }
  return groups;
}

/** A private chat's name: the other people in it, by name. */
export function privateChatName(chat: Pick<PrivateChat, "memberIds">, currentUserId: string, nameOf: (userId: string) => string): string {
  const others = chat.memberIds.filter((id) => id !== currentUserId);
  return others.length === 0 ? "Just you" : others.map(nameOf).join(", ");
}

/** What a conversation's badge counts: every unread message in a private chat, only @mentions in a channel. */
export function badgeCount(unread: ChatUnread, isPrivate: boolean): number {
  return isPrivate ? unread.unread : unread.mentions;
}

/** A badge's text, capped: "3", "99+". */
export function badgeText(count: number): string {
  return count > BADGE_MAX ? `${BADGE_MAX}+` : String(count);
}

/** Whether a team chat message or a task comment asks the manager: "@manager" as a word, in any case. */
export function asksManager(text: string): boolean {
  return /(^|\s)@manager\b/i.test(text);
}

/** Whether a message names a project, as a whole word in any case: "MAF" in "the MAF tracker", not in "MAFIA". */
export function mentionsName(text: string, name: string): boolean {
  const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return escaped !== "" && new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

/** Who sent a message, as a conversation shows it: "You", "Manager", or their name. */
export function senderName(sentBy: string, currentUserId: string | null, nameOf: (userId: string) => string): string {
  if (sentBy === currentUserId) return "You";
  return sentBy === CHAT_MANAGER_ID ? "Manager" : nameOf(sentBy);
}

/** Whether a manager report's Undo still works: something done, not undone yet, and within its day. */
export function canUndoReport(report: ChatReport, now = new Date()): boolean {
  return !report.undone && report.actions.some((action) => action.status === "done") && now.toISOString() < report.undoUntil;
}

/** How many of the manager's proposed changes still wait for an OK (AI-MANAGER.md, Confirming changes). */
export function waitingCount(actions: ManagerAction[]): number {
  return actions.filter((action) => action.approvable).length;
}

/** The banner both apps show while a conversation's AI switch is on (CHAT.md, The AI switch). */
export const AI_ON_NOTICE = "AI has joined the chat. Your chats aren't private: the manager reads what's said here from now on.";

/** Team chat's addresses in the web app (CHAT.md): `#chat/<workspaceId>` for #general, `#chat/<workspaceId>/<chatId>` for a private chat. */
export function chatHash(workspaceId: string, chatId: string | null = null): string {
  return `#chat/${encodeURIComponent(workspaceId)}${chatId ? `/${encodeURIComponent(chatId)}` : ""}`;
}

/** The notify levels as the apps offer them in a chat's header (CHAT.md, Notifications). */
export const NOTIFY_LABELS: Record<NotifyLevel, string> = { all: "All messages", mentions: "@mentions only", muted: "Muted" };

/** A browser tab's title with the unread count in front, like "(3) What's Next". */
export function titleWithCount(title: string, count: number): string {
  return count > 0 ? `(${badgeText(count)}) ${title}` : title;
}
