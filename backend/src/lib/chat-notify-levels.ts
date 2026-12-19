import { NOTIFY_LEVELS, type NotifyLevel } from "life-dashboard-shared-types";
import { deleteItem, getItem, putItem, userPk } from "../db/client";
import { badRequest } from "../http/errors";
import type { Conversation } from "./conversations";

/**
 * How much of each chat notifies a person (CHAT.md, Notifications): all
 * messages, @mentions only, or muted. A private chat notifies every
 * message unless they choose otherwise; a channel only @mentions and the
 * manager's reports. One item per chat they've changed, keyed like their
 * read mark.
 */

const levelSk = (conversationId: string) => `CHAT_NOTIFY#${conversationId}`;

export const isPrivateConversation = (conversation: Conversation) => conversation.pk.startsWith("PRIVATE_CHAT#");

export async function notifyLevel(userId: string, conversation: Conversation): Promise<NotifyLevel> {
  const chosen = (await getItem(userPk(userId), levelSk(conversation.id)))?.level as NotifyLevel | undefined;
  return chosen ?? (isPrivateConversation(conversation) ? "all" : "mentions");
}

export async function setNotifyLevel(userId: string, conversation: Conversation, level: unknown): Promise<void> {
  if (!NOTIFY_LEVELS.includes(level as NotifyLevel)) throw badRequest(`level must be one of: ${NOTIFY_LEVELS.join(", ")}`);
  await putItem({ pk: userPk(userId), sk: levelSk(conversation.id), type: "CHAT_NOTIFY", level });
}

export async function forgetNotifyLevel(userId: string, conversationId: string): Promise<void> {
  await deleteItem(userPk(userId), levelSk(conversationId));
}
