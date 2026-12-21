import { randomUUID } from "crypto";
import { CHAT_MANAGER_ID, type ChatMessage, type ChatUnread } from "life-dashboard-shared-types";
import { TableItem, deleteItem, getItem, putItem, queryByPk, queryPage, updateItem, userPk } from "../db/client";
import { badRequest, forbidden, notFound } from "../http/errors";
import { type StoredAction, shownAction } from "./chats";

/**
 * The messages of one conversation in team chat (CHAT.md): a Workspace's
 * #general or a private chat. Both keep their messages the same way, under
 * a sort-key prefix in their own partition, with ids that sort by time
 * (`<createdAt>_<uuid>`), so a page of messages is one range query.
 */

export const MESSAGE_MAX_CHARS = 4_000;
/** The most messages one request returns. */
export const MESSAGES_PAGE = 50;
/** Unread counts stop here; the apps show "99+". */
const UNREAD_COUNTED = 100;

export interface Conversation {
  /** The channel's or private chat's id, which names its read marks. */
  id: string;
  pk: string;
  /** Every message's sort key starts with this. */
  prefix: string;
}

/** Someone a message can @mention: a person on the Workspace. */
export interface Mentionable {
  userId: string;
  email: string | null;
  displayName: string | null;
}

const readSk = (conversationId: string) => `CHAT_READ#${conversationId}`;
const messageSk = (conversation: Conversation, messageId: string) => `${conversation.prefix}${messageId}`;

/** What the manager did on one pass through #general, stored on its message. */
export interface StoredReport {
  actions: StoredAction[];
  /** Who confirms its proposals: whom the manager acted for. Older reports, made before confirming, have none. */
  askedBy?: string;
  undoUntil: string;
  undone: boolean;
}

export function toChatMessage(conversation: Conversation, item: TableItem): ChatMessage {
  const deleted = item.deleted === true;
  const report = item.report as StoredReport | undefined;
  return {
    ...(report && !deleted ? { report: { ...report, actions: report.actions.map(shownAction) } } : {}),
    id: item.sk.slice(conversation.prefix.length),
    sentBy: item.sentBy as string,
    text: deleted ? "" : (item.text as string),
    mentions: deleted ? [] : ((item.mentions as string[] | undefined) ?? []),
    createdAt: item.createdAt as string,
    editedAt: (item.editedAt as string | undefined) ?? null,
    deleted,
  };
}

function textFrom(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw badRequest("text is required");
  if (text.length > MESSAGE_MAX_CHARS) throw badRequest(`A message can be up to ${MESSAGE_MAX_CHARS.toLocaleString("en-US")} characters`);
  return text;
}

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The people a text @mentions, by their display name or the part of their email before the @. */
export function mentionsIn(text: string, people: Mentionable[]): string[] {
  return people
    .filter((person) =>
      [person.displayName, person.email?.split("@")[0]].some((name) => name && new RegExp(`(^|\\s)@${escaped(name)}(?![\\w.-])`, "i").test(text)),
    )
    .map((person) => person.userId);
}

/** Up to a page of messages, oldest first: the newest, those after `after` (polling) or those before `before` (scrolling back). */
export async function listMessages(conversation: Conversation, { after, before }: { after?: string; before?: string }): Promise<ChatMessage[]> {
  const bound = (messageId: string | undefined) => (messageId ? messageSk(conversation, messageId) : undefined);
  const page = await queryPage(conversation.pk, conversation.prefix, {
    after: bound(after),
    before: bound(before),
    limit: MESSAGES_PAGE,
    // Polling reads forward from what it has; otherwise the newest page.
    newestFirst: !after,
  });
  const items = after ? page : page.reverse();
  return items.map((item) => toChatMessage(conversation, item));
}

/** Every message in a conversation, oldest first, leaving out deleted ones: for archiving it (SPACES.md). */
export async function allMessages(conversation: Conversation): Promise<ChatMessage[]> {
  return (await queryByPk(conversation.pk, conversation.prefix)).map((item) => toChatMessage(conversation, item)).filter((message) => !message.deleted);
}

export async function postMessage(conversation: Conversation, sentBy: string, rawText: unknown, people: Mentionable[]): Promise<ChatMessage> {
  const text = textFrom(rawText);
  const createdAt = new Date().toISOString();
  const item: TableItem = {
    pk: conversation.pk,
    sk: messageSk(conversation, `${createdAt}_${randomUUID()}`),
    type: "CHAT_MESSAGE",
    sentBy,
    text,
    mentions: mentionsIn(text, people),
    createdAt,
  };
  await putItem(item);
  // Sending a message reads everything before it.
  await markRead(sentBy, conversation, toChatMessage(conversation, item).id);
  return toChatMessage(conversation, item);
}

/** The manager's own message: an @manager answer (mentioning who asked), a pass's report with what it did, or a notice. */
export async function postManagerMessage(conversation: Conversation, text: string, { report, mentions = [] }: { report?: StoredReport; mentions?: string[] } = {}): Promise<ChatMessage> {
  const createdAt = new Date().toISOString();
  const item: TableItem = {
    pk: conversation.pk,
    sk: messageSk(conversation, `${createdAt}_${randomUUID()}`),
    type: "CHAT_MESSAGE",
    sentBy: CHAT_MANAGER_ID,
    text: text.slice(0, MESSAGE_MAX_CHARS),
    mentions,
    createdAt,
    ...(report ? { report } : {}),
  };
  await putItem(item);
  return toChatMessage(conversation, item);
}

/** One message's stored item, if it's there and not deleted. */
export async function messageItem(conversation: Conversation, messageId: string): Promise<TableItem | undefined> {
  const item = await getItem(conversation.pk, messageSk(conversation, messageId));
  return item && item.deleted !== true ? item : undefined;
}

/** Messages after one (or from the start), oldest first, up to `limit`; and the `before` messages just before them. */
export async function messagesSince(conversation: Conversation, after: string | undefined, limit: number, before: number): Promise<{ earlier: ChatMessage[]; since: ChatMessage[] }> {
  const since = await queryPage(conversation.pk, conversation.prefix, { after: after ? messageSk(conversation, after) : undefined, limit });
  const first = since[0]?.sk ?? (after ? messageSk(conversation, after) : undefined);
  const earlier = first ? (await queryPage(conversation.pk, conversation.prefix, { before: first, limit: before, newestFirst: true })).reverse() : [];
  return { earlier: earlier.map((item) => toChatMessage(conversation, item)), since: since.map((item) => toChatMessage(conversation, item)) };
}

async function ownMessage(conversation: Conversation, messageId: string): Promise<TableItem> {
  const item = await getItem(conversation.pk, messageSk(conversation, messageId));
  if (!item || item.deleted === true) throw notFound("Message");
  return item;
}

/** The sender changes their own message's text. */
export async function editMessage(conversation: Conversation, messageId: string, userId: string, rawText: unknown, people: Mentionable[]): Promise<ChatMessage> {
  const item = await ownMessage(conversation, messageId);
  if (item.sentBy !== userId) throw forbidden();
  const text = textFrom(rawText);
  const updated = await updateItem(item.pk, item.sk, { text, mentions: mentionsIn(text, people), editedAt: new Date().toISOString() });
  return toChatMessage(conversation, updated!);
}

/** Deletes a message, leaving its place; the sender's own, or anyone's for someone who moderates. */
export async function deleteMessage(conversation: Conversation, messageId: string, userId: string, moderates = false): Promise<void> {
  const item = await ownMessage(conversation, messageId);
  if (item.sentBy !== userId && !moderates) throw forbidden();
  await updateItem(item.pk, item.sk, { deleted: true, text: null, mentions: null });
}

/** Moves the person's read mark forward to a message, never back. */
export async function markRead(userId: string, conversation: Conversation, readThrough: unknown): Promise<void> {
  if (typeof readThrough !== "string" || !readThrough) throw badRequest("readThrough must be a message id");
  const pk = userPk(userId);
  const current = (await getItem(pk, readSk(conversation.id)))?.readThrough as string | undefined;
  if (current && current >= readThrough) return;
  await putItem({ pk, sk: readSk(conversation.id), type: "CHAT_READ", readThrough });
}

/** What the person hasn't read: others' messages since their read mark, and those that mention them. */
export async function unreadFor(userId: string, conversation: Conversation): Promise<ChatUnread> {
  const readThrough = (await getItem(userPk(userId), readSk(conversation.id)))?.readThrough as string | undefined;
  const after = readThrough ? messageSk(conversation, readThrough) : undefined;
  const newer = (await queryPage(conversation.pk, conversation.prefix, { after, limit: UNREAD_COUNTED })).filter((item) => item.sentBy !== userId && item.deleted !== true);
  return { unread: newer.length, mentions: newer.filter((item) => ((item.mentions as string[] | undefined) ?? []).includes(userId)).length };
}

/** Removes the person's read mark, when they leave a conversation. */
export async function forgetRead(userId: string, conversationId: string): Promise<void> {
  await deleteItem(userPk(userId), readSk(conversationId));
}
